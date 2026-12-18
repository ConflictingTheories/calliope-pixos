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

## Structure

- `src/main.js`: HTTP + WebSocket server entry point
- `src/v2/`: WebSocket API router, `clientManager.js`, `zoneHandler.js`
- `src/ecosystem/`: Catalog and listing API (`ecosystemRouter.js`, `ecosystemStore.js`)
- `src/auth/`, `src/utils/`: Authentication, upload validation, and security helpers
