/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Map Viewport Context Menu
 * ---------------------------------------------------------------
 * Right-click menu on the 3D Map Canvas for 1-click scripting
 * callbacks, cutscene attachment, shader application, entity
 * placement, and 3D transform actions.
 */

import { useEffect, useRef } from 'react';
import {
  Copy,
  DoorOpen,
  Film,
  Lightbulb,
  Move3d,
  Pipette,
  Plus,
  RotateCw,
  Scale3d,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';

/**
 * Floating right-click context menu for the Map Editor viewport.
 */
export function MapContextMenu({ menu, onClose, actions }) {
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menu) return undefined;
    const onKey = e => {
      if (e.key === 'Escape') onClose?.();
    };
    const onDown = e => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('pointerdown', onDown, true);
    };
  }, [menu, onClose]);

  if (!menu) return null;

  const { x, y, cell, entity } = menu;
  const run = fn => {
    onClose?.();
    fn?.();
  };

  return (
    <div
      ref={menuRef}
      className="map-context-menu"
      role="menu"
      style={{
        left: `${Math.min(x, (typeof window !== 'undefined' ? window.innerWidth : 1200) - 240)}px`,
        top: `${Math.min(y, (typeof window !== 'undefined' ? window.innerHeight : 800) - 320)}px`,
      }}
    >
      {entity ? (
        <>
          <div className="map-context-menu__header">
            {entity.kind}: <strong>{entity.id || `#${entity.index + 1}`}</strong>
          </div>
          <button
            type="button"
            role="menuitem"
            className="map-context-menu__item"
            onClick={() => run(() => actions.setTransformMode?.('translate'))}
          >
            <Move3d size={13} /> Move in Scene (W)
          </button>
          {entity.kind === 'object' && (
            <>
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.setTransformMode?.('rotate'))}
              >
                <RotateCw size={13} /> Rotate in Scene (E)
              </button>
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.setTransformMode?.('scale'))}
              >
                <Scale3d size={13} /> Scale in Scene (R)
              </button>
            </>
          )}
          <div className="map-context-menu__sep" />
          <button
            type="button"
            role="menuitem"
            className="map-context-menu__item"
            onClick={() => run(() => actions.addCallbackScript?.(entity))}
          >
            <Zap size={13} /> Add Callback Script (.pxs)
          </button>
          <button
            type="button"
            role="menuitem"
            className="map-context-menu__item"
            onClick={() => run(() => actions.attachCutscene?.(entity))}
          >
            <Film size={13} /> Attach Cutscene (.pxc)
          </button>
          <button
            type="button"
            role="menuitem"
            className="map-context-menu__item"
            onClick={() => run(() => actions.applyZoneShader?.())}
          >
            <Sparkles size={13} /> Apply / Edit Zone Shader
          </button>
          <div className="map-context-menu__sep" />
          <button
            type="button"
            role="menuitem"
            className="map-context-menu__item"
            onClick={() => run(() => actions.duplicateEntity?.(entity))}
          >
            <Copy size={13} /> Duplicate
          </button>
          <button
            type="button"
            role="menuitem"
            className="map-context-menu__item map-context-menu__item--danger"
            onClick={() => run(() => actions.deleteEntity?.(entity))}
          >
            <Trash2 size={13} /> Delete
          </button>
        </>
      ) : (
        <>
          <div className="map-context-menu__header">
            Tile {cell ? `(${cell.x}, ${cell.y})` : ''}
          </div>
          {cell && (
            <button
              type="button"
              role="menuitem"
              className="map-context-menu__item"
              onClick={() => run(() => actions.pickTile?.(cell.x, cell.y))}
            >
              <Pipette size={13} /> Pick Tile (Eyedropper)
            </button>
          )}
          {cell && (
            <>
              <div className="map-context-menu__sep" />
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.placeSprite?.(cell.x, cell.y))}
              >
                <Plus size={13} /> Place Sprite / NPC Here
              </button>
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.placePortal?.(cell.x, cell.y))}
              >
                <DoorOpen size={13} /> Place Portal Here
              </button>
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.placeObject?.(cell.x, cell.y))}
              >
                <Move3d size={13} /> Place 3D Object Here
              </button>
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.placeLight?.(cell.x, cell.y))}
              >
                <Lightbulb size={13} /> Place Light Here
              </button>
              <div className="map-context-menu__sep" />
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.addTriggerVolume?.(cell.x, cell.y))}
              >
                <Zap size={13} /> Add Trigger Volume Here
              </button>
              <button
                type="button"
                role="menuitem"
                className="map-context-menu__item"
                onClick={() => run(() => actions.applyZoneShader?.())}
              >
                <Sparkles size={13} /> Apply / Edit Zone Shader
              </button>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default MapContextMenu;
