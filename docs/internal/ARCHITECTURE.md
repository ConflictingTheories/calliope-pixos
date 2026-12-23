# Monorepo Architecture

PixoSpritz is organized as an npm workspaces monorepo with strict unidirectional dependencies so shared specs, math, scripting, and UI primitives remain the single source of truth across runtimes.

## Dependency Graph

```text
packages/tokens    (@pixospritz/tokens canonical CSS design tokens)
packages/math      (Vector, Matrix4)
packages/specs     (Spritz v1.2.0 schemas, validator, migrations, BYOC, conformance)
packages/script    (PixoScript Lua-compatible parser & sandboxed VM)
packages/ui        (@pixospritz/ui shared design-system components)
        │
        ├──▶ packages/core-js          (WebGL2 engine, SpritzPlayer, PxcParser/PxcPlayer)
        │         ├──▶ packages/console        (Web .pxz player & catalog launcher)
        │         │         └──▶ packages/player-desktop (Tauri v2 wrapper & bundler)
        │         └──▶ packages/editor         (PixoSpritz Studio IDE)
        ├──▶ packages/core-c           (Native C / OpenGL ES / Lua 5.4 runtime)
        ├──▶ packages/edge             (Cloudflare Workers + D1 + R2 + Durable Objects ecosystem, marketplace, auth, billing & lobby API)
        ├──▶ packages/server           (Creator self-hosted LAN & dedicated WebSocket multiplayer game server)
        └──▶ packages/website          (Static portal, synced docs, catalog.json, ecosystem.json)
```

## Single-Source Catalog & Ecosystem Data

- `demos/*` (top-level beside `docs/`) contains the 24 playable showcase projects (22 public catalog worlds + 2 private library demos), `demos/packs/` asset kits, `demos/avatars/` sample `.pxa` files, and their built `.pxz` archives.
- `scripts/build-catalog.mjs` inspects `demos/*/manifest.json` and writes `packages/website/catalog.json` and `packages/console/public/demos/catalog.json`.
- `packages/website/data/ecosystem.json` is the canonical seed catalog for the Pixoverse website and `packages/edge` Cloudflare D1 marketplace seeding (`npm run cf:seed`).
- `packages/server` is strictly for creators to self-host LAN or dedicated multiplayer servers for their own games; it does not host marketplace, auth, or billing APIs.
- `scripts/build-templates.mjs` generates and schema-validates split starter templates (`packages/editor/src/data/templates-index.json` + `packages/editor/src/data/templates/*.json`).
- For full package-by-package responsibilities, see [`docs/PACKAGES.md`](../PACKAGES.md).

## Build Order

`npm run build` (`scripts/build.mjs`) builds packages in topological order: `math` → `specs` → `script` → `ui` → `core-js` → `console` → `editor` → `website`.
