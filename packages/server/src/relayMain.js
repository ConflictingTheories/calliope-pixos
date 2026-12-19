/*
 * PixoSpritz — Dedicated WebSocket Multiplayer Zone Relay Entrypoint
 * Runs multiplayer zone rooms without loading the HTTP Ecosystem SQLite/commerce stack.
 */
import API from './v2/api.js';

const ACTION_QUEUE_INTERVAL_MS = 100;
const SHUTDOWN_DRAIN_TIMEOUT_MS = Number(process.env.PIXOS_SHUTDOWN_DRAIN_MS) || 10_000;

const api = new API({ mode: 'ws' });
api.listen();

const port = process.env.PORT || 8081;
console.info(`[PixoSpritz Zone Relay] Listening on ws://localhost:${port} (mode=ws)`);

const queueInterval = setInterval(() => api.processActionQueue(), ACTION_QUEUE_INTERVAL_MS);

let shuttingDown = false;
async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[PixoSpritz Zone Relay] ${signal} received, draining...`);
  clearInterval(queueInterval);
  const { drained } = await api.shutdown({ drainTimeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS });
  process.exit(drained ? 0 : 1);
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
