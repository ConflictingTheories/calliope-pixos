/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Tileset Sibling Switcher
 * ---------------------------------------------------------------
 * 1-click navigation between tileset.json, tiles.json, and
 * geometry.json in the same tileset directory.
 */

import PropTypes from 'prop-types';

/**
 * Renders the TilesetSiblingSwitcher component.
 * @param {{ active: string, siblingLinks?: Array<any>, onOpenSibling: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function TilesetSiblingSwitcher({ active, siblingLinks = [], onOpenSibling }) {
  if (!Array.isArray(siblingLinks) || siblingLinks.length === 0 || !onOpenSibling) {
    return null;
  }

  return (
    <div
      role="group"
      aria-label="Tileset workspace switcher"
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: 2,
        padding: 2,
        borderRadius: 'var(--radius-md, 6px)',
        background: 'var(--color-bg-elevated, rgba(255,255,255,0.04))',
        border: '1px solid var(--color-border-default)',
      }}
    >
      {siblingLinks.map(link => {
        const isActive = link.id === active;
        const disabled = !link.path;
        return (
          <button
            key={link.id}
            type="button"
            disabled={disabled || isActive}
            onClick={() => link.path && !isActive && onOpenSibling(link.path)}
            title={
              disabled
                ? `${link.label} not found in this tileset folder`
                : isActive
                  ? `Currently editing ${link.label}`
                  : `Switch to ${link.path}`
            }
            style={{
              padding: '3px 9px',
              borderRadius: 'var(--radius-sm, 4px)',
              border: '1px solid transparent',
              fontSize: 11,
              fontWeight: isActive ? 600 : 500,
              cursor: disabled ? 'not-allowed' : isActive ? 'default' : 'pointer',
              background: isActive
                ? 'var(--color-brand-secondary-muted, rgba(56, 189, 248, 0.16))'
                : 'transparent',
              borderColor: isActive ? 'var(--color-brand-secondary, #38bdf8)' : 'transparent',
              color: disabled
                ? 'var(--color-text-tertiary)'
                : isActive
                  ? 'var(--color-text-primary)'
                  : 'var(--color-text-secondary)',
              opacity: disabled ? 0.45 : 1,
              transition: 'background 0.12s, color 0.12s',
            }}
          >
            {link.label}
          </button>
        );
      })}
    </div>
  );
}

TilesetSiblingSwitcher.propTypes = {
  active: PropTypes.oneOf(['tileset', 'tiles', 'geometry']).isRequired,
  siblingLinks: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      path: PropTypes.string,
    })
  ),
  onOpenSibling: PropTypes.func,
};
