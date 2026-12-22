import { debug, debugWarn } from '../../utils/debugLogger.js';

/**
 * PixoScript bindings for music, sound effects, crossfading, and layered stems.
 * @param {{ engine: GLEngine, toPlainVal: any }} options - Options object.
 * @returns {Record<string, any>}
 */
export function createAudioBindings({ engine, toPlainVal }) {
  const play_sound = (src, loop = false) => {
    try {
      debug('PixoScript', `play_sound: ${src}, loop: ${loop}`);
      if (engine.audioSystem && typeof engine.audioSystem.play === 'function') {
        return engine.audioSystem.play(src, { channel: 'sfx', loop: Boolean(loop) });
      }
    } catch (e) {
      debugWarn('audioBindings', 'pixos.play_sound failed', e);
    }
  };

  const play_music = (src, opts) => {
    try {
      const o = toPlainVal(opts) || {};
      debug('PixoScript', `play_music: ${src}`);
      if (engine.audioSystem && typeof engine.audioSystem.playMusic === 'function') {
        return engine.audioSystem.playMusic(src, o);
      }
    } catch (e) {
      debugWarn('audioBindings', 'pixos.play_music failed', e);
    }
    return null;
  };

  const stop_music = (fadeOut = 1.5) => {
    try {
      if (engine.audioSystem && typeof engine.audioSystem.stopMusic === 'function') {
        return engine.audioSystem.stopMusic(fadeOut);
      }
    } catch (e) {
      debugWarn('audioBindings', 'pixos.stop_music failed', e);
    }
    return null;
  };

  return {
    play_bgm: (src, opts) => play_music(src, opts),
    stop_bgm: (fadeOut = 1.5) => stop_music(fadeOut),
    play_sfx: (src, loop = false) => play_sound(src, loop),
    stop_audio: src => {
      try {
        if (engine.audioSystem) {
          if (typeof engine.audioSystem.stop === 'function' && src) {
            engine.audioSystem.stop(src);
          } else if (typeof engine.audioSystem.stopChannel === 'function') {
            engine.audioSystem.stopChannel('sfx');
          }
        }
      } catch (e) {
        debugWarn('audioBindings', 'pixos.stop_audio failed', e);
      }
    },
    set_volume: volume => {
      try {
        const v = Math.max(0, Math.min(1, Number(volume) || 0));
        if (engine.audioSystem && typeof engine.audioSystem.setMasterVolume === 'function') {
          engine.audioSystem.setMasterVolume(v);
        } else {
          debug('PixoScript', 'set_volume: AudioSystem not available', v);
        }
      } catch (e) {
        debugWarn('audioBindings', 'pixos.set_volume failed', e);
      }
    },
    crossfade_music: (src, opts) => {
      const o = toPlainVal(opts) || {};
      if (engine.audioSystem && typeof engine.audioSystem.playMusic === 'function') {
        return engine.audioSystem.playMusic(src, { fadeIn: 1.5, fadeOut: 1.5, ...o });
      }
      debug('PixoScript', 'crossfade_music: AudioSystem not available', src);
      return null;
    },
    register_track_meta: (url, meta) => {
      engine.audioSystem?.registerTrackMetadata?.(url, toPlainVal(meta) || {});
    },
    play_stems: (groupId, stems, opts) => {
      return engine.audioSystem?.playStems?.(
        groupId,
        toPlainVal(stems) || {},
        toPlainVal(opts) || {}
      );
    },
    set_stem_weight: (groupId, stemName, weight, fadeSec = 0.5) => {
      return engine.audioSystem?.setStemWeight?.(groupId, stemName, weight, fadeSec) ?? false;
    },
    stop_stems: (groupId, fadeOut = 1.0) => {
      engine.audioSystem?.stopStems?.(groupId, fadeOut);
    },
    play_spatial_sfx: (src, posTbl, optsTbl = {}) => {
      const audio = engine.audioSystem;
      if (!audio || typeof audio.play !== 'function') return null;
      const rawPos = toPlainVal(posTbl) || [0, 0, 0];
      const position = Array.isArray(rawPos)
        ? [Number(rawPos[0]) || 0, Number(rawPos[1]) || 0, Number(rawPos[2]) || 0]
        : [Number(rawPos.x) || 0, Number(rawPos.y) || 0, Number(rawPos.z) || 0];
      const opts = toPlainVal(optsTbl) || {};
      return audio.play(String(src), { channel: 'sfx', ...opts, position });
    },
    set_reverb: (presetOrAmount = 'none', wetOverride) => {
      const audio = engine.audioSystem;
      if (!audio) return false;
      if (typeof presetOrAmount === 'number') {
        audio.setReverbAmount?.(presetOrAmount);
        return true;
      }
      return audio.setReverbPreset?.(String(presetOrAmount), wetOverride) ?? false;
    },
    add_reverb_zone: (id, cfgTbl = {}) => {
      const audio = engine.audioSystem;
      if (!audio || typeof audio.addReverbZone !== 'function') return false;
      return Boolean(audio.addReverbZone(String(id), toPlainVal(cfgTbl) || {}));
    },
    clear_reverb_zones: () => {
      engine.audioSystem?.clearReverbZones?.();
      return true;
    },
    play_footstep: (surface = 'default', optsTbl = {}) => {
      const audio = engine.audioSystem;
      if (!audio || typeof audio.playFootstep !== 'function') return null;
      return audio.playFootstep(String(surface || 'default'), toPlainVal(optsTbl) || {});
    },
    get_audio_amplitude: (channel = 'master') => {
      const audio = engine.audioSystem;
      if (!audio || typeof audio.getChannelAmplitude !== 'function') return 0;
      return audio.getChannelAmplitude(String(channel || 'master'));
    },
  };
}
