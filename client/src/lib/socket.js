// Lazy Socket.io connector. Returns the singleton socket when one is
// available, otherwise null — callers must treat null as "polling-only
// mode" and not depend on the socket layer for correctness.
//
// Connection is opened on first call after login, and the JWT is sent in
// the handshake auth payload (the server's chat namespace verifies it).
// We deliberately don't reconnect across page reloads — closeSocket() is
// called from the Messages page on unmount.

import { io } from 'socket.io-client';
import { useAuthStore } from '../stores/authStore.js';

let _socket = null;

export function getSocket() {
  if (_socket && _socket.connected) return _socket;

  const token = useAuthStore.getState().accessToken;
  if (!token) return null;

  // base URL — same origin in production (Docker serves SPA + API
  // together), explicit env var for `npm run dev` since Vite is on 5173
  // and the API is on 5000.
  const base = import.meta.env.VITE_API_BASE_URL?.replace(/\/api\/v1\/?$/, '') || '';

  try {
    _socket = io(`${base}/chat`, {
      auth: { token },
      transports: ['websocket', 'polling'],
      reconnection: true,
      reconnectionAttempts: 3,
      reconnectionDelay: 1000,
      // Don't autoConnect — we want errors to surface synchronously when
      // we attempt the first emit, not at module-load time.
      autoConnect: true,
    });
    return _socket;
  } catch {
    _socket = null;
    return null;
  }
}

export function closeSocket() {
  if (_socket) {
    try { _socket.disconnect(); } catch { /* ignore */ }
    _socket = null;
  }
}
