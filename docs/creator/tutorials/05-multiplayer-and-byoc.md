# Tutorial 5: Multiplayer & Portable `.pxa` Avatars (BYOC)

**Time:** ~15 minutes  
**Workspaces:** Chars · Code  
**Goal:** Configure live WebSocket multiplayer, design a modular character in **Chars**, and export a portable `.pxa` BYOC avatar.

## 1. Enable Multiplayer in Project Settings

Open **World → Project Settings → Multiplayer** (or edit `manifest.json` directly — open **Lantern Plaza Online** from the PixoSpritz Gallery and click **Remix in Studio** for a complete working reference):

```json
"network": {
  "enabled": true,
  "authority": "server",
  "maxPlayers": 16,
  "tickRate": 20
}
```

When you publish your cartridge to your **PixoSpritz account** (or test a shared room link in **PixoSpritz Console**), PixoSpritz automatically provisions live cloud multiplayer rooms so players see synchronized avatars, emotes, and shared zone events with zero server setup.

## 2. Design a Modular Character in Chars

1. Switch to **Chars → Designer** (`character-builder`).
2. Layer **Body**, **Hair**, **Eyes**, **Outfit**, **Cloak**, and **Weapon** sheets onto the shared pixel grid.
3. Preview idle and 4-directional walk cycles in **Chars → .pxa Viewer**.

## 3. Export & Import a `.pxa` Universal Avatar

1. Click **Export `.pxa` Avatar** — Studio bundles `avatar.json` plus all visual layers into a portable `.pxa` Memory Card archive.
2. Open **PixoSpritz Console** (online or in the desktop app), boot any BYOC-enabled Spritz (for example, _Emberfall Haven_ or _Lantern Plaza Online_), and insert your `.pxa` card in the **Memory Card Bay**.
3. Your custom character enters the world while respecting the game's `manifest.byoc` policy (`base-only`, `universe`, `unrestricted`, or `custom`).

## 4. Package & Publish Your Finished Spritz

Click **Export → Export `.pxz`** in Studio (or publish straight to your **PixoSpritz Creator Portal**). Your single `.pxz` cartridge plays identically in **PixoSpritz Console** on the web and in the downloadable **PixoSpritz Desktop App**.

## Next Step

Continue to [Tutorial 6: Tilesets, Multi-Cell Selection & 3D Block Geometry](06-tileset-and-3d-blocks.md).
