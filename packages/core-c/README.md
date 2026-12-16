# PixoSpritz Native C Engine (`packages/core-c`)

> **Status: Experimental / Frozen for v1.0** — `packages/core-js` (WebGL2 via browser and Electron desktop) is the canonical v1.0 runtime. `core-c` and native ARM handheld targets are frozen as experimental until after web/desktop v1.0 launches.

Native C99 / OpenGL / GLFW implementation of the PixoSpritz runtime, targeting desktop systems and embedded ARM devices.

## Build Requirements

- CMake `>= 3.16`
- C compiler (`clang` or `gcc`)
- OpenGL / GLFW / GLEW development libraries
- Lua 5.4 development headers/libraries (sandboxed via `src/scripting/lua_sandbox.c`)

## Building

```bash
cd packages/core-c
./build.sh
```

Or invoke CMake directly:

```bash
cmake -S packages/core-c -B packages/core-c/build
cmake --build packages/core-c/build
```

For ARM cross-compilation, see `toolchain-arm.cmake` and [`docs/internal/CROSS_PLATFORM_PARITY.md`](../../docs/internal/CROSS_PLATFORM_PARITY.md).

## Running C Conformance Tests

```bash
cmake -S packages/core-c -B packages/core-c/build
cmake --build packages/core-c/build
ctest --test-dir packages/core-c/build --output-on-failure
```

Shared C constants and specs are generated from `packages/specs` via `node packages/specs/scripts/generate-c-headers.cjs`.
