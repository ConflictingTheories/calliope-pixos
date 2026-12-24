/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState } from 'react';
import { Flame, Play, Plus, Sparkles, User } from 'lucide-react';

export const SPRITE_ANIM_PRESETS = Object.freeze([
  'idle',
  'walk',
  'run',
  'attack',
  'cast',
  'hit',
  'victory',
]);

export const SPRITE_FACINGS = Object.freeze(['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']);

export const VFX_EMITTER_PRESETS = Object.freeze([
  { id: 'sparkle', label: 'Sparkle', kind: 'particle', count: 36 },
  { id: 'fire', label: 'Fire / Embers', kind: 'particle', count: 48 },
  { id: 'smoke', label: 'Smoke', kind: 'particle', count: 32 },
  { id: 'magic_ring', label: 'Magic Ring', kind: 'particle', count: 44 },
  { id: 'shockwave', label: 'Shockwave', kind: 'particle', count: 40 },
  { id: 'lightning', label: 'Lightning', kind: 'particle', count: 36 },
  { id: 'heal', label: 'Heal', kind: 'particle', count: 42 },
  { id: 'slash', label: 'Slash', kind: 'particle', count: 28 },
  { id: 'rain', label: 'Rain', kind: 'emitter', count: 80 },
  { id: 'snow', label: 'Snow', kind: 'emitter', count: 64 },
]);

/**
 * Visual Sprite Movement, Animation, Facing & Speech Bubble Director Panel.
 */
export function CutsceneSpritePanel({
  actorIds,
  activeActorId,
  setSelectedActorId,
  actors = {},
  onInsertDirective,
  onPreviewActorAction = null,
}) {
  const actor = actors?.[activeActorId] || {};
  const [actionKind, setActionKind] = useState('walk'); // 'walk' | 'teleport' | 'anim' | 'face' | 'bubble'
  const [animName, setAnimName] = useState(actor.anim || 'walk');
  const [facing, setFacing] = useState(actor.facing || 'S');
  const [targetX, setTargetX] = useState(() =>
    Number.isFinite(actor.mapX) ? Math.round(actor.mapX * 10) / 10 : 5
  );
  const [targetY, setTargetY] = useState(() =>
    Number.isFinite(actor.mapY) ? Math.round(actor.mapY * 10) / 10 : 5
  );
  const [duration, setDuration] = useState(650);
  const [bubbleText, setBubbleText] = useState('!');

  const buildDirective = () => {
    const id = activeActorId || 'hero';
    if (actionKind === 'walk') {
      return `@sprite ${id} walk ${targetX} ${targetY} [duration=${duration},anim=${animName}]`;
    }
    if (actionKind === 'teleport') {
      return `@sprite ${id} teleport ${targetX} ${targetY}`;
    }
    if (actionKind === 'anim') {
      return `@sprite ${id} anim ${animName} [duration=${duration}]`;
    }
    if (actionKind === 'face') {
      return `@sprite ${id} face ${facing}`;
    }
    return `@bubble ${id} "${String(bubbleText || '!').replace(/"/g, '\\"')}" [duration=${Math.max(400, duration)}]`;
  };

  return (
    <div
      className="cutscene-director__cam-panel"
      data-director-control="true"
      data-player-control="true"
      aria-label="Sprite and animation controls"
    >
      <div className="cutscene-director__cam-row">
        <span className="cutscene-director__cam-label">
          <User size={10} aria-hidden="true" /> Actor
        </span>
        <select
          aria-label="Director actor"
          value={activeActorId}
          onChange={e => {
            const nextId = e.target.value;
            setSelectedActorId(nextId);
            const nextActor = actors?.[nextId];
            if (nextActor) {
              if (Number.isFinite(nextActor.mapX)) {
                setTargetX(Math.round(nextActor.mapX * 10) / 10);
              }
              if (Number.isFinite(nextActor.mapY)) {
                setTargetY(Math.round(nextActor.mapY * 10) / 10);
              }
              if (nextActor.facing) setFacing(nextActor.facing);
            }
          }}
          className="cutscene-director__select"
        >
          {actorIds.map(id => (
            <option key={id} value={id}>
              {id}
            </option>
          ))}
        </select>

        {[
          ['walk', 'Walk To'],
          ['teleport', 'Teleport'],
          ['anim', 'Animate'],
          ['face', 'Face'],
          ['bubble', 'Bubble'],
        ].map(([id, label]) => (
          <button
            key={id}
            type="button"
            className={`cutscene-director__preset-chip${actionKind === id ? ' is-active' : ''}`}
            onClick={() => setActionKind(id)}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="cutscene-director__cam-row">
        {(actionKind === 'walk' || actionKind === 'teleport') && (
          <>
            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">X</span>
              <input
                type="number"
                aria-label="Target tile X"
                className="cutscene-director__num"
                step={0.5}
                value={targetX}
                onChange={e => setTargetX(Number(e.target.value) || 0)}
              />
            </label>
            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">Y</span>
              <input
                type="number"
                aria-label="Target tile Y"
                className="cutscene-director__num"
                step={0.5}
                value={targetY}
                onChange={e => setTargetY(Number(e.target.value) || 0)}
              />
            </label>
          </>
        )}

        {(actionKind === 'walk' || actionKind === 'anim') && (
          <label className="cutscene-director__cam-group">
            <span className="cutscene-director__cam-label">Anim</span>
            <select
              aria-label="Sprite animation"
              value={animName}
              onChange={e => setAnimName(e.target.value)}
              className="cutscene-director__select"
            >
              {SPRITE_ANIM_PRESETS.map(a => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </label>
        )}

        {actionKind === 'face' && (
          <div className="cutscene-director__cam-group" role="group" aria-label="Sprite facing">
            {SPRITE_FACINGS.map(dir => (
              <button
                key={dir}
                type="button"
                className={`cutscene-director__preset-chip${facing === dir ? ' is-active' : ''}`}
                onClick={() => setFacing(dir)}
              >
                {dir}
              </button>
            ))}
          </div>
        )}

        {actionKind === 'bubble' && (
          <label className="cutscene-director__cam-group">
            <span className="cutscene-director__cam-label">Text</span>
            <input
              type="text"
              aria-label="Speech bubble text"
              className="cutscene-director__select"
              style={{ width: 140 }}
              value={bubbleText}
              onChange={e => setBubbleText(e.target.value)}
            />
          </label>
        )}

        {actionKind !== 'teleport' && actionKind !== 'face' && (
          <label className="cutscene-director__cam-group">
            <span className="cutscene-director__cam-label">ms</span>
            <input
              type="number"
              aria-label="Sprite action duration ms"
              className="cutscene-director__num"
              min={100}
              max={10000}
              step={50}
              value={duration}
              onChange={e => setDuration(Math.max(100, Number(e.target.value) || 500))}
            />
          </label>
        )}

        {onPreviewActorAction && (
          <button
            type="button"
            className="cutscene-director__btn"
            onClick={() =>
              onPreviewActorAction({
                actorId: activeActorId,
                actionKind,
                animName,
                facing,
                x: targetX,
                y: targetY,
                duration,
                bubbleText,
              })
            }
            title="Preview sprite animation / pose live on stage"
          >
            <Play size={11} /> Preview
          </button>
        )}
        {onInsertDirective && (
          <button
            type="button"
            className="cutscene-director__btn cutscene-director__btn--apply"
            onClick={() => onInsertDirective(buildDirective())}
            title="Insert sprite cue into cutscene script"
          >
            <Plus size={11} /> Insert
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * Visual VFX & Particle Emitter Director Panel with instant live stage preview.
 */
export function CutsceneVfxPanel({
  actorIds,
  activeActorId,
  setSelectedActorId,
  vfxFiles = [],
  camFocusX = 5,
  camFocusY = 5,
  onPreviewVfx = null,
  onInsertDirective,
}) {
  const [preset, setPreset] = useState('sparkle');
  const [attachMode, setAttachMode] = useState('actor'); // 'actor' | 'coords'
  const [count, setCount] = useState(48);
  const [posX, setPosX] = useState(camFocusX);
  const [posY, setPosY] = useState(camFocusY);
  const [posZ, setPosZ] = useState(1);

  const buildVfxDirective = () => {
    if (preset.endsWith('.pxfx')) {
      return attachMode === 'actor'
        ? `@vfx ${preset} [target=${activeActorId}]`
        : `@vfx ${preset} [x=${posX},y=${posY},z=${posZ}]`;
    }
    return attachMode === 'actor'
      ? `@vfx ${preset} [target=${activeActorId},count=${count}]`
      : `@vfx ${preset} [x=${posX},y=${posY},z=${posZ},count=${count}]`;
  };

  return (
    <div
      className="cutscene-director__cam-panel"
      data-director-control="true"
      data-player-control="true"
      aria-label="VFX and particle controls"
    >
      <div className="cutscene-director__cam-row">
        <span className="cutscene-director__cam-label">
          <Flame size={10} aria-hidden="true" /> FX
        </span>
        {VFX_EMITTER_PRESETS.map(p => (
          <button
            key={p.id}
            type="button"
            className={`cutscene-director__preset-chip${preset === p.id ? ' is-active' : ''}`}
            onClick={() => {
              setPreset(p.id);
              setCount(p.count);
            }}
          >
            {p.label}
          </button>
        ))}
        {vfxFiles.length > 0 && (
          <select
            aria-label="Project VFX asset"
            value={vfxFiles.includes(preset) ? preset : ''}
            onChange={e => {
              if (e.target.value) setPreset(e.target.value);
            }}
            className="cutscene-director__select"
          >
            <option value="">Project .pxfx…</option>
            {vfxFiles.map(f => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="cutscene-director__cam-row">
        <button
          type="button"
          className={`cutscene-director__preset-chip${attachMode === 'actor' ? ' is-active' : ''}`}
          onClick={() => setAttachMode('actor')}
        >
          On Actor
        </button>
        <button
          type="button"
          className={`cutscene-director__preset-chip${attachMode === 'coords' ? ' is-active' : ''}`}
          onClick={() => {
            setAttachMode('coords');
            setPosX(camFocusX);
            setPosY(camFocusY);
          }}
        >
          At Tile
        </button>

        {attachMode === 'actor' ? (
          <select
            aria-label="VFX target actor"
            value={activeActorId}
            onChange={e => setSelectedActorId(e.target.value)}
            className="cutscene-director__select"
          >
            {actorIds.map(id => (
              <option key={id} value={id}>
                {id}
              </option>
            ))}
          </select>
        ) : (
          <>
            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">X</span>
              <input
                type="number"
                aria-label="VFX X"
                className="cutscene-director__num"
                step={0.5}
                value={posX}
                onChange={e => setPosX(Number(e.target.value) || 0)}
              />
            </label>
            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">Y</span>
              <input
                type="number"
                aria-label="VFX Y"
                className="cutscene-director__num"
                step={0.5}
                value={posY}
                onChange={e => setPosY(Number(e.target.value) || 0)}
              />
            </label>
            <label className="cutscene-director__cam-group">
              <span className="cutscene-director__cam-label">Z</span>
              <input
                type="number"
                aria-label="VFX Z"
                className="cutscene-director__num"
                step={0.5}
                value={posZ}
                onChange={e => setPosZ(Number(e.target.value) || 0)}
              />
            </label>
          </>
        )}

        <label className="cutscene-director__cam-group">
          <span className="cutscene-director__cam-label">Count</span>
          <input
            type="number"
            aria-label="Particle count"
            className="cutscene-director__num"
            min={8}
            max={200}
            step={8}
            value={count}
            onChange={e => setCount(Math.max(8, Math.min(200, Number(e.target.value) || 40)))}
          />
        </label>

        {onPreviewVfx && (
          <button
            type="button"
            className="cutscene-director__btn"
            onClick={() =>
              onPreviewVfx({
                preset,
                targetId: attachMode === 'actor' ? activeActorId : null,
                x: posX,
                y: posY,
                z: posZ,
                count,
              })
            }
            title="Fire VFX / particle burst live on the 2.5HD stage"
          >
            <Sparkles size={11} /> Preview
          </button>
        )}
        {onInsertDirective && (
          <button
            type="button"
            className="cutscene-director__btn cutscene-director__btn--apply"
            onClick={() => onInsertDirective(buildVfxDirective())}
            title="Insert @vfx cue into cutscene script"
          >
            <Plus size={11} /> Insert
          </button>
        )}
      </div>
    </div>
  );
}
