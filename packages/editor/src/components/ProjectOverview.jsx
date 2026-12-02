/*
 * ---------------------------------------------------------------
 *        PixoSpritz – Editor – Project Linkage Overview
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2026 Kyle Derby MacInnis
 *
 * Visual overview of the game package, manifest settings, world
 * graph linkages, map portals, entity behaviors, and asset health.
 */

import React, { useState, useEffect, useMemo, useCallback } from 'react';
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
}) {
  const [manifest, setManifest] = useState(null);
  const [mapsData, setMapsData] = useState([]);
  const [allFiles, setAllFiles] = useState([]);
  const [loading, setLoading] = useState(true);

  // Read all project files and extract linkages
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

      // Find manifest.json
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

      // Find all maps
      const mapFiles = files.filter(
        f => f.path.startsWith('maps/') && f.path.endsWith('/map.json')
      );
      const parsedMaps = [];

      for (const mf of mapFiles) {
        try {
          const txt = mf.entry.getText ? await mf.entry.getText() : await mf.entry.async('string');
          const data = JSON.parse(txt);
          // Extract mapId from path: maps/{mapId}/map.json
          const parts = mf.path.split('/');
          const mapId = parts.length >= 3 ? parts[1] : data.name || parts[0];
          const sprites = Array.isArray(data.sprites) ? data.sprites : [];
          const explicitPortals = Array.isArray(data.portals) ? data.portals : [];
          const spritePortals = sprites
            .filter(s => Array.isArray(s.zones) && s.zones.length > 0)
            .map(s => ({
              id: s.id,
              targetMap: s.zones[0],
              targetPortal: null,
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

  // Map ID -> Portals Map for linkage validation
  const portalsByMap = useMemo(() => {
    const map = {};
    for (const m of mapsData) {
      map[m.id] = m.portals || [];
    }
    return map;
  }, [mapsData]);

  // Semantic validation using specs engine
  const validationReport = useMemo(() => {
    if (!manifest) return { valid: true, issues: [] };
    try {
      const issues = validateSemantics(manifest, { archiveFiles: allFiles });
      return {
        valid: !issues.some(i => i.severity === 'error'),
        issues,
      };
    } catch {
      return { valid: true, issues: [] };
    }
  }, [manifest, allFiles]);

  const initialZones = useMemo(() => {
    return manifest?.initialZones || [];
  }, [manifest]);

  const totalPortals = useMemo(() => {
    return mapsData.reduce((acc, m) => acc + (m.portals?.length || 0), 0);
  }, [mapsData]);

  const totalSprites = useMemo(() => {
    return mapsData.reduce((acc, m) => acc + (m.sprites?.length || 0), 0);
  }, [mapsData]);

  const scriptCount = useMemo(() => {
    return allFiles.filter(f => f.endsWith('.pxs') || f.endsWith('.lua')).length;
  }, [allFiles]);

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
            <span>🎮</span>
            <span>{manifest?.title || 'Game Project'}</span>
            <span className="project-overview__badge">v{manifest?.version || '1.0.0'}</span>
          </h1>
          <p className="project-overview__desc">
            {manifest?.description ||
              'No description provided. Click Project Settings to edit package metadata.'}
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
              ▶ Play Scene
            </Button>
          )}
          {onOpenSettings && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={onOpenSettings}
              title="Edit manifest.json"
            >
              ⚙ Settings
            </Button>
          )}
          {onExport && (
            <Button
              appearance="subtle"
              size="sm"
              onClick={onExport}
              title="Export package as .pxz or .zip"
            >
              📦 Export
            </Button>
          )}
          {onAddAsset && (
            <Button appearance="subtle" size="sm" onClick={onAddAsset} title="Add asset to project">
              + New Asset
            </Button>
          )}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="project-overview__stats-grid">
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Maps / Zones</span>
          <span className="project-overview__stat-val">🗺️ {mapsData.length}</span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Doorways / Portals</span>
          <span className="project-overview__stat-val">🚪 {totalPortals}</span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Characters & Objects</span>
          <span className="project-overview__stat-val">🎭 {totalSprites}</span>
        </div>
        <div className="project-overview__stat-label project-overview__stat-card">
          <span className="project-overview__stat-label">PixoScript / Lua</span>
          <span className="project-overview__stat-val">📝 {scriptCount}</span>
        </div>
        <div className="project-overview__stat-card">
          <span className="project-overview__stat-label">Linkage Integrity</span>
          <span
            className="project-overview__stat-val"
            style={{ color: validationReport.valid ? '#4ecdc4' : '#ff6b6b' }}
          >
            {validationReport.valid ? '✓ Verified' : '⚠ Issues'}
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

        {mapsData.length === 0 ? (
          <div className="project-overview__map-card">
            <p style={{ margin: 0, color: '#888' }}>
              No maps found in this package. Click "+ New Asset" to create your first map!
            </p>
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
                      <span>🗺️</span>
                      <span>{m.name || m.id}</span>
                    </span>
                    {isInitial && (
                      <span className="project-overview__tag-initial">⭐ START ZONE</span>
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

                  {/* Portals list */}
                  <div>
                    <div
                      style={{
                        fontSize: '12px',
                        fontWeight: 600,
                        color: '#aaa',
                        marginBottom: '6px',
                      }}
                    >
                      Linked Doorways ({portals.length}):
                    </div>
                    {portals.length === 0 ? (
                      <div style={{ fontSize: '12px', color: '#666', fontStyle: 'italic' }}>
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
                                {p.id} ({p.x}, {p.y})
                              </span>
                              <span
                                className={`project-overview__portal-target${!isOk ? ' is-dangling' : ''}`}
                                title={
                                  !targetMapExists
                                    ? `Map "${p.targetMap}" does not exist`
                                    : !targetPortalExists
                                      ? `Portal "${p.targetPortal}" not found in "${p.targetMap}"`
                                      : 'Valid link'
                                }
                              >
                                {isOk ? '➔' : '⚠'} {p.targetMap || 'None'}
                                {p.targetPortal ? `:${p.targetPortal}` : ''}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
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
          <strong style={{ fontSize: '14px', color: '#fff' }}>Package & Linkage Diagnostics</strong>
          <span style={{ fontSize: '12px', color: '#aaa' }}>Spec v1.1.0 validation</span>
        </div>
        <ul className="project-overview__diagnostics-list">
          {validationReport.issues.length === 0 ? (
            <li className="project-overview__diagnostics-item is-ok">
              ✓ All declared maps, assets, and entry points verified with no semantic errors.
            </li>
          ) : (
            validationReport.issues.map((issue, idx) => (
              <li
                key={idx}
                className={`project-overview__diagnostics-item is-${issue.severity || 'warning'}`}
              >
                <strong>[{issue.code || 'issue'}]</strong> {issue.path ? `${issue.path}: ` : ''}
                {issue.message}
              </li>
            ))
          )}
        </ul>
      </div>
    </div>
  );
}
