/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Multiplayer Server
 * WebSocket server for multiplayer functionality.
 * Handles zone synchronization, avatar updates, and action broadcasting.
 */

import API from './v2/api.js';

const DEFAULT_PORT = 8080;
const ACTION_QUEUE_INTERVAL_MS = 100;
const RETENTION_PRUNE_INTERVAL_MS = 60 * 60 * 1000; // Hourly
const SHUTDOWN_DRAIN_TIMEOUT_MS = Number(process.env.PIXOS_SHUTDOWN_DRAIN_MS) || 10_000;

const api = new API();

// Start the WebSocket and HTTP server
api.listen();

const port = process.env.PORT || DEFAULT_PORT;
const baseUrl = `http://localhost:${port}`;
console.info(`[PixoSpritz Server] Running at ${baseUrl}`);
console.info(`  • Marketing Site:    ${baseUrl}/`);
console.info(`  • Creator Docs:      ${baseUrl}/docs.html`);
console.info(`  • Asset Store:       ${baseUrl}/store.html`);
console.info(`  • Game Store:        ${baseUrl}/games.html`);
console.info(`  • Creator Dashboard: ${baseUrl}/creator.html`);
console.info(`  • PixoSpritz Studio:  ${baseUrl}/editor/`);
console.info(`  • PixoSpritz Console: ${baseUrl}/console/`);

const queueInterval = setInterval(() => api.processActionQueue(), ACTION_QUEUE_INTERVAL_MS);
const pruneInterval = setInterval(() => {
  try {
    api.ecosystemStore?.pruneExpiredRecords?.();
    api.ecosystemStore?.checkpointWal?.();
  } catch (err) {
    console.warn('[PixoSpritz Server] Retention prune error:', err?.message || err);
  }
}, RETENTION_PRUNE_INTERVAL_MS);
pruneInterval.unref?.();

/**
 * Perform a graceful server shutdown on process termination signals.
 * Drains HTTP/WebSocket work up to a bounded timeout before exiting.
 * @param {string} signal OS signal name (e.g. `'SIGTERM'`, `'SIGINT'`).
 */
let shuttingDown = false;
async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[PixoSpritz Server] ${signal} received, shutting down...`);
  clearInterval(queueInterval);
  clearInterval(pruneInterval);
  let drained = false;
  try {
    ({ drained } = await api.shutdown({ drainTimeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS }));
  } catch (err) {
    console.error('[PixoSpritz Server] Shutdown error:', err?.message || err);
  }
  process.exit(drained ? 0 : 1);
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
