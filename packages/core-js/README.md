# pixospritz-core

The core WebGL-based game engine for PixoSpritz.

## Features

- WebGL2 rendering with shader support
- Sprite and tileset management
- Map loading and rendering
- Entity/Actor system
- Event system (keyboard, mouse, touch, gamepad)
- Audio engine with Web Audio spatialization and stem mixing
- Cutscene player with DSL support
- HUD/UI overlay system

## Installation

```bash
npm install pixospritz-core
```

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

```
src/
├── components/     # React components (WebGLView)
├── engine/
│   ├── actions/    # Action system (prompt, delay, move, etc.)
│   ├── core/       # Core systems (render, HUD, audio)
│   ├── dynamic/    # Dynamic assets (sprites, maps, actors)
│   ├── events/     # Event handlers (menu, keyboard)
│   ├── scripting/  # Script execution engine
│   ├── shaders/    # GLSL shaders
│   └── utils/      # Utility functions
└── spritz/         # Spritz player integration
```

## Dependencies

- `pixospritz-math` - Math utilities
- `pixoscript` - Scripting engine
