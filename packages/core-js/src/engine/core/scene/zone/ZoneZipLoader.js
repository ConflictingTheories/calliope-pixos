/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { mergeDeep } from '@Engine/utils/enums.js';
import { loadMap, dynamicCells } from '@Engine/dynamic/map.js';
import { debug, debugError, debugWarn } from '../../../utils/debugLogger.js';
import PixoScriptInterpreter from '@Engine/scripting/PixoScriptInterpreter.js';
import { normalizeZoneLight } from '@Engine/core/render/lighting/LightManager.js';

/**
 * Merges `extends` inheritance chains on zone `map.json` and `cells.json` definitions.
 * @param {object} zoneJson
 * @param {object} cellJson
 * @param {object} zip
 * @returns {Promise<{ zoneJson: object, cellJson: object|Array }>}
 */
export async function resolveZoneExtensions(zoneJson, cellJson, zip) {
  if (zoneJson.extends?.length) {
    const extensions = await Promise.all(
      zoneJson.extends.map(async file => {
        const str = await zip.file(`maps/${file}/map.json`).async('string');
        return JSON.parse(str);
      })
    );
    const extension = extensions.reduce((result, source) => mergeDeep(result, source), {});
    zoneJson = Object.assign(extension, { ...zoneJson, extends: null });
  }

  if (cellJson.extends?.length) {
    const extensions = await Promise.all(
      cellJson.extends.map(async file => {
        const str = await zip.file(`maps/${file}/cells.json`).async('string');
        return JSON.parse(str);
      })
    );
    const cells = extensions.flatMap(parsed => (parsed.cells ? parsed.cells : parsed));
    cellJson = cells.concat(cellJson.cells || []);
  }

  return { zoneJson, cellJson };
}

/**
 * Preloads shared PixoScript modules (scripts/ and triggers/) into an interpreter for require().
 */
export async function preloadScriptsIntoInterpreter(zip, interpreter) {
  if (!zip || !interpreter || typeof zip.file !== 'function') return;
  try {
    if (!zip._pxsModuleCache) {
      const scriptFiles = zip.file(/^(?:scripts|triggers)\/.*\.pxs$/) || [];
      const entries = [];
      for (const sf of scriptFiles) {
        if (!sf || typeof sf.async !== 'function') continue;
        const content = await sf.async('string');
        const fullPath = sf.name;
        const noExt = fullPath.replace(/\.pxs$/, '');
        const baseName = noExt.replace(/^(?:scripts|triggers)\//, '');
        entries.push({ fullPath, noExt, baseName, content });
      }
      zip._pxsModuleCache = entries;
    }
    for (const { fullPath, noExt, baseName, content } of zip._pxsModuleCache) {
      interpreter.registerScript(fullPath, content);
      interpreter.registerScript(noExt, content);
      interpreter.registerScript(baseName, content);
      if (fullPath.startsWith('scripts/')) {
        interpreter.registerScript(`scripts/${baseName}`, content);
      } else if (fullPath.startsWith('triggers/')) {
        interpreter.registerScript(`triggers/${baseName}`, content);
      }
    }
  } catch (e) {
    debugWarn('Zone', 'Script module preloading failed', e);
  }
}

/**
 * Loads a trigger from a zip archive.
 */
export async function loadTriggerFromZip(zone, trigger, zip) {
  // Try Lua / PixoScript (.pxs)
  try {
    const file =
      zip.file(`triggers/${trigger}.pxs`) ||
      zip.file(`scripts/${trigger}.pxs`) ||
      zip.file(`${trigger}.pxs`);
    if (file) {
      const luaScript = await file.async('string');
      return async (_this, subject) => {
        const engine = _this?.engine || zone?.engine;
        let interpreter = zone?._triggerInterpreter;
        if (!interpreter || interpreter.engine !== engine) {
          interpreter = new PixoScriptInterpreter(engine);
          interpreter.createEnv();
          if (zone) {
            zone._triggerInterpreter = interpreter;
            zone._triggerScriptsPreloadedZip = null;
          }
        }
        interpreter.setScope({ _this, zone, subject });
        interpreter.initLibrary();
        if (!zone || zone._triggerScriptsPreloadedZip !== zip) {
          await zone._preloadScriptsIntoInterpreter(zip, interpreter);
          if (zone) zone._triggerScriptsPreloadedZip = zip;
        }
        return interpreter.run(luaScript);
      };
    }
  } catch (e) {
    if (zone.engine?.debug) debugWarn('Zone', 'Lua trigger load failed', e);
  }

  // SANDBOX-BY-DEFAULT: No JS fallback. Only sandboxed interpreters (Lua, PixoScript)
  // are allowed. Host-realm JS execution via new Function is blocked.
  // If a .js trigger is present, it is rejected.
  const jsTriggerPath = `triggers/${trigger}.js`;
  const hasJsTrigger =
    typeof zip.has === 'function'
      ? await zip.has(jsTriggerPath)
      : Boolean(await zip.file(jsTriggerPath));
  if (hasJsTrigger) {
    throw new Error(
      `Blocked trigger '${trigger}': .js triggers are not allowed (sandbox-by-default). ` +
        `Use .lua or .pxs (sandboxed interpreters) instead.`
    );
  }

  return () => {};
}

/**
 * Loads a mode from a zip archive.
 */
export async function loadModeFromZip(zone, modeName, zip) {
  try {
    debug('Zone', 'Loading Game Mode From Zip');

    const getOptionalFile = async path => {
      if (typeof zip.has === 'function' && !(await zip.has(path))) return null;
      return zip.file(path);
    };
    const modeJsonFile = await getOptionalFile(`modes/${modeName}/mode.json`);
    if (modeJsonFile) {
      try {
        const modeJson = JSON.parse(await modeJsonFile.async('string'));
        if (modeJson?.mappings && zone.engine?.inputManager?.setModeMappings) {
          zone.engine.inputManager.setModeMappings(modeName, modeJson.mappings);
        }
      } catch (e) {
        debugWarn('Zone', 'Failed to parse mode.json for', modeName, e);
      }
    }
    const setupFile = await getOptionalFile(`modes/${modeName}/setup.pxs`);
    const updateFile = await getOptionalFile(`modes/${modeName}/update.pxs`);
    const teardownFile = await getOptionalFile(`modes/${modeName}/teardown.pxs`);
    const world = zone.world;

    const interpreter = new PixoScriptInterpreter(zone.engine);
    interpreter.setScope({ zone, map: zone, _this: zone });
    interpreter.initLibrary();

    // Auto-register shared script and trigger modules for require()
    await zone._preloadScriptsIntoInterpreter(zip, interpreter);

    const handlers = {};
    if (setupFile) {
      const script = await setupFile.async('string');
      // run the setup registration (it likely calls pixos.register_mode)
      debug('Zone', 'loadModeFromZip: running setup.pxs for mode', modeName);
      await interpreter.run(script);
    }
    // If update file exists, load it as a function and register as handler.
    // The update chunk is executed ONCE in the mode's interpreter; the
    // returned function is cached and invoked each frame. _G persists in
    // the interpreter's env across setup/update/teardown, so mode scripts
    // can keep state (e.g. _G.battle) between frames.
    if (updateFile) {
      const updateScript = await updateFile.async('string');
      let updateFn = null;
      try {
        const res = await interpreter.run(updateScript);
        if (typeof res === 'function') updateFn = res;
      } catch (e) {
        debugWarn('Zone', 'mode update chunk failed for mode', modeName, e);
      }
      if (updateFn) {
        handlers.update = async (time, params, dtMs) => {
          try {
            await updateFn(time, params, dtMs);
          } catch (e) {
            debugWarn('Zone', 'mode update exec failed', e);
          }
        };
      } else {
        // Chunk did not return a function: re-run it each frame in the
        // SAME interpreter so _G state still persists.
        handlers.update = async () => {
          try {
            await interpreter.run(updateScript);
          } catch (e) {
            debugWarn('Zone', 'mode update exec failed', e);
          }
        };
      }
    }
    if (teardownFile) {
      const tdScript = await teardownFile.async('string');
      handlers.teardown = async params => {
        try {
          // Reuse the mode's interpreter so teardown sees the mode's _G.
          const res = await interpreter.run(tdScript);
          // if there is a returned callback, we can run it
          if (typeof res === 'function') res(params);
        } catch (e) {
          debugWarn('Zone', 'mode teardown failed', e);
        }
      };
    }

    // If the setup script used pixos.register_mode, the ModeManager will
    // already have the registration. But ensure we add handlers if not.
    // Use engine.modeManager (not world.modeManager) because the engine's
    // game loop calls engine.modeManager.update() each frame.
    const mm = zone.engine?.modeManager || world?.modeManager;
    if (mm) {
      // Always (re-)register: a zone reload must get fresh handlers with a
      // fresh _G. Reusing stale handlers would resurrect old mode state
      // (e.g. hub's _G.enteringBattle staying true after battle→hub).
      mm.register(modeName, { ...(mm.registered?.[modeName] || {}), ...handlers });
      // Activate the mode so its update handler runs each frame
      await mm.set(modeName, {});
    }
  } catch (e) {
    debugWarn('Zone', 'loadModeFromZip failed', modeName, e);
  }
}

/**
 * Loads a zone from a zip archive.
 */
export async function loadZoneFromZip(
  zone,
  zoneJson,
  cellJson,
  zip,
  skipCache = false,
  options = {}
) {
  try {
    ({ zoneJson, cellJson } = await resolveZoneExtensions(zoneJson, cellJson, zip));

    // Load heights.json if it exists
    let heightsJson = null;
    try {
      const heightsPath = 'maps/' + zone.id + '/heights.json';
      const heightsExists =
        typeof zip.has === 'function' ? await zip.has(heightsPath) : zip.file(heightsPath);
      const heightsFile = heightsExists ? zip.file(heightsPath) : null;
      if (heightsFile) {
        const heightsStr = await heightsFile.async('string');
        heightsJson = JSON.parse(heightsStr);
        debug('Zone', `Loaded heights.json for ${zone.id}:`, heightsJson?.length, 'rows');
        debug('Zone', `First row heights:`, heightsJson?.[0]);
        debug('Zone', `Heights data sample:`, JSON.stringify(heightsJson?.slice(0, 3)));
      } else {
        debug('Zone', `No heights.json found for ${zone.id}, using default geometry heights`);
      }
    } catch (e) {
      debugWarn('Zone', `[Zone] Failed to load heights.json for ${zone.id}:`, e.message);
    }

    // Menus
    if (zoneJson.menu) {
      const menus = {};
      await Promise.all(
        Object.keys(zoneJson.menu).map(async id => {
          const menu = { ...zoneJson.menu[id], id };
          if (menu.onOpen)
            menu.onOpen = (await zone.loadTriggerFromZip(menu.onOpen, zip)).bind(zone, zone);
          if (menu.trigger)
            menu.trigger = (await zone.loadTriggerFromZip(menu.trigger, zip)).bind(zone, zone);
          menus[id] = menu;
        })
      );
      zone.menus = menus;
      zone.world.startMenu(zone.menus);
    } else if (zone.world && !zone.world.eventList?.some(e => e.type === 'menu' && !e.completed)) {
      // Zones without an interactive start menu should begin unpaused so sprites & modes tick.
      zone.world.isPaused = false;
    }

    // Tileset / map / cells
    const tileset = await zone.tsLoader.loadFromZip(zip, zoneJson.tileset, zone.spritzName);
    const cells = dynamicCells(cellJson, tileset.tiles);
    // Load attributes.json (Geo Panels, Geo Symbols, Spawn Zones) if it exists
    try {
      const attrPath = 'maps/' + zone.id + '/attributes.json';
      const attrExists =
        typeof zip.has === 'function' ? await zip.has(attrPath) : zip.file(attrPath);
      const attrFile = attrExists ? zip.file(attrPath) : null;
      if (attrFile) {
        const attrStr = await attrFile.async('string');
        zone.attributes = JSON.parse(attrStr);
      }
    } catch (e) {
      debugWarn('Zone', `[Zone] Failed to load attributes.json for ${zone.id}:`, e.message);
    }

    const map = await loadMap.call(zone, zoneJson, cells, zip, heightsJson);
    Object.assign(zone, map);

    // Cells generator: SANDBOX-BY-DEFAULT - string generators are not allowed.
    // Cells must be data (arrays), not code strings.
    if (typeof zone.cells === 'string') {
      try {
        throw new Error(
          'Blocked cells generator: string code generators are not allowed (sandbox-by-default). ' +
            'Cells must be provided as data arrays, not code strings.'
        );
      } catch (e) {
        debugError('Zone', 'error loading cell function', e);
      }
    }

    // Skybox shader & uniform parameters (if specified on map.json)
    await zone._applyZoneSkybox(zoneJson);

    // Audio
    if (zoneJson.mode) {
      try {
        zone.mode = zoneJson.mode;
      } catch (e) {
        debugError('Zone', 'audio load', e);
      }
    }

    // Audio (support canonical `audioSrc` as well as `music` & `ambientSound` from map.schema.json)
    const bgmSrc = zoneJson.audioSrc || zoneJson.music || null;
    if (bgmSrc) {
      try {
        if (
          zone.engine?.audioSystem &&
          typeof zone.engine.audioSystem.decodeFromArrayBuffer === 'function' &&
          zip?.file
        ) {
          const cleanAudio = bgmSrc.replace(/^\/+/, '');
          const audioEntry =
            zip.file(bgmSrc) || zip.file(cleanAudio) || zip.file(`audio/${cleanAudio}`);
          if (audioEntry) {
            const buf = await audioEntry.async('arraybuffer');
            await zone.engine.audioSystem.decodeFromArrayBuffer(bgmSrc, buf);
            await zone.engine.audioSystem.playMusic(bgmSrc, {
              fadeIn: 0.5,
              loop: true,
            });
          }
        }
      } catch (e) {
        debugError('Zone', 'audio load', e);
      }
    }

    if (zoneJson.ambientSound && zone.engine?.audioSystem?.play) {
      try {
        const ambSrc = zoneJson.ambientSound;
        const cleanAmb = ambSrc.replace(/^\/+/, '');
        const ambEntry =
          zip?.file?.(ambSrc) || zip?.file?.(cleanAmb) || zip?.file?.(`audio/${cleanAmb}`);
        if (ambEntry && typeof zone.engine.audioSystem.decodeFromArrayBuffer === 'function') {
          const buf = await ambEntry.async('arraybuffer');
          await zone.engine.audioSystem.decodeFromArrayBuffer(ambSrc, buf);
        }
        zone._ambientSourceId = await zone.engine.audioSystem.play(ambSrc, {
          channel: 'ambient',
          loop: true,
          volume: 0.6,
        });
      } catch (e) {
        debugWarn('Zone', 'ambient audio load failed', e);
      }
    }

    // Optional map-level onLoad script trigger(s) declared in map.schema.json
    if (zoneJson.onLoad) {
      const onLoadList = Array.isArray(zoneJson.onLoad) ? zoneJson.onLoad : [zoneJson.onLoad];
      for (const trigName of onLoadList) {
        if (typeof trigName !== 'string' || !trigName.trim()) continue;
        const fn = await zone.loadTriggerFromZip(trigName.trim(), zip);
        zone.onLoadActions.add(() => fn(zone, zone));
      }
    }

    // Lights
    try {
      zone.lights = zoneJson.lights ?? [];
      const lm = zone.engine?.renderManager?.lightManager;
      if (lm) {
        for (const l of zone.lights) {
          const nl = normalizeZoneLight(l);
          lm.addLight(
            nl.id,
            nl.pos,
            nl.color,
            nl.attenuation,
            nl.direction,
            nl.density,
            nl.scatteringCoefficients,
            nl.enabled,
            nl.flicker,
            nl.type,
            nl.angle
          );
        }
      }
    } catch (e) {
      debugError('Zone', 'lights', e);
    }

    // Tileset + size
    zone.tileset = tileset;
    zone.size = [zone.bounds[2] - zone.bounds[0], zone.bounds[3] - zone.bounds[1]];

    // Sprite generators: SANDBOX-BY-DEFAULT - string generators are not allowed.
    // Sprites must be data, not code strings.
    if (typeof zone.sprites === 'string') {
      try {
        throw new Error(
          'Blocked sprites generator: string code generators are not allowed (sandbox-by-default). ' +
            'Sprites must be provided as data, not code strings.'
        );
      } catch (e) {
        debugError('Zone', 'sprite fn', e);
      }
    }
    zone.sprites = zone.sprites || [];
    zone.objects = zone.objects || [];

    await Promise.all([
      Promise.all(zone.sprites.map(s => zone.loadSpriteFromZip(s, zip, skipCache))),
      Promise.all(zone.objects.map(o => zone.loadObjectFromZip(o, zip))),
    ]);

    // Trigger volumes declared on map.json
    const triggerSpecs = Array.isArray(zoneJson.triggerVolumes) ? zoneJson.triggerVolumes : [];
    zone._triggerVolumeSpecs = [];
    if (triggerSpecs.length > 0 && zone.engine?.physicsManager?.addTriggerVolume) {
      zone.engine.physicsManager.removeTriggerVolumesByPrefix?.(`zone:${zone.id}:`);
      for (let idx = 0; idx < triggerSpecs.length; idx++) {
        const tv = triggerSpecs[idx];
        if (!tv || typeof tv !== 'object') continue;
        const volId = `zone:${zone.id}:${tv.id || `trigger_${idx}`}`;
        const enterName =
          typeof tv.trigger === 'string'
            ? tv.trigger
            : typeof tv.onEnter === 'string'
              ? tv.onEnter
              : null;
        const exitName = typeof tv.onExit === 'string' ? tv.onExit : null;
        const enterFn = enterName ? await zone.loadTriggerFromZip(enterName, zip) : null;
        const exitFn = exitName ? await zone.loadTriggerFromZip(exitName, zip) : null;
        const onlyAvatar = tv.onlyAvatar !== false;
        const once = Boolean(tv.once);
        let firedOnce = false;
        const builtSpec = {
          ...tv,
          id: volId,
          onEnter:
            enterFn || tv.vfxHooks?.onEnter
              ? body => {
                  const sprite = body?.sprite || body;
                  if (onlyAvatar && sprite?.id !== 'avatar') return;
                  if (once && firedOnce) return;
                  if (once) firedOnce = true;
                  if (tv.vfxHooks?.onEnter) zone.triggerVfxHook(tv, 'onEnter', sprite?.pos);
                  if (enterFn) enterFn(zone, sprite);
                }
              : typeof tv.onEnter === 'function'
                ? tv.onEnter
                : null,
          onExit:
            exitFn || tv.vfxHooks?.onExit
              ? body => {
                  const sprite = body?.sprite || body;
                  if (onlyAvatar && sprite?.id !== 'avatar') return;
                  if (tv.vfxHooks?.onExit) zone.triggerVfxHook(tv, 'onExit', sprite?.pos);
                  if (exitFn) exitFn(zone, sprite);
                }
              : typeof tv.onExit === 'function'
                ? tv.onExit
                : null,
        };
        zone._triggerVolumeSpecs.push(builtSpec);
        zone.engine.physicsManager.addTriggerVolume(builtSpec);
      }
    }

    zone.attachTilesetListeners();

    // Initial mode is owned by World (manifest.modes / world.initialMode); a zone's
    // optional `mode` field acts as an explicit zone-level override unless deferred.
    if (!options?.deferMode) {
      const targetMode = zone.mode || zone.world?.initialMode || null;
      if (targetMode) {
        try {
          await zone.loadMode(targetMode);
        } catch (e) {
          debugWarn('Zone', 'zone mode load failed', e);
        }
      }
    }

    await zone.finalize();
  } catch (e) {
    debugError('Zone', 'Error parsing json zone ' + zone.id, e);
  }
}
