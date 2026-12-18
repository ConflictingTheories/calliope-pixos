# pixospritz-console

Web player and cartridge launcher for running PixoSpritz `.pxz` games in the browser.

## Development

```bash
npm run dev:console
npm run build:console
npm test -- packages/console
```

## Structure

```text
src/
├── App.jsx            # Main React 18 player shell
├── components/        # LauncherView, PlayingView, StartMenuOverlay, modals
├── hooks/             # Cartridge loading & validation hooks
├── manifestUrl.js     # URL, embed mode, and asset path resolution
├── memoryCardVault.js # Local/cloud memory card persistence
├── index.jsx          # Vite entry point
└── index.css          # Player chrome & kiosk styling
```

## Game Loading Modes

1. **Game package**: Select a `.pxz` or `.zip` file. The console inspects its root `manifest.json`, validates package references, and boots the game.
2. **Manifest URL**: Pass `?manifest=<encoded-url>` or enter a hosted manifest URL in the launcher.
