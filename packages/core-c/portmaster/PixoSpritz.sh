#!/bin/bash
# PortMaster Launcher Script for PixoSpritz Native C Console
# Target: Anbernic RG353V (RK3566 / Cortex-A55 / Mali-G52 / ArkOS / Rocknix / JELOS)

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
mkdir -p "$GAMEDIR/games" "$GAMEDIR/saves"

export PIXOS_GAMES_DIR="$GAMEDIR/games"
export PIXOS_SAVES_DIR="$GAMEDIR/saves"
export SDL_GAMECONTROLLERCONFIG="$sdl_controllerconfig"

cd "$GAMEDIR" || exit 1
$ESUDO chmod 666 /dev/uinput 2>/dev/null || true

./pixos_engine --games-dir "$PIXOS_GAMES_DIR" --saves-dir "$PIXOS_SAVES_DIR" 2>&1 | tee "$GAMEDIR/log.txt"
