/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { createMachine } from '../stateMachine.js';
import Resources from '../../utils/resources.js';
import { debug } from '../../utils/debugLogger.js';
import { parsePxcScript, parsePxcCommand, parsePxcBracket, compileVfxToPxc } from './PxcParser.js';
import { createSeededRng, resolveVfxValue, resolveVfxSpawnPoints } from '../vfx/vfxContext.js';
// Re-exported so hosts that already depend on `PxcPlayer` can reach the pure
// evaluator (projection/camera/state maths) without a second import path.
export {
  evaluateCutsceneStateAt,
  projectMapCoordsToStage,
  reduceCameraCommand,
} from './PxcEvaluator.js';
import {
  parseVec,
  handleCameraCommand,
  handleEffectCommand,
  handleAtmosphereCommand,
  handleFogCommand,
  handleBloomCommand,
  handleFocalCommand,
  handleSkyboxCommand,
  handleLightCommand,
} from './handlers/cameraAtmosphereHandlers.js';
import {
  handleAudioCommand,
  playBgm,
  playSfx,
  playVoiceBlocking,
  stopBgm,
  stopAllAudio,
} from './handlers/audioHandlers.js';
import {
  handleBubbleCommand,
  handleEmotionCommand,
  handleSubtitleCommand,
  handleVoiceCommand,
  handleBranchCommand,
  showBackdrop,
  resolveCharacterImagePath,
  showChoice,
  defineCharacter,
  showDialogue,
  typeText,
  renderDialogue,
} from './handlers/dialogueHandlers.js';
import {
  evaluateCondition,
  handleZoneCommand,
  handleSpriteCommand,
  handleParallel,
  handleHitstop,
  handleStageMode,
  handleLive3d,
  doAction,
  doHook,
  doTransition,
} from './handlers/stageFlowHandlers.js';

/** PxcPlayer - Canonical .pxc Cutscene Player Plays SpritzCut DSL format cutscenes with audio, backdrops, dialogue, camera, and VFX. Serves both the in-game WebGL/HUD runtime and the Editor's 2D stage preview via optional host/stage callbacks (`assetLoader`, `onDialogueStart`, `onDialogueProgress`, `onChoiceShow`, `onTransition`, `onEvent`, `onWaitForInput`). */
export default class PxcPlayer {
  /** Creates a new PxcPlayer instance. @param {GLEngine} engine - Engine. @param {Object} [callbacks] - Callbacks. */
  constructor(engine, callbacks = {}) {
    this.engine = engine;
    this.callbacks = {
      ...callbacks,
      onDialogueStart: callbacks.onDialogueStart || null,
      onDialogueProgress: callbacks.onDialogueProgress || null,
      onDialogueShow: callbacks.onDialogueShow || null,
      onDialogueHide: callbacks.onDialogueHide || null,
      onBackdropChange: callbacks.onBackdropChange || null,
      onChoiceShow: callbacks.onChoiceShow || null,
      onTransition: callbacks.onTransition || null,
      onEvent: callbacks.onEvent || null,
      onWaitForInput: callbacks.onWaitForInput || null,
      assetLoader: callbacks.assetLoader || null,
      skipImagePreload: Boolean(callbacks.skipImagePreload),
      onCutsceneStart: callbacks.onStart || callbacks.onCutsceneStart || null,
      onCutsceneEnd: callbacks.onEnd || callbacks.onCutsceneEnd || null,
    };

    // Character definitions from @char commands
    this.characters = {};
    this.variables = {};
    this._vars = this.variables;

    // Visual state
    this.currentBackdrop = null;
    this.backdropImage = null;
    this.portraitImage = null;
    this.cutinImage = null;
    this.currentSpeaker = '';
    this.currentText = '';
    this.displayedText = '';
    this.isTyping = false;

    // Playback state
    this.skipRequested = false;
    this._pendingWaiters = new Set();
    this._prevTimeScale = null;
    this._live3dActivated = false;
    this._cameraSnapshot = null;
    this._cutsceneChangedCamera = false;
    this._cutsceneReboundCamera = false;
    this._cutsceneChangedZone = false;

    // Explicit playback state machine: stopped <-> playing <-> paused
    /** @type {import('../stateMachine.js').ReturnType<typeof createMachine>} */
    this.playbackMachine = createMachine({
      initial: 'stopped',
      context: { pauseStartTime: null },
      states: {
        stopped: {
          entry: ctx => {
            ctx.pauseStartTime = null;
          },
          on: {
            PLAY: { target: 'playing' },
          },
        },
        playing: {
          on: {
            PAUSE: { target: 'paused' },
            STOP: { target: 'stopped' },
          },
        },
        paused: {
          entry: ctx => {
            ctx.pauseStartTime = Date.now();
          },
          exit: ctx => {
            ctx.pauseStartTime = null;
          },
          on: {
            RESUME: { target: 'playing' },
            STOP: { target: 'stopped' },
          },
        },
      },
    });

    // Configuration
    this.typewriterSpeed = 40; // ms per character
    this.autoAdvance = false;
    this.autoAdvanceDelay = 1500; // ms to wait after text completes

    // Audio refs
    this.bgmAudio = null;
    this.sfxAudio = null;
    this.voiceAudio = null;

    // Resource cache
    this.resourceCache = {};
    this.hudElementId = null;

    // Dialogue box styling
    this.dialogueStyle = {
      boxColor: 'rgba(20, 30, 50, 0.9)',
      borderColor: '#4a9eff',
      textColor: '#ffffff',
      speakerColor: '#4af0ff',
      font: '20px minecraftia',
      speakerFont: '16px minecraftia',
      padding: 20,
      portraitSize: 100,
    };
  }

  /** Parse .pxc script into events (delegates to shared PxcParser) @param {string} scriptText - Script text. @returns {unknown} */
  parseScript(scriptText) {
    return parsePxcScript(scriptText);
  }

  /** Parses command. @param {*} line - Line. @returns {unknown} */
  parseCommand(line) {
    return parsePxcCommand(line);
  }

  /** Parses bracket. @param {*} bracketContent - Bracket content. @returns {unknown} */
  parseBracket(bracketContent) {
    return parsePxcBracket(bracketContent);
  }

  /** Load an asset (image, audio) via engine resource system @param {string} path - Path. @param {boolean} [isBackdrop] - Is backdrop. @returns {Promise<null>} */
  async loadAsset(path, isBackdrop = false) {
    if (!path) return null;

    // Check cache first
    if (this.resourceCache[path]) {
      return this.resourceCache[path];
    }

    if (typeof this.callbacks.assetLoader === 'function') {
      try {
        const loaded = await this.callbacks.assetLoader(path, isBackdrop);
        if (loaded) {
          this.resourceCache[path] = loaded;
          return loaded;
        }
      } catch {
        // Fall through to default engine/placeholder resolution
      }
    }

    if (/^(?:data|blob):/i.test(path)) return path;

    const clean = path.replace(/^\/+/, '');
    const zipCandidates = [clean, path];
    if (!clean.startsWith('textures/')) zipCandidates.push(`textures/${clean}`);
    if (!clean.startsWith('audio/')) zipCandidates.push(`audio/${clean}`);

    const zip = this.engine?.spritz?.zip || this.engine?.spritz?.world?.zip;
    if (zip && typeof zip.file === 'function') {
      for (const candidate of zipCandidates) {
        try {
          const entry = zip.file(candidate);
          if (entry && typeof entry.async === 'function') {
            const url = URL.createObjectURL(await entry.async('blob'));
            this.resourceCache[path] = url;
            return url;
          }
        } catch {
          // RemotePackage may throw on missing candidate; try next
        }
      }
    }

    // Manifest-hosted games use the package directory as Resources.basePath.
    // Keep absolute URLs intact, and resolve package paths relative to that
    // manifest so cutscene art/audio follows the same rules as map assets.
    if (this.engine?.manifestUrl) {
      const url =
        /^(?:[a-z][a-z\d+.-]*:)?\/\//i.test(path) || path.startsWith('/')
          ? path
          : new URL(path, `${Resources.basePath.replace(/\/$/, '')}/`).href;
      this.resourceCache[path] = url;
      return url;
    }

    // Fallback to placeholder
    const name = path.split('/').pop() || (isBackdrop ? 'BACKDROP' : 'SPRITE');
    const placeholder = this.generatePlaceholder(name, isBackdrop);
    this.resourceCache[path] = placeholder;
    return placeholder;
  }

  /** Generate a placeholder image as data URL @param {string} name - Name. @param {boolean} [isBackdrop] - Is backdrop. @returns {string} */
  generatePlaceholder(name, isBackdrop = false) {
    const displayName = (name || 'UNKNOWN').toUpperCase();
    if (isBackdrop) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="900"><rect width="100%" height="100%" fill="#08202a"/><text x="50%" y="80%" font-size="64" fill="#aee6ff" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
      return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    } else {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512"><rect width="100%" height="100%" fill="#112430"/><text x="50%" y="50%" font-size="72" fill="#7dd3fc" text-anchor="middle" dominant-baseline="middle" font-family="system-ui, sans-serif" font-weight="bold">${displayName}</text></svg>`;
      return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
    }
  }

  /** Load an image from URL and return Image object @param {string} url - URL. @returns {Promise<Promise|null>} */
  async loadImage(url) {
    if (!url || typeof Image === 'undefined') return null;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = err => reject(err);
      img.src = url;
    });
  }

  /** Play cutscene from script text @param {string} scriptText - Script text. @returns {Promise<void>} */
  async playCutscene(scriptText) {
    if (this.playbackMachine.matches('playing')) {
      console.warn('[PxcPlayer] Cutscene already playing');
      return;
    }

    this.playbackMachine.send({ type: 'PLAY' });
    this.skipRequested = false;
    this._cutsceneChangedCamera = false;
    this._cutsceneReboundCamera = false;
    this._cutsceneChangedZone = false;
    const cam = this.engine?.renderManager?.camera;
    this._cameraSnapshot = typeof cam?.snapshot === 'function' ? cam.snapshot() : null;
    this._focusId = `cutscene:pxc:${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    this.engine?.uiFocus?.push(this._focusId, { blocksGameplay: true, blocksPicker: true });
    if (this.engine?.hud?.registerElement) {
      this.hudElementId = `pxc-cutscene-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      this.engine.hud.registerElement(this.hudElementId, this);
    }
    const events = this.parseScript(scriptText);

    debug('PxcPlayer', 'Playing cutscene with', events.length, 'events');

    try {
      // Notify start callback
      if (this.callbacks.onCutsceneStart) {
        this.callbacks.onCutsceneStart();
      }

      const ifStack = [];
      const isBranchActive = () => ifStack.every(frame => frame.active);
      const labelMap = Object.create(null);
      events.forEach((ev, idx) => {
        if (ev.type === 'label' && ev.name) {
          labelMap[ev.name] = idx;
        }
      });

      for (let i = 0; i < events.length; i++) {
        const event = events[i];
        if (!this.playbackMachine.matches('playing')) break;
        if (this.skipRequested) break;

        if (event.type === 'label') continue;

        if (event.type === 'control') {
          if (event.cmd === 'if') {
            const parentActive = isBranchActive();
            const condResult = parentActive ? this.evaluateCondition(event.raw) : false;
            ifStack.push({ active: condResult, anyTaken: condResult, parentActive });
            continue;
          }
          if (event.cmd === 'else') {
            const top = ifStack[ifStack.length - 1];
            if (top) {
              top.active = top.parentActive && !top.anyTaken;
              top.anyTaken = true;
            }
            continue;
          }
          if (event.cmd === 'endif') {
            ifStack.pop();
            continue;
          }
        }

        if (!isBranchActive()) continue;

        // Wait while paused
        while (this.playbackMachine.matches('paused')) {
          await new Promise(resolve => setTimeout(resolve, 50));
          if (this.skipRequested || !this.playbackMachine.matches('playing')) break;
        }
        if (this.skipRequested || !this.playbackMachine.matches('playing')) break;

        if (event.type === 'end') {
          break;
        }

        if (event.type === 'goto') {
          if (event.target && labelMap[event.target] !== undefined) {
            ifStack.length = 0;
            i = labelMap[event.target];
          }
          continue;
        }

        if (event.type === 'choice') {
          const chosenIdx = await this.showChoice(event.options || []);
          const chosen = event.options?.[chosenIdx] || event.options?.[0];
          if (chosen?.label && labelMap[chosen.label] !== undefined) {
            ifStack.length = 0;
            i = labelMap[chosen.label];
          }
          continue;
        }

        await this.handleEvent(event);
        if (this._pendingBranchTarget) {
          const target = this._pendingBranchTarget;
          this._pendingBranchTarget = null;
          if (labelMap[target] !== undefined) {
            ifStack.length = 0;
            i = labelMap[target];
          }
        }
      }
    } finally {
      this.playbackMachine.send({ type: 'STOP' });
      this.cleanup();
    }

    if (this.callbacks.onCutsceneEnd) {
      this.callbacks.onCutsceneEnd();
    }
  }

  /** Compile a `.vfx.json` timeline definition into SpritzCut DSL text. Supports both explicit `tracks[]` and metadata-only VFX definitions. @param {object} vfxDef @returns {string} */
  static compileVfxToPxc(vfxDef) {
    return compileVfxToPxc(vfxDef);
  }

  /** Play a `.vfx.json` timeline object directly with optional runtime context (`caster`, `target`, `targets`, `damage`, `isCrit`, `element`, `vars`). @param {object} vfxDef @param {Record<string, any>} [runtimeContext={}] @returns {Promise<void>} */
  async playVfxTimeline(vfxDef, runtimeContext = {}) {
    if (!vfxDef || typeof vfxDef !== 'object') return;
    const targeting =
      vfxDef.targeting && typeof vfxDef.targeting === 'object' ? vfxDef.targeting : {};
    this._vfxContext = {
      ...targeting,
      ...(runtimeContext || {}),
    };
    try {
      if (!Array.isArray(vfxDef.tracks) || vfxDef.tracks.length === 0) {
        if (vfxDef.cutawayScript) {
          await this.playCutsceneFile(vfxDef.cutawayScript);
          return;
        }
      }
      const pxc = PxcPlayer.compileVfxToPxc(vfxDef);
      await this.playCutscene(pxc);
    } finally {
      this._vfxContext = null;
    }
  }

  /** Play cutscene or `.vfx.json` timeline from file path (loads from zip/resources) @param {string} filePath - File path. @returns {Promise<void>} */
  async playCutsceneFile(filePath) {
    try {
      let scriptText = null;

      // Try loading from zip via JSZip .file()
      const zip = this.engine?.spritz?.zip || this.engine?.spritz?.world?.zip;
      if (zip && typeof zip.file === 'function') {
        const zipEntry = zip.file(filePath);
        if (zipEntry) {
          scriptText = await zipEntry.async('string');
        }
      }

      // Try loading via fetch
      if (!scriptText && typeof fetch === 'function') {
        const response = await fetch(filePath);
        if (response.ok) scriptText = await response.text();
      }

      if (scriptText) {
        if (String(filePath).toLowerCase().endsWith('.vfx.json')) {
          const parsed = JSON.parse(scriptText);
          await this.playVfxTimeline(parsed);
          return;
        }
        await this.playCutscene(scriptText);
      } else {
        console.error('[PxcPlayer] Could not load cutscene file:', filePath);
      }
    } catch (err) {
      console.error('[PxcPlayer] Error loading cutscene:', err);
    }
  }

  /** Handle individual event @param {Event} event - Event. @returns {Promise<void>} */
  async handleEvent(event) {
    if (typeof this.callbacks.onEvent === 'function') {
      await this.callbacks.onEvent(event);
    }
    switch (event.type) {
      case 'mode':
        this.sceneMode = event.mode;
        if (event.mode === 'live') {
          await this.showBackdrop('none');
        }
        break;

      case 'zone':
        await this.handleZoneCommand(event.zoneId, event.options);
        break;

      case 'backdrop':
        await this.showBackdrop(event.url, event.options);
        break;

      case 'char':
        await this.defineCharacter(event.name, event.sprite, event.portrait, event.options);
        break;

      case 'speaker': {
        this.currentSpeaker = event.actor || '';
        const char = this.characters[event.actor];
        if (char?.portraitImage) {
          this.portraitImage = char.portraitImage;
        }
        break;
      }

      case 'dialogue':
        await this.showDialogue(event);
        break;

      case 'action':
        await this.doAction(event.actor, event.verb, event.args);
        break;

      case 'hook':
        await this.doHook(event.action, event.args);
        break;

      case 'transition':
        await this.doTransition(event.effect, event.options);
        break;

      case 'wait':
        await this.wait(event.duration);
        break;

      case 'waitInput':
        await this.waitForInput();
        break;

      case 'end':
        this.playbackMachine.send({ type: 'STOP' });
        break;

      case 'camera':
        await this.handleCameraCommand(event.subcmd, event.params, event.args);
        break;

      case 'bubble':
        this.handleBubbleCommand(event.spriteId, event.text, event.duration, event.args);
        break;
      case 'voice':
        await handleVoiceCommand(this, event);
        break;
      case 'emotion':
        handleEmotionCommand(this, event.actor, event.expression);
        break;
      case 'subtitle':
        await handleSubtitleCommand(this, event.text, event.speaker, event.duration);
        break;
      case 'branch':
        handleBranchCommand(this, event);
        break;
      case 'effect':
        this.handleEffectCommand(event.subcmd, event.params, event.args);
        break;

      case 'atmosphere':
        this.handleAtmosphereCommand(event.preset, event.args);
        break;

      case 'fog':
        this.handleFogCommand(event.enabled, event.args);
        break;

      case 'bloom':
        this.handleBloomCommand(event.enabled, event.args);
        break;

      case 'focal':
        this.handleFocalCommand(event.enabled, event.args);
        break;

      case 'skybox':
        await this.handleSkyboxCommand(event.shader, event.args);
        break;

      case 'light':
        this.handleLightCommand(event.subcmd, event.id, event.args);
        break;

      case 'text':
        await this.showDialogue({
          actor: event.args?.actor || event.args?.speaker || '',
          speaker: event.args?.speaker || event.args?.actor || '',
          text: event.raw || '',
          meta: event.args,
        });
        break;

      case 'sprite':
        await this.handleSpriteCommand(event.targetId, event.subcmd, event.params, event.args);
        break;

      case 'audio':
        await this.handleAudioCommand(event.subcmd, event.target, event.args);
        break;

      case 'set': {
        this._vars = this._vars || this.variables || {};
        this.variables = this._vars;
        const num = Number(event.value);
        this._vars[event.key] = event.value !== '' && !Number.isNaN(num) ? num : event.value;
        break;
      }

      case 'control':
        // @if/@else/@endif/@sync structural markers
        break;

      case 'parallel':
        // Execute multiple events concurrently, wait for all to finish
        await this.handleParallel(event.events || []);
        break;

      case 'hitstop':
        // Freeze gameplay for dramatic impact (hit-stop)
        this.handleHitstop(event.duration || 150);
        break;

      case 'timescale':
        if (this._prevTimeScale === null) {
          this._prevTimeScale = this.engine?.timeScale ?? 1.0;
        }
        this.engine?.setTimeScale?.(event.scale ?? 1.0, event.durationMs ?? 0);
        break;

      case 'vfx': {
        if (typeof event.preset === 'string' && event.preset.toLowerCase().endsWith('.vfx.json')) {
          let vfxText = null;
          if (typeof this.callbacks.assetLoader === 'function') {
            try {
              const loaded = await this.callbacks.assetLoader(event.preset, false);
              if (typeof loaded === 'string') vfxText = loaded;
            } catch {
              // Fall through to zip/fetch
            }
          }
          if (!vfxText) {
            const zip = this.engine?.spritz?.zip || this.engine?.spritz?.world?.zip;
            if (zip && typeof zip.file === 'function') {
              const zipEntry = zip.file(event.preset);
              if (zipEntry) vfxText = await zipEntry.async('string');
            }
          }
          if (!vfxText && typeof fetch === 'function') {
            try {
              const resp = await fetch(event.preset);
              if (resp.ok) vfxText = await resp.text();
            } catch {
              // Ignore fetch failure in headless mode
            }
          }
          if (vfxText) {
            const vfxDef = JSON.parse(vfxText);
            const subPxc = PxcPlayer.compileVfxToPxc(vfxDef);
            for (const subEv of this.parseScript(subPxc)) {
              if (subEv.type === 'end') break;
              if (this.skipRequested || !this.playbackMachine.matches('playing')) break;
              if (
                subEv.type === 'vfx' &&
                String(subEv.preset || '')
                  .toLowerCase()
                  .endsWith('.vfx.json')
              ) {
                continue;
              }
              await this.handleEvent(subEv);
            }
          }
          break;
        }

        const world = this.engine?.getContext?.()?.world || this.engine?.spritz?.world;
        const zone = world?.currentZone;
        const ctx = this._vfxContext || {};
        const rawSeed = event.args?.seed;
        const resolvedSeed =
          rawSeed === 'random' || rawSeed === 'rnd'
            ? Math.floor(Math.random() * 1_000_000)
            : Number.isFinite(Number(rawSeed))
              ? Number(rawSeed)
              : undefined;
        const rng = resolvedSeed !== undefined ? createSeededRng(resolvedSeed) : Math.random;
        const resolvedPreset = String(
          resolveVfxValue(event.preset, ctx, rng) || event.preset || 'spark'
        );
        const resolvedArgs = {};
        for (const [k, v] of Object.entries(event.args || {})) {
          resolvedArgs[k] =
            k === 'seed' && resolvedSeed !== undefined
              ? resolvedSeed
              : resolveVfxValue(v, ctx, rng);
        }
        if (resolvedArgs.scaleJitter && Number(resolvedArgs.scaleJitter) > 0) {
          const baseScale = Number(resolvedArgs.scale ?? 1);
          const j = Number(resolvedArgs.scaleJitter);
          resolvedArgs.scale = Math.max(
            0.2,
            Math.round((baseScale + (rng() - 0.5) * 2 * j) * 100) / 100
          );
        }

        const targetId = resolveVfxValue(event.targetId || event.args?.targetId || null, ctx, rng);
        const hasCoords = Number.isFinite(event.x) && Number.isFinite(event.y);
        let wx = hasCoords ? event.x : undefined;
        let wy = hasCoords ? event.y : undefined;
        let wz = Number.isFinite(event.z) ? event.z : undefined;

        if (!hasCoords && targetId) {
          const spr = zone?.getSpriteById?.(targetId) || world?.spriteDict?.[targetId];
          if (spr?.pos) {
            wx = Array.isArray(spr.pos) ? spr.pos[0] : spr.pos.x;
            wy = Array.isArray(spr.pos) ? spr.pos[1] : spr.pos.y;
            wz = (Array.isArray(spr.pos) ? spr.pos[2] : spr.pos.z) ?? 1;
          }
        }

        const hasSpatialRouting = Boolean(
          resolvedArgs.anchor ||
          resolvedArgs.aoe ||
          resolvedArgs.aoeShape ||
          ctx.aoeShape ||
          ctx.anchor
        );
        if (hasSpatialRouting && resolvedArgs.anchor !== 'screen') {
          const spawnPoints = resolveVfxSpawnPoints(
            {
              ...resolvedArgs,
              ...(Number.isFinite(wx) ? { x: wx } : {}),
              ...(Number.isFinite(wy) ? { y: wy } : {}),
              ...(Number.isFinite(wz) ? { z: wz } : {}),
            },
            ctx,
            rng
          );
          for (const pt of spawnPoints) {
            const firePoint = () => {
              this.engine?.renderManager?.emitParticles?.({
                preset: resolvedPreset,
                position: [pt.x, pt.y, pt.z ?? 1],
                ...resolvedArgs,
              });
              this.engine?.playPixelVfx?.(resolvedPreset, {
                ...resolvedArgs,
                x: pt.x,
                y: pt.y,
                z: pt.z ?? 1,
              });
            };
            if (pt.delayMs > 0) setTimeout(firePoint, pt.delayMs);
            else firePoint();
          }
          break;
        }

        let particlePos;
        if (Number.isFinite(wx) && Number.isFinite(wy)) {
          particlePos = [wx, wy, Number.isFinite(wz) ? wz : 1];
        } else {
          const av = zone?.avatar || zone?.getSpriteById?.('avatar') || world?.spriteDict?.avatar;
          const avPos = av?.pos;
          particlePos = avPos
            ? Array.isArray(avPos)
              ? [avPos[0], avPos[1], (avPos[2] ?? 0) + 1]
              : [avPos.x ?? 0, avPos.y ?? 0, (avPos.z ?? 0) + 1]
            : [0, 0, 1];
        }
        this.engine?.renderManager?.emitParticles?.({
          preset: resolvedPreset,
          position: particlePos,
          ...resolvedArgs,
        });

        const vfxOpts = { ...resolvedArgs };
        if (targetId) {
          vfxOpts.targetId = targetId;
        } else if (hasCoords) {
          vfxOpts.x = wx;
          vfxOpts.y = wy;
          if (Number.isFinite(wz)) vfxOpts.z = wz;
        } else {
          vfxOpts.space = 'screen';
        }
        this.engine?.playPixelVfx?.(resolvedPreset, vfxOpts);
        break;
      }

      case 'damage': {
        const world = this.engine?.getContext?.()?.world || this.engine?.spritz?.world;
        const zone = world?.currentZone;
        const ctx = this._vfxContext || {};
        const rng = Math.random;
        const resolvedAmount = resolveVfxValue(event.amount ?? 0, ctx, rng);
        const resolvedKind = String(resolveVfxValue(event.kind || 'damage', ctx, rng) || 'damage');
        const anchor = String(event.args?.anchor || '').toLowerCase();

        if (anchor === 'all_targets' && Array.isArray(ctx.targets) && ctx.targets.length > 0) {
          for (const t of ctx.targets) {
            const amt = t.damage !== undefined ? t.damage : resolvedAmount;
            const kind = t.isCrit === true ? 'crit' : t.isCrit === false ? 'damage' : resolvedKind;
            this.engine?.hud?.damagePopups?.spawn?.(t.x ?? 0, t.y ?? 0, amt, { type: kind });
          }
          break;
        }

        let dx = event.x ?? ctx.targetPos?.x ?? 0;
        let dy = event.y ?? ctx.targetPos?.y ?? 0;
        if (anchor === 'caster' && ctx.casterPos) {
          dx = ctx.casterPos.x;
          dy = ctx.casterPos.y;
        } else if (event.targetId) {
          const resolvedTid = resolveVfxValue(event.targetId, ctx, rng);
          const spr = zone?.getSpriteById?.(resolvedTid) || world?.spriteDict?.[resolvedTid];
          if (spr?.pos) {
            dx = Array.isArray(spr.pos) ? spr.pos[0] : (spr.pos.x ?? dx);
            dy = Array.isArray(spr.pos) ? spr.pos[1] : (spr.pos.y ?? dy);
          }
        }
        this.engine?.hud?.damagePopups?.spawn?.(dx, dy, resolvedAmount, {
          type: resolvedKind,
        });
        break;
      }

      case 'stagemode':
        // Live 3D Stage Mode: camera zooms to unit, shows stats overlay
        await this.handleStageMode(event.unitId, event.options);
        break;

      case 'live3d':
        // Toggle Live 3D Stage Mode (camera orbits around battle scene)
        this.handleLive3d(event.enabled);
        break;

      default:
        console.warn('[PxcPlayer] Unknown event type:', event.type);
    }
  }

  /** Evaluates `@if` conditionals against cutscene variables, store flags, character stats/resources (`stat(hero, atk) >= 20`, `hero.stats.atk >= 20`, `hero.level >= 5`), inventory (`has_item(hero, iron_key)`, `item:iron_key`), and statuses (`has_status(hero, poison)`). @param {string} expr @returns {boolean} */
  evaluateCondition(expr = '') {
    return evaluateCondition(this, expr);
  }

  /** Handles bubble command. @param {string} spriteId - Sprite ID. @param {string} text - Text. @param {number} [duration] - Duration. @param {Object} [args] - Args. @returns {unknown} */
  handleBubbleCommand(spriteId, text, duration = 2200, args = {}) {
    return handleBubbleCommand(this, spriteId, text, duration, args);
  }

  /** Handles camera command. @param {string} subcmd - Subcmd. @param {Array} [params] - Params. @param {Object} [args] - Args. @returns {Promise<*>} */
  async handleCameraCommand(subcmd, params = [], args = {}) {
    return handleCameraCommand(this, subcmd, params, args);
  }

  /** Parses vec. @param {string} raw - Raw. @param {string} fallback - Fallback. @returns {unknown} */
  _parseVec(raw, fallback) {
    return parseVec(raw, fallback);
  }

  /** Handles effect command. @param {string} subcmd - Subcmd. @param {Array} [params] - Params. @param {Object} [args] - Args. @returns {unknown} */
  handleEffectCommand(subcmd, params = [], args = {}) {
    return handleEffectCommand(this, subcmd, params, args);
  }

  /** Handles atmosphere command. @param {*} preset - Preset. @param {Object} [args] - Args. @returns {unknown} */
  handleAtmosphereCommand(preset, args = {}) {
    return handleAtmosphereCommand(this, preset, args);
  }

  /** Handles fog command. @param {boolean} enabled - Enabled. @param {Object} [args] - Args. @returns {unknown} */
  handleFogCommand(enabled, args = {}) {
    return handleFogCommand(this, enabled, args);
  }

  /** Handles bloom command. @param {boolean} enabled - Enabled. @param {Object} [args] - Args. @returns {unknown} */
  handleBloomCommand(enabled, args = {}) {
    return handleBloomCommand(this, enabled, args);
  }

  /** Handles focal command. @param {boolean} enabled - Enabled. @param {Object} [args] - Args. @returns {unknown} */
  handleFocalCommand(enabled, args = {}) {
    return handleFocalCommand(this, enabled, args);
  }

  /** Handles skybox command. @param {string} shaderName - Shader name. @param {Object} [args] - Args. @returns {Promise<*>} */
  async handleSkyboxCommand(shaderName, args = {}) {
    return handleSkyboxCommand(this, shaderName, args);
  }

  /** Handles light command. @param {string} subcmd - Subcmd. @param {string} id - ID. @param {Object} [args] - Args. @returns {unknown} */
  handleLightCommand(subcmd, id, args = {}) {
    return handleLightCommand(this, subcmd, id, args);
  }

  /** Handles zone command. @param {string} zoneId - Zone ID. @param {Object} [options] - Options. @returns {Promise<*>} */
  async handleZoneCommand(zoneId, options = {}) {
    return handleZoneCommand(this, zoneId, options);
  }

  /** Handles sprite command. @param {string} targetId - Target ID. @param {string} subcmd - Subcmd. @param {Array} [params] - Params. @param {Object} [args] - Args. @returns {Promise<*>} */
  async handleSpriteCommand(targetId, subcmd, params = [], args = {}) {
    return handleSpriteCommand(this, targetId, subcmd, params, args);
  }

  /** Handles audio command. @param {string} subcmd - Subcmd. @param {*} target - Target. @param {Object} [args] - Args. @returns {Promise<*>} */
  async handleAudioCommand(subcmd, target, args = {}) {
    return handleAudioCommand(this, subcmd, target, args);
  }

  /** Handles parallel. @param {*} events - Events. @returns {Promise<*>} */
  async handleParallel(events) {
    return handleParallel(this, events);
  }

  /** Handles hitstop. @param {number} duration - Duration. @returns {unknown} */
  handleHitstop(duration) {
    return handleHitstop(this, duration);
  }

  /** Handles stage mode. @param {string} unitId - Unit ID. @param {Object} [options] - Options. @returns {Promise<*>} */
  async handleStageMode(unitId, options = {}) {
    return handleStageMode(this, unitId, options);
  }

  /** Handles live3d. @param {boolean} enabled - Enabled. @returns {unknown} */
  handleLive3d(enabled) {
    return handleLive3d(this, enabled);
  }

  /** Shows backdrop. @param {string} url - URL. @param {Object} [options] - Options. @returns {Promise<*>} */
  async showBackdrop(url, options = {}) {
    return showBackdrop(this, url, options);
  }

  /** Resolves character image path. @param {*} portrait - Portrait. @param {Sprite} sprite - Sprite. @returns {Promise<*>} */
  async resolveCharacterImagePath(portrait, sprite) {
    return resolveCharacterImagePath(this, portrait, sprite);
  }

  /** Shows choice. @param {Array} [options] - Options. @returns {Promise<*>} */
  async showChoice(options = []) {
    return showChoice(this, options);
  }

  /** Handles define character. @param {string} name - Name. @param {Sprite} sprite - Sprite. @param {*} portrait - Portrait. @param {Object} [options] - Options. @returns {Promise<*>} */
  async defineCharacter(name, sprite, portrait, options = {}) {
    return defineCharacter(this, name, sprite, portrait, options);
  }

  /** Shows dialogue. @param {Event} event - Event. @returns {Promise<*>} */
  async showDialogue(event) {
    return showDialogue(this, event);
  }

  /** Handles type text. @param {string} text - Text. @returns {Promise<*>} */
  async typeText(text) {
    return typeText(this, text);
  }

  /** Renders dialogue. @returns {unknown} */
  renderDialogue() {
    return renderDialogue(this);
  }

  /** HUD callback used to keep the cutscene visible between engine frames. The game renderer clears the HUD canvas every frame, so drawing only during the typewriter timer would otherwise leave the scene invisible. */
  render() {
    if (!this.playbackMachine.matches('playing') || !this.engine?.hud) return;
    if (this.currentText) this.renderDialogue();
    else this.engine.hud.drawCutsceneElements?.();
  }

  /** Handles do action. @param {*} actor - Actor. @param {*} verb - Verb. @param {Object} [args] - Args. @returns {Promise<*>} */
  async doAction(actor, verb, args = {}) {
    return doAction(this, actor, verb, args);
  }

  /** Handles do hook. @param {string} action - Action. @param {Array} args - Args. @returns {Promise<*>} */
  async doHook(action, args) {
    return doHook(this, action, args);
  }

  /** Plays BGM. @param {string} audioPath - Audio path. @returns {Promise<*>} */
  async playBgm(audioPath) {
    return playBgm(this, audioPath);
  }

  /** Plays SFX. @param {string} audioPath - Audio path. @param {Object} [options] - Options. @returns {Promise<*>} */
  async playSfx(audioPath, options = {}) {
    return playSfx(this, audioPath, options);
  }

  /** Plays voice blocking. @param {string} audioPath - Audio path. @returns {Promise<*>} */
  async playVoiceBlocking(audioPath) {
    return playVoiceBlocking(this, audioPath);
  }

  /** Stops BGM. @returns {unknown} */
  stopBgm() {
    return stopBgm(this);
  }

  /** Stops all. @returns {unknown} */
  stopAll() {
    return stopAllAudio(this);
  }

  /** Handles do transition. @param {*} effect - Effect. @param {Object} [options] - Options. @returns {Promise<*>} */
  async doTransition(effect, options = {}) {
    return doTransition(this, effect, options);
  }

  /** Wait for duration @param {number} duration - Duration. @returns {Promise} */
  wait(duration) {
    const targetMs = Math.max(0, Number(duration) || 0);
    if (this.skipRequested || targetMs <= 0) return Promise.resolve();
    return new Promise(resolve => {
      let remaining = targetMs;
      let last = Date.now();
      const tick = () => {
        if (this.skipRequested || this.playbackMachine.matches('stopped')) {
          resolve();
          return;
        }
        const now = Date.now();
        if (!this.playbackMachine.matches('paused')) {
          remaining -= Math.max(0, now - last);
        }
        last = now;
        if (remaining <= 0) {
          resolve();
        } else {
          setTimeout(tick, Math.min(25, remaining));
        }
      };
      setTimeout(tick, Math.min(25, remaining));
    });
  }

  /** Cancel all pending input/choice waiters. @private */
  _cancelPendingWaiters() {
    if (!this._pendingWaiters || this._pendingWaiters.size === 0) return;
    const waiters = Array.from(this._pendingWaiters);
    this._pendingWaiters.clear();
    for (const cancel of waiters) {
      try {
        cancel();
      } catch {
        // ignore waiter cancellation error
      }
    }
  }

  /** Wait for user input (click, key, or touch) @returns {Promise} */
  waitForInput() {
    if (this.skipRequested || this.playbackMachine.matches('stopped')) return Promise.resolve();
    if (typeof this.callbacks.onWaitForInput === 'function') {
      return Promise.resolve(this.callbacks.onWaitForInput());
    }
    return new Promise(resolve => {
      let settled = false;
      const cleanup = () => {
        if (typeof document !== 'undefined') {
          document.removeEventListener('click', handler, true);
          document.removeEventListener('keydown', handler, true);
          document.removeEventListener('touchend', handler, true);
        }
        this._pendingWaiters.delete(cancel);
      };
      const finish = () => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve();
      };
      const cancel = () => finish();
      const handler = e => {
        // Ignore if modifier keys are held
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.type === 'keydown') {
          e.preventDefault?.();
        }
        e.stopPropagation?.();
        finish();
      };

      if (typeof document !== 'undefined') {
        this._pendingWaiters.add(cancel);
        document.addEventListener('click', handler, true);
        document.addEventListener('keydown', handler, true);
        document.addEventListener('touchend', handler, true);
      } else {
        resolve();
      }
    });
  }

  /** Skip current dialogue/event */
  skip() {
    this.skipRequested = true;
    this._cancelPendingWaiters();
  }

  /** Pause playback */
  pause() {
    if (this.playbackMachine.matches('playing')) {
      this.playbackMachine.send({ type: 'PAUSE' });
    }
  }

  /** Resume playback */
  resume() {
    if (this.playbackMachine.matches('paused')) {
      this.playbackMachine.send({ type: 'RESUME' });
    }
  }

  /** Cleanup resources */
  cleanup() {
    this._cancelPendingWaiters();
    this.stopAll();
    if (this._prevTimeScale !== null) {
      this.engine?.setTimeScale?.(this._prevTimeScale, 0);
      this._prevTimeScale = null;
    }
    const cam = this.engine?.renderManager?.camera;
    const ce = this.engine?.renderManager?.cameraEffects;
    if (this._live3dActivated) {
      cam?.disableOrbitMode?.();
      this._live3dActivated = false;
    }
    if (this._cutsceneChangedCamera || (cam?._cutawayStack?.length ?? 0) > 0) {
      ce?.stopShake?.();
      ce?.resetZoom?.();
      if (
        this._cameraSnapshot &&
        !this._cutsceneChangedZone &&
        typeof cam?.restore === 'function'
      ) {
        cam.restore(this._cameraSnapshot, {
          durationMs: this.skipRequested ? 0 : 280,
          preserveBinding: this._cutsceneReboundCamera,
        });
      } else if (!this._cutsceneChangedZone && typeof cam?.clearCutaways === 'function') {
        cam.clearCutaways(this.skipRequested ? 0 : 280);
      }
    }
    this._cameraSnapshot = null;
    this._cutsceneChangedCamera = false;
    this._cutsceneReboundCamera = false;
    this._cutsceneChangedZone = false;
    if (this._focusId) {
      this.engine?.uiFocus?.pop(this._focusId);
      this._focusId = null;
    }
    if (this.hudElementId) {
      this.engine?.hud?.unregisterElement?.(this.hudElementId);
      this.hudElementId = null;
    }
    this.characters = {};
    this.currentBackdrop = null;
    this.backdropImage = null;
    this.portraitImage = null;
    this.cutinImage = null;
    this.currentSpeaker = '';
    this.currentText = '';
    this.displayedText = '';

    // Clear HUD backdrop & cached textbox
    if (this.engine?.hud) {
      this.engine.hud.setBackdrop?.(null);
      this.engine.hud.setCutouts?.([]);
      this.engine.hud.clearTextboxCache?.();
    }

    // Revoke object URLs from cache
    Object.values(this.resourceCache).forEach(url => {
      if (url && typeof url === 'string' && url.startsWith('blob:')) {
        URL.revokeObjectURL(url);
      }
    });
    this.resourceCache = {};
  }

  /** Stop playback */
  stop() {
    this.playbackMachine.send({ type: 'STOP' });
    this.cleanup();
  }

  /** Set typewriter speed @param {*} msPerChar - Ms per char. */
  setSpeed(msPerChar) {
    this.typewriterSpeed = msPerChar;
  }

  /** Enable/disable auto-advance @param {boolean} enabled - Enabled. @param {number} [delay] - Delay. */
  setAutoAdvance(enabled, delay = 1500) {
    this.autoAdvance = enabled;
    this.autoAdvanceDelay = delay;
  }

  /** Set dialogue styling @param {Object} style - Style. */
  setDialogueStyle(style) {
    Object.assign(this.dialogueStyle, style);
  }
}
