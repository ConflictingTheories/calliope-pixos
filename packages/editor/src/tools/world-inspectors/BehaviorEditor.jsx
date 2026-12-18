/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useRef } from 'react';
import PropTypes from 'prop-types';
import { Box, DoorOpen, Footprints, MessageSquare, Zap } from 'lucide-react';
import { Button, EmptyState, Field, Input, Modal } from '@pixospritz/ui';
import { VfxPicker } from '../../shared/components/VfxPicker.jsx';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { useToolUndoRegistration } from '../../shared/hooks/useToolUndoRegistration.js';
import { keymap } from '../../shell/commands/keymap.js';

/**
 * BehaviorEditor: attach behaviors, declarative VFX hooks, and scripts to scene objects visually.
 */

const BUILT_IN_BEHAVIORS = [
  {
    id: 'wander',
    label: 'Wander',
    Icon: Footprints,
    description: 'NPC moves randomly within a radius',
    params: [
      { key: 'radius', label: 'Radius', type: 'number', default: 3, min: 1, max: 10 },
      { key: 'speed', label: 'Speed', type: 'number', default: 1, min: 0.1, max: 5, step: 0.1 },
    ],
  },
  {
    id: 'dialog',
    label: 'Dialog',
    Icon: MessageSquare,
    description: 'Talk with greeting and options',
    params: [{ key: 'greeting', label: 'Greeting', type: 'text', default: 'Hello!' }],
  },
  {
    id: 'chest',
    label: 'Chest',
    Icon: Box,
    description: 'Openable container with items',
    params: [
      { key: 'items', label: 'Items (comma-separated)', type: 'text', default: '' },
      { key: 'locked', label: 'Locked', type: 'checkbox', default: false },
    ],
  },
  {
    id: 'trigger',
    label: 'Trigger',
    Icon: Zap,
    description: 'Fires when player enters area',
    params: [
      { key: 'once', label: 'Fire once', type: 'checkbox', default: true },
      { key: 'radius', label: 'Radius', type: 'number', default: 1, min: 1, max: 5 },
    ],
  },
  {
    id: 'door',
    label: 'Door',
    Icon: DoorOpen,
    description: 'Open/close, optionally linked to portal',
    params: [{ key: 'portalId', label: 'Linked Portal ID', type: 'text', default: '' }],
  },
];

const SCRIPT_HOOKS = ['onInteract', 'onEnter', 'onExit', 'onUpdate'];
const VFX_HOOKS = ['onInteract', 'onEnter', 'onExit', 'ambient'];

/**
 * @param {{ object: Record<string, any>, objects?: Array<any>, projectVfxFiles?: Array<any>, onSelectObject: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export default function BehaviorEditor({
  object,
  objects = [],
  projectVfxFiles = [],
  onSelectObject,
  onSave,
  onClose,
  onRegisterUndoHandler = null,
  embedded = false,
}) {
  const history = useUndoHistory(
    {
      behaviors: object?.behaviors || {},
      scripts: object?.scripts || {},
      vfxHooks: object?.vfxHooks || {},
    },
    { debounceMs: 250 }
  );
  const { behaviors, scripts, vfxHooks } = history.current;
  const [showAdd, setShowAdd] = useState(false);

  const resetHistory = history.reset;
  useEffect(() => {
    resetHistory({
      behaviors: object?.behaviors || {},
      scripts: object?.scripts || {},
      vfxHooks: object?.vfxHooks || {},
    });
  }, [object, resetHistory]);

  const undoRef = useRef(null);
  const redoRef = useRef(null);
  undoRef.current = history.undo;
  redoRef.current = history.redo;

  useToolUndoRegistration(onRegisterUndoHandler, {
    scopeLabel: object?.id ? `Behaviors: ${object.id}` : 'Behavior Editor',
    canUndo: history.canUndo,
    canRedo: history.canRedo,
    undoLabel: history.canUndo ? 'Behavior edit' : null,
    redoLabel: history.canRedo ? 'Behavior edit' : null,
    undo: () => history.undo(),
    redo: () => history.redo(),
  });

  useEffect(() => {
    if (typeof onRegisterUndoHandler === 'function') return undefined;
    const offs = [
      keymap.register('behavior.undo', 'ctrl+z', () => undoRef.current?.()),
      keymap.register('behavior.redo', 'ctrl+shift+z', () => redoRef.current?.()),
      keymap.register('behavior.redo-alt', 'ctrl+y', () => redoRef.current?.()),
    ];
    return () => offs.forEach(off => off());
  }, [onRegisterUndoHandler]);

  const addBehavior = behaviorDef => {
    const config = {};
    for (const p of behaviorDef.params) {
      config[p.key] = p.default;
    }
    history.commit(prev => ({
      ...prev,
      behaviors: { ...prev.behaviors, [behaviorDef.id]: config },
    }));
    setShowAdd(false);
  };

  const removeBehavior = id => {
    history.commit(prev => {
      const nextBehaviors = { ...prev.behaviors };
      delete nextBehaviors[id];
      return { ...prev, behaviors: nextBehaviors };
    });
  };

  const updateParam = (behaviorId, paramKey, value) => {
    history.commit(
      prev => ({
        ...prev,
        behaviors: {
          ...prev.behaviors,
          [behaviorId]: { ...prev.behaviors[behaviorId], [paramKey]: value },
        },
      }),
      { debounced: typeof value === 'string' || typeof value === 'number' }
    );
  };

  const updateScript = (hook, file) => {
    history.commit(
      prev => {
        const nextScripts = { ...prev.scripts };
        if (!file.trim()) delete nextScripts[hook];
        else nextScripts[hook] = file.trim();
        return { ...prev, scripts: nextScripts };
      },
      { debounced: true }
    );
  };

  const updateVfxHook = (hook, vfxId) => {
    history.commit(prev => {
      const nextVfx = { ...prev.vfxHooks };
      if (!vfxId) delete nextVfx[hook];
      else nextVfx[hook] = vfxId;
      return { ...prev, vfxHooks: nextVfx };
    });
  };

  const handleSave = () => {
    const processed = { ...behaviors };
    if (processed.chest?.items && typeof processed.chest.items === 'string') {
      processed.chest.items = processed.chest.items
        .split(',')
        .map(s => s.trim())
        .filter(Boolean);
    }
    onSave({
      behaviors: processed,
      scripts,
      ...(Object.keys(vfxHooks).length > 0 ? { vfxHooks } : { vfxHooks: undefined }),
    });
  };

  const renderParam = (behaviorId, param) => {
    const value = behaviors[behaviorId][param.key];
    if (param.type === 'checkbox') {
      return (
        <label key={param.key} className="ps-checkbox">
          <input
            type="checkbox"
            checked={!!value}
            onChange={e => updateParam(behaviorId, param.key, e.target.checked)}
          />
          {param.label}
        </label>
      );
    }
    return (
      <Field key={param.key} label={param.label}>
        <Input
          type={param.type}
          value={value}
          min={param.min}
          max={param.max}
          step={param.step}
          onChange={e =>
            updateParam(
              behaviorId,
              param.key,
              param.type === 'number' ? parseFloat(e.target.value) : e.target.value
            )
          }
        />
      </Field>
    );
  };

  return (
    <Modal
      title={`Behaviors: ${object?.id || 'Object'}`}
      onClose={onClose}
      embedded={embedded}
      wide
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSave}>
            Save
          </Button>
        </>
      }
    >
      {Array.isArray(objects) && objects.length > 1 && onSelectObject && (
        <Field label="Target Object" htmlFor="behavior-object-select" style={{ marginBottom: 12 }}>
          <select
            id="behavior-object-select"
            className="ps-input"
            value={object?.id || ''}
            onChange={e => onSelectObject(e.target.value)}
          >
            {objects.map((o, idx) => (
              <option key={o.id || idx} value={o.id}>
                {o.id} ({o.type || 'object'})
              </option>
            ))}
          </select>
        </Field>
      )}
      <h3>Declarative Behaviors</h3>
      {Object.keys(behaviors).length === 0 && <EmptyState message="No behaviors. Add one below." />}
      {Object.keys(behaviors).map(id => {
        const def = BUILT_IN_BEHAVIORS.find(b => b.id === id);
        if (!def) return null;
        const DefIcon = def.Icon;
        return (
          <div key={id} className="ps-behavior-card">
            <div className="ps-behavior-header">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <DefIcon size={14} aria-hidden="true" /> {def.label}
              </span>
              <button
                type="button"
                className="ps-btn-icon"
                onClick={() => removeBehavior(id)}
                aria-label={`Remove ${def.label}`}
              >
                ×
              </button>
            </div>
            <div className="ps-behavior-desc">{def.description}</div>
            {def.params.map(p => renderParam(id, p))}
          </div>
        );
      })}

      {showAdd ? (
        <div className="ps-behavior-picker">
          {BUILT_IN_BEHAVIORS.filter(b => !behaviors[b.id]).map(b => {
            const BIcon = b.Icon;
            return (
              <Button key={b.id} variant="secondary" onClick={() => addBehavior(b)}>
                <BIcon size={13} aria-hidden="true" /> {b.label}
              </Button>
            );
          })}
          <Button variant="secondary" onClick={() => setShowAdd(false)}>
            Cancel
          </Button>
        </div>
      ) : (
        <Button variant="secondary" onClick={() => setShowAdd(true)}>
          + Add Behavior
        </Button>
      )}

      <h3>Declarative VFX Hooks</h3>
      <div className="ps-field-hint">
        Trigger built-in particle presets or project <code>.vfx.json</code> effects on events
        without writing PixoScript.
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginBottom: 12 }}>
        {VFX_HOOKS.map(hook => (
          <VfxPicker
            key={hook}
            label={hook}
            value={vfxHooks[hook] || ''}
            projectVfxFiles={projectVfxFiles}
            onChange={vfxId => updateVfxHook(hook, vfxId)}
          />
        ))}
      </div>

      <h3>Script Hooks</h3>
      <div className="ps-field-hint">
        Attach PixoScript files to object events. Scripts run after declarative behaviors.
      </div>
      {SCRIPT_HOOKS.map(hook => (
        <Field key={hook} label={hook}>
          <Input
            type="text"
            className="ps-code"
            value={scripts[hook] || ''}
            placeholder={`${hook}.pxs`}
            onChange={e => updateScript(hook, e.target.value)}
          />
        </Field>
      ))}
    </Modal>
  );
}

BehaviorEditor.propTypes = {
  object: PropTypes.object,
  objects: PropTypes.array,
  projectVfxFiles: PropTypes.arrayOf(PropTypes.string),
  onSelectObject: PropTypes.func,
  onSave: PropTypes.func,
  onClose: PropTypes.func,
  onRegisterUndoHandler: PropTypes.func,
  embedded: PropTypes.bool,
};

export { BUILT_IN_BEHAVIORS };
