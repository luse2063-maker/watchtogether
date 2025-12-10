import { db } from './firebase.js';
import { ref, push, onChildAdded } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { formatTime } from './utils.js';

export class ChatSystem {
    constructor(roomId, username) {
        this.roomId = roomId;
        this.username = username; // Default for now, could be dynamic
        this.chatRef = ref(db, `rooms/${roomId}/chat`);

        // DOM
        this.messagesContainer = document.getElementById('chatMessages');
        this.input = document.getElementById('chatInput');
        this.sendBtn = document.getElementById('sendMsgBtn');

        this.init();
    }

    init() {
        // Send Listeners
        this.sendBtn.addEventListener('click', () => this.sendMessage());
        this.input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') this.sendMessage();
        });

        // Receive Listener
        onChildAdded(this.chatRef, (snapshot) => {
            const msg = snapshot.val();
            this.renderMessage(msg);
        });
    }

    sendMessage() {
        const text = this.input.value.trim();
        if (!text) return;

        push(this.chatRef, {
            user: this.username,
            text: text,
            time: Date.now()
        });

        this.input.value = '';
    }

    renderMessage(msg) {
        const el = document.createElement('div');
        const isSelf = msg.user === this.username;

        el.className = `message ${isSelf ? 'self' : ''}`;

        el.innerHTML = `
            <div class="message-meta">
                ${isSelf ? 'You' : msg.user} • ${formatTime(msg.time)}
            </div>
            <div class="message-content">
                ${this.escapeHtml(msg.text)}
            </div>
        `;

        this.messagesContainer.appendChild(el);
        this.scrollToBottom();
    }

    scrollToBottom() {
        this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}
