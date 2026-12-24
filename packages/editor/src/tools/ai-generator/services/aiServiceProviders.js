/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * AI provider constants, rate-limit utilities, and transport implementations.
 */

import { localModelManager, DEFAULT_SIDECAR_URL } from './localModelManager.js';

export const AI_PROVIDERS = {
  OLLAMA: 'ollama',
  LLAMACPP: 'llamacpp',
  LMSTUDIO: 'lmstudio',
  OPENAI: 'openai',
  ANTHROPIC: 'anthropic',
  GOOGLE: 'google',
  CUSTOM: 'custom',
};

/**
 * Provider metadata driving the UI: grouping, key requirements,
 * default endpoints, and health-check paths.
 */
export const PROVIDER_META = {
  [AI_PROVIDERS.OLLAMA]: {
    label: 'Ollama (local)',
    group: 'local',
    requiresKey: false,
    defaultEndpoint: 'http://localhost:11434',
    chatPath: '/v1/chat/completions',
    healthPath: '/api/tags',
    description:
      'Local models via Ollama. No account, no API key. Install from ollama.com, then `ollama pull <model>`.',
  },
  [AI_PROVIDERS.LLAMACPP]: {
    label: 'llama.cpp server (local)',
    group: 'local',
    requiresKey: false,
    defaultEndpoint: 'http://localhost:8080',
    chatPath: '/v1/chat/completions',
    healthPath: '/v1/models',
    description: 'Local models via a llama.cpp server (--server). No account, no API key.',
  },
  [AI_PROVIDERS.LMSTUDIO]: {
    label: 'LM Studio (local)',
    group: 'local',
    requiresKey: false,
    defaultEndpoint: 'http://localhost:1234',
    chatPath: '/v1/chat/completions',
    healthPath: '/v1/models',
    description:
      'Local models via LM Studio with its local server enabled. No account, no API key.',
  },
  [AI_PROVIDERS.OPENAI]: {
    label: 'OpenAI (cloud)',
    group: 'cloud',
    requiresKey: true,
    description: 'Requires your own OpenAI API key and account. Billed by OpenAI.',
  },
  [AI_PROVIDERS.ANTHROPIC]: {
    label: 'Anthropic (cloud)',
    group: 'cloud',
    requiresKey: true,
    description: 'Requires your own Anthropic API key and account. Billed by Anthropic.',
  },
  [AI_PROVIDERS.GOOGLE]: {
    label: 'Google Gemini (cloud)',
    group: 'cloud',
    requiresKey: true,
    description: 'Requires your own Google API key and account. Billed by Google.',
  },
  [AI_PROVIDERS.CUSTOM]: {
    label: 'Custom endpoint',
    group: 'advanced',
    requiresKey: false,
    description: 'Any OpenAI-compatible endpoint (e.g. a proxy server).',
  },
};

// API endpoints for each provider
export const ENDPOINTS = {
  [AI_PROVIDERS.OPENAI]: {
    chat: 'https://api.openai.com/v1/chat/completions',
    image: 'https://api.openai.com/v1/images/generations',
    audio: 'https://api.openai.com/v1/audio/speech',
  },
  [AI_PROVIDERS.ANTHROPIC]: {
    chat: 'https://api.anthropic.com/v1/messages',
  },
  [AI_PROVIDERS.GOOGLE]: {
    chat: 'https://generativelanguage.googleapis.com/v1beta/models',
  },
};

// Default models for each provider.
// Local providers default to the hardware-recommended model; the UI
// overrides these per the model catalog.
export const DEFAULT_MODELS = {
  [AI_PROVIDERS.OLLAMA]: {
    chat: 'llama3.1:8b',
    image: null, // local image needs an SD-compatible endpoint (see localImageEndpoint)
    audio: null, // local audio needs a TTS endpoint (see localAudioEndpoint)
  },
  [AI_PROVIDERS.LLAMACPP]: {
    chat: 'default',
    image: null,
    audio: null,
  },
  [AI_PROVIDERS.LMSTUDIO]: {
    chat: 'default',
    image: null,
    audio: null,
  },
  [AI_PROVIDERS.OPENAI]: {
    chat: 'gpt-4o',
    image: 'dall-e-3',
    audio: 'tts-1',
  },
  [AI_PROVIDERS.ANTHROPIC]: {
    chat: 'claude-3-5-sonnet-20241022',
  },
  [AI_PROVIDERS.GOOGLE]: {
    chat: 'gemini-2.5-flash',
  },
};

// Rate limit configuration
export const RATE_LIMIT_CONFIG = {
  maxRetries: 5,
  baseDelayMs: 60000, // 1 minute base delay for rate limits
  maxDelayMs: 300000, // 5 minutes max delay
};

/**
 * Sleep for a given number of milliseconds
 * @param {number} ms - Milliseconds to sleep
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * Parse rate limit retry delay from error message or headers
 * @param {Response} response - Fetch response
 * @param {object} errorBody - Parsed error body
 * @returns {number} - Delay in milliseconds
 */
export function parseRateLimitDelay(response, errorBody) {
  // Check for Retry-After header
  const retryAfter = response.headers.get('Retry-After');
  if (retryAfter) {
    const seconds = parseInt(retryAfter, 10);
    if (!isNaN(seconds)) {
      return seconds * 1000;
    }
  }

  // Try to extract from error message (e.g., "Please retry after X seconds")
  const message = errorBody?.error?.message || '';
  const match = message.match(/retry after (\d+)/i);
  if (match) {
    return parseInt(match[1], 10) * 1000;
  }

  // Default to base delay
  return RATE_LIMIT_CONFIG.baseDelayMs;
}

/**
 * Check if an error is a rate limit error
 * @param {Response} response - Fetch response
 * @param {object} errorBody - Parsed error body
 * @returns {boolean}
 */
export function isRateLimitError(response, errorBody) {
  if (response.status === 429) return true;
  const message = errorBody?.error?.message || '';
  return message.toLowerCase().includes('rate limit');
}

/**
 * Local chat completion via an OpenAI-compatible endpoint
 * (Ollama /v1, llama.cpp server /v1, LM Studio /v1).
 * @param {string} prompt - Prompt.
 * @param {*} systemPrompt - System prompt.
 * @param {Record<string, any>} schema - Schema.
 * @param {{ model?: ModelObject, task?: any, temperature?: any, maxTokens?: any }} [options] - Options.
 * @returns {Promise<Record<string, any>|string>}
 */
export async function localChatCompletion(service, prompt, systemPrompt, schema, options = {}) {
  const meta = PROVIDER_META[service.config.provider];
  const base = service.getLocalBaseUrl();
  const url = base + meta.chatPath;

  localModelManager.setRamBudget(service.config.ramBudgetGB ?? 16);
  localModelManager.setAutoUnload(service.config.autoUnloadModels !== false);

  let chosenModel = options.model || null;
  if (!chosenModel && options.task) {
    const override = service.config.taskModels?.[options.task];
    if (override) {
      chosenModel = override;
    } else {
      const picked = localModelManager.selectModelForTask(options.task, {
        ramBudgetGB: service.config.ramBudgetGB ?? 16,
        overrides: service.config.taskModels,
      });
      if (picked && picked.runtime === 'ollama') {
        chosenModel = picked.model;
      }
    }
  }
  chosenModel = chosenModel || service.config.models.chat || 'default';

  if (
    service.config.provider === AI_PROVIDERS.OLLAMA &&
    service.config.autoUnloadModels !== false
  ) {
    await localModelManager
      .prepareForModel(chosenModel, 'ollama', {
        ollamaUrl: base,
        sidecarUrl: service.config.localSidecarEndpoint || DEFAULT_SIDECAR_URL,
      })
      .catch(() => {});
  }

  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  const body = {
    model: chosenModel,
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 4096,
    stream: false,
  };

  // Best-effort structured output: many local servers honor json_object.
  if (schema) {
    body.response_format = { type: 'json_object' };
    messages[messages.length - 1].content +=
      `\n\nRespond with JSON matching this schema:\n${JSON.stringify(schema)}`;
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(
      `Cannot reach the local model server at ${url}. ` +
        `Start it first (${meta.label}: ${meta.description})`
    );
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error?.message || `${meta.label} error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content ?? data.message?.content ?? '';

  if (schema && content) {
    try {
      const jsonMatch = typeof content === 'string' ? content.match(/\{[\s\S]*\}/) : null;
      return jsonMatch ? JSON.parse(jsonMatch[0]) : content;
    } catch {
      return content;
    }
  }
  return content;
}

/**
 * OpenAI Chat Completion
 * @param {string} prompt - Prompt.
 * @param {*} systemPrompt - System prompt.
 * @param {Record<string, any>} schema - Schema.
 * @param {{ model?: ModelObject, temperature?: any, maxTokens?: any }} options - Options.
 * @returns {Promise<Record<string, any>>}
 */
export async function openAIChatCompletion(service, prompt, systemPrompt, schema, options) {
  const messages = [];

  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  const body = {
    model: options.model || service.config.models.chat,
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 4096,
  };

  // Add structured output if schema provided
  if (schema) {
    const canUseStrictSchema =
      schema.type === 'object' && schema.properties && schema.additionalProperties === false;
    body.response_format = canUseStrictSchema
      ? {
          type: 'json_schema',
          json_schema: {
            name: schema.name || 'response',
            strict: true,
            schema,
          },
        }
      : { type: 'json_object' };
  }

  let response;
  try {
    response = await fetch(ENDPOINTS[AI_PROVIDERS.OPENAI].chat, {
      method: 'POST',
      headers: service.getHeaders(),
      body: JSON.stringify(body),
    });
  } catch (err) {
    // CORS or network error
    if (err.message?.includes('Failed to fetch') || err.name === 'TypeError') {
      throw new Error(
        'Unable to reach OpenAI API. This is likely due to CORS restrictions. ' +
          'Direct browser calls to OpenAI are blocked. Please use the "Custom" provider ' +
          'with a proxy server, or run the editor from a server that proxies API requests.'
      );
    }
    throw err;
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error?.message || `OpenAI API error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.choices[0]?.message?.content;

  // Parse JSON if structured output was requested
  if (schema && content) {
    try {
      return JSON.parse(content);
    } catch {
      // Failed to parse as JSON, return raw content
      return content;
    }
  }

  return content;
}

/**
 * Anthropic Chat Completion
 * @param {string} prompt - Prompt.
 * @param {*} systemPrompt - System prompt.
 * @param {Record<string, any>} schema - Schema.
 * @param {{ model?: ModelObject, maxTokens?: any }} options - Options.
 * @returns {Promise<Record<string, any>>}
 */
export async function anthropicChatCompletion(service, prompt, systemPrompt, schema, options) {
  const messages = [{ role: 'user', content: prompt }];

  const body = {
    model: options.model || service.config.models.chat || 'claude-3-5-sonnet-20241022',
    max_tokens: options.maxTokens ?? 4096,
    messages,
  };

  if (systemPrompt) {
    body.system = systemPrompt;
  }

  // For structured output with Anthropic, include schema in system prompt
  if (schema) {
    const schemaPrompt = `\n\nYou must respond with valid JSON matching this schema:\n${JSON.stringify(schema, null, 2)}`;
    body.system = (body.system || '') + schemaPrompt;
  }

  const response = await fetch(ENDPOINTS[AI_PROVIDERS.ANTHROPIC].chat, {
    method: 'POST',
    headers: service.getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error?.message || `Anthropic API error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.content[0]?.text;

  // Parse JSON if structured output was requested
  if (schema && content) {
    try {
      // Extract JSON from the response (Anthropic may wrap it in text)
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Failed to parse as JSON
    }
  }

  return content;
}

/**
 * Google Chat Completion (Gemini)
 * @param {string} prompt - Prompt.
 * @param {*} systemPrompt - System prompt.
 * @param {Record<string, any>} schema - Schema.
 * @param {{ model?: ModelObject, temperature?: any, maxTokens?: any }} options - Options.
 * @returns {Promise<Record<string, any>>}
 */
export async function googleChatCompletion(service, prompt, systemPrompt, schema, options) {
  const model = options.model || service.config.models.chat || 'gemini-2.5-flash';
  const url = `${ENDPOINTS[AI_PROVIDERS.GOOGLE].chat}/${model}:generateContent?key=${service.config.apiKey}`;

  const parts = [];
  if (systemPrompt) {
    parts.push({ text: systemPrompt });
  }
  parts.push({ text: prompt });

  if (schema) {
    parts.push({
      text: `\n\nRespond with valid JSON matching this schema:\n${JSON.stringify(schema, null, 2)}`,
    });
  }

  const body = {
    contents: [{ parts }],
    generationConfig: {
      temperature: options.temperature ?? 0.7,
      maxOutputTokens: options.maxTokens ?? 4096,
    },
  };

  const response = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error?.message || `Google API error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.candidates[0]?.content?.parts[0]?.text;

  if (schema && content) {
    try {
      const jsonMatch = content.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        return JSON.parse(jsonMatch[0]);
      }
    } catch {
      // Failed to parse as JSON
    }
  }

  return content;
}

/**
 * Custom endpoint chat completion
 * @param {string} prompt - Prompt.
 * @param {*} systemPrompt - System prompt.
 * @param {Record<string, any>} schema - Schema.
 * @param {{ model?: ModelObject, temperature?: any, maxTokens?: any }} options - Options.
 * @returns {Promise<Record<string, any>>}
 */
export async function customChatCompletion(service, prompt, systemPrompt, schema, options) {
  if (!service.config.customEndpoint) {
    throw new Error('Custom endpoint not configured');
  }

  // Use OpenAI-compatible format for custom endpoints
  const messages = [];
  if (systemPrompt) {
    messages.push({ role: 'system', content: systemPrompt });
  }
  messages.push({ role: 'user', content: prompt });

  const body = {
    model: options.model || 'default',
    messages,
    temperature: options.temperature ?? 0.7,
    max_tokens: options.maxTokens ?? 4096,
  };

  if (schema) {
    body.response_format = { type: 'json_object' };
    messages[messages.length - 1].content +=
      `\n\nRespond with JSON matching: ${JSON.stringify(schema)}`;
  }

  const response = await fetch(service.config.customEndpoint, {
    method: 'POST',
    headers: service.getHeaders(),
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.error?.message || `API error: ${response.status}`);
  }

  const data = await response.json();
  const content = data.choices?.[0]?.message?.content || data.content || data.response;

  if (schema && content) {
    try {
      return typeof content === 'string' ? JSON.parse(content) : content;
    } catch {
      // Failed to parse as JSON
    }
  }

  return content;
}

/**
 * Image generation against a user-configured local endpoint.
 * Accepts OpenAI-style `{ data: [{ b64_json | url }] }` responses.
 * @param {*} endpoint - Endpoint.
 * @param {string} prompt - Prompt.
 * @param {{ size?: string, model?: ModelObject }} [options] - Options.
 * @returns {Promise<*>}
 */
export async function localGenerateImage(service, endpoint, prompt, options = {}) {
  const body = {
    prompt,
    n: 1,
    size: options.size || '1024x1024',
    ...(options.model ? { model: options.model } : {}),
  };
  let response;
  try {
    response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch (err) {
    throw new Error(
      `Cannot reach the local image endpoint at ${endpoint}. ${err?.message ?? ''}`.trim()
    );
  }
  if (!response.ok) {
    throw new Error(`Local image generation failed: ${response.status}`);
  }
  const data = await response.json().catch(() => ({}));
  const item = data.data?.[0];
  if (item?.b64_json) return item.b64_json;
  if (item?.url) {
    // Fetch remote URL and convert to base64 so callers keep one contract
    const img = await fetch(item.url);
    const buf = await img.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const CHUNK = 0x8000;
    const parts = [];
    for (let i = 0; i < bytes.length; i += CHUNK) {
      parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + CHUNK)));
    }
    return btoa(parts.join(''));
  }
  throw new Error('Local image endpoint returned an unexpected response shape.');
}
