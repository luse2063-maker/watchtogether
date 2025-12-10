import { db } from './firebase.js';
import { ref, onValue, set, remove, push, onChildAdded } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

const SERVERS = {
    iceServers: [
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' },
        { urls: 'stun:stun.l.google.com:19302' },
        { urls: 'stun:stun3.l.google.com:19302' },
        { urls: 'stun:stun4.l.google.com:19302' }
    ]
};

export class WebRTCStream {
    constructor(roomId, isHost, videoElement) {
        this.roomId = roomId;
        this.isHost = isHost;
        this.video = videoElement;
        this.peerConnection = null;
        this.localStream = null;
        this.iceCandidateQueue = [];

        // Signaling Paths
        this.signalRef = ref(db, `rooms/${roomId}/signal`);

        this.init();
    }

    init() {
        // Clear old signals on start if host
        if (this.isHost) {
            remove(this.signalRef);
        }

        this.setupPeerConnection();
        this.setupSignaling();
    }

    setupPeerConnection() {
        this.peerConnection = new RTCPeerConnection(SERVERS);

        // ICE Handling
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                push(ref(db, `rooms/${this.roomId}/signal/${this.isHost ? 'hostCandidates' : 'guestCandidates'}`), JSON.stringify(event.candidate));
            }
        };

        // Guest: Track Handling -> Play Stream
        if (!this.isHost) {
            this.peerConnection.ontrack = (event) => {
                console.log("WebRTC: Received Remote Stream");
                if (this.video.srcObject !== event.streams[0]) {
                    this.video.srcObject = event.streams[0];
                    // Ensure it plays
                    this.video.play().catch(e => console.log("Stream Autoplay needed interaction"));
                }
            };
        }
    }

    async addIceCandidate(candidate) {
        if (this.peerConnection.remoteDescription) {
            try {
                await this.peerConnection.addIceCandidate(candidate);
            } catch (e) {
                console.error("Error adding received ice candidate", e);
            }
        } else {
            // Queue if remote desc not ready
            this.iceCandidateQueue.push(candidate);
        }
    }

    async flushIceQueue() {
        while (this.iceCandidateQueue.length > 0) {
            const candidate = this.iceCandidateQueue.shift();
            try {
                await this.peerConnection.addIceCandidate(candidate);
            } catch (e) {
                console.error("Error adding queued ice candidate", e);
            }
        }
    }

    async setupSignaling() {
        if (this.isHost) {
            // Host waits for Answer
            onChildAdded(ref(db, `rooms/${this.roomId}/signal/answer`), async (snapshot) => {
                const answer = JSON.parse(snapshot.val());
                if (!this.peerConnection.currentRemoteDescription) {
                    await this.peerConnection.setRemoteDescription(answer);
                    this.flushIceQueue();
                }
            });
            // Host Candidates listener
            onChildAdded(ref(db, `rooms/${this.roomId}/signal/guestCandidates`), async (snapshot) => {
                const candidate = JSON.parse(snapshot.val());
                this.addIceCandidate(candidate);
            });

        } else {
            // Guest waits for Offer
            onChildAdded(ref(db, `rooms/${this.roomId}/signal/offer`), async (snapshot) => {
                const offer = JSON.parse(snapshot.val());
                // Avoid resetting if already set (though onChildAdded runs once per child)
                if (!this.peerConnection.currentRemoteDescription) {
                    await this.peerConnection.setRemoteDescription(offer);
                    this.flushIceQueue();

                    const answer = await this.peerConnection.createAnswer();
                    await this.peerConnection.setLocalDescription(answer);

                    push(ref(db, `rooms/${this.roomId}/signal/answer`), JSON.stringify(answer));
                }
            });

            // Guest listens for Host Candidates
            onChildAdded(ref(db, `rooms/${this.roomId}/signal/hostCandidates`), async (snapshot) => {
                const candidate = JSON.parse(snapshot.val());
                this.addIceCandidate(candidate);
            });
        }
    }

    // Capture Local File Stream (Host Only)
    async startStream(file) {
        if (!this.isHost) return;

        // Cleanup old stream if needed?
        // Basic flow assumes one stream per session for simplicity.

        const url = URL.createObjectURL(file);
        this.video.src = url;
        // Important: Host must play the video to generate frames
        await this.video.play();

        const stream = this.video.captureStream ? this.video.captureStream() : this.video.mozCaptureStream();
        this.localStream = stream;

        stream.getTracks().forEach(track => {
            this.peerConnection.addTrack(track, stream);
        });

        const offer = await this.peerConnection.createOffer();
        await this.peerConnection.setLocalDescription(offer);

        push(ref(db, `rooms/${this.roomId}/signal/offer`), JSON.stringify(offer));

        console.log("WebRTC: Stream Started, Offer Sent");
    }
}
