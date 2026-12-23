/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Dedicated Networked Game & Lobby Gateway Server
 * Orchestrates WebSocket multiplayer zones, game lobbies, live sessions,
 * avatar synchronization, and action broadcasting.
 *
 * Zero e-commerce, accounts, or store logic — all Pixospritz platform &
 * marketplace services live in `packages/edge` (Cloudflare Workers + D1 + R2).
 */

import API from './v2/api.js';

const DEFAULT_PORT = 8080;
const ACTION_QUEUE_INTERVAL_MS = 100;
const SHUTDOWN_DRAIN_TIMEOUT_MS = Number(process.env.PIXOS_SHUTDOWN_DRAIN_MS) || 10_000;

const api = new API();

// Start the WebSocket + Lobby Gateway HTTP server
api.listen();

const port = process.env.PORT || DEFAULT_PORT;
const baseUrl = `http://localhost:${port}`;
const wsUrl = `ws://localhost:${port}`;
console.info(`[PixoSpritz Game Server] Lobby & Zone Gateway running`);
console.info(`  • WebSocket Gateway: ${wsUrl}`);
console.info(`  • Lobbies API:       ${baseUrl}/api/lobbies`);
console.info(`  • Active Zones:      ${baseUrl}/api/zones`);
console.info(`  • Live Sessions:     ${baseUrl}/api/sessions`);
console.info(`  • Health / Metrics:  ${baseUrl}/api/health · ${baseUrl}/api/metrics`);

const queueInterval = setInterval(() => api.processActionQueue(), ACTION_QUEUE_INTERVAL_MS);

/**
 * Perform a graceful server shutdown on process termination signals.
 * Drains HTTP/WebSocket work up to a bounded timeout before exiting.
 * @param {string} signal OS signal name (e.g. `'SIGTERM'`, `'SIGINT'`).
 */
let shuttingDown = false;
async function handleShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.info(`[PixoSpritz Game Server] ${signal} received, shutting down...`);
  clearInterval(queueInterval);
  let drained = false;
  try {
    ({ drained } = await api.shutdown({ drainTimeoutMs: SHUTDOWN_DRAIN_TIMEOUT_MS }));
  } catch (err) {
    console.error('[PixoSpritz Game Server] Shutdown error:', err?.message || err);
  }
  process.exit(drained ? 0 : 1);
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
