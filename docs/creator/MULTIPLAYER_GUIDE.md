# Multiplayer & Live Sessions Guide

PixoSpritz includes built-in WebSocket multiplayer synchronization so your `.pxz` worlds can host live social hubs, cooperative quests, and real-time minigames.

## 1. Enable Multiplayer in `manifest.json`

Add a `network` block to your project's `manifest.json`:

```json
{
  "title": "Lantern Plaza Online",
  "version": "1.0.0",
  "initialZones": ["plaza_hub"],
  "network": {
    "enabled": true,
    "url": "ws://localhost:8080",
    "authority": "server",
    "maxPlayers": 16,
    "tickRate": 20
  }
}
```

When `network.enabled` is `true` and `network.url` is set, `SpritzPlayer` connects to the PixoSpritz Server before loading the initial zone. If the server is unreachable, the world degrades gracefully to local single-player mode so players can still explore.

## 2. Start the Local Multiplayer Server

From the repository root (or your self-hosted deployment):

```bash
npm run start:server
```

The server listens on port `8080` by default and handles:

- **Zone Presence (`join-zone`, `zone-joined`, `player-joined`, `player-left`)** — players entering the same zone ID automatically see each other's sprites.
- **Avatar Sync (`update-avatar`, `avatar-updated`)** — position (`x, y, z`), direction, and animation frame broadcast at `tickRate`.
- **Shared World Actions (`action`, `custom-event`)** — broadcast emotes, switch flips, beacon lighting, or combat events across every client in the zone.
- **Shared Session Data (`shared-data-set`, `shared-data-get`)** — synchronize cooperative quest counters and room flags.

## 3. Scripting Multiplayer Events in PixoScript

Use `pixos.send_action(actionTable)` (alongside your `manifest.network` configuration and standard mode hooks) inside `setup.pxs` and `update.pxs`:

- **Co-op switches & beacons**: when a player activates a beacon, broadcast a custom event with the beacon ID and increment the shared counter.
- **Emotes & quick chat**: bind a key (for example `1`–`3` or `E`) to display a speech bubble above the player's avatar and broadcast the emote to remote players.
- **Zone portals**: walking through a portal calls `joinZone` for the destination zone and cleanly removes remote avatars from the previous zone.

## 4. Reference Demo: Lantern Plaza Online

Open `packages/demos/lantern-plaza-mp` in PixoSpritz Studio or play `lantern-plaza-mp.pxz` in two browser tabs side by side while `pixospritz-server` is running to test live avatar movement, cooperative lantern beacons, and cross-zone portals between **Lantern Plaza** and **Duel Courtyard**.
