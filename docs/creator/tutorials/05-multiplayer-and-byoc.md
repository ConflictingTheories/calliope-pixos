# Tutorial 5: Multiplayer & Portable `.pxa` Avatars (BYOC)

**Time:** ~15 minutes  
**Workspaces:** Chars · Code  
**Goal:** Configure live WebSocket multiplayer, design a modular character in **Chars**, and export a portable `.pxa` BYOC avatar.

## 1. Enable Multiplayer in `manifest.json`

Add a `network` block to `manifest.json` (see `packages/demos/lantern-plaza-mp` for a complete reference):

```json
"network": {
  "enabled": true,
  "url": "ws://localhost:8080",
  "authority": "server",
  "maxPlayers": 16,
  "tickRate": 20
}
```

Start the local multiplayer server in a terminal:

```bash
npm run start:server
```

When two browser tabs open your `.pxz` in **PixoSpritz Console**, both players see live synchronized avatars, emotes, and shared zone events.

## 2. Design a Modular Character in Chars

1. Switch to **Chars -> Designer** (`character-builder`).
2. Layer **Body**, **Hair**, **Eyes**, **Outfit**, **Cloak**, and **Weapon** sheets onto the shared pixel grid.
3. Preview idle and 4-directional walk cycles in **Chars -> .pxa Viewer**.

## 3. Export & Import a `.pxa` Universal Avatar

1. Click **Export `.pxa` Avatar** — the engine bundles `avatar.json` plus all visual assets via `AvatarBundleManager` into a canonical `.pxa` archive.
2. Open **PixoSpritz Console**, boot any BYOC-enabled spritz (for example, _Emberfall Haven_ or _Lantern Plaza Online_), and open **Saves & Avatar -> Load `.pxa` Avatar**.
3. Your custom character enters the world while respecting the game's `manifest.byoc` policy (`base-only`, `universe`, `unrestricted`, or `custom`).

## 4. Package Your Finished Spritz

Click **Export -> Export `.pxz`** in Studio. Your single `.pxz` cartridge runs in the Web Console (`packages/console`) and Electron Desktop Player (`packages/player-desktop`), while `packages/core-c` serves as a reference C / OpenGL ES / Lua 5.4 runtime.

## Next Step

Continue to [Tutorial 6: Tilesets, Multi-Cell Selection & 3D Block Geometry](06-tileset-and-3d-blocks.md).
