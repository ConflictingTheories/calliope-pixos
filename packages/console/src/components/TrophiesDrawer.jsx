import { useEffect } from 'react';
import PropTypes from 'prop-types';
import { Badge, Button, EmptyState } from '@pixospritz/ui';

/**
 * Renders the TrophiesDrawer component using @pixospritz/ui primitives.
 * @param {{ trophies: Array<any>, unlockedIds: Array<any>, gameTitle: string, onClose: Function }} props - Component props.
 * @returns {JSX.Element}
 */
export default function TrophiesDrawer({ trophies, unlockedIds, gameTitle, onClose }) {
  useEffect(() => {
    const onKeyDown = e => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const list = Array.isArray(trophies) ? trophies : [];
  const unlockedSet = new Set(Array.isArray(unlockedIds) ? unlockedIds : []);
  const unlockedCount = list.filter(t => unlockedSet.has(t.id)).length;

  return (
    <div className="console-controls-popover" role="dialog" aria-label="Cartridge Trophies">
      <div className="drawer-header-row">
        <strong>
          Trophies{gameTitle ? ` · ${gameTitle}` : ''} ({unlockedCount}/{list.length})
        </strong>
        <Button
          variant="secondary"
          size="small"
          className="launcher-button secondary compact"
          onClick={onClose}
          aria-label="Close trophies drawer"
        >
          Close
        </Button>
      </div>

      {list.length === 0 ? (
        <EmptyState message="No trophies registered in this cartridge." />
      ) : (
        <div className="trophy-list">
          {list.map(trophy => {
            const unlocked = unlockedSet.has(trophy.id);
            return (
              <div
                key={trophy.id}
                className={`trophy-row${unlocked ? ' is-unlocked' : ''}`}
                data-testid={`trophy-${trophy.id}`}
              >
                <span className="trophy-icon" aria-hidden="true">
                  {unlocked ? '🏆' : '🔒'}
                </span>
                <div className="trophy-meta">
                  <div className="trophy-title">{trophy.title}</div>
                  <div className="trophy-desc">{trophy.description}</div>
                </div>
                <Badge
                  variant={unlocked ? 'success' : 'default'}
                  className={`trophy-status${unlocked ? ' is-unlocked' : ''}`}
                >
                  {unlocked ? 'Unlocked' : 'Locked'}
                </Badge>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

TrophiesDrawer.propTypes = {
  trophies: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.string.isRequired,
      title: PropTypes.string.isRequired,
      description: PropTypes.string,
    })
  ),
  unlockedIds: PropTypes.arrayOf(PropTypes.string),
  gameTitle: PropTypes.string,
  onClose: PropTypes.func.isRequired,
};
