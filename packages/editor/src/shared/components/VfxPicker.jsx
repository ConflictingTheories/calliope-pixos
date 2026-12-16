import { useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import {
  listPixelVfx,
  listPixelVfxCategories,
} from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';

export const VFX_PRESETS = [
  { id: 'petals', label: 'Petals (Ambient)', color: '#f9a8d4' },
  { id: 'pollen', label: 'Pollen (Ambient)', color: '#fde047' },
  { id: 'fireflies', label: 'Fireflies (Ambient)', color: '#bef264' },
  { id: 'embers', label: 'Embers (Fire)', color: '#fb923c' },
  { id: 'fountain', label: 'Fountain (Water)', color: '#38bdf8' },
  { id: 'sparks', label: 'Sparks (Electric)', color: '#facc15' },
  { id: 'water', label: 'Water Mist', color: '#60a5fa' },
  { id: 'slash', label: 'Slash (Combat)', color: '#f87171' },
  { id: 'heal', label: 'Heal (Support)', color: '#34d399' },
  { id: 'explosion', label: 'Explosion (Burst)', color: '#f97316' },
  { id: 'ice', label: 'Ice Shards', color: '#7dd3fc' },
];

const CATEGORY_COLORS = {
  combat: '#f87171',
  elements: '#38bdf8',
  magic: '#c084fc',
  feedback: '#4ade80',
  environment: '#fde047',
  custom: '#a78bfa',
};

/**
 * Formats category label.
 * @param {*} category - Category.
 * @returns {string}
 */
function formatCategoryLabel(category) {
  return String(category || 'Other')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * VfxPicker: unified picker for ambient particle emitters, all built-in
 * PixelVfxLibrary presets (grouped by category), and project `vfx/*.vfx.json`
 * files, with a lightweight live canvas particle preview.
 */
/**
 * Renders the VfxPicker component.
 * @param {{ label?: string, value?: string, onChange: Function, projectVfxFiles?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function VfxPicker({
  label = 'VFX / Emitter',
  value = '',
  onChange,
  projectVfxFiles = [],
  allowEmpty = true,
  emptyLabel = '— None —',
  showPreview = true,
}) {
  const canvasRef = useRef(null);

  const libraryGroups = useMemo(() => {
    const ambientIds = new Set(VFX_PRESETS.map(p => p.id));
    const allFx = listPixelVfx();
    const categories = listPixelVfxCategories();
    return categories
      .map(cat => ({
        category: cat,
        label: `Pixel VFX — ${formatCategoryLabel(cat)}`,
        items: allFx.filter(fx => fx.category === cat && !ambientIds.has(fx.id)),
      }))
      .filter(group => group.items.length > 0);
  }, []);

  const activePreset = VFX_PRESETS.find(p => p.id === value);
  const activeLibraryFx = useMemo(
    () => (value ? listPixelVfx().find(fx => fx.id === value) : null),
    [value]
  );
  const previewColor =
    activePreset?.color ||
    (activeLibraryFx ? CATEGORY_COLORS[activeLibraryFx.category] || '#a78bfa' : null) ||
    (value ? '#a78bfa' : null);

  useEffect(() => {
    if (!showPreview || !previewColor) return undefined;
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext('2d');
    if (!ctx) return undefined;
    let rafId = 0;
    const particles = Array.from({ length: 14 }, (_, i) => ({
      x: 16 + ((i * 7) % 12) - 6,
      y: 16 + ((i * 5) % 12) - 6,
      vx: Math.cos(i * 1.1) * 0.45,
      vy: -0.35 - (i % 4) * 0.18,
      life: (i % 10) / 10,
    }));

    const step = () => {
      ctx.clearRect(0, 0, 32, 32);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(0, 0, 32, 32);
      for (const p of particles) {
        p.x += p.vx;
        p.y += p.vy;
        p.life += 0.025;
        if (p.life >= 1) {
          p.life = 0;
          p.x = 16 + (Math.random() - 0.5) * 10;
          p.y = 22 + (Math.random() - 0.5) * 6;
        }
        ctx.globalAlpha = Math.max(0, 1 - p.life);
        ctx.fillStyle = previewColor;
        ctx.fillRect(Math.round(p.x), Math.round(p.y), 2, 2);
      }
      ctx.globalAlpha = 1;
      rafId = requestAnimationFrame(step);
    };
    rafId = requestAnimationFrame(step);
    return () => cancelAnimationFrame(rafId);
  }, [showPreview, previewColor]);

  const vfxFiles = (Array.isArray(projectVfxFiles) ? projectVfxFiles : []).filter(
    f => typeof f === 'string' && f.endsWith('.vfx.json')
  );

  const isKnownOption =
    !value || Boolean(activePreset) || Boolean(activeLibraryFx) || vfxFiles.includes(value);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      {label && <span style={{ fontSize: 11, opacity: 0.8 }}>{label}</span>}
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {showPreview && (
          <canvas
            ref={canvasRef}
            width={32}
            height={32}
            aria-hidden="true"
            style={{
              width: 28,
              height: 28,
              borderRadius: 4,
              border: '1px solid var(--color-border-subtle, #334155)',
              background: '#0f172a',
              imageRendering: 'pixelated',
              flexShrink: 0,
            }}
          />
        )}
        <select
          className="ps-input"
          aria-label={label || 'Select VFX'}
          value={value || ''}
          onChange={e => onChange?.(e.target.value)}
          style={{ flex: 1 }}
        >
          {allowEmpty && <option value="">{emptyLabel}</option>}
          {!isKnownOption && <option value={value}>{value} (Custom)</option>}
          <optgroup label="Ambient &amp; Quick Presets">
            {VFX_PRESETS.map(p => (
              <option key={p.id} value={p.id}>
                {p.label}
              </option>
            ))}
          </optgroup>
          {libraryGroups.map(group => (
            <optgroup key={group.category} label={group.label}>
              {group.items.map(fx => (
                <option key={fx.id} value={fx.id}>
                  {fx.label}
                </option>
              ))}
            </optgroup>
          ))}
          {vfxFiles.length > 0 && (
            <optgroup label="Project VFX (.vfx.json)">
              {vfxFiles.map(path => (
                <option key={path} value={path}>
                  {path}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>
    </div>
  );
}

VfxPicker.propTypes = {
  label: PropTypes.string,
  value: PropTypes.string,
  onChange: PropTypes.func.isRequired,
  projectVfxFiles: PropTypes.arrayOf(PropTypes.string),
  allowEmpty: PropTypes.bool,
  emptyLabel: PropTypes.string,
  showPreview: PropTypes.bool,
};

export default VfxPicker;
