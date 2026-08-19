import { Server } from 'socket.io';
import { env } from '../config/env.js';
import { verifyAccessToken } from '../services/token.service.js';
import { setChatEmitter } from '../services/chat.service.js';

// Attaches Socket.io to the running HTTP server. Returns the io instance
// (for tests / shutdown) or null if init blew up — callers fall back to
// HTTP polling on the client when no realtime layer is available.
export function initChatSocket(httpServer) {
  if (!httpServer) return null;

  let io;
  try {
    io = new Server(httpServer, {
      cors: {
        origin: env.clientOrigin,
        credentials: true,
      },
      // Sit alongside the HTTP server on the same port. Path defaults to
      // /socket.io/ — the frontend connects to the /chat namespace below.
    });
  } catch (err) {
    // Don't take down the API just because the socket layer wouldn't init.
    // eslint-disable-next-line no-console
    console.warn('[socket] init failed — running without realtime', err?.message);
    return null;
  }

  const chat = io.of('/chat');

  // JWT handshake auth. Socket.io's `auth` payload arrives on
  // socket.handshake.auth — we re-use the access-token verifier so socket
  // sessions live and die with the HTTP session.
  chat.use((socket, next) => {
    try {
      const token = socket.handshake?.auth?.token;
      if (!token) return next(new Error('unauthorized'));
      const payload = verifyAccessToken(token);
      socket.data.userId = String(payload.sub);
      socket.data.role = payload.role;
      return next();
    } catch {
      return next(new Error('unauthorized'));
    }
  });

  chat.on('connection', (socket) => {
    const room = `user:${socket.data.userId}`;
    socket.join(room);
    socket.on('disconnect', () => {
      // Rooms auto-cleanup; nothing to do.
    });
  });

  // Wire the chat service emitter. The service emits with a string room
  // name; we forward to the namespaced channel so the client sees events
  // on the /chat namespace it joined.
  setChatEmitter((room, event, payload) => {
    chat.to(room).emit(event, payload);
  });

  return io;
}
