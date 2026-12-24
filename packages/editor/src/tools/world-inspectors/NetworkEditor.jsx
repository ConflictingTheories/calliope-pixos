/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { useToast } from '../../shared/components/Toast.jsx';
import { useShellSave } from '../../shared/hooks/useShellSave.js';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { renderQrSvgDataUri } from '../../shared/utils/qrSvg.js';

const DEFAULT_NETWORK = {
  enabled: false,
  url: 'ws://localhost:8080',
  authority: 'client',
  room: 'default',
  syncMode: 'realtime',
  tickRate: 20,
  maxPlayers: 8,
  reconnect: true,
  reconnectIntervalMs: 3000,
  chatEnabled: true,
};

/**
 * NetworkEditor: configure multiplayer & WebSocket sync settings in manifest.json.
 * @param {{ network: Record<string, any>, onSave: Function, onClose: Function, embedded?: boolean }} props - Component props.
 * @returns {JSX.Element}
 */
export default function NetworkEditor({
  network,
  onSave,
  onClose,
  onRegisterUndoHandler = null,
  embedded = false,
}) {
  const toast = useToast();
  const history = useUndoHistory({ ...DEFAULT_NETWORK, ...(network || {}) }, { debounceMs: 250 });
  const config = history.current;
  const [testStatus, setTestStatus] = useState(null);
  const [error, setError] = useState('');
  const [dirty, setDirty] = useState(false);
  const testSocketRef = useRef(null);
  const testTimerRef = useRef(null);

  const cleanupTestSocket = useCallback(() => {
    if (testTimerRef.current) {
      clearTimeout(testTimerRef.current);
      testTimerRef.current = null;
    }
    if (testSocketRef.current) {
      try {
        testSocketRef.current.onopen = null;
        testSocketRef.current.onerror = null;
        testSocketRef.current.close();
      } catch {
        // ignore close errors
      }
      testSocketRef.current = null;
    }
  }, []);

  useEffect(() => cleanupTestSocket, [cleanupTestSocket]);

  const resetHistory = history.reset;
  useEffect(() => {
    resetHistory({ ...DEFAULT_NETWORK, ...(network || {}) });
    setTestStatus(null);
    setError('');
    setDirty(false);
  }, [network, resetHistory]);

  useEffect(() => {
    if (!embedded) return;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', { detail: { path: 'network-editor', dirty } })
    );
  }, [embedded, dirty]);

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: 'Network & Multiplayer',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'Network config edit' : null,
    redoLabel: history.canRedo ? 'Network config edit' : null,
    undo: () => {
      if (history.undo()) setDirty(true);
    },
    redo: () => {
      if (history.redo()) setDirty(true);
    },
  });

  const update = (key, value) => {
    history.commit(prev => ({ ...prev, [key]: value }), {
      debounced: typeof value === 'string' || typeof value === 'number',
    });
    setError('');
    setDirty(true);
  };

  const handleTestConnection = () => {
    cleanupTestSocket();
    const url = (config.url || '').trim();
    if (!/^wss?:\/\/.+/i.test(url)) {
      setTestStatus({ ok: false, message: 'Enter a valid ws:// or wss:// WebSocket URL.' });
      return;
    }
    if (typeof WebSocket === 'undefined') {
      setTestStatus({ ok: false, message: 'WebSocket is unavailable in this environment.' });
      return;
    }
    const startedAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
    setTestStatus({ ok: null, message: `Testing ${url}…` });
    try {
      const ws = new WebSocket(url);
      testSocketRef.current = ws;
      testTimerRef.current = setTimeout(() => {
        cleanupTestSocket();
        setTestStatus({
          ok: false,
          message: 'Timed out after 3s (server offline or unreachable).',
        });
      }, 3000);
      ws.onopen = () => {
        const elapsed = Math.max(
          1,
          Math.round(
            (typeof performance !== 'undefined' ? performance.now() : Date.now()) - startedAt
          )
        );
        cleanupTestSocket();
        setTestStatus({ ok: true, message: `Connected to ${url} (${elapsed} ms)` });
      };
      ws.onerror = () => {
        cleanupTestSocket();
        setTestStatus({ ok: false, message: `Could not reach ${url}` });
      };
    } catch (err) {
      cleanupTestSocket();
      setTestStatus({ ok: false, message: err.message || 'Connection failed' });
    }
  };

  const handleSave = async () => {
    if (config.enabled && !/^wss?:\/\/.+/i.test((config.url || '').trim())) {
      setError('A valid ws:// or wss:// server URL is required when networking is enabled.');
      return;
    }
    try {
      await onSave?.({
        ...config,
        tickRate: Math.max(1, Math.min(120, Number(config.tickRate) || 20)),
        maxPlayers: Math.max(1, Math.min(64, Number(config.maxPlayers) || 8)),
        reconnectIntervalMs: Math.max(500, Number(config.reconnectIntervalMs) || 3000),
      });
      setDirty(false);
      toast.success('Saved multiplayer network settings');
    } catch (err) {
      setError(err?.message || 'Failed to save network settings');
    }
  };

  useShellSave('network-editor', () => (dirty ? handleSave() : undefined), {
    dirty,
    enabled: embedded,
  });

  const lanJoinUrl = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location?.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'http://localhost:8080';
    const params = new URLSearchParams();
    if (config.url) params.set('server', config.url);
    if (config.room) params.set('room', config.room);
    return `${origin}/console/?${params.toString()}`;
  }, [config.url, config.room]);

  const lanQrDataUri = useMemo(() => renderQrSvgDataUri(lanJoinUrl, { size: 112 }), [lanJoinUrl]);

  const handleCopyJoinLink = async () => {
    try {
      await navigator.clipboard?.writeText?.(lanJoinUrl);
      toast.success('Copied LAN join link');
    } catch {
      toast.info?.(lanJoinUrl);
    }
  };

  return (
    <Modal
      title="Network & Multiplayer"
      onClose={onClose}
      embedded={embedded}
      wide
      footer={
        <>
          {!embedded && (
            <Button variant="secondary" onClick={onClose}>
              Cancel
            </Button>
          )}
          <Button variant="primary" onClick={handleSave}>
            Save Network Config
          </Button>
        </>
      }
    >
      <label className="ps-checkbox">
        <input
          type="checkbox"
          checked={Boolean(config.enabled)}
          onChange={e => update('enabled', e.target.checked)}
        />
        Enable multiplayer WebSocket synchronization
      </label>

      <Field label="Server WebSocket URL" htmlFor="ps-net-url">
        <div className="ps-row-gap-md">
          <Input
            id="ps-net-url"
            type="text"
            value={config.url}
            placeholder="ws://localhost:8080"
            onChange={e => update('url', e.target.value)}
          />
          <Button variant="secondary" onClick={handleTestConnection}>
            Test
          </Button>
        </div>
        {testStatus && (
          <div
            className="ps-field-hint"
            role="status"
            aria-live="polite"
            style={{
              color:
                testStatus.ok === true
                  ? 'var(--color-success-text)'
                  : testStatus.ok === false
                    ? 'var(--color-error-text)'
                    : 'var(--color-text-secondary)',
            }}
          >
            {testStatus.message}
          </div>
        )}
      </Field>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: 12,
        }}
      >
        <Field label="Authority Mode" htmlFor="ps-net-authority">
          <select
            id="ps-net-authority"
            className="ps-input"
            value={config.authority}
            onChange={e => update('authority', e.target.value)}
          >
            <option value="client">Client (Server-authoritative)</option>
            <option value="host">Host (Live session host)</option>
            <option value="server">Server</option>
          </select>
        </Field>

        <Field label="Sync Mode" htmlFor="ps-net-sync">
          <select
            id="ps-net-sync"
            className="ps-input"
            value={config.syncMode}
            onChange={e => update('syncMode', e.target.value)}
          >
            <option value="realtime">Realtime State Sync</option>
            <option value="turn-batch">Tactical Turn-Batch Sync</option>
            <option value="hybrid">Hybrid (Realtime + Turn Lock)</option>
          </select>
        </Field>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
          gap: 12,
        }}
      >
        <Field label="Default Room" htmlFor="ps-net-room">
          <Input
            id="ps-net-room"
            type="text"
            value={config.room}
            onChange={e => update('room', e.target.value)}
          />
        </Field>

        <Field label="Tick Rate (Hz)" htmlFor="ps-net-tick">
          <Input
            id="ps-net-tick"
            type="number"
            min={1}
            max={120}
            value={config.tickRate}
            onChange={e => update('tickRate', Number(e.target.value))}
          />
        </Field>

        <Field label="Max Players" htmlFor="ps-net-players">
          <Input
            id="ps-net-players"
            type="number"
            min={1}
            max={64}
            value={config.maxPlayers}
            onChange={e => update('maxPlayers', Number(e.target.value))}
          />
        </Field>
      </div>

      <label className="ps-checkbox">
        <input
          type="checkbox"
          checked={Boolean(config.reconnect)}
          onChange={e => update('reconnect', e.target.checked)}
        />
        Auto-reconnect on disconnect (every {config.reconnectIntervalMs}ms)
      </label>

      <label className="ps-checkbox">
        <input
          type="checkbox"
          checked={config.chatEnabled !== false}
          onChange={e => update('chatEnabled', e.target.checked)}
        />
        Enable live multiplayer Zone Chat (<code>pixos.open_chat</code> /{' '}
        <code>pixos.send_chat</code>)
      </label>

      {error && <div className="ps-field-error">{error}</div>}

      <section
        aria-label="Self-Hosted Server, LAN QR and Local Git Sync"
        style={{
          marginTop: 14,
          padding: 12,
          borderRadius: 'var(--radius-md, 8px)',
          border: '1px solid var(--color-border-subtle)',
          background: 'var(--color-bg-elevated)',
          display: 'grid',
          gridTemplateColumns: 'auto minmax(0, 1fr)',
          gap: 12,
          alignItems: 'center',
        }}
      >
        <img
          src={lanQrDataUri}
          alt="LAN Join QR code"
          width={112}
          height={112}
          style={{
            borderRadius: 6,
            border: '1px solid var(--color-border-subtle)',
            background: '#ffffff',
          }}
        />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 0 }}>
          <strong style={{ fontSize: 13 }}>Self-Hosted Server, LAN QR &amp; Local Git Sync</strong>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
            <code
              style={{
                fontSize: 11,
                padding: '3px 6px',
                borderRadius: 4,
                background: 'var(--color-bg-base)',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                maxWidth: '100%',
              }}
            >
              {lanJoinUrl}
            </code>
            <Button variant="secondary" size="small" onClick={handleCopyJoinLink}>
              Copy Join Link
            </Button>
          </div>
          <div style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
            Export a ready-to-run <strong>Self-Hosted Multiplayer Server Bundle (.zip)</strong> from
            Export (includes <code>Dockerfile</code>, <code>docker-compose.yml</code>, and{' '}
            <code>server.mjs</code>), or launch directly with{' '}
            <code>npx pixospritz-server --port 8080</code>.
          </div>
          <details style={{ fontSize: 11, color: 'var(--color-text-secondary)' }}>
            <summary style={{ cursor: 'pointer', fontWeight: 600 }}>
              Local Folder Git Sync Tip
            </summary>
            <p style={{ margin: '4px 0 0' }}>
              Unzip your <code>.pxz</code> cartridge into a local folder and track it with Git:{' '}
              <code>unzip game.pxz -d project &amp;&amp; cd project &amp;&amp; git init</code>.
            </p>
          </details>
        </div>
      </section>
    </Modal>
  );
}
