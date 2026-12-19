# Creator Economy, Marketplace & Pixoverse Mechanics

PixoSpritz is built around a transparent, creator-first Cloudflare Edge marketplace (Workers + D1 + R2 + Durable Objects) for **`.pxz` cartridges**, **`.pxpack` asset kits**, and **`.pxa` avatar bundles**.

## Revenue Split (90 / 10)

- **Creators receive 90%** of every paid marketplace sale (`creatorCents = totalCents - Math.round(totalCents * 0.1)`).
- **PixoSpritz retains 10%** to fund hosting, R2 archive delivery, payment infrastructure, and platform development.
- Free items (`priceCents: 0`) have no platform fee and generate immediate download links with no checkout step.

## Publishing, Archive Validation & Ownership

1. Sign in to the Creator Portal (`/creator`) or authenticate via `POST /api/auth/login`.
2. Upload your `.pxz` or `.pxpack` archive via `POST /api/creator/upload` or create a listing via `POST /api/creator/listings` (supports semantic `version` and optional `remixOfId` lineage).
3. Every uploaded archive passes zero-dependency Edge ZIP validation (`archiveValidator.js`) that rejects malformed ZIP headers, zip-slip path traversal (`../`, absolute paths), and zip-bomb payloads before writing to R2.
4. Every listing is bound to the authenticated `creator_id` that created it. Updates (`PUT /api/creator/listings/:id`) and deletes (`DELETE /api/creator/listings/:id`) enforce strict creator ownership (`403` on mismatch).

## Reviews, Remix Lineage & Real Download Telemetry

- **Real Download Counts**: Redeeming a download token (`GET /api/downloads/:token`) atomically increments `catalog_items.download_count`, aggregated live in `GET /api/creator/dashboard`.
- **1–5 Star Reviews & Ratings**: Players can post or update reviews via `POST /api/catalog/:id/reviews` and fetch them via `GET /api/catalog/:id/reviews`; aggregate `ratingAvg` and `ratingCount` are surfaced on every catalog item.
- **Remix / Fork Lineage**: Cartridges published with `remixOfId` are indexed and discoverable via `GET /api/catalog/:id/remixes`.

## Checkout, Fulfillment & Downloads

1. Paid purchases create a pending order and redirect the buyer to **Stripe Checkout**.
2. Fulfillment occurs **only** after a verified Stripe `checkout.session.completed` webhook confirms `payment_status` is `paid` (or `no_payment_required`) and `amount_total` matches the order total.
3. Webhook events are deduplicated idempotently in `stripe_events` _after_ fulfillment completes, preventing both double-fulfillment and lost orders on transient failures.
4. Fulfilled orders issue time-limited, atomic-counter download tokens (`GET /api/downloads/:token`, capped at `max_downloads`). Signed-in buyers can refresh expired download links via `POST /api/downloads/refresh`.

## Trust & Safety Moderation & Rate Limiting

- **User Reports**: Authenticated users can report broken or abusive listings, reviews, universes, or users via `POST /api/moderation/reports`.
- **Admin Moderation Queue**: Admins review open reports via `GET /api/admin/moderation/reports?status=open` (`X-Admin-Token`).
- **Distributed Rate Limiting**: Write and auth endpoints use Cloudflare's native `RATE_LIMITER` binding when provisioned (falling back to a bounded isolate bucket in local dev).

## Pixoverse Inter-Cartridge Portals

Shared Universes (`/api/community/universes`) support registered inter-cartridge portals:

- `GET /api/community/universes/:slug/portals` lists active `pxz://<universe>/<targetItemId>#<targetZoneId>` portals and allowed `transferKeys`.
- `POST /api/community/universes/:slug/portals` registers a portal linking a source cartridge portal ID to a destination cartridge zone.

## Payouts & Refunds

- **Stripe Connect onboarding:** Creators connect a payout account via `POST /api/creator/stripe-connect` and inspect pending/disbursed balances at `GET /api/creator/payouts`.
- **Payout recording:** Each paid order records a `pending` row in `creator_payouts` for the creator's 90% share.
- **Refunds & chargebacks:** When Stripe delivers a `charge.refunded` webhook, the order is marked `refunded`, any un-disbursed `pending` payout rows for that order are marked `reversed`, and associated `download_tokens` are immediately revoked.
