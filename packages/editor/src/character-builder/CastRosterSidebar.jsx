import PropTypes from 'prop-types';
import { Crown, Sliders, Sparkles, Users } from 'lucide-react';
import { Button } from '@pixospritz/ui';
import { groupRosterByRole, PLAYER_PARTY_MODES } from './characterModel.js';

/**
 * Renders the CastRosterSidebar component.
 * @param {{ rosterEntries: Array<any>, playerConfig: Record<string, any>, currentPath: string, currentCharId: string, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function CastRosterSidebar({
  rosterEntries,
  playerConfig,
  currentPath,
  currentCharId,
  onSelectEntry,
  onOpenProjectRules,
  onOpenByocSettings,
}) {
  const grouped = groupRosterByRole(rosterEntries, playerConfig);
  const modeInfo =
    PLAYER_PARTY_MODES.find(m => m.id === playerConfig?.mode) || PLAYER_PARTY_MODES[0];

  const renderGroup = (title, items, emptyLabel) => {
    if (items.length === 0 && !emptyLabel) return null;
    return (
      <div className="char-roster__group">
        <div className="char-roster__group-head">
          <span>{title}</span>
          <span className="char-roster__count">{items.length}</span>
        </div>
        {items.length === 0 ? (
          <div className="char-roster__empty">{emptyLabel}</div>
        ) : (
          <div className="char-roster__list">
            {items.map(entry => {
              const isCurrent = entry.path === currentPath || entry.id === currentCharId;
              return (
                <button
                  key={entry.path}
                  type="button"
                  className={`char-roster__item${isCurrent ? ' is-current' : ''}`}
                  onClick={() => onSelectEntry(entry.path)}
                >
                  <div className="char-roster__item-top">
                    <span className="char-roster__item-name">
                      {entry.isDefaultAvatar && (
                        <Crown
                          size={11}
                          className="char-roster__crown"
                          aria-label="Default Avatar"
                        />
                      )}
                      {entry.name}
                    </span>
                    <span className="char-roster__item-lvl">Lv.{entry.level}</span>
                  </div>
                  <div className="char-roster__item-badges">
                    <span className={`char-badge char-badge--${entry.roleMeta.group}`}>
                      {entry.roleMeta.shortLabel}
                    </span>
                    {entry.partyIndex === 0 && (
                      <span className="char-badge char-badge--leader">Leader</span>
                    )}
                    {entry.partyIndex > 0 && (
                      <span className="char-badge char-badge--party">
                        Party #{entry.partyIndex + 1}
                      </span>
                    )}
                    {entry.isByocTarget && (
                      <span className="char-badge char-badge--byoc">.pxa Target</span>
                    )}
                    {entry.startsAsNpc && entry.roleMeta.group === 'playable' && (
                      <span className="char-badge char-badge--muted">NPC→Hero</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="char-roster" aria-label="Project cast and player status">
      <div className="char-roster__status-card">
        <div className="char-roster__status-head">
          <strong>Player &amp; Avatar Setup</strong>
          <span
            className={`char-badge ${playerConfig?.byocEnabled ? 'char-badge--byoc' : 'char-badge--muted'}`}
          >
            {playerConfig?.byocEnabled ? `BYOC: ${playerConfig.byocPolicy}` : 'BYOC: Off'}
          </span>
        </div>
        <div className="char-roster__status-meta">
          <span>Mode: {modeInfo.label}</span>
          <span>
            Default Avatar: <strong>{playerConfig?.defaultCharacterId || 'Not assigned'}</strong>
          </span>
        </div>
        <div className="char-roster__status-actions">
          <Button size="small" variant="ghost" onClick={onOpenProjectRules}>
            <Sliders size={11} /> Party &amp; Schema
          </Button>
          {onOpenByocSettings && (
            <Button size="small" variant="ghost" onClick={onOpenByocSettings}>
              <Sparkles size={11} /> BYOC Policy
            </Button>
          )}
        </div>
      </div>

      <div className="char-roster__section">
        <div className="char-roster__title">
          <Users size={13} /> Cast Roster ({rosterEntries.length})
        </div>
        {renderGroup('Playable & Party', grouped.playable, 'Assign a protagonist or party member.')}
        {renderGroup('NPCs & Cast', grouped.npc, null)}
        {renderGroup('Enemies & Bosses', grouped.enemy, null)}
      </div>
    </div>
  );
}

CastRosterSidebar.propTypes = {
  rosterEntries: PropTypes.array.isRequired,
  playerConfig: PropTypes.object,
  currentPath: PropTypes.string,
  currentCharId: PropTypes.string,
  onSelectEntry: PropTypes.func.isRequired,
  onOpenProjectRules: PropTypes.func.isRequired,
  onOpenByocSettings: PropTypes.func,
};
