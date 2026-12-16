/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useState, useEffect, useCallback, useRef } from 'react';
import PropTypes from 'prop-types';
import { Bug, Flag, Layers, Activity, Save, Terminal, X, Play } from 'lucide-react';
import PixoScriptInterpreter from 'pixospritz-core/engine/scripting/PixoScriptInterpreter.js';

const TABS = [
  { id: 'flags', label: 'Flags', icon: Flag },
  { id: 'repl', label: 'Lua REPL', icon: Terminal },
  { id: 'overlays', label: 'Overlays', icon: Layers },
  { id: 'profiler', label: 'Profiler', icon: Activity },
  { id: 'saves', label: 'Saves', icon: Save },
];

/**
 * In-Player DevTools Drawer for Studio SceneTest playtest sessions.
 * Provides live Flag inspection/editing, Lua REPL console, walkability/height/hitbox overlays,
 * draw-call/frame-time profiler, and save-slot state viewer.
 * @param {{ engineRef: Record<string, any>, fps: number, onClose: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function PlaytestDevTools({ engineRef, fps, onClose }) {
  const [activeTab, setActiveTab] = useState('flags');
  const [flags, setFlags] = useState({});
  const [flagDrafts, setFlagDrafts] = useState({});
  const [focusedFlagKey, setFocusedFlagKey] = useState(null);
  const [newFlagKey, setNewFlagKey] = useState('');
  const [newFlagVal, setNewFlagVal] = useState('');
  const [replInput, setReplInput] = useState('');
  const [replHistory, setReplHistory] = useState([]);
  const replInterpRef = useRef({ engine: null, interp: null });
  const [heightOverlay, setHeightOverlay] = useState(false);
  const [hitboxOverlay, setHitboxOverlay] = useState(false);
  const [timeScale, setTimeScale] = useState(1);
  const [shadowsEnabled, setShadowsEnabled] = useState(true);
  const [spriteShadowMode, setSpriteShadowMode] = useState('directional');
  const [shadowStrength, setShadowStrength] = useState(0.55);
  const [profiler, setProfiler] = useState({
    simTick: 0,
    drawCalls: 0,
    triangles: 0,
    programs: 0,
    buffers: 0,
    textures: 0,
    bodies: 0,
    triggers: 0,
    particles: 0,
  });
  const [saveSlots, setSaveSlots] = useState([]);

  // Refresh live engine state every 350ms while DevTools drawer is open
  useEffect(() => {
    const sync = () => {
      const eng = engineRef?.current;
      if (!eng) return;
      if (eng.store?.all) {
        const nextFlags = { ...eng.store.all() };
        setFlags(nextFlags);
        setFlagDrafts(prev => {
          const updated = {};
          for (const [k, v] of Object.entries(nextFlags)) {
            updated[k] =
              focusedFlagKey === k && k in prev
                ? prev[k]
                : typeof v === 'object'
                  ? JSON.stringify(v)
                  : String(v);
          }
          return updated;
        });
      }
      setHeightOverlay(Boolean(eng.debugHeightOverlay));
      setHitboxOverlay(Boolean(eng.debugHitboxes));
      setTimeScale(eng.timeScale ?? 1);
      const shadowCfg = eng.renderManager?.shadowManager?.config;
      if (shadowCfg) {
        setShadowsEnabled(shadowCfg.enabled !== false);
        setSpriteShadowMode(
          shadowCfg.spriteShadowMode === 'pixel-vfx' ? 'pixel-vfx' : 'directional'
        );
        setShadowStrength(typeof shadowCfg.strength === 'number' ? shadowCfg.strength : 0.55);
      }

      const rm = eng.renderManager;
      const statsSnap = rm?.getStats?.() || rm?.stats?.snapshot?.() || rm?.stats || {};
      const dbg = rm?.debug || {};
      const totalDraws = (dbg.tilesDrawn || 0) + (dbg.spritesDrawn || 0) + (dbg.objectsDrawn || 0);
      setProfiler({
        simTick: eng.simTick ?? 0,
        drawCalls: statsSnap.drawCalls ?? rm?.drawCalls ?? totalDraws,
        triangles: statsSnap.triangles ?? (dbg.tilesDrawn || 0) * 2,
        programs: statsSnap.programs ?? 0,
        buffers: statsSnap.buffers ?? 0,
        textures: statsSnap.textures ?? 0,
        bodies:
          (eng.physicsManager?.bodies?.length || 0) +
          (eng.physicsManager?.staticBodies?.length || 0),
        triggers: eng.physicsManager?.triggerVolumes?.size || 0,
        particles: eng.renderManager?.particleManager?.particles?.length || 0,
      });

      if (eng.saveManager?.getSlots) {
        setSaveSlots([...eng.saveManager.getSlots()]);
      }
    };
    sync();
    const id = setInterval(sync, 350);
    return () => clearInterval(id);
  }, [engineRef, focusedFlagKey]);

  const handleSetFlag = useCallback(
    (key, rawValue) => {
      const eng = engineRef?.current;
      if (!eng?.store?.set || !key) return;
      let parsed = rawValue;
      if (rawValue === 'true') parsed = true;
      else if (rawValue === 'false') parsed = false;
      else if (rawValue !== '' && !Number.isNaN(Number(rawValue))) parsed = Number(rawValue);
      eng.store.set(key, parsed);
      setFlags({ ...eng.store.all() });
    },
    [engineRef]
  );

  const handleAddFlag = useCallback(
    e => {
      e.preventDefault();
      if (!newFlagKey.trim()) return;
      handleSetFlag(newFlagKey.trim(), newFlagVal.trim());
      setNewFlagKey('');
      setNewFlagVal('');
    },
    [newFlagKey, newFlagVal, handleSetFlag]
  );

  const handleRunRepl = useCallback(
    async e => {
      e.preventDefault();
      const code = replInput.trim();
      if (!code) return;
      const eng = engineRef?.current;
      if (!eng) {
        setReplHistory(prev => [...prev, { code, output: 'Engine not running', error: true }]);
        return;
      }
      try {
        if (replInterpRef.current.engine !== eng || !replInterpRef.current.interp) {
          const interp = new PixoScriptInterpreter(eng);
          interp.initLibrary();
          replInterpRef.current = { engine: eng, interp };
        }
        const interp = replInterpRef.current.interp;
        const zone = eng.spritz?.world?.currentZone || null;
        interp.setScope({ _this: zone, zone, map: zone });
        const res = await interp.run(code);
        const out =
          res === undefined
            ? 'ok'
            : typeof res === 'object' && typeof res.toObject === 'function'
              ? JSON.stringify(res.toObject())
              : typeof res === 'object'
                ? JSON.stringify(res)
                : String(res);
        setReplHistory(prev => [...prev.slice(-39), { code, output: out, error: false }]);
      } catch (err) {
        setReplHistory(prev => [
          ...prev.slice(-39),
          { code, output: err?.message || String(err), error: true },
        ]);
      }
      setReplInput('');
    },
    [engineRef, replInput]
  );

  const toggleHeightOverlay = () => {
    const eng = engineRef?.current;
    if (!eng) return;
    eng.debugHeightOverlay = !eng.debugHeightOverlay;
    setHeightOverlay(eng.debugHeightOverlay);
  };

  const toggleHitboxOverlay = () => {
    const eng = engineRef?.current;
    if (!eng) return;
    eng.debugHitboxes = !eng.debugHitboxes;
    setHitboxOverlay(eng.debugHitboxes);
  };

  const applyTimeScale = val => {
    const eng = engineRef?.current;
    if (!eng) return;
    eng.setTimeScale?.(val, 0);
    setTimeScale(val);
  };

  const applyShadowConfig = patch => {
    const eng = engineRef?.current;
    if (!eng) return;
    if (typeof eng.setShadows === 'function') {
      eng.setShadows(patch);
    } else if (eng.renderManager?.shadowManager?.configure) {
      eng.renderManager.shadowManager.configure(patch);
    }
    if (patch.enabled !== undefined) setShadowsEnabled(Boolean(patch.enabled));
    if (patch.spriteShadowMode !== undefined) setSpriteShadowMode(patch.spriteShadowMode);
    if (patch.strength !== undefined) setShadowStrength(Number(patch.strength));
  };

  return (
    <aside
      className="ps-devtools-drawer"
      aria-label="Playtest DevTools"
      style={{
        width: 310,
        minWidth: 280,
        background: 'var(--color-bg-surface)',
        borderLeft: '1px solid var(--color-border-subtle)',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'var(--font-sans)',
        fontSize: 'var(--text-sm)',
        color: 'var(--color-text-primary)',
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 10px',
          borderBottom: '1px solid var(--border-subtle, #334155)',
          fontWeight: 700,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
          <Bug size={13} /> DevTools
        </span>
        <button type="button" className="ps-btn-icon" onClick={onClose} title="Close DevTools">
          <X size={13} />
        </button>
      </div>

      <div
        style={{
          display: 'flex',
          gap: 2,
          padding: '4px 6px',
          borderBottom: '1px solid var(--border-subtle, #334155)',
          overflowX: 'auto',
        }}
      >
        {TABS.map(tab => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '4px 7px',
                fontSize: 11,
                borderRadius: 4,
                border: 'none',
                cursor: 'pointer',
                background: active ? 'rgba(56, 189, 248, 0.2)' : 'transparent',
                color: active ? '#38bdf8' : 'inherit',
                fontWeight: active ? 700 : 500,
              }}
            >
              <Icon size={11} />
              {tab.label}
            </button>
          );
        })}
      </div>

      <div style={{ flex: 1, overflowY: 'auto', padding: 10 }}>
        {activeTab === 'flags' && (
          <div>
            <form onSubmit={handleAddFlag} style={{ display: 'flex', gap: 4, marginBottom: 8 }}>
              <input
                className="ps-input"
                placeholder="flag key"
                value={newFlagKey}
                onChange={e => setNewFlagKey(e.target.value)}
                style={{ flex: 1, fontSize: 11, padding: '3px 6px' }}
              />
              <input
                className="ps-input"
                placeholder="value"
                value={newFlagVal}
                onChange={e => setNewFlagVal(e.target.value)}
                style={{ width: 70, fontSize: 11, padding: '3px 6px' }}
              />
              <button type="submit" className="ps-btn" style={{ padding: '3px 8px', fontSize: 11 }}>
                Set
              </button>
            </form>
            {Object.keys(flags).length === 0 ? (
              <div style={{ opacity: 0.6 }}>No flags set yet.</div>
            ) : (
              Object.entries(flags).map(([k, v]) => (
                <div
                  key={k}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '4px 0',
                    borderBottom: '1px solid rgba(148,163,184,0.14)',
                  }}
                >
                  <code style={{ fontSize: 11, color: '#93c5fd' }}>{k}</code>
                  <input
                    className="ps-input"
                    aria-label={`Flag ${k}`}
                    value={flagDrafts[k] ?? (typeof v === 'object' ? JSON.stringify(v) : String(v))}
                    onFocus={() => setFocusedFlagKey(k)}
                    onChange={e => setFlagDrafts(prev => ({ ...prev, [k]: e.target.value }))}
                    onBlur={e => {
                      setFocusedFlagKey(null);
                      handleSetFlag(k, e.target.value);
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur();
                      }
                    }}
                    style={{ width: 110, fontSize: 11, padding: '2px 5px' }}
                  />
                </div>
              ))
            )}
          </div>
        )}

        {activeTab === 'repl' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, height: '100%' }}>
            <div
              style={{
                flex: 1,
                minHeight: 140,
                maxHeight: 280,
                overflowY: 'auto',
                background: 'rgba(0,0,0,0.35)',
                borderRadius: 6,
                padding: 8,
                fontFamily: 'var(--font-mono)',
                fontSize: 11,
              }}
            >
              {replHistory.length === 0 ? (
                <div style={{ opacity: 0.55 }}>
                  Run PixoScript (e.g. <code>return pixos.get_flag(&apos;gold&apos;)</code>)
                </div>
              ) : (
                replHistory.map((item, idx) => (
                  <div key={idx} style={{ marginBottom: 6 }}>
                    <div style={{ color: '#94a3b8' }}>&gt; {item.code}</div>
                    <div style={{ color: item.error ? '#f87171' : '#86efac' }}>{item.output}</div>
                  </div>
                ))
              )}
            </div>
            <form onSubmit={handleRunRepl} style={{ display: 'flex', gap: 4 }}>
              <input
                className="ps-input"
                aria-label="Lua REPL input"
                placeholder="pixos.set_flag('hp', 99)"
                value={replInput}
                onChange={e => setReplInput(e.target.value)}
                style={{
                  flex: 1,
                  fontFamily: 'var(--font-mono)',
                  fontSize: 11,
                  padding: '4px 6px',
                }}
              />
              <button type="submit" className="ps-btn" style={{ padding: '4px 8px' }}>
                <Play size={11} />
              </button>
            </form>
          </div>
        )}

        {activeTab === 'overlays' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={heightOverlay} onChange={toggleHeightOverlay} />
              <span>Walkability &amp; Elevation Height Overlay</span>
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
              <input type="checkbox" checked={hitboxOverlay} onChange={toggleHitboxOverlay} />
              <span>2.5D Physics Hitbox &amp; Trigger Overlay</span>
            </label>
            <div
              style={{
                paddingTop: 8,
                borderTop: '1px solid var(--color-border-subtle)',
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={shadowsEnabled}
                  onChange={e => applyShadowConfig({ enabled: e.target.checked })}
                />
                <span>Dynamic Shadows</span>
              </label>
              {shadowsEnabled && (
                <>
                  <div>
                    <div style={{ marginBottom: 4, opacity: 0.75 }}>Sprite Shadow Style</div>
                    <div style={{ display: 'flex', gap: 4 }}>
                      {[
                        { id: 'directional', label: 'Directional' },
                        { id: 'pixel-vfx', label: 'Pixel VFX' },
                      ].map(opt => (
                        <button
                          key={opt.id}
                          type="button"
                          className={`ps-btn${spriteShadowMode === opt.id ? ' ps-btn-primary' : ' ps-btn-secondary'}`}
                          onClick={() => applyShadowConfig({ spriteShadowMode: opt.id })}
                          style={{ fontSize: 11, padding: '3px 8px' }}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <label style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                    <span style={{ opacity: 0.75 }}>
                      Shadow Strength ({shadowStrength.toFixed(2)})
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={1}
                      step={0.02}
                      value={shadowStrength}
                      onChange={e => applyShadowConfig({ strength: parseFloat(e.target.value) })}
                    />
                  </label>
                </>
              )}
            </div>
            <div style={{ paddingTop: 8, borderTop: '1px solid var(--color-border-subtle)' }}>
              <div style={{ marginBottom: 4, opacity: 0.75 }}>
                Simulation Time Scale: {timeScale}x
              </div>
              <div style={{ display: 'flex', gap: 4 }}>
                {[0.25, 0.5, 1, 2].map(s => (
                  <button
                    key={s}
                    type="button"
                    className={`ps-btn${timeScale === s ? ' ps-btn-secondary' : ''}`}
                    onClick={() => applyTimeScale(s)}
                    style={{ fontSize: 11, padding: '3px 8px' }}
                  >
                    {s}x
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {activeTab === 'profiler' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: '6px 12px' }}>
            <span style={{ opacity: 0.7 }}>FPS</span>
            <strong>{fps ?? '—'}</strong>
            <span style={{ opacity: 0.7 }}>Fixed Sim Tick (60Hz)</span>
            <strong>{profiler.simTick}</strong>
            <span style={{ opacity: 0.7 }}>Draw Calls (Scene)</span>
            <strong>{profiler.drawCalls}</strong>
            <span style={{ opacity: 0.7 }}>Est. Tile Triangles</span>
            <strong>{profiler.triangles}</strong>
            <span style={{ opacity: 0.7 }}>GL Programs / Buffers / Tex</span>
            <strong>
              {profiler.programs} / {profiler.buffers} / {profiler.textures}
            </strong>
            <span style={{ opacity: 0.7 }}>Physics Bodies</span>
            <strong>{profiler.bodies}</strong>
            <span style={{ opacity: 0.7 }}>Trigger Volumes</span>
            <strong>{profiler.triggers}</strong>
            <span style={{ opacity: 0.7 }}>Active Particles</span>
            <strong>{profiler.particles}</strong>
          </div>
        )}

        {activeTab === 'saves' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <button
              type="button"
              className="ps-btn"
              onClick={async () => {
                await engineRef?.current?.saveManager?.quickSave?.();
                setSaveSlots([...(engineRef?.current?.saveManager?.getSlots?.() || [])]);
              }}
            >
              Quick Save (Slot 0)
            </button>
            {saveSlots.length === 0 ? (
              <div style={{ opacity: 0.6 }}>No save slots recorded yet.</div>
            ) : (
              saveSlots.map(slot => (
                <div
                  key={slot.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '6px 8px',
                    borderRadius: 6,
                    background: 'rgba(148,163,184,0.1)',
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{slot.name || `Slot ${slot.id}`}</div>
                    <div style={{ fontSize: 10, opacity: 0.7 }}>
                      {slot.zone || 'unknown'} · {slot.branch || 'main'}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="ps-btn"
                    style={{ fontSize: 11, padding: '2px 8px' }}
                    onClick={() => engineRef?.current?.saveManager?.loadGame?.(slot.id)}
                  >
                    Load
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}

PlaytestDevTools.propTypes = {
  engineRef: PropTypes.shape({ current: PropTypes.any }),
  fps: PropTypes.number,
  onClose: PropTypes.func,
};
