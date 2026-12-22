/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Commands, Keymaps & Events Hook
 * ---------------------------------------------------------------
 * Wires map-editor commands, keyboard shortcuts, px:map-mode
 * cross-tool events, and pointer-up stroke cleanup.
 */

import { useEffect, useRef } from 'react';
import { setEditorMode, setTool, paintEnd, paintToolChange } from '../mapEditorMachines.js';
import { keymap } from '../../../shell/commands/keymap.js';
import { commands } from '../../../shell/commands/commands.js';

const MODE_IDS = [
  'tiles',
  'sprites',
  'objects',
  'animatedTiles',
  'lights',
  'portals',
  'attributes',
  'triggers',
  'skybox',
];

/**
 * React hook that manages map commands.
 * @param {{ rootRef: any, editorModeMachine: any, toolMachine: any, paintingMachine: any, [key: string]: any }} options - Options object.
 */
export function useMapCommands({
  rootRef,
  editorModeMachine,
  toolMachine,
  paintingMachine,
  mapHistory,
  strokeActiveRef,
  copyRef,
  pasteRef,
  setRectStart,
  setLineStart,
  setShowGrid,
  setLightsEnabled,
  setSprites,
  setSelectedSprite,
  selectedObject = null,
  setSelectedCell,
  setRightPanelOpen,
}) {
  const selectedObjectRef = useRef(selectedObject);
  selectedObjectRef.current = selectedObject;
  const setRightPanelOpenRef = useRef(setRightPanelOpen);
  setRightPanelOpenRef.current = setRightPanelOpen;

  useEffect(() => {
    const isMapActive = () => {
      const el = rootRef.current;
      if (!el || !el.isConnected) return false;
      return !el.closest('[hidden]');
    };
    const isTilesActive = () => isMapActive() && editorModeMachine.matches('tiles');
    const selectTileTool = tool => {
      setTool(toolMachine, tool);
      paintToolChange(paintingMachine);
      setRectStart(null);
      setLineStart(null);
    };

    const registerMapCmd = def => commands.register(def, { allowMultiple: true });
    const offs = [
      registerMapCmd({
        id: 'map.tool.select',
        title: 'Map: Select tool',
        group: 'map',
        shortcut: 'v',
        when: isMapActive,
        run: () => selectTileTool('select'),
      }),
      registerMapCmd({
        id: 'map.tool.paint',
        title: 'Map: Paint / Place tool',
        group: 'map',
        shortcut: 'p',
        when: isMapActive,
        run: () => selectTileTool('paint'),
      }),
      registerMapCmd({
        id: 'map.tool.erase',
        title: 'Map: Erase tool',
        group: 'map',
        shortcut: 'e',
        when: () =>
          isMapActive() &&
          !(editorModeMachine.matches('objects') && selectedObjectRef.current != null),
        run: () => selectTileTool('erase'),
      }),
      registerMapCmd({
        id: 'map.tool.pick',
        title: 'Map: Pick tool',
        group: 'map',
        shortcut: 'i',
        when: isMapActive,
        run: () => selectTileTool('pick'),
      }),
      registerMapCmd({
        id: 'map.tool.fill',
        title: 'Map: Flood fill',
        group: 'map',
        shortcut: 'f',
        when: isTilesActive,
        run: () => selectTileTool('fill'),
      }),
      registerMapCmd({
        id: 'map.tool.rect',
        title: 'Map: Rectangle fill',
        group: 'map',
        shortcut: 'r',
        when: isTilesActive,
        run: () => selectTileTool('rect'),
      }),
      registerMapCmd({
        id: 'map.tool.line',
        title: 'Map: Line tool',
        group: 'map',
        shortcut: 'm',
        when: isTilesActive,
        run: () => selectTileTool('line'),
      }),
      registerMapCmd({
        id: 'map.tool.height',
        title: 'Map: Height paint tool',
        group: 'map',
        shortcut: 'h',
        when: isTilesActive,
        run: () => selectTileTool('height'),
      }),
      registerMapCmd({
        id: 'map.toggle.grid',
        title: 'Map: Toggle grid',
        group: 'map',
        shortcut: 'g',
        when: isMapActive,
        run: () => setShowGrid(v => !v),
      }),
      registerMapCmd({
        id: 'map.toggle.lights',
        title: 'Map: Toggle lights preview',
        group: 'map',
        shortcut: 'l',
        when: isMapActive,
        run: () => setLightsEnabled(v => !v),
      }),
      registerMapCmd({
        id: 'map.copy-cell',
        title: 'Map: Copy selected cell',
        group: 'map',
        shortcut: 'ctrl+c',
        when: isMapActive,
        run: () => copyRef.current?.(),
      }),
      registerMapCmd({
        id: 'map.paste-cell',
        title: 'Map: Paste cell',
        group: 'map',
        shortcut: 'ctrl+v',
        when: isMapActive,
        run: () => pasteRef.current?.(),
      }),
      ...MODE_IDS.map((modeId, idx) =>
        keymap.register(
          `map.mode.${idx + 1}`,
          String(idx + 1),
          () => setEditorMode(editorModeMachine, modeId),
          { when: isMapActive, priority: 5 }
        )
      ),
      keymap.register('map.undo', 'ctrl+z', () => mapHistory.undo(), {
        when: () => isMapActive() && mapHistory.store.canUndo(),
        priority: 10,
      }),
      keymap.register('map.redo', 'ctrl+shift+z', () => mapHistory.redo(), {
        when: () => isMapActive() && mapHistory.store.canRedo(),
        priority: 10,
      }),
      keymap.register('map.redo-alt', 'ctrl+y', () => mapHistory.redo(), {
        when: () => isMapActive() && mapHistory.store.canRedo(),
        priority: 10,
      }),
    ];

    const onExternalMode = event => {
      if (!isMapActive()) return;
      const mode = event?.detail?.mode;
      if (mode && MODE_IDS.includes(mode)) {
        setEditorMode(editorModeMachine, mode);
      }
      const portalId = event?.detail?.portalId;
      if (portalId) {
        setEditorMode(editorModeMachine, 'portals');
        setSprites(current => {
          const idx = current.findIndex(s => s?.id === portalId);
          if (idx >= 0) {
            setSelectedSprite(idx);
            setRightPanelOpenRef.current?.(true);
          }
          return current;
        });
      }
      const replaceSprites = event?.detail?.replaceSprites;
      if (Array.isArray(replaceSprites)) {
        setSprites(replaceSprites);
        setSelectedSprite(null);
      }
      const addSprite = event?.detail?.addSprite;
      const selectSpriteId = event?.detail?.selectSpriteId;
      if (addSprite && addSprite.id) {
        setEditorMode(editorModeMachine, mode === 'portals' ? 'portals' : 'sprites');
        setSprites(current => {
          const existingIdx = current.findIndex(s => s?.id === addSprite.id);
          if (existingIdx >= 0) {
            setSelectedSprite(existingIdx);
            setRightPanelOpenRef.current?.(true);
            return current;
          }
          const next = [...current, addSprite];
          setSelectedSprite(next.length - 1);
          setRightPanelOpenRef.current?.(true);
          return next;
        });
        if (Array.isArray(addSprite.pos) && addSprite.pos.length >= 2) {
          setSelectedCell({ x: addSprite.pos[0], y: addSprite.pos[1] });
        }
      } else if (selectSpriteId) {
        setEditorMode(editorModeMachine, 'sprites');
        setSprites(current => {
          const idx = current.findIndex(s => s?.id === selectSpriteId);
          if (idx >= 0) {
            setSelectedSprite(idx);
            setRightPanelOpenRef.current?.(true);
            const target = current[idx];
            if (Array.isArray(target?.pos) && target.pos.length >= 2) {
              setSelectedCell({ x: target.pos[0], y: target.pos[1] });
            }
          }
          return current;
        });
      }
    };
    document.addEventListener('px:map-mode', onExternalMode);

    const handleMouseUp = () => {
      strokeActiveRef.current = false;
      paintEnd(paintingMachine);
    };
    window.addEventListener('mouseup', handleMouseUp);
    window.addEventListener('pointerup', handleMouseUp);
    window.addEventListener('blur', handleMouseUp);

    const modeUnsub = editorModeMachine.on(() => {
      if (!editorModeMachine.matches('tiles')) {
        strokeActiveRef.current = false;
        setRectStart(null);
        setLineStart(null);
        paintEnd(paintingMachine);
      }
    });

    return () => {
      offs.forEach(off => off());
      document.removeEventListener('px:map-mode', onExternalMode);
      window.removeEventListener('mouseup', handleMouseUp);
      window.removeEventListener('pointerup', handleMouseUp);
      window.removeEventListener('blur', handleMouseUp);
      modeUnsub();
    };
  }, [editorModeMachine, paintingMachine, toolMachine]);
}
