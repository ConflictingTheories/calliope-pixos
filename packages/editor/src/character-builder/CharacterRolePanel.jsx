import PropTypes from 'prop-types';
import { Copy, Crown, MapPin, ShieldCheck, Sparkles, UserCheck, Users } from 'lucide-react';
import { Button, Input } from '@pixospritz/ui';
import {
  CHARACTER_ROLES,
  CUSTOMIZATION_MODES,
  BYOC_TARGET_MODES,
  buildCharacterScriptSnippet,
  getRoleMeta,
  inferCharacterRole,
} from './characterModel.js';

/**
 * Renders the CharacterRolePanel component.
 * @param {{ charData: Record<string, any>, playerConfig: Record<string, any>, linkedMaps: Array<any>, onMutateChar: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function CharacterRolePanel({
  charData,
  playerConfig,
  linkedMaps,
  onMutateChar,
  onUpdatePlayerConfig,
  onOpenProjectRules,
  onOpenByocSettings,
  onOpenAsset,
  toast,
}) {
  const effectiveRole = inferCharacterRole(charData, playerConfig);
  const roleMeta = getRoleMeta(effectiveRole);
  const playability = {
    ...roleMeta.defaultPlayability,
    ...(charData.playability || {}),
  };
  const customization = {
    mode:
      charData.customization?.mode ||
      ((charData.appearance?.layers || []).length > 0 ? 'modular' : 'fixed'),
    allowNameChange: Boolean(charData.customization?.allowNameChange),
    ...(charData.customization || {}),
  };

  const isDefaultAvatar = Boolean(
    playerConfig?.defaultCharacterId && charData.id === playerConfig.defaultCharacterId
  );
  const partyIdx = (playerConfig?.startingParty || []).indexOf(charData.id);
  const isInParty = partyIdx >= 0;
  const byocTargetInfo =
    BYOC_TARGET_MODES.find(m => m.id === playerConfig?.byocTarget) || BYOC_TARGET_MODES[0];

  const isByocOverrideTarget =
    playerConfig?.byocEnabled &&
    playerConfig?.byocTarget !== 'disabled' &&
    ((playerConfig.byocTarget === 'default_avatar' &&
      (isDefaultAvatar || playability.avatarSlot)) ||
      (playerConfig.byocTarget === 'active_leader' && partyIdx === 0));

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

  const handleSetCustomizationMode = mode => {
    onMutateChar(prev => ({
      ...prev,
      customization: {
        ...customization,
        mode,
      },
    }));
  };

  const scriptSnippet = buildCharacterScriptSnippet(charData, playerConfig);

  return (
    <div className="char-builder__section-stack">
      {/* Core Identity */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Character Identity</h3>
          <span className="char-scope-tag char-scope-tag--char">Per-Character</span>
        </div>
        <div className="char-builder__form-grid">
          <label className="char-builder__field">
            <span>Display Name</span>
            <Input
              value={charData.name || ''}
              onChange={e => onMutateChar({ name: e.target.value })}
              placeholder="Character Name"
            />
          </label>
          <label className="char-builder__field">
            <span>Class / Archetype</span>
            <Input
              value={charData.classId || ''}
              onChange={e => onMutateChar({ classId: e.target.value })}
              placeholder="class_id"
            />
          </label>
        </div>
      </section>

      {/* Live Project Binding & BYOC Banner */}
      <section className="char-builder__card char-role__binding-card">
        <div className="char-role__binding-head">
          <div>
            <h3>Player, Party &amp; BYOC (.pxa) Binding</h3>
            <p className="char-builder__hint">
              Shows how this character connects to the player controller, party leader, and portable{' '}
              <code>.pxa</code> avatars in <code>manifest.json</code>.
            </p>
          </div>
          <div className="char-builder__row">
            <Button size="small" variant="ghost" onClick={onOpenProjectRules}>
              Edit Party Rules
            </Button>
            {onOpenByocSettings && (
              <Button size="small" variant="ghost" onClick={onOpenByocSettings}>
                BYOC Settings
              </Button>
            )}
          </div>
        </div>

        <div className="char-role__status-strip">
          <div className={`char-role__pill${isDefaultAvatar ? ' is-accent' : ''}`}>
            <Crown size={13} />
            <span>
              {isDefaultAvatar
                ? 'Default Player Avatar'
                : `Default Avatar: ${playerConfig?.defaultCharacterId || 'None'}`}
            </span>
          </div>
          <div className={`char-role__pill${isInParty ? ' is-accent' : ''}`}>
            <Users size={13} />
            <span>
              {partyIdx === 0
                ? 'Starting Party Leader (#1)'
                : isInParty
                  ? `Starting Party Follower (#${partyIdx + 1})`
                  : 'Not in Starting Party'}
            </span>
          </div>
          <div
            className={`char-role__pill${
              isByocOverrideTarget ? ' is-byoc' : playerConfig?.byocEnabled ? '' : ' is-muted'
            }`}
          >
            <Sparkles size={13} />
            <span>
              {!playerConfig?.byocEnabled
                ? 'BYOC (.pxa) Disabled in Project'
                : isByocOverrideTarget
                  ? `BYOC Active (${playerConfig.byocPolicy}) · .pxa overrides this character`
                  : `BYOC Active (${playerConfig.byocPolicy}) · Target: ${byocTargetInfo.label}`}
            </span>
          </div>
        </div>

        {onUpdatePlayerConfig && (
          <div className="char-role__quick-actions">
            <Button
              size="small"
              variant={isDefaultAvatar ? 'secondary' : 'primary'}
              disabled={isDefaultAvatar}
              onClick={() => onUpdatePlayerConfig({ setDefaultAvatar: charData.id })}
            >
              <Crown size={12} />{' '}
              {isDefaultAvatar ? 'Current Default Avatar' : 'Set as Default Player Avatar'}
            </Button>
            <Button
              size="small"
              variant="secondary"
              onClick={() =>
                onUpdatePlayerConfig(
                  isInParty ? { removeFromParty: charData.id } : { addToParty: charData.id }
                )
              }
            >
              <Users size={12} />{' '}
              {isInParty ? 'Remove from Starting Party' : 'Add to Starting Party'}
            </Button>
          </div>
        )}
      </section>

      {/* Cast Role Picker */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Cast Role</h3>
          <span className="char-scope-tag char-scope-tag--char">Per-Character</span>
        </div>
        <p className="char-builder__hint">
          Distinguish main protagonists, recruitable party members, switchable characters, and
          default avatar slots from NPCs and enemies.
        </p>
        <div className="char-role__grid">
          {CHARACTER_ROLES.map(role => {
            const active = effectiveRole === role.id;
            return (
              <button
                key={role.id}
                type="button"
                className={`char-role__option${active ? ' is-active' : ''}`}
                onClick={() => handleSelectRole(role.id)}
              >
                <div className="char-role__option-top">
                  <strong>{role.label}</strong>
                  <span className={`char-badge char-badge--${role.group}`}>{role.shortLabel}</span>
                </div>
                <span>{role.description}</span>
              </button>
            );
          })}
        </div>

        <div className="char-role__flags">
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={Boolean(playability.canBeControlled)}
              onChange={e => handleTogglePlayability('canBeControlled', e.target.checked)}
            />
            <span>Can be player-controlled</span>
          </label>
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={Boolean(playability.canJoinParty)}
              onChange={e => handleTogglePlayability('canJoinParty', e.target.checked)}
            />
            <span>Can join active party</span>
          </label>
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={Boolean(playability.startsAsNpc)}
              onChange={e => handleTogglePlayability('startsAsNpc', e.target.checked)}
            />
            <span>Starts as NPC (becomes playable via event/script)</span>
          </label>
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={Boolean(playability.avatarSlot)}
              onChange={e => handleTogglePlayability('avatarSlot', e.target.checked)}
            />
            <span>Acts as fallback Avatar / BYOC slot</span>
          </label>
        </div>
      </section>

      {/* Art & Player Customization Mode */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Art &amp; Runtime Customization Mode</h3>
          <span className="char-scope-tag char-scope-tag--char">Per-Character</span>
        </div>
        <p className="char-builder__hint">
          Modular overlays are optional—choose <strong>Fixed Creator Art</strong> for bespoke
          sprites or baked 3D characters, or enable swappable outfits/modular layers for player
          customization.
        </p>
        <div className="char-role__grid char-role__grid--2">
          {CUSTOMIZATION_MODES.map(mode => {
            const active = customization.mode === mode.id;
            return (
              <button
                key={mode.id}
                type="button"
                className={`char-role__option${active ? ' is-active' : ''}`}
                onClick={() => handleSetCustomizationMode(mode.id)}
              >
                <strong>{mode.label}</strong>
                <span>{mode.description}</span>
              </button>
            );
          })}
        </div>
        <div className="char-role__flags">
          <label className="char-builder__check">
            <input
              type="checkbox"
              checked={Boolean(customization.allowNameChange)}
              onChange={e =>
                onMutateChar(prev => ({
                  ...prev,
                  customization: { ...customization, allowNameChange: e.target.checked },
                }))
              }
            />
            <span>Allow player to rename this character in-game</span>
          </label>
        </div>
      </section>

      {/* Map & Script Identification */}
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Map &amp; Script Identification</h3>
          <Button
            size="small"
            variant="ghost"
            onClick={() => {
              navigator.clipboard?.writeText?.(scriptSnippet);
              toast?.success?.('Copied PixoScript character binding snippet');
            }}
          >
            <Copy size={12} /> Copy PixoScript
          </Button>
        </div>
        <div className="char-role__id-guide">
          <div>
            <MapPin size={13} />
            <span>
              In the <strong>Map Editor</strong>, place a sprite with{' '}
              <code>
                {isDefaultAvatar || playability.avatarSlot
                  ? 'Actor Role: Player Avatar Spawn'
                  : `Actor Role: Character / NPC (${charData.id})`}
              </code>
              .
            </span>
          </div>
          <div>
            <UserCheck size={13} />
            <span>
              Any map NPC linked to <code>{charData.id}</code> can be promoted to the playable
              leader or recruited into the party at runtime without hardcoding.
            </span>
          </div>
          {playerConfig?.byocEnabled && (
            <div>
              <ShieldCheck size={13} />
              <span>
                When a player loads a <code>.pxa</code> avatar, the engine enforces{' '}
                <code>manifest.byoc.policy = &ldquo;{playerConfig.byocPolicy}&rdquo;</code> and
                falls back to <code>{playerConfig.defaultCharacterId || charData.id}</code> if no
                avatar is loaded.
              </span>
            </div>
          )}
        </div>
        <pre className="char-role__code">{scriptSnippet}</pre>

        {linkedMaps.length > 0 && (
          <div className="char-builder__chips">
            {linkedMaps.map(m => (
              <Button
                key={m.path}
                size="small"
                variant="ghost"
                onClick={() => onOpenAsset?.(m.path)}
              >
                Map: {m.id}
              </Button>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

CharacterRolePanel.propTypes = {
  charData: PropTypes.object.isRequired,
  playerConfig: PropTypes.object,
  linkedMaps: PropTypes.array,
  onMutateChar: PropTypes.func.isRequired,
  onUpdatePlayerConfig: PropTypes.func,
  onOpenProjectRules: PropTypes.func.isRequired,
  onOpenByocSettings: PropTypes.func,
  onOpenAsset: PropTypes.func,
  toast: PropTypes.oneOfType([PropTypes.func, PropTypes.object]),
};
