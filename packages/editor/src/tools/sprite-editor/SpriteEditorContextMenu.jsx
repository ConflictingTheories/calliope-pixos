import {
  ArrowLeft,
  ArrowRight,
  Copy,
  Crosshair,
  Eye,
  Film,
  Grid,
  Layers,
  Maximize2,
  Pause,
  Play,
  Plus,
  Scissors,
  Trash2,
} from 'lucide-react';
import { ContextMenu, copyTextToClipboard } from '../../shared/components/ContextMenu.jsx';
import { DIRECTIONS, DIRECTION_LABEL } from './spritePreviewUtils.js';

/**
 * Context menu overlay for SpriteEditor sheet cells, frame thumbnails, and direction buttons.
 */
export default function SpriteEditorContextMenu({
  ctxMenu,
  tile,
  sheet,
  camera,
  selectedDirection,
  selectedFrame,
  frameList,
  isPlaying,
  onionSkin,
  toast,
  setFramePosition,
  appendCellAsFrame,
  sliceRowAtY,
  sliceCurrentRow,
  autoFill8Directions,
  togglePlay,
  setOnionSkin,
  fitCamera,
  setSelectedFrame,
  setSelectedDirection,
  setIsPlaying,
  moveFrameInDirection,
  mut,
  closeContextMenu,
}) {
  if (!ctxMenu?.data) return null;
  const data = ctxMenu.data;

  if (data.kind === 'sheet') {
    const { cell } = data;
    const col = cell ? Math.floor(cell.rawX / tile[0]) : null;
    const row = cell ? Math.floor(cell.rawY / tile[1]) : null;
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel="Spritesheet actions"
        header={{
          title: cell ? `Cell (${col}, ${row})` : 'Spritesheet',
          subtitle: cell ? `[${cell.rawX}, ${cell.rawY}] px` : `${sheet[0]}×${sheet[1]} px`,
          badge: selectedDirection,
          icon: <Grid size={13} />,
        }}
        info={[
          {
            label: 'Active Frame',
            value: `#${selectedFrame + 1} of ${frameList.length || 1}`,
          },
          { label: 'Tile Size', value: `${tile[0]}×${tile[1]}px` },
          { label: 'Zoom', value: `${camera.zoom.toFixed(1)}×` },
        ]}
        items={[
          {
            id: 'set-frame',
            label: `Set Frame #${selectedFrame + 1} Here`,
            icon: <Crosshair size={13} />,
            hidden: !cell,
            onClick: () => setFramePosition(selectedFrame, cell.rawX, cell.rawY),
          },
          {
            id: 'append-frame',
            label: 'Append Cell as New Frame',
            icon: <Plus size={13} />,
            hidden: !cell,
            onClick: () => appendCellAsFrame(cell),
          },
          {
            id: 'slice-row',
            label: cell ? `Slice Entire Row ${row}` : 'Slice Current Row',
            icon: <Scissors size={13} />,
            onClick: () => (cell ? sliceRowAtY(cell.rawY) : sliceCurrentRow()),
          },
          {
            id: 'autofill-8',
            label: 'Auto-Fill All 8 Directions',
            icon: <Layers size={13} />,
            onClick: autoFill8Directions,
          },
          { type: 'separator' },
          {
            id: 'copy-cell',
            label: cell ? `Copy Coords [${cell.rawX}, ${cell.rawY}]` : 'Copy Sheet Size',
            icon: <Copy size={13} />,
            onClick: () =>
              copyTextToClipboard(
                cell ? `[${cell.rawX}, ${cell.rawY}]` : `${sheet[0]}x${sheet[1]}`,
                toast,
                'Copied coordinates'
              ),
          },
          { type: 'separator' },
          {
            id: 'toggle-play',
            label: isPlaying ? 'Pause Preview' : 'Play Preview',
            icon: isPlaying ? <Pause size={13} /> : <Play size={13} />,
            shortcut: 'Space',
            onClick: togglePlay,
          },
          {
            id: 'toggle-onion',
            label: 'Onion Skinning',
            icon: <Eye size={13} />,
            active: onionSkin,
            onClick: () => setOnionSkin(v => !v),
          },
          {
            id: 'fit-camera',
            label: 'Fit Sheet to View',
            icon: <Maximize2 size={13} />,
            onClick: fitCamera,
          },
        ]}
        onClose={closeContextMenu}
      />
    );
  }

  if (data.kind === 'frame') {
    const { index, frame } = data;
    const coords = Array.isArray(frame) ? `[${frame[0]}, ${frame[1]}]` : '[0, 0]';
    const outOfBounds =
      !Array.isArray(frame) ||
      frame[0] < 0 ||
      frame[1] < 0 ||
      frame[0] + tile[0] > sheet[0] ||
      frame[1] + tile[1] > sheet[1];
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel={`Frame ${index + 1} actions`}
        header={{
          title: `Frame #${index + 1}`,
          subtitle: coords,
          badge: outOfBounds ? 'Out of bounds' : selectedDirection,
          icon: <Film size={13} />,
        }}
        info={[
          {
            label: 'Direction',
            value: DIRECTION_LABEL[selectedDirection] || selectedDirection,
          },
          {
            label: 'Cell',
            value: `(${Math.floor((frame?.[0] || 0) / tile[0])}, ${Math.floor((frame?.[1] || 0) / tile[1])})`,
          },
        ]}
        items={[
          {
            id: 'select-frame',
            label: 'Select Frame',
            icon: <Crosshair size={13} />,
            onClick: () => {
              setSelectedFrame(index);
              setIsPlaying(false);
            },
          },
          {
            id: 'dup-frame',
            label: 'Duplicate Frame',
            icon: <Copy size={13} />,
            onClick: () => {
              setSelectedFrame(index);
              mut(current => {
                const frames = { ...current.frames };
                const list = [...(frames[selectedDirection] || [])];
                list.splice(index + 1, 0, [...(list[index] || [0, 0])]);
                frames[selectedDirection] = list;
                return { ...current, frames };
              });
              setSelectedFrame(index + 1);
            },
          },
          {
            id: 'move-left',
            label: 'Move Frame Left',
            icon: <ArrowLeft size={13} />,
            disabled: index <= 0,
            onClick: () => moveFrameInDirection(index, -1),
          },
          {
            id: 'move-right',
            label: 'Move Frame Right',
            icon: <ArrowRight size={13} />,
            disabled: index >= frameList.length - 1,
            onClick: () => moveFrameInDirection(index, 1),
          },
          { type: 'separator' },
          {
            id: 'copy-coords',
            label: `Copy Coords ${coords}`,
            icon: <Copy size={13} />,
            onClick: () => copyTextToClipboard(coords, toast, `Copied ${coords}`),
          },
          { type: 'separator' },
          {
            id: 'remove-frame',
            label: 'Remove Frame',
            icon: <Trash2 size={13} />,
            shortcut: 'Del',
            danger: true,
            disabled: frameList.length <= 1,
            onClick: () => {
              mut(current => {
                const frames = { ...current.frames };
                frames[selectedDirection] = (frames[selectedDirection] || []).filter(
                  (_, i) => i !== index
                );
                return { ...current, frames };
              });
              setSelectedFrame(Math.max(0, Math.min(selectedFrame, frameList.length - 2)));
            },
          },
        ]}
        onClose={closeContextMenu}
      />
    );
  }

  if (data.kind === 'direction') {
    const { dir, count } = data;
    return (
      <ContextMenu
        x={ctxMenu.x}
        y={ctxMenu.y}
        ariaLabel={`${dir} direction actions`}
        header={{
          title: `${DIRECTION_LABEL[dir] || dir} (${dir})`,
          badge: `${count} frames`,
          icon: <Layers size={13} />,
        }}
        items={[
          {
            id: 'select-dir',
            label: `Inspect ${DIRECTION_LABEL[dir] || dir}`,
            icon: <Eye size={13} />,
            onClick: () => {
              setSelectedDirection(dir);
              setSelectedFrame(0);
              setIsPlaying(false);
            },
          },
          {
            id: 'slice-dir',
            label: `Slice Row for ${dir}`,
            icon: <Scissors size={13} />,
            onClick: () => {
              const rIdx = Math.max(0, DIRECTIONS.indexOf(dir));
              sliceRowAtY(rIdx * tile[1], dir);
            },
          },
          {
            id: 'autofill-all',
            label: 'Auto-Fill All 8 Directions',
            icon: <Layers size={13} />,
            onClick: autoFill8Directions,
          },
          { type: 'separator' },
          {
            id: 'clear-dir',
            label: `Clear ${dir} Frames`,
            icon: <Trash2 size={13} />,
            danger: true,
            disabled: count === 0,
            onClick: () => {
              mut(current => ({
                ...current,
                frames: { ...current.frames, [dir]: [] },
              }));
              if (selectedDirection === dir) setSelectedFrame(0);
            },
          },
        ]}
        onClose={closeContextMenu}
      />
    );
  }

  return null;
}
