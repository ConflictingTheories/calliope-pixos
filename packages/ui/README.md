# @pixospritz/ui

Shared React 18 design-system primitives, Studio shell navigation components, and the Runtime Tactical HUD overlay shared across **PixoSpritz Studio** (`packages/editor`) and **PixoSpritz Console** (`packages/console`).

## Exports

- `@pixospritz/ui`: Core Studio primitives (`Button`, `SegmentedControl`, panels, inputs, dialogs) and navigation components (`src/studio/navigation/`).
- `@pixospritz/ui/runtime`: Runtime HUD overlay (`TacticalHudOverlay`), touch/gamepad virtual controls (`HudTouchControls`), and declarative HUD themes (`hudThemes.js`).

## Testing

```bash
npm test -- packages/ui
```

All styling consumes semantic CSS custom properties from `@pixospritz/tokens`.
