/**
 * ---------------------------------------------------------------
 *            AI Generator - Setup Panel
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Local-first provider setup: choose a local model server
 * (Ollama / llama.cpp / LM Studio — no key, no account) or opt
 * in to a cloud provider with your own key. Shows hardware tier,
 * recommended models, and project-context controls.
 */

import { useState, useEffect, useCallback } from 'react';
import PropTypes from 'prop-types';
import { Button, Input, SelectPicker, Message, Toggle, Divider } from '@pixospritz/ui/studio';
import {
  aiService,
  AI_PROVIDERS,
  PROVIDER_META,
  profileHardware,
  recommendModels,
  recommendSpecialistSuite,
  MODEL_CATALOG,
  TASK_DOMAINS,
  localModelManager,
  DEFAULT_OLLAMA_URL,
  DEFAULT_SIDECAR_URL,
} from './services/index.js';

const DEFAULT_RAM_BUDGET_GB = 16;
const MODEL_MODALITIES = ['text', 'image', 'audio'];
const LOCAL_PROVIDERS = [AI_PROVIDERS.OLLAMA, AI_PROVIDERS.LLAMACPP, AI_PROVIDERS.LMSTUDIO];
const CLOUD_PROVIDERS = [
  AI_PROVIDERS.OPENAI,
  AI_PROVIDERS.ANTHROPIC,
  AI_PROVIDERS.GOOGLE,
  AI_PROVIDERS.CUSTOM,
];

/** Precomputed provider picker options grouped by local vs. cloud. */
const PROVIDER_OPTIONS = [
  ...LOCAL_PROVIDERS.map(id => ({
    label: `${PROVIDER_META[id].label} — no key needed`,
    value: id,
    groupBy: 'local',
  })),
  ...CLOUD_PROVIDERS.map(id => ({
    label: `${PROVIDER_META[id].label} — own key`,
    value: id,
    groupBy: 'cloud',
  })),
];

/**
 * Renders the SetupPanel component.
 * @param {{ contextFlags: Record<string, any>, onContextFlagsChange: Function, onConfigChange: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function SetupPanel({ contextFlags, onContextFlagsChange, onConfigChange }) {
  const [config, setConfig] = useState(() => aiService.getConfig());
  const [health, setHealth] = useState(null);
  const [sidecarHealth, setSidecarHealth] = useState(null);
  const [checking, setChecking] = useState(false);
  const [profile, setProfile] = useState(null);
  const [recommended, setRecommended] = useState(null);
  const [suite, setSuite] = useState(null);
  const [installedOllama, setInstalledOllama] = useState([]);
  const [installedSidecar, setInstalledSidecar] = useState([]);
  const [pullingId, setPullingId] = useState('');
  const [pullStatus, setPullStatus] = useState('');

  const meta = PROVIDER_META[config.provider] ?? {};
  const isLocal = meta.group === 'local';
  const ramBudgetGB = config.ramBudgetGB ?? DEFAULT_RAM_BUDGET_GB;

  useEffect(() => {
    let cancelled = false;
    profileHardware().then(p => {
      if (cancelled) return;
      setProfile(p);
      setRecommended(recommendModels(p));
      setSuite(recommendSpecialistSuite(p, ramBudgetGB));
    });
    return () => {
      cancelled = true;
    };
  }, [ramBudgetGB]);

  const update = useCallback(
    patch => {
      aiService.updateConfig(patch);
      const next = aiService.getConfig();
      setConfig(next);
      onConfigChange?.(next);
    },
    [onConfigChange]
  );

  const refreshInstalledModels = useCallback(async () => {
    const curProvider = aiService.getConfig().provider;
    const ollamaUrl = aiService.getLocalBaseUrl() || DEFAULT_OLLAMA_URL;
    const sidecarUrl = aiService.getConfig().localSidecarEndpoint || DEFAULT_SIDECAR_URL;
    const [ol, sc] = await Promise.all([
      curProvider === AI_PROVIDERS.OLLAMA
        ? localModelManager.listOllamaModels(ollamaUrl)
        : Promise.resolve({ ok: false, models: [] }),
      localModelManager.listSidecarModels(sidecarUrl),
    ]);
    if (ol.ok) setInstalledOllama(ol.models.map(m => m.name));
    if (sc.ok) setInstalledSidecar(sc.models);
  }, []);

  const checkHealth = useCallback(async () => {
    setChecking(true);
    setHealth(null);
    setSidecarHealth(null);
    const sidecarUrl = aiService.getConfig().localSidecarEndpoint || DEFAULT_SIDECAR_URL;
    const [result, scResult] = await Promise.all([
      aiService.checkLocalHealth(),
      localModelManager.checkSidecarHealth(sidecarUrl),
    ]);
    setHealth(result);
    setSidecarHealth(scResult);
    await refreshInstalledModels();
    setChecking(false);
  }, [refreshInstalledModels]);

  const handlePullModel = useCallback(
    async entry => {
      setPullingId(entry.id);
      setPullStatus(`Downloading ${entry.id}...`);
      try {
        if (entry.provider === 'ollama') {
          const ollamaUrl = aiService.getLocalBaseUrl() || DEFAULT_OLLAMA_URL;
          await localModelManager.pullOllamaModel(
            entry.id,
            evt => {
              if (evt.total && evt.completed) {
                const pct = Math.round((evt.completed / evt.total) * 100);
                setPullStatus(`${entry.id}: ${evt.status || 'pulling'} (${pct}%)`);
              } else if (evt.status) {
                setPullStatus(`${entry.id}: ${evt.status}`);
              }
            },
            ollamaUrl
          );
        } else {
          const sidecarUrl = aiService.getConfig().localSidecarEndpoint || DEFAULT_SIDECAR_URL;
          await localModelManager.pullSidecarModel(entry.id, null, sidecarUrl);
        }
        setPullStatus(`Ready: ${entry.id}`);
        await refreshInstalledModels();
      } catch (err) {
        setPullStatus(`Failed ${entry.id}: ${err?.message || err}`);
      } finally {
        setPullingId('');
      }
    },
    [refreshInstalledModels]
  );

  const handleUnloadModel = useCallback(async modelId => {
    const ollamaUrl = aiService.getLocalBaseUrl() || DEFAULT_OLLAMA_URL;
    const sidecarUrl = aiService.getConfig().localSidecarEndpoint || DEFAULT_SIDECAR_URL;
    await localModelManager.unloadOllamaModel(modelId, ollamaUrl);
    await localModelManager.unloadSidecarModel(sidecarUrl);
    setPullStatus(`Unloaded ${modelId} from RAM`);
  }, []);

  const handleDeleteModel = useCallback(
    async modelId => {
      try {
        const ollamaUrl = aiService.getLocalBaseUrl() || DEFAULT_OLLAMA_URL;
        await localModelManager.deleteOllamaModel(modelId, ollamaUrl);
        setPullStatus(`Deleted ${modelId}`);
        await refreshInstalledModels();
      } catch (err) {
        setPullStatus(`Delete failed: ${err?.message || err}`);
      }
    },
    [refreshInstalledModels]
  );

  const setTaskModel = useCallback(
    (taskId, modelId) => {
      const next = { ...(aiService.getConfig().taskModels || {}) };
      if (modelId) next[taskId] = modelId;
      else delete next[taskId];
      update({ taskModels: next });
    },
    [update]
  );

  const setModel = useCallback(
    kind => e => {
      update({ models: { ...aiService.getConfig().models, [kind]: e.target.value } });
    },
    [update]
  );

  return (
    <div className="ai-setup-panel">
      {/* Provider */}
      <section className="ai-setup-section">
        <h4>Provider</h4>
        <SelectPicker
          data={PROVIDER_OPTIONS}
          value={config.provider}
          onChange={value => update({ provider: value })}
          groupBy="groupBy"
          cleanable={false}
          searchable={false}
          style={{ width: '100%' }}
          renderMenuGroup={label => (
            <span>
              {label === 'local' ? 'Local — no key, no account' : 'Cloud — your own key (advanced)'}
            </span>
          )}
        />
        <p className="ai-setup-hint">{meta.description}</p>

        {isLocal && (
          <>
            <label>Server URL (override)</label>
            <Input
              value={config.localEndpoint || ''}
              placeholder={meta.defaultEndpoint}
              onChange={e => update({ localEndpoint: e.target.value })}
            />
            <div className="ai-setup-row">
              <Button size="sm" onClick={checkHealth} loading={checking}>
                Check connection
              </Button>
              {health && (
                <span className={health.ok ? 'ai-health-ok' : 'ai-health-bad'}>
                  {health.ok
                    ? `${meta.label || config.provider} OK — ${health.models.length} model(s)`
                    : `${meta.label || config.provider}: ${health.error}`}
                </span>
              )}
              {sidecarHealth && (
                <span className={sidecarHealth.ok ? 'ai-health-ok' : 'ai-health-bad'}>
                  {sidecarHealth.ok
                    ? `Sidecar OK (<= ${sidecarHealth.ramBudgetGB} GB)`
                    : `Sidecar offline (procedural fallback active)`}
                </span>
              )}
            </div>
            <label>Local AI Sidecar URL (model manager + 3D/audio router)</label>
            <Input
              value={config.localSidecarEndpoint || ''}
              placeholder={DEFAULT_SIDECAR_URL}
              onChange={e => update({ localSidecarEndpoint: e.target.value })}
            />
            <label>Local image endpoint (SD-compatible, optional)</label>
            <Input
              value={config.localImageEndpoint || ''}
              placeholder="http://localhost:7860/…"
              onChange={e => update({ localImageEndpoint: e.target.value })}
            />
            <label>Local TTS endpoint (optional)</label>
            <Input
              value={config.localAudioEndpoint || ''}
              placeholder="http://localhost:8000/…"
              onChange={e => update({ localAudioEndpoint: e.target.value })}
            />
          </>
        )}

        {!isLocal && meta.requiresKey && (
          <>
            <label>{meta.label} API key</label>
            <Input
              type="password"
              value={config.apiKey || ''}
              placeholder="Your own key — billed by the provider, no PixoSpritz subscription"
              onChange={e => update({ apiKey: e.target.value })}
            />
          </>
        )}

        {!isLocal && config.provider === AI_PROVIDERS.CUSTOM && (
          <>
            <label>Custom endpoint URL</label>
            <Input
              value={config.customEndpoint || ''}
              placeholder="https://your-proxy/v1/chat/completions"
              onChange={e => update({ customEndpoint: e.target.value })}
            />
          </>
        )}
      </section>

      <Divider />

      {/* Hardware + models */}
      <section className="ai-setup-section">
        <h4>Hardware &amp; models</h4>
        {profile ? (
          <div className="ai-hardware-card">
            <div>
              <strong>{profile.tierLabel}</strong>
            </div>
            <div className="ai-setup-hint">
              {profile.ramGB != null ? `${profile.ramGB} GB RAM` : 'RAM unknown'}
              {profile.cpuCores != null ? ` · ${profile.cpuCores} cores` : ''}
              {profile.gpu.webgpu ? ' · WebGPU available' : ''}
            </div>
            {profile.notes.map((n, i) => (
              <div key={i} className="ai-setup-hint">
                {n}
              </div>
            ))}
          </div>
        ) : (
          <p className="ai-setup-hint">Detecting hardware…</p>
        )}

        {recommended && (
          <>
            {MODEL_MODALITIES.map(modality => {
              const rec = recommended[modality];
              return (
                <div key={modality} className="ai-model-row">
                  <label style={{ textTransform: 'capitalize' }}>{modality} model</label>
                  {modality === 'text' ? (
                    <Input
                      value={config.models?.chat || ''}
                      placeholder={rec ? rec.id : 'model tag'}
                      onChange={setModel('chat')}
                    />
                  ) : (
                    <p className="ai-setup-hint">
                      {rec ? `${rec.id} — ${rec.why}` : '—'}
                      <br />
                      Selected by your local server's endpoint above; install the model there.
                    </p>
                  )}
                  {modality === 'text' && rec && (
                    <p className="ai-setup-hint">
                      Recommended: {rec.id} — {rec.why}
                    </p>
                  )}
                </div>
              );
            })}
            <p className="ai-setup-hint">
              Recommendations follow your hardware tier; any model tag works. Image/audio need their
              local endpoints above (or a cloud provider).
            </p>
          </>
        )}
      </section>

      <Divider />

      {/* Local <=16GB RAM Specialist Model Manager */}
      <section className="ai-setup-section">
        <h4>Local Specialist Models &amp; RAM Budget</h4>
        <div className="ai-setup-row" style={{ justifyContent: 'space-between' }}>
          <label style={{ margin: 0 }}>
            Max RAM budget:{' '}
            <select
              className="ps-input"
              aria-label="Max RAM budget"
              value={ramBudgetGB}
              onChange={e => update({ ramBudgetGB: Number(e.target.value) })}
            >
              <option value={8}>8 GB</option>
              <option value={12}>12 GB</option>
              <option value={16}>16 GB (Recommended)</option>
              <option value={24}>24 GB</option>
              <option value={32}>32 GB+</option>
            </select>
          </label>
          <Toggle
            checked={config.autoUnloadModels !== false}
            onChange={value => update({ autoUnloadModels: value })}
          >
            Auto-unload inactive specialists
          </Toggle>
        </div>
        {suite && (
          <p className="ai-setup-hint">
            Peak active RAM with single-model swap: <strong>{suite.peakActiveRamGB} GB</strong>{' '}
            (budget {suite.ramBudgetGB} GB · full suite disk ~{suite.totalDiskGB} GB).
          </p>
        )}
        {pullStatus && <p className="ai-setup-hint">{pullStatus}</p>}

        <div className="ai-model-catalog-list">
          {MODEL_CATALOG.filter(m => m.provider !== 'builtin').map(entry => {
            const isInstalled =
              entry.provider === 'ollama'
                ? installedOllama.includes(entry.id)
                : installedSidecar.some(s => s.id === entry.id && s.installed);
            const fits = (entry.ramGB ?? 0) <= Math.max(3.5, ramBudgetGB - 6);
            return (
              <div key={entry.id} className="ai-model-catalog-item">
                <div className="ai-model-catalog-meta">
                  <div>
                    <strong>{entry.id}</strong>{' '}
                    <span className="ai-model-pill">
                      {entry.ramGB} GB RAM · {entry.diskGB} GB disk
                    </span>
                    {!fits && (
                      <span className="ai-model-pill ai-model-pill--warn">Over budget</span>
                    )}
                    {isInstalled && (
                      <span className="ai-model-pill ai-model-pill--ok">Installed</span>
                    )}
                  </div>
                  <div className="ai-setup-hint">
                    Tasks: {(entry.tasks || []).join(', ')} — {entry.why}
                  </div>
                </div>
                <div className="ai-model-catalog-actions">
                  <Button
                    size="xs"
                    appearance={isInstalled ? 'subtle' : 'primary'}
                    loading={pullingId === entry.id}
                    disabled={Boolean(pullingId && pullingId !== entry.id)}
                    onClick={() => handlePullModel(entry)}
                  >
                    {isInstalled ? 'Update' : 'Pull'}
                  </Button>
                  {isInstalled && entry.provider === 'ollama' && (
                    <>
                      <Button
                        size="xs"
                        appearance="subtle"
                        onClick={() => handleUnloadModel(entry.id)}
                      >
                        Unload
                      </Button>
                      <Button
                        size="xs"
                        appearance="primary"
                        color="red"
                        onClick={() => handleDeleteModel(entry.id)}
                      >
                        Delete
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <details className="ai-task-routing-details">
          <summary>Per-task specialist model routing overrides</summary>
          <div className="ai-task-routing-grid">
            {TASK_DOMAINS.map(domain => (
              <label key={domain.id} className="ai-task-routing-row">
                <span>{domain.label}</span>
                <Input
                  value={config.taskModels?.[domain.id] || ''}
                  placeholder={suite?.byTask?.[domain.id]?.id || 'auto'}
                  onChange={e => setTaskModel(domain.id, e.target.value)}
                />
              </label>
            ))}
          </div>
        </details>
      </section>

      <Divider />

      {/* Context controls */}
      <section className="ai-setup-section">
        <h4>What the model sees</h4>
        <p className="ai-setup-hint">
          You control exactly what project context is sent with each generation. Nothing is included
          silently.
        </p>
        <div className="ai-context-toggles">
          <Toggle
            checked={!!contextFlags.includeCurrentFile}
            onChange={value => onContextFlagsChange({ ...contextFlags, includeCurrentFile: value })}
          >
            Current file
          </Toggle>
          <Toggle
            checked={!!contextFlags.includeProject}
            onChange={value => onContextFlagsChange({ ...contextFlags, includeProject: value })}
          >
            Project file listing
          </Toggle>
          <Toggle
            checked={!!contextFlags.includeAssets}
            onChange={value => onContextFlagsChange({ ...contextFlags, includeAssets: value })}
          >
            Asset inventory
          </Toggle>
        </div>
      </section>

      {!isLocal && (
        <Message type="info" showIcon>
          Cloud providers use your own API key and are billed by the provider. PixoSpritz has no
          subscription and never sees your key.
        </Message>
      )}
    </div>
  );
}

SetupPanel.propTypes = {
  contextFlags: PropTypes.shape({
    includeCurrentFile: PropTypes.bool,
    includeProject: PropTypes.bool,
    includeAssets: PropTypes.bool,
  }).isRequired,
  onContextFlagsChange: PropTypes.func.isRequired,
  onConfigChange: PropTypes.func,
};
