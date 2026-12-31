import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

import {
  getStorage
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyCf8RcNDkIiiQGqzfDLA7ZeFzX_GpWYn14",
  authDomain: "loginpy-9e72e.firebaseapp.com",
  projectId: "loginpy-9e72e",
  storageBucket: "loginpy-9e72e.firebasestorage.app",
  messagingSenderId: "953238963354",
  appId: "1:953238963354:web:4bffbd08439e66c46b0b23",
  measurementId: "G-VNV3K7GMHY"
};

const app = initializeApp(firebaseConfig);

export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);

export default app;