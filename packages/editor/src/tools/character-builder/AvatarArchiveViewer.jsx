/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2025 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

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
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              padding: '8px 16px',
              borderBottom: '1px solid var(--color-border-subtle, #2d3748)',
            }}
          >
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
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            marginBottom: 12,
            borderRadius: 6,
            border: '1px solid var(--color-danger, #e53e3e)',
            background: 'rgba(229, 62, 62, 0.12)',
            fontSize: 12,
          }}
        >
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
          style={{
            padding: 28,
            borderRadius: 8,
            border: isDragging
              ? '2px dashed var(--color-accent, #6366f1)'
              : '2px dashed var(--color-border-subtle, #4a5568)',
            background: isDragging ? 'rgba(99, 102, 241, 0.08)' : 'transparent',
            textAlign: 'center',
          }}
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
          style={{ display: 'grid', gap: 14 }}
          onDragOver={e => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
        >
          {cardDoc && avatarSlots.length > 1 && (
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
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
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 14,
              padding: 12,
              borderRadius: 8,
              border: '1px solid var(--color-border-subtle, #2d3748)',
              background: 'var(--color-bg-elevated, var(--px-bg-subtle))',
            }}
          >
            <div
              style={{
                width: 64,
                height: 64,
                borderRadius: 8,
                overflow: 'hidden',
                flexShrink: 0,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--px-bg-subtle)',
                border: '1px solid var(--color-border-subtle, #2d3748)',
                fontWeight: 700,
                fontSize: 22,
              }}
            >
              {avatarDoc.portrait && assetUrls[avatarDoc.portrait] ? (
                <img
                  src={assetUrls[avatarDoc.portrait]}
                  alt={avatarDoc.name}
                  style={{
                    width: '100%',
                    height: '100%',
                    objectFit: 'contain',
                    imageRendering: 'pixelated',
                  }}
                />
              ) : (
                String(avatarDoc.name || '?')
                  .slice(0, 2)
                  .toUpperCase()
              )}
            </div>

            <div className="ps-flex-1">
              <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                <strong style={{ fontSize: 16 }}>{avatarDoc.name}</strong>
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
              {avatarDoc.bio && (
                <p
                  style={{
                    margin: '4px 0 6px',
                    fontSize: 12,
                    color: 'var(--color-text-secondary, #a0aec0)',
                  }}
                >
                  {avatarDoc.bio}
                </p>
              )}
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: 12,
                  fontSize: 12,
                  color: 'var(--color-text-secondary, #a0aec0)',
                  marginTop: 4,
                }}
              >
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
            <div
              style={{
                padding: '8px 12px',
                borderRadius: 6,
                border: '1px solid var(--color-border-subtle, #2d3748)',
                fontSize: 12,
              }}
            >
              <strong style={{ display: 'block', marginBottom: 4 }}>Validation Report</strong>
              <ul style={{ margin: 0, paddingLeft: 18 }}>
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
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <SectionCard title="Rig Profile">
                  <div style={{ fontSize: 12, display: 'grid', gap: 4 }}>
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
                  <div style={{ fontSize: 12, display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                    {avatarDoc.appearance?.bodyType && (
                      <span>
                        <strong>Body:</strong> {avatarDoc.appearance.bodyType}
                      </span>
                    )}
                    {['skinTint', 'hairTint', 'eyeTint'].map(key =>
                      avatarDoc.appearance?.[key] ? (
                        <span
                          key={key}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                        >
                          <span
                            style={{
                              width: 12,
                              height: 12,
                              borderRadius: 3,
                              background: avatarDoc.appearance[key],
                              border: '1px solid var(--px-border-strong)',
                              display: 'inline-block',
                            }}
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
                      <div
                        key={`${layer.slot}-${idx}`}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 10,
                          padding: '6px 8px',
                          borderRadius: 6,
                          border: '1px solid var(--color-border-subtle, #2d3748)',
                          fontSize: 12,
                        }}
                      >
                        {previewUrl ? (
                          <img
                            src={previewUrl}
                            alt={layer.slot}
                            style={{
                              width: 36,
                              height: 36,
                              objectFit: 'contain',
                              imageRendering: 'pixelated',
                              background: 'rgba(0,0,0,0.25)',
                              borderRadius: 4,
                            }}
                          />
                        ) : (
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 4,
                              background: 'var(--px-bg-subtle)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              fontSize: 10,
                            }}
                          >
                            img
                          </div>
                        )}
                        <div className="ps-flex-1">
                          <div>
                            <strong>{slotMeta?.label || layer.slot}</strong>{' '}
                            <Badge variant="default">z:{slotMeta?.zIndex ?? idx}</Badge>{' '}
                            {layer.visible === false && <Badge variant="warning">hidden</Badge>}
                          </div>
                          <div style={{ opacity: 0.75 }}>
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
                <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>
                  No accumulated outfits, armor, or hairstyles stored in this .pxa archive yet.
                </p>
              ) : (
                <div className="ps-grid-2">
                  {wardrobe.map((entry, idx) => (
                    <div
                      key={`${entry.id || idx}`}
                      style={{
                        display: 'flex',
                        gap: 10,
                        padding: 8,
                        borderRadius: 6,
                        border: '1px solid var(--color-border-subtle, #2d3748)',
                        fontSize: 12,
                      }}
                    >
                      {entry.src && assetUrls[entry.src] ? (
                        <img
                          src={assetUrls[entry.src]}
                          alt={entry.name || entry.id}
                          style={{
                            width: 40,
                            height: 40,
                            objectFit: 'contain',
                            imageRendering: 'pixelated',
                            background: 'rgba(0,0,0,0.25)',
                            borderRadius: 4,
                          }}
                        />
                      ) : null}
                      <div className="ps-flex-1">
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <strong>{entry.name || entry.id}</strong>
                          {entry.slot && <Badge variant="default">{entry.slot}</Badge>}
                          <Badge variant={entry.shareable === false ? 'warning' : 'success'}>
                            {entry.shareable === false ? 'world-bound' : 'shareable'}
                          </Badge>
                        </div>
                        <div style={{ fontSize: 11, opacity: 0.75, marginTop: 3 }}>
                          Origin: {entry.originUniverse || 'unknown'}/
                          {entry.originWorld || 'unknown'}
                        </div>
                        {Array.isArray(entry.tags) && entry.tags.length > 0 && (
                          <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', marginTop: 4 }}>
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
                  <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>
                    No cross-world items earned yet.
                  </p>
                ) : (
                  <div className="ps-stack-sm">
                    {items.map((item, idx) => (
                      <div
                        key={`${item.id || idx}`}
                        style={{
                          padding: 8,
                          borderRadius: 6,
                          border: '1px solid var(--color-border-subtle, #2d3748)',
                          fontSize: 12,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <strong>{item.name || item.id}</strong>
                          {item.category && <Badge variant="default">{item.category}</Badge>}
                          {item.quantity > 1 && <Badge variant="info">×{item.quantity}</Badge>}
                          <Badge variant={item.shareable === false ? 'warning' : 'success'}>
                            {item.shareable === false ? 'world-bound' : 'shareable'}
                          </Badge>
                        </div>
                        <div style={{ fontSize: 11, opacity: 0.75, marginTop: 3 }}>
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
                  <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>
                    No cross-world skills learned yet.
                  </p>
                ) : (
                  <div className="ps-stack-sm">
                    {skills.map((skill, idx) => (
                      <div
                        key={`${skill.id || idx}`}
                        style={{
                          padding: 8,
                          borderRadius: 6,
                          border: '1px solid var(--color-border-subtle, #2d3748)',
                          fontSize: 12,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            flexWrap: 'wrap',
                          }}
                        >
                          <strong>{skill.name || skill.id}</strong>
                          {skill.level && <Badge variant="info">Lv.{skill.level}</Badge>}
                          <Badge variant={skill.shareable === false ? 'warning' : 'success'}>
                            {skill.shareable === false ? 'world-bound' : 'shareable'}
                          </Badge>
                        </div>
                        <div style={{ fontSize: 11, opacity: 0.75, marginTop: 3 }}>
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
                        style={{
                          padding: 10,
                          borderRadius: 6,
                          border: '1px solid var(--color-border-subtle, #2d3748)',
                          fontSize: 12,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            marginBottom: 4,
                          }}
                        >
                          <strong>
                            <code>
                              {save.universeId}/{save.gameId} ({save.slotId})
                            </code>
                          </strong>
                          <Badge variant="info">{save.data?.world?.currentZone || 'Saved'}</Badge>
                        </div>
                        {save.data?.savedAt && (
                          <div style={{ fontSize: 11, opacity: 0.7 }}>
                            Saved: {save.data.savedAt}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </SectionCard>
              )}
              <SectionCard title={`Per-World Save States (${saveEntries.length})`}>
                {saveEntries.length === 0 ? (
                  <p style={{ margin: 0, fontSize: 12, opacity: 0.75 }}>
                    This avatar has not recorded any per-world save states yet.
                  </p>
                ) : (
                  <div className="ps-stack">
                    {saveEntries.map(([namespace, save]) => (
                      <div
                        key={namespace}
                        style={{
                          padding: 10,
                          borderRadius: 6,
                          border: '1px solid var(--color-border-subtle, #2d3748)',
                          fontSize: 12,
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            marginBottom: 6,
                          }}
                        >
                          <strong>
                            <code>{namespace}</code>
                          </strong>
                          <div className="ps-row-gap-sm">
                            <Badge variant="info">Lv.{save?.level ?? 1}</Badge>
                            <Badge variant="default">EXP {save?.exp ?? 0}</Badge>
                          </div>
                        </div>
                        {save?.updatedAt && (
                          <div style={{ fontSize: 11, opacity: 0.7, marginBottom: 4 }}>
                            Last saved: {save.updatedAt}
                          </div>
                        )}
                        {save?.stats && Object.keys(save.stats).length > 0 && (
                          <div
                            style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 4 }}
                          >
                            {Object.entries(save.stats).map(([k, v]) => (
                              <Badge key={k} variant="default">
                                {k}: {v}
                              </Badge>
                            ))}
                          </div>
                        )}
                        <div style={{ fontSize: 11, opacity: 0.8 }}>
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
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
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
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: 8,
                    marginBottom: 8,
                  }}
                >
                  <Badge variant={simulation.compat.compatible ? 'success' : 'danger'}>
                    {simulation.compat.compatible ? 'Compatible' : 'Rejected'}
                  </Badge>
                  <Badge variant="info">Mode: {simulation.compat.mode}</Badge>
                  <Badge variant="default">Policy: {simulation.compat.policy}</Badge>
                  <Badge variant="default">Projected Level: {simulation.projected.level}</Badge>
                  <Badge variant="default">Namespace: {simulation.projected.saveNamespace}</Badge>
                </div>

                {simulation.compat.reasons.length > 0 && (
                  <ul style={{ margin: '0 0 8px', paddingLeft: 18, fontSize: 12 }}>
                    {simulation.compat.reasons.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                )}

                <div
                  style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, fontSize: 12 }}
                >
                  <div
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      border: '1px solid var(--color-border-subtle, #2d3748)',
                    }}
                  >
                    <strong style={{ display: 'block', marginBottom: 6 }}>
                      Allowed into World
                    </strong>
                    <div>Wardrobe: {simulation.projected.wardrobe.length}</div>
                    <div>Items / Inventory: {simulation.projected.inventory.length}</div>
                    <div>Skills: {simulation.projected.skills.length}</div>
                  </div>
                  <div
                    style={{
                      padding: 8,
                      borderRadius: 6,
                      border: '1px solid var(--color-border-subtle, #2d3748)',
                    }}
                  >
                    <strong style={{ display: 'block', marginBottom: 6 }}>
                      Held Back by Policy
                    </strong>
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
 * Renders the SectionCard component.
 * @param {{ title: string, children: React.ReactNode }} props - Component props.
 * @returns {JSX.Element}
 */
function SectionCard({ title, children }) {
  return (
    <div
      style={{
        padding: 12,
        borderRadius: 6,
        border: '1px solid var(--color-border-subtle, #2d3748)',
      }}
    >
      <h3 style={{ margin: '0 0 8px', fontSize: 13 }}>{title}</h3>
      {children}
    </div>
  );
}

SectionCard.propTypes = {
  title: PropTypes.string.isRequired,
  children: PropTypes.node,
};
