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
├── App.js         # Main React application
├── index.js       # Entry point
└── ...
public/
├── index.html     # HTML template
└── pixospritz/    # Sample game content
```

## Dependencies

- `pixospritz-core` - Core engine
- `pixoscript` - Scripting engine
- React 17

## Game Loading Modes

The console opens to a game chooser and supports two ways to load games:

1. **Game package**: Select a `.pxz` or `.zip` file. The console inspects its root `manifest.json`, validates package references, and then opens it in the player.

2. **Manifest URL**: Enter a hosted manifest URL in the chooser. Manifest-relative assets are loaded from the same package location.

For direct links, pass an explicit manifest query parameter, for example `?manifest=https%3A%2F%2Fexample.com%2Fgame%2Fmanifest.json`. With no manifest parameter, the console does not select or start a bundled example game.
