/*
 * ---------------------------------------------------------------
 *            PixoSpritz – Editor – AssetPicker
 * ---------------------------------------------------------------
 * Unified reference picker for scripts, sprites, objects, tilesets,
 * audio, and game modes. Replaces raw free-text reference inputs with
 * a package-aware selector that supports inline "Open" and "Create new".
 */

import { useId } from 'react';
import PropTypes from 'prop-types';
import { ExternalLink, Plus } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui/studio';

/**
 * Renders the AssetPicker component.
 * @param {{ label: React.ReactNode, value?: string, onChange: Function, options?: Array<any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function AssetPicker({
  label,
  value = '',
  onChange,
  options = [],
  placeholder = 'Select or enter path…',
  onOpenAsset = null,
  onCreateAsset = null,
  resolveOpenPath = v => v,
  createDefaultPath = null,
  className = '',
  monospace = true,
}) {
  const listId = useId();
  const cleanValue = String(value || '').trim();
  const hasOptions = Array.isArray(options) && options.length > 0;
  const openTarget = cleanValue ? resolveOpenPath(cleanValue) : '';

  return (
    <div className={`map-editor__field ${className}`.trim()}>
      {label && <label className="map-editor__label">{label}</label>}
      <div className="map-editor__script-row">
        <Input
          list={hasOptions ? listId : undefined}
          value={value || ''}
          onChange={e => onChange(typeof e === 'string' ? e : e.target.value)}
          placeholder={placeholder}
          className={monospace ? 'map-editor__code' : undefined}
        />
        {hasOptions && (
          <>
            <datalist id={listId}>
              {options.map(opt => (
                <option key={opt} value={opt} />
              ))}
            </datalist>
            <select
              aria-label={`${label || 'Asset'} quick pick`}
              className="ps-input"
              style={{ minWidth: 112, maxWidth: 168, fontSize: 12 }}
              value={options.includes(cleanValue) ? cleanValue : ''}
              onChange={e => {
                if (e.target.value) onChange(e.target.value);
              }}
            >
              <option value="">Pick…</option>
              {options.map(opt => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </>
        )}
        {onOpenAsset && openTarget && (
          <Button
            size="sm"
            appearance="ghost"
            title={`Open ${openTarget}`}
            aria-label={`Open ${openTarget}`}
            onClick={() => onOpenAsset(openTarget)}
          >
            <ExternalLink size={14} />
          </Button>
        )}
        {onCreateAsset && (
          <Button
            size="sm"
            appearance="ghost"
            title={createDefaultPath ? `Create ${createDefaultPath}` : 'Create new asset'}
            aria-label={`Create new ${label || 'asset'}`}
            onClick={() => {
              const target = cleanValue ? resolveOpenPath(cleanValue) : createDefaultPath || '';
              if (target) onCreateAsset(target, nextPath => onChange(nextPath || target));
            }}
          >
            <Plus size={14} />
          </Button>
        )}
      </div>
    </div>
  );
}

AssetPicker.propTypes = {
  label: PropTypes.node,
  value: PropTypes.string,
  onChange: PropTypes.func,
  options: PropTypes.arrayOf(PropTypes.oneOfType([PropTypes.string, PropTypes.object])),
  placeholder: PropTypes.string,
  onOpenAsset: PropTypes.func,
  onCreateAsset: PropTypes.func,
  resolveOpenPath: PropTypes.func,
  createDefaultPath: PropTypes.string,
  className: PropTypes.string,
  monospace: PropTypes.bool,
};

export default AssetPicker;
