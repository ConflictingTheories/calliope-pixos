# Creator Economy & Payout Mechanics

PixoSpritz is built around a transparent, creator-first marketplace for **`.pxz` cartridges**, **`.pxpack` asset kits**, and **`.pxa` avatar bundles**.

## Revenue Split (90 / 10)

- **Creators receive 90%** of every paid marketplace sale (`creatorCents = totalCents - Math.round(totalCents * 0.1)`).
- **PixoSpritz retains 10%** to fund hosting, R2 archive delivery, payment infrastructure, and platform development.
- Free items (`priceCents: 0`) have no platform fee and generate immediate download links with no checkout step.

## Publishing & Ownership

1. Sign in to the Creator Portal (`/creator`) or authenticate via `POST /api/auth/login`.
2. Upload your `.pxz` or `.pxpack` archive via `POST /api/creator/upload` or create a listing via `POST /api/creator/listings`.
3. Every listing is bound to the authenticated `creator_id` that created it. Updates (`PUT /api/creator/listings/:id`) and deletes (`DELETE /api/creator/listings/:id`) enforce strict creator ownership (`403` on mismatch).

## Checkout, Fulfillment & Downloads

1. Paid purchases create a pending order and redirect the buyer to **Stripe Checkout**.
2. Fulfillment occurs **only** after a verified Stripe `checkout.session.completed` webhook confirms `payment_status` is `paid` (or `no_payment_required`) and `amount_total` matches the order total.
3. Webhook events are deduplicated idempotently in `stripe_events` *after* fulfillment completes, preventing both double-fulfillment and lost orders on transient failures.
4. Fulfilled orders issue time-limited, atomic-counter download tokens (`GET /api/downloads/:token`, capped at `max_downloads`). Signed-in buyers can refresh expired download links via `POST /api/downloads/refresh`.

## Payouts & Refunds

- **Stripe Connect onboarding:** Creators connect a payout account via `POST /api/creator/stripe-connect` and inspect pending/disbursed balances at `GET /api/creator/payouts`.
- **Payout recording:** Each paid order records a `pending` row in `creator_payouts` for the creator's 90% share.
- **Refunds & chargebacks:** When Stripe delivers a `charge.refunded` webhook, the order is marked `refunded`, any un-disbursed `pending` payout rows for that order are marked `reversed`, and associated `download_tokens` are immediately revoked.
