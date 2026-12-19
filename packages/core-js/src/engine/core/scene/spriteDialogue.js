/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Dialogue HUD output, in-world floating speech bubbles, and Web Speech API synthesis helpers for `Sprite`.
 */

/**
 * Outputs dialogue to the HUD textbox and/or an in-world floating speech bubble.
 * Pass `dialogue.bubbleOnly = true` to display only the floating in-scene bubble
 * without opening the bottom HUD dialogue textbox.
 * @param {import('./Sprite.js').default} sprite
 * @param {string} text
 * @param {boolean} [showBubble=false]
 * @param {Record<string, any>} [dialogue={}]
 */
export function speakSprite(sprite, text, showBubble = false, dialogue = {}) {
  const cleanText = String(text ?? '').trim();
  if (!cleanText) {
    if (typeof sprite.hideBubble === 'function') {
      sprite.hideBubble();
    } else if (sprite.speech?.clearHud) {
      sprite.speech.clearHud();
    }
    return;
  }

  // Trigger optional TTS voice output once per dialogue payload
  if (dialogue.speechOutput) {
    synthesizeSpriteSpeech(sprite, cleanText);
    dialogue.speechOutput = false;
  }

  // Bottom HUD dialogue box (skipped when bubbleOnly is requested)
  if (!dialogue.bubbleOnly && sprite.engine?.hud?.scrollText) {
    sprite.textbox = sprite.engine.hud.scrollText(sprite.id + ':> ' + cleanText, true, {
      portrait: sprite.portrait ?? false,
    });
  }

  // In-world floating speech bubble above the sprite
  if (showBubble || dialogue.bubbleOnly) {
    if (typeof sprite.showBubble === 'function') {
      sprite.showBubble(cleanText, {
        duration: dialogue.duration ?? 3200,
        style: dialogue.style || 'default',
        speaker: dialogue.speaker ?? null,
      });
    } else if (sprite.speech?.show) {
      sprite.speech.show(cleanText, dialogue);
    } else if (sprite.speech?.scrollText) {
      sprite.speech.scrollText(cleanText, false, {
        portrait: sprite.portrait ?? false,
      });
      sprite.speech.loadImage?.();
    }
  }
}

/**
 * Speaks text using the browser Web Speech API, selecting a voice matching
 * `lang` and the sprite's optional `gender` hint.
 * @param {import('./Sprite.js').default} sprite
 * @param {string} text
 * @param {SpeechSynthesisVoice|null} [voice=null]
 * @param {string} [lang='en']
 * @param {number|null} [rate=null]
 * @param {number|null} [volume=null]
 * @param {number|null} [pitch=null]
 */
export function synthesizeSpriteSpeech(
  sprite,
  text,
  voice = null,
  lang = 'en',
  rate = null,
  volume = null,
  pitch = null
) {
  if (typeof window === 'undefined' || !window.speechSynthesis) return;
  if (!sprite.voice && typeof SpeechSynthesisUtterance !== 'undefined') {
    sprite.voice = new SpeechSynthesisUtterance();
  }
  const speech = sprite.voice;
  if (!speech) return;
  const voices = window.speechSynthesis.getVoices?.() ?? [];
  const langPrefix = String(lang || 'en')
    .toLowerCase()
    .split('-')[0];
  const langVoices = voices.filter(v =>
    String(v?.lang || '')
      .toLowerCase()
      .startsWith(langPrefix)
  );
  const pool = langVoices.length > 0 ? langVoices : voices;
  let resolvedVoice = voice;
  if (!resolvedVoice && pool.length > 0) {
    if (sprite.gender === 'male') {
      resolvedVoice =
        pool.find(v => /\b(male|david|daniel|alex|fred|mark|james)\b/i.test(v.name || '')) ||
        pool[0];
    } else if (sprite.gender === 'female') {
      resolvedVoice =
        pool.find(v => /\b(female|samantha|victoria|zira|karen|kate|aria)\b/i.test(v.name || '')) ||
        pool[0];
    } else {
      resolvedVoice = pool[0];
    }
  }
  if (resolvedVoice) speech.voice = resolvedVoice;
  if (rate) speech.rate = rate;
  if (volume) speech.volume = volume;
  if (pitch) speech.pitch = pitch;
  speech.text = text;
  speech.lang = lang;
  window.speechSynthesis.speak(speech);
}
