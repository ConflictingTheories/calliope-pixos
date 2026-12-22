# Contributing to PixoSpritz

## Prerequisites

- **Node.js** `>= 22.0.0`
- **npm** `>= 10.0.0`

## Common Commands

```bash
npm install

# Development servers
npm run dev:editor      # PixoSpritz Studio IDE
npm run dev:console     # Web Console Player
npm run start:server    # WebSocket multiplayer & ecosystem server

# Regenerating derived artifacts
node scripts/build-templates.mjs   # Rebuild & validate split editor starter templates
node scripts/build-catalog.mjs     # Rebuild website/catalog.json from demos/

# Verification & CI gates
npm run format                     # Apply Prettier formatting
npm run format:check               # Check formatting
npm run lint                       # ESLint budget check
npm test                           # Vitest unit & integration suite
npm run contracts                  # Package manifest & export contracts
node packages/specs/conformance/runner.js  # Cross-engine spec conformance
npm run build                      # Ordered workspace build
npm run verify                     # Full CI gate (all of the above + link & secret scans)
```

## Pull Request Checklist

1. Run `npm run verify` and confirm every step passes cleanly.
2. When modifying demos or templates, rebuild affected `.pxz` archives and re-run `node scripts/build-catalog.mjs` or `node scripts/build-templates.mjs`.
3. Keep all public terminology standardized on **Spritz (`.pxz`)** and **Universal Avatar (`.pxa`)**.
4. Ensure any new or edited Markdown documentation has zero broken relative links (enforced automatically by `scripts/verify.mjs`).
