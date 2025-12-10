import { getQueryParams } from './utils.js';
import { VideoSync } from './sync.js';
import { ChatSystem } from './chat.js';
import { VideoCall } from './videocall.js';
import { WebRTCStream } from './webrtc.js';
import { db } from './firebase.js';
import { ref, set, onValue, onDisconnect } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";

// DOM Elements
const roomIdDisplay = document.getElementById('roomIdDisplay');
const userBadge = document.getElementById('userBadge');
const urlInputContainer = document.getElementById('urlInputContainer');
const videoUrlInput = document.getElementById('videoUrlInput');
const loadVideoBtn = document.getElementById('loadVideoBtn');
const localFileInput = document.getElementById('localFileInput');
const resyncBtn = document.getElementById('resyncBtn');
const joinCallBtn = document.getElementById('joinCallBtn');
const voiceOnlyChk = document.getElementById('voiceOnlyChk');
const muteMicBtn = document.getElementById('muteMicBtn');
const muteSpeakerBtn = document.getElementById('muteSpeakerBtn');
const endCallBtn = document.getElementById('endCallBtn');
const participantsCountEl = document.getElementById('participantsCount');
const participantsListEl = document.getElementById('participantsList');
const sidebarTabs = document.getElementById('sidebarTabs');
const tabChatBtn = document.getElementById('tabChat');
const tabCallBtn = document.getElementById('tabCall');
const callSectionEl = document.querySelector('.video-call-section');
const chatContainerEl = document.querySelector('.chat-container');

// State
const params = getQueryParams();
const roomId = params.get('room');
const isHost = params.get('host') === 'true';

// Initialization
if (!roomId) {
    alert("No room ID provided. Redirecting to home.");
    window.location.href = 'index.html';
} else {
    initRoom();
}

function initRoom() {
    roomIdDisplay.innerText = roomId;

    const roomIdCopyEl = document.querySelector('.room-id-display');
    roomIdCopyEl.addEventListener('click', async () => {
        try {
            await navigator.clipboard.writeText(roomId);
            roomIdCopyEl.innerHTML = `ID: <span id="roomIdDisplay">${roomId}</span> (Copied!)`;
            setTimeout(() => {
                roomIdCopyEl.innerHTML = `ID: <span id="roomIdDisplay">${roomId}</span> (Click to Copy)`;
            }, 2000);
        } catch {}
    });

    // 1. Initialize Plyr
    // Docs: https://github.com/sampotts/plyr
    const player = new Plyr('#player', {
        controls: isHost
            ? ['play-large', 'play', 'progress', 'current-time', 'mute', 'volume', 'captions', 'settings', 'pip', 'airplay', 'fullscreen']
            : ['mute', 'volume', 'fullscreen'], // Guest gets minimal controls
        settings: ['quality', 'speed'],
        youtube: { noCookie: true, rel: 0, showinfo: 0, iv_load_policy: 3, modestbranding: 1 }
    });

    if (isHost) {
        userBadge.innerText = "HOST";
        userBadge.classList.add('badge-host');
        urlInputContainer.style.display = 'flex';
    } else {
        userBadge.innerText = "GUEST";
        userBadge.classList.add('badge-guest');
        resyncBtn.style.display = 'block';
    }

    // 2. Initialize Subsystems
    const syncSystem = new VideoSync(roomId, isHost, player);

    const displayName = (() => {
        const base = isHost ? 'Host' : 'Guest';
        const suffix = Math.floor(Math.random() * 1000).toString().padStart(3, '0');
        return `${base}-${suffix}`;
    })();

    const chatSystem = new ChatSystem(roomId, displayName);

    const presenceRootRef = ref(db, `rooms/${roomId}/presence`);
    const userId = (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : Math.random().toString(36).slice(2);

    onValue(ref(db, '.info/connected'), (snap) => {
        if (snap.val() === true) {
            const userRef = ref(db, `rooms/${roomId}/presence/${userId}`);
            set(userRef, { name: displayName, joinedAt: Date.now() });
            onDisconnect(userRef).remove();
        }
    });

    onValue(presenceRootRef, (snapshot) => {
        const data = snapshot.val() || {};
        const names = Object.values(data).map(p => p.name);
        if (participantsCountEl) participantsCountEl.innerText = String(names.length);
        if (participantsListEl) participantsListEl.innerHTML = names.map(n => `<div class="participant">${n}</div>`).join('');
    });

    // We pass the UNDERLYING media element to WebRTC if it exists (for file stream)
    // Note: Plyr creates different elements for YouTube. 
    // For local file stream, we treat it as standard HTML5 video.
    // The WebRTCStream class expects a <video> element. 
    // We can get it from player.media AFTER plyr is ready or use document.getElementById since Plyr wraps it.
    // However, Plyr replaces the element for YouTube. 
    // WebRTCStream logic is specific to "Host Streaming File". 
    // We will pass the RAW video element target (#player) but we need to ensure Plyr doesn't eat it if we are streaming.
    // Ideally for File Stream we use standard HTML5 source in Plyr.

    // We need to pass the element that will actually play the stream.
    // Plyr exposes `player.media`.
    const streamSystem = new WebRTCStream(roomId, isHost, player.media); // Pass media element

    // 3. Initialize Video Call
    const callSystem = new VideoCall(roomId, isHost, 'localVideo', 'remoteVideo');
    joinCallBtn.addEventListener('click', () => {
        const audioOnly = !!voiceOnlyChk?.checked;
        callSystem.startCall(audioOnly);
        joinCallBtn.style.display = 'none';
        endCallBtn.style.display = 'block';
        document.querySelector('.video-grid')?.classList.remove('hidden');
    });
    muteMicBtn.addEventListener('click', () => {
        callSystem.toggleMicMute();
        const currently = muteMicBtn.innerText.includes('Mute');
        muteMicBtn.innerText = currently ? 'Unmute Mic' : 'Mute Mic';
    });
    muteSpeakerBtn.addEventListener('click', () => {
        callSystem.toggleSpeakerMute();
        const currently = muteSpeakerBtn.innerText.includes('Mute');
        muteSpeakerBtn.innerText = currently ? 'Unmute Speaker' : 'Mute Speaker';
    });
    endCallBtn.addEventListener('click', () => {
        callSystem.endCall();
        endCallBtn.style.display = 'none';
        joinCallBtn.style.display = 'block';
        muteMicBtn.innerText = 'Mute Mic';
        muteSpeakerBtn.innerText = 'Mute Speaker';
        document.querySelector('.video-grid')?.classList.add('hidden');
    });

    // 4. Video Loading Logic (Host)
    const videoUrlRef = ref(db, `rooms/${roomId}/videoURL`);

    if (isHost) {
        loadVideoBtn.addEventListener('click', () => {
            const url = videoUrlInput.value.trim();
            if (url) {
                // Check if YouTube
                if (url.includes('youtube.com') || url.includes('youtu.be')) {
                    player.source = {
                        type: 'video',
                        sources: [{ src: url, provider: 'youtube' }]
                    };
                } else {
                    player.source = {
                        type: 'video',
                        sources: [{ src: url, type: 'video/mp4' }]
                    };
                }
                set(videoUrlRef, url);
            }
        });

        localFileInput.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (file) {
                // For local stream, we bypass Plyr source setting mechanism partially
                // or we set it as a blob source and let WebRTC capture it?
                // Actually WebRTCStream.startStream sets video.src = BlobURL.
                // Plyr might not like us messing with .src directly if it expects its own source setter.
                // Better:

                // 1. Tell Plyr we are playing a local file (dummy source to reset provider to html5)
                const url = URL.createObjectURL(file);
                player.source = {
                    type: 'video',
                    sources: [{ src: url, type: 'video/mp4' }]
                };

                // 2. Wait for it to be ready?
                setTimeout(() => {
                    streamSystem.startStream(file); // This captures stream from player.media
                }, 500);

                // Clear remote URL to indicate custom stream?
                set(videoUrlRef, "STREAM_MODE");
            }
        });
    }

    // Listen for URL changes
    onValue(videoUrlRef, (snapshot) => {
        const url = snapshot.val();
        if (url && url !== "STREAM_MODE") {
            // Basic check to avoid re-setting same source
            // Plyr doesn't expose source URL easily in uniform way, so we just set it.
            // Optimize: Check if YouTube ID matches?
            // For now, simple set.

            if (url.includes('youtube.com') || url.includes('youtu.be')) {
                player.source = {
                    type: 'video',
                    sources: [{ src: url, provider: 'youtube' }]
                };
            } else {
                player.source = {
                    type: 'video',
                    sources: [{ src: url, type: 'video/mp4' }]
                };
            }
        }
    });

    // Resync Button
    if (!isHost) {
        resyncBtn.addEventListener('click', () => {
            syncSystem.forceResync();
        });
    }

    // Auto-update WebRTCStream target if Plyr rebuilds media element (e.g. switch youtube <-> html5)
    player.on('ready', () => {
        streamSystem.video = player.media;
    });

    setupMobileTabs();
}

function setupMobileTabs() {
    const isMobile = window.matchMedia('(max-width: 768px)').matches;
    if (!sidebarTabs) return;
    if (isMobile) {
        sidebarTabs.style.display = 'flex';
        tabChatBtn.classList.add('active');
        tabCallBtn.classList.remove('active');
        callSectionEl.classList.add('hidden');
        chatContainerEl.classList.remove('hidden');
        tabChatBtn.onclick = () => {
            tabChatBtn.classList.add('active');
            tabCallBtn.classList.remove('active');
            chatContainerEl.classList.remove('hidden');
            callSectionEl.classList.add('hidden');
        };
        tabCallBtn.onclick = () => {
            tabCallBtn.classList.add('active');
            tabChatBtn.classList.remove('active');
            callSectionEl.classList.remove('hidden');
            chatContainerEl.classList.add('hidden');
        };
    } else {
        sidebarTabs.style.display = 'none';
        chatContainerEl.classList.remove('hidden');
        callSectionEl.classList.remove('hidden');
    }
    window.addEventListener('resize', () => {
        const nowMobile = window.matchMedia('(max-width: 768px)').matches;
        if (nowMobile) {
            sidebarTabs.style.display = 'flex';
            if (!tabChatBtn.classList.contains('active') && !tabCallBtn.classList.contains('active')) {
                tabChatBtn.classList.add('active');
                callSectionEl.classList.add('hidden');
                chatContainerEl.classList.remove('hidden');
            }
        } else {
            sidebarTabs.style.display = 'none';
            chatContainerEl.classList.remove('hidden');
            callSectionEl.classList.remove('hidden');
        }
    });
}
