# pixospritz-server

WebSocket multiplayer zone server and ecosystem catalog API for PixoSpritz.

## Usage

```bash
# Start server (default port 8080)
npm run start:server

# Custom port
PORT=3000 npm run start:server
```

## WebSocket Protocol

Clients exchange JSON envelopes over WebSocket (`src/v2/api.js`, `src/v2/zoneHandler.js`):

```json
{ "type": "join-zone", "zoneId": "town-square" }
{ "type": "update-avatar", "x": 10, "y": 20, "facing": "S" }
```

Server events include `zone-joined`, `player-joined`, `player-left`, and `zone-state`. See [Multiplayer Guide](../../docs/creator/MULTIPLAYER_GUIDE.md) for the complete protocol reference.

## Operations

- `GET /api/health` — liveness summary (service version, payment configuration).
- `GET /metrics` (alias `/api/metrics`) — non-sensitive JSON: uptime, memory, store row counts, and live WebSocket/zone/session counters.
- `PIXOS_CORS_ORIGINS` — comma-separated allowlist for cross-origin REST calls. Unset means `*` in development and no cross-origin access in production (same-origin proxy recommended).
- `PIXOS_SHUTDOWN_DRAIN_MS` — bounded graceful-shutdown drain for HTTP/WebSocket work (default `10000`; exits non-zero if the drain times out).
- `TRUST_PROXY=1` — honor `X-Forwarded-For` / `X-Forwarded-Proto` behind a trusted load balancer.

## Structure

- `src/main.js`: HTTP + WebSocket server entry point
- `src/v2/`: WebSocket API router, `clientManager.js`, `zoneHandler.js`
- `src/ecosystem/`: Catalog and listing API (`ecosystemRouter.js`, `ecosystemStore.js`)
- `src/auth/`, `src/utils/`: Authentication, upload validation, and security helpers
