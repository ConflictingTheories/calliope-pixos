import { useState } from 'react';
import { Button, ShellInspectorPortal, Tabs } from '@pixospritz/ui';
import TypedArgsEditor from './TypedArgsEditor.jsx';
import { VFX_ANCHOR_MODES, VFX_AOE_SHAPES } from './vfxTimelineUtils.js';

export default function VfxInspectorSidebar({
  skillName,
  tracks,
  activeStep,
  activeStepIndex,
  rawMode,
  setRawMode,
  cloneSelectedVfx,
  commitState,
  spriteIds,
  audioFiles,
  scriptFiles,
  characterIds,
  onOpenAsset,
  targeting,
  updateTargeting,
  previewCaster,
  setPreviewCaster,
  simDamage,
  setSimDamage,
  simCrit,
  setSimCrit,
  simMultiTarget,
  setSimMultiTarget,
}) {
  const [inspectorTab, setInspectorTab] = useState('beat');

  return (
    <ShellInspectorPortal title="VFX Inspector">
      <aside className="vfx-skill-editor__inspector-col" aria-label="Keyframe Inspector">
        <Tabs
          items={[
            { key: 'beat', label: activeStep ? `Beat #${activeStepIndex + 1}` : 'Beat' },
            { key: 'sim', label: 'Targeting & Sim' },
          ]}
          activeKey={inspectorTab}
          onChange={setInspectorTab}
          appearance="segmented"
          ariaLabel="VFX Inspector sections"
        />

        {inspectorTab === 'beat' ? (
          <div className="vfx-inspector__card">
            <div className="vfx-inspector__head">
              <div>
                <h3 className="vfx-inspector__title">
                  {activeStep ? `${activeStep.command} Beat` : 'Beat Inspector'}
                </h3>
                {activeStep && (
                  <span className="vfx-inspector__subtitle">
                    Beat #{activeStepIndex + 1} · {activeStep.timeMs}ms
                  </span>
                )}
              </div>
              <div className="ps-row-xs">
                <Button
                  size="small"
                  variant="ghost"
                  onClick={cloneSelectedVfx}
                  title="Clone selected @vfx beat"
                >
                  Clone VFX
                </Button>
                <Button
                  size="small"
                  variant={rawMode ? 'primary' : 'secondary'}
                  aria-pressed={rawMode}
                  onClick={() => setRawMode(v => !v)}
                >
                  {rawMode ? 'Typed' : 'Raw'}
                </Button>
              </div>
            </div>

            {activeStep ? (
              <div className="vfx-inspector__body">
                <label className="vfx-inspector__field">
                  <span>Start Time (ms)</span>
                  <input
                    type="number"
                    step={25}
                    aria-label="Time in ms"
                    value={activeStep.timeMs}
                    onChange={e =>
                      commitState(
                        skillName,
                        tracks.map((t, i) =>
                          i === activeStepIndex ? { ...t, timeMs: Number(e.target.value) || 0 } : t
                        ),
                        { debounced: true }
                      )
                    }
                    className="ps-input"
                  />
                </label>

                <div className="vfx-inspector__params">
                  {rawMode ? (
                    <label className="vfx-inspector__field">
                      <span>Raw Arguments</span>
                      <input
                        type="text"
                        value={activeStep.args}
                        onChange={e =>
                          commitState(
                            skillName,
                            tracks.map((t, i) =>
                              i === activeStepIndex ? { ...t, args: e.target.value } : t
                            ),
                            { debounced: true }
                          )
                        }
                        className="ps-input"
                      />
                    </label>
                  ) : (
                    <TypedArgsEditor
                      step={activeStep}
                      spriteIds={spriteIds}
                      audioFiles={audioFiles}
                      scriptFiles={scriptFiles}
                      onOpenAsset={onOpenAsset}
                      onChangeArgs={nextArgs =>
                        commitState(
                          skillName,
                          tracks.map((t, i) =>
                            i === activeStepIndex ? { ...t, args: nextArgs } : t
                          ),
                          { debounced: true }
                        )
                      }
                    />
                  )}
                </div>
              </div>
            ) : (
              <div className="vfx-skill-editor__empty">
                Select a beat on the timeline or cue list to edit its parameters.
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="vfx-inspector__card">
              <div className="vfx-inspector__head">
                <h3 className="vfx-inspector__title">Targeting &amp; AoE</h3>
              </div>
              <div className="vfx-inspector__form-grid">
                <label className="vfx-inspector__field">
                  <span>Default Anchor</span>
                  <select
                    aria-label="Default VFX anchor"
                    className="ps-input"
                    value={targeting.anchor || 'target'}
                    onChange={e => updateTargeting({ anchor: e.target.value })}
                  >
                    {VFX_ANCHOR_MODES.map(m => (
                      <option key={m.id} value={m.id}>
                        {m.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="vfx-inspector__field">
                  <span>AoE Shape</span>
                  <select
                    aria-label="Default AoE shape"
                    className="ps-input"
                    value={targeting.aoeShape || 'single'}
                    onChange={e => updateTargeting({ aoeShape: e.target.value })}
                  >
                    {VFX_AOE_SHAPES.map(s => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                </label>

                {targeting.aoeShape !== 'single' && targeting.aoeShape !== 'all_targets' && (
                  <label className="vfx-inspector__field">
                    <span>AoE Radius</span>
                    <input
                      type="number"
                      min={1}
                      max={5}
                      aria-label="AoE radius"
                      value={targeting.aoeRadius ?? 1}
                      onChange={e =>
                        updateTargeting({
                          aoeRadius: Math.max(1, Math.min(5, Number(e.target.value) || 1)),
                        })
                      }
                      className="ps-input"
                    />
                  </label>
                )}

                <label className="vfx-inspector__field">
                  <span>Preview Caster</span>
                  <select
                    aria-label="Preview caster sprite"
                    className="ps-input"
                    value={previewCaster}
                    onChange={e => setPreviewCaster(e.target.value)}
                  >
                    <option value="hero">hero</option>
                    {characterIds
                      .filter(id => id !== 'hero')
                      .map(id => (
                        <option key={`char-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                    {spriteIds
                      .filter(id => id !== 'hero' && !characterIds.includes(id))
                      .map(id => (
                        <option key={`spr-${id}`} value={id}>
                          {id}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            </div>

            <div className="vfx-inspector__card">
              <div className="vfx-inspector__head">
                <h3 className="vfx-inspector__title">Runtime Simulator</h3>
              </div>
              <div className="vfx-inspector__form-grid">
                <label className="vfx-inspector__field">
                  <span>Simulated $damage</span>
                  <input
                    type="number"
                    aria-label="Simulated damage value"
                    value={simDamage}
                    onChange={e => setSimDamage(Number(e.target.value) || 0)}
                    className="ps-input"
                  />
                </label>
                <label className="vfx-skill-editor__check">
                  <input
                    type="checkbox"
                    checked={simCrit}
                    onChange={e => setSimCrit(e.target.checked)}
                  />
                  Critical Hit ($kind = crit)
                </label>
                <label className="vfx-skill-editor__check">
                  <input
                    type="checkbox"
                    checked={simMultiTarget}
                    onChange={e => setSimMultiTarget(e.target.checked)}
                  />
                  Multi-Target Preview (3×)
                </label>
              </div>
            </div>
          </>
        )}
      </aside>
    </ShellInspectorPortal>
  );
}
