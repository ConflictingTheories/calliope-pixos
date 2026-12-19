# pixospritz-core

Core WebGL2 game engine, `SpritzPlayer`, scripting bridge, and HUD/cutscene runtime for PixoSpritz.

## Usage

```jsx
import Pixos from 'pixospritz-core';

export function GameEmbed({ manifestUrl }) {
  return (
    <Pixos
      manifest={manifestUrl}
      width={640}
      height={360}
      showTouchControls="auto"
      onEngineReady={engine => {
        console.log('Engine ready:', engine);
      }}
    />
  );
}
```

## Package Structure

```text
src/
├── components/     # WebGLView (HUD overlay & themes live in @pixospritz/ui/runtime)
├── engine/
│   ├── actions/    # Action system (prompt, delay, move, etc.)
│   ├── core/       # Core systems (render, HUD, audio, cutscene, persistence, input)
│   ├── dynamic/    # Dynamic assets (sprites, maps, avatars)
│   ├── events/     # Event handlers (camera, menu)
│   ├── scripting/  # PixoScript interpreter & pixos.* bindings
│   ├── shaders/    # GLSL shaders
│   └── utils/      # Utility functions
└── spritz/         # SpritzPlayer loader & validation integration
```

## Development & Docs

```bash
npm run build:core-js
npm test -- packages/core-js
```

See [core-js Runtime Internals](../../docs/internal/CORE_JS_INTERNALS.md).
