import { formatTime } from './utils.js';

export class VideoControls {
    constructor(videoId, controlsIdPrefix) {
        this.video = document.getElementById(videoId);
        this.container = document.querySelector('.video-wrapper');

        // Elements
        this.playBtn = document.getElementById('playBtn');
        this.volumeBtn = document.getElementById('volumeBtn');
        this.volumeSlider = document.getElementById('volumeSlider');
        this.timeDisplay = document.getElementById('timeDisplay');
        this.progressBar = document.getElementById('progressFilled');
        this.progressContainer = document.getElementById('progressContainer');
        this.fullscreenBtn = document.getElementById('fullscreenBtn');

        this.init();
    }

    init() {
        // Toggle Play
        this.playBtn.addEventListener('click', () => this.togglePlay());
        this.video.addEventListener('click', () => this.togglePlay());

        // Update UI on state change
        this.video.addEventListener('play', () => this.updatePlayIcon());
        this.video.addEventListener('pause', () => this.updatePlayIcon());
        this.video.addEventListener('timeupdate', () => this.updateProgress());

        // Seeking
        this.progressContainer.addEventListener('click', (e) => this.seek(e));

        // Volume
        this.volumeSlider.addEventListener('input', (e) => {
            this.video.volume = e.target.value;
            this.video.muted = false;
            this.updateVolumeIcon();
        });
        this.volumeBtn.addEventListener('click', () => this.toggleMute());

        // Fullscreen
        this.fullscreenBtn.addEventListener('click', () => this.toggleFullscreen());
    }

    togglePlay() {
        // For guest, this might be disabled or intercepted by sync logic, 
        // but basics should call video methods which trigger events
        if (this.video.paused) {
            this.video.play().catch(console.error);
        } else {
            this.video.pause();
        }
    }

    updatePlayIcon() {
        if (this.video.paused) {
            // Play Icon
            this.playBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg>`;
        } else {
            // Pause Icon
            this.playBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/></svg>`;
        }
    }

    updateProgress() {
        const percent = (this.video.currentTime / this.video.duration) * 100;
        this.progressBar.style.width = `${percent}%`;

        // Update Time Display
        if (!isNaN(this.video.duration)) {
            this.timeDisplay.innerText = `${formatTime(this.video.currentTime * 1000)} / ${formatTime(this.video.duration * 1000)}`;
        }
    }

    seek(e) {
        const rect = this.progressContainer.getBoundingClientRect();
        const pos = (e.clientX - rect.left) / rect.width;
        this.video.currentTime = pos * this.video.duration;
    }

    toggleMute() {
        this.video.muted = !this.video.muted;
        this.updateVolumeIcon();
    }

    updateVolumeIcon() {
        if (this.video.muted || this.video.volume === 0) {
            this.volumeBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M16.5 12c0-1.77-1.02-3.29-2.5-4.03v2.21l2.45 2.45c.03-.2.05-.41.05-.63zm2.5 0c0 .94-.2 1.82-.54 2.64l1.51 1.51C20.63 14.91 21 13.5 21 12c0-4.28-2.99-7.86-7-8.77v2.06c2.89.86 5 3.54 5 6.71zM4.27 3L3 4.27 7.73 9H3v6h4l5 5v-6.73l4.25 4.25c-.67.52-1.42.93-2.25 1.18v2.06c1.38-.31 2.63-.95 3.69-1.81L19.73 21 21 19.73 4.27 3zM12 4L9.91 6.09 12 8.18V4z"/></svg>`; // Muted
        } else {
            this.volumeBtn.innerHTML = `<svg viewBox="0 0 24 24"><path d="M3 9v6h4l5 5V4L7 9H3zm13.5 3c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>`; // Volume Up
        }
    }

    toggleFullscreen() {
        if (!document.fullscreenElement) {
            this.container.requestFullscreen().catch(console.error);
        } else {
            document.exitFullscreen();
        }
    }
}
