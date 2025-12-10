// Import the functions you need from the SDKs you need
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-analytics.js";

// Your web app's Firebase configuration
const firebaseConfig = {
    apiKey: "AIzaSyAQ97MF4rWOlJQdvgXZ9VPpilaDNyRR8qE",
    authDomain: "movietogether-a8307.firebaseapp.com",
    projectId: "movietogether-a8307",
    storageBucket: "movietogether-a8307.firebasestorage.app",
    messagingSenderId: "389529524936",
    appId: "1:389529524936:web:40ca6b77e8cab0407ee3fd",
    measurementId: "G-WPL8R02PFV"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const analytics = getAnalytics(app);

export { db, analytics };
