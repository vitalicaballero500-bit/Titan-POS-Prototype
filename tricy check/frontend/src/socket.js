// === THE FIX: F1 PERSISTENT CONNECTION ENGINE ===
import { io } from 'socket.io-client';

export const socket = io('https://tricycheck-api.onrender.com', {
    transports: ['websocket'], // Forces native websockets (kills laggy HTTP polling)
    reconnection: true,
    reconnectionAttempts: Infinity, // Never stop trying to reconnect
    reconnectionDelay: 1000, // Try every 1 second
    reconnectionDelayMax: 5000, // Max wait between retries is 5 seconds
    timeout: 20000,
});