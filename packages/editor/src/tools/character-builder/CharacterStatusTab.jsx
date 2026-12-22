import { useState } from 'react';
import { Button } from '@pixospritz/ui';

export function CharacterStatusTab({
  charData,
  schema,
  derivedStats,
  sheet,
  skillsCatalog,
  handleToggleSandboxStatus,
  handleSimulateTickTurn,
  mutateChar,
  setViewMode,
  onOpenAsset,
}) {
  const [customSkillDraft, setCustomSkillDraft] = useState('');

  const addSkillId = rawId => {
    const clean = String(rawId || '').trim();
    if (!clean) return;
    mutateChar(prev => ({
      ...prev,
      skills: (prev.skills || []).includes(clean) ? prev.skills : [...(prev.skills || []), clean],
    }));
  };

  return (
    <div className="char-pane">
      <section className="char-section">
        <div className="char-section__head">
          <h4>Base Stats &amp; Level</h4>
          <button type="button" className="char-text-btn" onClick={() => setViewMode('schema')}>
            Edit Stat Schema
          </button>
        </div>

        <p className="char-hint">
          Base values below combine with equipped Gear and active Statuses to compute live derived
          stats.
        </p>

        <div className="char-form-grid char-form-grid--stats">
          <label className="char-field">
            <span>Level</span>
            <input
              type="number"
              className="ps-input"
              min={1}
              max={9999}
              value={charData.level}
              onChange={e => mutateChar({ level: Math.max(1, Number(e.target.value) || 1) })}
            />
          </label>
          {(schema.stats || []).map(st => {
            const baseVal = charData.stats?.[st.id] ?? st.default ?? 10;
            const totalVal = derivedStats?.[st.id];
            const delta =
              typeof totalVal === 'number' && Number.isFinite(totalVal)
                ? Math.round((totalVal - baseVal) * 100) / 100
                : 0;
            return (
              <label key={st.id} className="char-field">
                <span>
                  {st.label || st.id}
                  {delta !== 0 && (
                    <strong
                      style={{
                        marginLeft: 4,
                        fontSize: 10,
                        color: delta > 0 ? 'var(--color-success-text)' : 'var(--color-error-text)',
                      }}
                      title={`Effective ${st.label || st.id}: ${totalVal} (base ${baseVal} ${delta > 0 ? '+' : ''}${delta})`}
                    >
                      {delta > 0 ? `+${delta}` : delta}
                    </strong>
                  )}
                </span>
                <input
                  type="number"
                  className="ps-input"
                  min={st.min ?? 0}
                  max={st.max ?? 99999}
                  value={baseVal}
                  onChange={e =>
                    mutateChar(prev => ({
                      ...prev,
                      stats: {
                        ...(prev.stats || {}),
                        [st.id]: Number(e.target.value) || 0,
                      },
                    }))
                  }
                />
              </label>
            );
          })}
        </div>
      </section>

      <section className="char-section">
        <div className="char-section__head">
          <h4>Skills &amp; Abilities</h4>
          {onOpenAsset && (
            <button
              type="button"
              className="char-text-btn"
              onClick={() => onOpenAsset('data/skills.json')}
            >
              Manage in Skills DB ({skillsCatalog.length})
            </button>
          )}
        </div>

        {skillsCatalog.length > 0 ? (
          <select
            className="ps-input char-select-compact"
            aria-label="Add skill to character"
            defaultValue=""
            onChange={e => {
              addSkillId(e.target.value);
              e.target.value = '';
            }}
          >
            <option value="">+ Assign skill from Skills DB…</option>
            {skillsCatalog.map(sk => (
              <option key={sk.id} value={sk.id}>
                {sk.name || sk.id} ({sk.element || 'standard'})
              </option>
            ))}
          </select>
        ) : (
          <div className="char-row">
            <input
              type="text"
              className="ps-input"
              aria-label="Custom skill ID"
              placeholder="Type a skill ID or define skills in data/skills.json"
              value={customSkillDraft}
              onChange={e => setCustomSkillDraft(e.target.value)}
              onKeyDown={e => {
                if (e.key === 'Enter' && customSkillDraft.trim()) {
                  e.preventDefault();
                  addSkillId(customSkillDraft);
                  setCustomSkillDraft('');
                }
              }}
            />
            <Button
              size="small"
              variant="secondary"
              onClick={() => {
                addSkillId(customSkillDraft);
                setCustomSkillDraft('');
              }}
            >
              + Add
            </Button>
          </div>
        )}

        <div className="char-chips">
          {(charData.skills || []).map(skId => {
            const skObj = skillsCatalog.find(s => s.id === skId);
            const vfxTarget = skObj?.cutawayScript || skObj?.vfxScript || '';
            return (
              <span key={skId} className="char-chip">
                {skObj?.name || skId}
                {onOpenAsset && vfxTarget && (
                  <button
                    type="button"
                    onClick={() => onOpenAsset(vfxTarget)}
                    title={`Open ${vfxTarget}`}
                  >
                    VFX
                  </button>
                )}
                <button
                  type="button"
                  onClick={() =>
                    mutateChar(prev => ({
                      ...prev,
                      skills: (prev.skills || []).filter(s => s !== skId),
                    }))
                  }
                  aria-label={`Remove skill ${skId}`}
                >
                  ×
                </button>
              </span>
            );
          })}
          {(charData.skills || []).length === 0 && (
            <span className="char-hint">
              No skills assigned yet. Define skills in <code>data/skills.json</code> to link VFX and
              costs.
            </span>
          )}
        </div>
      </section>

      <section className="char-section char-section--last">
        <div className="char-section__head">
          <h4>Status Sandbox</h4>
          <div className="char-row">
            {onOpenAsset && (
              <button
                type="button"
                className="char-text-btn"
                onClick={() => onOpenAsset('data/statuses.json')}
              >
                Statuses DB ({(schema.statuses || []).length})
              </button>
            )}
            <Button size="small" variant="secondary" onClick={handleSimulateTickTurn}>
              Tick Turn
            </Button>
          </div>
        </div>

        <div className="char-chips">
          {(schema.resources || []).map(res => (
            <span key={res.id} className="char-chip">
              {res.label}: {sheet.resources[res.id] ?? derivedStats[res.maxStat] ?? 0} /{' '}
              {derivedStats[res.maxStat] ?? 0}
            </span>
          ))}
        </div>

        <div className="char-status-grid">
          {(schema.statuses || []).map(st => {
            const isActive = (charData.statuses || []).some(
              a => (typeof a === 'string' ? a : a.id) === st.id
            );
            return (
              <button
                key={st.id}
                type="button"
                className={`char-status-btn${isActive ? ' is-active' : ''}`}
                onClick={() => handleToggleSandboxStatus(st)}
              >
                <strong>{st.name || st.id}</strong>
                <span>
                  {st.category} · {st.defaultDuration ?? 3} {st.durationType || 'turns'}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
