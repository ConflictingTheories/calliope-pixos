import {
  AlertTriangle,
  Code2,
  Compass,
  Copy,
  Download,
  Grid,
  Pause,
  Play,
  RefreshCw,
  User,
} from 'lucide-react';
import { Button } from '@pixospritz/ui';
import {
  ContextMenu,
  copyTextToClipboard,
  useContextMenu,
} from '../../shared/components/ContextMenu.jsx';
import { useToast } from '../../shared/components/Toast.jsx';

const COMPASS_ROWS = [
  ['NW', 'N', 'NE', 'E'],
  ['W', 'S', 'SW', 'SE'],
];

const ZOOM_OPTIONS = [
  { value: 0.85, label: '0.85×' },
  { value: 1, label: '1×' },
  { value: 1.35, label: '1.35×' },
  { value: 1.75, label: '1.75×' },
];

/**
 * Clean, generous live character showcase column mounted directly inside the
 * Character Designer.
 */
export function CharacterPreviewStage({
  canvasRef,
  charData,
  roleMeta,
  baseSpriteDef,
  derivedStats,
  customizationMode,
  previewDir,
  setPreviewDir,
  previewAnim,
  setPreviewAnim,
  availableAnimKeys,
  previewPlaying,
  setPreviewPlaying,
  previewZoom,
  setPreviewZoom,
  showChecker,
  setShowChecker,
  inGameMapSpritePath,
  onSyncInGameSprite,
  onRandomizeLook,
  onExportFlattened,
  onExportPxa,
  onOpenAvatarHub,
}) {
  const toast = useToast();
  const { menu: ctxMenu, openContextMenu, closeContextMenu } = useContextMenu();
  const spriteDims = baseSpriteDef?.tileSize
    ? `${baseSpriteDef.tileSize[0]}×${baseSpriteDef.tileSize[1]}`
    : null;
  const spriteMismatch =
    Boolean(inGameMapSpritePath) &&
    inGameMapSpritePath !== (charData.sprite || '').trim().replace(/^\/+/, '');

  const allDirs = COMPASS_ROWS.flat();
  const cycleDirection = () => {
    const idx = allDirs.indexOf(previewDir);
    setPreviewDir?.(allDirs[(idx + 1) % allDirs.length]);
  };

  return (
    <aside className="char-stage" aria-label="Character live preview">
      {/* Hero Sprite Showcase */}
      <div
        className={`char-stage__viewport${showChecker ? ' px-checkerboard' : ''}`}
        onContextMenu={e => openContextMenu(e, { kind: 'stage' })}
      >
        <canvas
          ref={canvasRef}
          className="char-stage__canvas"
          aria-label="Layered character preview"
        />
        <div className="char-stage__viewport-hud">
          {spriteDims && <span className="char-stage__dims">{spriteDims}</span>}
          <button
            type="button"
            className={`char-stage__hud-btn${showChecker ? ' is-active' : ''}`}
            onClick={() => setShowChecker(v => !v)}
            title={showChecker ? 'Dark studio backdrop' : 'Show transparency grid'}
            aria-label="Toggle transparency grid"
          >
            <Grid size={13} />
          </button>
        </div>
      </div>

      {/* Character Nameplate */}
      <div className="char-stage__nameplate">
        <div className="char-stage__nameplate-main">
          <h3>{charData.name || charData.id || 'Character'}</h3>
          <span className="char-stage__level">Lv.{charData.level}</span>
        </div>
        {roleMeta && (
          <span className={`char-pill char-pill--${roleMeta.group}`}>{roleMeta.shortLabel}</span>
        )}
      </div>

      {/* In-Game Map Sprite Mismatch Notice */}
      {spriteMismatch && (
        <div className="char-stage__mismatch" role="status">
          <AlertTriangle size={14} aria-hidden="true" />
          <span>
            Maps use <code>{inGameMapSpritePath}</code>
          </span>
          <Button
            size="small"
            variant="primary"
            onClick={() => onSyncInGameSprite?.(inGameMapSpritePath)}
          >
            Sync
          </Button>
        </div>
      )}

      {/* Playback & Zoom Controls */}
      <div className="char-stage__transport">
        <button
          type="button"
          className="char-stage__play-btn"
          onClick={() => setPreviewPlaying(p => !p)}
          title={previewPlaying ? 'Pause animation' : 'Play animation'}
          aria-label={previewPlaying ? 'Pause animation' : 'Play animation'}
        >
          {previewPlaying ? <Pause size={13} /> : <Play size={13} />}
        </button>
        <select
          className="ps-input char-stage__anim-select"
          aria-label="Preview animation"
          value={previewAnim}
          onChange={e => setPreviewAnim(e.target.value)}
        >
          {availableAnimKeys.map(a => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </select>
        <div className="char-stage__zoom-seg" role="group" aria-label="Preview zoom">
          {ZOOM_OPTIONS.map(opt => (
            <button
              key={opt.value}
              type="button"
              className={`char-stage__zoom-btn${previewZoom === opt.value ? ' is-active' : ''}`}
              onClick={() => setPreviewZoom(opt.value)}
              aria-pressed={previewZoom === opt.value}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* 4x2 Breathable Direction Selector */}
      <div className="char-stage__dirs" role="group" aria-label="Preview direction">
        {COMPASS_ROWS.flat().map(d => (
          <button
            key={d}
            type="button"
            className={`char-stage__dir-btn${previewDir === d ? ' is-active' : ''}`}
            onClick={() => setPreviewDir(d)}
            aria-pressed={previewDir === d}
          >
            {d}
          </button>
        ))}
      </div>

      {/* Clean 2-Column Derived Stats */}
      <div className="char-stage__stats">
        {Object.entries(derivedStats).map(([k, v]) => (
          <div key={k} className="char-stage__stat-row">
            <span>{k.toUpperCase()}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>

      {/* Export Footer */}
      <div className="char-stage__actions">
        <Button size="small" variant="primary" onClick={() => onExportPxa()}>
          <Download size={13} /> Export .pxa
        </Button>
        <Button size="small" variant="secondary" onClick={onExportFlattened}>
          <Download size={13} /> PNG
        </Button>
        {customizationMode !== 'fixed' && (
          <Button
            size="small"
            variant="ghost"
            onClick={onRandomizeLook}
            title="Randomize modular look"
          >
            <RefreshCw size={13} />
          </Button>
        )}
        {onOpenAvatarHub && (
          <Button
            size="small"
            variant="ghost"
            onClick={() => onExportPxa({ openInHub: true })}
            title="Test in Avatar & BYOC Hub"
          >
            Hub
          </Button>
        )}
      </div>

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          ariaLabel="Character preview actions"
          header={{
            title: charData.name || charData.id || 'Character',
            subtitle: `Lv.${charData.level} · ${previewAnim} (${previewDir})`,
            badge: spriteDims || 'Rig',
            icon: <User size={13} />,
          }}
          info={[
            { label: 'Zoom', value: `${previewZoom}×` },
            { label: 'Sprite', value: charData.sprite || 'Modular' },
          ]}
          items={[
            {
              id: 'toggle-play',
              label: previewPlaying ? 'Pause Animation' : 'Play Animation',
              icon: previewPlaying ? <Pause size={13} /> : <Play size={13} />,
              shortcut: 'Space',
              onClick: () => setPreviewPlaying?.(p => !p),
            },
            {
              id: 'cycle-dir',
              label: 'Rotate Facing Direction',
              icon: <Compass size={13} />,
              onClick: cycleDirection,
            },
            {
              id: 'toggle-grid',
              label: 'Transparency Grid',
              icon: <Grid size={13} />,
              active: showChecker,
              onClick: () => setShowChecker?.(v => !v),
            },
            {
              id: 'randomize-look',
              label: 'Randomize Modular Look',
              icon: <RefreshCw size={13} />,
              hidden: customizationMode === 'fixed' || !onRandomizeLook,
              onClick: () => onRandomizeLook?.(),
            },
            { type: 'separator' },
            {
              id: 'copy-char-id',
              label: `Copy ID (${charData.id || 'character'})`,
              icon: <Copy size={13} />,
              hidden: !charData.id,
              onClick: () => copyTextToClipboard(charData.id, toast, `Copied ${charData.id}`),
            },
            {
              id: 'copy-char-json',
              label: 'Copy Character JSON',
              icon: <Code2 size={13} />,
              onClick: () =>
                copyTextToClipboard(
                  JSON.stringify(charData, null, 2),
                  toast,
                  'Copied character JSON'
                ),
            },
            { type: 'separator' },
            {
              id: 'export-pxa',
              label: 'Export .pxa Avatar',
              icon: <Download size={13} />,
              hidden: !onExportPxa,
              onClick: () => onExportPxa?.(),
            },
            {
              id: 'export-png',
              label: 'Export Flattened PNG',
              icon: <Download size={13} />,
              hidden: !onExportFlattened,
              onClick: () => onExportFlattened?.(),
            },
          ]}
          onClose={closeContextMenu}
        />
      )}
    </aside>
  );
}
