# pixospritz-edge

Cloudflare Workers edge backend for the PixoSpritz Ecosystem (`D1` + `R2` + `Durable Objects` + `Send Email` + `Stripe Connect`).

## Responsibilities

- **Authentication & Accounts (`src/lib/auth.js`, `src/lib/oauth.js`, `src/routes/auth.js`)**: Email/password registration (PBKDF2-SHA256, 100k iterations), email verification, password reset, JWT issuance/revocation, and OAuth sign-in.
- **Catalog, Publishing & Marketplace (`src/lib/catalog.js`, `src/lib/catalogPublish.js`, `src/lib/marketplace.js`)**: ZIP-validated `.pxz` / `.pxpack` uploads to R2, FTS5 search, 1–5 star reviews, remix lineage, and moderation reports.
- **Commerce & Payouts (`src/lib/commerce.js`, `src/lib/payouts.js`, `src/routes/commerce.js`)**: Stripe Checkout orders, idempotent webhook processing, entitlements, signed download tokens, and creator payouts.
- **Player Data & Pixoverse (`src/lib/playerData.js`, `src/lib/memoryCards.js`, `src/routes/player.js`)**: Cloud saves, `.pxa` Memory Cards, trophies, challenge runs, and cross-world `pxz://` portals.
- **Multiplayer & Live Premieres (`src/durable/ZoneRoomDO.js`, `src/lib/lobbies.js`, `src/routes/zones.js`)**: Low-latency WebSocket rooms backed by SQLite Durable Objects.

## Development & Deployment

```bash
# Run edge worker unit & hardening tests
npm test -- packages/edge

# Local Wrangler dev server
npm run dev -w pixospritz-edge

# Apply D1 migrations & deploy
npm run cf:migrate
npm run cf:deploy
```

Database migrations live in the root `migrations/` directory and Cloudflare bindings are configured in `wrangler.toml`.
