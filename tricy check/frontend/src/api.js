// frontend/src/api.js
import axios from 'axios';

const api = axios.create({ baseURL: 'https://tricycheck-api.onrender.com/api' });

// === THE FIX: DUAL-THREAT JWT INTERCEPTOR ===
api.interceptors.response.use(
  (response) => response,
  (error) => {
    // THREAT 1: Banned by POSO (403)
    if (error.response?.status === 403) {
      localStorage.clear();
      window.location.href = '/login';
      alert("⚠️ Account Restricted: Your access has been revoked by POSO.");
    }
    // THREAT 2: Expired Session/JWT (401)
    if (error.response?.status === 401) {
      localStorage.clear();
      window.location.href = '/login';
      alert("⚠️ Session Expired: For your security, please log in again.");
    }
    return Promise.reject(error);
  }
);

export default api;