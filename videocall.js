import { db } from './firebase.js';
import { ref, push, onChildAdded, remove } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

const SERVERS = {
    iceServers: [
        { urls: 'stun:stun1.l.google.com:19302' },
        { urls: 'stun:stun2.l.google.com:19302' }
    ]
};

export class VideoCall {
    constructor(roomId, isHost, localVideoId, remoteVideoId) {
        this.roomId = roomId;
        this.isHost = isHost; // Host initiates the offer typically
        this.localVideo = document.getElementById(localVideoId);
        this.remoteVideo = document.getElementById(remoteVideoId);
        this.peerConnection = null;
        this.localStream = null;
        this.isActive = false;
        this.iceCandidateQueue = [];

        this.statusDot = document.getElementById('callStatusDot');
        this.statusText = document.getElementById('callStatusText');

        // Signaling paths specifically for Video Call (separate from File Stream)
        this.signalRef = ref(db, `rooms/${roomId}/videocall`);
    }

    async startCall(audioOnly = false) {
        if (this.isActive) return;
        this.isActive = true;

        if (!window.isSecureContext && location.hostname !== 'localhost') {
            this.updateStatus('red', 'HTTPS required on mobile');
        }

        // 1. Get User Media
        try {
            const constraints = audioOnly ? { audio: true } : { video: true, audio: true };
            this.localStream = await navigator.mediaDevices.getUserMedia(constraints);
            if (!audioOnly) {
                this.localVideo.srcObject = this.localStream;
                this.localVideo.muted = true;
                this.localVideo.style.display = '';
            } else {
                this.localVideo.srcObject = null;
                this.localVideo.style.display = 'none';
            }
        } catch (e) {
            console.error("Error accessing camera/mic:", e);
            this.updateStatus('red', 'Permission blocked or insecure origin');
            alert("Could not access camera/mic. On mobile, use an HTTPS URL or localhost.");
            return;
        }

        // 2. Setup PeerConnection
        this.setupPeerConnection();

        // 3. Clean old signals if host
        if (this.isHost) {
            remove(this.signalRef);
        }

        // 4. Setup Listeners
        this.setupSignaling();

        // 5. If Host, create Offer
        if (this.isHost) {
            await this.createOffer();
        }
    }

    setupPeerConnection() {
        this.peerConnection = new RTCPeerConnection(SERVERS);

        // Add Tracks
        this.localStream.getTracks().forEach(track => {
            this.peerConnection.addTrack(track, this.localStream);
        });

        // Handle Remote Stream
        this.peerConnection.ontrack = (event) => {
            if (this.remoteVideo.srcObject !== event.streams[0]) {
                this.remoteVideo.srcObject = event.streams[0];
                this.updateStatus('connected', 'Peer joined');
                this.remoteVideo.play().catch(() => {});
            }
        };

        // Handle ICE
        this.peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                const path = this.isHost ? 'hostCandidates' : 'guestCandidates';
                push(ref(db, `rooms/${this.roomId}/videocall/${path}`), JSON.stringify(event.candidate));
            }
        };

        this.peerConnection.onconnectionstatechange = () => {
            const state = this.peerConnection.connectionState;
            if (state === 'connected') this.updateStatus('connected', 'Connected');
            else if (state === 'disconnected' || state === 'closed') this.updateStatus('gray', 'Disconnected');
            else if (state === 'failed') this.updateStatus('red', 'Failed');
        };
    }

    async createOffer() {
        const offer = await this.peerConnection.createOffer();
        await this.peerConnection.setLocalDescription(offer);
        push(ref(db, `rooms/${this.roomId}/videocall/offer`), JSON.stringify(offer));
    }

    setupSignaling() {
        if (this.isHost) {
            // Host listens for Answer
            onChildAdded(ref(db, `rooms/${this.roomId}/videocall/answer`), async (snapshot) => {
                const answer = JSON.parse(snapshot.val());
                if (!this.peerConnection.currentRemoteDescription) {
                    await this.peerConnection.setRemoteDescription(answer);
                    this.flushIceQueue();
                }
            });
            // Host listens for Guest Candidates
            onChildAdded(ref(db, `rooms/${this.roomId}/videocall/guestCandidates`), async (snapshot) => {
                const candidate = JSON.parse(snapshot.val());
                this.addIceCandidate(candidate);
            });
        } else {
            // Guest listens for Offer
            onChildAdded(ref(db, `rooms/${this.roomId}/videocall/offer`), async (snapshot) => {
                const offer = JSON.parse(snapshot.val());
                if (!this.peerConnection.currentRemoteDescription) {
                    await this.peerConnection.setRemoteDescription(offer);
                    this.flushIceQueue();

                    const answer = await this.peerConnection.createAnswer();
                    await this.peerConnection.setLocalDescription(answer);

                    push(ref(db, `rooms/${this.roomId}/videocall/answer`), JSON.stringify(answer));
                }
            });
            // Guest listens for Host Candidates
            onChildAdded(ref(db, `rooms/${this.roomId}/videocall/hostCandidates`), async (snapshot) => {
                const candidate = JSON.parse(snapshot.val());
                this.addIceCandidate(candidate);
            });
        }
    }

    endCall() {
        if (this.localStream) {
            this.localStream.getTracks().forEach(track => track.stop());
        }
        if (this.peerConnection) {
            this.peerConnection.close();
        }
        this.localVideo.srcObject = null;
        this.remoteVideo.srcObject = null;
        this.isActive = false;
        this.updateStatus('gray', 'Call ended');
        this.localVideo.style.display = '';
    }

    toggleMicMute() {
        if (!this.localStream) return;
        const aud = this.localStream.getAudioTracks();
        aud.forEach(t => (t.enabled = !t.enabled));
        const anyEnabled = aud.some(t => t.enabled);
        this.updateStatus(anyEnabled ? 'connected' : 'gray', anyEnabled ? 'Mic on' : 'Mic muted');
    }

    toggleSpeakerMute() {
        if (!this.remoteVideo) return;
        this.remoteVideo.muted = !this.remoteVideo.muted;
        this.updateStatus(this.remoteVideo.muted ? 'gray' : 'connected', this.remoteVideo.muted ? 'Speaker muted' : 'Speaker on');
    }

    async addIceCandidate(candidate) {
        if (this.peerConnection.remoteDescription) {
            try {
                await this.peerConnection.addIceCandidate(candidate);
            } catch (e) {
                console.error('Error adding ICE candidate', e);
            }
        } else {
            this.iceCandidateQueue.push(candidate);
        }
    }

    async flushIceQueue() {
        while (this.iceCandidateQueue.length) {
            const c = this.iceCandidateQueue.shift();
            try {
                await this.peerConnection.addIceCandidate(c);
            } catch (e) {
                console.error('Error flushing ICE candidate', e);
            }
        }
    }

    updateStatus(color, text) {
        if (this.statusDot) {
            this.statusDot.classList.remove('green', 'red', 'gray');
            this.statusDot.classList.add(color);
        }
        if (this.statusText) {
            this.statusText.textContent = text;
        }
    }
}
