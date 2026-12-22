import { Vector } from '@Engine/utils/math/vector.js';
import { ActionLoader } from '@Engine/utils/loaders/index.js';
import { debug, debugWarn } from '../../../utils/debugLogger.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';

/**
 * Loads object.
 * @param {Zone} zone - Zone.
 * @param {{ zone?: Zone, id?: string }} data - Data.
 * @returns {Promise<void>}
 */
export async function loadObject(zone, data) {
  data.zone = zone;
  if (!zone.objectDict[data.id]) {
    const obj = await zone.objectLoader.load(data, o => o.onLoad(o));
    if (!obj) return;
    zone.objectDict[data.id] = obj;
    zone.world.objectDict[data.id] = obj;
    zone.objectList.push(obj);
    zone.world.objectList.push(obj);
  }
}

/**
 * Loads object from ZIP.
 * @param {Zone} zone - Zone.
 * @param {{ id?: string, zone?: Zone }} data - Data.
 * @param {JSZip} zip - ZIP.
 * @returns {Promise<void>}
 */
export async function loadObjectFromZip(zone, data, zip) {
  debug('Zone', `Loading object ${data.id} from zip`);
  data.zone = zone;
  if (!zone.objectDict[data.id]) {
    const obj = await zone.objectLoader.loadFromZip(zip, data, async o => o.onLoadFromZip(o, zip));
    if (!obj) return;
    debug('Zone', `Object ${data.id} loaded successfully, loaded=${obj.loaded}`);
    zone.objectDict[data.id] = obj;
    zone.world.objectDict[data.id] = obj;
    zone.objectList.push(obj);
    zone.world.objectList.push(obj);
  }
}

/**
 * Loads sprite.
 * @param {Zone} zone - Zone.
 * @param {{ zone?: Zone, id?: string, type?: string }} data - Data.
 * @returns {Promise<void>}
 */
export async function loadSprite(zone, data) {
  data.zone = zone;
  if (!zone.spriteDict[data.id]) {
    const spr = await zone.spriteLoader.load(data.type, zone.spritzName, s => s.onLoad(data));
    if (!spr) return;
    zone.spriteDict[data.id] = spr;
    zone.world.spriteDict[data.id] = spr;
    zone.spriteList.push(spr);
    zone.world.spriteList.push(spr);
  }
}

/**
 * Loads sprite from ZIP.
 * @param {Zone} zone - Zone.
 * @param {{ zone?: Zone, id?: string, type?: string }} data - Data.
 * @param {JSZip} zip - ZIP.
 * @param {boolean} [skipCache] - Skip cache.
 * @returns {Promise<void>}
 */
export async function loadSpriteFromZip(zone, data, zip, skipCache = false) {
  data.zone = zone;
  if (skipCache || !zone.spriteDict[data.id]) {
    const spr = await zone.spriteLoader.loadFromZip(zip, data.type, zone.spritzName, async s =>
      s.onLoadFromZip(data, zip)
    );
    if (!spr) return;
    zone.spriteDict[data.id] = spr;
    zone.world.spriteDict[data.id] = spr;
    zone.spriteList.push(spr);
    zone.world.spriteList.push(spr);
  }
}

/**
 * Adds sprite.
 * @param {Zone} zone - Zone.
 * @param {Sprite} sprite - Sprite.
 */
export function addSprite(zone, sprite) {
  sprite.zone = zone;
  zone.spriteDict[sprite.id] = sprite;
  zone.world.spriteDict[sprite.id] = sprite;
  zone.spriteList.push(sprite);
  zone.world.spriteList.push(sprite);
}

/**
 * Removes sprite.
 * @param {Zone} zone - Zone.
 * @param {string} id - ID.
 */
export function removeSprite(zone, id) {
  const target = zone.spriteDict[id];
  if (target) {
    target.removed = true;
    target.visible = false;
    target.blocking = false;
    target.removeAllActions?.();
    zone.engine?.physicsManager?.removeBody?.(target);
    if (target.isLit && target.lightIndex != null) {
      zone.engine?.renderManager?.lightManager?.removeLight?.(target.id);
    }
  }
  const keepZone = s => {
    if (s.id !== id) return true;
    s.removed = true;
    s.visible = false;
    s.blocking = false;
    s.removeAllActions?.();
    zone.engine?.physicsManager?.removeBody?.(s);
    return false;
  };
  const keepWorld = s => {
    if (s !== target && !(s.id === id && s.zone === zone)) return true;
    s.removed = true;
    s.visible = false;
    s.blocking = false;
    s.removeAllActions?.();
    zone.engine?.physicsManager?.removeBody?.(s);
    return false;
  };
  zone.spriteList = zone.spriteList.filter(keepZone);
  zone.world.spriteList = zone.world.spriteList.filter(keepWorld);
  delete zone.spriteDict[id];
  if (zone.world.spriteDict[id] === target || zone.world.spriteDict[id]?.zone === zone) {
    delete zone.world.spriteDict[id];
  }
}

/**
 * Removes object.
 * @param {Zone} zone - Zone.
 * @param {string} id - ID.
 */
export function removeObject(zone, id) {
  const target = zone.objectDict[id];
  if (target) {
    target.removed = true;
    target.visible = false;
    target.blocking = false;
    target.removeAllActions?.();
    zone.engine?.physicsManager?.removeStaticBody?.(target);
    if (target.isLit && target.lightIndex != null) {
      zone.engine?.renderManager?.lightManager?.removeLight?.(target.id);
    }
  }
  const keepZone = o => {
    if (o.id !== id) return true;
    o.removed = true;
    o.visible = false;
    o.blocking = false;
    o.removeAllActions?.();
    zone.engine?.physicsManager?.removeStaticBody?.(o);
    return false;
  };
  const keepWorld = o => {
    if (o !== target && !(o.id === id && o.zone === zone)) return true;
    o.removed = true;
    o.visible = false;
    o.blocking = false;
    o.removeAllActions?.();
    zone.engine?.physicsManager?.removeStaticBody?.(o);
    return false;
  };
  zone.objectList = zone.objectList.filter(keepZone);
  zone.world.objectList = zone.world.objectList.filter(keepWorld);
  delete zone.objectDict[id];
  if (zone.world.objectDict[id] === target || zone.world.objectDict[id]?.zone === zone) {
    delete zone.world.objectDict[id];
  }
}

/**
 * Removes all sprites.
 * @param {Zone} zone - Zone.
 */
export function removeAllSprites(zone) {
  const sprites = zone.spriteList;
  if (!sprites || sprites.length === 0) return;
  for (let i = 0; i < sprites.length; i++) {
    const s = sprites[i];
    if (!s) continue;
    if (s.id && zone.spriteDict) delete zone.spriteDict[s.id];
    if (s.id && zone.world?.spriteDict) delete zone.world.spriteDict[s.id];
    zone.engine?.physicsManager?.removeBody?.(s);
    s.dispose?.();
  }
  sprites.length = 0;
}

/**
 * Removes all objects.
 * @param {Zone} zone - Zone.
 */
export function removeAllObjects(zone) {
  const objects = zone.objectList;
  if (!objects || objects.length === 0) return;
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i];
    if (!o) continue;
    if (o.id && zone.objectDict) delete zone.objectDict[o.id];
    if (o.id && zone.world?.objectDict) delete zone.world.objectDict[o.id];
    o.dispose?.();
  }
  objects.length = 0;
}

/**
 * Adds portal.
 * @param {Zone} zone - Zone.
 * @param {*} sprites - Sprites.
 * @param {number} x - X.
 * @param {number} y - Y.
 */
export function addPortal(zone, sprites, x, y) {
  if (!zone.portals?.length) return sprites;
  const h = zone.getHeight(x, y);
  if (h !== 0) return sprites;

  const make = portal => {
    portal.pos = new Vector(x, y, h);
    sprites.push(portal);
  };
  if (zone.portals.length > 0) {
    if ((x * y) % 3 === 0) make(zone.portals.shift());
    else make(zone.portals.pop());
  }
  return sprites;
}

/**
 * @param {Zone} zone - Zone.
 * @param {number} row - Row.
 * @param {*} cell - Cell.
 * @returns {Promise<*>}
 */
export async function onSelectTile(zone, row, cell) {
  try {
    if (zone.world?.modeManager && zone.world.modeManager.handleSelect) {
      debug('Zone', 'Running Custom Select Handler');
      const handled = await zone.world.modeManager.handleSelect(zone, row, cell, 'tile');
      if (handled) return;
    }
  } catch (e) {
    debugWarn('ZoneEntityManager', 'mode selection handler error', e);
  }

  let removed = false;
  zone.selectedTiles = zone.selectedTiles.filter(t => {
    const keep = !(t[0] === row && t[1] === cell);
    if (!keep) removed = true;
    return keep;
  });
  if (removed) return;

  zone.selectedTiles.push([row, cell]);
  if (!zone.selectTrigger) return;

  try {
    const file = zone.engine.spritz.zip.file(`triggers/${zone.selectTrigger}.pxs`);
    if (!file) throw new Error('No Lua Script Found');
    const luaScript = await file.async('string');
    const interpreter = new PixoScriptInterpreter(zone.engine);
    interpreter.setScope({
      _this: zone,
      zone,
      subject: new interpreter.pixoscript.Table([row, cell]),
    });
    interpreter.initLibrary();
    return await interpreter.run(luaScript);
  } catch (e) {
    if (zone.engine?.debug) debugWarn('ZoneEntityManager', 'select trigger missing', e);
  }
}

/**
 * Moves sprite.
 * @param {Zone} zone - Zone.
 * @param {string} id - ID.
 * @param {*} location - Location.
 * @param {boolean} [running] - Running.
 * @returns {Promise<Promise>}
 */
export async function moveSprite(zone, id, location, running = false) {
  const sprite = zone.getSpriteById(id);
  return new Promise((resolve, reject) => {
    sprite
      .addAction(
        ActionLoader.load(
          zone.engine,
          'patrol',
          [sprite.pos.toArray(), location, running ? 200 : 600, zone],
          sprite,
          resolve
        )
      )
      .catch(reject);
  });
}

/**
 * @param {Zone} zone - Zone.
 * @param {string} id - ID.
 * @param {*} dialogue - Dialogue.
 * @param {Object} [options] - Options.
 * @returns {Promise<Promise>}
 */
export async function spriteDialogue(zone, id, dialogue, options = { autoclose: true }) {
  const sprite = zone.getSpriteById(id);
  return new Promise((resolve, reject) => {
    sprite
      .addAction(
        ActionLoader.load(zone.engine, 'dialogue', [dialogue, false, options], sprite, resolve)
      )
      .catch(reject);
  });
}

/**
 * Runs zone actions.
 * @param {Zone} zone - Zone.
 * @param {*} actions - Actions.
 * @returns {Promise<*>}
 */
export async function runZoneActions(zone, actions) {
  let p = Promise.resolve();
  for (const action of actions) {
    p = p.then(async () => {
      if (!action) return;
      try {
        action.scope = action.scope || zone;
        if (action.sprite) {
          const sprite = action.scope.getSpriteById(action.sprite);
          if (sprite && action.action) {
            const args = [...action.args];
            const options = args.pop();
            await sprite.addAction(
              ActionLoader.load(
                zone.engine,
                action.action,
                [...args, { ...options }],
                sprite,
                () => {}
              )
            );
          }
        }
        if (action.trigger) {
          const avatar = action.scope.getSpriteById('avatar');
          if (avatar)
            await avatar.addAction(
              ActionLoader.load(
                zone.engine,
                'script',
                [action.trigger, action.scope, () => {}],
                avatar
              )
            );
        }
      } catch (e) {
        debugWarn('ZoneEntityManager', 'runActions error', e?.message || e);
      }
    });
  }
  return p.catch(err => {
    if (zone.engine?.debug) debugWarn('ZoneEntityManager', 'runActions chain', err);
  });
}
