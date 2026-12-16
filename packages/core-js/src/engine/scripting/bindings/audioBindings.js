import { debug } from '@Engine/utils/debug-logger.js';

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
      const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
      if (loader) {
        const instance = loader.load(src, loop);
        instance.playAudio();
      }
    } catch (e) {
      console.warn('pixos.play_sound failed', e);
    }
  };

  const play_music = (src, opts) => {
    try {
      const o = toPlainVal(opts) || {};
      debug('PixoScript', `play_music: ${src}`);
      if (engine.audioSystem && typeof engine.audioSystem.playMusic === 'function') {
        return engine.audioSystem.playMusic(src, o);
      }
      const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
      if (loader) {
        const instance = loader.load(src, true);
        instance.playAudio();
      }
    } catch (e) {
      console.warn('pixos.play_music failed', e);
    }
    return null;
  };

  const stop_music = (fadeOut = 1.5) => {
    try {
      if (engine.audioSystem && typeof engine.audioSystem.stopMusic === 'function') {
        return engine.audioSystem.stopMusic(fadeOut);
      }
      const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
      if (loader && loader.instances) {
        Object.values(loader.instances).forEach(track => {
          track.pauseAudio();
        });
      }
    } catch (e) {
      console.warn('pixos.stop_music failed', e);
    }
    return null;
  };

  return {
    play_sound,
    play_music,
    stop_music,
    play_bgm: src => play_music(src),
    stop_bgm: () => stop_music(),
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
        const loader = engine.resourceManager?.audioLoader || engine.audioLoader;
        if (loader && loader.instances && loader.instances[src]) {
          loader.instances[src].pauseAudio();
        }
      } catch (e) {
        console.warn('pixos.stop_audio failed', e);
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
        console.warn('pixos.set_volume failed', e);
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
  };
}
