#!/usr/bin/env node
/**
 * PixoSpritz Local AI Sidecar Server & <=16GB RAM Specialist Router
 *
 * Lightweight, zero-dependency Node.js (>=20) local server + CLI that coordinates
 * small-purposed offline models (Ollama for text/story/code/level/config, plus
 * optional local SD / Piper TTS / AudioGen / MusicGen / TripoSR backends) with
 * strict <=16 GB RAM budget enforcement and automatic model unloading.
 */

import http from 'node:http';
import os from 'node:os';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import {
  MODEL_CATALOG,
  getModelById,
  recommendSpecialistSuite,
} from '../../packages/editor/src/tools/ai-generator/services/modelCatalog.js';

const DEFAULT_PORT = 11435;
const DEFAULT_OLLAMA_URL = process.env.OLLAMA_HOST || 'http://localhost:11434';
const DEFAULT_MODELS_DIR = path.join(os.homedir(), '.pixospritz', 'models');

function cmdExists(bin) {
  try {
    execFileSync(process.platform === 'win32' ? 'where' : 'which', [bin], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

const MAX_JSON_BODY_BYTES = 2 * 1024 * 1024; // 2 MB

export class LocalRamGuard {
  constructor(maxRamGB = 16) {
    this.maxRamGB = Math.max(4, Number(maxRamGB) || 16);
    this.activeModel = null; // { id, runtime, ramGB, loadedAt }
  }

  getHeadroomGB() {
    if (this.maxRamGB <= 8) return 3.5;
    if (this.maxRamGB <= 16) return Math.max(3.5, Math.min(8.5, this.maxRamGB - 5.5));
    return Math.max(8.5, this.maxRamGB - 6.0);
  }

  canFit(modelId) {
    const entry = getModelById(modelId);
    const needed = entry?.ramGB ?? 3.5;
    return needed <= this.getHeadroomGB();
  }

  needsSwap(modelId) {
    if (!this.activeModel || this.activeModel.id === modelId) return false;
    const entry = getModelById(modelId);
    const nextRam = entry?.ramGB ?? 3.5;
    return this.activeModel.ramGB + nextRam > this.getHeadroomGB();
  }

  markActive(modelId, runtime = 'ollama') {
    const entry = getModelById(modelId);
    this.activeModel = {
      id: modelId,
      runtime,
      ramGB: entry?.ramGB ?? 3.5,
      loadedAt: Date.now(),
    };
    return this.activeModel;
  }

  clear() {
    const prev = this.activeModel;
    this.activeModel = null;
    return prev;
  }
}

function readLocalManifest(modelsDir) {
  const mf = path.join(modelsDir, 'installed.json');
  try {
    if (fs.existsSync(mf)) {
      return JSON.parse(fs.readFileSync(mf, 'utf8'));
    }
  } catch {
    // ignore corrupt manifest
  }
  return { sidecarModels: {} };
}

function writeLocalManifest(modelsDir, manifest) {
  fs.mkdirSync(modelsDir, { recursive: true });
  fs.writeFileSync(
    path.join(modelsDir, 'installed.json'),
    `${JSON.stringify(manifest, null, 2)}\n`
  );
}

function readJsonBody(req, maxBytes = MAX_JSON_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', c => {
      if (aborted) return;
      total += c.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error(`Request body exceeds ${maxBytes} bytes limit.`);
        err.statusCode = 413;
        reject(err);
        return;
      }
      chunks.push(c);
    });
    req.on('end', () => {
      if (aborted) return;
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        err.statusCode = 400;
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function resolveAllowedCorsOrigin(req) {
  const origin = req?.headers?.origin;
  if (!origin || typeof origin !== 'string') return null;
  const extra = (process.env.LOCAL_AI_ALLOWED_ORIGIN || '').trim();
  if (extra && origin === extra) return origin;
  if (origin === 'tauri://localhost') return origin;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return origin;
  return null;
}

function buildCorsHeaders(req) {
  const allowed = resolveAllowedCorsOrigin(req);
  if (!allowed) return {};
  return {
    'Access-Control-Allow-Origin': allowed,
    Vary: 'Origin',
  };
}

function sendJson(res, status, payload, req = null) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    ...buildCorsHeaders(req),
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
}

export function createLocalAiServer(options = {}) {
  const totalSystemRamGB = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const maxRamGB =
    options.maxRamGB ?? Math.min(16, Math.max(4, Math.floor(totalSystemRamGB || 16)));
  const modelsDir = options.modelsDir || DEFAULT_MODELS_DIR;
  const ollamaUrl = (options.ollamaUrl || DEFAULT_OLLAMA_URL).replace(/\/$/, '');
  const sdUrl = (options.sdUrl || process.env.LOCAL_SD_URL || '').replace(/\/$/, '');
  const ttsUrl = (options.ttsUrl || process.env.LOCAL_TTS_URL || '').replace(/\/$/, '');
  const sfxUrl = (options.sfxUrl || process.env.LOCAL_SFX_URL || '').replace(/\/$/, '');
  const musicUrl = (options.musicUrl || process.env.LOCAL_MUSIC_URL || '').replace(/\/$/, '');
  const mesh3dUrl = (options.mesh3dUrl || process.env.LOCAL_3D_URL || '').replace(/\/$/, '');
  const fetchImpl = options.fetchImpl || globalThis.fetch;

  const ramGuard = new LocalRamGuard(maxRamGB);

  async function unloadOllama(modelTag) {
    if (!modelTag || typeof fetchImpl !== 'function') return;
    try {
      await fetchImpl(`${ollamaUrl}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelTag, keep_alive: 0, prompt: '', stream: false }),
      });
    } catch {
      // Ollama may not be running
    }
  }

  async function ensureModelReady(modelId, runtime = 'ollama') {
    if (!ramGuard.canFit(modelId)) {
      const err = new Error(
        `Model "${modelId}" exceeds local RAM budget (${ramGuard.getHeadroomGB()} GB headroom of ${ramGuard.maxRamGB} GB).`
      );
      err.statusCode = 400;
      throw err;
    }
    if (ramGuard.needsSwap(modelId)) {
      const prev = ramGuard.clear();
      if (prev?.runtime === 'ollama') {
        await unloadOllama(prev.id);
      }
    }
    return ramGuard.markActive(modelId, runtime);
  }

  async function getInstalledOllamaTags() {
    if (typeof fetchImpl !== 'function') return [];
    try {
      const r = await fetchImpl(`${ollamaUrl}/api/tags`);
      if (!r.ok) return [];
      const data = await r.json().catch(() => ({}));
      return (data.models || []).map(m => m.name || m.model).filter(Boolean);
    } catch {
      return [];
    }
  }

  const requestHandler = async (req, res) => {
    const cors = buildCorsHeaders(req);
    const send = (status, payload) => sendJson(res, status, payload, req);
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        ...cors,
        'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization',
      });
      res.end();
      return;
    }

    const urlPath = (req.url || '/').split('?')[0];

    try {
      if (req.method === 'GET' && urlPath === '/health') {
        const ollamaTags = await getInstalledOllamaTags();
        sendJson(res, 200, {
          ok: true,
          systemRamGB: totalSystemRamGB,
          ramBudgetGB: ramGuard.maxRamGB,
          activeModel: ramGuard.activeModel,
          backends: {
            ollama: ollamaTags.length > 0 || cmdExists('ollama'),
            ollamaModels: ollamaTags,
            sdServer: Boolean(sdUrl),
            ttsServer: Boolean(ttsUrl),
            sfxServer: Boolean(sfxUrl),
            musicServer: Boolean(musicUrl),
            mesh3dServer: Boolean(mesh3dUrl),
            blender: cmdExists('blender'),
            python3: cmdExists('python3'),
          },
        });
        return;
      }

      if (req.method === 'GET' && urlPath === '/models') {
        const ollamaTags = new Set(await getInstalledOllamaTags());
        const manifest = readLocalManifest(modelsDir);
        const sidecarConfigured = m => {
          if (m.category === 'image' || m.id.includes('sd')) return Boolean(sdUrl);
          if (m.category === '3d' || m.id.includes('mesh') || m.id.includes('shap'))
            return Boolean(mesh3dUrl);
          if (m.id.includes('sfx') || m.id.includes('audiogen')) return Boolean(sfxUrl);
          if (m.id.includes('music')) return Boolean(musicUrl);
          if (m.category === 'audio' || m.id.includes('tts') || m.id.includes('piper'))
            return Boolean(ttsUrl);
          return false;
        };
        const models = MODEL_CATALOG.map(m => {
          const isConfigured =
            m.provider === 'builtin' || m.provider === 'ollama' || sidecarConfigured(m);
          return {
            ...m,
            installed:
              m.provider === 'builtin' ||
              (m.provider === 'ollama' && ollamaTags.has(m.id)) ||
              (isConfigured && Boolean(manifest.sidecarModels?.[m.id]?.installed)),
            configured: isConfigured,
            registered: Boolean(
              manifest.sidecarModels?.[m.id]?.registered ||
              manifest.sidecarModels?.[m.id]?.installed
            ),
            fitsBudget: ramGuard.canFit(m.id),
          };
        });
        sendJson(res, 200, {
          ok: true,
          ramBudgetGB: ramGuard.maxRamGB,
          activeModel: ramGuard.activeModel,
          suite16GB: recommendSpecialistSuite({ ramGB: ramGuard.maxRamGB }, ramGuard.maxRamGB),
          models,
        });
        return;
      }

      if (req.method === 'POST' && urlPath === '/models/unload') {
        const body = await readJsonBody(req).catch(() => ({}));
        const target = body.model || ramGuard.activeModel?.id;
        if (target) await unloadOllama(target);
        const cleared = ramGuard.clear();
        sendJson(res, 200, { ok: true, unloaded: cleared?.id || target || null });
        return;
      }

      if (req.method === 'POST' && urlPath === '/models/pull') {
        const body = await readJsonBody(req);
        const modelId = body.modelId || body.model;
        if (!modelId) {
          sendJson(res, 400, { ok: false, error: 'modelId is required' });
          return;
        }
        const entry = getModelById(modelId);
        if (entry?.provider === 'ollama' || (!entry && modelId.includes(':'))) {
          if (typeof fetchImpl !== 'function') {
            sendJson(res, 503, { ok: false, error: 'fetch unavailable' });
            return;
          }
          const pullRes = await fetchImpl(`${ollamaUrl}/api/pull`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name: modelId, stream: false }),
          });
          if (!pullRes.ok) {
            sendJson(res, 502, { ok: false, error: `Ollama pull returned ${pullRes.status}` });
            return;
          }
          sendJson(res, 200, { ok: true, modelId, runtime: 'ollama', installed: true });
          return;
        }

        // Register sidecar model configuration locally (honestly report installed only if configured)
        const manifest = readLocalManifest(modelsDir);
        manifest.sidecarModels = manifest.sidecarModels || {};
        const sidecarConfigured = Boolean(
          (entry?.category === 'image' && sdUrl) ||
          ((entry?.id?.includes('sfx') || entry?.id?.includes('audiogen')) && sfxUrl) ||
          (entry?.id?.includes('music') && musicUrl) ||
          (entry?.category === 'audio' && ttsUrl) ||
          (entry?.category === '3d' && mesh3dUrl)
        );
        manifest.sidecarModels[modelId] = {
          installed: false,
          registered: true,
          configured: sidecarConfigured,
          registeredAt: new Date().toISOString(),
          ramGB: entry?.ramGB ?? 2.0,
        };
        writeLocalManifest(modelsDir, manifest);
        sendJson(res, 200, {
          ok: true,
          modelId,
          runtime: 'sidecar',
          installed: false,
          configured: sidecarConfigured,
          registered: true,
          note: sidecarConfigured
            ? entry?.endpointHint || 'Sidecar endpoint configured; model ready via sidecar'
            : entry?.endpointHint ||
              'Registered in local sidecar manifest; configure the corresponding sidecar backend URL to activate.',
        });
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/chat/completions') {
        const body = await readJsonBody(req);
        const model = body.model || 'qwen2.5:3b';
        await ensureModelReady(model, 'ollama');
        if (typeof fetchImpl !== 'function') {
          sendJson(res, 503, { ok: false, error: 'Ollama fetch unavailable' });
          return;
        }
        const r = await fetchImpl(`${ollamaUrl}/v1/chat/completions`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ...body, model }),
        });
        const text = await r.text();
        res.writeHead(r.status, {
          'Content-Type': 'application/json',
          ...cors,
        });
        res.end(text);
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/images/generations') {
        const body = await readJsonBody(req);
        if (!sdUrl) {
          send(503, {
            ok: false,
            fallback: 'procedural',
            error: 'No LOCAL_SD_URL backend configured; use procedural-pixel or 3D Baker.',
          });
          return;
        }
        await ensureModelReady(body.model || 'sd15-pixelart', 'sidecar');
        const r = await fetchImpl(sdUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const data = await r.text();
        res.writeHead(r.status, {
          'Content-Type': 'application/json',
          ...cors,
        });
        res.end(data);
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/3d/generations') {
        const body = await readJsonBody(req);
        if (!mesh3dUrl) {
          send(503, {
            ok: false,
            fallback: 'procedural',
            error: 'No LOCAL_3D_URL backend configured; use procedural-glb fallback.',
          });
          return;
        }
        await ensureModelReady(body.model || 'shap-e-small', 'sidecar');
        const r = await fetchImpl(mesh3dUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const buf = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, {
          'Content-Type': r.headers.get('content-type') || 'model/gltf-binary',
          ...cors,
        });
        res.end(buf);
        return;
      }

      if (req.method === 'POST' && (urlPath === '/v1/audio/sfx' || urlPath === '/v1/audio/music')) {
        const sfxOrMusicUrl = urlPath === '/v1/audio/music' ? musicUrl : sfxUrl;
        if (!sfxOrMusicUrl) {
          send(503, {
            ok: false,
            fallback: 'procedural',
            error: `No ${urlPath === '/v1/audio/music' ? 'LOCAL_MUSIC_URL' : 'LOCAL_SFX_URL'} backend configured; use procedural WAV synthesizer.`,
          });
          return;
        }
        const body = await readJsonBody(req);
        await ensureModelReady(body.model || 'audio-gen', 'sidecar');
        const r = await fetchImpl(sfxOrMusicUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const buf = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, {
          'Content-Type': r.headers.get('content-type') || 'audio/wav',
          ...cors,
        });
        res.end(buf);
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/audio/speech') {
        const body = await readJsonBody(req);
        if (!ttsUrl) {
          send(503, {
            ok: false,
            fallback: 'procedural',
            error: 'No LOCAL_TTS_URL backend configured; use procedural WAV synthesizer.',
          });
          return;
        }
        await ensureModelReady(body.model || 'piper-voice', 'sidecar');
        const r = await fetchImpl(ttsUrl, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        });
        const buf = Buffer.from(await r.arrayBuffer());
        res.writeHead(r.status, {
          'Content-Type': r.headers.get('content-type') || 'audio/wav',
          ...cors,
        });
        res.end(buf);
        return;
      }

      send(404, { ok: false, error: `Unknown route: ${urlPath}` });
    } catch (err) {
      send(err?.statusCode || 500, { ok: false, error: err?.message || String(err) });
    }
  };

  const server = http.createServer(requestHandler);

  return { server, requestHandler, ramGuard, maxRamGB };
}

async function runCli(argv) {
  const args = argv.slice(2);
  const getArg = (flag, def = null) => {
    const idx = args.indexOf(flag);
    return idx >= 0 && args[idx + 1] ? args[idx + 1] : def;
  };
  const port = Number(getArg('--port', process.env.PORT || DEFAULT_PORT));
  const maxRamGB = Number(
    getArg('--max-ram-gb', Math.min(16, Math.max(4, Math.floor(os.totalmem() / 1024 ** 3))))
  );

  if (args.includes('--status') || args.includes('--list')) {
    const suite = recommendSpecialistSuite({ ramGB: maxRamGB }, maxRamGB);
    console.log(
      JSON.stringify(
        {
          systemRamGB: Math.round((os.totalmem() / 1024 ** 3) * 10) / 10,
          ramBudgetGB: suite.ramBudgetGB,
          peakActiveRamGB: suite.peakActiveRamGB,
          totalDiskGB: suite.totalDiskGB,
          ollamaInstalled: cmdExists('ollama'),
          blenderInstalled: cmdExists('blender'),
          catalogCount: MODEL_CATALOG.length,
          recommendedSuite: Object.fromEntries(
            Object.entries(suite.byTask).map(([k, v]) => [k, { id: v?.id, ramGB: v?.ramGB }])
          ),
        },
        null,
        2
      )
    );
    return;
  }

  const pullTag = getArg('--pull');
  if (pullTag) {
    console.log(`[local-ai] Pulling Ollama model ${pullTag}...`);
    execFileSync('ollama', ['pull', pullTag], { stdio: 'inherit' });
    return;
  }

  if (args.includes('--pull-suite')) {
    const suite = recommendSpecialistSuite({ ramGB: maxRamGB }, maxRamGB);
    const ollamaTags = Array.from(
      new Set(
        Object.values(suite.byTask)
          .filter(m => m && m.provider === 'ollama')
          .map(m => m.id)
      )
    );
    for (const tag of ollamaTags) {
      console.log(`[local-ai] Pulling specialist ${tag}...`);
      execFileSync('ollama', ['pull', tag], { stdio: 'inherit' });
    }
    console.log('[local-ai] 16GB specialist suite ready.');
    return;
  }

  const { server } = createLocalAiServer({ maxRamGB });
  server.listen(port, '127.0.0.1', () => {
    console.log(
      `[PixoSpritz Local AI Sidecar] listening on http://127.0.0.1:${port} (RAM budget <= ${maxRamGB} GB)`
    );
  });
}

const isDirectEntry =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));
if (isDirectEntry) {
  runCli(process.argv);
}
