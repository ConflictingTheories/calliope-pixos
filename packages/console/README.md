# pixospritz-console

Web player for running PixoSpritz games.

## Features

- Play PixoSpritz games in the browser
- Load game packages from URLs or local files
- Support for keyboard, mouse, touch, and gamepad input
- Fullscreen mode

## Installation

```bash
npm install pixospritz-console
```

## Development

```bash
# Start development server
npm run dev

# Build for production
npm run build

# Run tests
npm run test
```

## Package Structure

```
src/
├── App.jsx            # Main React 18 player shell
├── components/        # LauncherView, PlayingView, TouchPad, modals
├── hooks/             # Cartridge loading & validation hooks
├── manifest-url.js    # URL, embed mode, and asset path resolution
├── index.jsx          # Vite entry point
└── index.css          # Player chrome & kiosk styling
index.html             # Vite HTML entry
```

## Dependencies

- `pixospritz-core` — Core WebGL2 engine & `SpritzPlayer`
- `prop-types` — Component prop validation
- React 18 & Vite

## Game Loading Modes

The console opens to a game chooser and supports two ways to load games:

1. **Game package**: Select a `.pxz` or `.zip` file. The console inspects its root `manifest.json`, validates package references, and then opens it in the player.

2. **Manifest URL**: Enter a hosted manifest URL in the chooser. Manifest-relative assets are loaded from the same package location.

For direct links, pass an explicit manifest query parameter, for example `?manifest=https%3A%2F%2Fexample.com%2Fgame%2Fmanifest.json`. With no manifest parameter, the console does not select or start a bundled example game.
