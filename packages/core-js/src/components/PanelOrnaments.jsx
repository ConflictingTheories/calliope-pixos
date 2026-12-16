import PropTypes from 'prop-types';

const CORNERS = ['tl', 'tr', 'bl', 'br'];

/**
 * Renders the CornerSvg component.
 * @param {{ ornament: string, corner: string }} props - Component props.
 * @returns {JSX.Element|null}
 */
function CornerSvg({ ornament, corner }) {
  switch (ornament) {
    case 'filigree':
      return (
        <svg viewBox="0 0 24 24" className={`pixos-ornament-svg is-${corner}`} aria-hidden="true">
          <path
            d="M2 14 C2 6 6 2 14 2 M2 9 C4 5 5 4 9 2 M5 15 C5 9 9 5 15 5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <circle cx="5.5" cy="5.5" r="1.6" fill="currentColor" />
        </svg>
      );
    case 'crest':
      return (
        <svg viewBox="0 0 24 24" className={`pixos-ornament-svg is-${corner}`} aria-hidden="true">
          <path
            d="M2 13 L2 3 C6 3 9 2 13 2 M5 10 C5 6 6 5 10 5 L6 9 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <polygon points="4,4 8,4 4,8" fill="currentColor" />
        </svg>
      );
    case 'leaf':
      return (
        <svg viewBox="0 0 24 24" className={`pixos-ornament-svg is-${corner}`} aria-hidden="true">
          <path
            d="M2 15 C2 7 7 2 15 2 M4 10 C7 10 10 7 10 4 C7 4 4 7 4 10 Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinejoin="round"
          />
          <path d="M5 11 L11 5" stroke="currentColor" strokeWidth="1.1" />
        </svg>
      );
    case 'diamond':
      return (
        <svg viewBox="0 0 24 24" className={`pixos-ornament-svg is-${corner}`} aria-hidden="true">
          <polygon
            points="6,2 10,6 6,10 2,6"
            fill="currentColor"
            stroke="currentColor"
            strokeWidth="1"
          />
          <path d="M12 4 L17 4 M4 12 L4 17" stroke="currentColor" strokeWidth="1.4" />
        </svg>
      );
    case 'rivets':
      return (
        <svg viewBox="0 0 24 24" className={`pixos-ornament-svg is-${corner}`} aria-hidden="true">
          <circle cx="5" cy="5" r="2.1" fill="currentColor" />
          <circle cx="11" cy="4.5" r="1.1" fill="currentColor" />
          <circle cx="4.5" cy="11" r="1.1" fill="currentColor" />
        </svg>
      );
    case 'brackets':
      return (
        <svg viewBox="0 0 24 24" className={`pixos-ornament-svg is-${corner}`} aria-hidden="true">
          <path
            d="M2 12 L2 2 L12 2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="square"
          />
        </svg>
      );
    default:
      return null;
  }
}

CornerSvg.propTypes = {
  ornament: PropTypes.string.isRequired,
  corner: PropTypes.oneOf(CORNERS).isRequired,
};

/**
 * Renders 4 decorative corner SVG ornaments inside themed RPG menu/dialogue frames.
 * @param {{ ornament?: string }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function PanelOrnaments({ ornament = 'none' }) {
  if (!ornament || ornament === 'none') return null;
  return (
    <span className={`pixos-ornament-layer pixos-ornament--${ornament}`} aria-hidden="true">
      {CORNERS.map(corner => (
        <span key={corner} className={`pixos-ornament-corner is-${corner}`}>
          <CornerSvg ornament={ornament} corner={corner} />
        </span>
      ))}
    </span>
  );
}

PanelOrnaments.propTypes = {
  ornament: PropTypes.string,
};
