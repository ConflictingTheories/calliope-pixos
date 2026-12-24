# @pixospritz/tokens

Unified CSS custom properties (`tokens.css`) shared across **PixoSpritz Studio** (`packages/editor`), **PixoSpritz Console** (`packages/console`), **Shared UI** (`packages/ui`), and the **PixoSpritz Website** (`packages/website`).

## Usage

```css
@import '@pixospritz/tokens/tokens.css';
```

All UI surfaces in Studio, Console, and Website should consume semantic CSS variables (`var(--ps-*)`) defined in `tokens.css` rather than hardcoding raw hex values.

## Notes

- Zero runtime dependencies.
- `packages/website/scripts/sync-docs.mjs` copies `tokens.css` into `packages/website/css/tokens.css` during site builds.
