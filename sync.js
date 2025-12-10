import { db } from './firebase.js';
import { ref, onValue, set, update } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

export class VideoSync {
    constructor(roomId, isHost, plyrInstance) {
        this.roomId = roomId;
        this.isHost = isHost;
        this.player = plyrInstance; // Plyr instance
        this.playerRef = ref(db, `rooms/${roomId}/playerState`);
        this.isRemoteUpdate = false;

        this.init();
    }

    init() {
        if (this.isHost) {
            this.setupHostListeners();
        } else {
            this.setupGuestListeners();
            // Guest controls: Plyr has a setting for this ('controls').
            // We can disable them in room.js config, but here just in case logic needs it.
        }
    }

    // Host Logic
    setupHostListeners() {
        // Plyr events: https://github.com/sampotts/plyr#events
        // play, pause, seeked, ratechange

        this.player.on('play', () => {
            if (this.isRemoteUpdate) return;
            this.updateState('play', this.player.currentTime);
        });

        this.player.on('pause', () => {
            if (this.isRemoteUpdate) return;
            this.updateState('pause', this.player.currentTime);
        });

        this.player.on('seeked', () => {
            if (this.isRemoteUpdate) return; // Plyr triggers seeked often
            this.updateState('seek', this.player.currentTime);
        });

        this.player.on('ratechange', () => {
            if (this.isRemoteUpdate) return;
            update(this.playerRef, { speed: this.player.speed });
        });
    }

    updateState(state, time) {
        set(this.playerRef, {
            state: state,
            time: time,
            speed: this.player.speed,
            updatedAt: Date.now()
        });
    }

    // Guest Logic
    setupGuestListeners() {
        onValue(this.playerRef, (snapshot) => {
            const data = snapshot.val();
            if (!data) return;

            this.isRemoteUpdate = true;

            // Check if Stream Mode (Plyr Media Source check?)
            // If srcObject is set on underlying media, it's a stream
            const isStreaming = this.player.media && !!this.player.media.srcObject;

            // Sync Speed
            if (this.player.speed !== data.speed) {
                this.player.speed = data.speed;
            }

            // Sync Time (If not live stream)
            if (!isStreaming) {
                const timeDiff = Math.abs(this.player.currentTime - data.time);
                if (data.state === 'seek' || timeDiff > 1.5) {
                    if (data.state !== 'pause' && timeDiff > 1.5) {
                        this.showDesyncWarning(timeDiff);
                    }
                    this.player.currentTime = data.time;
                }
            }

            // Sync Play/Pause
            if (data.state === 'play' && !this.player.playing) {
                this.player.play();
            } else if (data.state === 'pause' && this.player.playing) {
                this.player.pause();
                this.showHostPausedMessage();
            }

            setTimeout(() => { this.isRemoteUpdate = false; }, 500);
        });
    }

    forceResync() {
        onValue(this.playerRef, (snapshot) => {
            const data = snapshot.val();
            if (data) {
                this.player.currentTime = data.time;
                if (data.state === 'play') this.player.play();
                else this.player.pause();
            }
        }, { onlyOnce: true });
    }

    showHostPausedMessage() {
        const msg = document.getElementById('hostMsg');
        if (msg) {
            msg.innerText = "Host paused the video";
            msg.style.opacity = '1';
            setTimeout(() => { msg.style.opacity = '0'; }, 3000);
        }
    }

    showDesyncWarning(diff) {
        const msg = document.getElementById('hostMsg');
        if (msg) {
            msg.innerText = `Syncing... (Drift: ${diff.toFixed(1)}s)`;
            msg.style.opacity = '1';
            setTimeout(() => { msg.style.opacity = '0'; }, 2000);
        }
    }
}
