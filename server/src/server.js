import { createApp } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { initChatSocket } from './sockets/chat.socket.js';

const app = createApp();

let server;
let io;

async function start() {
  // Boot the HTTP server first so /health stays reachable even when Mongo is
  // unreachable. Connect to Mongo in the background.
  server = app.listen(env.port, () => {
    // eslint-disable-next-line no-console
    console.log(`[api] listening on http://localhost:${env.port}/api/v1`);
  });

  // Realtime layer (Step 11 chat). Best-effort — if init throws, the API
  // keeps running and the client falls back to HTTP polling.
  try {
    io = initChatSocket(server);
    if (io) {
      // eslint-disable-next-line no-console
      console.log('[socket] /chat namespace mounted');
    }
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[socket] init threw — running without realtime', err?.message);
  }

  try {
    await connectDB();
    // eslint-disable-next-line no-console
    console.log(`[db] connected (${env.nodeEnv})`);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[db] connection failed — API will run with db: disconnected');
    // eslint-disable-next-line no-console
    console.warn(`[db] ${err.message}`);
  }
}

async function shutdown(signal) {
  // eslint-disable-next-line no-console
  console.log(`\n[shutdown] received ${signal}, closing gracefully...`);

  const forceTimer = setTimeout(() => {
    // eslint-disable-next-line no-console
    console.error('[shutdown] forced exit after 10s');
    process.exit(1);
  }, 10_000).unref();

  try {
    if (server) await new Promise((resolve) => server.close(resolve));
    await disconnectDB();
    clearTimeout(forceTimer);
    process.exit(0);
  } catch (err) {
    // eslint-disable-next-line no-console
    console.error('[shutdown] error during shutdown', err);
    process.exit(1);
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (reason) => {
  // eslint-disable-next-line no-console
  console.error('[unhandledRejection]', reason);
});
process.on('uncaughtException', (err) => {
  // eslint-disable-next-line no-console
  console.error('[uncaughtException]', err);
  shutdown('uncaughtException');
});

start();
