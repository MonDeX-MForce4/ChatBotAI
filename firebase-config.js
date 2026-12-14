import { initializeApp } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/12.5.0/firebase-firestore.js";

const firebaseConfig = {
    apiKey: "AIzaSyAw3WofhR02cDY8MAE-kfd7I7rNQd5Z3VE",
    authDomain: "chatbotai-36dd0.firebaseapp.com",
    projectId: "chatbotai-36dd0",
    storageBucket: "chatbotai-36dd0.firebasestorage.app",
    messagingSenderId: "207300437784",
    appId: "1:207300437784:web:36bdf2491881b91220a06d",
    measurementId: "G-PL74PW0BVH"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);