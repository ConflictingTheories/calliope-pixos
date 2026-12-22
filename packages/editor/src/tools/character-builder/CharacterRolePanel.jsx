import { useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Copy,
  Crown,
  Edit3,
  MapPin,
  Sparkles,
  Users,
} from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import {
  CHARACTER_ARCHETYPES,
  CHARACTER_ROLES,
  buildCharacterScriptSnippet,
  getArchetypeForRole,
  getRoleMeta,
  inferCharacterRole,
} from './characterModel.js';

/**
 * Clean, flat Overview panel: Identity, Role segmented control, Party/Map links,
 * and collapsible Advanced Flags & PixoScript.
 */
export function CharacterRolePanel({
  charData,
  playerConfig,
  linkedMaps,
  availableClasses = [],
  renamingId = false,
  setRenamingId = null,
  renameIdDraft = '',
  setRenameIdDraft = null,
  handleCommitRenameId = null,
  onMutateChar,
  onUpdatePlayerConfig,
  onOpenProjectRules,
  onOpenByocSettings,
  onOpenAsset,
  toast,
}) {
  const [showAdvanced, setShowAdvanced] = useState(false);

  const effectiveRole = inferCharacterRole(charData, playerConfig);
  const roleMeta = getRoleMeta(effectiveRole);
  const activeArchetype = getArchetypeForRole(effectiveRole);
  const subRoles = CHARACTER_ROLES.filter(r => activeArchetype.roles.includes(r.id));

  const playability = {
    ...roleMeta.defaultPlayability,
    ...(charData.playability || {}),
  };

  const isDefaultAvatar = Boolean(
    playerConfig?.defaultCharacterId && charData.id === playerConfig.defaultCharacterId
  );
  const partyIdx = (playerConfig?.startingParty || []).indexOf(charData.id);
  const isInParty = partyIdx >= 0;

  const handleSelectRole = nextRoleId => {
    const meta = getRoleMeta(nextRoleId);
    onMutateChar(prev => ({
      ...prev,
      role: nextRoleId,
      playability: {
        ...meta.defaultPlayability,
        ...(prev.playability || {}),
        canBeControlled: meta.defaultPlayability.canBeControlled,
        canJoinParty: meta.defaultPlayability.canJoinParty,
        avatarSlot: meta.defaultPlayability.avatarSlot,
      },
    }));
  };

  const handleTogglePlayability = (key, checked) => {
    onMutateChar(prev => ({
      ...prev,
      role: prev.role || effectiveRole,
      playability: {
        ...playability,
        [key]: checked,
      },
    }));
  };

  const scriptSnippet = buildCharacterScriptSnippet(charData, playerConfig);

  return (
    <div className="char-pane">
      {/* 1. Identity */}
      <section className="char-section">
        <div className="char-section__head">
          <h4>Identity</h4>
          <div className="char-id-inline">
            {renamingId && setRenamingId && setRenameIdDraft && handleCommitRenameId ? (
              <>
                <Input
                  value={renameIdDraft}
                  onChange={e => setRenameIdDraft(e.target.value)}
                  onKeyDown={e => {
                    if (e.key === 'Enter') handleCommitRenameId();
                    if (e.key === 'Escape') setRenamingId(false);
                  }}
                  placeholder="hero_id"
                />
                <Button size="small" variant="primary" onClick={handleCommitRenameId}>
                  Apply
                </Button>
                <Button size="small" variant="ghost" onClick={() => setRenamingId(false)}>
                  Cancel
                </Button>
              </>
            ) : (
              <>
                <span className="char-id-tag">
                  ID: <code>{charData.id || 'hero'}</code>
                </span>
                {setRenamingId && setRenameIdDraft && (
                  <button
                    type="button"
                    className="char-text-btn"
                    onClick={() => {
                      setRenameIdDraft(charData.id || '');
                      setRenamingId(true);
                    }}
                  >
                    <Edit3 size={11} /> Rename
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        <div className="char-form-grid char-form-grid--2">
          <label className="char-field">
            <span>Display Name</span>
            <Input
              value={charData.name || ''}
              onChange={e => onMutateChar({ name: e.target.value })}
              placeholder="Character Name"
            />
          </label>
          <label className="char-field">
            <span>
              Class
              {onOpenAsset && (
                <button
                  type="button"
                  className="char-text-btn"
                  onClick={() => onOpenAsset('data/classes.json')}
                >
                  Open DB
                </button>
              )}
            </span>
            {availableClasses.length > 0 ? (
              <div className="char-row">
                <select
                  className="ps-input"
                  aria-label="Character class"
                  value={charData.classId || ''}
                  onChange={e => onMutateChar({ classId: e.target.value })}
                >
                  <option value="">(None)</option>
                  {charData.classId &&
                    !availableClasses.some(c => (c?.id || c) === charData.classId) && (
                      <option value={charData.classId}>{charData.classId} (custom)</option>
                    )}
                  {availableClasses.map(cls => {
                    const id = typeof cls === 'string' ? cls : cls?.id || '';
                    const label = typeof cls === 'string' ? cls : cls?.name || id;
                    if (!id) return null;
                    return (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    );
                  })}
                </select>
                {(() => {
                  const matchedClass = availableClasses.find(
                    c => typeof c === 'object' && c?.id === charData.classId
                  );
                  if (!matchedClass?.baseStats) return null;
                  return (
                    <Button
                      size="small"
                      variant="ghost"
                      title="Copy baseStats from this class in data/classes.json onto this character"
                      onClick={() => {
                        onMutateChar(prev => ({
                          ...prev,
                          stats: { ...(prev.stats || {}), ...matchedClass.baseStats },
                        }));
                        toast?.success?.(
                          `Applied ${matchedClass.name || matchedClass.id} base stats`
                        );
                      }}
                    >
                      Apply Stats
                    </Button>
                  );
                })()}
              </div>
            ) : (
              <Input
                value={charData.classId || ''}
                onChange={e => onMutateChar({ classId: e.target.value })}
                placeholder="e.g. vanguard, mage"
              />
            )}
          </label>
        </div>
      </section>

      {/* 2. Role */}
      <section className="char-section">
        <div className="char-section__head">
          <h4>Role</h4>
          {subRoles.length > 1 && (
            <div className="char-subroles">
              {subRoles.map(role => (
                <button
                  key={role.id}
                  type="button"
                  className={`char-chip-btn${effectiveRole === role.id ? ' is-active' : ''}`}
                  onClick={() => handleSelectRole(role.id)}
                >
                  {role.label}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="char-seg" role="radiogroup" aria-label="Character archetype">
          {CHARACTER_ARCHETYPES.map(arch => {
            const active = activeArchetype.id === arch.id;
            return (
              <button
                key={arch.id}
                type="button"
                role="radio"
                aria-checked={active}
                className={`char-seg__btn${active ? ' is-active' : ''}`}
                onClick={() => {
                  if (!active) handleSelectRole(arch.defaultRole);
                }}
              >
                {arch.label}
              </button>
            );
          })}
        </div>
        <p className="char-hint">{activeArchetype.summary}</p>
      </section>

      {/* 3. Party & World */}
      <section className="char-section">
        <div className="char-section__head">
          <h4>Party &amp; World</h4>
          <div className="char-row">
            <button type="button" className="char-text-btn" onClick={onOpenProjectRules}>
              Party Rules
            </button>
            {onOpenByocSettings && (
              <button type="button" className="char-text-btn" onClick={onOpenByocSettings}>
                <Sparkles size={11} /> BYOC
              </button>
            )}
          </div>
        </div>

        {onUpdatePlayerConfig && (
          <div className="char-row char-row--wrap">
            <Button
              size="small"
              variant={isDefaultAvatar ? 'primary' : 'secondary'}
              disabled={isDefaultAvatar}
              onClick={() => onUpdatePlayerConfig({ setDefaultAvatar: charData.id })}
            >
              <Crown size={12} /> {isDefaultAvatar ? 'Default Hero' : 'Set as Default Hero'}
            </Button>
            <Button
              size="small"
              variant={isInParty ? 'primary' : 'secondary'}
              onClick={() =>
                onUpdatePlayerConfig(
                  isInParty ? { removeFromParty: charData.id } : { addToParty: charData.id }
                )
              }
            >
              <Users size={12} />{' '}
              {partyIdx === 0
                ? 'Party Leader (#1)'
                : isInParty
                  ? `Party Member (#${partyIdx + 1})`
                  : 'Add to Party'}
            </Button>
          </div>
        )}

        {linkedMaps.length > 0 && (
          <div className="char-chips">
            <span className="char-hint">
              <MapPin size={11} /> Placed on:
            </span>
            {linkedMaps.map(m => (
              <button
                key={m.path}
                type="button"
                className="char-chip-btn"
                onClick={() => onOpenAsset?.(m.path)}
              >
                {m.id}
              </button>
            ))}
          </div>
        )}
      </section>

      {/* 4. Collapsible Advanced */}
      <section className="char-section char-section--last">
        <button
          type="button"
          className="char-disclosure"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced(v => !v)}
        >
          {showAdvanced ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          <span>Advanced Flags &amp; PixoScript</span>
        </button>

        {showAdvanced && (
          <div className="char-disclosure__body">
            <div className="char-flags">
              <label className="char-check">
                <input
                  type="checkbox"
                  checked={Boolean(playability.canBeControlled)}
                  onChange={e => handleTogglePlayability('canBeControlled', e.target.checked)}
                />
                <span>Player-controllable</span>
              </label>
              <label className="char-check">
                <input
                  type="checkbox"
                  checked={Boolean(playability.canJoinParty)}
                  onChange={e => handleTogglePlayability('canJoinParty', e.target.checked)}
                />
                <span>Can join party</span>
              </label>
              <label className="char-check">
                <input
                  type="checkbox"
                  checked={Boolean(playability.startsAsNpc)}
                  onChange={e => handleTogglePlayability('startsAsNpc', e.target.checked)}
                />
                <span>Starts as NPC</span>
              </label>
              <label className="char-check">
                <input
                  type="checkbox"
                  checked={Boolean(playability.avatarSlot)}
                  onChange={e => handleTogglePlayability('avatarSlot', e.target.checked)}
                />
                <span>Fallback BYOC slot</span>
              </label>
            </div>

            <div className="char-section__head">
              <span className="char-hint">PixoScript Snippet</span>
              <button
                type="button"
                className="char-text-btn"
                onClick={() => {
                  navigator.clipboard?.writeText?.(scriptSnippet);
                  toast?.success?.('Copied PixoScript snippet');
                }}
              >
                <Copy size={11} /> Copy
              </button>
            </div>
            <pre className="char-code">{scriptSnippet}</pre>
          </div>
        )}
      </section>
    </div>
  );
}
