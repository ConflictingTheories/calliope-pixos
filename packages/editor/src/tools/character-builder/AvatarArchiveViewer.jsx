/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import PropTypes from 'prop-types';
import JSZip from 'jszip';
import { Badge, Button, EmptyState, Field, Input, Modal } from '@pixospritz/ui';
import {
  BYOC_POLICIES,
  LAYER_SLOT_BY_ID,
  RIG_PROFILES,
  checkByocCompatibility,
  isSafeAvatarAssetPath,
  projectAvatarForWorld,
  validateAvatarBundle,
} from 'pixospritz-specs';
import './AvatarArchiveViewer.css';

const IMAGE_MIME = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  gif: 'image/gif',
  webp: 'image/webp',
};

/**
 * Executes guess image mime.
 * @param {string} path - Path.
 * @returns {*|null}
 */
function guessImageMime(path) {
  const ext = String(path || '')
    .split('.')
    .pop()
    .toLowerCase();
  return IMAGE_MIME[ext] || null;
}

const VIEWER_TABS = [
  { id: 'appearance', label: 'Appearance & Rig' },
  { id: 'wardrobe', label: 'Wardrobe' },
  { id: 'gear', label: 'Items & Skills' },
  { id: 'worlds', label: 'Worlds & Saves' },
  { id: 'simulator', label: 'BYOC Simulator' },
];

const SIM_PRESETS = [
  { id: 'project', label: 'Current Project' },
  { id: BYOC_POLICIES.BASE_ONLY, label: 'Level-1 Base' },
  { id: BYOC_POLICIES.UNIVERSE, label: 'Shared Universe' },
  { id: BYOC_POLICIES.UNRESTRICTED, label: 'Unrestricted Sandbox' },
];

/**
 * `.pxa` (PixoSpritz Avatar) Universal Avatar, Save & BYOC Hub.
 *
 * Opens any local `.pxa` archive, validates its structure and asset paths,
 * previews embedded visual layers and wardrobe items, inspects per-world save
 * states & State DB save links, and simulates how the avatar projects under
 * any spritz's `manifest.byoc` policy.
 * @param {{ onClose: Function, projectManifest?: Record<string, any>, initialBytes?: any, initialFileName?: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function AvatarArchiveViewer({
  onClose,
  projectManifest = null,
  initialBytes = null,
  initialFileName = '',
  embedded = false,
  onOpenSaveBindings = null,
  onOpenByocSettings = null,
}) {
  const [cardDoc, setCardDoc] = useState(null);
  const [avatarSlots, setAvatarSlots] = useState([]);
  const [activeSlotId, setActiveSlotId] = useState(null);
  const [cardSaves, setCardSaves] = useState([]);
  const [avatarDoc, setAvatarDoc] = useState(null);
  const [validation, setValidation] = useState(null);
  const [fileName, setFileName] = useState(initialFileName || '');
  const [archiveFiles, setArchiveFiles] = useState([]);
  const [assetUrls, setAssetUrls] = useState({});
  const [loadError, setLoadError] = useState(null);
  const [activeTab, setActiveTab] = useState('appearance');
  const [isDragging, setIsDragging] = useState(false);

  // BYOC Simulator state
  const [simMode, setSimMode] = useState(() =>
    projectManifest?.byoc ? 'project' : BYOC_POLICIES.BASE_ONLY
  );
  const [simUniverseId, setSimUniverseId] = useState(
    () => projectManifest?.universe?.id || 'chronicles'
  );
  const [simWorldId, setSimWorldId] = useState(
    () => projectManifest?.id || projectManifest?.title || 'sample-world'
  );

  const fileInputRef = useRef(null);
  const urlsRef = useRef([]);

  const revokeUrls = useCallback(() => {
    if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
      for (const u of urlsRef.current) {
        try {
          URL.revokeObjectURL(u);
        } catch {
          /* ignore */
        }
      }
    }
    urlsRef.current = [];
  }, []);

  useEffect(() => () => revokeUrls(), [revokeUrls]);

  const selectAvatarSlot = useCallback(slot => {
    if (!slot) return;
    setActiveSlotId(slot.id);
    setAvatarDoc(slot.doc);
    setValidation(slot.validation);
    setArchiveFiles(slot.files);
    setAssetUrls(slot.assetUrls);
  }, []);

  const loadArchiveBytes = useCallback(
    async (bytes, name = 'avatar.pxa') => {
      setLoadError(null);
      try {
        const zip = await JSZip.loadAsync(bytes);
        const cardEntry = zip.file('card.json');
        const rootAvatarEntry = zip.file('avatar.json');
        const createdUrls = [];
        const entryList = Object.values(zip.files).filter(f => !f.dir);

        if (cardEntry) {
          const parsedCard = JSON.parse(await cardEntry.async('string'));
          const avatarEntries = entryList.filter(f =>
            /^avatars\/[^/]+\/avatar\.json$/.test(f.name)
          );
          const parsedSlots = [];

          for (const entry of avatarEntries) {
            const match = entry.name.match(/^avatars\/([^/]+)\/avatar\.json$/);
            const slotId = match?.[1];
            if (!slotId) continue;
            const prefix = `avatars/${slotId}/`;
            const parsedDoc = JSON.parse(await entry.async('string'));
            const slotFiles = [];
            const slotUrls = {};

            for (const f of entryList) {
              if (!f.name.startsWith(prefix)) continue;
              const relPath = f.name.slice(prefix.length);
              if (!isSafeAvatarAssetPath(relPath)) continue;
              slotFiles.push(relPath);
              const mime = guessImageMime(relPath);
              if (mime && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
                const bin = await f.async('uint8array');
                const url = URL.createObjectURL(new Blob([bin], { type: mime }));
                slotUrls[relPath] = url;
                createdUrls.push(url);
              }
            }

            const report = validateAvatarBundle(parsedDoc, { archiveFiles: slotFiles });
            parsedSlots.push({
              id: parsedDoc.id || slotId,
              doc: parsedDoc,
              files: slotFiles.sort(),
              assetUrls: slotUrls,
              validation: report,
            });
          }

          if (parsedSlots.length === 0) {
            throw new Error('Memory card archive does not contain any avatar slots.');
          }

          const parsedSaves = [];
          for (const f of entryList) {
            if (!f.name.startsWith('saves/') || !f.name.endsWith('.json')) continue;
            try {
              const saveData = JSON.parse(await f.async('string'));
              const parts = f.name
                .replace(/^saves\//, '')
                .replace(/\.json$/, '')
                .split('/');
              parsedSaves.push({
                path: f.name,
                universeId: saveData.universeId || parts[0] || 'default',
                gameId: saveData.gameId || parts[1] || 'unknown',
                slotId: saveData.slotId || parts[2] || 'slot1',
                data: saveData,
              });
            } catch {
              /* ignore malformed save */
            }
          }

          revokeUrls();
          urlsRef.current = createdUrls;

          const initialSlot =
            parsedSlots.find(s => s.id === parsedCard.activeAvatarId) || parsedSlots[0];
          setCardDoc(parsedCard);
          setAvatarSlots(parsedSlots);
          setCardSaves(parsedSaves);
          selectAvatarSlot(initialSlot);
          setFileName(name);
          return;
        }

        if (!rootAvatarEntry) {
          throw new Error('Archive is missing required card.json or avatar.json at root.');
        }
        const rawJson = await rootAvatarEntry.async('string');
        const parsed = JSON.parse(rawJson);

        const files = [];
        const nextUrls = {};

        for (const entry of entryList) {
          if (!isSafeAvatarAssetPath(entry.name)) continue;
          files.push(entry.name);
          const mime = guessImageMime(entry.name);
          if (mime && typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
            const bin = await entry.async('uint8array');
            const url = URL.createObjectURL(new Blob([bin], { type: mime }));
            nextUrls[entry.name] = url;
            createdUrls.push(url);
          }
        }

        revokeUrls();
        urlsRef.current = createdUrls;

        const report = validateAvatarBundle(parsed, { archiveFiles: files });
        setCardDoc(null);
        setAvatarSlots([]);
        setActiveSlotId(parsed.id || null);
        setCardSaves([]);
        setAvatarDoc(parsed);
        setValidation(report);
        setArchiveFiles(files.sort());
        setAssetUrls(nextUrls);
        setFileName(name);
      } catch (err) {
        setLoadError(err?.message || String(err));
      }
    },
    [revokeUrls, selectAvatarSlot]
  );

  useEffect(() => {
    if (initialBytes) {
      loadArchiveBytes(initialBytes, initialFileName || 'avatar.pxa');
    }
  }, [initialBytes, initialFileName, loadArchiveBytes]);

  const handleFileObject = async file => {
    if (!file) return;
    const buffer = await file.arrayBuffer();
    await loadArchiveBytes(new Uint8Array(buffer), file.name);
  };

  const handleFileChange = async e => {
    const file = e.target.files?.[0];
    e.target.value = '';
    await handleFileObject(file);
  };

  const handleDrop = async e => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    await handleFileObject(file);
  };

  const simManifest = useMemo(() => {
    if (simMode === 'project' && projectManifest) {
      return {
        ...projectManifest,
        universe: projectManifest.universe || { id: simUniverseId },
      };
    }
    return {
      id: simWorldId,
      title: simWorldId,
      universe: { id: simUniverseId },
      byoc: {
        enabled: true,
        policy: simMode === 'project' ? BYOC_POLICIES.BASE_ONLY : simMode,
        allowedUniverses: simMode === BYOC_POLICIES.UNIVERSE ? [simUniverseId] : [],
      },
    };
  }, [simMode, projectManifest, simUniverseId, simWorldId]);

  const simulation = useMemo(() => {
    if (!avatarDoc) return null;
    const compat = checkByocCompatibility(avatarDoc, simManifest);
    const projected = projectAvatarForWorld(avatarDoc, simManifest, {
      universeId: simUniverseId,
      worldId: simWorldId,
    });
    return { compat, projected };
  }, [avatarDoc, simManifest, simUniverseId, simWorldId]);

  const errorCount = (validation?.issues || []).filter(i => i.severity === 'error').length;
  const warningCount = (validation?.issues || []).filter(i => i.severity === 'warning').length;
  const wardrobe = Array.isArray(avatarDoc?.wardrobe) ? avatarDoc.wardrobe : [];
  const items = Array.isArray(avatarDoc?.items) ? avatarDoc.items : [];
  const skills = Array.isArray(avatarDoc?.skills) ? avatarDoc.skills : [];
  const saves = avatarDoc?.saves && typeof avatarDoc.saves === 'object' ? avatarDoc.saves : {};
  const saveEntries = Object.entries(saves);
  const rigInfo = avatarDoc?.rigProfile?.id ? RIG_PROFILES[avatarDoc.rigProfile.id] : null;

  return (
    <Modal
      title="Universal Avatar (.pxa) Viewer"
      eyebrow={fileName || 'BYOC INSPECTOR'}
      onClose={onClose}
      wide
      embedded={embedded}
      beforeBody={
        avatarDoc ? (
          <div className="pxa-viewer__toolbar">
            <div className="ps-row-wrap-sm">
              {VIEWER_TABS.map(tab => (
                <Button
                  key={tab.id}
                  variant={activeTab === tab.id ? 'primary' : 'secondary'}
                  size="small"
                  onClick={() => setActiveTab(tab.id)}
                >
                  {tab.label}
                </Button>
              ))}
            </div>
            <div className="ps-row-wrap-sm">
              {onOpenSaveBindings && (
                <Button variant="secondary" size="small" onClick={onOpenSaveBindings}>
                  Save-State Bindings
                </Button>
              )}
              {onOpenByocSettings && (
                <Button variant="secondary" size="small" onClick={onOpenByocSettings}>
                  BYOC Policy
                </Button>
              )}
              <Button
                variant="secondary"
                size="small"
                onClick={() => fileInputRef.current?.click()}
              >
                Load Another .pxa…
              </Button>
            </div>
          </div>
        ) : null
      }
      footer={
        !embedded ? (
          <>
            <Button variant="secondary" onClick={() => fileInputRef.current?.click()}>
              Open .pxa File…
            </Button>
            <Button variant="primary" onClick={onClose}>
              Close
            </Button>
          </>
        ) : null
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".pxa,.zip,application/zip"
        hidden
        aria-label="Open a .pxa universal avatar archive"
        onChange={handleFileChange}
      />

      {loadError && (
        <div role="alert" className="pxa-viewer__error">
          Failed to open avatar archive: {loadError}
        </div>
      )}

      {!avatarDoc ? (
        <div
          onDragOver={e => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          className={`pxa-viewer__dropzone${isDragging ? ' is-dragging' : ''}`}
        >
          <EmptyState
            title="Drop a .pxa Universal Avatar here"
            message="Inspect overlay rig layers, accumulated outfits, earned items and skills, per-world save logs, and simulate how this avatar projects under any game's BYOC policy."
            action={
              <Button variant="primary" onClick={() => fileInputRef.current?.click()}>
                Choose .pxa File…
              </Button>
            }
          />
        </div>
      ) : (
        <div
          className="pxa-viewer__content"
          onDragOver={e => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {cardDoc && avatarSlots.length > 1 && (
            <div className="pxa-viewer__slots">
              <Badge variant="info">Memory Card v{cardDoc.specVersion || '2.0.0'}</Badge>
              {avatarSlots.map(slot => (
                <Button
                  key={slot.id}
                  size="small"
                  variant={slot.id === activeSlotId ? 'primary' : 'secondary'}
                  onClick={() => selectAvatarSlot(slot)}
                >
                  {slot.doc?.name || slot.id}
                </Button>
              ))}
            </div>
          )}
          {/* Avatar Identity Summary Banner */}
          <div className="pxa-viewer__banner">
            <div className="pxa-viewer__portrait">
              {avatarDoc.portrait && assetUrls[avatarDoc.portrait] ? (
                <img
                  src={assetUrls[avatarDoc.portrait]}
                  alt={avatarDoc.name}
                  className="pxa-viewer__portrait-img"
                />
              ) : (
                String(avatarDoc.name || '?')
                  .slice(0, 2)
                  .toUpperCase()
              )}
            </div>

            <div className="ps-flex-1">
              <div className="pxa-viewer__title-row">
                <strong className="pxa-viewer__name">{avatarDoc.name}</strong>
                <Badge variant="default">{avatarDoc.id}</Badge>
                {avatarDoc.persona && <Badge variant="info">{avatarDoc.persona}</Badge>}
                <Badge variant={validation?.valid ? 'success' : 'danger'}>
                  {validation?.valid
                    ? warningCount > 0
                      ? `Valid (${warningCount} warning${warningCount > 1 ? 's' : ''})`
                      : 'Spec Valid'
                    : `${errorCount} error${errorCount > 1 ? 's' : ''}`}
                </Badge>
              </div>
              {avatarDoc.bio && <p className="pxa-viewer__bio">{avatarDoc.bio}</p>}
              <div className="pxa-viewer__meta-row">
                <span>Level {avatarDoc.progression?.level ?? 1}</span>
                <span>EXP {avatarDoc.progression?.exp ?? 0}</span>
                <span>Rig: {avatarDoc.rigProfile?.id || 'unknown'}</span>
                <span>Wardrobe: {wardrobe.length}</span>
                <span>Items: {items.length}</span>
                <span>Skills: {skills.length}</span>
                <span>Worlds: {saveEntries.length}</span>
                <span>Files: {archiveFiles.length}</span>
              </div>
            </div>
          </div>

          {validation?.issues?.length > 0 && (
            <div className="pxa-viewer__validation">
              <strong className="pxa-viewer__block-title">Validation Report</strong>
              <ul className="pxa-viewer__list">
                {validation.issues.map((issue, idx) => (
                  <li key={idx}>
                    <Badge variant={issue.severity === 'error' ? 'danger' : 'warning'}>
                      {issue.severity}
                    </Badge>{' '}
                    <code>{issue.path || 'root'}</code>: {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* TAB 1: Appearance & Rig */}
          {activeTab === 'appearance' && (
            <div className="ps-stack-md">
              <div className="pxa-viewer__two-col">
                <SectionCard title="Rig Profile">
                  <div className="pxa-viewer__kv-grid">
                    <div>
                      <strong>Profile ID:</strong> <code>{avatarDoc.rigProfile?.id || '—'}</code>
                    </div>
                    <div>
                      <strong>Cell Size:</strong>{' '}
                      {Array.isArray(avatarDoc.rigProfile?.cellSize)
                        ? `${avatarDoc.rigProfile.cellSize[0]} × ${avatarDoc.rigProfile.cellSize[1]} px`
                        : '—'}
                    </div>
                    {rigInfo && (
                      <div>
                        <strong>Directions:</strong> {rigInfo.directions} ·{' '}
                        <strong>Standard:</strong> {rigInfo.label || rigInfo.id}
                      </div>
                    )}
                  </div>
                </SectionCard>
                <SectionCard title="Base Appearance & Tints">
                  <div className="pxa-viewer__tints">
                    {avatarDoc.appearance?.bodyType && (
                      <span>
                        <strong>Body:</strong> {avatarDoc.appearance.bodyType}
                      </span>
                    )}
                    {['skinTint', 'hairTint', 'eyeTint'].map(key =>
                      avatarDoc.appearance?.[key] ? (
                        <span key={key} className="pxa-viewer__tint-item">
                          <span
                            className="pxa-viewer__tint-swatch"
                            style={{ background: avatarDoc.appearance[key] }}
                          />
                          {key}: <code>{avatarDoc.appearance[key]}</code>
                        </span>
                      ) : null
                    )}
                    {!avatarDoc.appearance?.bodyType &&
                      !avatarDoc.appearance?.skinTint &&
                      !avatarDoc.appearance?.hairTint &&
                      !avatarDoc.appearance?.eyeTint && (
                        <span className="ps-opacity-70">Default untinted rig</span>
                      )}
                  </div>
                </SectionCard>
              </div>

              <SectionCard
                title={`Visual Overlay Layers (${avatarDoc.appearance?.layers?.length || 0})`}
              >
                <div className="ps-stack">
                  {(avatarDoc.appearance?.layers || []).map((layer, idx) => {
                    const slotMeta = LAYER_SLOT_BY_ID[layer.slot];
                    const previewUrl = assetUrls[layer.src];
                    return (
                      <div key={`${layer.slot}-${idx}`} className="pxa-viewer__layer-row">
                        {previewUrl ? (
                          <img src={previewUrl} alt={layer.slot} className="pxa-viewer__thumb" />
                        ) : (
                          <div className="pxa-viewer__thumb-placeholder">img</div>
                        )}
                        <div className="ps-flex-1">
                          <div>
                            <strong>{slotMeta?.label || layer.slot}</strong>{' '}
                            <Badge variant="default">z:{slotMeta?.zIndex ?? idx}</Badge>{' '}
                            {layer.visible === false && <Badge variant="warning">hidden</Badge>}
                          </div>
                          <div className="pxa-viewer__muted">
                            <code>{layer.src}</code>
                            {layer.tint ? ` · tint ${layer.tint}` : ''}
                            {typeof layer.opacity === 'number' ? ` · opacity ${layer.opacity}` : ''}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </SectionCard>

              {avatarDoc.traits && Object.keys(avatarDoc.traits).length > 0 && (
                <SectionCard title="Character Traits">
                  <div className="ps-row-wrap-sm">
                    {Object.entries(avatarDoc.traits).map(([k, v]) => (
                      <Badge key={k} variant="default">
                        {k}: {String(v)}
                      </Badge>
                    ))}
                  </div>
                </SectionCard>
              )}
            </div>
          )}

          {/* TAB 2: Wardrobe */}
          {activeTab === 'wardrobe' && (
            <SectionCard title={`Accumulated Wardrobe (${wardrobe.length})`}>
              {wardrobe.length === 0 ? (
                <p className="pxa-viewer__empty-copy">
                  No accumulated outfits, armor, or hairstyles stored in this .pxa archive yet.
                </p>
              ) : (
                <div className="ps-grid-2">
                  {wardrobe.map((entry, idx) => (
                    <div
                      key={`${entry.id || idx}`}
                      className="pxa-viewer__item-card pxa-viewer__item-card--flex"
                    >
                      {entry.src && assetUrls[entry.src] ? (
                        <img
                          src={assetUrls[entry.src]}
                          alt={entry.name || entry.id}
                          className="pxa-viewer__thumb pxa-viewer__thumb--lg"
                        />
                      ) : null}
                      <div className="ps-flex-1">
                        <div className="pxa-viewer__badge-row">
                          <strong>{entry.name || entry.id}</strong>
                          {entry.slot && <Badge variant="default">{entry.slot}</Badge>}
                          <Badge variant={entry.shareable === false ? 'warning' : 'success'}>
                            {entry.shareable === false ? 'world-bound' : 'shareable'}
                          </Badge>
                        </div>
                        <div className="pxa-viewer__submeta">
                          Origin: {entry.originUniverse || 'unknown'}/
                          {entry.originWorld || 'unknown'}
                        </div>
                        {Array.isArray(entry.tags) && entry.tags.length > 0 && (
                          <div className="pxa-viewer__tags-row">
                            {entry.tags.map(t => (
                              <Badge key={t} variant="info">
                                #{t}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>
          )}

          {/* TAB 3: Items & Skills */}
          {activeTab === 'gear' && (
            <div className="ps-stack-md">
              <SectionCard title={`Accumulated Items & Gear (${items.length})`}>
                {items.length === 0 ? (
                  <p className="pxa-viewer__empty-copy">No cross-world items earned yet.</p>
                ) : (
                  <div className="ps-stack-sm">
                    {items.map((item, idx) => (
                      <div key={`${item.id || idx}`} className="pxa-viewer__item-card">
                        <div className="pxa-viewer__badge-row">
                          <strong>{item.name || item.id}</strong>
                          {item.category && <Badge variant="default">{item.category}</Badge>}
                          {item.quantity > 1 && <Badge variant="info">×{item.quantity}</Badge>}
                          <Badge variant={item.shareable === false ? 'warning' : 'success'}>
                            {item.shareable === false ? 'world-bound' : 'shareable'}
                          </Badge>
                        </div>
                        <div className="pxa-viewer__submeta">
                          Origin: {item.originUniverse || 'unknown'}/{item.originWorld || 'unknown'}
                          {Array.isArray(item.tags) && item.tags.length > 0
                            ? ` · Tags: ${item.tags.join(', ')}`
                            : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>

              <SectionCard title={`Learned Skills & Spells (${skills.length})`}>
                {skills.length === 0 ? (
                  <p className="pxa-viewer__empty-copy">No cross-world skills learned yet.</p>
                ) : (
                  <div className="ps-stack-sm">
                    {skills.map((skill, idx) => (
                      <div key={`${skill.id || idx}`} className="pxa-viewer__item-card">
                        <div className="pxa-viewer__badge-row">
                          <strong>{skill.name || skill.id}</strong>
                          {skill.level && <Badge variant="info">Lv.{skill.level}</Badge>}
                          <Badge variant={skill.shareable === false ? 'warning' : 'success'}>
                            {skill.shareable === false ? 'world-bound' : 'shareable'}
                          </Badge>
                        </div>
                        <div className="pxa-viewer__submeta">
                          Origin: {skill.originUniverse || 'unknown'}/
                          {skill.originWorld || 'unknown'}
                          {Array.isArray(skill.tags) && skill.tags.length > 0
                            ? ` · Tags: ${skill.tags.join(', ')}`
                            : ''}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {/* TAB 4: Worlds & Saves */}
          {activeTab === 'worlds' && (
            <div className="ps-stack-md">
              {cardSaves.length > 0 && (
                <SectionCard title={`Memory Card Game Saves (${cardSaves.length})`}>
                  <div className="ps-stack">
                    {cardSaves.map(save => (
                      <div
                        key={save.path}
                        className="pxa-viewer__item-card pxa-viewer__item-card--lg"
                      >
                        <div className="pxa-viewer__save-header">
                          <strong>
                            <code>
                              {save.universeId}/{save.gameId} ({save.slotId})
                            </code>
                          </strong>
                          <Badge variant="info">{save.data?.world?.currentZone || 'Saved'}</Badge>
                        </div>
                        {save.data?.savedAt && (
                          <div className="pxa-viewer__submeta">Saved: {save.data.savedAt}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}
              <SectionCard title={`Per-World Save States (${saveEntries.length})`}>
                {saveEntries.length === 0 ? (
                  <p className="pxa-viewer__empty-copy">
                    This avatar has not recorded any per-world save states yet.
                  </p>
                ) : (
                  <div className="ps-stack">
                    {saveEntries.map(([namespace, save]) => (
                      <div
                        key={namespace}
                        className="pxa-viewer__item-card pxa-viewer__item-card--lg"
                      >
                        <div className="pxa-viewer__save-header pxa-viewer__save-header--lg">
                          <strong>
                            <code>{namespace}</code>
                          </strong>
                          <div className="ps-row-gap-sm">
                            <Badge variant="info">Lv.{save?.level ?? 1}</Badge>
                            <Badge variant="default">EXP {save?.exp ?? 0}</Badge>
                          </div>
                        </div>
                        {save?.updatedAt && (
                          <div className="pxa-viewer__submeta--mb">
                            Last saved: {save.updatedAt}
                          </div>
                        )}
                        {save?.stats && Object.keys(save.stats).length > 0 && (
                          <div className="pxa-viewer__stats-row">
                            {Object.entries(save.stats).map(([k, v]) => (
                              <Badge key={k} variant="default">
                                {k}: {v}
                              </Badge>
                            ))}
                          </div>
                        )}
                        <div className="pxa-viewer__submeta">
                          Inventory: {(save?.inventory || []).length} · Flags:{' '}
                          {Object.keys(save?.flags || {}).length}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </SectionCard>
            </div>
          )}

          {/* TAB 5: BYOC Policy Simulator */}
          {activeTab === 'simulator' && simulation && (
            <div className="ps-stack-md">
              <SectionCard title="Simulate Target World Policy">
                <div className="pxa-viewer__presets-row">
                  {SIM_PRESETS.filter(p => p.id !== 'project' || Boolean(projectManifest)).map(
                    preset => (
                      <Button
                        key={preset.id}
                        variant={simMode === preset.id ? 'primary' : 'secondary'}
                        size="small"
                        onClick={() => setSimMode(preset.id)}
                      >
                        {preset.label}
                      </Button>
                    )
                  )}
                </div>
                <div className="ps-grid-2-md">
                  <Field label="Target Universe ID">
                    <Input
                      type="text"
                      value={simUniverseId}
                      onChange={e => setSimUniverseId(e.target.value)}
                    />
                  </Field>
                  <Field label="Target World ID">
                    <Input
                      type="text"
                      value={simWorldId}
                      onChange={e => setSimWorldId(e.target.value)}
                    />
                  </Field>
                </div>
              </SectionCard>

              <SectionCard title="Projection Result">
                <div className="pxa-viewer__badge-row--spaced">
                  <Badge variant={simulation.compat.compatible ? 'success' : 'danger'}>
                    {simulation.compat.compatible ? 'Compatible' : 'Rejected'}
                  </Badge>
                  <Badge variant="info">Mode: {simulation.compat.mode}</Badge>
                  <Badge variant="default">Policy: {simulation.compat.policy}</Badge>
                  <Badge variant="default">Projected Level: {simulation.projected.level}</Badge>
                  <Badge variant="default">Namespace: {simulation.projected.saveNamespace}</Badge>
                </div>

                {simulation.compat.reasons.length > 0 && (
                  <ul className="pxa-viewer__list--spaced">
                    {simulation.compat.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                )}

                <div className="pxa-viewer__two-col--compact">
                  <div className="pxa-viewer__item-card">
                    <strong className="pxa-viewer__policy-heading">Allowed into World</strong>
                    <div>Wardrobe: {simulation.projected.wardrobe.length}</div>
                    <div>Items / Inventory: {simulation.projected.inventory.length}</div>
                    <div>Skills: {simulation.projected.skills.length}</div>
                  </div>
                  <div className="pxa-viewer__item-card">
                    <strong className="pxa-viewer__policy-heading">Held Back by Policy</strong>
                    <div>Wardrobe: {simulation.projected.deniedWardrobe.length}</div>
                    <div>Items: {simulation.projected.deniedItems.length}</div>
                    <div>Skills: {simulation.projected.deniedSkills.length}</div>
                  </div>
                </div>
              </SectionCard>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

AvatarArchiveViewer.propTypes = {
  onClose: PropTypes.func,
  projectManifest: PropTypes.object,
  initialBytes: PropTypes.oneOfType([PropTypes.instanceOf(Uint8Array), PropTypes.object]),
  initialFileName: PropTypes.string,
  embedded: PropTypes.bool,
  onOpenSaveBindings: PropTypes.func,
  onOpenByocSettings: PropTypes.func,
};

/**
 * @param {{ title: string, children: React.ReactNode }} props - Component props.
 * @returns {JSX.Element}
 */
function SectionCard({ title, children }) {
  return (
    <div className="pxa-viewer__card">
      <h3 className="pxa-viewer__card-title">{title}</h3>
      {children}
    </div>
  );
}

SectionCard.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node,
};
