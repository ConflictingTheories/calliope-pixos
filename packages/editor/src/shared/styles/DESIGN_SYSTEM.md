# PixoSpritz Editor — Canonical Design Tokens (P2-08)

## Brand direction (Kyle, 2026-10-06)

**Primary is ACHROMATIC** — not teal, not pink. `--color-brand-primary`
is a high-contrast neutral (`#ececf1`, near-white) with dark text
(`--color-on-brand-primary`). Chromatic accents (teal secondary, pink
accent, amber warm) are secondary and minimal. This reconciles the old
pink-vs-teal-vs-indigo conflict: there is exactly one primary now.

**Canonical token tree:** `src/shared/styles/`

- `design-system.css` — CSS custom properties (`--color-*`, `--space-*`,
  `--radius-*`, …). This is the single source of truth for editor token _names_.

Shared UI primitives (`Button`, `Input`, `Modal`, `Field`, `EmptyState`,
`Badge`, `Spinner`, `ProgressBar`) live in `@pixospritz/ui`, and cross-app
tokens live in `@pixospritz/tokens`.

## Deleted duplicates

- `packages/editor/src/onboarding/FirstTimeWizard.jsx` — unused; `app.jsx` imports
  `src/onboarding/FirstTimeWizard.jsx`.
- `packages/ui/src/index.jsx` — unused JS token re-export; CSS tokens
  come from `design-system.css` and components from `@pixospritz/ui`.
