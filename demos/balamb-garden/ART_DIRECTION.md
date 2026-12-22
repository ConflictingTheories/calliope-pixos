# Balamb Garden — Art Direction & Visual Bible

## 1. Core Aesthetic Fusion: Ivalice Meets Final Fantasy VIII

This project reimagines **Final Fantasy VIII** as a full-scale, deeply crafted pixel-art remake inside the PixoSpritz engine — preserving the pacing, tone, narrative weight, and architectural scale of the original game while rendering every character, enemy, portrait, and zone in a unified painterly pixel aesthetic.

**Aesthetic Pillars:**

- **Ivalice (_Final Fantasy Tactics_, _FFXII_, _Vagrant Story_)**: Warm hand-painted stone masonry, woven banners, brass & iron filigree, muted earthy greens/ochres balanced with regal cobalt, illuminated manuscript UI framing, and grounded political-academy gravitas.
- **Final Fantasy VIII**: Brushed SeeD steel, translucent cerulean glass walkways, the golden Balamb Garden crest, Mediterranean sunlit harbor cobbles, and ominous volcanic basalt.
- **Legend of Mana & Sword of Mana**: Lush botanical foliage, soft watercolor rim lighting, carved wood and gilded brass trims, expressive atmospheric mist and shadow depth.
- **Legend of Dragoon, Final Fantasy VII, Final Fantasy IX & FF Pixel Remasters**: Bold readable sprite silhouettes, warm-to-cool chiaroscuro shading, richly layered parallax foliage, and crisp ornamental combat UI.

---

## 2. Portrait Roster Status (`assets/art/portraits/`)

All portraits are staged as `256×256` RGBA PNGs framed cleanly for smooth watercolor rendering (`portraitStyle: 'smooth'` in HUD themes, avoiding muddy nearest-neighbor artifacts).

### Completed (13 / 15)

| Asset ID    | Character / GF                  | Status   |
| ----------- | ------------------------------- | -------- |
| `squall`    | Squall Leonhart                 | Complete |
| `quistis`   | Quistis Trepe                   | Complete |
| `zell`      | Zell Dincht                     | Complete |
| `selphie`   | Selphie Tilmitt                 | Complete |
| `cadet_m`   | Balamb SeeD Cadet (Male)        | Complete |
| `cadet_f`   | Balamb SeeD Cadet (Female)      | Complete |
| `ifrit`     | Guardian Force Ifrit            | Complete |
| `fujin`     | Fujin (Disciplinary Committee)  | Complete |
| `raijin`    | Raijin (Disciplinary Committee) | Complete |
| `kadowaki`  | Dr. Kadowaki                    | Complete |
| `ma_dincht` | Ma Dincht                       | Complete |
| `quezacotl` | Guardian Force Quezacotl        | Complete |
| `shiva`     | Guardian Force Shiva            | Complete |

### Pending Image Quota Reset (2 / 15)

- `seifer` — Seifer Almasy (coat collar, scar, arrogant half-smile in 1999 Nomura watercolor ink wash)
- `cid` — Headmaster Cid Kramer (round spectacles, academy robes, gentle troubled expression)

---

## 3. Queued Art Production Specs (Post-Quota Reset)

1. **Character & NPC Multi-Action Spritesheets (`4×5` Grid)**
   - **Style**: _Sword of Mana_ / _Final Fantasy Pixel Remaster_ proportioned pixel art with warm outline ink (deep indigo/umber, never harsh pure black) and readable headgear/weapons.
   - **Rows**:
     1. Row 0: Idle / Breathing (4 frames)
     2. Row 1: Walk South / North / West / East cycle (4 frames)
     3. Row 2: Battle Ready Stance (4 frames)
     4. Row 3: Attack / Gunblade Trigger / Strike Swing (4 frames)
     5. Row 4: GF Summon / Magic Cast / Victory Pose (4 frames)
   - **Roster**: `squall`, `quistis`, `zell`, `selphie`, `seifer`, `cadet_m`, `cadet_f`, `fujin`, `raijin`, `cid`, `kadowaki`, `ma_dincht`.

2. **Enemy & Guardian Force Combat Sheets**
   - **Targets**: `bite_bug`, `bomb`, `ifrit`, `shiva`, `quezacotl`, plus future Dollet / T-Rexaur / Elvoret encounters.
   - **Style**: _Legend of Dragoon_ / _FF9_ painterly contrast, glowing core highlights, multi-frame idle, windup, and signature attack animations.

3. **Environmental Tileset Atlases**
   - **`garden_hall` (`tiles/balamb_garden_tiles.png`)**: Brushed academy marble floors, cobalt-trimmed rugs, golden crest inlays, wrought-iron railings, indoor olive trees, stained skylight shadows.
   - **`peninsula_world` (`tiles/balamb_overworld_tiles.png`)**: Sun-drenched coastal grass (_Legend of Mana_ palette), Mediterranean limestone cliffs, shimmering cerulean ocean foam, dirt trails, cobblestone harbor plazas.
   - **`volcanic_cavern` (`tiles/fire_cavern_tiles.png`)**: Cracked obsidian basalt, cooling magma veins with ember glow, scorched stone bridges, crystal formations.

---

## 4. Per-Zone HUD & Menu Theme Palette

The PixoSpritz HUD theme system dynamically shifts framing, SVG corner ornaments, typography, surface textures, and bar colors via `pixos.set_hud_theme(...)` and `pixos.reset_hud_theme()` on zone entry:

| Zone Trigger                                 | Preset ID               | Visual Character                                                                                                                                                                                      |
| -------------------------------------------- | ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `zone/balamb_garden_load` (Manifest Default) | `cobalt-filigree`       | Gunmetal-cobalt lacquer gradient, antique gold SVG corner filigree (`filigree`), serif flourish headers (`flourish`), cloth weave micro-texture (`weave`), `◆` cursor, smooth rounded portrait frame. |
| `zone/overworld_load`                        | `storybook-walnut`      | Carved walnut leather & gilded botanical mana leaf corner ornaments (`leaf`), lattice texture, warm emerald HP bars, arched storybook portrait frame, `✦` cursor.                                     |
| `zone/balamb_town_load`                      | `illuminated-parchment` | Illuminated Ivalice vellum gradient, bronze bevel borders, wax-crimson accents, filigree corners, parchment grain, `☞` cursor, arched frame.                                                          |
| `zone/fire_cavern_load`                      | `obsidian-forge`        | Smoked obsidian gradient, forged steel riveted border (`rivets`), crimson glow & banner ribbon header, octagonal portrait frame, `⚔` cursor.                                                          |
