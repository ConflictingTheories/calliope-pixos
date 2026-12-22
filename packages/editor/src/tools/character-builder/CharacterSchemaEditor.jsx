import { useState } from 'react';
import { ArrowLeft, ChevronDown, ChevronRight, Plus, Save, Sparkles } from 'lucide-react';
import { CANONICAL_LAYER_SLOTS, CHARACTER_SCHEMA_PRESETS } from 'pixospritz-specs';
import { resolveCharacterSchema } from 'pixospritz-core/engine/core/character/index.js';
import { Button, Input } from '@pixospritz/ui';
import { BYOC_TARGET_MODES, PLAYER_PARTY_MODES } from './characterModel.js';

/**
 * Streamlined Project-Wide Character Schema & Party Rules editor.
 * Uses the same calm flat section + underline-tab grammar as Character Designer.
 */
export function CharacterSchemaEditor({
  schema,
  schemaDirty,
  onMutateSchema,
  onSaveSchema,
  playerConfig,
  rosterEntries,
  onSavePlayerConfig,
  onOpenAsset,
  onOpenByocSettings,
  onBackToCharacter,
  standaloneSchemaFile = false,
}) {
  const [schemaTab, setSchemaTab] = useState('party'); // 'party' | 'schema'
  const [showEngineRef, setShowEngineRef] = useState(false);
  const [newEquipId, setNewEquipId] = useState('');
  const [newStatId, setNewStatId] = useState('');

  const startingParty = Array.isArray(playerConfig?.startingParty)
    ? playerConfig.startingParty
    : [];

  const activePartyMode =
    PLAYER_PARTY_MODES.find(m => m.id === (playerConfig?.mode || 'single')) ||
    PLAYER_PARTY_MODES[0];

  const updatePlayerField = patch => {
    onSavePlayerConfig?.({
      mode: playerConfig?.mode || 'single',
      defaultCharacterId: playerConfig?.defaultCharacterId || '',
      startingParty,
      maxPartySize: playerConfig?.maxPartySize || 4,
      allowLeaderSwap: playerConfig?.allowLeaderSwap !== false,
      showFollowersOnMap: Boolean(playerConfig?.showFollowersOnMap),
      byocTarget: playerConfig?.byocTarget || 'default_avatar',
      ...patch,
    });
  };

  const handleAddEquipSlot = () => {
    const clean = newEquipId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    if (!clean) return;
    if ((schema.equipmentSlots || []).some(s => s.id === clean)) {
      setNewEquipId('');
      return;
    }
    onMutateSchema(prev => ({
      ...prev,
      equipmentSlots: [
        ...(prev.equipmentSlots || []),
        { id: clean, label: clean, categories: [clean], visualSlot: 'accessory' },
      ],
    }));
    setNewEquipId('');
  };

  const handleAddStat = () => {
    const clean = newStatId
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, '_');
    if (!clean) return;
    if ((schema.stats || []).some(s => s.id === clean)) {
      setNewStatId('');
      return;
    }
    onMutateSchema(prev => ({
      ...prev,
      stats: [
        ...(prev.stats || []),
        { id: clean, label: clean.toUpperCase(), default: 10, min: 0 },
      ],
    }));
    setNewStatId('');
  };

  return (
    <div className="char-schema-view">
      <div className="char-schema-bar">
        <div className="char-row">
          {!standaloneSchemaFile && onBackToCharacter && (
            <Button size="small" variant="ghost" onClick={onBackToCharacter}>
              <ArrowLeft size={13} /> Character
            </Button>
          )}
          <nav className="char-tabs char-tabs--inline" role="tablist" aria-label="Schema sections">
            <button
              type="button"
              role="tab"
              aria-selected={schemaTab === 'party'}
              className={`char-tabs__btn${schemaTab === 'party' ? ' is-active' : ''}`}
              onClick={() => setSchemaTab('party')}
            >
              Party &amp; BYOC
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={schemaTab === 'schema'}
              className={`char-tabs__btn${schemaTab === 'schema' ? ' is-active' : ''}`}
              onClick={() => setSchemaTab('schema')}
            >
              Stats &amp; Slots
            </button>
          </nav>
        </div>

        <Button size="small" variant={schemaDirty ? 'primary' : 'secondary'} onClick={onSaveSchema}>
          <Save size={13} /> {schemaDirty ? 'Save Schema*' : 'Save Schema'}
        </Button>
      </div>

      <div className="char-builder__scroll">
        {schemaTab === 'party' && (
          <div className="char-pane">
            <section className="char-section">
              <div className="char-section__head">
                <h4>Party Mode</h4>
                {onOpenByocSettings && (
                  <button type="button" className="char-text-btn" onClick={onOpenByocSettings}>
                    <Sparkles size={11} /> BYOC Policy
                  </button>
                )}
              </div>

              <div className="char-seg" role="radiogroup" aria-label="Player party mode">
                {PLAYER_PARTY_MODES.map(m => {
                  const active = (playerConfig?.mode || 'single') === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`char-seg__btn${active ? ' is-active' : ''}`}
                      onClick={() => updatePlayerField({ mode: m.id })}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <p className="char-hint">{activePartyMode.description}</p>
            </section>

            <section className="char-section">
              <h4>Defaults &amp; Limits</h4>
              <div className="char-form-grid char-form-grid--2">
                <label className="char-field">
                  <span>Default Player / Fallback Avatar</span>
                  <select
                    className="ps-input"
                    value={playerConfig?.defaultCharacterId || ''}
                    onChange={e => updatePlayerField({ defaultCharacterId: e.target.value })}
                  >
                    <option value="">-- Select character --</option>
                    {rosterEntries.map(r => (
                      <option key={r.id} value={r.id}>
                        {r.name} ({r.id})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="char-field">
                  <span>Max Party Size</span>
                  <input
                    type="number"
                    className="ps-input"
                    min={1}
                    max={12}
                    value={playerConfig?.maxPartySize ?? 4}
                    onChange={e =>
                      updatePlayerField({
                        maxPartySize: Math.max(1, Math.min(12, Number(e.target.value) || 1)),
                      })
                    }
                  />
                </label>

                <label className="char-field">
                  <span>
                    BYOC (.pxa) Target ({playerConfig?.byocEnabled ? 'Enabled' : 'Disabled'})
                  </span>
                  <select
                    className="ps-input"
                    value={playerConfig?.byocTarget || 'default_avatar'}
                    onChange={e => updatePlayerField({ byocTarget: e.target.value })}
                  >
                    {BYOC_TARGET_MODES.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="char-flags">
                <label className="char-check">
                  <input
                    type="checkbox"
                    checked={playerConfig?.allowLeaderSwap !== false}
                    onChange={e => updatePlayerField({ allowLeaderSwap: e.target.checked })}
                  />
                  <span>Allow swapping active party leader</span>
                </label>
                <label className="char-check">
                  <input
                    type="checkbox"
                    checked={Boolean(playerConfig?.showFollowersOnMap)}
                    onChange={e => updatePlayerField({ showFollowersOnMap: e.target.checked })}
                  />
                  <span>Show party followers on maps</span>
                </label>
              </div>
            </section>

            <section className="char-section char-section--last">
              <h4>Starting Party Order</h4>
              <div className="char-chips">
                {startingParty.map((id, idx) => (
                  <span key={`${id}-${idx}`} className="char-chip">
                    {idx === 0 ? '★ ' : `#${idx + 1} `}
                    {rosterEntries.find(r => r.id === id)?.name || id}
                    <button
                      type="button"
                      onClick={() =>
                        updatePlayerField({
                          startingParty: startingParty.filter(item => item !== id),
                        })
                      }
                      aria-label={`Remove ${id} from starting party`}
                    >
                      ×
                    </button>
                  </span>
                ))}
                {startingParty.length === 0 && (
                  <span className="char-hint">No starting party members assigned yet.</span>
                )}
              </div>

              <select
                className="ps-input char-select-compact"
                aria-label="Add character to starting party"
                defaultValue=""
                onChange={e => {
                  const val = e.target.value;
                  if (!val) return;
                  if (!startingParty.includes(val)) {
                    updatePlayerField({ startingParty: [...startingParty, val] });
                  }
                  e.target.value = '';
                }}
              >
                <option value="">+ Add starting party member…</option>
                {rosterEntries
                  .filter(r => !startingParty.includes(r.id))
                  .map(r => (
                    <option key={r.id} value={r.id}>
                      {r.name} ({r.id})
                    </option>
                  ))}
              </select>
            </section>
          </div>
        )}

        {schemaTab === 'schema' && (
          <div className="char-pane">
            <section className="char-section">
              <h4>Genre Starter Preset</h4>
              <div className="char-chips">
                {Object.values(CHARACTER_SCHEMA_PRESETS).map(preset => (
                  <button
                    key={preset.preset}
                    type="button"
                    className={`char-chip-btn${schema.preset === preset.preset ? ' is-active' : ''}`}
                    onClick={() => onMutateSchema(resolveCharacterSchema(preset.preset))}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </section>

            <section className="char-section">
              <h4>Equipment Slots ({schema.equipmentSlots?.length || 0})</h4>
              <div className="char-chips">
                {(schema.equipmentSlots || []).map(slot => (
                  <span key={slot.id} className="char-chip">
                    {slot.label} ({slot.id})
                    <button
                      type="button"
                      onClick={() =>
                        onMutateSchema(prev => ({
                          ...prev,
                          equipmentSlots: prev.equipmentSlots.filter(s => s.id !== slot.id),
                        }))
                      }
                      aria-label={`Remove slot ${slot.id}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="char-row char-select-compact">
                <Input
                  value={newEquipId}
                  onChange={e => setNewEquipId(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAddEquipSlot()}
                  placeholder="New slot id (e.g. ring, charm)"
                />
                <Button size="small" variant="secondary" onClick={handleAddEquipSlot}>
                  <Plus size={12} /> Add
                </Button>
              </div>
            </section>

            <section className="char-section">
              <h4>Character Stats ({schema.stats?.length || 0})</h4>
              <div className="char-chips">
                {(schema.stats || []).map(st => (
                  <span key={st.id} className="char-chip">
                    {st.label} ({st.id})
                    <button
                      type="button"
                      onClick={() =>
                        onMutateSchema(prev => ({
                          ...prev,
                          stats: prev.stats.filter(s => s.id !== st.id),
                        }))
                      }
                      aria-label={`Remove stat ${st.id}`}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <div className="char-row char-select-compact">
                <Input
                  value={newStatId}
                  onChange={e => setNewStatId(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleAddStat()}
                  placeholder="New stat id (e.g. luck, poise)"
                />
                <Button size="small" variant="secondary" onClick={handleAddStat}>
                  <Plus size={12} /> Add
                </Button>
              </div>
            </section>

            <section className="char-section char-section--last">
              <button
                type="button"
                className="char-disclosure"
                aria-expanded={showEngineRef}
                onClick={() => setShowEngineRef(v => !v)}
              >
                {showEngineRef ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                <span>Overlay Slots &amp; Statuses Reference</span>
              </button>

              {showEngineRef && (
                <div className="char-disclosure__body">
                  <div className="char-chips">
                    {(schema.layerSlots || CANONICAL_LAYER_SLOTS).map(slot => (
                      <span key={slot.id} className="char-chip">
                        {slot.label || slot.id}
                      </span>
                    ))}
                  </div>
                  <div className="char-section__head">
                    <span className="char-hint">
                      Statuses ({(schema.statuses || []).length}) are managed in{' '}
                      <code>data/statuses.json</code>
                    </span>
                    {onOpenAsset && (
                      <button
                        type="button"
                        className="char-text-btn"
                        onClick={() => onOpenAsset('data/statuses.json')}
                      >
                        Open Statuses DB
                      </button>
                    )}
                  </div>
                </div>
              )}
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
