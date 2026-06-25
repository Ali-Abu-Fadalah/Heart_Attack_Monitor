import { auth } from './firebase.js';
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  setPersistence,
  browserSessionPersistence,
  onAuthStateChanged
} from 'https://www.gstatic.com/firebasejs/9.23.0/firebase-auth.js';

setPersistence(auth, browserSessionPersistence);

export function requireAuth() {
  onAuthStateChanged(auth, (user) => {
    const path = window.location.pathname;
    const isPublic =
      path.endsWith('login.html') ||
      path.endsWith('register.html');

    if (!user && !isPublic) {
      window.location.href = 'login.html';
    }
  });
}

export function redirectIfLoggedIn() {
  onAuthStateChanged(auth, (user) => {
    const path = window.location.pathname;
    const isAuthPage =
      path.endsWith('login.html') ||
      path.endsWith('register.html') ||
      path === '/' ||
      path === '';

    if (user && isAuthPage) {
      window.location.href = 'index.html';
    }
  });
}

export function logoutUser() {
  return signOut(auth).then(() => {
    window.location.href = 'login.html';
  });
}

function showError(id, message) {
  const el = document.getElementById(id);
  if (el) el.textContent = message || '';
}

document.addEventListener('DOMContentLoaded', () => {
  redirectIfLoggedIn();

    const loginForm = document.getElementById('loginForm');
  if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('loginEmail').value.trim();
      const password = document.getElementById('loginPassword').value;
      showError('loginError', '');

      try {
        if (!email || !password) {
          showError('loginError', 'Email and password are required.');
          return;
        }

        const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        if (!emailPattern.test(email)) {
          showError('loginError', 'Please enter a valid email address.');
          return;
        }

        await signInWithEmailAndPassword(auth, email, password);
        window.location.href = 'index.html';
      } catch (err) {
        let msg = 'Login failed. Please check your email and password.';

        if (err.code === 'auth/user-not-found') {
          msg = 'No account found with this email.';
        } else if (err.code === 'auth/wrong-password') {
          msg = 'Incorrect password. Please try again.';
        } else if (err.code === 'auth/too-many-requests') {
          msg = 'Too many attempts. Please wait a moment and try again.';
        }

        showError('loginError', msg);
      }
    });
  }


  const registerForm = document.getElementById('registerForm');
  if (registerForm) {
    registerForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = document.getElementById('registerEmail').value.trim();
      const password = document.getElementById('registerPassword').value;
      const confirm = document.getElementById('registerConfirm').value;
      showError('registerError', '');
      try {
        if (!email || !password || !confirm) {
          showError('registerError', 'All fields are required');
          return;
        }
        if (password.length < 6) {
          showError('registerError', 'Password must be at least 6 chars');
          return;
        }
        if (password !== confirm) {
          showError('registerError', 'Passwords do not match');
          return;
        }
        await createUserWithEmailAndPassword(auth, email, password);
        window.location.href = 'index.html';
      } catch (err) {
        showError('registerError', 'Registration failed. Try again.');
      }
    });
  }
});
