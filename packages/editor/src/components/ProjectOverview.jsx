/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Project Linkage Overview
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
 * Visual overview of the game package, manifest settings, world
 * graph linkages, map portals, entity behaviors, and asset health.
 */

import { useState, useEffect, useMemo } from 'react';
import PropTypes from 'prop-types';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  DoorOpen,
  FileCode2,
  Gamepad2,
  LayoutTemplate,
  Map as MapIcon,
  Package,
  Play,
  Plus,
  Settings,
  Sparkles,
  Star,
} from 'lucide-react';
import { Button } from '@pixospritz/ui/studio';
import { validateSemantics } from 'pixospritz-specs/semantic';
import './ProjectOverview.css';

/**
 * Renders the ProjectOverview component.
 * @param {{ zip: Record<string, any>, onOpenMap: Function, onInspectPortal: Function, onOpenTriggerDrawer: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function ProjectOverview({
  zip,
  onOpenMap,
  onInspectPortal,
  onOpenTriggerDrawer,
  onOpenSettings,
  onOpenHudStudio,
  onTestScene,
  onExport,
  onAddAsset,
  onCreatePortalLink,
}) {
  const [manifest, setManifest] = useState(null);
  const [mapsData, setMapsData] = useState([]);
  const [allFiles, setAllFiles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [linkSourceMap, setLinkSourceMap] = useState('');
  const [linkTargetMap, setLinkTargetMap] = useState('');
  const [linkPortalId, setLinkPortalId] = useState('');
  const [bidirectionalLink, setBidirectionalLink] = useState(true);
  const [linkingBusy, setLinkingBusy] = useState(false);
  const [graphLinkMode, setGraphLinkMode] = useState(false);
  const [graphLinkFrom, setGraphLinkFrom] = useState(null);

  useEffect(() => {
    let active = true;

    /**
     * Handles analyze project.
     * @returns {Promise<void>}
     */
    async function analyzeProject() {
      if (!zip) {
        setManifest(null);
        setMapsData([]);
        setAllFiles([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      const files = [];
      const walk = (node, prefix = '') => {
        for (const child of node?.children || []) {
          const path = child.fullName || (prefix ? `${prefix}/${child.name}` : child.name);
          if (child.directory) {
            walk(child, path);
          } else {
            files.push({ path, entry: child });
          }
        }
      };
      walk(zip.root || zip, '');

      const manifestFile = files.find(
        f => f.path === 'manifest.json' || f.path.endsWith('/manifest.json')
      );
      let manifestObj = null;
      if (manifestFile) {
        try {
          const txt = manifestFile.entry.getText
            ? await manifestFile.entry.getText()
            : await manifestFile.entry.async('string');
          manifestObj = JSON.parse(txt);
        } catch (e) {
          console.warn('[ProjectOverview] Error parsing manifest.json:', e);
        }
      }

      const mapFiles = files.filter(
        f => f.path.startsWith('maps/') && f.path.endsWith('/map.json')
      );
      const parsedMaps = [];

      for (const mf of mapFiles) {
        try {
          const txt = mf.entry.getText ? await mf.entry.getText() : await mf.entry.async('string');
          const data = JSON.parse(txt);
          const parts = mf.path.split('/');
          const mapId = parts.length >= 3 ? parts[1] : data.name || parts[0];
          const sprites = Array.isArray(data.sprites) ? data.sprites : [];
          const explicitPortals = Array.isArray(data.portals) ? data.portals : [];
          const spritePortals = sprites
            .filter(s => Array.isArray(s.zones) && s.zones.length > 0)
            .map(s => ({
              id: s.id,
              x: typeof s.pos === 'number' ? s.pos : (s.pos?.[0] ?? 0),
              y: typeof s.pos === 'number' ? 0 : (s.pos?.[1] ?? 0),
              targetMap: s.zones[0],
              targetPortal: s.targetPortal || null,
              transitionEffect: s.transition?.effect || 'fade',
              type: s.type || 'portal',
            }));
          const combinedPortals = [...explicitPortals, ...spritePortals];

          parsedMaps.push({
            id: mapId,
            path: mf.path,
            name: data.name || mapId,
            description: data.description || '',
            tileset: data.tileset || null,
            mode: data.mode || null,
            bounds: data.bounds || [0, 0, 10, 10],
            sprites,
            portals: combinedPortals,
            lights: Array.isArray(data.lights) ? data.lights : [],
            entry: mf.entry,
          });
        } catch (e) {
          console.warn('[ProjectOverview] Error reading map:', mf.path, e);
        }
      }

      if (active) {
        const initialSet = new Set(manifestObj?.initialZones || []);
        parsedMaps.sort((a, b) => {
          const aInit = initialSet.has(a.id) ? 0 : 1;
          const bInit = initialSet.has(b.id) ? 0 : 1;
          if (aInit !== bInit) return aInit - bInit;
          return a.id.localeCompare(b.id);
        });
        setManifest(manifestObj || { title: 'Untitled Game', version: '1.0.0', initialZones: [] });
        setMapsData(parsedMaps);
        setAllFiles(files.map(f => f.path));
        setLoading(false);
      }
    }

    analyzeProject();

    return () => {
      active = false;
    };
  }, [zip]);

  const portalsByMap = useMemo(() => {
    const map = {};
    for (const m of mapsData) {
      map[m.id] = m.portals || [];
    }
    return map;
  }, [mapsData]);

  const validationReport = useMemo(() => {
    if (!manifest) return { valid: true, issues: [] };
    try {
      const sem = validateSemantics(manifest, { archiveFiles: allFiles });
      const issues = Array.isArray(sem) ? sem : sem?.issues || [];
      return {
        valid: !issues.some(i => i.severity === 'error'),
        issues,
      };
    } catch {
      return { valid: true, issues: [] };
    }
  }, [manifest, allFiles]);

  const initialZones = useMemo(() => manifest?.initialZones || [], [manifest]);

  const totalPortals = useMemo(
    () => mapsData.reduce((acc, m) => acc + (m.portals?.length || 0), 0),
    [mapsData]
  );

  const totalSprites = useMemo(
    () => mapsData.reduce((acc, m) => acc + (m.sprites?.length || 0), 0),
    [mapsData]
  );

  const scriptCount = useMemo(
    () => allFiles.filter(f => f.endsWith('.pxs') || f.endsWith('.lua')).length,
    [allFiles]
  );

  if (loading) {
    return (
      <div className="project-overview" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <p>Analyzing project linkages and assets…</p>
      </div>
    );
  }

  return (
    <div className="project-overview">
      {/* Top Header Banner */}
      <div className="project-overview__header">
        <div className="project-overview__meta">
          <h1>
            <Gamepad2 size={20} aria-hidden="true" />
            <span>{manifest?.title || 'Game Project'}</span>
            <span className="project-overview__badge">v{manifest?.version || '1.0.0'}</span>
          </h1>
          <p className="project-overview__desc">
            {manifest?.description ||
              'No description provided. Open Project Settings to edit package metadata.'}
          </p>
        </div>
        <div className="project-overview__quick-actions">
          {onTestScene && (
            <Button
              appearance="primary"
              size="sm"
              onClick={() => onTestScene(initialZones[0] || mapsData[0]?.id || 'battle')}
              title="Test scene in WebGL engine"
            >
              <Play size={13} aria-hidden="true" />
              Test Zone
            </Button>
          )}
          {onOpenSettings && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={onOpenSettings}
              title="Edit manifest.json"
            >
              <Settings size={13} aria-hidden="true" />
              Settings
            </Button>
          )}
          {onOpenHudStudio && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={onOpenHudStudio}
              title="Customize HUD layout, themes & ornaments"
            >
              <LayoutTemplate size={13} aria-hidden="true" />
              HUD &amp; Theme
            </Button>
          )}
          {onExport && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={onExport}
              title="Export package as .pxz or .zip"
            >
              <Package size={13} aria-hidden="true" />
              Export
            </Button>
          )}
          {onOpenTriggerDrawer && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={onOpenTriggerDrawer}
              title="Inspect all wired scripts & cutscenes across maps"
            >
              <FileCode2 size={13} aria-hidden="true" />
              Triggers
            </Button>
          )}
          {onAddAsset && (
            <Button appearance="subtle" size="sm" onClick={onAddAsset} title="Add asset to project">
              <Plus size={13} aria-hidden="true" />
              New Asset
            </Button>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="project-overview__stats-grid">
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Maps / Zones</span>
          <span className="project-overview__stat-val">
            <MapIcon size={16} aria-hidden="true" /> {mapsData.length}
          </span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Doorways / Portals</span>
          <span className="project-overview__stat-val">
            <DoorOpen size={16} aria-hidden="true" /> {totalPortals}
          </span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Characters & Objects</span>
          <span className="project-overview__stat-val">
            <Sparkles size={16} aria-hidden="true" /> {totalSprites}
          </span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">PixoScript / Lua</span>
          <span className="project-overview__stat-val">
            <FileCode2 size={16} aria-hidden="true" /> {scriptCount}
          </span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Linkage Integrity</span>
          <span
            className="project-overview__stat-val"
            style={{
              color: validationReport.valid ? 'var(--color-brand-secondary)' : 'var(--color-error)',
            }}
          >
            {validationReport.valid ? (
              <>
                <CheckCircle2 size={16} aria-hidden="true" /> Verified
              </>
            ) : (
              <>
                <AlertTriangle size={16} aria-hidden="true" /> Issues
              </>
            )}
          </span>
        </div>
      </div>

      {/* Game Loop & Creator Journey Mental Model */}
      {(() => {
        const modeNames = Array.isArray(manifest?.modes) ? manifest.modes : [];
        const hasTitleMode = modeNames.some(m => /^(title|start|menu|launch)/i.test(String(m)));
        const charCount = allFiles.filter(f => /^characters\/.*\.json$/i.test(f)).length;
        const cutsceneCount = allFiles.filter(f => f.endsWith('.pxc')).length;
        const stages = [
          {
            step: '1',
            title: 'Launch & Start Menu',
            detail: hasTitleMode
              ? 'Title screen mode configured (New Game / Continue .pxa)'
              : 'Add a "title" mode for Start Menu, Settings & .pxa Load',
            ok: hasTitleMode,
            actionLabel: hasTitleMode ? 'Settings' : 'Configure Launch',
            onClick: onOpenSettings,
          },
          {
            step: '2',
            title: 'Levels & Multi-Level World',
            detail: `${mapsData.length} zone${mapsData.length === 1 ? '' : 's'} · ${totalPortals} portal${totalPortals === 1 ? '' : 's'} · Start: ${initialZones[0] || 'unset'}`,
            ok: mapsData.length > 0 && initialZones.length > 0,
            actionLabel: mapsData[0] ? 'Edit Start Map' : 'Add Map',
            onClick: () =>
              mapsData[0] ? onOpenMap?.(mapsData[0].entry || mapsData[0].path) : onAddAsset?.(),
          },
          {
            step: '3',
            title: 'Cast & Playable Avatar (.pxa)',
            detail: `${charCount} character sheet${charCount === 1 ? '' : 's'} · ${totalSprites} placed actors`,
            ok: charCount > 0 || totalSprites > 0,
            actionLabel: 'Add Character',
            onClick: onAddAsset,
          },
          {
            step: '4',
            title: 'Game Modes & Loop',
            detail:
              modeNames.length > 0
                ? `Modes: ${modeNames.join(', ')}`
                : 'Wire Explore, Battle, Tactics, Action, Platformer, Puzzle or Story',
            ok: modeNames.length > 0,
            actionLabel: 'Triggers & Logic',
            onClick: onOpenTriggerDrawer,
          },
          {
            step: '5',
            title: 'Cutscenes, VFX & HUD',
            detail: `${cutsceneCount} cutscene${cutsceneCount === 1 ? '' : 's'} (.pxc) · Theme & HUD ready`,
            ok: cutsceneCount > 0 || Boolean(manifest?.hud),
            actionLabel: 'HUD & Theme',
            onClick: onOpenHudStudio,
          },
        ];
        return (
          <div className="project-overview__section" aria-label="Game loop journey">
            <div className="project-overview__section-title">
              <span>Game Loop &amp; Incremental Creator Journey</span>
              <span className="project-overview__section-subtitle">
                Build your game step by step: Boot Screen → Levels → Playable Avatar (.pxa) → Modes
                → Cutscenes &amp; Polish.
              </span>
            </div>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                gap: 10,
              }}
            >
              {stages.map(st => (
                <div
                  key={st.step}
                  className="project-overview__stat-card"
                  style={{
                    gap: 6,
                    justifyContent: 'space-between',
                    borderColor: st.ok
                      ? 'var(--color-brand-secondary, #4ade80)'
                      : 'var(--color-border-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        fontSize: 12,
                        fontWeight: 600,
                      }}
                    >
                      <span>
                        {st.step}. {st.title}
                      </span>
                      <span
                        style={{
                          fontSize: 10,
                          color: st.ok
                            ? 'var(--color-brand-secondary, #4ade80)'
                            : 'var(--color-text-tertiary)',
                        }}
                      >
                        {st.ok ? '✓ Ready' : '○ Next'}
                      </span>
                    </div>
                    <span
                      style={{
                        fontSize: 11,
                        color: 'var(--color-text-secondary)',
                        lineHeight: 1.4,
                      }}
                    >
                      {st.detail}
                    </span>
                  </div>
                  {st.onClick && (
                    <div>
                      <Button size="xs" appearance="subtle" onClick={st.onClick}>
                        {st.actionLabel}
                      </Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })()}

      {/* World Map & Linkages Grid */}
      <div className="project-overview__section">
        <div className="project-overview__section-title">
          <span>World Map Connections & Linkages</span>
          <span className="project-overview__section-subtitle">
            Doorway portals connect maps into a shared, traversable game world.
          </span>
        </div>

        {onCreatePortalLink && mapsData.length > 0 && (
          <div className="project-overview__portal-builder">
            <strong style={{ fontSize: 12, color: 'var(--color-text-primary)' }}>Link Maps:</strong>
            <select
              aria-label="Source map"
              value={linkSourceMap || mapsData[0]?.id || ''}
              onChange={e => setLinkSourceMap(e.target.value)}
            >
              {mapsData.map(m => (
                <option key={m.id} value={m.id}>
                  From: {m.name || m.id}
                </option>
              ))}
            </select>
            <ArrowRight size={13} aria-hidden="true" />
            <select
              aria-label="Target map"
              value={linkTargetMap || mapsData[Math.min(1, mapsData.length - 1)]?.id || ''}
              onChange={e => setLinkTargetMap(e.target.value)}
            >
              {mapsData.map(m => (
                <option key={m.id} value={m.id}>
                  To: {m.name || m.id}
                </option>
              ))}
            </select>
            <input
              type="text"
              aria-label="Portal ID"
              value={linkPortalId}
              onChange={e => setLinkPortalId(e.target.value)}
              placeholder="Portal ID (optional)"
              style={{ width: 140 }}
            />
            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11,
                color: 'var(--color-text-secondary)',
                cursor: 'pointer',
              }}
              title="Also create a matching return portal in the target map"
            >
              <input
                type="checkbox"
                checked={bidirectionalLink}
                onChange={e => setBidirectionalLink(e.target.checked)}
              />
              Two-way
            </label>
            <Button
              size="sm"
              appearance="secondary"
              disabled={linkingBusy}
              onClick={async () => {
                const src = linkSourceMap || mapsData[0]?.id;
                const dst = linkTargetMap || mapsData[Math.min(1, mapsData.length - 1)]?.id;
                if (!src || !dst) return;
                setLinkingBusy(true);
                try {
                  await onCreatePortalLink({
                    sourceMapId: src,
                    targetMapId: dst,
                    portalId: linkPortalId.trim() || `portal_to_${dst}`,
                  });
                  if (bidirectionalLink && src !== dst) {
                    await onCreatePortalLink({
                      sourceMapId: dst,
                      targetMapId: src,
                      portalId: `portal_to_${src}`,
                    });
                  }
                  setLinkPortalId('');
                } finally {
                  setLinkingBusy(false);
                }
              }}
            >
              <Plus size={12} aria-hidden="true" />
              Create Portal Link
            </Button>
          </div>
        )}

        {mapsData.length > 0 &&
          (() => {
            const incomingCount = new Map(mapsData.map(m => [m.id, 0]));
            mapsData.forEach(m => {
              (m.portals || []).forEach(p => {
                if (p.targetMap && incomingCount.has(p.targetMap) && p.targetMap !== m.id) {
                  incomingCount.set(p.targetMap, (incomingCount.get(p.targetMap) || 0) + 1);
                }
              });
            });
            const orphanIds = new Set(
              mapsData
                .filter(m => !initialZones.includes(m.id) && (incomingCount.get(m.id) || 0) === 0)
                .map(m => m.id)
            );

            const count = mapsData.length;
            const nodeW = 148;
            const nodeH = 48;
            const gapX = 72;
            const gapY = 64;
            const padX = 24;
            const padY = 28;
            const cols = Math.max(1, Math.min(4, count));
            const rows = Math.ceil(count / cols);
            const svgW = Math.max(460, padX * 2 + cols * nodeW + (cols - 1) * gapX);
            const svgH = padY * 2 + rows * nodeH + Math.max(0, rows - 1) * gapY;
            const positions = new Map();
            mapsData.forEach((m, i) => {
              const col = i % cols;
              const row = Math.floor(i / cols);
              const x = padX + col * (nodeW + gapX);
              const y = padY + row * (nodeH + gapY);
              positions.set(m.id, { x, y, cx: x + nodeW / 2, cy: y + nodeH / 2 });
            });

            const directedLinks = new Set();
            mapsData.forEach(m => {
              (m.portals || []).forEach(p => {
                if (p.targetMap) directedLinks.add(`${m.id}->${p.targetMap}`);
              });
            });

            const pairCounts = new Map();
            const edges = [];
            let oneWayCount = 0;
            let brokenEdgeCount = 0;
            mapsData.forEach(m => {
              (m.portals || []).forEach((p, idx) => {
                const from = positions.get(m.id);
                const to = p.targetMap ? positions.get(p.targetMap) : null;
                const transition = p.transitionEffect || p.transition?.effect || 'fade';
                if (from && to && m.id !== p.targetMap) {
                  const pairKey = [m.id, p.targetMap].sort().join('::');
                  const seen = pairCounts.get(pairKey) || 0;
                  pairCounts.set(pairKey, seen + 1);
                  const oneWay = !directedLinks.has(`${p.targetMap}->${m.id}`);
                  if (oneWay) oneWayCount += 1;
                  edges.push({
                    key: `${m.id}-${p.id}-${idx}`,
                    sourceMapId: m.id,
                    sourceMapPath: m.path,
                    portalId: p.id,
                    from,
                    to,
                    dangling: false,
                    oneWay,
                    transition,
                    label: `${p.id || p.targetMap} (${transition}${oneWay ? ' · 1-way' : ''})`,
                    curveSign: seen % 2 === 0 ? 1 : -1,
                    curveOffset: 22 + Math.floor(seen / 2) * 14,
                  });
                } else if (from && p.targetMap && !to) {
                  brokenEdgeCount += 1;
                  edges.push({
                    key: `${m.id}-${p.id}-${idx}`,
                    sourceMapId: m.id,
                    sourceMapPath: m.path,
                    portalId: p.id,
                    from,
                    to: { cx: from.cx + 52, cy: from.cy + 38 },
                    dangling: true,
                    oneWay: false,
                    transition,
                    label: `${p.id}: ${p.targetMap}? (broken)`,
                    curveSign: 1,
                    curveOffset: 10,
                  });
                }
              });
            });

            return (
              <div className="project-overview__topology">
                <div className="project-overview__topology-head">
                  <span className="project-overview__topology-title">
                    {graphLinkMode
                      ? graphLinkFrom
                        ? `Link mode: click destination map to link from “${graphLinkFrom}”`
                        : 'Link mode: click source map node, then destination map node'
                      : 'World Portal Graph (click a map to open, or click any edge to inspect its portal)'}
                  </span>
                  <div className="project-overview__topology-legend">
                    {onCreatePortalLink && mapsData.length > 1 && (
                      <Button
                        size="xs"
                        appearance={graphLinkMode ? 'primary' : 'subtle'}
                        onClick={() => {
                          setGraphLinkMode(v => !v);
                          setGraphLinkFrom(null);
                        }}
                      >
                        {graphLinkMode ? 'Done Linking' : 'Link on Graph'}
                      </Button>
                    )}
                    <span>★ Entry</span>
                    <span>→ 2-way</span>
                    {oneWayCount > 0 && (
                      <span style={{ color: '#e3b341' }}>⇢ {oneWayCount} 1-way</span>
                    )}
                    {brokenEdgeCount > 0 && (
                      <span style={{ color: 'var(--color-error)' }}>
                        ✕ {brokenEdgeCount} broken
                      </span>
                    )}
                    {orphanIds.size > 0 && (
                      <span style={{ color: 'var(--color-warning-text)' }}>
                        ⚠ {orphanIds.size} unreachable zone{orphanIds.size === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                </div>
                <svg
                  width={svgW}
                  height={svgH}
                  viewBox={`0 0 ${svgW} ${svgH}`}
                  role="img"
                  aria-label="World topology graph"
                  style={{ display: 'block', maxWidth: '100%' }}
                >
                  <defs>
                    <marker
                      id="px-topo-arrow"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,1 L7,4 L0,7 Z" fill="var(--color-brand-secondary)" />
                    </marker>
                    <marker
                      id="px-topo-arrow-oneway"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,1 L7,4 L0,7 Z" fill="#e3b341" />
                    </marker>
                    <marker
                      id="px-topo-arrow-warn"
                      markerWidth="8"
                      markerHeight="8"
                      refX="7"
                      refY="4"
                      orient="auto"
                    >
                      <path d="M0,1 L7,4 L0,7 Z" fill="var(--color-error)" />
                    </marker>
                  </defs>
                  {edges.map(e => {
                    const dx = e.to.cx - e.from.cx;
                    const dy = e.to.cy - e.from.cy;
                    const dist = Math.hypot(dx, dy) || 1;
                    const nx = (-dy / dist) * e.curveOffset * e.curveSign;
                    const ny = (dx / dist) * e.curveOffset * e.curveSign;
                    const mx = (e.from.cx + e.to.cx) / 2 + nx;
                    const my = (e.from.cy + e.to.cy) / 2 + ny;
                    const d = `M ${e.from.cx} ${e.from.cy} Q ${mx} ${my} ${e.to.cx} ${e.to.cy}`;
                    const strokeColor = e.dangling
                      ? 'var(--color-error)'
                      : e.oneWay
                        ? '#e3b341'
                        : 'var(--color-brand-secondary)';
                    const markerId = e.dangling
                      ? 'url(#px-topo-arrow-warn)'
                      : e.oneWay
                        ? 'url(#px-topo-arrow-oneway)'
                        : 'url(#px-topo-arrow)';
                    const lx = (e.from.cx + 2 * mx + e.to.cx) / 4;
                    const ly = (e.from.cy + 2 * my + e.to.cy) / 4;
                    return (
                      <g
                        key={e.key}
                        style={{ cursor: 'pointer' }}
                        onClick={() => {
                          if (onInspectPortal) {
                            onInspectPortal(e.sourceMapPath, e.portalId);
                          } else {
                            onOpenMap?.(e.sourceMapPath);
                          }
                        }}
                      >
                        <title>{`Inspect portal (${e.transition})`}</title>
                        <path d={d} fill="none" stroke="transparent" strokeWidth={12} />
                        <path
                          d={d}
                          aria-label={e.label}
                          fill="none"
                          stroke={strokeColor}
                          strokeWidth={1.8}
                          strokeDasharray={e.dangling ? '4 3' : e.oneWay ? '6 3' : undefined}
                          strokeOpacity={0.85}
                          markerEnd={markerId}
                        />
                        <text
                          x={lx}
                          y={ly - 4}
                          textAnchor="middle"
                          fill={strokeColor}
                          fontSize={9}
                          style={{ pointerEvents: 'none', userSelect: 'none' }}
                        >
                          {e.transition}
                          {e.oneWay ? ' (1-way)' : ''}
                          {e.dangling ? ' (!)' : ''}
                        </text>
                      </g>
                    );
                  })}
                  {mapsData.map(m => {
                    const pos = positions.get(m.id);
                    if (!pos) return null;
                    const isInit = initialZones.includes(m.id);
                    const isOrphan = orphanIds.has(m.id);
                    const isLinkOrigin = graphLinkMode && graphLinkFrom === m.id;
                    return (
                      <g
                        key={m.id}
                        className={`project-overview__topo-node${isLinkOrigin ? ' is-link-origin' : ''}`}
                        transform={`translate(${pos.x}, ${pos.y})`}
                        onClick={async () => {
                          if (graphLinkMode && onCreatePortalLink) {
                            if (!graphLinkFrom) {
                              setGraphLinkFrom(m.id);
                            } else if (graphLinkFrom === m.id) {
                              setGraphLinkFrom(null);
                            } else {
                              setLinkingBusy(true);
                              try {
                                await onCreatePortalLink({
                                  sourceMapId: graphLinkFrom,
                                  targetMapId: m.id,
                                  portalId: `portal_to_${m.id}`,
                                });
                                if (bidirectionalLink) {
                                  await onCreatePortalLink({
                                    sourceMapId: m.id,
                                    targetMapId: graphLinkFrom,
                                    portalId: `portal_to_${graphLinkFrom}`,
                                  });
                                }
                              } finally {
                                setLinkingBusy(false);
                                setGraphLinkFrom(null);
                              }
                            }
                            return;
                          }
                          onOpenMap?.(m.entry || m.path);
                        }}
                      >
                        <rect
                          width={nodeW}
                          height={nodeH}
                          rx={8}
                          fill="var(--color-bg-elevated)"
                          stroke={
                            isLinkOrigin
                              ? 'var(--color-brand-accent)'
                              : isInit
                                ? 'var(--color-brand-secondary)'
                                : isOrphan
                                  ? 'var(--color-warning)'
                                  : 'var(--color-border-strong)'
                          }
                          strokeWidth={isLinkOrigin ? 2.4 : isInit || isOrphan ? 1.8 : 1.2}
                          strokeDasharray={isLinkOrigin ? '4 2' : undefined}
                        />
                        <text
                          x={nodeW / 2}
                          y={20}
                          textAnchor="middle"
                          fill="var(--color-text-primary)"
                          fontSize={11}
                          fontWeight={600}
                        >
                          {(m.name || m.id).slice(0, 18)}
                        </text>
                        <text
                          x={nodeW / 2}
                          y={36}
                          textAnchor="middle"
                          fill={
                            isOrphan ? 'var(--color-warning-text)' : 'var(--color-text-tertiary)'
                          }
                          fontSize={9}
                        >
                          {isInit ? '★ START · ' : isOrphan ? '⚠ UNREACHABLE · ' : ''}
                          {(m.portals || []).length} portal
                          {(m.portals || []).length === 1 ? '' : 's'}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>
            );
          })()}

        {mapsData.length === 0 ? (
          <div className="project-overview__map-card">
            <p style={{ margin: '0 0 10px', color: 'var(--color-text-secondary)' }}>
              No maps found in this package yet. Create a map to start building your world.
            </p>
            {onAddAsset && (
              <Button appearance="primary" size="sm" onClick={onAddAsset}>
                <Plus size={13} aria-hidden="true" />
                Create First Map
              </Button>
            )}
          </div>
        ) : (
          <div className="project-overview__map-grid">
            {mapsData.map(m => {
              const isInitial = initialZones.includes(m.id);
              const hasIncoming = mapsData.some(
                other => other.id !== m.id && (other.portals || []).some(p => p.targetMap === m.id)
              );
              const isOrphan = !isInitial && !hasIncoming;
              const portals = m.portals || [];
              const sprites = m.sprites || [];

              return (
                <div
                  key={m.id}
                  className={`project-overview__map-card${isInitial ? ' is-initial' : ''}${isOrphan ? ' is-orphan' : ''}`}
                >
                  <div className="project-overview__map-header">
                    <span className="project-overview__map-name">
                      <MapIcon size={15} aria-hidden="true" />
                      <span>{m.name || m.id}</span>
                    </span>
                    {isInitial && (
                      <span className="project-overview__tag-initial">
                        <Star size={11} aria-hidden="true" /> START ZONE
                      </span>
                    )}
                    {isOrphan && (
                      <span
                        className="project-overview__tag-orphan"
                        title="No portal from another map leads to this zone"
                      >
                        <AlertTriangle size={11} aria-hidden="true" /> UNREACHABLE
                      </span>
                    )}
                  </div>

                  <div className="project-overview__map-details">
                    <div className="project-overview__map-detail-row">
                      <span className="project-overview__detail-label">Map ID:</span>
                      <code>{m.id}</code>
                    </div>
                    <div className="project-overview__map-detail-row">
                      <span className="project-overview__detail-label">Tileset:</span>
                      <span>{m.tileset || 'None'}</span>
                    </div>
                    {m.mode && (
                      <div className="project-overview__map-detail-row">
                        <span className="project-overview__detail-label">Mode:</span>
                        <span>{m.mode}</span>
                      </div>
                    )}
                    <div className="project-overview__map-detail-row">
                      <span className="project-overview__detail-label">Placed Entities:</span>
                      <span>{sprites.length} sprites / objects</span>
                    </div>
                  </div>

                  <div>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--color-text-secondary)',
                        marginBottom: '6px',
                      }}
                    >
                      Linked Doorways ({portals.length}):
                    </div>
                    {portals.length === 0 ? (
                      <div
                        style={{
                          fontSize: '12px',
                          color: 'var(--color-text-tertiary)',
                          fontStyle: 'italic',
                        }}
                      >
                        No outgoing portals
                      </div>
                    ) : (
                      <div className="project-overview__portals-list">
                        {portals.map((p, idx) => {
                          const targetMapExists = !!portalsByMap[p.targetMap];
                          const targetPortalExists =
                            !p.targetPortal ||
                            (portalsByMap[p.targetMap] &&
                              portalsByMap[p.targetMap].some(tp => tp.id === p.targetPortal));
                          const isOk = targetMapExists && targetPortalExists;

                          return (
                            <div key={idx} className="project-overview__portal-item">
                              <span className="project-overview__portal-src">
                                {p.id} ({p.x ?? 0}, {p.y ?? 0})
                              </span>
                              <button
                                type="button"
                                className={`project-overview__portal-target${!isOk ? ' is-dangling' : ''}`}
                                disabled={!targetMapExists}
                                onClick={() =>
                                  targetMapExists && onOpenMap(`maps/${p.targetMap}/map.json`)
                                }
                                title={
                                  !targetMapExists
                                    ? `Map "${p.targetMap}" does not exist`
                                    : !targetPortalExists
                                      ? `Portal "${p.targetPortal}" not found in "${p.targetMap}"`
                                      : `Open ${p.targetMap}`
                                }
                              >
                                {isOk ? (
                                  <ArrowRight size={11} aria-hidden="true" />
                                ) : (
                                  <AlertTriangle size={11} aria-hidden="true" />
                                )}{' '}
                                {p.targetMap || 'None'}
                                {p.targetPortal ? `:${p.targetPortal}` : ''}
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="project-overview__map-actions">
                    <Button
                      size="sm"
                      appearance="primary"
                      onClick={() => onOpenMap(m.entry || m.path)}
                    >
                      Open in Editor
                    </Button>
                    {onTestScene && (
                      <Button size="sm" appearance="ghost" onClick={() => onTestScene(m.id)}>
                        Play Map
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Linkage & Semantic Diagnostics */}
      <div className="project-overview__diagnostics">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <strong style={{ fontSize: '14px', color: 'var(--color-text-primary)' }}>
            Package & Linkage Diagnostics
          </strong>
          <span style={{ fontSize: '12px', color: 'var(--color-text-secondary)' }}>
            Spec v1.2.0 validation
          </span>
        </div>
        <ul className="project-overview__diagnostics-list">
          {validationReport.issues.length === 0 ? (
            <li className="project-overview__diagnostics-item is-ok">
              ✓ All declared maps, assets, and entry points verified with no semantic errors.
            </li>
          ) : (
            validationReport.issues.map((issue, idx) => {
              const targetPath =
                issue.path && allFiles.includes(issue.path)
                  ? issue.path
                  : issue.path && allFiles.includes(`maps/${issue.path}/map.json`)
                    ? `maps/${issue.path}/map.json`
                    : null;
              const isManifest =
                issue.path === 'manifest.json' || issue.code === 'manifest-missing';
              return (
                <li
                  key={idx}
                  className={`project-overview__diagnostics-item is-${issue.severity || 'warning'}`}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 8,
                  }}
                >
                  <span>
                    <strong>[{issue.code || 'issue'}]</strong> {issue.path ? `${issue.path}: ` : ''}
                    {issue.message}
                  </span>
                  {targetPath && onOpenMap && (
                    <Button size="xs" appearance="ghost" onClick={() => onOpenMap(targetPath)}>
                      Open
                    </Button>
                  )}
                  {!targetPath && isManifest && onOpenSettings && (
                    <Button size="xs" appearance="ghost" onClick={onOpenSettings}>
                      Settings
                    </Button>
                  )}
                </li>
              );
            })
          )}
        </ul>
      </div>
    </div>
  );
}

ProjectOverview.propTypes = {
  zip: PropTypes.shape({
    root: PropTypes.object,
  }),
  onOpenMap: PropTypes.func,
  onInspectPortal: PropTypes.func,
  onOpenTriggerDrawer: PropTypes.func,
  onOpenSettings: PropTypes.func,
  onOpenHudStudio: PropTypes.func,
  onTestScene: PropTypes.func,
  onExport: PropTypes.func,
  onAddAsset: PropTypes.func,
  onCreatePortalLink: PropTypes.func,
};
