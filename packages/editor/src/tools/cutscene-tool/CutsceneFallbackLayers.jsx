import { User } from 'lucide-react';
import { resolvePreviewSpriteFrame } from '../character-builder/characterPreviewRenderer.js';

/**
 * Floating 3D speech bubbles over WebGL actors and 2D fallback actors layer
 * for CutscenePlayer.
 */
export function CutsceneSpeechAndFallbackActors({
  hasWebGLMap,
  sceneMode,
  backdropSrc,
  liveBubbles,
  liveActors,
  actorSprites,
  mapWidth,
  mapHeight,
  projectWorldPoint3D,
}) {
  return (
    <>
      {hasWebGLMap && Object.keys(liveBubbles).length > 0 && (
        <div className="cutscene-player__actors-layer">
          {Object.entries(liveBubbles).map(([actorId, text]) => {
            const actor = liveActors[actorId];
            if (!actor || actor.visible === false) return null;
            const pos = projectWorldPoint3D(
              actor.mapX ?? mapWidth / 2,
              actor.mapY ?? mapHeight / 2,
              (actor.mapZ ?? 0) + 1.35
            ) || { x: actor.x, y: actor.y };
            return (
              <div
                key={`bubble-${actorId}`}
                className="cutscene-player__actor"
                style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
              >
                <div className="cutscene-player__bubble">{text}</div>
              </div>
            );
          })}
        </div>
      )}
      {sceneMode === 'live' &&
        !backdropSrc &&
        !hasWebGLMap &&
        Object.keys(liveActors).length > 0 && (
          <div className="cutscene-player__actors-layer">
            {Object.values(liveActors)
              .filter(a => a.visible !== false)
              .map(actor => {
                const spriteEntry = actorSprites[actor.id];
                const spriteUrl = typeof spriteEntry === 'string' ? spriteEntry : spriteEntry?.url;
                const spriteDef = typeof spriteEntry === 'object' ? spriteEntry?.def : null;
                const isWalking = actor.anim === 'walk';
                let sliceStyle = null;
                let isFlipped = actor.facing === 'W';
                if (spriteUrl && spriteDef?.tileSize && spriteDef?.sheetSize) {
                  const slice = resolvePreviewSpriteFrame(
                    spriteDef,
                    actor.facing || 'S',
                    actor.anim || 'idle',
                    0
                  );
                  const tw = Math.max(1, slice.sw);
                  const th = Math.max(1, slice.sh);
                  const sheetW = Math.max(tw, Number(spriteDef.sheetSize[0]) || tw);
                  const sheetH = Math.max(th, Number(spriteDef.sheetSize[1]) || th);
                  const displayH = 72;
                  const scale = displayH / th;
                  const displayW = Math.round(tw * scale);
                  isFlipped = Boolean(slice.mirrorX);
                  sliceStyle = {
                    width: `${displayW}px`,
                    height: `${displayH}px`,
                    backgroundImage: `url("${spriteUrl}")`,
                    backgroundSize: `${Math.round(sheetW * scale)}px ${Math.round(sheetH * scale)}px`,
                    backgroundPosition: `${-Math.round(slice.sx * scale)}px ${-Math.round(slice.sy * scale)}px`,
                    backgroundRepeat: 'no-repeat',
                  };
                }
                return (
                  <div
                    key={actor.id}
                    className={`cutscene-player__actor${spriteUrl ? ' cutscene-player__actor--sprite' : ''}${isWalking ? ' is-walking' : ''}`}
                    style={{ left: `${actor.x}%`, top: `${actor.y}%` }}
                  >
                    {liveBubbles[actor.id] && (
                      <div className="cutscene-player__bubble">{liveBubbles[actor.id]}</div>
                    )}
                    {spriteUrl ? (
                      <div className="cutscene-player__sprite-wrap">
                        {sliceStyle ? (
                          <div
                            role="img"
                            aria-label={actor.id}
                            className={`cutscene-player__sprite-img${isFlipped ? ' is-flipped' : ''}`}
                            style={sliceStyle}
                          />
                        ) : (
                          <img
                            src={spriteUrl}
                            alt={actor.id}
                            className={`cutscene-player__sprite-img${isFlipped ? ' is-flipped' : ''}`}
                          />
                        )}
                        <div className="cutscene-player__sprite-shadow" aria-hidden="true" />
                        <div className="cutscene-player__sprite-tag">{actor.id}</div>
                      </div>
                    ) : (
                      <>
                        <div className="cutscene-player__actor-name">
                          <User size={11} aria-hidden="true" /> {actor.id}
                        </div>
                        <div className="cutscene-player__actor-meta">
                          {actor.facing} · {actor.anim}
                        </div>
                      </>
                    )}
                  </div>
                );
              })}
          </div>
        )}
    </>
  );
}

/**
 * Floating damage popup numbers overlay for CutscenePlayer.
 */
export function CutsceneDamagePopupsLayer({ damagePopups, hasWebGLMap, projectWorldPoint3D }) {
  if (!damagePopups?.length) return null;
  return (
    <div className="cutscene-player__damage-layer">
      {damagePopups.map(dp => {
        const pos =
          hasWebGLMap && Number.isFinite(dp.mapX) && Number.isFinite(dp.mapY)
            ? projectWorldPoint3D(dp.mapX, dp.mapY, dp.mapZ ?? 1.4) || {
                x: dp.x || 50,
                y: dp.y || 30,
              }
            : { x: dp.x || 50, y: dp.y || 30 };
        return (
          <div
            key={dp.id}
            className="cutscene-player__damage-popup"
            style={{
              left: `${pos.x}%`,
              top: `${pos.y}%`,
              color: dp.color || '#ffffff',
            }}
          >
            {dp.amount}
          </div>
        );
      })}
    </div>
  );
}
