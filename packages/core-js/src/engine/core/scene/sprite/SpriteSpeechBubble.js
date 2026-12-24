/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Lazily initializes speech bubble canvas, WebGL texture, and quad buffers
 * so any sprite can show floating in-scene bubbles even without `enableSpeech: true`.
 * @param {import('../Sprite.js').default} sprite
 */
export function ensureSpriteSpeechBubble(sprite) {
  sprite.enableSpeech = true;
  const rm = sprite.engine?.resourceManager;
  const render = sprite.engine?.renderManager;
  const gl = sprite.engine?.gl;
  if ((!sprite.speech || typeof sprite.speech.show !== 'function') && rm?.loadSpeech) {
    sprite.speech = rm.loadSpeech(
      sprite.id || `sprite_${sprite.objId}`,
      sprite.engine?.mipmap || null
    );
  }
  if (!sprite.speechTexBuf && render?.createBuffer && gl) {
    sprite.speechTexBuf = render.createBuffer(sprite.getSpeechBubbleTexture(), gl.DYNAMIC_DRAW, 2);
  }
  if (!sprite.speechVerBuf && render?.createBuffer && gl) {
    sprite.speechVerBuf = render.createBuffer(sprite.getSpeechBubbleVertices(), gl.STATIC_DRAW, 3);
  }
  return sprite.speech;
}

/**
 * Displays an in-world floating speech bubble above a sprite.
 * @param {import('../Sprite.js').default} sprite
 * @param {string} text
 * @param {{ duration?: number, style?: string, speaker?: string|null }} [options={}]
 */
export function showSpriteBubble(sprite, text, options = {}) {
  const clean = String(text ?? '').trim();
  if (!clean) {
    hideSpriteBubble(sprite);
    return;
  }
  const speech = ensureSpriteSpeechBubble(sprite);
  const dur =
    options.duration === 0 || options.duration === Infinity
      ? null
      : Math.max(250, Number(options.duration) || 3200);
  sprite.speechBubble = {
    text: clean,
    style: options.style || sprite.bubbleStyle || 'default',
    speaker: options.speaker ?? null,
    expiresAt: dur != null ? Date.now() + dur : null,
  };
  if (speech && typeof speech.show === 'function') {
    speech.show(clean, {
      ...options,
      style: sprite.speechBubble.style,
      speaker: sprite.speechBubble.speaker,
    });
  }
}

/**
 * Hides a sprite's floating speech bubble.
 * @param {import('../Sprite.js').default} sprite
 */
export function hideSpriteBubble(sprite) {
  sprite.speechBubble = null;
  if (sprite.speech && typeof sprite.speech.hide === 'function') {
    sprite.speech.hide();
  } else if (sprite.speech?.clearHud) {
    sprite.speech.clearHud();
  }
}

/**
 * Returns true if a sprite currently has an active, unexpired speech bubble.
 * @param {import('../Sprite.js').default} sprite
 * @param {number} [nowMs=Date.now()]
 * @returns {boolean}
 */
export function hasActiveSpriteSpeechBubble(sprite, nowMs = Date.now()) {
  if (sprite.speech && typeof sprite.speech.isActive === 'function') {
    const active = sprite.speech.isActive(nowMs);
    if (!active && sprite.speechBubble) sprite.speechBubble = null;
    return active;
  }
  if (!sprite.speechBubble?.text) return false;
  if (sprite.speechBubble.expiresAt != null && nowMs >= sprite.speechBubble.expiresAt) {
    sprite.speechBubble = null;
    return false;
  }
  return true;
}
