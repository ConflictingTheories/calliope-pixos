/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Map Viewport Context Menu
 * Right-click menu on the 2D/3D Map Canvas using the shared ContextMenu
 * component for 1-click scripting callbacks, cutscene attachment, shader
 * application, entity placement, cell toggles, and 3D transform actions.
 */

import {
  Ban,
  Box,
  Copy,
  Crosshair,
  DoorOpen,
  Film,
  Lightbulb,
  MapPin,
  Move3d,
  Pipette,
  Plus,
  RotateCw,
  Scale3d,
  Sparkles,
  Trash2,
  Zap,
} from 'lucide-react';
import { ContextMenu, copyTextToClipboard } from '../../../shared/components/ContextMenu.jsx';
import { useToast } from '../../../shared/components/Toast.jsx';

/**
 * Floating right-click context menu for the Map Editor viewport.
 */
export function MapContextMenu({
  menu,
  onClose,
  actions,
  cells = null,
  heights = null,
  attributes = null,
  sprites = null,
  objects = null,
  lights = null,
}) {
  const toast = useToast();

  if (!menu) return null;

  const { x, y, cell, entity } = menu;

  if (entity) {
    const record =
      entity.kind === 'object'
        ? objects?.[entity.index]
        : entity.kind === 'light'
          ? lights?.[entity.index]
          : sprites?.[entity.index];
    const entityLabel = entity.id || record?.id || `${entity.kind} #${entity.index + 1}`;
    const pos = Array.isArray(record?.pos) ? record.pos : null;
    const info = [
      { label: 'Kind', value: entity.kind },
      ...(pos
        ? [
            {
              label: 'Position',
              value: `(${Math.round(pos[0] * 10) / 10}, ${Math.round(pos[1] * 10) / 10}, z=${Math.round((pos[2] ?? 0) * 10) / 10})`,
            },
          ]
        : []),
      ...(record?.selectTrigger ? [{ label: 'Script', value: record.selectTrigger }] : []),
      ...(record?.cutscene ? [{ label: 'Cutscene', value: record.cutscene }] : []),
    ];

    return (
      <ContextMenu
        x={x}
        y={y}
        ariaLabel={`Actions for ${entityLabel}`}
        header={{
          title: entityLabel,
          subtitle: `${entity.kind} · #${entity.index + 1}`,
          badge: entity.kind,
          icon:
            entity.kind === 'light' ? (
              <Lightbulb size={13} />
            ) : entity.kind === 'portal' ? (
              <DoorOpen size={13} />
            ) : (
              <Box size={13} />
            ),
        }}
        info={info}
        items={[
          { type: 'section', label: 'Transform' },
          {
            id: 'move',
            label: 'Move in Scene',
            icon: <Move3d size={13} />,
            shortcut: 'W',
            onClick: () => actions.setTransformMode?.('translate'),
          },
          {
            id: 'rotate',
            label: 'Rotate in Scene',
            icon: <RotateCw size={13} />,
            shortcut: 'E',
            hidden: entity.kind !== 'object',
            onClick: () => actions.setTransformMode?.('rotate'),
          },
          {
            id: 'scale',
            label: 'Scale in Scene',
            icon: <Scale3d size={13} />,
            shortcut: 'R',
            hidden: entity.kind !== 'object',
            onClick: () => actions.setTransformMode?.('scale'),
          },
          { type: 'separator' },
          { type: 'section', label: 'Wiring & FX' },
          {
            id: 'script',
            label: 'Add Callback Script (.pxs)',
            icon: <Zap size={13} />,
            onClick: () => actions.addCallbackScript?.(entity),
          },
          {
            id: 'cutscene',
            label: 'Attach Cutscene (.pxc)',
            icon: <Film size={13} />,
            onClick: () => actions.attachCutscene?.(entity),
          },
          {
            id: 'shader',
            label: 'Apply / Edit Zone Shader',
            icon: <Sparkles size={13} />,
            onClick: () => actions.applyZoneShader?.(),
          },
          { type: 'separator' },
          {
            id: 'copy-id',
            label: 'Copy Entity ID',
            icon: <Copy size={13} />,
            onClick: () => copyTextToClipboard(entityLabel, toast, `Copied ${entityLabel}`),
          },
          {
            id: 'duplicate',
            label: 'Duplicate',
            icon: <Copy size={13} />,
            shortcut: 'Ctrl+D',
            onClick: () => actions.duplicateEntity?.(entity),
          },
          {
            id: 'delete',
            label: 'Delete',
            icon: <Trash2 size={13} />,
            shortcut: 'Del',
            danger: true,
            onClick: () => actions.deleteEntity?.(entity),
          },
        ]}
        onClose={onClose}
      />
    );
  }

  const tileName = cell ? cells?.[cell.y]?.[cell.x] : null;
  const cellHeight = cell ? (heights?.[cell.y]?.[cell.x] ?? 0) : null;
  const cellAttr = cell ? attributes?.[cell.y]?.[cell.x] || {} : {};
  const isBlocked = Boolean(cellAttr?.blocked || cellAttr?.solid);

  const cellInfo = cell
    ? [
        { label: 'Tile', value: tileName || 'Empty' },
        { label: 'Elevation', value: `z = ${cellHeight}` },
        { label: 'Collision', value: isBlocked ? 'Blocked' : 'Walkable' },
      ]
    : [];

  return (
    <ContextMenu
      x={x}
      y={y}
      ariaLabel={cell ? `Tile (${cell.x}, ${cell.y}) actions` : 'Map viewport actions'}
      header={{
        title: cell ? `Tile (${cell.x}, ${cell.y})` : 'Map Viewport',
        subtitle: tileName || undefined,
        badge: isBlocked ? 'Blocked' : 'Cell',
        icon: <MapPin size={13} />,
      }}
      info={cellInfo}
      items={[
        {
          id: 'pick-tile',
          label: 'Pick Tile (Eyedropper)',
          icon: <Pipette size={13} />,
          shortcut: 'I',
          hidden: !cell,
          onClick: () => actions.pickTile?.(cell.x, cell.y),
        },
        {
          id: 'toggle-blocked',
          label: isBlocked ? 'Mark Cell Walkable' : 'Mark Cell Blocked',
          icon: <Ban size={13} />,
          hidden: !cell || !actions.toggleCellBlocked,
          onClick: () => actions.toggleCellBlocked?.(cell.x, cell.y),
        },
        {
          id: 'copy-coords',
          label: cell ? `Copy Coords (${cell.x}, ${cell.y})` : 'Copy Coords',
          icon: <Crosshair size={13} />,
          hidden: !cell,
          onClick: () =>
            copyTextToClipboard(
              `${cell.x}, ${cell.y}`,
              toast,
              `Copied coords (${cell.x}, ${cell.y})`
            ),
        },
        { type: 'separator' },
        { type: 'section', label: 'Place at Cell', hidden: !cell },
        {
          id: 'place-sprite',
          label: 'Place Sprite / NPC Here',
          icon: <Plus size={13} />,
          hidden: !cell,
          onClick: () => actions.placeSprite?.(cell.x, cell.y),
        },
        {
          id: 'place-portal',
          label: 'Place Portal Here',
          icon: <DoorOpen size={13} />,
          hidden: !cell,
          onClick: () => actions.placePortal?.(cell.x, cell.y),
        },
        {
          id: 'place-object',
          label: 'Place 3D Object Here',
          icon: <Move3d size={13} />,
          hidden: !cell,
          onClick: () => actions.placeObject?.(cell.x, cell.y),
        },
        {
          id: 'place-light',
          label: 'Place Light Here',
          icon: <Lightbulb size={13} />,
          hidden: !cell,
          onClick: () => actions.placeLight?.(cell.x, cell.y),
        },
        { type: 'separator' },
        {
          id: 'add-trigger',
          label: 'Add Trigger Volume Here',
          icon: <Zap size={13} />,
          hidden: !cell,
          onClick: () => actions.addTriggerVolume?.(cell.x, cell.y),
        },
        {
          id: 'apply-shader',
          label: 'Apply / Edit Zone Shader',
          icon: <Sparkles size={13} />,
          onClick: () => actions.applyZoneShader?.(),
        },
      ]}
      onClose={onClose}
    />
  );
}

export default MapContextMenu;
