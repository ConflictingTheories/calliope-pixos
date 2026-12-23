# PixoSpritz PortMaster Package (Anbernic RG353V / ARM Linux)

Packaging scaffold for running `core-c` via **PortMaster** on Rockchip RK3566 handhelds (Anbernic RG353V, RG353M, Powkiddy RGB30) under ArkOS, Rocknix, or JELOS.

## Build for PortMaster (SDL2 + GLES)

```bash
cmake -S packages/core-c -B packages/core-c/build-arm-sdl2 \
  -DCMAKE_TOOLCHAIN_FILE=packages/core-c/toolchain-arm.cmake \
  -DPLATFORM_ARM_LINUX=ON \
  -DUSE_SDL2=ON \
  -DCMAKE_BUILD_TYPE=Release

cmake --build packages/core-c/build-arm-sdl2 --parallel
```

## On-Device Layout

```
/roms/ports/
├── pixospritz.sh               # Launcher script (this directory)
└── pixospritz/
    ├── pixos_engine            # Compiled aarch64 binary
    └── games/                  # Drop any .pxz PixoSpritz cartridges here
```

Portable save slots are stored under `~/.local/share/pixospritz/saves/<gameId>/` using the same JSON v1 schema as the Web Console and Desktop Player.
