# pixospritz-server

Dedicated **Networked Game Orchestration, Zone Synchronization & Lobby Gateway Server** for PixoSpritz. (Designed for hosting multiplayer and LAN by creators looking to self host)

Each networked PixoSpritz game points its `manifest.network.serverUrl` at a gateway host running an instance of `pixospritz-server`. All platform, community, store, marketplace, account, creator, and Stripe commerce functionality lives exclusively in [`packages/edge`](../edge) (Cloudflare Workers + D1 + R2).

## Usage

```bash
# Start full Game Gateway (WebSocket + Lobby/Zone HTTP orchestration)
npm run start:server

# Start minimal WebSocket-only Zone Relay
npm run start:relay -w pixospritz-server

# Custom port / region / game binding
PORT=8080 PIXOS_GATEWAY_REGION=us-west PIXOS_GAME_ID=lantern-plaza-mp npm run start:server
```

## HTTP Orchestration Endpoints

- `GET /api/health` (alias `/health`) — gateway liveness, region, game binding, and live room counts.
- `GET /api/metrics` (alias `/metrics`) — uptime, memory, and connected client / zone / lobby / session metrics.
- `GET /api/lobbies` — list discoverable public lobbies (filterable by `?zoneId=`, `?status=open|in_game`, `?q=`).
- `POST /api/lobbies` — allocate a public or private (join-code) game lobby.
- `GET /api/lobbies/:id` / `DELETE /api/lobbies/:id` — inspect or close a lobby.
- `GET /api/zones` / `GET /api/zones/:zoneId` — active multiplayer zones and player counts on this gateway.
- `GET /api/sessions` — active creator-hosted live sessions on this gateway.

## WebSocket Protocol

Clients exchange JSON envelopes over WebSocket (`src/v2/api.js`):

- **Lobbies**: `create-lobby`, `join-lobby`, `leave-lobby`, `list-lobbies`, `lobby-ready`, `lobby-start`, `lobby-kick`
- **Zones & Avatars**: `load-zone`, `join-zone`, `zone-state`, `zone-state-request`, `update-avatar`, `action`
- **Live Sessions**: `create-session`, `join-session`, `leave-session`, `end-session`, `session-commentary`, `session-cue`, `session-role`, `list-sessions`
- **Social & Sync**: `chat-message`, `speech-bubble`, `turn-command-batch`, `turn-commit`, `session-vote`, `shared-data-upload`, `shared-data-list`, `custom-event`

See [Multiplayer Guide](../../docs/creator/MULTIPLAYER_GUIDE.md) for the complete protocol reference.

## Environment Variables

- `PORT` — bind port (default `8080`, or `8081` for `relayMain.js`).
- `JWT_SECRET` — shared secret for verifying signed player/host JWTs (required in production).
- `PIXOS_GAME_ID` — optional cartridge ID bound to this gateway instance.
- `PIXOS_GATEWAY_REGION` — gateway region tag reported in `/api/health` and lobbies.
- `ALLOWED_ORIGINS` / `PIXOS_CORS_ORIGINS` — comma-separated origin allowlist for WebSocket/HTTP CORS.
- `ADMIN_TOKEN` — optional bearer token for administrative lobby teardown.
- `PIXOS_SHUTDOWN_DRAIN_MS` — graceful shutdown drain timeout (default `10000`).
- `TRUST_PROXY=1` — trust `X-Forwarded-For` behind a reverse proxy or load balancer.

## Structure

- `src/main.js` — Game Gateway entry point (WebSocket + Lobby/Zone HTTP API)
- `src/relayMain.js` — Minimal WebSocket-only zone relay entry point
- `src/v2/` — `api.js`, `lobbyHandler.js`, `lobbyRouter.js`, `zoneHandler.js`, `sessionHandler.js`, `clientManager.js`, `sharedStore.js`
- `src/auth/`, `src/utils/` — JWT verification, rate limiting, message validation, connection tracking, and state store
