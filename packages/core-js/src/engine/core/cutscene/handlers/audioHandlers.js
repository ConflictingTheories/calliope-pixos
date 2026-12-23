import { debug, debugError, debugWarn } from '../../../utils/debugLogger.js';

/**
 * @param {PxcPlayer} player - Player.
 * @param {string} subcmd - Subcmd.
 * @param {*} target - Target.
 * @param {{ fadeOut?: any }} [args] - Args.
 * @returns {Promise<void>}
 */
export async function handleAudioCommand(player, subcmd, target, args = {}) {
  const audio = player.engine?.audioSystem;
  if (!audio) return;
  if (subcmd === 'play' || subcmd === 'crossfade') {
    player._cutsceneChangedBgm = true;
    await audio.playMusic(target, { fadeIn: subcmd === 'crossfade' ? 1.5 : 0.2, ...args });
  } else if (subcmd === 'stop') {
    player._cutsceneChangedBgm = true;
    audio.stopMusic(Number(args.fadeOut ?? 1.0));
  } else if (subcmd === 'sfx' && audio.play) {
    await audio.play(target, args);
  }
}

/**
 * Plays BGM.
 * @param {PxcPlayer} player - Player.
 * @param {string} audioPath - Audio path.
 * @returns {Promise<void>}
 */
export async function playBgm(player, audioPath) {
  player.stopBgm();
  player._cutsceneChangedBgm = true;
  debug('PxcPlayer', 'Playing BGM:', audioPath);

  const audio = player.engine?.audioSystem;
  if (audio) {
    try {
      const audioUrl = await player.loadAsset(audioPath);
      if (!audioUrl) return;
      await audio.playMusic(audioUrl, { fadeIn: 0.5, fadeOut: 0.5 });
      player._bgmAudioSystem = true;
    } catch (e) {
      debugError('audioHandlers', '[PxcPlayer] Failed to load BGM via AudioSystem:', e);
    }
  } else {
    player
      .loadAsset(audioPath)
      .then(audioUrl => {
        if (!audioUrl) return;
        player.bgmAudio = new Audio(audioUrl);
        player.bgmAudio.loop = true;
        player.bgmAudio.volume = 0.7;
        player.bgmAudio
          .play()
          .catch(e => debugWarn('audioHandlers', '[PxcPlayer] BGM autoplay blocked:', e));
      })
      .catch(e => debugError('audioHandlers', '[PxcPlayer] Failed to load BGM:', e));
  }
}

/**
 * Plays SFX.
 * @param {PxcPlayer} player - Player.
 * @param {string} audioPath - Audio path.
 * @param {{ volume?: any, position?: { x: number, y: number, z?: number } }} [options] - Options.
 * @returns {Promise<void>}
 */
export async function playSfx(player, audioPath, options = {}) {
  debug('PxcPlayer', 'Playing SFX:', audioPath);

  const audio = player.engine?.audioSystem;
  if (audio) {
    try {
      const audioUrl = await player.loadAsset(audioPath);
      if (!audioUrl) return;
      const vol = Number(options.volume) || 0.8;
      const pos = options.position || null;
      await audio.play(audioUrl, { volume: vol, position: pos });
    } catch (e) {
      debugError('audioHandlers', '[PxcPlayer] Failed to load SFX via AudioSystem:', e);
    }
  } else {
    player
      .loadAsset(audioPath)
      .then(audioUrl => {
        if (!audioUrl) return;
        const sfx = new Audio(audioUrl);
        sfx.volume = 0.8;
        sfx.play().catch(e => debugWarn('audioHandlers', '[PxcPlayer] SFX autoplay blocked:', e));
      })
      .catch(e => debugError('audioHandlers', '[PxcPlayer] Failed to load SFX:', e));
  }
}

/**
 * Plays voice blocking.
 * @param {PxcPlayer} player - Player.
 * @param {string} audioPath - Audio path.
 * @returns {Promise<void>}
 */
export async function playVoiceBlocking(player, audioPath) {
  debug('PxcPlayer', 'Playing Voice:', audioPath);

  const audio = player.engine?.audioSystem;
  if (audio) {
    try {
      const audioUrl = await player.loadAsset(audioPath);
      if (!audioUrl) return;
      const id = await audio.play(audioUrl, { volume: 1.0, channel: 'dialogue' });
      if (id) {
        player._voiceAudioId = id;
        await new Promise(resolve => {
          const check = () => {
            if (
              player.skipRequested ||
              !player.playbackMachine?.matches?.('playing') ||
              !audio.activeSources?.has(id)
            ) {
              if (player._voiceAudioId === id) {
                player._voiceAudioId = null;
              }
              resolve();
            } else {
              setTimeout(check, 60);
            }
          };
          check();
        });
      }
    } catch (err) {
      debugError('audioHandlers', '[PxcPlayer] Failed to load voice via AudioSystem:', err);
    }
  } else {
    try {
      const audioUrl = await player.loadAsset(audioPath);
      if (!audioUrl) return;

      if (player.voiceAudio) {
        player.voiceAudio.pause();
      }

      await new Promise(resolve => {
        player.voiceAudio = new Audio(audioUrl);
        player.voiceAudio.volume = 1.0;
        player.voiceAudio.onended = () => {
          player.voiceAudio = null;
          resolve();
        };
        player.voiceAudio.onerror = () => {
          player.voiceAudio = null;
          resolve();
        };

        player.voiceAudio.play().catch(e => {
          debugWarn('audioHandlers', '[PxcPlayer] Voice autoplay blocked:', e);
          resolve();
        });
      });
    } catch (err) {
      debugError('audioHandlers', '[PxcPlayer] Failed to load voice:', err);
    }
  }
}

/**
 * Stops BGM.
 * @param {PxcPlayer} player - Player.
 */
export function stopBgm(player) {
  const audio = player.engine?.audioSystem;
  if (audio && player._bgmAudioSystem) {
    audio.stopMusic(0.5);
    player._bgmAudioSystem = false;
  } else if (player.bgmAudio) {
    player.bgmAudio.pause();
    player.bgmAudio = null;
  }
}

/**
 * Stops all audio.
 * @param {PxcPlayer} player - Player.
 */
export function stopAllAudio(player) {
  player.stopBgm();
  if (player._voiceAudioId) {
    player.engine?.audioSystem?.stop?.(player._voiceAudioId);
    player._voiceAudioId = null;
  }
  if (player.sfxAudio) {
    player.sfxAudio.pause();
    player.sfxAudio = null;
  }
  if (player.voiceAudio) {
    player.voiceAudio.pause();
    player.voiceAudio = null;
  }
}
