/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { DIRECTIONS, clampInt } from './spritePreviewUtils.js';

/**
 * Builds frame, slicing, animation, and sprite-property mutation actions for
 * `SpriteEditor`.
 *
 * @param {object} params
 * @returns {object}
 */
export function useSpriteEditorMutations({
  spriteData,
  spriteDataRef,
  selectedDirection,
  setSelectedDirection,
  selectedFrame,
  setSelectedFrame,
  selectedAnimation,
  setSelectedAnimation,
  frameList,
  animOrder,
  sheet,
  tile,
  mut,
  loadSheetImage,
}) {
  const moveFrameInDirection = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= frameList.length) return;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      const [item] = list.splice(index, 1);
      list.splice(target, 0, item);
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(target);
  };

  const appendCellAsFrame = cell => {
    if (!cell) return;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || []), [cell.rawX, cell.rawY]];
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(frameList.length);
  };

  const sliceRowAtY = (rowY, dir = selectedDirection) => {
    const cols = Math.max(1, Math.floor(sheet[0] / tile[0]));
    const sliced = Array.from({ length: cols }, (_, c) => [c * tile[0], rowY]);
    mut(current => ({
      ...current,
      frames: { ...current.frames, [dir]: sliced },
    }));
    setSelectedDirection(dir);
    setSelectedFrame(0);
  };

  const setFramePosition = (animIndex, rawX, rawY) => {
    const dirIndex = animOrder[animIndex] ?? animIndex;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      list[dirIndex] = [Math.max(0, rawX), Math.max(0, rawY)];
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
  };

  const updateFrameCoordinate = (frameIndex, axis, value) => {
    const dirIndex = animOrder[frameIndex] ?? frameIndex;
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      const next = [...(list[dirIndex] || [0, 0])];
      next[axis] = clampInt(value, 0, (axis === 0 ? sheet[0] : sheet[1]) - 1);
      list[dirIndex] = next;
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
  };

  const addFrame = () => {
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || []), [0, 0]];
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(frameList.length);
  };

  const removeFrame = () => {
    if (frameList.length <= 1) return;
    const dirIndex = animOrder[selectedFrame] ?? selectedFrame;
    mut(current => {
      const frames = { ...current.frames };
      frames[selectedDirection] = (frames[selectedDirection] || []).filter(
        (_, i) => i !== dirIndex
      );
      return { ...current, frames };
    });
    setSelectedFrame(Math.max(0, selectedFrame - 1));
  };

  const duplicateFrame = () => {
    const dirIndex = animOrder[selectedFrame] ?? selectedFrame;
    const source = frameList[dirIndex] || [0, 0];
    mut(current => {
      const frames = { ...current.frames };
      const list = [...(frames[selectedDirection] || [])];
      list.splice(dirIndex + 1, 0, [...source]);
      frames[selectedDirection] = list;
      return { ...current, frames };
    });
    setSelectedFrame(selectedFrame + 1);
  };

  // Auto-slice current row across all columns
  const sliceCurrentRow = () => {
    const currentIndex = animOrder[selectedFrame] ?? selectedFrame;
    const rowY = frameList[currentIndex]?.[1] ?? 0;
    const cols = Math.max(1, Math.floor(sheet[0] / tile[0]));
    const sliced = Array.from({ length: cols }, (_, c) => [c * tile[0], rowY]);
    mut(current => ({
      ...current,
      frames: { ...current.frames, [selectedDirection]: sliced },
    }));
    setSelectedFrame(0);
  };

  // Auto-fill all 8 directions from sheet rows 0..7
  const autoFill8Directions = () => {
    const cols = Math.max(1, Math.floor(sheet[0] / tile[0]));
    const rows = Math.max(1, Math.floor(sheet[1] / tile[1]));
    mut(current => {
      const frames = { ...current.frames };
      DIRECTIONS.forEach((dir, rIdx) => {
        const row = Math.min(rIdx, rows - 1);
        frames[dir] = Array.from({ length: cols }, (_, c) => [c * tile[0], row * tile[1]]);
      });
      return { ...current, frames };
    });
    setSelectedFrame(0);
  };

  const updateSpriteProperty = (property, value) => {
    mut(current => ({ ...current, [property]: value }));
    if (property === 'src') {
      loadSheetImage(value, () => false);
    }
  };

  const updateAnimation = (name, patch) =>
    mut(current => ({
      ...current,
      animations: {
        ...(current.animations || {}),
        [name]: { ...(current.animations?.[name] || {}), ...patch },
      },
    }));

  const updateAnimationFrames = (name, nextFrames) => {
    const curAnim = spriteDataRef.current?.animations?.[name];
    if (curAnim && curAnim.frames && !Array.isArray(curAnim.frames)) {
      updateAnimation(name, {
        frames: { ...curAnim.frames, [selectedDirection]: nextFrames },
      });
    } else {
      updateAnimation(name, { frames: nextFrames });
    }
  };

  const addAnimation = () => {
    const base = `animation-${Object.keys(spriteData.animations || {}).length + 1}`;
    let name = base;
    let i = 1;
    while (spriteData.animations?.[name]) name = `${base}_${++i}`;
    mut(current => ({
      ...current,
      animations: {
        ...(current.animations || {}),
        [name]: { frames: frameList.map((_, index) => index), speed: 5, loop: true },
      },
    }));
    setSelectedAnimation(name);
    setSelectedFrame(0);
  };

  const removeAnimation = () => {
    if (!selectedAnimation) return;
    mut(current => {
      const animations = { ...(current.animations || {}) };
      delete animations[selectedAnimation];
      return { ...current, animations };
    });
    setSelectedAnimation('');
    setSelectedFrame(0);
  };

  return {
    moveFrameInDirection,
    appendCellAsFrame,
    sliceRowAtY,
    setFramePosition,
    updateFrameCoordinate,
    addFrame,
    removeFrame,
    duplicateFrame,
    sliceCurrentRow,
    autoFill8Directions,
    updateSpriteProperty,
    updateAnimation,
    updateAnimationFrames,
    addAnimation,
    removeAnimation,
  };
}
