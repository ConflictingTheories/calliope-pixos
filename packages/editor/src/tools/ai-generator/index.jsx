/**
 * ---------------------------------------------------------------
 *                AI Generator - Main Component
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025 Kyle Derby MacInnis
 *
 * Full-featured AI generator panel for creating game assets.
 * Supports multiple modalities: Image, Audio, and Text generation.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { debug } from '../../shared/debugLogger.js';
import {
  AlertTriangle,
  Check,
  ClipboardList,
  Gamepad2,
  RefreshCw,
  Settings,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { Button, Input, SelectPicker, Message, Progress, ButtonGroup, Nav } from '@pixospritz/ui';

import {
  aiService,
  analyzePrompt,
  createOrchestrator,
  createGamePackageOrchestrator,
  assembleContext,
} from './services/index.js';

import TemplateSelector from './TemplateSelector.jsx';
import SetupPanel from './SetupPanel.jsx';
import './styles/ai-generator.css';

// Modality options
const MODALITIES = [
  { label: 'Auto-detect', value: 'auto' },
  { label: 'Full Game Package', value: 'game' },
  { label: 'Sprite Package', value: 'sprite' },
  { label: 'Modular Sprite Overlay', value: 'overlay' },
  { label: '3D Object (.glb + Bake)', value: '3d' },
  { label: 'Character Build', value: 'character' },
  { label: 'Map & Level Design', value: 'map' },
  { label: 'Story, Plot & Lore', value: 'story' },
  { label: 'Portrait', value: 'portrait' },
  { label: 'Spritesheet', value: 'spritesheet' },
  { label: 'Sound FX (WAV)', value: 'sfx' },
  { label: 'Music / BGM (WAV)', value: 'music' },
  { label: 'Audio (TTS Voice)', value: 'audio' },
  { label: 'Cutscene', value: 'cutscene' },
  { label: 'Script', value: 'script' },
  { label: 'Multiplayer & Network', value: 'network' },
  { label: 'Game Schema / DB Config', value: 'config' },
];

/**
 * Asset Card Component
 * @param {{ asset: Record<string, any>, onSave: Function, saving: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
function AssetCard({ asset, onSave, saving }) {
  const [objectUrl, setObjectUrl] = useState(null);

  useEffect(() => {
    if (!asset?.content || asset.base64 || (asset.type !== 'image' && asset.type !== 'audio')) {
      setObjectUrl(null);
      return undefined;
    }
    const url = URL.createObjectURL(asset.content);
    setObjectUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [asset?.content, asset?.base64, asset?.type]);

  const renderPreview = () => {
    switch (asset.type) {
      case 'image':
        return (
          <div className="asset-card-image">
            <img
              src={asset.base64 ? `data:image/png;base64,${asset.base64}` : objectUrl || ''}
              alt={asset.name}
            />
          </div>
        );
      case 'audio':
        return (
          <div className="asset-card-audio">{objectUrl && <audio controls src={objectUrl} />}</div>
        );
      case 'config':
      case 'text':
        return (
          <div className="asset-card-text">
            <pre>
              {typeof asset.content === 'string'
                ? asset.content
                : JSON.stringify(asset.content, null, 2)}
            </pre>
          </div>
        );
      case 'binary':
        return (
          <div className="asset-card-text">
            <pre>
              Binary 3D / asset payload ({asset.subtype || 'binary'}) — click Save to add{' '}
              {asset.path} to package.
            </pre>
          </div>
        );
      default:
        return <div className="asset-card-unknown">Preview unavailable</div>;
    }
  };

  return (
    <div className="asset-card">
      <div className="asset-card-header">
        <span className="asset-card-type">{asset.subtype || asset.type}</span>
        <span className="asset-card-name">{asset.name}</span>
      </div>
      {renderPreview()}
      <div className="asset-card-footer">
        <span className="asset-card-path">{asset.path}</span>
        <Button size="xs" appearance="primary" onClick={() => onSave(asset)} loading={saving}>
          Save
        </Button>
      </div>
    </div>
  );
}

/**
 * Main AI Generator Component
 *
 * Local-first: works with Ollama / llama.cpp / LM Studio out of the box —
 * no API key, no account, no subscription. Cloud providers are opt-in.
 * @param {{ writeFile: Function, onFileGenerated: Function, refreshFolder: Function, projectRepository: Record<string, any>, currentDocument: any }} props - Component props.
 * @returns {JSX.Element}
 */
function AIGenerator({
  writeFile,
  onFileGenerated,
  refreshFolder,
  projectRepository,
  currentDocument,
}) {
  // State
  const [prompt, setPrompt] = useState('');
  const [modality, setModality] = useState('auto');
  const [loading, setLoading] = useState(false);
  const [savingAsset, setSavingAsset] = useState(null);
  const [status, setStatus] = useState(null);
  const [progress, setProgress] = useState(null);
  const [results, setResults] = useState(null);
  const [error, setError] = useState(null);
  const [analysis, setAnalysis] = useState(null);
  const [countdown, setCountdown] = useState(null);

  // UI state
  const [activeTab, setActiveTab] = useState('templates'); // 'templates' | 'custom' | 'setup'
  const [selectedTemplate, setSelectedTemplate] = useState(null);

  // Project-context controls (user decides what the model sees)
  const [contextFlags, setContextFlags] = useState({
    includeCurrentFile: true,
    includeProject: false,
    includeAssets: false,
  });

  const [configVersion, setConfigVersion] = useState(0);
  const resultsRef = useRef(null);
  const countdownRef = useRef(null);

  // Check if configured
  const isConfigured = aiService.isConfigured();
  const isLocalProvider = Boolean(aiService.getLocalBaseUrl?.());
  const [localHealth, setLocalHealth] = useState({ checked: false, ok: true, error: null });

  useEffect(() => {
    if (!isLocalProvider || !aiService.checkLocalHealth) {
      setLocalHealth({ checked: false, ok: true, error: null });
      return;
    }
    let cancelled = false;
    aiService
      .checkLocalHealth()
      .then(result => {
        if (cancelled) return;
        const ok =
          typeof result === 'boolean' ? result : Boolean(result?.ok ?? result?.available ?? true);
        setLocalHealth({
          checked: true,
          ok,
          error: ok ? null : result?.error || 'Local server unreachable',
        });
      })
      .catch(err => {
        if (cancelled) return;
        setLocalHealth({
          checked: true,
          ok: false,
          error: err?.message || 'Local server unreachable',
        });
      });
    return () => {
      cancelled = true;
    };
  }, [isLocalProvider, configVersion]);

  const providerReady =
    isConfigured && (!isLocalProvider || (localHealth.checked && localHealth.ok));
  const showProviderWarning =
    !isConfigured || (isLocalProvider && localHealth.checked && !localHealth.ok);
  const providerNotProbed = isLocalProvider && !localHealth.checked;

  // Handle template selection
  const handleSelectTemplate = useCallback(template => {
    setSelectedTemplate(template);
    setPrompt(template.prompt);
    setModality('game');
    setActiveTab('custom'); // Switch to custom tab to show the prompt
  }, []);

  // Warn before closing if there are unsaved results
  useEffect(() => {
    const handleBeforeUnload = e => {
      if (results?.assets?.length > 0) {
        e.preventDefault();
        e.returnValue = 'You have unsaved generated assets. Are you sure you want to leave?';
        return e.returnValue;
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [results]);

  // Handle countdown for rate limiting
  useEffect(() => {
    if (status?.phase === 'rate-limited' && status?.retryInfo?.delayMs) {
      const endTime = Date.now() + status.retryInfo.delayMs;

      const updateCountdown = () => {
        const remaining = Math.max(0, endTime - Date.now());
        setCountdown(Math.ceil(remaining / 1000));

        if (remaining > 0) {
          countdownRef.current = requestAnimationFrame(updateCountdown);
        }
      };

      updateCountdown();

      return () => {
        if (countdownRef.current) {
          cancelAnimationFrame(countdownRef.current);
        }
      };
    } else {
      setCountdown(null);
    }
  }, [status]);

  // Debounced analysis on prompt change
  useEffect(() => {
    const timer = setTimeout(() => {
      if (prompt.trim().length > 10) {
        const result = analyzePrompt(prompt);
        setAnalysis(result);
      } else {
        setAnalysis(null);
      }
    }, 500);
    return () => clearTimeout(timer);
  }, [prompt]);

  // Scroll to results when generated
  useEffect(() => {
    if (results && resultsRef.current) {
      resultsRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, [results]);

  // Handle generation
  const handleGenerate = useCallback(async () => {
    if (!prompt.trim()) {
      setError('Please enter a prompt');
      return;
    }

    if (!providerReady) {
      setError(
        'No usable provider: start a local model server (Ollama / llama.cpp / LM Studio) ' +
          'or add a cloud API key in the Setup tab.'
      );
      return;
    }

    setLoading(true);
    setError(null);
    setResults(null);

    try {
      // Assemble the user-approved project context once per generation
      const assembledContext = await assembleContext({
        ...contextFlags,
        currentDocument,
        projectRepository,
      });

      let generationResults;

      // Determine effective modality (auto-detect or user-selected)
      let effectiveModality = modality;

      if (modality === 'auto') {
        const promptAnalysis = analyzePrompt(prompt);
        if (promptAnalysis.isGameRequest) {
          effectiveModality = 'game';
          debug('AIGenerator', ' Auto-detected full game request');
        } else if (
          promptAnalysis.suggestedModality &&
          promptAnalysis.suggestedModality !== 'auto'
        ) {
          effectiveModality = promptAnalysis.suggestedModality;
        }
      }

      // Use Game Package Orchestrator for full game generation
      if (effectiveModality === 'game') {
        setStatus({ phase: 'initializing', message: 'Starting full game generation...' });

        const gameOrchestrator = createGamePackageOrchestrator({
          writeFile,
          onProgress: p => setProgress(p),
          onStatusChange: s => setStatus(s),
          assembledContext,
          projectRepository,
        });

        generationResults = await gameOrchestrator.generateGamePackage(prompt);
      } else {
        // Use regular orchestrator for individual specialist assets
        const orchestrator = createOrchestrator({
          writeFile,
          onProgress: p => setProgress(p),
          onStatusChange: s => setStatus(s),
          assembledContext,
          projectRepository,
        });

        generationResults = await orchestrator.generateForModality(effectiveModality, prompt, {
          autoBakeSprite: effectiveModality === '3d',
        });
      }

      setResults(generationResults);

      if (generationResults.errors.length > 0) {
        setError(`Completed with ${generationResults.errors.length} error(s)`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setStatus(null);
      setProgress(null);
    }
  }, [
    prompt,
    modality,
    providerReady,
    writeFile,
    contextFlags,
    currentDocument,
    projectRepository,
  ]);

  // Handle retrying only failed assets (conserves tokens)
  const handleRetryFailed = useCallback(async () => {
    if (!results?.errors?.length) return;

    const retryableErrors = results.errors.filter(err => err.retryable);
    if (retryableErrors.length === 0) {
      setError('No retryable errors found');
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const orchestrator = createOrchestrator({
        writeFile,
        onProgress: p => setProgress(p),
        onStatusChange: s => setStatus(s),
      });

      const retryResults = await orchestrator.retryFailedAssets(retryableErrors);

      // Merge new assets with existing ones
      setResults(prev => ({
        ...prev,
        assets: [...prev.assets, ...retryResults.assets],
        errors: retryResults.errors, // Replace errors with remaining errors
      }));

      if (retryResults.errors.length > 0) {
        setError(`Retry completed with ${retryResults.errors.length} error(s)`);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setStatus(null);
      setProgress(null);
    }
  }, [results, writeFile]);

  // Handle saving single asset
  const handleSaveAsset = useCallback(
    async asset => {
      if (!writeFile) return;

      setSavingAsset(asset.path);
      try {
        const orchestrator = createOrchestrator({ writeFile });
        await orchestrator.writeAssetsToZip([asset], writeFile);

        if (refreshFolder) refreshFolder();
        if (onFileGenerated) onFileGenerated(asset);
      } catch (err) {
        setError(`Failed to save: ${err.message}`);
      } finally {
        setSavingAsset(null);
      }
    },
    [writeFile, refreshFolder, onFileGenerated]
  );

  // Handle saving all assets
  const handleSaveAll = useCallback(async () => {
    if (!results?.assets || !writeFile) {
      console.error('[AI Generator] Cannot save: no assets or writeFile function');
      return;
    }

    debug('AIGenerator', ' Starting save of', results.assets.length, 'assets');
    setLoading(true);
    setError(null);

    try {
      const orchestrator = createOrchestrator({
        writeFile,
        onProgress: p => setProgress(p),
        onStatusChange: s => setStatus(s),
      });

      const writeResults = await orchestrator.writeAssetsToZip(results.assets, writeFile);

      // Always refresh folder to show saved files
      if (refreshFolder) {
        refreshFolder();
      }

      if (writeResults.failed.length > 0) {
        setError(
          `Failed to save ${writeResults.failed.length} file(s). ${writeResults.success.length} file(s) saved successfully.`
        );
      } else {
        setStatus({ phase: 'saved', message: `Saved ${writeResults.success.length} file(s)` });
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
      setProgress(null);
    }
  }, [results, writeFile, refreshFolder]);

  return (
    <div className="ai-generator">
      {/* Header */}
      <header className="ai-generator-header">
        <h2>AI Asset Generator</h2>
        <span className="ai-header-hint">Local-first — no key needed</span>
      </header>

      {/* Tab Navigation */}
      <Nav
        appearance="subtle"
        activeKey={activeTab}
        onSelect={setActiveTab}
        className="ai-generator-tabs"
      >
        <Nav.Item eventKey="templates" icon={<Gamepad2 size={14} aria-hidden="true" />}>
          Templates
        </Nav.Item>
        <Nav.Item eventKey="custom" icon={<Sparkles size={14} aria-hidden="true" />}>
          Custom Prompt
        </Nav.Item>
        <Nav.Item eventKey="setup" icon={<Settings size={14} aria-hidden="true" />}>
          Setup
        </Nav.Item>
      </Nav>

      {/* Main Content */}
      <div className="ai-generator-content">
        {/* Provider Warning — with instant local template fallback */}
        {showProviderWarning && (
          <Message type="warning" showIcon className="ai-warning">
            <div className="ps-flex-col-sm">
              <span>
                No AI server detected. Start a local model server (Ollama, llama.cpp, or LM Studio)
                or add a cloud API key in the Setup tab — or generate from a local starter template
                below:
              </span>
              {writeFile && (
                <div className="ps-row-wrap-sm">
                  <Button
                    size="xs"
                    appearance="primary"
                    onClick={async () => {
                      try {
                        const path = `scripts/npc_starter_${Date.now().toString().slice(-4)}.pxs`;
                        const content = `-- Starter NPC script\nfunction onInteract(ctx)\n  pixos.sprite_dialogue("npc", "Welcome, traveler!")\nend\n`;
                        await writeFile(path, content);
                        onFileGenerated?.({ path, type: 'script' });
                        refreshFolder?.();
                      } catch (err) {
                        setError(err?.message || 'Failed to write starter script');
                      }
                    }}
                  >
                    + Starter NPC Script (.pxs)
                  </Button>
                  <Button
                    size="xs"
                    appearance="default"
                    onClick={async () => {
                      try {
                        const path = `cutscenes/intro_${Date.now().toString().slice(-4)}.pxc`;
                        const content = `@char hero=HERO\n@char elder=ELDER\nHERO: What is this place?\nELDER: Welcome to the crossroads.\n@end\n`;
                        await writeFile(path, content);
                        onFileGenerated?.({ path, type: 'cutscene' });
                        refreshFolder?.();
                      } catch (err) {
                        setError(err?.message || 'Failed to write starter cutscene');
                      }
                    }}
                  >
                    + Starter Cutscene (.pxc)
                  </Button>
                </div>
              )}
            </div>
          </Message>
        )}

        {/* Setup Tab */}
        {activeTab === 'setup' && (
          <SetupPanel
            contextFlags={contextFlags}
            onContextFlagsChange={setContextFlags}
            onConfigChange={() => setConfigVersion(v => v + 1)}
          />
        )}

        {/* Template Selector Tab */}
        {activeTab === 'templates' && (
          <TemplateSelector
            onSelectTemplate={handleSelectTemplate}
            selectedTemplate={selectedTemplate}
          />
        )}

        {/* Custom Prompt Tab */}
        {activeTab === 'custom' && (
          <>
            {/* Selected Template Banner */}
            {selectedTemplate && (
              <div className="ai-template-banner">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <ClipboardList size={13} aria-hidden="true" /> Using template:{' '}
                  <strong>{selectedTemplate.name}</strong>
                </span>
                <Button size="xs" appearance="ghost" onClick={() => setSelectedTemplate(null)}>
                  Clear
                </Button>
              </div>
            )}

            {/* Prompt Section */}
            <section className="ai-prompt-section">
              <label>
                {modality === 'game'
                  ? 'Describe the game you want to create:'
                  : 'Describe what you want to create:'}
              </label>
              <Input
                as="textarea"
                rows={modality === 'game' ? 5 : 3}
                value={prompt}
                onChange={e => setPrompt(e.target.value)}
                placeholder={
                  modality === 'game'
                    ? 'e.g., Create a fantasy RPG where a young mage must collect 4 elemental crystals from different dungeons. Include a mentor NPC, shopkeeper, and final boss. The game should have an intro cutscene and quest dialogues...'
                    : 'e.g., Create a wizard character sprite with blue robes, 8 direction walk animation, and a portrait...'
                }
                disabled={loading}
              />

              <div className="ai-prompt-controls">
                <SelectPicker
                  data={MODALITIES}
                  value={modality}
                  onChange={setModality}
                  cleanable={false}
                  disabled={loading}
                  searchable={false}
                  style={{ width: 180 }}
                  size="sm"
                />
                <Button
                  appearance="primary"
                  onClick={handleGenerate}
                  disabled={loading || !prompt.trim() || !providerReady}
                  loading={loading}
                >
                  {providerNotProbed ? (
                    'Checking local model server…'
                  ) : modality === 'game' ? (
                    <>
                      <Gamepad2 size={14} aria-hidden="true" /> Generate Game
                    </>
                  ) : (
                    'Generate'
                  )}
                </Button>
              </div>

              {modality === 'game' && !loading && (
                <div className="ai-game-hint">
                  <strong>Full Game Generation</strong> will create: player character, NPCs,
                  enemies, cutscenes, scripts, zones, and manifest.json - a complete playable
                  package!
                </div>
              )}
            </section>
          </>
        )}

        {/* Analysis Preview */}
        {analysis && !loading && !results && (
          <section className="ai-analysis">
            {analysis.isGameRequest ? (
              <>
                <div
                  className="ai-analysis-label ai-game-detected"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Gamepad2 size={14} aria-hidden="true" /> Full Game Detected! Will generate:
                </div>
                <div className="ai-analysis-tags">
                  <span className="ai-tag ai-tag-game">Player Character</span>
                  <span className="ai-tag ai-tag-game">NPCs</span>
                  <span className="ai-tag ai-tag-game">Enemies</span>
                  <span className="ai-tag ai-tag-game">Cutscenes</span>
                  <span className="ai-tag ai-tag-game">Scripts</span>
                  <span className="ai-tag ai-tag-game">Zones</span>
                  <span className="ai-tag ai-tag-game">Manifest</span>
                </div>
              </>
            ) : (
              <>
                <div className="ai-analysis-label">Will generate:</div>
                <div className="ai-analysis-tags">
                  {analysis.detectedAssets.map((asset, i) => (
                    <span key={i} className="ai-tag">
                      {asset}
                    </span>
                  ))}
                </div>
                {analysis.spriteConfig && (
                  <div className="ai-analysis-config">
                    <span>{analysis.spriteConfig.preset}</span>
                    <span>{analysis.spriteConfig.tileSize.join('×')}px</span>
                    <span>{analysis.spriteConfig.directions}dir</span>
                  </div>
                )}
              </>
            )}
          </section>
        )}

        {/* Progress */}
        {loading && status && (
          <section
            className={`ai-progress ${status.phase === 'rate-limited' ? 'ai-progress-rate-limited' : ''}`}
          >
            <div className="ai-progress-status">
              <span className="ai-progress-phase">{status.phase}</span>
              <span className="ai-progress-message">{status.message}</span>
            </div>
            {status.phase === 'rate-limited' && countdown !== null && (
              <div className="ai-countdown">
                <div className="ai-countdown-timer">{countdown}s</div>
                <div className="ai-countdown-label">until retry</div>
                <Progress.Line
                  percent={Math.max(
                    0,
                    100 - (countdown / (status.retryInfo?.delayMs / 1000 || 60)) * 100
                  )}
                  status="active"
                  showInfo={false}
                />
              </div>
            )}
            {progress && status.phase !== 'rate-limited' && (
              <Progress.Line
                percent={Math.round((progress.current / progress.total) * 100)}
                status="active"
                showInfo={false}
              />
            )}
          </section>
        )}

        {/* Error */}
        {error && (
          <Message
            type="error"
            showIcon
            closable
            onClose={() => setError(null)}
            className="ai-error"
          >
            {error}
          </Message>
        )}

        {/* Game Concept Summary (for full game generation) */}
        {results && results.concept && (
          <section className="ai-game-concept">
            <h3 style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Gamepad2 size={16} aria-hidden="true" /> {results.concept.title}
            </h3>
            <p className="ai-game-synopsis">{results.concept.synopsis}</p>
            <div className="ai-game-details">
              <div className="ai-game-detail">
                <strong>Genre:</strong> {results.concept.genre}
              </div>
              <div className="ai-game-detail">
                <strong>Setting:</strong> {results.concept.setting}
              </div>
              <div className="ai-game-detail">
                <strong>Mood:</strong> {results.concept.mood}
              </div>
            </div>
            <div className="ai-game-lists">
              <div className="ai-game-list">
                <strong>Characters:</strong>
                <ul>
                  {results.concept.characters?.map((c, i) => (
                    <li key={i}>
                      {c.displayName || c.name} ({c.type})
                    </li>
                  ))}
                </ul>
              </div>
              <div className="ai-game-list">
                <strong>Locations:</strong>
                <ul>
                  {results.concept.locations?.map((l, i) => (
                    <li key={i}>{l.name}</li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        )}

        {/* Package Validation Status */}
        {results && results.validation && (
          <section
            className={`ai-validation ${results.validation.isComplete ? 'ai-validation-complete' : 'ai-validation-incomplete'}`}
          >
            <div className="ai-validation-header">
              {results.validation.isComplete ? (
                <span
                  className="ai-validation-status"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Check size={13} aria-hidden="true" /> Package Complete
                </span>
              ) : (
                <span
                  className="ai-validation-status"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <AlertTriangle size={13} aria-hidden="true" /> Package Incomplete
                </span>
              )}
              <span className="ai-validation-stats">
                {results.validation.stats.completed}/{results.validation.stats.total} required
                assets
              </span>
            </div>

            {!results.validation.isComplete && results.validation.missing.length > 0 && (
              <div className="ai-validation-missing">
                <strong>Missing Required Assets:</strong>
                <ul>
                  {results.validation.missing.map((item, i) => (
                    <li key={i} className="ai-missing-item">
                      <XCircle size={12} aria-hidden="true" /> {item}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {results.validation.isComplete && (
              <div className="ai-validation-generated">
                <strong>Generated:</strong>
                <ul>
                  {results.validation.generated.map((item, i) => (
                    <li key={i} className="ai-generated-item">
                      <Check size={12} aria-hidden="true" /> {item.path}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>
        )}

        {/* Results */}
        {results && results.assets.length > 0 && (
          <section className="ai-results" ref={resultsRef}>
            <div className="ai-results-header">
              <h3>Generated Assets ({results.assets.length})</h3>
              <ButtonGroup>
                <Button size="sm" appearance="primary" onClick={handleSaveAll} disabled={loading}>
                  Save All to Package
                </Button>
              </ButtonGroup>
            </div>

            <div className="ai-results-grid">
              {results.assets.map((asset, index) => (
                <AssetCard
                  key={index}
                  asset={asset}
                  onSave={handleSaveAsset}
                  saving={savingAsset === asset.path}
                />
              ))}
            </div>

            {results.errors.length > 0 && (
              <div className="ai-results-errors">
                <div className="ai-errors-header">
                  <h4>Errors ({results.errors.length})</h4>
                  {results.errors.some(err => err.retryable) && (
                    <Button
                      size="xs"
                      appearance="primary"
                      onClick={handleRetryFailed}
                      disabled={loading}
                      loading={loading}
                    >
                      <RefreshCw size={12} aria-hidden="true" /> Retry Failed (
                      {results.errors.filter(e => e.retryable).length})
                    </Button>
                  )}
                </div>
                {results.errors.map((err, i) => (
                  <Message key={i} type="error" showIcon>
                    <strong>[{err.phase}]</strong> {err.message}
                    {err.retryable && <span className="ai-error-retryable"> (retryable)</span>}
                  </Message>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Success message */}
        {status?.phase === 'saved' && (
          <Message type="success" showIcon className="ai-success">
            {status.message}
          </Message>
        )}
      </div>
    </div>
  );
}

AssetCard.propTypes = {
  asset: PropTypes.shape({
    content: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
    base64: PropTypes.string,
    type: PropTypes.string,
    name: PropTypes.string,
    subtype: PropTypes.string,
    path: PropTypes.string,
  }).isRequired,
  onSave: PropTypes.func,
  saving: PropTypes.bool,
};

AIGenerator.propTypes = {
  writeFile: PropTypes.func,
  onFileGenerated: PropTypes.func,
  refreshFolder: PropTypes.func,
  projectRepository: PropTypes.object,
  currentDocument: PropTypes.oneOfType([PropTypes.string, PropTypes.object]),
};

export default AIGenerator;
