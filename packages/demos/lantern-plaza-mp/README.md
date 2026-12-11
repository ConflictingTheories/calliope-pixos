# Lantern Plaza Online (`lantern-plaza-mp`)

Real-time multiplayer showcase `.pxz` spritz backed by `pixospritz-server` WebSocket sync.

## Features

- **Live Avatar Sync**: Connect two or more browser tabs (or Desktop Console windows) to see remote players move across `plaza_hub` and `duel_courtyard` in real time.
- **Cooperative Lantern Beacons**: Light all three plaza beacons (`beacon_west`, `beacon_east`, `beacon_south`) together.
- **Live Emotes & Particles**: Press `1`, `2`, or `3` to trigger chimes and particle bursts.
- **Graceful Single-Player Fallback**: If the WebSocket server is offline, the world still loads and plays locally.

## Running Locally

1. Start the multiplayer server:
   ```bash
   npm run start --workspace=pixospritz-server
   ```
2. Open two tabs of the Console Player pointing to `lantern-plaza-mp.pxz`.
3. Rebuild the `.pxz` archive after editing:
   ```bash
   node packages/demos/lantern-plaza-mp/build-archive.mjs
   ```
