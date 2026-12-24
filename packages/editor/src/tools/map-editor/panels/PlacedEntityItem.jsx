import { Play, Settings, X, Zap } from 'lucide-react';
import { isPortalSprite } from '../render/mapWebGLRenderer.js';

/**
 * Renders a single placed entity row (sprite, object, portal, animated tile, or light)
 * with format/animation/portal/behavior/script chips and a remove action.
 *
 * @param {{
 *   item: Record<string, any>,
 *   idx: number,
 *   opts: {
 *     key?: string|number,
 *     selected: number|null,
 *     swatch?: string,
 *     title: string,
 *     meta: string,
 *     onToggle: (idx: number|null) => void,
 *     onRemove: () => void,
 *   },
 *   availableModelAssets?: Array<any>,
 *   onOpenScript?: (scriptPath: string) => void,
 * }} props
 * @returns {JSX.Element}
 */
export function PlacedEntityItem({
  item,
  idx,
  opts,
  availableModelAssets = [],
  onOpenScript = null,
}) {
  const selected = opts.selected === idx;
  const chips = [];
  const matchedModel = availableModelAssets.find(m => m.type === item.type);
  if (matchedModel && matchedModel.format !== 'sprite') {
    chips.push({ label: matchedModel.format.toUpperCase(), warn: false });
  }
  if (item.animation) {
    chips.push({
      icon: <Play size={10} aria-hidden="true" />,
      label: item.animation,
      warn: false,
    });
  }
  if (isPortalSprite(item)) {
    const target = item.zones?.[0];
    chips.push({
      label: target
        ? `→ ${target}${item.targetPortal ? `:${item.targetPortal}` : ''}`
        : 'Unlinked portal',
      warn: !target,
    });
  }
  if (item.behaviors) {
    for (const b of Object.keys(item.behaviors)) {
      chips.push({
        icon: <Settings size={10} aria-hidden="true" />,
        label: b,
        warn: false,
      });
    }
  }
  if (item.scripts && typeof item.scripts === 'object') {
    for (const [hook, file] of Object.entries(item.scripts)) {
      if (file) {
        chips.push({
          icon: <Zap size={10} aria-hidden="true" />,
          label: `${hook}: ${file}`,
          warn: false,
          script: file,
        });
      }
    }
  }

  return (
    <div key={opts.key ?? idx}>
      <div
        className={`map-editor__item${selected ? ' is-selected' : ''}`}
        role="button"
        tabIndex={0}
        onClick={() => opts.onToggle(selected ? null : idx)}
        onKeyDown={e => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            opts.onToggle(selected ? null : idx);
          }
        }}
      >
        {opts.swatch && <span className="map-editor__swatch" style={{ background: opts.swatch }} />}
        <span className="map-editor__item-main">
          <span className="map-editor__list-item-title">{opts.title}</span>
          <span className="map-editor__list-item-meta">{opts.meta}</span>
          {chips.length > 0 && (
            <div className="map-editor__chips">
              {chips.map((c, cIdx) => (
                <span
                  role="button"
                  tabIndex={0}
                  onKeyDown={e => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.currentTarget.click();
                    }
                  }}
                  key={cIdx}
                  className={`map-editor__conn-chip${c.warn ? ' map-editor__conn-chip--warn' : ''}`}
                  onClick={e => {
                    if (c.script && onOpenScript) {
                      e.stopPropagation();
                      onOpenScript(c.script);
                    }
                  }}
                >
                  {c.icon}
                  {c.label}
                </span>
              ))}
            </div>
          )}
        </span>
        <button
          type="button"
          className="map-editor__icon-btn map-editor__icon-btn--danger"
          title="Remove"
          aria-label={`Remove ${opts.title}`}
          onClick={e => {
            e.stopPropagation();
            opts.onRemove();
          }}
        >
          <X size={12} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
