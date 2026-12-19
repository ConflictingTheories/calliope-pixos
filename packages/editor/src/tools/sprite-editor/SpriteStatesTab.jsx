import PropTypes from 'prop-types';
import { Button, Input, SelectPicker } from '@pixospritz/ui';

export function SpriteStatesTab({ spriteData, selectedStateIndex, setSelectedStateIndex, mut }) {
  return (
    <section aria-label="Interaction states">
      {(spriteData.states || []).length === 0 ? (
        <p className="sprite-editor__empty">This sprite has no interaction states.</p>
      ) : (
        <>
          <SelectPicker
            aria-label="Choose interaction state"
            data={(spriteData.states || []).map((state, index) => ({
              label: state.name || `State ${index + 1}`,
              value: index,
            }))}
            value={selectedStateIndex}
            cleanable={false}
            onChange={setSelectedStateIndex}
            block
          />
          {spriteData.states[selectedStateIndex] && (
            <div className="sprite-editor__state-fields">
              <label>
                <span>Name</span>
                <Input
                  value={spriteData.states[selectedStateIndex].name || ''}
                  onChange={e => {
                    const states = [...spriteData.states];
                    states[selectedStateIndex] = {
                      ...states[selectedStateIndex],
                      name: e.target.value,
                    };
                    mut(current => ({ ...current, states }));
                  }}
                />
              </label>
              <label>
                <span>Next state</span>
                <Input
                  value={spriteData.states[selectedStateIndex].next || ''}
                  onChange={e => {
                    const states = [...spriteData.states];
                    states[selectedStateIndex] = {
                      ...states[selectedStateIndex],
                      next: e.target.value,
                    };
                    mut(current => ({ ...current, states }));
                  }}
                />
              </label>
              <div className="sprite-editor__row">
                <Button
                  size="sm"
                  onClick={() => {
                    const states = [...spriteData.states];
                    states[selectedStateIndex] = {
                      ...states[selectedStateIndex],
                      actions: [
                        ...(states[selectedStateIndex].actions || []),
                        { type: 'dialogue', dialogue: '' },
                      ],
                    };
                    mut(current => ({ ...current, states }));
                  }}
                >
                  + Dialogue
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    const states = [...spriteData.states];
                    states[selectedStateIndex] = {
                      ...states[selectedStateIndex],
                      actions: [
                        ...(states[selectedStateIndex].actions || []),
                        { type: 'animate', animate: [] },
                      ],
                    };
                    mut(current => ({ ...current, states }));
                  }}
                >
                  + Animation
                </Button>
                <Button
                  size="sm"
                  appearance="primary"
                  color="red"
                  onClick={() => {
                    const states = spriteData.states.filter((_, i) => i !== selectedStateIndex);
                    mut(current => ({ ...current, states }));
                    setSelectedStateIndex(Math.max(0, selectedStateIndex - 1));
                  }}
                >
                  Remove state
                </Button>
              </div>
              {(spriteData.states[selectedStateIndex].actions || []).map((action, actionIndex) => (
                <div className="sprite-editor__action" key={actionIndex}>
                  <SelectPicker
                    data={[
                      { label: 'Dialogue', value: 'dialogue' },
                      { label: 'Animation', value: 'animate' },
                      ...(action.type && !['dialogue', 'animate'].includes(action.type)
                        ? [{ label: `${action.type} (custom)`, value: action.type }]
                        : []),
                    ]}
                    value={action.type || ''}
                    cleanable={false}
                    onChange={value => {
                      const states = [...spriteData.states];
                      const actions = [...(states[selectedStateIndex].actions || [])];
                      actions[actionIndex] = { ...actions[actionIndex], type: value };
                      states[selectedStateIndex] = {
                        ...states[selectedStateIndex],
                        actions,
                      };
                      mut(current => ({ ...current, states }));
                    }}
                    block
                  />
                  {Object.entries(action)
                    .filter(([key]) => key !== 'type')
                    .map(([key, value]) => (
                      <label key={key}>
                        <span>{key}</span>
                        <Input
                          value={typeof value === 'string' ? value : JSON.stringify(value)}
                          onChange={e => {
                            const next = e.target.value;
                            let parsed = next;
                            if (typeof value !== 'string') {
                              try {
                                parsed = JSON.parse(next);
                              } catch {
                                parsed = next;
                              }
                            }
                            const states = [...spriteData.states];
                            const actions = [...(states[selectedStateIndex].actions || [])];
                            actions[actionIndex] = {
                              ...actions[actionIndex],
                              [key]: parsed,
                            };
                            states[selectedStateIndex] = {
                              ...states[selectedStateIndex],
                              actions,
                            };
                            mut(current => ({ ...current, states }));
                          }}
                        />
                      </label>
                    ))}
                  <Button
                    size="sm"
                    appearance="ghost"
                    onClick={() => {
                      const states = [...spriteData.states];
                      states[selectedStateIndex] = {
                        ...states[selectedStateIndex],
                        actions: states[selectedStateIndex].actions.filter(
                          (_, i) => i !== actionIndex
                        ),
                      };
                      mut(current => ({ ...current, states }));
                    }}
                  >
                    Remove action
                  </Button>
                </div>
              ))}
            </div>
          )}
        </>
      )}
      <Button
        size="sm"
        onClick={() => {
          const states = [
            ...(spriteData.states || []),
            { name: 'new-state', next: '', actions: [] },
          ];
          mut(current => ({ ...current, states }));
          setSelectedStateIndex(states.length - 1);
        }}
      >
        Add state
      </Button>
    </section>
  );
}

SpriteStatesTab.propTypes = {
  spriteData: PropTypes.object.isRequired,
  selectedStateIndex: PropTypes.number.isRequired,
  setSelectedStateIndex: PropTypes.func.isRequired,
  mut: PropTypes.func.isRequired,
};
