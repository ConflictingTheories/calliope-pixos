import {
  PanelOrnaments,
  resolveHudTheme,
  themeToCssVars,
  themeToDataAttrs,
} from '@pixospritz/ui/runtime';

/**
 * Live Runtime-Parity Menu & Miniature HUD Preview extracted from MenuEditor.jsx.
 * Uses canonical `@pixospritz/ui/runtime` theme tokens and `PanelOrnaments`.
 * @param {{
 *   menu: { title?: string, items: Array<any> },
 *   themeDraft: Record<string, any>,
 *   previewSelection: number,
 *   onSelectPreview: (index: number) => void,
 *   onSelectItem: (index: number) => void,
 *   onPreviewKeyDown: (event: any) => void,
 * }} props
 * @returns {JSX.Element}
 */
export default function MenuPreviewPanel({
  menu,
  themeDraft,
  previewSelection,
  onSelectPreview,
  onSelectItem,
  onPreviewKeyDown,
}) {
  const resolvedPreview = resolveHudTheme(themeDraft);
  const previewVars = themeToCssVars(resolvedPreview);
  const previewAttrs = themeToDataAttrs(resolvedPreview);
  const previewCursor = resolvedPreview.cursorSymbol || '▶';

  return (
    <aside className="ps-menu-editor__preview" aria-label="Menu preview">
      <div className="ps-menu-editor__preview-head">Preview</div>
      <div
        className="ps-menu-editor__preview-box pixos-themed-panel"
        style={previewVars}
        {...previewAttrs}
        tabIndex={0}
        onKeyDown={onPreviewKeyDown}
        aria-label={`${menu.title} preview — use arrow keys to move selection`}
      >
        <PanelOrnaments ornament={resolvedPreview.cornerOrnament} />
        <div className="ps-menu-editor__preview-title pixos-hud-action-title">
          {menu.title || '(no title)'}
        </div>
        <ul className="ps-menu-editor__preview-list">
          {menu.items.map((row, index) => {
            const isSel = index === previewSelection;
            return (
              <li
                key={index}
                className={`ps-menu-editor__preview-item${isSel ? ' is-selected' : ''}${
                  row.enabled === false ? ' is-disabled' : ''
                }`}
                onMouseEnter={() => onSelectPreview(index)}
                onClick={() => onSelectItem(index)}
              >
                {isSel && <span className="ps-menu-editor__preview-cursor">{previewCursor} </span>}
                {row.label || '(untitled)'}
              </li>
            );
          })}
          {menu.items.length === 0 && <li className="ps-menu-editor__preview-empty">Empty menu</li>}
        </ul>
      </div>
      <p className="ps-menu-editor__hint">
        {menu.items[previewSelection]
          ? `Selected: ${menu.items[previewSelection].label} → ${menu.items[previewSelection].action || '(no action)'}`
          : 'Add items to preview navigation.'}
      </p>

      {/* Miniature HUD Preview Strip */}
      <div className="ps-menu-editor__hud-strip" style={previewVars} {...previewAttrs}>
        <div className="ps-menu-editor__hud-mini-card pixos-themed-panel">
          <div className="pixos-hud-unit-header ps-menu-editor__hud-unit-header">
            <span>PLAYER 1</span>
            <span>100/100</span>
          </div>
          <div className="pixos-hud-bar-row">
            <span>HP</span>
            <div className="pixos-hud-bar-track">
              <div className="pixos-hud-bar-fill hp ps-menu-editor__bar-fill--hp" />
            </div>
          </div>
          <div className="pixos-hud-bar-row">
            <span>SP</span>
            <div className="pixos-hud-bar-track">
              <div className="pixos-hud-bar-fill sp ps-menu-editor__bar-fill--sp" />
            </div>
          </div>
        </div>

        <div className="ps-menu-editor__hud-mini-dialogue pixos-themed-panel" {...previewAttrs}>
          <PanelOrnaments ornament={resolvedPreview.cornerOrnament} />
          <div className="ps-menu-editor__hud-dialogue-row">
            <div className="pixos-hud-dialogue-portrait-frame ps-menu-editor__hud-portrait-frame">
              <span>{previewCursor}</span>
            </div>
            <div className="ps-menu-editor__hud-dialogue-copy">
              <div className="ps-menu-editor__hud-speaker">SPEAKER NAME</div>
              <div className="ps-menu-editor__hud-sample-text">Sample dialogue preview.</div>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
