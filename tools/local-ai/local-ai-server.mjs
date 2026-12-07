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
} from '../../packages/editor/src/ai-generator/services/model-catalog.js';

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

export class LocalRamGuard {
  constructor(maxRamGB = 16) {
    this.maxRamGB = Math.max(4, Number(maxRamGB) || 16);
    this.activeModel = null; // { id, runtime, ramGB, loadedAt }
  }

  canFit(modelId) {
    const entry = getModelById(modelId);
    const needed = entry?.ramGB ?? 3.5;
    const headroom =
      this.maxRamGB <= 8
        ? 3.5
        : this.maxRamGB <= 16
          ? Math.min(6.5, this.maxRamGB - 6.0)
          : Math.max(8.0, this.maxRamGB - 6.0);
    return needed <= headroom;
  }

  needsSwap(modelId) {
    if (!this.activeModel || this.activeModel.id === modelId) return false;
    const entry = getModelById(modelId);
    const nextRam = entry?.ramGB ?? 3.5;
    const headroom =
      this.maxRamGB <= 8
        ? 3.5
        : this.maxRamGB <= 16
          ? Math.min(6.5, this.maxRamGB - 6.0)
          : Math.max(8.0, this.maxRamGB - 6.0);
    return this.activeModel.ramGB + nextRam > headroom;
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
  fs.writeFileSync(path.join(modelsDir, 'installed.json'), `${JSON.stringify(manifest, null, 2)}\n`);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, status, payload) {
  res.writeHead(status, {
    'Content-Type': 'application/json',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
  });
  res.end(JSON.stringify(payload));
}

export function createLocalAiServer(options = {}) {
  const totalSystemRamGB = Math.round((os.totalmem() / 1024 ** 3) * 10) / 10;
  const maxRamGB = options.maxRamGB ?? Math.min(16, Math.max(4, Math.floor(totalSystemRamGB || 16)));
  const modelsDir = options.modelsDir || DEFAULT_MODELS_DIR;
  const ollamaUrl = (options.ollamaUrl || DEFAULT_OLLAMA_URL).replace(/\/$/, '');
  const sdUrl = (options.sdUrl || process.env.LOCAL_SD_URL || '').replace(/\/$/, '');
  const ttsUrl = (options.ttsUrl || process.env.LOCAL_TTS_URL || '').replace(/\/$/, '');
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
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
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
        const models = MODEL_CATALOG.map(m => ({
          ...m,
          installed:
            m.provider === 'builtin' ||
            (m.provider === 'ollama' && ollamaTags.has(m.id)) ||
            Boolean(manifest.sidecarModels?.[m.id]?.installed),
          fitsBudget: ramGuard.canFit(m.id),
        }));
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

        // Register sidecar model pack locally in ~/.pixospritz/models
        const manifest = readLocalManifest(modelsDir);
        manifest.sidecarModels = manifest.sidecarModels || {};
        manifest.sidecarModels[modelId] = {
          installed: true,
          installedAt: new Date().toISOString(),
          ramGB: entry?.ramGB ?? 2.0,
        };
        writeLocalManifest(modelsDir, manifest);
        sendJson(res, 200, {
          ok: true,
          modelId,
          runtime: 'sidecar',
          installed: true,
          note: entry?.endpointHint || 'Registered in local sidecar manifest',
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
          'Access-Control-Allow-Origin': '*',
        });
        res.end(text);
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/images/generations') {
        const body = await readJsonBody(req);
        if (!sdUrl) {
          sendJson(res, 503, {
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
          'Access-Control-Allow-Origin': '*',
        });
        res.end(data);
        return;
      }

      if (req.method === 'POST' && urlPath === '/v1/3d/generations') {
        const body = await readJsonBody(req);
        if (!mesh3dUrl) {
          sendJson(res, 503, {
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
          'Access-Control-Allow-Origin': '*',
        });
        res.end(buf);
        return;
      }

      if (
        req.method === 'POST' &&
        (urlPath === '/v1/audio/speech' ||
          urlPath === '/v1/audio/sfx' ||
          urlPath === '/v1/audio/music')
      ) {
        const body = await readJsonBody(req);
        if (!ttsUrl) {
          sendJson(res, 503, {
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
          'Access-Control-Allow-Origin': '*',
        });
        res.end(buf);
        return;
      }

      sendJson(res, 404, { ok: false, error: `Unknown route: ${urlPath}` });
    } catch (err) {
      sendJson(res, 500, { ok: false, error: err?.message || String(err) });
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
