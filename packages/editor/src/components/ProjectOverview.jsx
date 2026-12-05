/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Project Linkage Overview
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
 * Visual overview of the game package, manifest settings, world
 * graph linkages, map portals, entity behaviors, and asset health.
 */

import React, { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  DoorOpen,
  FileCode2,
  Gamepad2,
  Map as MapIcon,
  Package,
  Play,
  Plus,
  Settings,
  Sparkles,
  Star,
} from 'lucide-react';
import { Button } from '../ui';
import { validateSemantics } from 'pixospritz-specs/semantic';
import './ProjectOverview.css';

export default function ProjectOverview({
  zip,
  onOpenMap,
  onOpenSettings,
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
  const [linkingBusy, setLinkingBusy] = useState(false);

  useEffect(() => {
    let active = true;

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
              Play Scene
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

      {/* World Map & Linkages Grid */}
      <div className="project-overview__section">
        <div className="project-overview__section-title">
          <span>World Map Connections & Linkages</span>
          <span className="project-overview__section-subtitle">
            Doorway portals connect maps into a shared, traversable game world.
          </span>
        </div>

        {onCreatePortalLink && mapsData.length > 0 && (
          <div
            className="project-overview__portal-builder"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              marginBottom: 12,
              borderRadius: 'var(--radius-md)',
              background: 'var(--color-bg-elevated)',
              border: '1px solid var(--color-border-default)',
            }}
          >
            <strong style={{ fontSize: 12, color: 'var(--color-text-primary)' }}>
              Link Maps:
            </strong>
            <select
              aria-label="Source map"
              value={linkSourceMap || mapsData[0]?.id || ''}
              onChange={e => setLinkSourceMap(e.target.value)}
              style={{
                padding: '4px 8px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-bg-base)',
                color: 'var(--color-text-primary)',
                border: '1px solid var(--color-border-default)',
                fontSize: 12,
              }}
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
              style={{
                padding: '4px 8px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-bg-base)',
                color: 'var(--color-text-primary)',
                border: '1px solid var(--color-border-default)',
                fontSize: 12,
              }}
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
              style={{
                padding: '4px 8px',
                borderRadius: 'var(--radius-sm)',
                background: 'var(--color-bg-base)',
                color: 'var(--color-text-primary)',
                border: '1px solid var(--color-border-default)',
                fontSize: 12,
                width: 150,
              }}
            />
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
              const portals = m.portals || [];
              const sprites = m.sprites || [];

              return (
                <div
                  key={m.id}
                  className={`project-overview__map-card${isInitial ? ' is-initial' : ''}`}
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
            Spec v1.1.0 validation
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
              const isManifest = issue.path === 'manifest.json' || issue.code === 'manifest-missing';
              return (
                <li
                  key={idx}
                  className={`project-overview__diagnostics-item is-${issue.severity || 'warning'}`}
                  style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}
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
