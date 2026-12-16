# Zones, Maps, Lighting & Portals

In PixoSpritz, a world is made of one or more **Zones** (each stored in `maps/<zone-id>/`). Zones are linked together with **Portals** and visualized in the **World Overview** graph so you can design sprawling towns, multi-floor dungeons, or interconnected chapters cleanly.

---

## 1. Creating & Sculpting a Zone

1. Open the **World** perspective and click **New Asset** (`+`) -> **Map / Zone**.
2. Give your zone an ID (for example `lantern_square`) and pick a tileset.
3. In **Tiles Mode**, paint the floor (`P` or `F`), then switch to the **Height** tool (`H`) to raise terraces, stairs, cliffs, or walls.
4. Toggle **3D View** at any time to inspect elevation depth and camera sightlines.

### Setting the Player Spawn

Every starting zone should define a `defaultSpawn` in its Map Inspector (or `map.json`):

```json
{
  "defaultSpawn": { "x": 6, "y": 8, "facing": "Down" }
}
```

---

## 2. Atmosphere: Lighting & Skyboxes

- **Lights (`L`)**: Switch to **Entities Mode** or open the **Light Editor** to place warm lanterns, crystal glows, or ambient directional light. Adjust color, radius, and intensity while watching the 3D viewport update live.
- **Skyboxes**: Open **Skybox Presets** from the **World** rail to assign dawn, dusk, starlight, or custom PXSL (`.pxsl`) skyboxes to each zone independently.

---

## 3. Linking Zones with Portals

A **Portal** teleports the player from a doorway or trigger tile in one Zone to a target tile (or matching arrival portal) in another Zone.

### Visual Setup in the Portal Editor

1. Open your first zone (e.g., `lantern_square`) and select the **Portal Editor** tool (or switch the Map Editor to **Portals** mode).
2. Click **Add Portal** and configure:
   - **Portal ID**: `to_inn`
   - **Position**: Tile `(X, Y, Z)` of the doorway
   - **Target Map**: `hearth_inn`
   - **Target Portal**: `from_square`
3. Open `hearth_inn`, create the matching arrival portal `from_square` pointing back to `lantern_square` -> `to_inn`.
4. Open **World Overview** to verify the two-way link on your visual zone graph!

### Conditional Portals with PixoScript

Want a door to stay locked until the player finds a key or flips a State Database flag? Attach a `.pxs` script to the doorway trigger:

```lua
-- triggers/sanctum_gate.pxs
return function(ctx)
  if pixos.get_flag("has_ember_key") then
    pixos.play_sfx("audio/door_open.ogg")
    pixos.play_transition("iris_out", { duration = 450 })
    pixos.transition_zone("ember_sanctum")
  else
    pixos.show_dialogue("System", "The Sanctum Gate is sealed. Find the Ember Key first.")
  end
end
```

---

## 4. Cross-Spritz Community Portals (`pxz://`)

If you are collaborating inside a **Community Shared Universe**, you can link a portal directly to another creator's published spritz using a `pxz://` target URI in the Portal Editor. When players step through, their portable **`.pxa` Avatar** and compatible universe flags travel with them.
