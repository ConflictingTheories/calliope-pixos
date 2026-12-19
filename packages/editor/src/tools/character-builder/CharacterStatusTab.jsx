import PropTypes from 'prop-types';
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
  return (
    <div className="char-builder__section-stack">
      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Base Stats &amp; Level</h3>
          <Button size="small" variant="ghost" onClick={() => setViewMode('schema')}>
            Customize Stat Schema
          </Button>
        </div>
        <div className="char-builder__form-grid">
          <label className="char-builder__field">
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
          {(schema.stats || []).map(st => (
            <label key={st.id} className="char-builder__field">
              <span>{st.label || st.id}</span>
              <input
                type="number"
                className="ps-input"
                min={st.min ?? 0}
                max={st.max ?? 99999}
                value={charData.stats?.[st.id] ?? st.default ?? 10}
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
          ))}
        </div>
      </section>

      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Status Effects Sandbox</h3>
          <div className="char-builder__row">
            {onOpenAsset && (
              <Button
                size="small"
                variant="ghost"
                onClick={() => onOpenAsset('data/statuses.json')}
              >
                Edit Statuses DB
              </Button>
            )}
            <Button size="small" variant="primary" onClick={handleSimulateTickTurn}>
              Tick Turn (Simulate)
            </Button>
          </div>
        </div>
        <div className="char-builder__row char-builder__row--wrap">
          {(schema.resources || []).map(res => (
            <span key={res.id} className="char-builder__chip">
              {res.label}: {sheet.resources[res.id] ?? derivedStats[res.maxStat] ?? 0} /{' '}
              {derivedStats[res.maxStat] ?? 0}
            </span>
          ))}
        </div>
        <div className="char-builder__status-grid">
          {(schema.statuses || []).map(st => {
            const isActive = (charData.statuses || []).some(
              a => (typeof a === 'string' ? a : a.id) === st.id
            );
            return (
              <button
                key={st.id}
                type="button"
                className={`char-builder__status-btn${isActive ? ' is-active' : ''}`}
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

      <section className="char-builder__card">
        <div className="char-role__section-head">
          <h3>Character Skills &amp; Limit Breaks</h3>
          {onOpenAsset && (
            <Button size="small" variant="ghost" onClick={() => onOpenAsset('data/skills.json')}>
              Edit Skills DB
            </Button>
          )}
        </div>
        {skillsCatalog.length > 0 && (
          <div className="char-builder__row">
            <select
              className="ps-input"
              aria-label="Add skill to character"
              defaultValue=""
              onChange={e => {
                const skillId = e.target.value;
                if (!skillId) return;
                mutateChar(prev => ({
                  ...prev,
                  skills: (prev.skills || []).includes(skillId)
                    ? prev.skills
                    : [...(prev.skills || []), skillId],
                }));
                e.target.value = '';
              }}
            >
              <option value="">+ Assign skill from Game Database…</option>
              {skillsCatalog.map(sk => (
                <option key={sk.id} value={sk.id}>
                  {sk.name || sk.id} ({sk.element || 'none'})
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="char-builder__chips">
          {(charData.skills || []).map(skId => {
            const skObj = skillsCatalog.find(s => s.id === skId);
            const vfxTarget = skObj?.cutawayScript || skObj?.vfxScript || '';
            return (
              <span key={skId} className="char-builder__chip">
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
            <span className="char-builder__hint">No skills assigned yet.</span>
          )}
        </div>
      </section>
    </div>
  );
}

CharacterStatusTab.propTypes = {
  charData: PropTypes.object.isRequired,
  schema: PropTypes.object.isRequired,
  derivedStats: PropTypes.object.isRequired,
  sheet: PropTypes.object,
  skillsCatalog: PropTypes.array.isRequired,
  handleToggleSandboxStatus: PropTypes.func.isRequired,
  handleSimulateTickTurn: PropTypes.func.isRequired,
  mutateChar: PropTypes.func.isRequired,
  setViewMode: PropTypes.func.isRequired,
  onOpenAsset: PropTypes.func,
};
