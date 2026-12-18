/**
 * ---------------------------------------------------------------
 *         AI Generator - Local Model & <=16GB RAM Manager
 * ---------------------------------------------------------------
 * Manages downloading, listing, unloading, and routing small-purposed
 * local AI models across Ollama and the PixoSpritz Local AI Sidecar
 * so full-game orchestration stays comfortably inside <=16 GB RAM.
 */

import { MODEL_CATALOG, getModelById, getModelsForTask } from './modelCatalog.js';

export const DEFAULT_OLLAMA_URL = 'http://localhost:11434';
export const DEFAULT_SIDECAR_URL = 'http://localhost:11435';

/**
 * LocalModelManager class.
 */
export class LocalModelManager {
  /**
   * Creates a new LocalModelManager instance.
   * @param {{ ramBudgetGB?: any, autoUnload?: any }} [options] - Options.
   */
  constructor(options = {}) {
    this.ramBudgetGB = options.ramBudgetGB ?? 16;
    this.autoUnload = options.autoUnload ?? true;
    this.activeModel = null; // { id, runtime, ramGB }
  }

  /**
   * Sets ram budget.
   * @param {*} gb - Gb.
   */
  setRamBudget(gb) {
    this.ramBudgetGB = Math.max(4, Number(gb) || 16);
  }

  /**
   * Sets auto unload.
   * @param {boolean} enabled - Enabled.
   */
  setAutoUnload(enabled) {
    this.autoUnload = Boolean(enabled);
  }

  // ---- Ollama REST helpers ----

  /**
   * Lists ollama models.
   * @param {string} [baseUrl] - Base URL.
   * @returns {Promise<{ ok: boolean, models: Array<any>, error: string }|{ ok: boolean, models: any }>}
   */
  async listOllamaModels(baseUrl = DEFAULT_OLLAMA_URL) {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/tags`, { method: 'GET' });
      if (!res.ok) return { ok: false, models: [], error: `HTTP ${res.status}` };
      const data = await res.json().catch(() => ({}));
      const models = (data.models || []).map(m => ({
        name: m.name || m.model,
        sizeBytes: m.size || 0,
        modifiedAt: m.modified_at || null,
      }));
      return { ok: true, models };
    } catch (err) {
      return { ok: false, models: [], error: err?.message || 'Ollama unreachable' };
    }
  }

  /**
   * Lists running ollama models.
   * @param {string} [baseUrl] - Base URL.
   * @returns {Promise<{ ok: boolean, models: Array<any> }|{ ok: boolean, models: any }>}
   */
  async listRunningOllamaModels(baseUrl = DEFAULT_OLLAMA_URL) {
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/ps`, { method: 'GET' });
      if (!res.ok) return { ok: false, models: [] };
      const data = await res.json().catch(() => ({}));
      return {
        ok: true,
        models: (data.models || []).map(m => ({
          name: m.name || m.model,
          sizeVram: m.size_vram || 0,
          size: m.size || 0,
        })),
      };
    } catch {
      return { ok: false, models: [] };
    }
  }

  /**
   * Executes pull ollama model.
   * @param {*} modelTag - Model tag.
   * @param {Function} [onProgress] - On progress.
   * @param {string} [baseUrl] - Base URL.
   * @returns {Promise<{ ok: boolean, model: any }>}
   */
  async pullOllamaModel(modelTag, onProgress = null, baseUrl = DEFAULT_OLLAMA_URL) {
    const url = `${baseUrl.replace(/\/$/, '')}/api/pull`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelTag, stream: true }),
    });
    if (!res.ok) {
      throw new Error(`Ollama pull failed (${res.status})`);
    }
    if (!res.body || typeof res.body.getReader !== 'function') {
      const json = await res.json().catch(() => ({}));
      onProgress?.({ status: json.status || 'success', completed: 1, total: 1 });
      return { ok: true, model: modelTag };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split('\n');
      buf = lines.pop() || '';
      for (const line of lines) {
        if (!line.trim()) continue;
        try {
          const evt = JSON.parse(line);
          if (evt.error) throw new Error(evt.error);
          onProgress?.(evt);
        } catch (err) {
          if (err instanceof Error && !err.message.includes('JSON')) throw err;
        }
      }
    }
    return { ok: true, model: modelTag };
  }

  /**
   * Executes unload ollama model.
   * @param {*} modelTag - Model tag.
   * @param {string} [baseUrl] - Base URL.
   * @returns {Promise<{ ok: boolean }|{ ok: any }>}
   */
  async unloadOllamaModel(modelTag, baseUrl = DEFAULT_OLLAMA_URL) {
    if (!modelTag) return { ok: true };
    try {
      const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelTag, keep_alive: 0, prompt: '', stream: false }),
      });
      if (this.activeModel?.id === modelTag) this.activeModel = null;
      return { ok: res.ok };
    } catch {
      return { ok: false };
    }
  }

  /**
   * Deletes ollama model.
   * @param {*} modelTag - Model tag.
   * @param {string} [baseUrl] - Base URL.
   * @returns {Promise<{ ok: boolean }>}
   */
  async deleteOllamaModel(modelTag, baseUrl = DEFAULT_OLLAMA_URL) {
    const res = await fetch(`${baseUrl.replace(/\/$/, '')}/api/delete`, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: modelTag }),
    });
    if (!res.ok) throw new Error(`Failed to delete ${modelTag}: HTTP ${res.status}`);
    if (this.activeModel?.id === modelTag) this.activeModel = null;
    return { ok: true };
  }

  // ---- Local AI Sidecar helpers ----

  /**
   * Checks sidecar health.
   * @param {string} [sidecarUrl] - Sidecar URL.
   * @returns {Promise<{ ok: boolean, error: string }|{ ok: boolean }>}
   */
  async checkSidecarHealth(sidecarUrl = DEFAULT_SIDECAR_URL) {
    try {
      const res = await fetch(`${sidecarUrl.replace(/\/$/, '')}/health`, { method: 'GET' });
      if (!res.ok) return { ok: false, error: `HTTP ${res.status}` };
      const data = await res.json();
      return { ok: true, ...data };
    } catch (err) {
      return { ok: false, error: err?.message || 'Sidecar not running' };
    }
  }

  /**
   * Lists sidecar models.
   * @param {string} [sidecarUrl] - Sidecar URL.
   * @returns {Promise<{ ok: boolean, models: Array<any> }>}
   */
  async listSidecarModels(sidecarUrl = DEFAULT_SIDECAR_URL) {
    try {
      const res = await fetch(`${sidecarUrl.replace(/\/$/, '')}/models`, { method: 'GET' });
      if (!res.ok) return { ok: false, models: [] };
      const data = await res.json();
      return { ok: true, models: data.models || [] };
    } catch {
      return { ok: false, models: [] };
    }
  }

  /**
   * Executes pull sidecar model.
   * @param {string} modelId - Model ID.
   * @param {Function} [onProgress] - On progress.
   * @param {string} [sidecarUrl] - Sidecar URL.
   * @returns {Promise<*>}
   */
  async pullSidecarModel(modelId, onProgress = null, sidecarUrl = DEFAULT_SIDECAR_URL) {
    const res = await fetch(`${sidecarUrl.replace(/\/$/, '')}/models/pull`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ modelId }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.error || `Sidecar pull failed (${res.status})`);
    }
    const data = await res.json().catch(() => ({ ok: true }));
    onProgress?.({ status: 'ready', completed: 1, total: 1 });
    return data;
  }

  /**
   * Executes unload sidecar model.
   * @param {string} [sidecarUrl] - Sidecar URL.
   * @returns {Promise<{ ok: any }|{ ok: boolean }>}
   */
  async unloadSidecarModel(sidecarUrl = DEFAULT_SIDECAR_URL) {
    try {
      const res = await fetch(`${sidecarUrl.replace(/\/$/, '')}/models/unload`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (this.activeModel?.runtime === 'sidecar') this.activeModel = null;
      return { ok: res.ok };
    } catch {
      return { ok: false };
    }
  }

  // ---- Routing & <=16GB RAM Swapping ----

  /**
   * Selects the best available model for `task` given user overrides, installed
   * Ollama/Sidecar models, and `ramBudgetGB`.
   * @param {*} task - Task.
   * @param {{ installedOllama?: Array, installedSidecar?: Array, ramBudgetGB?: any, overrides?: any }} [options] - Options object.
   * @returns {{ model: any, runtime: string, ramGB: number, fallback: boolean }}
   */
  selectModelForTask(
    task,
    {
      installedOllama = [],
      installedSidecar = [],
      ramBudgetGB = this.ramBudgetGB,
      overrides = {},
    } = {}
  ) {
    const budget = Number(ramBudgetGB) || 16;
    const singleCap =
      budget <= 8 ? 3.5 : budget <= 16 ? Math.min(6.5, budget - 6.0) : Math.max(8.0, budget - 6.0);

    if (overrides && overrides[task]) {
      const entry = getModelById(overrides[task]);
      return {
        model: overrides[task],
        runtime: entry?.provider === 'builtin' ? 'builtin' : entry?.provider || 'ollama',
        ramGB: entry?.ramGB ?? 4,
        fallback: false,
      };
    }

    const candidates = getModelsForTask(task, singleCap);
    const ollamaSet = new Set(installedOllama.map(m => (typeof m === 'string' ? m : m.name)));
    const sidecarSet = new Set(installedSidecar.filter(m => m.installed).map(m => m.id));

    // 1. Prefer an installed specialist model
    for (const c of candidates) {
      if (c.provider === 'ollama' && ollamaSet.has(c.id)) {
        return { model: c.id, runtime: 'ollama', ramGB: c.ramGB ?? 3, fallback: false };
      }
      if (
        (c.provider === 'local-sd' ||
          c.provider === 'local-tts' ||
          c.provider === 'local-sidecar') &&
        sidecarSet.has(c.id)
      ) {
        return { model: c.id, runtime: 'sidecar', ramGB: c.ramGB ?? 2, fallback: false };
      }
    }

    // 2. Any installed Ollama model can fulfill text tasks
    const textDomain = candidates.some(c => c.modality === 'text');
    if (textDomain && installedOllama.length > 0) {
      const first =
        typeof installedOllama[0] === 'string' ? installedOllama[0] : installedOllama[0].name;
      const meta = getModelById(first);
      return { model: first, runtime: 'ollama', ramGB: meta?.ramGB ?? 4, fallback: true };
    }

    // 3. Built-in procedural fallback for 2D/3D/audio tasks
    const builtin =
      candidates.find(c => c.provider === 'builtin') ||
      MODEL_CATALOG.find(m => m.provider === 'builtin' && m.tasks?.includes(task));
    if (builtin) {
      return { model: builtin.id, runtime: 'builtin', ramGB: 0, fallback: true };
    }

    // 4. Default recommended catalog tag
    const rec = candidates[0] || MODEL_CATALOG[0];
    return {
      model: rec.id,
      runtime: rec.provider === 'ollama' ? 'ollama' : 'sidecar',
      ramGB: rec.ramGB ?? 3,
      fallback: true,
    };
  }

  /**
   * Unloads the previously active model when switching specialists so active
   * model memory never exceeds `ramBudgetGB`.
   * @param {string} nextModelId - Next model ID.
   * @param {string} [nextRuntime] - Next runtime.
   * @param {{ ollamaUrl?: string, sidecarUrl?: string }} [options] - Options object.
   * @returns {Promise<*>}
   */
  async prepareForModel(
    nextModelId,
    nextRuntime = 'ollama',
    { ollamaUrl = DEFAULT_OLLAMA_URL, sidecarUrl = DEFAULT_SIDECAR_URL } = {}
  ) {
    const entry = getModelById(nextModelId);
    const nextRam = entry?.ramGB ?? 4;

    if (
      this.autoUnload &&
      this.activeModel &&
      this.activeModel.id !== nextModelId &&
      this.activeModel.ramGB + nextRam > Math.max(4, this.ramBudgetGB - 4)
    ) {
      if (this.activeModel.runtime === 'ollama') {
        await this.unloadOllamaModel(this.activeModel.id, ollamaUrl);
      } else if (this.activeModel.runtime === 'sidecar') {
        await this.unloadSidecarModel(sidecarUrl);
      }
    }

    this.activeModel = { id: nextModelId, runtime: nextRuntime, ramGB: nextRam };
    return this.activeModel;
  }
}

export const localModelManager = new LocalModelManager();
export default localModelManager;
