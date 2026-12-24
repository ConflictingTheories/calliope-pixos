/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { SpriteFramesTab } from './SpriteFramesTab.jsx';
import { SpriteAnimationsTab } from './SpriteAnimationsTab.jsx';
import { SpriteStatesTab } from './SpriteStatesTab.jsx';
import { SpriteSettingsTab } from './SpriteSettingsTab.jsx';

export default function SpriteEditorTabsBody({
  tab,
  frameList,
  selectedFrame,
  setSelectedFrame,
  setIsPlaying,
  openContextMenu,
  image,
  tile,
  sheet,
  currentFrameIndex,
  currentFrame,
  addFrame,
  updateFrameCoordinate,
  duplicateFrame,
  sliceCurrentRow,
  autoFill8Directions,
  removeFrame,
  framesOutOfRange,
  directionFrameCount,
  spriteData,
  selectedAnimation,
  setSelectedAnimation,
  selectedDirection,
  addAnimation,
  removeAnimation,
  updateAnimation,
  updateAnimationFrames,
  selectedStateIndex,
  setSelectedStateIndex,
  mut,
  packageImages,
  updateSpriteProperty,
}) {
  return (
    <div className="sprite-editor__tab-body">
      {tab === 'frames' && (
        <SpriteFramesTab
          frameList={frameList}
          selectedFrame={selectedFrame}
          setSelectedFrame={setSelectedFrame}
          setIsPlaying={setIsPlaying}
          openContextMenu={openContextMenu}
          image={image}
          tile={tile}
          sheet={sheet}
          currentFrameIndex={currentFrameIndex}
          currentFrame={currentFrame}
          addFrame={addFrame}
          updateFrameCoordinate={updateFrameCoordinate}
          duplicateFrame={duplicateFrame}
          sliceCurrentRow={sliceCurrentRow}
          autoFill8Directions={autoFill8Directions}
          removeFrame={removeFrame}
          framesOutOfRange={framesOutOfRange}
          directionFrameCount={directionFrameCount}
        />
      )}

      {tab === 'animations' && (
        <SpriteAnimationsTab
          spriteData={spriteData}
          selectedAnimation={selectedAnimation}
          setSelectedAnimation={setSelectedAnimation}
          selectedDirection={selectedDirection}
          frameList={frameList}
          addAnimation={addAnimation}
          removeAnimation={removeAnimation}
          updateAnimation={updateAnimation}
          updateAnimationFrames={updateAnimationFrames}
          setSelectedFrame={setSelectedFrame}
          setIsPlaying={setIsPlaying}
        />
      )}

      {tab === 'states' && (
        <SpriteStatesTab
          spriteData={spriteData}
          selectedStateIndex={selectedStateIndex}
          setSelectedStateIndex={setSelectedStateIndex}
          mut={mut}
        />
      )}

      {tab === 'sprite' && (
        <SpriteSettingsTab
          spriteData={spriteData}
          packageImages={packageImages}
          sheet={sheet}
          selectedDirection={selectedDirection}
          tile={tile}
          updateSpriteProperty={updateSpriteProperty}
        />
      )}
    </div>
  );
}
