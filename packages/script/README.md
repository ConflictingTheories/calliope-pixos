# pixoscript

Sandboxed Lua 5.4-compatible scripting parser and VM for the PixoSpritz game engine.

## Usage

```javascript
import { createEnv, Table, LuaError, utils } from 'pixoscript';

const env = createEnv();
const result = env
  .parse(
    `
  local x = 10
  local y = 20
  return x + y
`
  )
  .exec();
```

## Development

```bash
npm run build:script
npm test -- packages/script
```

## Documentation

- [PixoScript Engine API Reference](../../docs/scripting/PIXOSCRIPT_REFERENCE.md)
- [PixoScript Standard Library](../../docs/scripting/stdlib.md)
