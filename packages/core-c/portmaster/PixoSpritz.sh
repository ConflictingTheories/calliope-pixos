#!/bin/bash
# PortMaster launcher for PixoSpritz (Anbernic RG353V / ArkOS / Rocknix / JELOS)
# Place `.pxz` cartridges in: /roms/ports/pixospritz/games/

XDG_DATA_HOME=${XDG_DATA_HOME:-$HOME/.local/share}

if [ -d "/opt/system/Tools/PortMaster/" ]; then
  controlfolder="/opt/system/Tools/PortMaster"
elif [ -d "/opt/tools/PortMaster/" ]; then
  controlfolder="/opt/tools/PortMaster"
elif [ -d "$XDG_DATA_HOME/PortMaster/" ]; then
  controlfolder="$XDG_DATA_HOME/PortMaster"
else
  controlfolder="/roms/ports/PortMaster"
fi

[ -f "$controlfolder/control.txt" ] && source "$controlfolder/control.txt"
[ -f "${controlfolder}/mod_${CFW_NAME}.txt" ] && source "${controlfolder}/mod_${CFW_NAME}.txt"

GAMEDIR="/$directory/ports/pixospritz"
GAMES_DIR="$GAMEDIR/games"
export PIXOS_SAVES_DIR="$XDG_DATA_HOME/pixospritz/saves"
export SDL_GAMECONTROLLERCONFIG="$sdl_controllerconfig"

mkdir -p "$GAMES_DIR" "$PIXOS_SAVES_DIR"
cd "$GAMEDIR" || exit 1

# Boot first available .pxz cartridge or fall back to bundled default
CARTRIDGE="${1:-}"
if [ -z "$CARTRIDGE" ]; then
  CARTRIDGE="$(ls "$GAMES_DIR"/*.pxz 2>/dev/null | head -n 1)"
fi

if [ -n "$CARTRIDGE" ]; then
  ./pixos_engine --cartridge "$CARTRIDGE" 2>&1 | tee "$GAMEDIR/log.txt"
else
  ./pixos_engine 2>&1 | tee "$GAMEDIR/log.txt"
fi
