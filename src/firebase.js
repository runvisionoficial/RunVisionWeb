// Configuração fornecida pelo proprietário do projeto RunVision.
import { initializeApp } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/13.4.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyAMGajU8j_br-bZN0OLBnwIWDEO3M8S8jE",
  authDomain: "runvision-gestao.firebaseapp.com",
  projectId: "runvision-gestao",
  storageBucket: "runvision-gestao.firebasestorage.app",
  messagingSenderId: "895506823707",
  appId: "1:895506823707:web:8f22d8155ba9eaa1a196be"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
