# pixospritz-math

Shared vector and 4x4 matrix math library for PixoSpritz.

## Usage

```javascript
import { V3, vec3, Vector, Vector4, Matrix4 } from 'pixospritz-math';

// Functional 3D vector helpers
const a = vec3(1, 2, 3);
const b = V3.normalize(vec3(0, 0, -1));

// Vector and Matrix4 utilities
const pos = new Vector(1, 2, 3);
const proj = Matrix4.perspective(Math.PI / 4, 16 / 9, 0.1, 100);
```

## Development

```bash
npm test -- packages/math
npm run contracts
```
