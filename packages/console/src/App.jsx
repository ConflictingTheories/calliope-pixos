import './App.css';
import { useState, useEffect, useRef } from 'react';
import PixosClient from 'pixospritz-core';
import SpritzPlayer from '@Spritz/player.js';
import ErrorBoundary from './components/ErrorBoundary';
import DialogUI from './components/DialogUI';
import { resolveManifestUrl, resolvePackageAssetUrl } from './manifest-url.js';
import './components/DialogUI.css';

const PHASE = {
  IDLE: 'idle',
  FETCHING: 'fetching',
  VALIDATING: 'validating',
  READY: 'ready',
  ERROR: 'error',
};

async function fetchWithProgress(url, onProgress) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Manifest fetch failed: ${res.status} ${res.statusText}`);
  const total = Number(res.headers.get('content-length')) || 0;
  if (!res.body || typeof res.body.getReader !== 'function') return res.text();
  const reader = res.body.getReader();
  const chunks = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    onProgress(total > 0 ? Math.min(99, Math.round((received / total) * 100)) : null);
  }
  return new Blob(chunks).text();
}

const BUILTIN_DEMOS = [
  {
    id: 'aether-chronicles',
    label: 'Aether Chronicles (HD-2D)',
    manifest: 'demos/aether-chronicles/manifest.json',
  },
  {
    id: 'disgaea-2-hd2d',
    label: 'Disgaea 2 HD-2D Benchmark',
    manifest: 'demos/disgaea-2-hd2d/manifest.json',
  },
  {
    id: 'example-spritz',
    label: 'Example Spritz',
    manifest: 'demos/example-spritz/manifest.json',
  },
];

function resolveViewportDimensions(manifest) {
  const display = manifest?.display || {};
  if (Number(display.width) > 0 && Number(display.height) > 0) {
    return { width: Number(display.width), height: Number(display.height) };
  }
  const ratio = String(display.aspectRatio || manifest?.aspectRatio || '16:9').trim();
  const match = ratio.match(/^(\d+(?:\.\d+)?)\s*[:/]\s*(\d+(?:\.\d+)?)$/);
  if (match) {
    const rw = parseFloat(match[1]);
    const rh = parseFloat(match[2]);
    if (rw > 0 && rh > 0) {
      const height = 720;
      const width = Math.round((height * rw) / rh);
      return { width, height };
    }
  }
  return { width: 1280, height: 720 };
}

function App() {
  const [phase, setPhase] = useState(PHASE.IDLE);
  const [progress, setProgress] = useState(null);
  const [problem, setProblem] = useState(null);
  const [manifestUrl, setManifestUrl] = useState(null);
  const [manifestOk, setManifestOk] = useState(false);
  const [gameFile, setGameFile] = useState(null);
  const [gameTitle, setGameTitle] = useState('');
  const [viewport, setViewport] = useState({ width: 1280, height: 720 });
  const [manifestInput, setManifestInput] = useState('');
  const requestId = useRef(0);

  useEffect(() => {
    const url = resolveManifestUrl();
    if (url) loadManifest(url);
    else setPhase(PHASE.READY);
    return () => {
      requestId.current += 1;
    };
    // The console only reads the optional auto-launch URL once on startup.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const showError = (error, code = 'LOAD_FAILED') => {
    setProblem({
      code: error.code || code,
      message: error.message || String(error),
      issues: error.issues,
    });
    setPhase(PHASE.ERROR);
  };

  async function loadManifest(rawUrl) {
    const url = rawUrl.trim();
    if (!url) return;
    const currentRequest = ++requestId.current;
    setProblem(null);
    setGameFile(null);
    setPhase(PHASE.FETCHING);
    setProgress(null);
    try {
      const text = await fetchWithProgress(resolvePackageAssetUrl(url), value => {
        if (requestId.current === currentRequest) setProgress(value);
      });
      if (requestId.current !== currentRequest) return;
      let manifest;
      try {
        manifest = JSON.parse(text);
      } catch (error) {
        error.code = 'BAD_JSON';
        error.message = `Manifest is not valid JSON: ${error.message}`;
        throw error;
      }
      setPhase(PHASE.VALIDATING);
      const prepared = SpritzPlayer.prepareManifest(manifest);
      if (requestId.current !== currentRequest) return;
      setManifestUrl(url);
      setGameTitle(prepared.manifest.title || url);
      setViewport(resolveViewportDimensions(prepared.manifest));
      setManifestOk(true);
      setProgress(100);
      setPhase(PHASE.READY);
    } catch (error) {
      if (requestId.current === currentRequest) showError(error);
    }
  }

  async function loadPackage(file) {
    if (!file) return;
    const currentRequest = ++requestId.current;
    setProblem(null);
    setPhase(PHASE.VALIDATING);
    setProgress(null);
    try {
      const report = await SpritzPlayer.inspectArchive(await file.arrayBuffer());
      if (requestId.current !== currentRequest) return;
      if (!report.valid) {
        const errors = (report.issues || []).filter(issue => issue.severity === 'error');
        const error = new Error(
          errors[0]?.message || 'This archive is not a valid PixoSpritz game package.'
        );
        error.code = 'INVALID_PACKAGE';
        error.issues = report.issues;
        throw error;
      }
      setManifestUrl(null);
      setGameFile(file);
      setGameTitle(report.title || file.name);
      setManifestOk(true);
      setPhase(PHASE.READY);
    } catch (error) {
      if (requestId.current === currentRequest) showError(error, 'INVALID_PACKAGE');
    }
  }

  function returnToLauncher() {
    requestId.current += 1;
    setProblem(null);
    setManifestUrl(null);
    setManifestOk(false);
    setGameFile(null);
    setGameTitle('');
    setProgress(null);
    setPhase(PHASE.READY);
  }

  const loading = phase === PHASE.FETCHING || phase === PHASE.VALIDATING || phase === PHASE.IDLE;
  const showProgress = progress !== null ? progress : phase === PHASE.FETCHING ? 15 : 90;

  return (
    <div className="App">
      {loading && (
        <div className="loading-screen">
          <div className="loading-logo">
            <span className="logo-pixos">Pixo</span>
            <span className="logo-spritz">Spritz</span>
          </div>
          <div className="loading-bar">
            <div className="loading-progress" style={{ width: `${showProgress}%` }} />
          </div>
          <div className="loading-text">
            {phase === PHASE.FETCHING && 'FETCHING MANIFEST...'}
            {phase === PHASE.VALIDATING && 'VALIDATING GAME PACKAGE...'}
            {phase === PHASE.IDLE && 'INITIALIZING CONSOLE...'}
          </div>
        </div>
      )}

      <DialogUI />

      {phase === PHASE.ERROR && problem && (
        <main className="launcher-shell">
          <Brand />
          <div className="error-panel" role="alert">
            <div className="error-code">{problem.code}</div>
            <div className="error-message">{problem.message}</div>
            {problem.issues && (
              <ul className="error-issues">
                {problem.issues
                  .filter(issue => issue.severity === 'error')
                  .slice(0, 12)
                  .map((issue, index) => (
                    <li key={`${issue.code}-${index}`}>
                      <code>{issue.code}</code> {issue.path}: {issue.message}
                    </li>
                  ))}
              </ul>
            )}
            <button className="launcher-button secondary" onClick={returnToLauncher}>
              Back to game library
            </button>
          </div>
        </main>
      )}

      {phase === PHASE.READY && !manifestOk && (
        <main className="launcher-shell">
          <Brand />
          <section className="launcher-card" aria-labelledby="launcher-heading">
            <p className="launcher-kicker">PIXOSPRITZ CONSOLE</p>
            <h1 id="launcher-heading">Choose a game to play</h1>
            <p className="launcher-copy">
              Open a PixoSpritz game package or load a hosted game from its manifest URL.
            </p>
            <label className="package-picker">
              <span className="package-icon" aria-hidden="true">
                ＋
              </span>
              <span>
                <strong>Open a game package</strong>
                <small>Select a .pxz or .zip file from your device</small>
              </span>
              <input
                type="file"
                accept=".pxz,.zip,application/zip"
                onChange={event => loadPackage(event.target.files?.[0])}
              />
            </label>
            <div className="launcher-divider">
              <span>OR LOAD FROM URL</span>
            </div>
            <form
              className="manifest-form"
              onSubmit={event => {
                event.preventDefault();
                loadManifest(manifestInput);
              }}
            >
              <label htmlFor="manifest-url">Game manifest URL</label>
              <div className="manifest-input-row">
                <input
                  id="manifest-url"
                  type="text"
                  inputMode="url"
                  placeholder="https://example.com/game/manifest.json"
                  value={manifestInput}
                  onChange={event => setManifestInput(event.target.value)}
                  required
                />
                <button className="launcher-button" type="submit">
                  Load game
                </button>
              </div>
              <small>
                Package-relative paths such as games/demo/manifest.json are also supported.
              </small>
            </form>
            <div className="launcher-divider">
              <span>OR LAUNCH A DEMO</span>
            </div>
            <div className="manifest-input-row" style={{ flexWrap: 'wrap', gap: '8px' }}>
              {BUILTIN_DEMOS.map(demo => (
                <button
                  key={demo.id}
                  type="button"
                  className="launcher-button secondary"
                  onClick={() => loadManifest(demo.manifest)}
                >
                  {demo.label}
                </button>
              ))}
            </div>
          </section>
          <p className="launcher-footnote">
            Packages are checked before they are opened. Scripts run only after the game starts.
          </p>
        </main>
      )}

      {phase === PHASE.READY && manifestOk && (
        <div className="console-frame">
          <div className="console-header">
            <div className="console-title">
              <span className="title-pixos">Pixo</span>
              <span className="title-spritz">Spritz</span>
              <span className="title-version">
                {' '}
                Console v1.0{gameTitle ? ` · ${gameTitle}` : ''}
              </span>
            </div>
            <div className="console-status">
              <div className="status-indicator active" />
              <span className="status-text">PLAYING</span>
              <button className="launcher-button compact" onClick={returnToLauncher}>
                Load another game
              </button>
            </div>
          </div>
          <div
            className="screen-container"
            style={{ aspectRatio: `${viewport.width} / ${viewport.height}` }}
          >
            <ErrorBoundary>
              <PixosClient
                key={gameFile ? `${gameFile.name}-${gameFile.lastModified}` : manifestUrl}
                width={viewport.width}
                height={viewport.height}
                manifest={manifestUrl ? resolvePackageAssetUrl(manifestUrl) : null}
                zipData={gameFile}
              />
            </ErrorBoundary>
          </div>
        </div>
      )}
    </div>
  );
}

function Brand() {
  return (
    <div className="loading-logo">
      <span className="logo-pixos">Pixo</span>
      <span className="logo-spritz">Spritz</span>
    </div>
  );
}

export default App;
