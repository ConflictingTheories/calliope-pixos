# PixoSpritz Canonical Glossary

One noun per concept across PixoSpritz Studio, PixoSpritz Console, documentation, templates, error messages, and marketing copy.

| Canonical Term          | Definition                                                                                                                                                         | Retire / Avoid                                                  |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------- |
| **PixoSpritz**          | The platform and ecosystem                                                                                                                                         | Pixospritz, Pixos                                               |
| **2.5HD**               | Crisp nearest-neighbor 2D pixel sprites staged inside real-time lit 3D tile dioramas with WebGL2 shadows, HDR bloom, volumetric fog, and tilt-shift depth of field | Using "2.5HD" without explaining the lit-pixel 3D diorama style |
| **Pixoverse**           | The whole 2.5HD multiverse: every Spritz, Shared Universe, and .pxa avatar on PixoSpritz                                                                           | SVRN (as a public brand), "the metaverse"                       |
| **PixoSpritz Studio**   | The browser/desktop authoring IDE                                                                                                                                  | Spritz Studio, Editor, IDE (alone)                              |
| **Spritz (`.pxz`)**     | The portable archive file format containing a playable world                                                                                                       | pixozine (as file format), package (in user-facing copy)        |
| **Cartridge**           | The human-friendly metaphor for a finished `.pxz` spritz                                                                                                           | Using "cartridge" as a file extension                           |
| **PixoSpritz Console**  | The web player and hub launcher                                                                                                                                    | Online Console, Web Player                                      |
| **PixoSpritz Player**   | The standalone desktop and handheld runtime                                                                                                                        | Console (for desktop), emulator                                 |
| **PixoSpritz Hub**      | The upcoming online catalog and hosting surface                                                                                                                    | Storefront                                                      |
| **Shared Universe**     | A curated lore-world inside the Pixoverse that multiple creators build within                                                                                      | Multiverse (as a Shared Universe synonym)                       |
| **PixoScript (`.pxs`)** | The Lua-syntax scripting language for events, triggers, and modes                                                                                                  | PixosScript, raw Lua (when referring to `pixos.*` scripts)      |
| **SpritzCut (`.pxc`)**  | The live-world cutscene DSL and visual timeline format                                                                                                             | Cutscene JSON                                                   |
| **Avatar (`.pxa`)**     | A portable Bring-Your-Own-Character bundle that travels across worlds                                                                                              | Character zip                                                   |
| **Zone / Map**          | A playable 2.5D/3D stage inside a spritz (`maps/<id>/`)                                                                                                            | Level, room (as schema term)                                    |
| **Portal**              | A link between two zones inside a spritz, or a federated `pxz://` link to another world                                                                            | Warp, door trigger                                              |
| **Mode**                | A scriptable gameplay loop (`modes/<name>/{setup,update,teardown}.pxs`)                                                                                            | Scene type, engine mode                                         |
| **Tileset / Tile**      | A palette of 2.5D/3D geometry + texture blocks painted onto a zone grid                                                                                            | Spritesheet (for map tiles)                                     |

| **Workspace** | One of the 7 Studio tool groups in the left rail (`World`, `Tiles`, `Chars`, `Story`, `Systems`, `UI`, `Code`) | Perspective (in user-facing copy) |
| **Band** | Semantic grouping of Workspaces in the left rail (`Space`, `Play`, `Tech`) | Spatial / Narrative / Logic (in UI copy) |
| **Perspective** | Internal legacy grouping (`world`, `story`, `craft`, `code`) retained for code compatibility | Exposing "Perspective" in user-facing UI or tutorials |
| **Playtest** | Launching the active zone or full spritz directly from Studio (`Ctrl+T`) | Preview run, test mode |
| **Asset** | Any file stored inside a `.pxz` spritz (map, sprite, tileset, script, audio, texture) | Resource blob |
| **Document / Tab** | An open editor tab bound to a workspace tool or project file | Window, pane |
| **Template** | A starter `.pxz` scaffold in Studio's New Project picker | Boilerplate, preset |
| **Calliope** | Original monorepo and engineering organization name (`calliope-pixos`) | Using "Calliope" as the public product name |

_Note on `pixozine`:_ Retired in user-facing copy in favor of **Spritz (`.pxz`)**, but retained as a supported legacy format alias in schema validation (`manifest.schema.json`), conformance fixtures, and MIME types (`application/x-pixozine+zip`) for backward compatibility.

## Documentation Source of Truth

- **Creator docs** live in `docs/creator/` and are synced directly into the website bundle via `packages/website/scripts/sync-docs.mjs`.
- **Format specifications** live in `docs/specifications/` and `packages/specs/`.
- **Engine & scripting references** live in `docs/scripting/` and `docs/internal/`.
