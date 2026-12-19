# Multiplayer & Live Sessions Guide

PixoSpritz includes built-in WebSocket multiplayer synchronization — backed by either **Cloudflare Durable Objects (`ZoneRoomDO`)** at the global edge or the self-hosted Node relay (`packages/server`) — so `.pxz` worlds can host live social hubs, cooperative quests, Live Premieres, and real-time minigames.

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

When `network.enabled` is `true` and `network.url` is set, `SpritzPlayer` connects before loading the initial zone. If the relay is unreachable, the world degrades gracefully to local single-player mode so players can still explore.

## 2. Cloudflare Durable Objects (`ZoneRoomDO`) & Local Relay

### Global Edge (`packages/edge`)

Each `zoneId` maps to an isolated **`ZoneRoomDO`** Durable Object (`ZONE_ROOMS` binding in `wrangler.toml`):

- **WebSocket Endpoint**: `GET /ws/zone/:zoneId` (hibernatable WebSocket room with zero idle cost).
- **Live Room Status**: `GET /api/zones/:zoneId/status` (returns `zoneId`, `playerCount`, `hostId`, and `version`).
- **Authoritative Validation**: 30Hz per-client rate limiting, anti-speedhack step checks (`avatar-update-rejected` with `ackSeq`), compact `avatar-delta` broadcasts, and automatic host failover on disconnect.
- **Live Chat & Floating Bubbles**: Relays sanitized `chat-message` frames (max 300 chars) and `speech-bubble` frames across the room.
- **Live Director Sessions**: Relays `session-commentary`, `session-cue`, and `session-vote` events.

### Local Self-Hosted Relay (`packages/server`)

From the repository root:

```bash
npm run start:server
```

The server listens on port `8080` (`ws://localhost:8080`) and implements the same zone presence, avatar sync, `chat-message`, `speech-bubble`, action, and shared-data protocol.

## 3. Smooth Netcode Feel

`NetworkManager` and `NetworkAvatarManager` include:

- **100ms Snapshot Interpolation**: Remote avatars buffer incoming transforms and smoothly interpolate positions rather than snapping at 10–20Hz.
- **Prediction & Reconciliation**: Local movement records sequenced inputs (`seq`), and server `avatar-update-rejected` frames reconcile smoothly using `ackSeq` instead of hard rubber-banding.
- **Exponential-Backoff Auto-Reconnect**: Drops trigger automatic reconnect attempts with jitter and optional session resume tokens.

## 4. Zone Chat, Greetings & Floating Speech Bubbles

Players and scripts can communicate in-scene without opening a modal dialogue box:

- **Zone Chat Drawer**: Press the bound `chat` key (or call `pixos.open_chat()`) to open the Zone Chat drawer. Submitting a message logs it to room history, floats a speech bubble above the player's avatar, emits `chat:message` for script listeners, and broadcasts `chat-message` to every peer in the zone.
- **Floating Speech Bubbles**: Call `pixos.say('avatar', 'LFG!', { style = 'emote', broadcast = true })` or `pixos.set_greeting('avatar', 'Trading potions!')` to float a styled bubble above any sprite or 3D object.
- **Interactive Riddles & Passwords**: Call `pixos.prompt_input('Speak the password:', { password = true })` for gated doors, NPC riddles, or custom naming — gameplay input locks automatically via `UiFocusManager` while typing.

## 5. Reference Demo: Lantern Plaza Online

Open `packages/demos/lantern-plaza-mp` in PixoSpritz Studio or play `lantern-plaza-mp.pxz` in two browser tabs side by side while `pixospritz-server` (or `wrangler dev`) is running to test live avatar movement, zone chat, floating bubbles, cooperative lantern beacons, and cross-zone portals between **Lantern Plaza** and **Duel Courtyard**.
