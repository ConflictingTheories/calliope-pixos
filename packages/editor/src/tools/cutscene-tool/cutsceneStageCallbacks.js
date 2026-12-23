/**
 * Stage playback event callback factory for CutscenePlayer.
 * Maps PxcPlayer lifecycle hooks and cutscene directives (@mode, @live3d,
 * @sprite, @bubble, @zone, @camera, @vfx, @hitstop, @damage, @atmosphere,
 * @fog, @skybox, @bloom, @focal, @light, @emotion, @subtitle, @voice, @effect)
 * onto CutscenePlayer React state setters and refs.
 */

import {
  evaluateEasing,
  parseWaypointTokens,
  projectMapCoordsToStage,
  sampleMovementPath,
} from 'pixospritz-core/engine/core/cutscene/PxcEvaluator.js';
import { resolveAtmosphereConfig } from 'pixospritz-core/engine/core/scene/atmospherePresets.js';
import { parseVec } from 'pixospritz-core/engine/core/cutscene/handlers/cameraAtmosphereHandlers.js';

/**
 * Builds the `PxcPlayer` callback object for interactive preview or composite video export.
 * @param {Record<string, any>} ctx
 * @param {{ forExport?: boolean, onStepProgress?: Function|null }} [options]
 * @returns {Record<string, any>}
 */
export function buildCutsceneStageCallbacks(
  ctx,
  { forExport = false, onStepProgress = null } = {}
) {
  const {
    events,
    mapWidth,
    mapHeight,
    speaker,
    stopFlag,
    liveActorsRef,
    live3dOrbitIntervalRef,
    lipSyncIntervalRef,
    nextIdRef,
    resolveEditorAsset,
    showChoicePrompt,
    waitStageInput,
    waitMs,
    scheduleTimer,
    runAnimatedTransition,
    applyStageCamera,
    spawnPreviewVfx,
    onActiveEventChange,
    onSwitchZone,
    setBackdropSrc,
    setBackdropOptions,
    setSceneMode,
    setCutinSrc,
    setCutinVisible,
    setPortraitSrc,
    setPortraitVisible,
    setCastSlots,
    setCurrentExpression,
    setSpeaker,
    setDialogueText,
    setScrubIndex,
    setBaseCamera,
    setActorPaths,
    setLiveActors,
    setLiveBubbles,
    setZoneBanner,
    setShakeOffset,
    setDamagePopups,
    setLiveAtmosphere,
    setLivePostProcessing,
    setLiveLights,
    setActiveSubtitle,
    setActiveVoice,
    setLipSyncLevel,
    setScreenFlash,
  } = ctx;

  let processedEvents = 0;
  const totalEvents = Math.max(1, events.length);
  const parallelChildren = new WeakSet();

  return {
    skipImagePreload: true,
    assetLoader: resolveEditorAsset,
    onBackdropChange: (url, options, resolvedUrl) => {
      if (!url) {
        setBackdropSrc(null);
        setBackdropOptions(null);
        setSceneMode('live');
      } else {
        setSceneMode('backdrop');
        setBackdropSrc(resolvedUrl || url);
        setBackdropOptions(options || null);
      }
    },
    onDialogueStart: ({ actor, portraitUrl, expression, isCutin, slot }) => {
      const resolvedExpr = expression && expression !== 'neutral' ? expression : null;
      if (isCutin) {
        setCutinSrc(portraitUrl || null);
        setCutinVisible(Boolean(portraitUrl));
        setPortraitVisible(false);
      } else {
        setPortraitSrc(portraitUrl || null);
        setPortraitVisible(Boolean(portraitUrl));
        setCutinVisible(false);
        if (portraitUrl && actor) {
          setCastSlots(prev => {
            const next = { left: null, center: null, right: null };
            const actorKey = String(actor).toUpperCase();
            let targetSlot = ['left', 'center', 'right'].includes(String(slot || '').toLowerCase())
              ? String(slot).toLowerCase()
              : null;
            if (!targetSlot) {
              targetSlot =
                ['left', 'center', 'right'].find(
                  k => String(prev[k]?.actor || '').toUpperCase() === actorKey
                ) ||
                ['left', 'right', 'center'].find(k => !prev[k]) ||
                'left';
            }
            for (const k of ['left', 'center', 'right']) {
              if (prev[k]) next[k] = { ...prev[k], active: false };
            }
            next[targetSlot] = {
              actor,
              portraitUrl,
              portraitSrc: portraitUrl,
              expression: resolvedExpr,
              slot: targetSlot,
              active: true,
            };
            return next;
          });
        }
      }
      setCurrentExpression(resolvedExpr);
      setSpeaker(actor || '—');
      setDialogueText('');
    },
    onDialogueProgress: ({ displayedText }) => {
      setDialogueText(displayedText);
    },
    onChoiceShow: options => (forExport ? Promise.resolve(0) : showChoicePrompt(options)),
    onWaitForInput: () => (forExport ? waitMs(400) : waitStageInput()),
    onTransition: async resolved => {
      const name = String(
        resolved.requestedEffect || resolved.effect || resolved.type || 'fade'
      ).toLowerCase();
      const duration = resolved.durationMs || 350;
      const direction = resolved.direction || 'out';
      const clearBackdropAtMidpoint =
        name === 'fadeoutbackdrop' || name === 'fade' || name === 'fade-out' || name === 'fade_out';
      const clearPortraitsAtMidpoint = name === 'wipe';
      await runAnimatedTransition(name, direction, duration, {
        onMidpoint: () => {
          if (clearBackdropAtMidpoint) setBackdropSrc(null);
          if (clearPortraitsAtMidpoint) {
            setCutinVisible(false);
            setPortraitVisible(false);
          }
        },
      });
    },
    onEvent: async ev => {
      if (ev?.type === 'parallel' && Array.isArray(ev.events)) {
        for (const child of ev.events) {
          if (child && typeof child === 'object') parallelChildren.add(child);
        }
      }
      if (!ev || !parallelChildren.has(ev)) {
        processedEvents += 1;
        const nextIdx = Math.min(processedEvents - 1, totalEvents - 1);
        setScrubIndex(nextIdx);
        onActiveEventChange?.(nextIdx);
        if (onStepProgress) {
          onStepProgress(processedEvents, totalEvents);
        }
      }
      switch (ev.type) {
        case 'mode':
          setSceneMode(ev.mode || 'backdrop');
          if (ev.mode === 'live') setBackdropSrc(null);
          break;
        case 'live3d':
          setSceneMode(ev.enabled ? 'live' : 'backdrop');
          if (ev.enabled) {
            setBackdropSrc(null);
            setBaseCamera(prev => ({ ...prev, distance: 15 }));
            if (live3dOrbitIntervalRef.current) clearInterval(live3dOrbitIntervalRef.current);
            live3dOrbitIntervalRef.current = setInterval(() => {
              if (stopFlag.current) {
                clearInterval(live3dOrbitIntervalRef.current);
                live3dOrbitIntervalRef.current = null;
                return;
              }
              setBaseCamera(prev => ({
                ...prev,
                yaw: ((prev.yaw || 0) + 0.55) % 360,
              }));
            }, 32);
          } else if (live3dOrbitIntervalRef.current) {
            clearInterval(live3dOrbitIntervalRef.current);
            live3dOrbitIntervalRef.current = null;
          }
          break;
        case 'stagemode':
          setSceneMode('live');
          break;
        case 'sprite': {
          setSceneMode('live');
          const id = ev.targetId || 'actor';
          const { subcmd, params = [], args = {} } = ev;
          const resolveFacing = (dx, dy, fallback, cx, cy) => {
            const lookId = args.lookAt || args.lookat;
            if (lookId && liveActorsRef.current?.[lookId]) {
              const other = liveActorsRef.current[lookId];
              const ldx = (other.mapX ?? cx) - cx;
              const ldy = (other.mapY ?? cy) - cy;
              if (Math.abs(ldx) >= Math.abs(ldy) && Math.abs(ldx) > 1e-3) {
                return ldx > 0 ? 'E' : 'W';
              }
              if (Math.abs(ldy) > 1e-3) return ldy > 0 ? 'S' : 'N';
            }
            if (Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) > 1e-3) {
              return dx > 0 ? 'E' : 'W';
            }
            if (Math.abs(dy) > 1e-3) return dy > 0 ? 'S' : 'N';
            return fallback;
          };
          if ((subcmd === 'path' || subcmd === 'spline') && params.length > 0) {
            const pts = parseWaypointTokens(params);
            if (pts.length > 0) {
              const ease = args.ease || 'smoothstep';
              const dur = Math.max(150, Number(args.duration) || 1200);
              setActorPaths(prev => ({
                ...prev,
                [id]: { waypoints: pts, ease, duration: dur },
              }));
              const steps = Math.max(4, Math.min(180, Math.round(dur / 32)));
              const stepMs = Math.max(16, Math.round(dur / steps));
              for (let s = 1; s <= steps; s++) {
                if (stopFlag.current) break;
                const pt = sampleMovementPath(pts, s / steps, ease);
                const projected = projectMapCoordsToStage(pt.x, pt.y, mapWidth, mapHeight);
                setLiveActors(prev => {
                  const cur = prev[id] || {
                    id,
                    x: projected.x,
                    y: projected.y,
                    mapX: pt.x,
                    mapY: pt.y,
                    facing: 'S',
                    anim: args.anim || 'walk',
                    visible: true,
                  };
                  const facing = resolveFacing(
                    pt.x - (cur.mapX ?? pt.x),
                    pt.y - (cur.mapY ?? pt.y),
                    cur.facing,
                    pt.x,
                    pt.y
                  );
                  return {
                    ...prev,
                    [id]: {
                      ...cur,
                      x: projected.x,
                      y: projected.y,
                      mapX: pt.x,
                      mapY: pt.y,
                      ...(Number.isFinite(pt.z) ? { mapZ: pt.z } : {}),
                      facing,
                      anim: s === steps ? 'idle' : args.anim || 'walk',
                    },
                  };
                });
                if (s < steps) await waitMs(stepMs);
              }
            }
            break;
          }
          if ((subcmd === 'walk' || subcmd === 'move') && params.length >= 2) {
            const tx = Number(params[0]);
            const ty = Number(params[1]);
            const tz = params[2] !== undefined ? Number(params[2]) : undefined;
            if (Number.isFinite(tx) && Number.isFinite(ty)) {
              const existing = liveActorsRef.current?.[id];
              const startX = Number.isFinite(existing?.mapX) ? existing.mapX : tx;
              const startY = Number.isFinite(existing?.mapY) ? existing.mapY : ty;
              const startZ = Number.isFinite(existing?.mapZ) ? existing.mapZ : (tz ?? 0);
              const dx = tx - startX;
              const dy = ty - startY;
              const dz = Number.isFinite(tz) ? tz - startZ : 0;
              const dur = Math.max(0, Number(args.duration ?? (subcmd === 'walk' ? 550 : 350)));
              const ease = args.ease || 'smoothstep';
              const walkAnim = args.anim || (subcmd === 'walk' ? 'walk' : 'idle');
              if (dur <= 30 || stopFlag.current || (Math.abs(dx) < 1e-4 && Math.abs(dy) < 1e-4)) {
                const projected = projectMapCoordsToStage(tx, ty, mapWidth, mapHeight);
                setLiveActors(prev => ({
                  ...prev,
                  [id]: {
                    ...(prev[id] || { id, facing: 'S', visible: true }),
                    x: projected.x,
                    y: projected.y,
                    mapX: tx,
                    mapY: ty,
                    ...(Number.isFinite(tz) ? { mapZ: tz } : {}),
                    facing: resolveFacing(dx, dy, prev[id]?.facing || 'S', tx, ty),
                    anim: 'idle',
                  },
                }));
              } else {
                const steps = Math.max(3, Math.min(180, Math.round(dur / 32)));
                const stepMs = Math.max(16, Math.round(dur / steps));
                for (let s = 1; s <= steps; s++) {
                  if (stopFlag.current) break;
                  const u = evaluateEasing(s / steps, ease);
                  const nx = startX + dx * u;
                  const ny = startY + dy * u;
                  const nz = startZ + dz * u;
                  const projected = projectMapCoordsToStage(nx, ny, mapWidth, mapHeight);
                  setLiveActors(prev => ({
                    ...prev,
                    [id]: {
                      ...(prev[id] || { id, facing: 'S', visible: true }),
                      x: projected.x,
                      y: projected.y,
                      mapX: nx,
                      mapY: ny,
                      ...(Number.isFinite(tz) ? { mapZ: nz } : {}),
                      facing: resolveFacing(dx, dy, prev[id]?.facing || 'S', nx, ny),
                      anim: s === steps ? 'idle' : walkAnim,
                    },
                  }));
                  if (s < steps) await waitMs(stepMs);
                }
              }
            }
            break;
          }
          setLiveActors(prev => {
            const cur = prev[id] || {
              id,
              x: 50,
              y: 55,
              mapX: mapWidth / 2,
              mapY: mapHeight / 2,
              facing: 'S',
              anim: 'idle',
              visible: true,
            };
            const next = { ...cur };
            if (subcmd === 'teleport' && params.length >= 2) {
              const mx = Number(params[0]);
              const my = Number(params[1]);
              const mz = params[2] !== undefined ? Number(params[2]) : undefined;
              const projected = projectMapCoordsToStage(mx, my, mapWidth, mapHeight);
              next.x = projected.x;
              next.y = projected.y;
              if (Number.isFinite(mx)) next.mapX = mx;
              if (Number.isFinite(my)) next.mapY = my;
              if (Number.isFinite(mz)) next.mapZ = mz;
              next.anim = 'idle';
            } else if (subcmd === 'face' && params[0]) {
              next.facing = params[0];
            } else if ((subcmd === 'animate' || subcmd === 'anim') && params[0]) {
              next.anim = params[0];
            } else if (subcmd === 'hide') {
              next.visible = false;
            } else if (subcmd === 'show') {
              next.visible = true;
            }
            return { ...prev, [id]: next };
          });
          break;
        }
        case 'bubble': {
          setSceneMode('live');
          setLiveBubbles(prev => ({ ...prev, [ev.spriteId]: ev.text || '' }));
          const dur = Number(ev.duration) || 2200;
          scheduleTimer(() => {
            setLiveBubbles(prev => {
              const next = { ...prev };
              delete next[ev.spriteId];
              return next;
            });
          }, dur);
          break;
        }
        case 'zone': {
          setZoneBanner(`Transition → ${ev.zoneId || 'zone'} (${ev.options?.effect || 'fade'})`);
          await runAnimatedTransition(
            ev.options?.effect || 'fade',
            'out',
            Number(ev.options?.duration) || 450,
            {
              onMidpoint: () => {
                if (ev.zoneId && typeof onSwitchZone === 'function') {
                  onSwitchZone(ev.zoneId);
                }
              },
            }
          );
          setZoneBanner(null);
          break;
        }
        case 'camera':
          await applyStageCamera(ev.subcmd, ev.params, ev.args);
          break;
        case 'vfx':
          spawnPreviewVfx({
            preset: ev.preset || 'spark',
            x: ev.x,
            y: ev.y,
            z: ev.z,
            targetId: ev.targetId || ev.args?.target || ev.args?.targetId || null,
            count: Number(ev.args?.count) || 20,
            duration: Number(ev.args?.duration) || 750,
            args: ev.args || {},
          });
          break;
        case 'hitstop': {
          const dur = Number(ev.duration ?? ev.args?.duration ?? 90);
          setShakeOffset({ x: 2, y: -2, rotate: 0.4 });
          await waitMs(dur);
          setShakeOffset({ x: 0, y: 0, rotate: 0 });
          break;
        }
        case 'damage': {
          const amount = ev.amount ?? 0;
          const kind = ev.kind || 'damage';
          const color = kind === 'crit' ? '#fbbf24' : '#ffffff';
          const popupId = nextIdRef.current++;
          const mapX = Number.isFinite(Number(ev.x)) ? Number(ev.x) : mapWidth / 2;
          const mapY = Number.isFinite(Number(ev.y)) ? Number(ev.y) : mapHeight / 2;
          const projected =
            ev.x !== undefined && ev.y !== undefined
              ? projectMapCoordsToStage(mapX, mapY, mapWidth, mapHeight)
              : { x: 50, y: 30 };
          setDamagePopups(prev => [
            ...prev,
            {
              id: popupId,
              x: projected.x,
              y: projected.y,
              mapX,
              mapY,
              mapZ: Number(ev.z ?? 1.4),
              amount,
              kind,
              color,
            },
          ]);
          scheduleTimer(() => {
            setDamagePopups(prev => prev.filter(p => p.id !== popupId));
          }, 1000);
          break;
        }
        case 'set':
          setZoneBanner(`${ev.key} = ${ev.value}`);
          scheduleTimer(() => setZoneBanner(null), 280);
          break;
        case 'hook':
          if (ev.action === 'runScript') {
            setZoneBanner(`runScript ${ev.args?.name || ev.args?.script || ''}`.trim());
            scheduleTimer(() => setZoneBanner(null), 400);
          }
          break;
        case 'atmosphere': {
          const base = resolveAtmosphereConfig(ev.preset);
          const nextAtm = {
            ...base,
            ...(ev.args || {}),
            preset: ev.preset || base?.preset || 'custom',
          };
          setLiveAtmosphere(prev => ({ ...(prev || {}), ...nextAtm }));
          if (nextAtm.bloom !== undefined) {
            setLivePostProcessing(prev => ({
              ...prev,
              bloom: {
                enabled: Number(nextAtm.bloom) > 0,
                intensity: Number(nextAtm.bloom),
                threshold: Number(nextAtm.bloomThreshold ?? 0.68),
              },
            }));
          }
          break;
        }
        case 'fog': {
          const fogColor =
            ev.args?.color !== undefined ? parseVec(ev.args.color, [0.08, 0.08, 0.16]) : undefined;
          setLiveAtmosphere(prev => ({
            ...(prev || {}),
            fogEnabled: ev.enabled !== false,
            ...(fogColor ? { fogColor } : {}),
            ...(ev.args?.near !== undefined ? { fogNear: Number(ev.args.near) } : {}),
            ...(ev.args?.far !== undefined ? { fogFar: Number(ev.args.far) } : {}),
          }));
          break;
        }
        case 'skybox':
          setLiveAtmosphere(prev => ({ ...(prev || {}), skybox: ev.shader || 'cosmic' }));
          break;
        case 'bloom':
          setLivePostProcessing(prev => ({
            ...prev,
            bloom:
              ev.enabled === false
                ? { enabled: false, intensity: 0 }
                : {
                    enabled: true,
                    intensity: Number(ev.args?.intensity ?? 0.8),
                    threshold: Number(ev.args?.threshold ?? 0.65),
                    radius: Number(ev.args?.radius ?? 2.0),
                  },
          }));
          break;
        case 'focal':
          setLivePostProcessing(prev => ({
            ...prev,
            focal:
              ev.enabled === false
                ? { enabled: false, blurAmount: 0 }
                : {
                    enabled: true,
                    focusY: Number(ev.args?.y ?? ev.args?.focusY ?? 0.5),
                    focusRange: Number(ev.args?.range ?? ev.args?.focusRange ?? 0.22),
                    blurAmount: Number(ev.args?.blur ?? ev.args?.blurAmount ?? 1.8),
                  },
          }));
          break;
        case 'light': {
          const lid = String(ev.id || 'cutscene_light');
          setLiveLights(prev => {
            if (ev.subcmd === 'remove' || ev.subcmd === 'off') {
              return prev.filter(l => l.id !== lid);
            }
            const pos = parseVec(ev.args?.pos ?? ev.args?.position, [
              mapWidth / 2,
              mapHeight / 2,
              2,
            ]);
            const color = parseVec(ev.args?.color, [1, 0.9, 0.7]);
            const intensity = Number(ev.args?.intensity ?? ev.args?.density ?? 1.2);
            const entry = { id: lid, position: pos, color, intensity, density: intensity };
            const idx = prev.findIndex(l => l.id === lid);
            if (idx >= 0) {
              const copy = [...prev];
              copy[idx] = { ...copy[idx], ...entry };
              return copy;
            }
            return [...prev, entry];
          });
          break;
        }
        case 'emotion': {
          const expr = String(ev.expression || 'neutral').toLowerCase();
          const resolvedExpr = expr !== 'neutral' ? expr : null;
          setCurrentExpression(resolvedExpr);
          const targetKey = String(ev.actor || '').toUpperCase();
          setCastSlots(prev => {
            const next = { ...prev };
            for (const k of ['left', 'center', 'right']) {
              const entry = next[k];
              if (!entry) continue;
              if (
                targetKey ? String(entry.actor || '').toUpperCase() === targetKey : entry.active
              ) {
                next[k] = { ...entry, expression: resolvedExpr };
              }
            }
            return next;
          });
          break;
        }
        case 'subtitle': {
          const rawSub = String(ev.text || '').trim();
          const isClear =
            !rawSub || rawSub.toLowerCase() === 'clear' || rawSub.toLowerCase() === 'none';
          const nextSub = isClear ? null : { text: rawSub, speaker: ev.speaker || speaker || null };
          setActiveSubtitle(nextSub);
          if (nextSub && Number(ev.duration) > 0) {
            scheduleTimer(() => setActiveSubtitle(null), Number(ev.duration));
          }
          break;
        }
        case 'voice': {
          setActiveVoice(
            ev.target ? { target: ev.target, actor: ev.actor || speaker || null } : null
          );
          if (lipSyncIntervalRef.current) {
            clearInterval(lipSyncIntervalRef.current);
            lipSyncIntervalRef.current = null;
          }
          if (ev.target) {
            let tick = 0;
            setLipSyncLevel(0.6);
            lipSyncIntervalRef.current = setInterval(() => {
              if (stopFlag.current) {
                clearInterval(lipSyncIntervalRef.current);
                lipSyncIntervalRef.current = null;
                setLipSyncLevel(0);
                return;
              }
              tick += 1;
              setLipSyncLevel(0.25 + ((Math.sin(tick * 1.7) + 1) / 2) * 0.75);
            }, 95);
            scheduleTimer(
              () => {
                if (lipSyncIntervalRef.current) {
                  clearInterval(lipSyncIntervalRef.current);
                  lipSyncIntervalRef.current = null;
                }
                setLipSyncLevel(0);
              },
              Number(ev.duration) || 2200
            );
          } else {
            setLipSyncLevel(0);
          }
          break;
        }
        case 'effect': {
          const sub = String(ev.subcmd || '').toLowerCase();
          if (sub === 'flash') {
            const dur = Number(ev.params?.[0] ?? ev.args?.duration ?? 200);
            let color = ev.args?.color || '#ffffff';
            if (typeof color === 'string' && !color.startsWith('#') && color.includes(',')) {
              const rgb = parseVec(color, [1, 1, 1]);
              const scale = rgb.some(v => v > 1) ? 1 : 255;
              color = `rgb(${Math.round((rgb[0] ?? 1) * scale)}, ${Math.round((rgb[1] ?? 1) * scale)}, ${Math.round((rgb[2] ?? 1) * scale)})`;
            }
            setScreenFlash({ color, opacity: Number(ev.args?.intensity ?? 0.85) });
            scheduleTimer(() => setScreenFlash(null), dur);
          } else if (sub === 'clear') {
            setLivePostProcessing(prev => ({ ...prev, effects: {} }));
          } else if (sub === 'disable' || sub === 'off') {
            const target = ev.params?.[0] || ev.args?.effect || ev.args?.name;
            if (target) {
              setLivePostProcessing(prev => {
                const nextEffects = { ...(prev.effects || {}) };
                delete nextEffects[target];
                return { ...prev, effects: nextEffects };
              });
            }
          } else if (sub) {
            setLivePostProcessing(prev => ({
              ...prev,
              effects: { ...(prev.effects || {}), [sub]: { ...(ev.args || {}) } },
            }));
          }
          break;
        }
        default:
          break;
      }
      if (forExport) {
        await waitMs(50);
      }
    },
  };
}
