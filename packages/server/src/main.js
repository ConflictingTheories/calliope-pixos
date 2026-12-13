/**
 * ---------------------------------------------------------------
 *               PixoSpritz – Multiplayer Server
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * WebSocket server for multiplayer functionality.
 * Handles zone synchronization, avatar updates, and action broadcasting.
 */

import API from './v2/api.js';

const DEFAULT_PORT = 8080;
const ACTION_QUEUE_INTERVAL_MS = 100;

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

/**
 * Perform a graceful server shutdown on process termination signals.
 * @param {string} signal OS signal name (e.g. `'SIGTERM'`, `'SIGINT'`).
 */
function handleShutdown(signal) {
  console.info(`[PixoSpritz Server] ${signal} received, shutting down...`);
  clearInterval(queueInterval);
  api.shutdown();
  process.exit(0);
}

process.on('SIGTERM', () => handleShutdown('SIGTERM'));
process.on('SIGINT', () => handleShutdown('SIGINT'));
