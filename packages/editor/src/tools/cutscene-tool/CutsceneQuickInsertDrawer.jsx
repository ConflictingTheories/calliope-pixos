/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { QUICK_INSERT_TEMPLATES } from './cutsceneQuickTemplates.js';

export default function CutsceneQuickInsertDrawer({
  insertTemplate,
  vfxFiles,
  scriptFiles,
  audioFiles,
  mapIds,
  resolvedLiveMap,
  onOpenAsset,
}) {
  const hasAssets =
    vfxFiles.length > 0 || scriptFiles.length > 0 || audioFiles.length > 0 || mapIds.length > 0;

  return (
    <details className="cutscene-tool__quick-insert">
      <summary className="cutscene-tool__quick-summary">Quick Insert Commands</summary>
      <div className="cutscene-tool__quick-grid">
        {QUICK_INSERT_TEMPLATES.map(({ label, template }) => (
          <button
            key={label}
            onClick={() => insertTemplate(template)}
            className="cutscene-tool__quick-btn"
            title={template}
          >
            {label}
          </button>
        ))}
      </div>
      {hasAssets && (
        <div className="cutscene-tool__asset-grid">
          {vfxFiles.length > 0 && (
            <div className="ps-row-xs">
              <select
                aria-label="Insert VFX asset"
                value=""
                onChange={e => {
                  const p = e.target.value;
                  if (!p) return;
                  if (/\.pxfx$/i.test(p)) {
                    const defaultTarget = resolvedLiveMap?.sprites?.[0]?.id || 'hero';
                    insertTemplate(`@vfx ${p} [target=${defaultTarget}]`);
                  } else {
                    const slug = p.replace(/^vfx\//i, '').replace(/\.vfx\.json$/i, '');
                    insertTemplate(`@vfx ${slug} [x=5] [y=5] [z=1] [count=48]`);
                  }
                }}
                className="ps-input ps-flex-1"
              >
                <option value="">Insert VFX ({vfxFiles.length})…</option>
                {vfxFiles.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              {onOpenAsset && (
                <button
                  type="button"
                  onClick={() => onOpenAsset(vfxFiles[0])}
                  title={`Open ${vfxFiles[0]}`}
                  className="cutscene-tool__asset-open-btn"
                >
                  ↗
                </button>
              )}
            </div>
          )}
          {scriptFiles.length > 0 && (
            <div className="ps-row-xs">
              <select
                aria-label="Insert Script asset"
                value=""
                onChange={e => {
                  const p = e.target.value;
                  if (!p) return;
                  insertTemplate(`@do runScript [name=${p}]`);
                }}
                className="ps-input ps-flex-1"
              >
                <option value="">Insert Script ({scriptFiles.length})…</option>
                {scriptFiles.map(p => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
              {onOpenAsset && (
                <button
                  type="button"
                  onClick={() => onOpenAsset(scriptFiles[0])}
                  title={`Open ${scriptFiles[0]}`}
                  className="cutscene-tool__asset-open-btn"
                >
                  ↗
                </button>
              )}
            </div>
          )}
          {audioFiles.length > 0 && (
            <>
              <div className="ps-row-xs">
                <select
                  aria-label="Insert Audio asset"
                  value=""
                  onChange={e => {
                    const p = e.target.value;
                    if (!p) return;
                    const fn = /sfx/i.test(p) ? 'playSfx' : 'playBgm';
                    insertTemplate(`@do ${fn} [name=${p}]`);
                  }}
                  className="ps-input ps-flex-1"
                >
                  <option value="">Insert Audio ({audioFiles.length})…</option>
                  {audioFiles.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
              <div className="ps-row-xs">
                <select
                  aria-label="Insert Voice clip"
                  value=""
                  onChange={e => {
                    const p = e.target.value;
                    if (!p) return;
                    insertTemplate(`@voice ${p}`);
                  }}
                  className="ps-input ps-flex-1"
                >
                  <option value="">Insert Voice (@voice)…</option>
                  {audioFiles.map(p => (
                    <option key={p} value={p}>
                      {p}
                    </option>
                  ))}
                </select>
              </div>
            </>
          )}
          {mapIds.length > 0 && (
            <div className="ps-row-xs">
              <select
                aria-label="Insert Map zone transition"
                value=""
                onChange={e => {
                  const id = e.target.value;
                  if (!id) return;
                  insertTemplate(`@zone ${id} [effect=fade,duration=500]`);
                }}
                className="ps-input ps-flex-1"
              >
                <option value="">Insert Map Zone ({mapIds.length})…</option>
                {mapIds.map(id => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
              {onOpenAsset && (
                <button
                  type="button"
                  onClick={() => onOpenAsset(`maps/${mapIds[0]}/map.json`)}
                  title={`Open maps/${mapIds[0]}/map.json`}
                  className="cutscene-tool__asset-open-btn"
                >
                  ↗
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </details>
  );
}
