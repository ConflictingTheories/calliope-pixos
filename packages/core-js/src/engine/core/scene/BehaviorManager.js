import { debugWarn, debugError } from '../../utils/debugLogger.js';
/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * BehaviorManager: declarative + scripted behaviors for scene objects.
 *
 * Every object in a scene has a unique ID and can have:
 *
 * 1. Declarative behaviors (JSON, no code):
 *    {
 *      "behaviors": {
 *        "wander": { "radius": 3, "speed": 1 },
 *        "dialog": { "greeting": "Hello!", "options": [...] },
 *        "chest": { "items": ["sword", "potion"], "locked": false },
 *        "trigger": { "onEnter": "flag:set:met_elder" }
 *      }
 *    }
 *
 * 2. Script hooks (PixoScript files):
 *    {
 *      "scripts": {
 *        "onInteract": "elder_talk.pxs",
 *        "onEnter": "trap_trigger.pxs",
 *        "onUpdate": "patrol.pxs"
 *      }
 *    }
 *
 * Behaviors are declarative shortcuts. Scripts are full PixoScript.
 * Both can coexist on the same object.
 */

// Built-in declarative behaviors
const BUILT_IN_BEHAVIORS = {
  /**
   * Wander: NPC moves randomly within radius around its spawn origin.
   */
  wander: {
    defaults: { radius: 3, speed: 1, pauseChance: 0.3, intervalMs: 1200 },
    onUpdate(obj, config, ctx) {
      const cfg = { ...this.defaults, ...config };
      obj._wanderConfig = cfg;
      if (!obj.pos) return;

      if (!obj._wanderOrigin) {
        obj._wanderOrigin = { x: obj.pos.x ?? 0, y: obj.pos.y ?? 0 };
      }

      const now = ctx?.now ?? Date.now();
      if (obj._wanderNextAt && now < obj._wanderNextAt) return;
      obj._wanderNextAt = now + Math.max(150, Number(cfg.intervalMs) || 1200);

      const rand = typeof ctx?.random === 'function' ? ctx.random : Math.random;
      if (rand() < (cfg.pauseChance ?? 0.3)) return;

      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const [dx, dy] = dirs[Math.floor(rand() * dirs.length)];
      const step = Math.max(0.25, Number(cfg.speed) || 1);
      const nextX = (obj.pos.x ?? 0) + dx * step;
      const nextY = (obj.pos.y ?? 0) + dy * step;

      const distFromOrigin = Math.hypot(nextX - obj._wanderOrigin.x, nextY - obj._wanderOrigin.y);
      if (distFromOrigin > (Number(cfg.radius) || 3)) return;

      const walkable =
        typeof ctx?.isWalkable === 'function'
          ? ctx.isWalkable(nextX, nextY, obj)
          : typeof obj.zone?.isWalkable === 'function'
            ? obj.zone.isWalkable(Math.round(nextX), Math.round(nextY))
            : true;
      if (!walkable) return;

      if (typeof ctx?.moveTo === 'function') {
        ctx.moveTo(obj, nextX, nextY, step);
      } else {
        obj.pos.x = nextX;
        obj.pos.y = nextY;
      }
    },
  },

  /**
   * Dialog: simple dialogue tree on interact.
   */
  dialog: {
    defaults: { greeting: '...', options: [] },
    onInteract(obj, config, ctx) {
      const cfg = { ...this.defaults, ...config };
      return ctx.showDialog({
        speaker: obj.id,
        text: cfg.greeting,
        options: cfg.options,
      });
    },
  },

  /**
   * Chest: openable container.
   */
  chest: {
    defaults: { items: [], locked: false, opened: false },
    onInteract(obj, config, ctx) {
      const cfg = { ...this.defaults, ...config, ...obj._chestState };
      if (cfg.locked) {
        return ctx.showMessage("It's locked.");
      }
      if (cfg.opened) {
        return ctx.showMessage('Empty.');
      }
      // Give items
      for (const item of cfg.items) {
        ctx.giveItem(item);
      }
      obj._chestState = { ...cfg, opened: true };
      return ctx.showMessage(`Found: ${cfg.items.join(', ')}`);
    },
  },

  /**
   * Trigger: fires when avatar enters/exits area.
   */
  trigger: {
    defaults: { onEnter: null, onExit: null, once: true, radius: 1 },
    onEnter(obj, config, ctx) {
      const cfg = { ...this.defaults, ...config };
      if (cfg.once && obj._triggerFired) return;
      obj._triggerFired = true;
      if (cfg.onEnter) {
        ctx.runScript(cfg.onEnter, { obj });
      }
    },
    onExit(obj, config, ctx) {
      const cfg = { ...this.defaults, ...config };
      if (cfg.once && obj._triggerExitFired) return;
      obj._triggerExitFired = true;
      if (cfg.onExit) {
        ctx.runScript(cfg.onExit, { obj });
      }
    },
  },

  /**
   * Door: open/close, optionally linked to portal.
   */
  door: {
    defaults: { open: false, portalId: null },
    onInteract(obj, config, ctx) {
      const cfg = { ...this.defaults, ...config, ...obj._doorState };
      cfg.open = !cfg.open;
      obj._doorState = cfg;
      if (cfg.open && cfg.portalId) {
        const portal = ctx.getPortal(cfg.portalId);
        if (portal) ctx.travelViaPortal(portal);
      }
      return ctx.showMessage(cfg.open ? 'Opened.' : 'Closed.');
    },
  },
};

/**
 * BehaviorManager class.
 */
export default class BehaviorManager {
  /**
   * @param {World} world - World.
   */
  constructor(world) {
    this.world = world;
    this.customBehaviors = {};
  }

  /**
   * Register a custom declarative behavior.
   * @param {string} name - Name.
   * @param {*} behavior - Behavior.
   */
  registerBehavior(name, behavior) {
    this.customBehaviors[name] = behavior;
  }

  /**
   * Get a behavior by name (built-in or custom).
   * @param {string} name - Name.
   * @returns {*|null}
   */
  getBehavior(name) {
    return this.customBehaviors[name] || BUILT_IN_BEHAVIORS[name] || null;
  }

  /**
   * Attach behaviors to an object from its definition.
   * @param {{ behaviors?: any, scripts?: any, id?: string }} obj - OBJ.
   * @param {*} definition - Definition.
   */
  attachBehaviors(obj, definition) {
    obj.behaviors = {};
    obj.scripts = definition.scripts || {};

    // Validate unique ID
    if (!obj.id) {
      debugWarn('BehaviorManager', 'BehaviorManager: object missing ID, generating one');
      obj.id = `obj_${Math.random().toString(36).substr(2, 9)}`;
    }

    // Attach declarative behaviors and cache hook presence flags (avoids per-frame Object.keys/Promise storm)
    obj._hasOnUpdate = Boolean(obj.scripts?.onUpdate);
    obj._hasOnEnter = Boolean(obj.scripts?.onEnter);
    obj._hasOnExit = Boolean(obj.scripts?.onExit);
    obj._hasOnInteract = Boolean(obj.scripts?.onInteract);
    for (const [name, config] of Object.entries(definition.behaviors || {})) {
      const behavior = this.getBehavior(name);
      if (!behavior) {
        debugWarn('BehaviorManager', `BehaviorManager: unknown behavior "${name}" on ${obj.id}`);
        continue;
      }
      obj.behaviors[name] = { ...behavior.defaults, ...config };
      if (typeof behavior.onUpdate === 'function') obj._hasOnUpdate = true;
      if (typeof behavior.onEnter === 'function') obj._hasOnEnter = true;
      if (typeof behavior.onExit === 'function') obj._hasOnExit = true;
      if (typeof behavior.onInteract === 'function') obj._hasOnInteract = true;
    }

    return obj;
  }

  /**
   * Trigger a hook on an object (e.g. 'onInteract', 'onEnter').
   * Runs declarative behavior first, then script if present.
   * @param {{ behaviors?: any, scripts?: any }} obj - OBJ.
   * @param {string} hookName - Hook name.
   * @param {string} context - Context.
   * @returns {Promise<Array<any>>}
   */
  triggerHook(obj, hookName, context) {
    // Fast-path: return null synchronously when neither behaviors nor scripts define this hook
    const behaviors = obj?.behaviors;
    const scriptFile = obj?.scripts?.[hookName];
    if (!scriptFile && !behaviors) return Promise.resolve([]);
    if (hookName === 'onUpdate' && obj?._hasOnUpdate === false && !scriptFile) {
      return Promise.resolve([]);
    }
    return this._runHookAsync(obj, hookName, context, behaviors, scriptFile);
  }

  async _runHookAsync(obj, hookName, context, behaviors, scriptFile) {
    const results = [];

    // Declarative behaviors
    if (behaviors) {
      for (const name in behaviors) {
        const behavior = this.getBehavior(name);
        if (behavior && typeof behavior[hookName] === 'function') {
          try {
            const result = await behavior[hookName].call(behavior, obj, behaviors[name], context);
            results.push({ type: 'behavior', name, result });
          } catch (e) {
            debugError('BehaviorManager', `Behavior "${name}" hook "${hookName}" failed:`, e);
          }
        }
      }
    }

    // Script hooks
    if (scriptFile) {
      try {
        const result = await context.runScript(scriptFile, { obj, hook: hookName });
        results.push({ type: 'script', file: scriptFile, result });
      } catch (e) {
        debugError('BehaviorManager', `Script "${scriptFile}" hook "${hookName}" failed:`, e);
      }
    }

    return results;
  }

  /**
   * Validate all objects have unique IDs in a scene.
   * Returns list of duplicates or missing.
   * @param {*} objects - Objects.
   * @returns {Array<any>}
   */
  validateIds(objects) {
    const seen = new Map();
    const issues = [];

    for (const obj of objects) {
      if (!obj.id) {
        issues.push({ type: 'missing', obj });
      } else if (seen.has(obj.id)) {
        issues.push({ type: 'duplicate', id: obj.id, objects: [seen.get(obj.id), obj] });
      } else {
        seen.set(obj.id, obj);
      }
    }

    return issues;
  }
}

export { BUILT_IN_BEHAVIORS };
