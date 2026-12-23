import { CheckCircle2, Copy, FolderUp, Plus, Trash2, Upload } from 'lucide-react';
import { CANONICAL_LAYER_SLOTS } from 'pixospritz-specs';
import { Button, Input } from '@pixospritz/ui';
import { sanitizeSpriteId } from './spriteBakerEngine.js';

/**
 * Modular 3D overlay node & equipment attachment controls for SpriteBaker.
 */
export function SpriteBakerModularControls({
  bakeMode,
  setBakeMode,
  meshNodes,
  toggleMeshNode,
  setMeshNodeSlot,
  attachmentFileRef,
  handleAttach3DPart,
  attachments,
  rigBones,
  handleUpdateAttachment,
  handleRemoveAttachment,
}) {
  return (
    <div className="sprite-baker__modular-box">
      <div className="sprite-baker__row sprite-baker__row--between">
        <strong>Modular 3D Overlays</strong>
        <div className="sprite-baker__presets">
          <button
            type="button"
            className={`sprite-baker__pill${bakeMode === 'single' ? ' is-active' : ''}`}
            onClick={() => setBakeMode('single')}
          >
            Single Sheet
          </button>
          <button
            type="button"
            className={`sprite-baker__pill${bakeMode === 'modular' ? ' is-active' : ''}`}
            onClick={() => setBakeMode('modular')}
          >
            Modular Layers
          </button>
        </div>
      </div>

      {meshNodes.length > 0 && (
        <div className="sprite-baker__parts-list">
          {meshNodes.map(node => (
            <div key={node.index} className="sprite-baker__part-row">
              <label className="sprite-baker__check">
                <input
                  type="checkbox"
                  checked={node.enabled}
                  onChange={() => toggleMeshNode(node.index)}
                />
                <span>{node.name}</span>
              </label>
              <select
                className="ps-input"
                aria-label={`Layer slot for ${node.name}`}
                value={node.slot}
                onChange={e => setMeshNodeSlot(node.index, e.target.value)}
              >
                {CANONICAL_LAYER_SLOTS.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.id}
                  </option>
                ))}
              </select>
            </div>
          ))}
        </div>
      )}

      <div className="sprite-baker__row">
        <Button size="xs" variant="secondary" onClick={() => attachmentFileRef.current?.click()}>
          <Plus size={12} /> Attach 3D Equipment / Hair (.glb/.obj)
        </Button>
        <input
          ref={attachmentFileRef}
          type="file"
          accept=".glb,.gltf,.obj"
          hidden
          onChange={e => {
            const f = e.target.files?.[0];
            e.target.value = '';
            if (f) handleAttach3DPart(f);
          }}
        />
      </div>

      {attachments.length > 0 && (
        <div className="sprite-baker__parts-list">
          {attachments.map(att => (
            <div key={att.id} className="sprite-baker__att-row">
              <div className="sprite-baker__row sprite-baker__row--between">
                <label className="sprite-baker__check">
                  <input
                    type="checkbox"
                    checked={att.visible}
                    onChange={e => handleUpdateAttachment(att.id, { visible: e.target.checked })}
                  />
                  <span>
                    {att.id} <em>({att.mode})</em>
                  </span>
                </label>
                <button
                  type="button"
                  className="sprite-baker__pill"
                  onClick={() => handleRemoveAttachment(att.id)}
                  title="Remove attachment"
                >
                  <Trash2 size={11} />
                </button>
              </div>
              <div className="sprite-baker__att-controls">
                <select
                  className="ps-input"
                  aria-label={`Slot for ${att.id}`}
                  value={att.slot}
                  onChange={e => handleUpdateAttachment(att.id, { slot: e.target.value })}
                >
                  {CANONICAL_LAYER_SLOTS.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.id}
                    </option>
                  ))}
                </select>
                {att.mode === 'bone' && rigBones.length > 0 && (
                  <select
                    className="ps-input"
                    aria-label={`Bone socket for ${att.id}`}
                    value={att.attachBoneIndex}
                    onChange={e =>
                      handleUpdateAttachment(att.id, {
                        attachBoneIndex: Number(e.target.value),
                      })
                    }
                  >
                    <option value={-1}>Origin</option>
                    {rigBones.map(b => (
                      <option key={b.index} value={b.index}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/**
 * Import external PNG + JSON pair card for SpriteBaker.
 */
export function SpriteBakerImportCard({
  spriteId,
  setSpriteId,
  importPngRef,
  importPngFile,
  setImportPngFile,
  importJsonRef,
  importJsonFile,
  setImportJsonFile,
  hasPackage,
  handleImportExternalPair,
}) {
  return (
    <section className="sprite-baker__card">
      <h3>Import Blender / External Sprite Sheet</h3>
      <label className="sprite-baker__field">
        <span>Sprite ID</span>
        <Input value={spriteId} onChange={e => setSpriteId(e.target.value)} placeholder="hero" />
      </label>
      <div className="sprite-baker__row">
        <Button size="sm" onClick={() => importPngRef.current?.click()}>
          <Upload size={13} /> Pick PNG Sheet
        </Button>
        <span className="sprite-baker__filename">{importPngFile?.name || 'Required (.png)'}</span>
      </div>
      <input
        ref={importPngRef}
        type="file"
        accept=".png,image/png"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) {
            setImportPngFile(f);
            if (!spriteId || spriteId === 'hero_3d') setSpriteId(sanitizeSpriteId(f.name));
          }
        }}
      />
      <div className="sprite-baker__row">
        <Button size="sm" variant="ghost" onClick={() => importJsonRef.current?.click()}>
          <Upload size={13} /> Pick JSON (optional)
        </Button>
        <span className="sprite-baker__filename">
          {importJsonFile?.name || 'Auto-generated if omitted'}
        </span>
      </div>
      <input
        ref={importJsonRef}
        type="file"
        accept=".json,application/json"
        hidden
        onChange={e => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) setImportJsonFile(f);
        }}
      />
      <Button
        variant="primary"
        size="sm"
        disabled={!importPngFile || !hasPackage}
        onClick={handleImportExternalPair}
      >
        <CheckCircle2 size={14} /> Import into Package (.pxz)
      </Button>
    </section>
  );
}

/**
 * Headless Blender CLI generator output panel for SpriteBaker.
 */
export function SpriteBakerBlenderPanel({
  blenderCmd,
  sheetSummary,
  cellWidth,
  cellHeight,
  onCopy,
  onSwitchToImport,
}) {
  return (
    <div className="sprite-baker__blender-panel">
      <h3>Headless Blender Sprite Baker Command</h3>
      <p>
        Run this command on any <code>.blend</code> character rig (such as{' '}
        <code>RPG Maker Character-Pixeled.blend</code> or Kenney{' '}
        <code>Animated Characters Bundle</code>) to render all directions &amp; actions and emit a
        PixoSpritz-ready PNG + JSON pair.
      </p>
      <pre className="sprite-baker__code">{blenderCmd}</pre>
      <div className="sprite-baker__row">
        <Button variant="primary" size="sm" onClick={onCopy}>
          <Copy size={13} /> Copy Command
        </Button>
        <Button variant="ghost" size="sm" onClick={onSwitchToImport}>
          <FolderUp size={13} /> Import Output into Package →
        </Button>
      </div>
      <div className="sprite-baker__meta-box">
        <strong>Output Sheet Layout:</strong> {sheetSummary.width}×{sheetSummary.height}px (
        {sheetSummary.cols} cols × {sheetSummary.dirs} rows · {cellWidth}×{cellHeight}px cells)
      </div>
    </div>
  );
}
