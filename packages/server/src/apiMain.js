/*
 * PixoSpritz — Dedicated HTTP Ecosystem API Entrypoint
 * Runs REST API without binding WebSocket multiplayer traffic on the same event loop.
 */
import API from './v2/api.js';

const RETENTION_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const SHUTDOWN_DRAIN_TIMEOUT_MS = Number(process.env.PIXOS_SHUTDOWN_DRAIN_MS) || 10_000;

const api = new API({ mode: 'http' });
api.listen();

const port = process.env.PORT || 8080;
console.info(`[PixoSpritz Ecosystem API] Listening on http://localhost:${port} (mode=http)`);

const pruneInterval = setInterval(() => {
  try {
    api.ecosystemStore?.pruneExpiredRecords?.();
    api.ecosystemStore?.checkpointWal?.();
  } catch (err) {
    console.warn('[PixoSpritz Ecosystem API] Retention prune error:', err?.message || err);
  }
}, RETENTION_PRUNE_INTERVAL_MS);
pruneInterval.unref?.();

let shuttingDown = false;
async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  clearInterval(pruneInterval);
  const { drained } = await api.shutdown({ drainTimeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS });
  process.exit(drained ? 0 : 1);
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
