/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – Project Linkage Overview
 * Visual overview of the game package, manifest settings, world
 * graph linkages, map portals, entity behaviors, and asset health.
 */

import { useState, useEffect, useMemo } from 'react';
import {
  AlertTriangle,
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
} from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { validateSemantics } from 'pixospritz-specs/semantic';
import ProjectJourneyChecklist from './ProjectJourneyChecklist.jsx';
import ProjectWorldTopologyGraph from './ProjectWorldTopologyGraph.jsx';
import ProjectMapCardsGrid from './ProjectMapCardsGrid.jsx';
import './ProjectOverview.css';

/**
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
}) {
  const [manifest, setManifest] = useState(null);
  const [mapsData, setMapsData] = useState([]);
  const [allFiles, setAllFiles] = useState([]);
  const [loading, setLoading] = useState(true);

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
              transitionEffect: s.transition?.effect || 'fade',
              type: s.type || 'portal',
            }));

          parsedMaps.push({
            id: mapId,
            path: mf.path,
            name: data.name || mapId,
            description: data.description || '',
            tileset: data.tileset || null,
            mode: data.mode || null,
            bounds: data.bounds || [0, 0, 10, 10],
            sprites,
            portals: [...explicitPortals, ...spritePortals],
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
      <div className="project-overview project-overview--centered">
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
              variant="primary"
              size="sm"
              onClick={() => onTestScene(initialZones[0] || mapsData[0]?.id || 'battle')}
              title="Test scene in WebGL engine"
            >
              <Play size={13} aria-hidden="true" />
              Test Zone
            </Button>
          )}
          {onOpenSettings && (
            <Button variant="ghost" size="sm" onClick={onOpenSettings} title="Edit manifest.json">
              <Settings size={13} aria-hidden="true" />
              Settings
            </Button>
          )}
          {onOpenHudStudio && (
            <Button
              variant="ghost"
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
              variant="ghost"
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
              variant="ghost"
              size="sm"
              onClick={onOpenTriggerDrawer}
              title="Inspect all wired scripts & cutscenes across maps"
            >
              <FileCode2 size={13} aria-hidden="true" />
              Triggers
            </Button>
          )}
          {onAddAsset && (
            <Button variant="ghost" size="sm" onClick={onAddAsset} title="Add asset to project">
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
            className={`project-overview__stat-val ${validationReport.valid ? 'project-overview__status--valid' : 'project-overview__status--error'}`}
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

      <ProjectJourneyChecklist
        manifest={manifest}
        allFiles={allFiles}
        mapsData={mapsData}
        initialZones={initialZones}
        totalPortals={totalPortals}
        totalSprites={totalSprites}
        onOpenSettings={onOpenSettings}
        onOpenMap={onOpenMap}
        onAddAsset={onAddAsset}
        onOpenTriggerDrawer={onOpenTriggerDrawer}
        onOpenHudStudio={onOpenHudStudio}
      />

      {/* World Map & Linkages Grid */}
      <div className="project-overview__section">
        <div className="project-overview__section-title">
          <span>World Map Connections & Linkages</span>
          <span className="project-overview__section-subtitle">
            Doorway portals connect maps into a shared, traversable game world.
          </span>
        </div>

        <ProjectWorldTopologyGraph
          mapsData={mapsData}
          initialZones={initialZones}
          onOpenMap={onOpenMap}
          onInspectPortal={onInspectPortal}
        />

        <ProjectMapCardsGrid
          mapsData={mapsData}
          initialZones={initialZones}
          portalsByMap={portalsByMap}
          onOpenMap={onOpenMap}
          onInspectPortal={onInspectPortal}
          onTestScene={onTestScene}
          onAddAsset={onAddAsset}
        />
      </div>

      {/* Linkage & Semantic Diagnostics */}
      <div className="project-overview__diagnostics">
        <div className="ps-row-between">
          <strong className="project-overview__card-title">Package & Linkage Diagnostics</strong>
          <span className="project-overview__card-sub">Spec v1.2.0 validation</span>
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
                  className={`project-overview__diagnostics-item project-overview__row-between is-${issue.severity || 'warning'}`}
                >
                  <span>
                    <strong>[{issue.code || 'issue'}]</strong> {issue.path ? `${issue.path}: ` : ''}
                    {issue.message}
                  </span>
                  {targetPath && onOpenMap && (
                    <Button size="xs" variant="ghost" onClick={() => onOpenMap(targetPath)}>
                      Open
                    </Button>
                  )}
                  {!targetPath && isManifest && onOpenSettings && (
                    <Button size="xs" variant="ghost" onClick={onOpenSettings}>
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
