/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine   	       **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { createMachine } from '../stateMachine.js';
import Resources from '../../utils/resources.js';
import { debug } from '../../utils/debug-logger.js';
import { parsePxcScript, parsePxcCommand, parsePxcBracket, compileVfxToPxc } from './PxcParser.js';
// Re-exported so hosts that already depend on `PxcPlayer` can reach the pure
// evaluator (projection/camera/state maths) without a second import path.
export {
  evaluateCutsceneStateAt,
  projectMapCoordsToStage,
  reduceCameraCommand,
} from './PxcEvaluator.js';
import { resolveTransition } from '../render/TransitionManager.js';

/**
 * PxcPlayer - Canonical .pxc Cutscene Player
 * Plays SpritzCut DSL format cutscenes with audio, backdrops, dialogue, camera, and VFX.
 *
 * Serves both the in-game WebGL/HUD runtime and the Editor's 2D stage preview
 * via optional host/stage callbacks (`assetLoader`, `onDialogueStart`,
 * `onDialogueProgress`, `onChoiceShow`, `onTransition`, `onEvent`, `onWaitForInput`).
 */
export default class PxcPlayer {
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

  /**
   * Parse .pxc script into events (delegates to shared PxcParser)
   */
  parseScript(scriptText) {
    return parsePxcScript(scriptText);
  }

  parseCommand(line) {
    return parsePxcCommand(line);
  }

  parseBracket(bracketContent) {
    return parsePxcBracket(bracketContent);
  }

  /**
   * Load an asset (image, audio) via engine resource system
   */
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
    } else if (zip && typeof zip.getEntry === 'function') {
      for (const candidate of zipCandidates) {
        const entry = zip.getEntry(candidate);
        if (entry) {
          const url = URL.createObjectURL(await entry.async('blob'));
          this.resourceCache[path] = url;
          return url;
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

  /**
   * Generate a placeholder image as data URL
   */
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

  /**
   * Load an image from URL and return Image object
   */
  async loadImage(url) {
    if (!url || typeof Image === 'undefined') return null;
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = err => reject(err);
      img.src = url;
    });
  }

  /**
   * Play cutscene from script text
   */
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
          if (this.skipRequested) break;
        }
        if (this.skipRequested) break;

        if (event.type === 'end') {
          break;
        }

        if (event.type === 'goto') {
          if (event.target && labelMap[event.target] !== undefined) {
            i = labelMap[event.target];
          }
          continue;
        }

        if (event.type === 'choice') {
          const chosenIdx = await this.showChoice(event.options || []);
          const chosen = event.options?.[chosenIdx] || event.options?.[0];
          if (chosen?.label && labelMap[chosen.label] !== undefined) {
            i = labelMap[chosen.label];
          }
          continue;
        }

        await this.handleEvent(event);
      }
    } finally {
      this.playbackMachine.send({ type: 'STOP' });
      this.cleanup();
    }

    if (this.callbacks.onCutsceneEnd) {
      this.callbacks.onCutsceneEnd();
    }
  }

  /**
   * Compile a `.vfx.json` timeline definition into SpritzCut DSL text.
   * Supports both explicit `tracks[]` and metadata-only VFX definitions.
   * @param {object} vfxDef
   * @returns {string}
   */
  static compileVfxToPxc(vfxDef) {
    return compileVfxToPxc(vfxDef);
  }

  /**
   * Play a `.vfx.json` timeline object directly.
   * @param {object} vfxDef
   */
  async playVfxTimeline(vfxDef) {
    if (!vfxDef || typeof vfxDef !== 'object') return;
    if (!Array.isArray(vfxDef.tracks) || vfxDef.tracks.length === 0) {
      if (vfxDef.cutawayScript) {
        await this.playCutsceneFile(vfxDef.cutawayScript);
        return;
      }
    }
    const pxc = PxcPlayer.compileVfxToPxc(vfxDef);
    await this.playCutscene(pxc);
  }

  /**
   * Play cutscene or `.vfx.json` timeline from file path (loads from zip/resources)
   */
  async playCutsceneFile(filePath) {
    try {
      let scriptText = null;

      // Try loading from zip (supports both JSZip .file() and legacy .getEntry())
      const zip = this.engine?.spritz?.zip || this.engine?.spritz?.world?.zip;
      if (zip) {
        const zipEntry =
          typeof zip.file === 'function'
            ? zip.file(filePath)
            : typeof zip.getEntry === 'function'
              ? zip.getEntry(filePath)
              : null;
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

  /**
   * Handle individual event
   */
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

      case 'vfx':
        this.engine?.renderManager?.emitParticles?.({
          preset: event.preset,
          position: [event.x || 0, event.y || 0, event.z || 1],
          ...event.args,
        });
        this.engine?.playPixelVfx?.(event.preset, {
          x: event.x,
          y: event.y,
          z: event.z,
          ...event.args,
        });
        break;

      case 'damage':
        this.engine?.hud?.damagePopups?.spawn?.(event.x || 0, event.y || 0, event.amount ?? 0, {
          type: event.kind || 'damage',
        });
        break;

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

  /**
   * Evaluates `@if` conditionals against cutscene variables, store flags,
   * character stats/resources (`stat(hero, atk) >= 20`, `hero.stats.atk >= 20`, `hero.level >= 5`),
   * inventory (`has_item(hero, iron_key)`, `item:iron_key`), and statuses (`has_status(hero, poison)`).
   * @param {string} expr
   * @returns {boolean}
   */
  evaluateCondition(expr = '') {
    const vars = this._vars || this.variables || {};
    const world = this.engine?.spritz?.world || this.engine?.world;
    const charMgr = world?.characters || null;
    const unitDb = this.engine?.unitDatabase || null;

    const getSheet = charId =>
      charMgr?.getCharacter?.(charId) ||
      unitDb?.getSheet?.(charId) ||
      unitDb?.getUnit?.(charId)?.sheet ||
      null;

    const checkHasItem = (charId, itemId) => {
      const sheet = charId ? getSheet(charId) : null;
      if (sheet && typeof sheet.hasItem === 'function') return sheet.hasItem(itemId);
      if (charMgr) {
        for (const s of charMgr.characters.values()) {
          if (s.hasItem?.(itemId)) return true;
        }
      }
      const inv = this.engine?.store?.get?.('inventory');
      if (Array.isArray(inv)) return inv.includes(itemId);
      return false;
    };

    const readVar = rawKey => {
      const k = String(rawKey || '').trim();
      // Function-style helpers: has_item(hero, key), has_status(hero, poison), stat(hero, atk)
      const fnMatch = k.match(/^(has_item|has_status|stat)\(([^,)]+)(?:,\s*([^)]+))?\)$/);
      if (fnMatch) {
        const [, fnName, arg1, arg2] = fnMatch;
        const a1 = arg1.trim().replace(/^["']|["']$/g, '');
        const a2 = arg2 ? arg2.trim().replace(/^["']|["']$/g, '') : null;
        if (fnName === 'has_item') {
          return a2 ? checkHasItem(a1, a2) : checkHasItem(null, a1);
        }
        if (fnName === 'has_status') {
          const sheet = getSheet(a1);
          return Boolean(sheet?.hasStatus?.(a2));
        }
        if (fnName === 'stat') {
          const sheet = getSheet(a1);
          const derived = sheet?.getDerivedStats?.();
          return derived?.[a2] ?? derived?.[a2?.toLowerCase()] ?? derived?.[a2?.toUpperCase()];
        }
      }

      if (k.startsWith('item:')) {
        return checkHasItem(null, k.slice(5));
      }
      if (k.startsWith('inventory.')) {
        return checkHasItem(null, k.slice(10));
      }

      // Dotted character queries: hero.stats.atk, hero.resources.hp, hero.level
      const parts = k.split('.');
      if (parts.length >= 2) {
        const sheet = getSheet(parts[0]);
        if (sheet) {
          if (parts[1] === 'level') return sheet.level;
          if (parts[1] === 'stats' && parts[2]) {
            const derived = sheet.getDerivedStats?.();
            return (
              derived?.[parts[2]] ??
              derived?.[parts[2].toLowerCase()] ??
              derived?.[parts[2].toUpperCase()]
            );
          }
          if (parts[1] === 'resources' && parts[2]) {
            return sheet.resources?.[parts[2]] ?? sheet.resources?.[parts[2].toLowerCase()];
          }
        }
      }

      if (k in vars) return vars[k];
      if (this.engine?.store?.has?.(k)) return this.engine.store.get(k);
      if (this.engine?.store?.get) {
        const v = this.engine.store.get(k);
        if (v !== undefined) return v;
      }
      return undefined;
    };

    const m = String(expr)
      .trim()
      .match(/^(.+?)\s*(==|!=|>=|<=|>|<)\s*(.+)$/);
    if (!m) {
      const val = readVar(String(expr).trim());
      return Boolean(val && val !== 'false' && val !== '0');
    }
    const [, key, op, rawRhs] = m;
    const lhs = readVar(key);
    const rhsClean = rawRhs.trim().replace(/^["']|["']$/g, '');
    const lhsNum = Number(lhs);
    const rhsNum = Number(rhsClean);
    const bothNumeric =
      lhs !== undefined && lhs !== '' && !Number.isNaN(lhsNum) && !Number.isNaN(rhsNum);
    const a = bothNumeric ? lhsNum : String(lhs ?? '');
    const b = bothNumeric ? rhsNum : rhsClean;
    switch (op) {
      case '==':
        return a === b;
      case '!=':
        return a !== b;
      case '>':
        return a > b;
      case '<':
        return a < b;
      case '>=':
        return a >= b;
      case '<=':
        return a <= b;
      default:
        return false;
    }
  }

  /**
   * Non-blocking floating speech bubble over a live moving sprite.
   */
  handleBubbleCommand(spriteId, text, duration = 2200, args = {}) {
    const zone = this.engine?.spritz?.world?.currentZone;
    const spr =
      zone?.getSpriteById?.(spriteId) || this.engine?.spritz?.world?.spriteDict?.[spriteId];
    const resolvedText =
      text === 'clear' || text === 'none'
        ? ''
        : (this.engine?.localization?.resolveText?.(text, this.variables) ?? text);

    if (spr) {
      if (!resolvedText) {
        spr.speechBubble = null;
      } else {
        spr.speechBubble = {
          text: resolvedText,
          expiresAt: Date.now() + Math.max(200, Number(duration) || 2200),
          style: args.style || 'default',
        };
        if (typeof spr.speak === 'function') {
          try {
            spr.speak(resolvedText, duration);
          } catch {
            // Optional visual hook
          }
        }
      }
    }

    if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('pixos:speech-bubble', {
          detail: { spriteId, text: resolvedText || null, duration, args },
        })
      );
    }
  }

  async handleCameraCommand(subcmd, params = [], args = {}) {
    const cam = this.engine?.renderManager?.camera;
    const ce = this.engine?.renderManager?.cameraEffects;
    const cmd = String(subcmd || '').toLowerCase();
    if (cmd === 'shake') {
      const intensity = Number(params[0] ?? args.intensity ?? 0.3);
      const durationSec = Number(params[1] ?? args.duration ?? 300) / 1000;
      ce?.startShake?.({ intensity, duration: durationSec });
      this._cutsceneChangedCamera = true;
    } else if (cmd === 'zoom') {
      const dist = Number(params[0] ?? args.distance ?? 10);
      cam?.pushCutaway?.({
        distance: dist,
        ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
        ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
        ...(args.fov !== undefined ? { fov: Number(args.fov) } : {}),
        durationMs: Number(args.duration ?? 300),
      });
      this._cutsceneChangedCamera = true;
    } else if (cmd === 'pan') {
      cam?.snapYaw?.(Number(params[0] ?? 90), Number(args.duration ?? 250));
      this._cutsceneChangedCamera = true;
    } else if (cmd === 'pop') {
      cam?.popCutaway?.(Number(params[0] ?? args.duration ?? 280));
    } else if (cmd === 'bind' || cmd === 'follow') {
      const targetId = params[0] ?? args.target ?? args.id ?? 'avatar';
      const durationMs = Number(args.duration ?? 250);
      cam?.bindTarget?.(targetId, { snap: durationMs <= 0 });
      this._cutsceneReboundCamera = true;
    } else if (cmd === 'unbind') {
      cam?.unbindTarget?.();
      this._cutsceneReboundCamera = true;
    } else if (cmd === 'focus') {
      const rawTarget = params[0] ?? args.target;
      const durationMs = Number(args.duration ?? 350);
      const opts = {
        durationMs,
        ...(args.distance !== undefined ? { distance: Number(args.distance) } : {}),
        ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
        ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
      };
      if (typeof rawTarget === 'string' && !rawTarget.includes(',')) {
        cam?.focusOn?.(rawTarget, opts);
      } else {
        const coords = this._parseVec(rawTarget, null);
        if (coords && coords.length >= 2) {
          cam?.focusOn?.([coords[0], coords[1], coords[2] ?? 0], opts);
        }
      }
      this._cutsceneChangedCamera = true;
    } else if (cmd === 'reset') {
      const durationMs = Number(params[0] ?? args.duration ?? 280);
      if (this._live3dActivated) {
        cam?.disableOrbitMode?.();
        this._live3dActivated = false;
      }
      ce?.stopShake?.();
      ce?.resetZoom?.();
      if (this._cameraSnapshot && typeof cam?.restore === 'function') {
        cam.restore(this._cameraSnapshot, {
          durationMs,
          preserveBinding: this._cutsceneReboundCamera,
        });
        this._cutsceneChangedCamera = false;
      } else if (typeof cam?.clearCutaways === 'function') {
        cam.clearCutaways(durationMs);
        this._cutsceneChangedCamera = false;
      } else if (typeof cam?.popCutaway === 'function') {
        cam.popCutaway(durationMs);
      } else if (typeof cam?.reset === 'function') {
        cam.reset(durationMs);
      } else {
        cam?.resetForZoneTransition?.();
      }
    } else if (cmd === 'target' || args.target !== undefined) {
      const rawTarget = args.target ?? params[0];
      const coords = Array.isArray(rawTarget)
        ? rawTarget.map(Number)
        : String(rawTarget ?? '')
            .replace(/[()]/g, '')
            .split(',')
            .map(Number);
      if (coords.length >= 2 && coords.every(n => Number.isFinite(n))) {
        const target = [coords[0], coords[1], coords[2] ?? 0];
        const durationMs = Number(args.duration ?? 400);
        if (typeof cam?.pushCutaway === 'function') {
          cam.pushCutaway({
            target,
            ...(args.distance !== undefined ? { distance: Number(args.distance) } : {}),
            ...(args.yaw !== undefined ? { yaw: Number(args.yaw) } : {}),
            ...(args.pitch !== undefined ? { pitch: Number(args.pitch) } : {}),
            durationMs,
          });
        } else if (cam?.cameraTarget) {
          cam.cameraTarget.x = target[0];
          cam.cameraTarget.y = target[1];
          cam.cameraTarget.z = target[2];
          cam.updateViewFromAngles?.();
        }
        this._cutsceneChangedCamera = true;
      }
    } else if ((cmd === 'spline' || cmd === 'rail') && cam) {
      // Parse keyframes like "(0,0,0) (4,2,1) (8,0,0)"
      const keyframes = params
        .map(tok => tok.replace(/[()]/g, '').split(',').map(Number))
        .filter(coords => coords.length >= 2 && coords.every(n => !Number.isNaN(n)))
        .map(c => ({ x: c[0], y: c[1], z: c[2] ?? 0 }));
      if (keyframes.length < 2) return;

      this._cutsceneChangedCamera = true;
      const durationMs = Math.max(50, Number(args.duration ?? 1200));
      const steps = Math.max(2, Math.round(durationMs / 32));
      const catmullRom = (p0, p1, p2, p3, t) => {
        const t2 = t * t;
        const t3 = t2 * t;
        return (
          0.5 *
          (2 * p1 +
            (-p0 + p2) * t +
            (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 +
            (-p0 + 3 * p1 - 3 * p2 + p3) * t3)
        );
      };

      const sampleSpline = u => {
        const n = keyframes.length - 1;
        const scaled = Math.max(0, Math.min(n, u * n));
        const idx = Math.min(n - 1, Math.floor(scaled));
        const localT = scaled - idx;
        const p0 = keyframes[Math.max(0, idx - 1)];
        const p1 = keyframes[idx];
        const p2 = keyframes[Math.min(n, idx + 1)];
        const p3 = keyframes[Math.min(n, idx + 2)];
        return {
          x: catmullRom(p0.x, p1.x, p2.x, p3.x, localT),
          y: catmullRom(p0.y, p1.y, p2.y, p3.y, localT),
          z: catmullRom(p0.z, p1.z, p2.z, p3.z, localT),
        };
      };

      if (args.distance !== undefined) cam.cameraDistance = Number(args.distance);
      if (args.yaw !== undefined) cam.yaw = Number(args.yaw);
      if (args.pitch !== undefined) cam.pitch = Number(args.pitch);

      const applyFocus = pt => {
        if (typeof cam._setFocusPoint === 'function') {
          cam._setFocusPoint(pt.x, pt.y, pt.z);
        } else if (cam.cameraTarget) {
          cam.cameraTarget.x = pt.x;
          cam.cameraTarget.y = pt.y;
          cam.cameraTarget.z = pt.z;
        }
        cam.updateViewFromAngles?.();
      };

      for (let s = 1; s <= steps; s++) {
        if (this.skipRequested || !this.playbackMachine.matches('playing')) break;
        const rawU = s / steps;
        const smoothU = rawU * rawU * (3 - 2 * rawU);
        applyFocus(sampleSpline(smoothU));
        await this.wait(Math.round(durationMs / steps));
      }
      applyFocus(keyframes[keyframes.length - 1]);
    }
  }

  _parseVec(raw, fallback) {
    if (Array.isArray(raw)) return raw.map(Number);
    if (typeof raw === 'string') {
      const cleaned = raw.replace(/[()[\]]/g, '').trim();
      if (cleaned.startsWith('#') && cleaned.length === 7) {
        return [
          parseInt(cleaned.slice(1, 3), 16) / 255,
          parseInt(cleaned.slice(3, 5), 16) / 255,
          parseInt(cleaned.slice(5, 7), 16) / 255,
        ];
      }
      const nums = cleaned.split(',').map(Number);
      if (nums.length > 0 && nums.every(n => Number.isFinite(n))) return nums;
    }
    return fallback;
  }

  handleEffectCommand(subcmd, params = [], args = {}) {
    const em = this.engine?.renderManager?.effectManager;
    const ce = this.engine?.renderManager?.cameraEffects;
    if (!em && !ce) return;
    const cmd = String(subcmd || '').trim();
    if (cmd === 'flash') {
      const col = this._parseVec(args.color, [1, 1, 1, 1]);
      ce?.flash?.({
        color: col,
        duration: Number(params[0] ?? args.duration ?? 200) / 1000,
      });
      if (em?.applyEffect) {
        const dur = Number(params[0] ?? args.duration ?? 200);
        em.applyEffect('colorGrade', {
          uFlash: Number(args.intensity ?? 0.85),
          uFlashColor: col.slice(0, 3),
        });
        em.tweenEffectParams?.('colorGrade', { uFlash: 0.0 }, dur, false);
      }
    } else if (cmd === 'clear') {
      em?.clearEffects?.();
    } else if (cmd === 'disable' || cmd === 'off') {
      const target = params[0] || args.effect || args.name;
      if (target) em?.disableEffect?.(target);
    } else if (cmd) {
      const uniformParams = {};
      for (const [k, v] of Object.entries(args || {})) {
        if (k === 'duration' || k === 'effect' || k === 'name') continue;
        uniformParams[k] = typeof v === 'string' && v.includes(',') ? this._parseVec(v, v) : v;
      }
      const dur = Number(args.duration ?? 0);
      if (
        dur > 0 &&
        typeof em?.tweenEffectParams === 'function' &&
        Object.keys(uniformParams).length > 0
      ) {
        em.tweenEffectParams(cmd, uniformParams, dur);
      } else if (typeof em?.applyEffect === 'function') {
        em.applyEffect(cmd, Object.keys(uniformParams).length > 0 ? uniformParams : null);
      } else if (typeof em?.enableEffect === 'function') {
        em.enableEffect(cmd);
        if (Object.keys(uniformParams).length > 0) em.setEffectParams?.(cmd, uniformParams);
      }
    }
  }

  handleAtmosphereCommand(preset, args = {}) {
    const zone = this.engine?.spritz?.world?.currentZone;
    const rm = this.engine?.renderManager;
    const em = rm?.effectManager;
    const presets = {
      astral: {
        fogColor: [0.06, 0.05, 0.16],
        fogNear: 8,
        fogFar: 28,
        bloom: 0.45,
        vignette: 0.3,
        focalY: 0.52,
        focalBlur: 1.4,
      },
      eclipse: {
        fogColor: [0.16, 0.04, 0.08],
        fogNear: 6,
        fogFar: 22,
        bloom: 0.55,
        vignette: 0.42,
        focalY: 0.5,
        focalBlur: 1.8,
      },
      celestial: {
        fogColor: [0.09, 0.14, 0.28],
        fogNear: 10,
        fogFar: 34,
        bloom: 0.5,
        vignette: 0.22,
        focalY: 0.48,
        focalBlur: 1.2,
      },
      clear: { fogEnabled: false, bloom: 0.22, vignette: 0.15, focalBlur: 0.0 },
      // Additional named moods for cutscenes
      dawn: {
        fogColor: [0.28, 0.2, 0.24],
        fogNear: 12,
        fogFar: 40,
        bloom: 0.38,
        vignette: 0.18,
        focalY: 0.5,
        focalBlur: 1.0,
      },
      dusk: {
        fogColor: [0.24, 0.1, 0.18],
        fogNear: 10,
        fogFar: 32,
        bloom: 0.5,
        vignette: 0.32,
        focalY: 0.5,
        focalBlur: 1.5,
      },
      night: {
        fogColor: [0.03, 0.04, 0.1],
        fogNear: 7,
        fogFar: 24,
        bloom: 0.6,
        vignette: 0.4,
        focalY: 0.52,
        focalBlur: 1.6,
      },
      storm: {
        fogColor: [0.1, 0.12, 0.16],
        fogNear: 5,
        fogFar: 18,
        bloom: 0.35,
        vignette: 0.5,
        focalY: 0.5,
        focalBlur: 1.9,
      },
      mist: {
        fogColor: [0.55, 0.6, 0.66],
        fogNear: 4,
        fogFar: 20,
        bloom: 0.28,
        vignette: 0.12,
        focalY: 0.55,
        focalBlur: 2.2,
      },
    };
    // Accept friendly aliases for preset names.
    const aliases = {
      dark: 'night',
      sunset: 'dusk',
      sunrise: 'dawn',
      foggy: 'mist',
      calm: 'clear',
      holy: 'celestial',
    };
    const key = String(preset || '').toLowerCase();
    const resolvedKey = aliases[key] || key;
    const base = resolvedKey && presets[resolvedKey] ? presets[resolvedKey] : {};
    const cfg = { ...base, ...args };
    if (
      cfg.fogColor !== undefined ||
      cfg.fogNear !== undefined ||
      cfg.fogFar !== undefined ||
      cfg.fogEnabled !== undefined
    ) {
      this.handleFogCommand(cfg.fogEnabled !== false, {
        color: cfg.fogColor,
        near: cfg.fogNear,
        far: cfg.fogFar,
      });
    }
    if (cfg.bloom !== undefined) {
      this.handleBloomCommand(Number(cfg.bloom) > 0, {
        intensity: Number(cfg.bloom),
        threshold: cfg.bloomThreshold ?? 0.68,
        radius: cfg.bloomRadius ?? 2.0,
      });
    }
    if (cfg.vignette !== undefined && em?.applyEffect) {
      em.applyEffect('vignette', {
        uIntensity: Number(cfg.vignette),
        uSoftness: Number(cfg.vignetteSoftness ?? 0.62),
      });
    }
    if (cfg.focalY !== undefined || cfg.focalBlur !== undefined) {
      this.handleFocalCommand(Number(cfg.focalBlur ?? 1.4) > 0, {
        y: cfg.focalY ?? 0.5,
        range: cfg.focalRange ?? 0.22,
        blur: cfg.focalBlur ?? 1.4,
        duration: cfg.duration ?? 350,
      });
    }
    if (zone?.applyAtmosphere) {
      zone.applyAtmosphere(cfg);
    }
  }

  handleFogCommand(enabled, args = {}) {
    const rm = this.engine?.renderManager;
    if (!rm) return;
    rm.fogEnabled = Boolean(enabled);
    if (args.color !== undefined) rm.fogColor = this._parseVec(args.color, [0.08, 0.08, 0.16]);
    if (args.near !== undefined) rm.fogNear = Number(args.near);
    if (args.far !== undefined) rm.fogFar = Number(args.far);
    rm.fogConfig = {
      enabled: rm.fogEnabled,
      color: rm.fogColor,
      near: rm.fogNear,
      far: rm.fogFar,
    };
  }

  handleBloomCommand(enabled, args = {}) {
    const em = this.engine?.renderManager?.effectManager;
    if (!em) return;
    if (!enabled) {
      em.disableEffect?.('bloom');
      return;
    }
    const params = {
      ...(args.threshold !== undefined ? { uThreshold: Number(args.threshold) } : {}),
      ...(args.intensity !== undefined ? { uIntensity: Number(args.intensity) } : {}),
      ...(args.radius !== undefined ? { uRadius: Number(args.radius) } : {}),
    };
    const dur = Number(args.duration ?? 0);
    if (dur > 0 && em.tweenEffectParams && Object.keys(params).length > 0) {
      em.tweenEffectParams('bloom', params, dur);
    } else if (em.applyEffect) {
      em.applyEffect('bloom', params);
    }
  }

  handleFocalCommand(enabled, args = {}) {
    const em = this.engine?.renderManager?.effectManager;
    if (!em) return;
    if (!enabled) {
      em.disableEffect?.('focalShift');
      return;
    }
    const params = {
      uFocusY: Number(args.y ?? args.focusY ?? 0.5),
      uFocusRange: Number(args.range ?? args.focusRange ?? 0.22),
      uBlurAmount: Number(args.blur ?? args.blurAmount ?? 1.8),
      uBokehBoost: Number(args.bokeh ?? args.bokehBoost ?? 0.5),
      uTiltAngle: Number(args.tilt ?? args.tiltAngle ?? 0.0),
    };
    const dur = Number(args.duration ?? 0);
    if (dur > 0 && em.tweenEffectParams) {
      em.tweenEffectParams('focalShift', params, dur);
    } else if (em.applyEffect) {
      em.applyEffect('focalShift', params);
    }
  }

  async handleSkyboxCommand(shaderName, args = {}) {
    const sky = this.engine?.renderManager?.skyboxManager;
    if (!sky || typeof sky.setSkyboxShader !== 'function') return;
    await sky.setSkyboxShader(String(shaderName || 'cosmic'));
    // Optional timescale / params e.g. @skybox neon [timeScale=0.5] [tint=1,0.4,0.9]
    const params = {};
    if (args.timeScale !== undefined) params.timeScale = Number(args.timeScale);
    if (args.speed !== undefined) params.timeScale = Number(args.speed);
    if (args.tint !== undefined) params.tint = this._parseVec(args.tint, [1, 1, 1]);
    if (args.density !== undefined) params.density = Number(args.density);
    if (args.sunDir !== undefined) params.sunDir = this._parseVec(args.sunDir, [0.4, -0.6, 0.7]);
    if (Object.keys(params).length > 0 && typeof sky.setSkyboxParams === 'function') {
      sky.setSkyboxParams(params);
    }
  }

  handleLightCommand(subcmd, id, args = {}) {
    const lm = this.engine?.renderManager?.lightManager;
    if (!lm) return;
    const lightId = String(id || 'cutscene_light');
    if (subcmd === 'remove' || subcmd === 'off') {
      if (typeof lm.removeLight === 'function') lm.removeLight(lightId);
      else if (lm.lights && lightId in lm.lights) delete lm.lights[lightId];
      return;
    }
    const pos = this._parseVec(args.pos ?? args.position, [0, 0, 2]);
    const color = this._parseVec(args.color, [1, 1, 1]);
    if (subcmd === 'update' && typeof lm.updateLight === 'function') {
      lm.updateLight(lightId, {
        ...(args.pos || args.position ? { position: pos } : {}),
        ...(args.color ? { color } : {}),
        ...(args.intensity !== undefined ? { density: Number(args.intensity) } : {}),
      });
      return;
    }
    if (typeof lm.addLight === 'function') {
      lm.addLight(
        lightId,
        pos,
        color,
        this._parseVec(args.attenuation, [1, 0.12, 0.02]),
        this._parseVec(args.direction, [0, 0, -1]),
        Number(args.intensity ?? args.density ?? 1.2),
        this._parseVec(args.scattering, [0.1, 0.1, 0.1]),
        true,
        args.flicker || null
      );
    }
  }

  async handleZoneCommand(zoneId, options = {}) {
    if (!zoneId) return;
    const world = this.engine?.spritz?.world;
    if (!world) return;
    this._cutsceneChangedZone = true;
    const effect = options.effect || 'fade';
    const duration = Number(options.duration ?? 450);
    const rm = this.engine?.renderManager;
    if (rm?.startTransition && effect !== 'none') {
      await rm.startTransition({ effect, direction: 'out', duration: Math.round(duration / 2) });
    }
    const zip = world.spritz?.zip || this.engine?.spritz?.zip;
    if (zip && typeof world.loadZoneFromZip === 'function') {
      await world.loadZoneFromZip(zoneId, zip, false, null);
    } else if (typeof world.loadZone === 'function') {
      await world.loadZone(zoneId);
    }
    if (rm?.startTransition && effect !== 'none') {
      await rm.startTransition({ effect, direction: 'in', duration: Math.round(duration / 2) });
    }
  }

  async handleSpriteCommand(targetId, subcmd, params = [], args = {}) {
    const zone = this.engine?.spritz?.world?.currentZone;
    const spr =
      zone?.getSpriteById?.(targetId) || this.engine?.spritz?.world?.spriteDict?.[targetId];
    if (!spr) return;
    const cmd = String(subcmd || '').toLowerCase();
    if ((cmd === 'animate' || cmd === 'anim') && (params[0] || args.name)) {
      spr.playAnimation?.(args.name || params[0]);
    } else if (cmd === 'face' && params[0]) {
      spr.setFacing?.(params[0]);
    } else if (cmd === 'hide') {
      spr.visible = false;
    } else if (cmd === 'show') {
      spr.visible = true;
    } else if (cmd === 'teleport' && params.length >= 2) {
      const tx = Number(params[0]);
      const ty = Number(params[1]);
      const tz =
        params[2] !== undefined
          ? Number(params[2])
          : (zone?.getHeight?.(tx, ty, spr.pos?.z) ?? spr.pos?.z ?? 0);
      if (spr.pos) {
        spr.pos.x = tx;
        spr.pos.y = ty;
        spr.pos.z = tz;
      }
    } else if ((cmd === 'walk' || cmd === 'move') && params.length >= 2) {
      const tx = Number(params[0]);
      const ty = Number(params[1]);
      const durationMs = Number(args.duration ?? (cmd === 'walk' ? 550 : 350));
      const startX = spr.pos?.x ?? tx;
      const startY = spr.pos?.y ?? ty;
      const dx = tx - startX;
      const dy = ty - startY;
      if (Math.abs(dx) >= Math.abs(dy) && dx !== 0) {
        spr.setFacing?.(dx > 0 ? 'E' : 'W');
      } else if (dy !== 0) {
        spr.setFacing?.(dy > 0 ? 'S' : 'N');
      }
      if (cmd === 'walk' || typeof spr.arcMoveTo !== 'function') {
        spr.playAnimation?.('walk');
        const steps = Math.max(1, Math.round(durationMs / 32));
        for (let s = 1; s <= steps; s++) {
          if (this.skipRequested || !this.playbackMachine.matches('playing')) break;
          const t = s / steps;
          const nx = startX + dx * t;
          const ny = startY + dy * t;
          if (spr.pos) {
            spr.pos.x = nx;
            spr.pos.y = ny;
            const hz = zone?.getHeight?.(nx, ny, spr.pos.z);
            if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
          }
          await this.wait(Math.round(durationMs / steps));
        }
        if (spr.pos) {
          spr.pos.x = tx;
          spr.pos.y = ty;
          const hz = zone?.getHeight?.(tx, ty, spr.pos.z);
          if (typeof hz === 'number' && !Number.isNaN(hz)) spr.pos.z = hz;
        }
        spr.playAnimation?.('idle');
      } else {
        spr.arcMoveTo({ x: tx, y: ty }, { durationMs });
        await this.wait(durationMs);
      }
    }
  }

  async handleAudioCommand(subcmd, target, args = {}) {
    const audio = this.engine?.audioSystem;
    if (!audio) return;
    if (subcmd === 'play' || subcmd === 'crossfade') {
      await audio.playMusic(target, { fadeIn: subcmd === 'crossfade' ? 1.5 : 0.2, ...args });
    } else if (subcmd === 'stop') {
      audio.stopMusic(Number(args.fadeOut ?? 1.0));
    } else if (subcmd === 'sfx' && audio.play) {
      await audio.play(target, args);
    }
  }

  /**
   * Execute multiple events in parallel (simultaneous cutscene actions).
   * @param {Array} events - Array of event objects to execute concurrently.
   */
  async handleParallel(events) {
    if (!Array.isArray(events) || events.length === 0) return;
    // Run all events concurrently, wait for all to finish
    const promises = events.map(evt => this.handleEvent(evt));
    await Promise.allSettled(promises);
  }

  /**
   * Hit-stop: freeze gameplay for dramatic impact.
   * @param {number} duration - Duration in milliseconds.
   */
  handleHitstop(duration) {
    const ms = Number(duration) || 150;
    if (ms > 0 && this.engine?.hitStop) {
      this.engine.hitStop(ms);
      debug('PxcPlayer', `Hit-stop: ${ms}ms`);
    }
  }

  /**
   * Live 3D Stage Mode: camera zooms to a unit and shows a stat overlay.
   * @param {string} unitId - Sprite/object ID to focus on.
   * @param {object} options - Stage mode options.
   */
  async handleStageMode(unitId, options = {}) {
    const cam = this.engine?.renderManager?.camera;
    const ce = this.engine?.renderManager?.cameraEffects;
    const zone = this.engine?.spritz?.world?.currentZone;
    const duration = Number(options.duration ?? 500);

    if (unitId && zone) {
      const spr = zone.getSpriteById?.(unitId);
      if (spr) {
        this._cutsceneChangedCamera = true;
        // Camera zooms to the unit
        cam?.pushCutaway?.({
          target: [spr.pos?.x ?? 0, spr.pos?.y ?? 0, spr.pos?.z ?? 0],
          distance: Number(options.distance ?? 8),
          yaw: Number(options.yaw ?? 0),
          pitch: Number(options.pitch ?? 45),
          durationMs: duration,
        });
        // Flash effect for dramatic entrance
        if (options.flash) {
          ce?.flash?.({ color: options.flashColor || [1, 1, 1, 1], duration: 0.15 });
        }
        // Hit-stop for impact
        if (options.hitstop) {
          this.engine?.hitStop(options.hitstop);
        }
      }
    }

    // Wait for cutaway to complete
    await this.wait(duration);
  }

  /**
   * Toggle Live 3D Stage Mode: continuous orbital camera around battle scene.
   * @param {boolean} enabled - Whether to enable or disable.
   */
  handleLive3d(enabled) {
    const cam = this.engine?.renderManager?.camera;
    if (!cam) return;

    if (enabled) {
      this._live3dActivated = true;
      this._cutsceneChangedCamera = true;
      cam.enableOrbitMode?.({
        autoRotate: true,
        speed: 0.3,
        minPitch: 20,
        maxPitch: 70,
        distance: 15,
      });
      debug('PxcPlayer', 'Live 3D Stage Mode: ENABLED');
    } else {
      this._live3dActivated = false;
      cam.disableOrbitMode?.();
      debug('PxcPlayer', 'Live 3D Stage Mode: DISABLED');
    }
  }

  /**
   * Show backdrop
   */
  async showBackdrop(url, options = {}) {
    const normalized = String(url || '')
      .trim()
      .toLowerCase();
    if (!normalized || normalized === 'none' || normalized === 'clear' || normalized === 'live') {
      this.currentBackdrop = null;
      this.backdropImage = null;
      this.sceneMode = 'live';
      if (this.engine?.hud) {
        this.engine.hud.setBackdrop(null);
      }
      if (this.callbacks.onBackdropChange) {
        this.callbacks.onBackdropChange(null, options, null);
      }
      return;
    }
    this.currentBackdrop = url;
    this.sceneMode = 'backdrop';
    debug('PxcPlayer', 'Backdrop:', url, options);

    let imageUrl = null;
    try {
      imageUrl = await this.loadAsset(url, true);
      if (!this.callbacks.skipImagePreload) {
        this.backdropImage = await this.loadImage(imageUrl);
        // Set backdrop in HUD for rendering
        if (this.engine?.hud) {
          this.engine.hud.setBackdrop(this.backdropImage);
        }
      }
    } catch (err) {
      console.warn('[PxcPlayer] Failed to load backdrop:', url, err);
    }

    if (this.callbacks.onBackdropChange) {
      this.callbacks.onBackdropChange(url, options, imageUrl);
    }

    // If fadeIn specified, wait for it
    if (options.fadeIn) {
      await this.wait(parseInt(options.fadeIn));
    }
  }

  async resolveCharacterImagePath(portrait, sprite) {
    if (portrait) return portrait;
    if (!sprite) return null;
    if (!sprite.endsWith('.json')) return sprite;
    const zip = this.engine?.spritz?.zip || this.engine?.spritz?.world?.zip;
    if (zip && typeof zip.file === 'function') {
      try {
        const entry = zip.file(sprite) || zip.file(sprite.replace(/^\/+/, ''));
        if (entry && typeof entry.async === 'function') {
          const parsed = JSON.parse(await entry.async('string'));
          return parsed?.portraitSrc || parsed?.src || null;
        }
      } catch {
        // Ignore parse failure
      }
    }
    return null;
  }

  async showChoice(options = []) {
    if (!Array.isArray(options) || options.length === 0) return 0;
    if (this.skipRequested) return 0;
    if (typeof this.callbacks?.onChoiceShow === 'function') {
      return Number(await this.callbacks.onChoiceShow(options)) || 0;
    }
    const world =
      this.engine?.spritz?.world || (typeof window !== 'undefined' ? window.__pixosWorld : null);
    const hasChoiceUI = Boolean(
      world && (world._dialogUIActive || this.engine?.hud?.supportsChoices)
    );
    if (hasChoiceUI) {
      if (typeof window !== 'undefined') window.__pixosWorld = world;
      return new Promise(resolve => {
        let settled = false;
        const done = idx => {
          if (settled) return;
          settled = true;
          this._pendingWaiters.delete(cancel);
          resolve(Number(idx) || 0);
        };
        const cancel = () => {
          if (typeof world.clearPendingChoice === 'function') {
            world.clearPendingChoice(0);
          } else {
            world._pendingChoice = null;
          }
          done(0);
        };
        this._pendingWaiters.add(cancel);
        const entry = {
          prompt: '',
          options: options.map(o => (typeof o === 'string' ? o : o.text)),
          resolve: idx => {
            if (typeof world.clearPendingChoice === 'function') {
              world.clearPendingChoice(idx);
            } else {
              world._pendingChoice = null;
            }
            done(idx);
          },
        };
        if (typeof world.setPendingChoice === 'function') {
          world.setPendingChoice(entry);
        } else {
          world._pendingChoice = entry;
        }
      });
    }
    console.warn(
      '[PxcPlayer] No choice UI mounted; falling back to option 0 for choices:',
      options.map(o => (typeof o === 'string' ? o : o.text))
    );
    return 0;
  }

  /**
   * Define character
   */
  async defineCharacter(name, sprite, portrait, options = {}) {
    const resolvedPortrait = await this.resolveCharacterImagePath(portrait, sprite);
    this.characters[name] = { sprite, portrait: resolvedPortrait || portrait, options };
    debug('PxcPlayer', 'Defined character:', name, sprite, portrait);

    // Pre-load character portrait if available
    const portraitPath = resolvedPortrait || portrait;
    if (portraitPath) {
      try {
        const portraitUrl = await this.loadAsset(portraitPath, false);
        this.characters[name].portraitUrl = portraitUrl;
        if (!this.callbacks.skipImagePreload) {
          this.characters[name].portraitImage = await this.loadImage(portraitUrl);
        }
      } catch (err) {
        console.warn('[PxcPlayer] Failed to load portrait for', name, err);
      }
    }
  }

  /**
   * Show dialogue with typewriter effect
   */
  async showDialogue(event) {
    const char = this.characters[event.actor];
    const sprite = char?.sprite || event.meta?.sprite;
    const portrait = char?.portrait || event.meta?.portrait;

    const resolvedText =
      this.engine?.localization?.resolveText?.(event.text, this.variables) ?? event.text;
    event = { ...event, text: resolvedText };
    this.currentSpeaker = event.actor;
    this.currentText = resolvedText;
    this.displayedText = '';
    this.isTyping = true;

    debug('PxcPlayer', 'Dialogue:', event.actor, event.text);

    // Load portrait if specified
    let portraitImg = char?.portraitImage || null;
    let portraitUrl = char?.portraitUrl || null;
    if (!portraitImg && !portraitUrl && (portrait || sprite)) {
      try {
        portraitUrl = await this.loadAsset(portrait || sprite, false);
        if (!this.callbacks.skipImagePreload) {
          portraitImg = await this.loadImage(portraitUrl);
        }
      } catch (err) {
        console.warn('[PxcPlayer] Failed to load portrait:', portrait || sprite, err);
      }
    }

    if (event.isCutin) {
      this.cutinImage = portraitImg;
      this.portraitImage = null;
      this.engine?.hud?.setCutouts?.([
        { image: portraitImg, position: event.meta?.position === 'left' ? 'left' : 'right' },
      ]);
    } else {
      this.portraitImage = portraitImg;
      this.cutinImage = null;
      this.engine?.hud?.setCutouts?.([]);
    }

    const dialoguePayload = {
      actor: event.actor,
      text: event.text,
      sprite,
      portrait: portraitImg,
      portraitUrl,
      expression: event.meta?.expression || 'neutral',
      position: event.meta?.position || 'center',
      isCutin: event.isCutin,
      meta: event.meta,
    };

    if (this.callbacks.onDialogueStart) {
      this.callbacks.onDialogueStart(dialoguePayload);
    }

    // Start voice-over if specified
    let voicePromise = null;
    if (event.meta?.voice) {
      voicePromise = this.playVoiceBlocking(event.meta.voice);
    }

    // Typewriter effect
    await this.typeText(event.text);

    // Wait for voice to complete if playing
    if (voicePromise) {
      await voicePromise;
    }

    // Notify callback
    if (this.callbacks.onDialogueShow) {
      this.callbacks.onDialogueShow(dialoguePayload);
    }

    // Auto-advance or wait for input
    if (this.autoAdvance) {
      await this.wait(this.autoAdvanceDelay);
    } else {
      await this.waitForInput();
    }

    this.isTyping = false;

    if (this.callbacks.onDialogueHide) {
      this.callbacks.onDialogueHide();
    }
  }

  /**
   * Typewriter text effect - renders to HUD canvas
   */
  async typeText(text) {
    const chars = text.split('');
    this.displayedText = '';
    let skipLine = false;

    const onInterrupt = e => {
      if (e.type === 'keydown') {
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Escape') return;
        e.preventDefault?.();
      }
      e.stopPropagation?.();
      skipLine = true;
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('keydown', onInterrupt, true);
      document.addEventListener('click', onInterrupt, true);
      document.addEventListener('touchend', onInterrupt, true);
    }

    try {
      for (let i = 0; i < chars.length; i++) {
        if (!this.playbackMachine.matches('playing') || this.skipRequested || skipLine) {
          this.displayedText = text; // Show full text on skip
          break;
        }

        // Wait while paused
        while (this.playbackMachine.matches('paused')) {
          await new Promise(resolve => setTimeout(resolve, 50));
          if (this.skipRequested || skipLine || !this.playbackMachine.matches('playing')) break;
        }
        if (this.skipRequested || skipLine || !this.playbackMachine.matches('playing')) {
          this.displayedText = text;
          break;
        }

        this.displayedText += chars[i];

        // Notify stage observer and render to HUD
        if (this.callbacks.onDialogueProgress) {
          this.callbacks.onDialogueProgress({
            actor: this.currentSpeaker,
            displayedText: this.displayedText,
            fullText: text,
          });
        }
        this.renderDialogue();

        // Calculate delay (longer for punctuation)
        let delay = this.typewriterSpeed;
        if (/[.,!?;:]/.test(chars[i])) {
          delay += this.typewriterSpeed * 1.5;
        }

        await this.wait(delay);
      }
    } finally {
      if (typeof document !== 'undefined') {
        document.removeEventListener('keydown', onInterrupt, true);
        document.removeEventListener('click', onInterrupt, true);
        document.removeEventListener('touchend', onInterrupt, true);
      }
    }

    this.displayedText = text;
    if (this.callbacks.onDialogueProgress) {
      this.callbacks.onDialogueProgress({
        actor: this.currentSpeaker,
        displayedText: this.displayedText,
        fullText: text,
      });
    }
    // Final render
    this.renderDialogue();
  }

  /**
   * Render dialogue box to HUD canvas
   */
  renderDialogue() {
    if (!this.engine?.hud?.ctx) return;

    const style = this.dialogueStyle;

    // Use HUD's scrollText for consistent rendering (disable textScrollBox's
    // own typewriter since PxcPlayer.typeText already animates character-by-character).
    if (this.engine.hud.scrollText) {
      const options = {
        portrait: this.portraitImage ? { image: this.portraitImage } : null,
        speaker: this.currentSpeaker,
        speakerColor: style.speakerColor,
        fontStyle: style.textColor,
        background: style.boxColor,
        typewriterEnabled: false,
        border: {
          lineWidth: 2,
          style: style.borderColor,
          corner: 'round',
        },
      };

      // Draw cutscene elements (backdrop) first
      if (this.engine.hud.drawCutsceneElements) {
        this.engine.hud.drawCutsceneElements();
      }

      // Draw dialogue text with scrollbox
      this.engine.hud.scrollText(this.displayedText, false, options);
    }
  }

  /**
   * HUD callback used to keep the cutscene visible between engine frames.
   * The game renderer clears the HUD canvas every frame, so drawing only
   * during the typewriter timer would otherwise leave the scene invisible.
   */
  render() {
    if (!this.playbackMachine.matches('playing') || !this.engine?.hud) return;
    if (this.currentText) this.renderDialogue();
    else this.engine.hud.drawCutsceneElements?.();
  }

  /**
   * Do action (animation, movement, etc.)
   */
  async doAction(actor, verb, args = {}) {
    debug('PxcPlayer', 'Action:', actor, verb, args);

    switch (verb) {
      case 'moveTo':
        // Animate portrait movement
        await this.wait(args.duration || 300);
        break;
      case 'fadeIn':
        await this.wait(args.duration || 500);
        break;
      case 'fadeOut':
        await this.wait(args.duration || 500);
        break;
      case 'shake':
        await this.wait(args.duration || 200);
        break;
      default:
        console.warn('[PxcPlayer] Unknown action verb:', verb);
    }
  }

  /**
   * Execute hook action
   */
  async doHook(action, args) {
    debug('PxcPlayer', 'Hook:', action, args);

    switch (action) {
      case 'playBgm':
        this.playBgm(args.name);
        break;

      case 'playSfx':
        this.playSfx(args.name);
        break;

      case 'playVoice':
        await this.playVoiceBlocking(args.name);
        break;

      case 'stopBgm':
        this.stopBgm();
        break;

      case 'stopAll':
        this.stopAll();
        break;

      case 'setFlag':
        if (this.engine?.store && args.name) {
          this.engine.store.set(args.name, args.value ?? true);
        }
        break;

      case 'runScript':
        // Execute a PixoScript
        if (args.name) {
          try {
            if (typeof this.engine?.spritz?.interpreter?.runScript === 'function') {
              await this.engine.spritz.interpreter.runScript(args.name);
            } else {
              const zip = this.engine?.spritz?.zip || this.engine?.spritz?.world?.zip;
              const entry =
                zip?.file?.(args.name) ||
                zip?.file?.(`scripts/${args.name}.pxs`) ||
                zip?.file?.(`triggers/${args.name}.pxs`);
              if (entry && typeof entry.async === 'function') {
                const { default: PixoScriptInterpreter } =
                  await import('@Engine/scripting/PixoScriptInterpreter.js');
                const interpreter = new PixoScriptInterpreter(this.engine);
                const zone = this.engine?.spritz?.world?.currentZone || null;
                interpreter.setScope({ _this: zone, zone, map: zone });
                interpreter.initLibrary();
                await interpreter.run(await entry.async('string'));
              }
            }
          } catch (err) {
            console.warn('[PxcPlayer] Script execution failed:', args.name, err);
          }
        }
        break;

      default:
        console.warn('[PxcPlayer] Unknown hook action:', action);
    }
  }

  /**
   * Play background music (looping) — routes through AudioSystem for unified mixing.
   */
  async playBgm(audioPath) {
    this.stopBgm(); // Stop previous BGM

    debug('PxcPlayer', 'Playing BGM:', audioPath);

    const audio = this.engine?.audioSystem;
    if (audio) {
      try {
        const audioUrl = await this.loadAsset(audioPath);
        if (!audioUrl) return;
        await audio.playMusic(audioUrl, { fadeIn: 0.5, fadeOut: 0.5 });
        this._bgmAudioSystem = true;
      } catch (e) {
        console.error('[PxcPlayer] Failed to load BGM via AudioSystem:', e);
      }
    } else {
      // Fallback: legacy <audio> element
      this.loadAsset(audioPath)
        .then(audioUrl => {
          if (!audioUrl) return;
          this.bgmAudio = new Audio(audioUrl);
          this.bgmAudio.loop = true;
          this.bgmAudio.volume = 0.7;
          this.bgmAudio.play().catch(e => console.warn('[PxcPlayer] BGM autoplay blocked:', e));
        })
        .catch(e => console.error('[PxcPlayer] Failed to load BGM:', e));
    }
  }

  /**
   * Play sound effect (one-shot) — routes through AudioSystem for spatial mixing.
   */
  async playSfx(audioPath, options = {}) {
    debug('PxcPlayer', 'Playing SFX:', audioPath);

    const audio = this.engine?.audioSystem;
    if (audio) {
      try {
        const audioUrl = await this.loadAsset(audioPath);
        if (!audioUrl) return;
        const vol = Number(options.volume) || 0.8;
        const pos = options.position || null;
        await audio.play(audioUrl, { volume: vol, position: pos });
      } catch (e) {
        console.error('[PxcPlayer] Failed to load SFX via AudioSystem:', e);
      }
    } else {
      // Fallback: legacy <audio> element
      this.loadAsset(audioPath)
        .then(audioUrl => {
          if (!audioUrl) return;
          const sfx = new Audio(audioUrl);
          sfx.volume = 0.8;
          sfx.play().catch(e => console.warn('[PxcPlayer] SFX autoplay blocked:', e));
        })
        .catch(e => console.error('[PxcPlayer] Failed to load SFX:', e));
    }
  }

  /**
   * Play voice-over (blocking - waits for completion) — routes through AudioSystem.
   */
  async playVoiceBlocking(audioPath) {
    debug('PxcPlayer', 'Playing Voice:', audioPath);

    const audio = this.engine?.audioSystem;
    if (audio) {
      try {
        const audioUrl = await this.loadAsset(audioPath);
        if (!audioUrl) return;
        // AudioSystem.play returns a source ID; we poll until it ends.
        const id = await audio.play(audioUrl, { volume: 1.0 });
        if (id) {
          // Wait for the source to finish by polling activeSources
          await new Promise(resolve => {
            const check = () => {
              if (!audio.activeSources?.has(id)) {
                resolve();
              } else {
                setTimeout(check, 100);
              }
            };
            check();
          });
        }
      } catch (err) {
        console.error('[PxcPlayer] Failed to load voice via AudioSystem:', err);
      }
    } else {
      // Fallback: legacy <audio> element
      try {
        const audioUrl = await this.loadAsset(audioPath);
        if (!audioUrl) return;

        // Stop previous voice
        if (this.voiceAudio) {
          this.voiceAudio.pause();
        }

        await new Promise(resolve => {
          this.voiceAudio = new Audio(audioUrl);
          this.voiceAudio.volume = 1.0;
          this.voiceAudio.onended = () => {
            this.voiceAudio = null;
            resolve();
          };
          this.voiceAudio.onerror = () => {
            this.voiceAudio = null;
            resolve();
          };

          this.voiceAudio.play().catch(e => {
            console.warn('[PxcPlayer] Voice autoplay blocked:', e);
            resolve();
          });
        });
      } catch (err) {
        console.error('[PxcPlayer] Failed to load voice:', err);
      }
    }
  }

  /**
   * Stop background music
   */
  stopBgm() {
    const audio = this.engine?.audioSystem;
    if (audio && this._bgmAudioSystem) {
      audio.stopMusic(0.5);
      this._bgmAudioSystem = false;
    } else if (this.bgmAudio) {
      this.bgmAudio.pause();
      this.bgmAudio = null;
    }
  }

  /**
   * Stop all audio
   */
  stopAll() {
    this.stopBgm();
    if (this.sfxAudio) {
      this.sfxAudio.pause();
      this.sfxAudio = null;
    }
    if (this.voiceAudio) {
      this.voiceAudio.pause();
      this.voiceAudio = null;
    }
  }

  /**
   * Transition effect
   */
  async doTransition(effect, options = {}) {
    debug('PxcPlayer', 'Transition:', effect, options);
    const resolved = resolveTransition(effect, options);
    if (resolved.kind === 'none') return;

    if (resolved.unknown) {
      console.warn(`[PxcPlayer] Unknown transition effect "${effect}"; falling back to "fade".`);
    }

    if (typeof this.callbacks.onTransition === 'function') {
      await this.callbacks.onTransition(resolved, options);
      return;
    }

    if (resolved.kind === 'pixel' && typeof this.engine?.playPixelTransition === 'function') {
      await this.engine.playPixelTransition(resolved.type, {
        ...options,
        direction: resolved.direction,
        duration: resolved.durationMs,
      });
      return;
    }

    if (this.engine?.renderManager?.startTransition) {
      await this.engine.renderManager.startTransition({
        ...options,
        effect: resolved.effect || 'fade',
        direction: resolved.direction,
        duration: resolved.durationMs,
      });
    } else {
      await this.wait(resolved.durationMs);
    }
  }

  /**
   * Wait for duration
   */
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

  /**
   * Cancel all pending input/choice waiters cleanly.
   * @private
   */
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

  /**
   * Wait for user input (click, key, or touch)
   */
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

  /**
   * Skip current dialogue/event
   */
  skip() {
    this.skipRequested = true;
    this._cancelPendingWaiters();
  }

  /**
   * Pause playback
   */
  pause() {
    if (this.playbackMachine.matches('playing')) {
      this.playbackMachine.send({ type: 'PAUSE' });
    }
  }

  /**
   * Resume playback
   */
  resume() {
    if (this.playbackMachine.matches('paused')) {
      this.playbackMachine.send({ type: 'RESUME' });
    }
  }

  /**
   * Cleanup resources
   */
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
      this.engine.hud.setBackdrop(null);
      this.engine.hud.setCutouts([]);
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

  /**
   * Stop playback
   */
  stop() {
    this.playbackMachine.send({ type: 'STOP' });
    this.cleanup();
  }

  /**
   * Set typewriter speed
   */
  setSpeed(msPerChar) {
    this.typewriterSpeed = msPerChar;
  }

  /**
   * Enable/disable auto-advance
   */
  setAutoAdvance(enabled, delay = 1500) {
    this.autoAdvance = enabled;
    this.autoAdvanceDelay = delay;
  }

  /**
   * Set dialogue styling
   */
  setDialogueStyle(style) {
    Object.assign(this.dialogueStyle, style);
  }
}
