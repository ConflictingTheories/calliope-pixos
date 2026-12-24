/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AI Service - Core Provider Abstraction
 * Provides a unified interface for AI providers. Local-first: Ollama,
 * llama.cpp server, and LM Studio work with no API key and no account.
 * Cloud providers (OpenAI, Anthropic, Google) are opt-in and require
 * your own key.
 * IMPORTANT: Direct browser calls to OpenAI/Anthropic APIs will fail
 * due to CORS restrictions. For cloud providers in production use,
 * you should either:
 * 1. Use the "Custom" provider with a proxy server endpoint
 * 2. Use a CORS-enabled proxy service
 * 3. Run the AI calls through a backend server
 * Local providers run on localhost and are not subject to CORS issues.
 */

import { DEFAULT_SIDECAR_URL } from './localModelManager.js';

// Supported AI providers.
// Local-first: Ollama / llama.cpp / LM Studio need no API key and no
// account. Cloud providers are opt-in "advanced" (own key required).
import {
  AI_PROVIDERS,
  PROVIDER_META,
  ENDPOINTS,
  DEFAULT_MODELS,
  RATE_LIMIT_CONFIG,
  sleep,
  parseRateLimitDelay,
  isRateLimitError,
  localChatCompletion,
  openAIChatCompletion,
  anthropicChatCompletion,
  googleChatCompletion,
  customChatCompletion,
  localGenerateImage,
} from './aiServiceProviders.js';

export { AI_PROVIDERS, PROVIDER_META };

/**
 * AI Service class for managing AI provider connections and requests
 */
export class AIService {
  constructor() {
    this.config = {
      provider: AI_PROVIDERS.OLLAMA, // local-first: no key, no account needed
      apiKey: '',
      customEndpoint: '',
      localEndpoint: '', // override for ollama/llamacpp/lmstudio base URL
      localSidecarEndpoint: DEFAULT_SIDECAR_URL, // local <=16GB specialist sidecar (:11435)
      localImageEndpoint: '', // SD-compatible image endpoint (optional)
      localAudioEndpoint: '', // TTS endpoint (optional)
      ramBudgetGB: 16,
      autoUnloadModels: true,
      taskModels: {}, // optional per-task overrides, e.g. { story: 'gemma3:4b', code: 'qwen2.5-coder:3b' }
      models: { ...DEFAULT_MODELS[AI_PROVIDERS.OLLAMA] },
    };
    this.loadConfig();
  }

  /**
   * Load configuration from localStorage (non-secret settings) and sessionStorage (API key).
   */
  loadConfig() {
    try {
      const saved = localStorage.getItem('pixospritz-ai-config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          delete parsed.apiKey;
          this.config = { ...this.config, ...parsed };
        }
      }
      if (typeof sessionStorage !== 'undefined') {
        const sessionKey = sessionStorage.getItem('pixospritz-ai-key');
        if (sessionKey) {
          this.config.apiKey = sessionKey;
        }
      }
    } catch {
      // Failed to load AI config, use defaults
    }
  }

  /**
   * Persist non-secret configuration to localStorage and keep API keys session-only.
   */
  saveConfig() {
    try {
      const { apiKey, ...nonSecretConfig } = this.config;
      localStorage.setItem('pixospritz-ai-config', JSON.stringify(nonSecretConfig));
      if (typeof sessionStorage !== 'undefined') {
        if (apiKey) {
          sessionStorage.setItem('pixospritz-ai-key', apiKey);
        } else {
          sessionStorage.removeItem('pixospritz-ai-key');
        }
      }
    } catch {
      // Failed to save AI config
    }
  }

  /**
   * Update configuration
   * @param {object} newConfig - Configuration updates
   */
  updateConfig(newConfig) {
    const providerChanged = newConfig?.provider && newConfig.provider !== this.config.provider;
    let nextModels = this.config.models;
    if (providerChanged) {
      const defaults = DEFAULT_MODELS[newConfig.provider] || {};
      nextModels = {
        chat: defaults.chat ?? '',
        image: defaults.image ?? null,
        audio: defaults.audio ?? null,
      };
    }
    if (newConfig?.models) {
      nextModels = { ...nextModels, ...newConfig.models };
    }
    this.config = {
      ...this.config,
      ...newConfig,
      ...(nextModels ? { models: nextModels } : {}),
    };
    this.saveConfig();
  }

  /**
   * Get current configuration
   * @returns {object}
   */
  getConfig() {
    return { ...this.config };
  }

  /**
   * Check if the service is ready to generate.
   * Local providers need no API key — just a running server.
   * @returns {boolean}
   */
  isConfigured() {
    const meta = PROVIDER_META[this.config.provider];
    if (meta && !meta.requiresKey) return true;
    return Boolean(this.config.apiKey);
  }

  /**
   * Base URL for the active local provider (override-aware).
   * @returns {string|null}
   */
  getLocalBaseUrl() {
    const meta = PROVIDER_META[this.config.provider];
    if (!meta || meta.group !== 'local') return null;
    const base = (this.config.localEndpoint || meta.defaultEndpoint).replace(/\/$/, '');
    return base;
  }

  /**
   * Health-check a local provider: is the server up, and which
   * models does it advertise? Never throws — returns a status object.
   * @returns {Promise<{ok:boolean, models:string[], error?:string}>}
   */
  async checkLocalHealth() {
    const meta = PROVIDER_META[this.config.provider];
    if (!meta || meta.group !== 'local') {
      return { ok: false, models: [], error: 'not a local provider' };
    }
    const base = this.getLocalBaseUrl();
    try {
      const res = await fetch(base + meta.healthPath, { method: 'GET' });
      if (!res.ok) {
        return { ok: false, models: [], error: `server responded ${res.status}` };
      }
      const data = await res.json().catch(() => ({}));
      // Ollama: { models: [{ name }] }; OpenAI-compat: { data: [{ id }] }
      const models = (data.models ?? data.data ?? []).map(m => m.name ?? m.id).filter(Boolean);
      return { ok: true, models };
    } catch (err) {
      return {
        ok: false,
        models: [],
        error: `cannot reach ${base} — is the server running? (${err?.message ?? 'network error'})`,
      };
    }
  }

  /**
   * Get headers for API requests
   * @returns {object}
   */
  getHeaders() {
    const headers = {
      'Content-Type': 'application/json',
    };

    switch (this.config.provider) {
      case AI_PROVIDERS.OPENAI:
        headers['Authorization'] = `Bearer ${this.config.apiKey}`;
        break;
      case AI_PROVIDERS.ANTHROPIC:
        headers['x-api-key'] = this.config.apiKey;
        headers['anthropic-version'] = '2023-06-01';
        break;
      case AI_PROVIDERS.GOOGLE:
        // Google uses query param for API key
        break;
      default:
        headers['Authorization'] = `Bearer ${this.config.apiKey}`;
    }

    return headers;
  }

  /**
   * Make a chat completion request with optional structured output
   * @param {string} prompt - The user prompt
   * @param {string} [systemPrompt] - Optional system prompt
   * @param {object} [schema] - Optional JSON schema for structured output
   * @param {object} [options] - Additional options
   * @returns {Promise<object>}
   */
  async chatCompletion(prompt, systemPrompt = null, schema = null, options = {}) {
    const { provider } = this.config;
    const meta = PROVIDER_META[provider];

    if (meta?.requiresKey && !this.config.apiKey) {
      throw new Error(
        `API key not configured for ${meta.label}. Local providers (Ollama, llama.cpp, LM Studio) need no key.`
      );
    }

    switch (provider) {
      case AI_PROVIDERS.OLLAMA:
      case AI_PROVIDERS.LLAMACPP:
      case AI_PROVIDERS.LMSTUDIO:
        return this.localChatCompletion(prompt, systemPrompt, schema, options);
      case AI_PROVIDERS.OPENAI:
        return this.openAIChatCompletion(prompt, systemPrompt, schema, options);
      case AI_PROVIDERS.ANTHROPIC:
        return this.anthropicChatCompletion(prompt, systemPrompt, schema, options);
      case AI_PROVIDERS.GOOGLE:
        return this.googleChatCompletion(prompt, systemPrompt, schema, options);
      case AI_PROVIDERS.CUSTOM:
        return this.customChatCompletion(prompt, systemPrompt, schema, options);
      default:
        throw new Error(`Unsupported provider: ${provider}`);
    }
  }

  async localChatCompletion(prompt, systemPrompt, schema, options = {}) {
    return localChatCompletion(this, prompt, systemPrompt, schema, options);
  }

  async openAIChatCompletion(prompt, systemPrompt, schema, options) {
    return openAIChatCompletion(this, prompt, systemPrompt, schema, options);
  }

  async anthropicChatCompletion(prompt, systemPrompt, schema, options) {
    return anthropicChatCompletion(this, prompt, systemPrompt, schema, options);
  }

  async googleChatCompletion(prompt, systemPrompt, schema, options) {
    return googleChatCompletion(this, prompt, systemPrompt, schema, options);
  }

  async customChatCompletion(prompt, systemPrompt, schema, options) {
    return customChatCompletion(this, prompt, systemPrompt, schema, options);
  }

  /**
   * Generate an image using DALL-E or compatible API with retry logic
   * @param {string} prompt - Image description
   * @param {object} [options] - Generation options
   * @param {function} [options.onRetry] - Callback for retry status updates
   * @returns {Promise<string>} - Base64 image data or URL
   */
  async generateImage(prompt, options = {}) {
    const meta = PROVIDER_META[this.config.provider];

    // Local path: SD-compatible (or OpenAI-compatible) image endpoint.
    if (meta?.group === 'local') {
      const endpoint = this.config.localImageEndpoint;
      if (!endpoint) {
        throw new Error(
          'No local image endpoint configured. Set one in AI settings ' +
            '(e.g. a ComfyUI / SD WebUI API URL), or switch to a cloud provider. ' +
            'See the model catalog for per-tier recommendations.'
        );
      }
      return this.localGenerateImage(endpoint, prompt, options);
    }

    if (!this.config.apiKey) {
      throw new Error('API key not configured');
    }

    // Currently only OpenAI has direct image generation support
    if (this.config.provider !== AI_PROVIDERS.OPENAI) {
      throw new Error(`Image generation not supported for provider: ${this.config.provider}`);
    }

    const body = {
      model: options.model || this.config.models.image || 'dall-e-3',
      prompt,
      n: 1,
      size: options.size || '1024x1024',
      quality: options.quality || 'standard',
      response_format: 'b64_json',
    };

    let lastError = null;

    for (let attempt = 0; attempt < RATE_LIMIT_CONFIG.maxRetries; attempt++) {
      let response;
      try {
        response = await fetch(ENDPOINTS[AI_PROVIDERS.OPENAI].image, {
          method: 'POST',
          headers: this.getHeaders(),
          body: JSON.stringify(body),
        });
      } catch (err) {
        // CORS or network error
        if (err.message?.includes('Failed to fetch') || err.name === 'TypeError') {
          throw new Error(
            'Unable to reach OpenAI Image API. This is likely due to CORS restrictions. ' +
              'Direct browser calls to OpenAI are blocked. Please use a proxy server ' +
              'or run the editor from a server that proxies API requests.'
          );
        }
        throw err;
      }

      if (response.ok) {
        const data = await response.json();
        return data.data[0]?.b64_json;
      }

      const errorBody = await response.json().catch(() => ({}));

      // Check if it's a rate limit error
      if (isRateLimitError(response, errorBody) && attempt < RATE_LIMIT_CONFIG.maxRetries - 1) {
        const delay = Math.min(
          parseRateLimitDelay(response, errorBody) * Math.pow(1.5, attempt),
          RATE_LIMIT_CONFIG.maxDelayMs
        );

        // Notify about retry
        if (options.onRetry) {
          options.onRetry({
            attempt: attempt + 1,
            maxRetries: RATE_LIMIT_CONFIG.maxRetries,
            delayMs: delay,
            message: `Rate limited. Waiting ${Math.ceil(delay / 1000)}s before retry...`,
          });
        }

        await sleep(delay);
        continue;
      }

      lastError = errorBody.error?.message || `Image generation error: ${response.status}`;
      break;
    }

    throw new Error(lastError);
  }

  async localGenerateImage(endpoint, prompt, options = {}) {
    return localGenerateImage(this, endpoint, prompt, options);
  }

  /**
   * Generate audio using text-to-speech API with retry logic
   * @param {string} text - Text to convert to speech
   * @param {object} [options] - Generation options
   * @param {function} [options.onRetry] - Callback for retry status updates
   * @returns {Promise<ArrayBuffer>} - Audio data
   */
  async generateAudio(text, options = {}) {
    const meta = PROVIDER_META[this.config.provider];

    // Local path: user-configured TTS endpoint returning audio bytes.
    if (meta?.group === 'local') {
      const endpoint = this.config.localAudioEndpoint;
      if (!endpoint) {
        throw new Error(
          'No local TTS endpoint configured. Set one in AI settings ' +
            '(e.g. a Piper / Coqui XTTS server), or switch to a cloud provider.'
        );
      }
      let response;
      try {
        response = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            text,
            voice: options.voice ?? 'default',
            format: options.format ?? 'mp3',
          }),
        });
      } catch (err) {
        throw new Error(
          `Cannot reach the local TTS endpoint at ${endpoint}. ${err?.message ?? ''}`.trim()
        );
      }
      if (!response.ok) {
        throw new Error(`Local audio generation failed: ${response.status}`);
      }
      return await response.arrayBuffer();
    }

    if (!this.config.apiKey) {
      throw new Error('API key not configured');
    }

    if (this.config.provider !== AI_PROVIDERS.OPENAI) {
      throw new Error(`Audio generation not supported for provider: ${this.config.provider}`);
    }

    const body = {
      model: options.model || this.config.models.audio || 'tts-1',
      input: text,
      voice: options.voice || 'alloy',
      response_format: options.format || 'mp3',
    };

    let lastError = null;

    for (let attempt = 0; attempt < RATE_LIMIT_CONFIG.maxRetries; attempt++) {
      const response = await fetch(ENDPOINTS[AI_PROVIDERS.OPENAI].audio, {
        method: 'POST',
        headers: this.getHeaders(),
        body: JSON.stringify(body),
      });

      if (response.ok) {
        return await response.arrayBuffer();
      }

      const errorBody = await response.json().catch(() => ({}));

      // Check if it's a rate limit error
      if (isRateLimitError(response, errorBody) && attempt < RATE_LIMIT_CONFIG.maxRetries - 1) {
        const delay = Math.min(
          parseRateLimitDelay(response, errorBody) * Math.pow(1.5, attempt),
          RATE_LIMIT_CONFIG.maxDelayMs
        );

        // Notify about retry
        if (options.onRetry) {
          options.onRetry({
            attempt: attempt + 1,
            maxRetries: RATE_LIMIT_CONFIG.maxRetries,
            delayMs: delay,
            message: `Rate limited. Waiting ${Math.ceil(delay / 1000)}s before retry...`,
          });
        }

        await sleep(delay);
        continue;
      }

      lastError = errorBody.error?.message || `Audio generation error: ${response.status}`;
      break;
    }

    throw new Error(lastError);
  }

  /**
   * Routes a 3D object (.glb) generation request to the local sidecar if available;
   * callers fall back to procedural GLB synthesis when unavailable.
   * @param {string} prompt - Prompt.
   * @param {{ model?: ModelObject }} [options] - Options.
   * @returns {Promise<Uint8Array>}
   */
  async generate3DObject(prompt, options = {}) {
    const sidecar = (this.config.localSidecarEndpoint || DEFAULT_SIDECAR_URL).replace(/\/$/, '');
    const res = await fetch(`${sidecar}/v1/3d/generations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        model: options.model || this.config.taskModels?.['3d_objects'] || 'shap-e-small',
      }),
    });
    if (!res.ok) {
      throw new Error(`Local 3D generation unavailable (${res.status})`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 12) {
      throw new Error('Local 3D server returned an empty GLB payload');
    }
    return bytes;
  }

  /**
   * Routes an SFX generation request to the local sidecar if available.
   * @param {string} prompt - Prompt.
   * @param {{ durationSec?: any, model?: ModelObject }} [options] - Options.
   * @returns {Promise<Uint8Array>}
   */
  async generateSfx(prompt, options = {}) {
    const sidecar = (this.config.localSidecarEndpoint || DEFAULT_SIDECAR_URL).replace(/\/$/, '');
    const res = await fetch(`${sidecar}/v1/audio/sfx`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        duration: options.durationSec ?? 0.5,
        model: options.model || this.config.taskModels?.sfx || 'audiogen-small',
      }),
    });
    if (!res.ok) {
      throw new Error(`Local SFX endpoint unavailable (${res.status})`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 44) {
      throw new Error('Local SFX server returned an empty audio payload');
    }
    return bytes;
  }

  /**
   * Routes a BGM music generation request to the local sidecar if available.
   * @param {string} prompt - Prompt.
   * @param {{ durationSec?: any, model?: ModelObject }} [options] - Options.
   * @returns {Promise<Uint8Array>}
   */
  async generateMusic(prompt, options = {}) {
    const sidecar = (this.config.localSidecarEndpoint || DEFAULT_SIDECAR_URL).replace(/\/$/, '');
    const res = await fetch(`${sidecar}/v1/audio/music`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        prompt,
        duration: options.durationSec ?? 8,
        model: options.model || this.config.taskModels?.music || 'musicgen-small',
      }),
    });
    if (!res.ok) {
      throw new Error(`Local music endpoint unavailable (${res.status})`);
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.byteLength < 44) {
      throw new Error('Local music server returned an empty audio payload');
    }
    return bytes;
  }
}

// Export singleton instance
export const aiService = new AIService();
export default aiService;
