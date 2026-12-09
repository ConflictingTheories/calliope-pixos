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

const Api = new API();

// Start the WebSocket server
Api.listen();

const port = process.env.PORT || 8080;
console.info(`[PixoSpritz Server] Running at http://localhost:${port}`);
console.info(`  • Marketing Site:    http://localhost:${port}/`);
console.info(`  • Creator Docs:      http://localhost:${port}/docs.html`);
console.info(`  • Asset Store:       http://localhost:${port}/store.html`);
console.info(`  • Game Store:        http://localhost:${port}/games.html`);
console.info(`  • Creator Dashboard: http://localhost:${port}/creator.html`);
console.info(`  • PixoSpritz Studio:  http://localhost:${port}/editor/`);
console.info(`  • PixoSpritz Console: http://localhost:${port}/console/`);

// Process action queue every 100ms
const queueInterval = setInterval(() => Api.processActionQueue(), 100);

// Graceful shutdown handlers
process.on('SIGTERM', () => {
  console.info('[PixoSpritz Server] SIGTERM received, shutting down...');
  clearInterval(queueInterval);
  Api.shutdown();
  process.exit(0);
});

process.on('SIGINT', () => {
  console.info('[PixoSpritz Server] SIGINT received, shutting down...');
  clearInterval(queueInterval);
  Api.shutdown();
  process.exit(0);
});
