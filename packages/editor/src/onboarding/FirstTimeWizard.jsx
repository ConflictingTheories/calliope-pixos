import { useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import { Button } from '../ui';
import { createMachine } from '../shared/state-machine.js';
import { useMachine } from '../shared/hooks/useMachine.js';
import './FirstTimeWizard.css';

function createWizardMachine(stepCount) {
  const states = {};
  for (let i = 0; i < stepCount; i++) {
    const on = {};
    if (i < stepCount - 1) {
      on.NEXT = {
        target: `step${i + 1}`,
        action: ctx => {
          ctx.step = i + 1;
        },
      };
    }
    if (i > 0) {
      on.PREV = {
        target: `step${i - 1}`,
        action: ctx => {
          ctx.step = i - 1;
        },
      };
    }
    on.GOTO = {
      target: (_ctx, idx) => `step${Math.max(0, Math.min(stepCount - 1, Number(idx) || 0))}`,
      action: (ctx, idx) => {
        ctx.step = Math.max(0, Math.min(stepCount - 1, Number(idx) || 0));
      },
    };
    states[`step${i}`] = { on };
  }
  return createMachine({
    initial: 'step0',
    context: { step: 0 },
    states,
  });
}

export default function FirstTimeWizard({
  onClose,
  onTryDemo,
  onCreateBlank,
  onOpenPackage,
  onOpenShortcuts,
}) {
  const wizardMachine = useMemo(() => createWizardMachine(4), []);
  const { context: wizardCtx, send: sendWizard } = useMachine(wizardMachine);
  const step = wizardCtx.step;
  const setStep = idx => sendWizard('GOTO', idx);
  const [checklist, setChecklist] = useState({
    openedWorld: false,
    paintedMap: false,
    testedScene: false,
  });
  const returnFocusRef = useRef(null);
  const dialogRef = useRef(null);

  const toggleCheck = key => setChecklist(prev => ({ ...prev, [key]: !prev[key] }));

  const steps = [
    {
      title: 'Welcome to PixoSpritz Studio',
      content: (
        <>
          <p>
            Build isometric 2.5D worlds, sprites, cutscenes, and PixoScript logic inside a single{' '}
            <code>.pxz</code> package.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
            {onTryDemo && (
              <Button
                appearance="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onTryDemo();
                }}
              >
                Try Verdant Sanctum
              </Button>
            )}
            {onCreateBlank && (
              <Button
                appearance="default"
                size="sm"
                onClick={() => {
                  onClose();
                  onCreateBlank();
                }}
              >
                New Blank Project
              </Button>
            )}
            {onOpenPackage && (
              <Button
                appearance="ghost"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenPackage();
                }}
              >
                Open .pxz Package
              </Button>
            )}
          </div>
        </>
      ),
    },
    {
      title: 'Paint & Build Maps',
      content: (
        <>
          <p>
            Open any <code>maps/*/map.json</code> to paint 3D tiles, adjust elevation, and place
            entities or portals.
          </p>
          <ul style={{ margin: '8px 0 0', paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6 }}>
            <li>
              <b>P / E / I / F / R / M / H</b>: Paint, Erase, Pick, Fill, Rect, Line, Height
            </li>
            <li>
              <b>G / L</b>: Toggle grid &amp; light gizmos · <b>Ctrl+C / Ctrl+V</b>: Copy cell
            </li>
            <li>
              <b>Ctrl+Z / Ctrl+Shift+Z</b>: Undo &amp; redo strokes
            </li>
          </ul>
        </>
      ),
    },
    {
      title: 'Wire Scripts, Cutscenes & Menus',
      content: (
        <>
          <p>
            Use the left tool rail and Asset Picker to jump between maps, sprites, SpritzCut
            cutscenes (<code>.pxc</code>), and PixoScript (<code>.pxs</code>).
          </p>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', marginTop: '8px' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
              <input
                type="checkbox"
                checked={checklist.openedWorld}
                onChange={() => toggleCheck('openedWorld')}
              />
              Open World Overview or a map
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
              <input
                type="checkbox"
                checked={checklist.paintedMap}
                onChange={() => toggleCheck('paintedMap')}
              />
              Paint tiles or place an entity with a script hook
            </label>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px' }}>
              <input
                type="checkbox"
                checked={checklist.testedScene}
                onChange={() => toggleCheck('testedScene')}
              />
              Press Play (Ctrl+T) to test your scene live
            </label>
          </div>
        </>
      ),
    },
    {
      title: 'Shortcuts & Help',
      content: (
        <>
          <p>
            Press <b>Ctrl+K</b> for the Command Palette or <b>Shift+?</b> anytime for the full
            keyboard shortcut reference.
          </p>
          {onOpenShortcuts && (
            <div style={{ marginTop: '10px' }}>
              <Button
                appearance="default"
                size="sm"
                onClick={() => {
                  onClose();
                  onOpenShortcuts();
                }}
              >
                View Keyboard Shortcuts
              </Button>
            </div>
          )}
        </>
      ),
    },
  ];

  useEffect(() => {
    returnFocusRef.current = document.activeElement;
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll(
        'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])'
      );
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    const primaryTarget =
      dialogRef.current?.querySelector('.px-btn-primary, button[data-onboarding-primary]') ||
      dialogRef.current?.querySelector('button:not([data-onboarding-close]):not([disabled])') ||
      dialogRef.current;
    primaryTarget?.focus?.();
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      returnFocusRef.current?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="onboarding-modal"
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-title"
      aria-describedby="onboarding-content"
      tabIndex={-1}
    >
      <h2 className="onboarding-title" id="onboarding-title">
        {steps[step].title}
      </h2>
      <div className="onboarding-content" id="onboarding-content" aria-live="polite">
        {steps[step].content}
      </div>
      <div className="onboarding-steps" aria-label="Getting started guide steps">
        {steps.map((_, i) => (
          <button
            type="button"
            key={i}
            className={`onboarding-step-dot${i === step ? ' active' : ''}${i < step ? ' completed' : ''}`}
            aria-label={`Step ${i + 1}: ${steps[i].title}`}
            aria-current={i === step ? 'step' : undefined}
            onClick={() => setStep(i)}
          />
        ))}
      </div>
      <div className="onboarding-actions">
        <Button
          appearance="ghost"
          className="onboarding-skip"
          onClick={onClose}
          data-onboarding-close
        >
          Skip guide
        </Button>
        {step > 0 && (
          <Button appearance="ghost" onClick={() => setStep(step - 1)}>
            Back
          </Button>
        )}
        {step < steps.length - 1 ? (
          <Button appearance="primary" onClick={() => setStep(step + 1)}>
            Next
          </Button>
        ) : (
          <Button appearance="primary" onClick={onClose}>
            Finish
          </Button>
        )}
      </div>
    </div>
  );
}

FirstTimeWizard.propTypes = {
  onClose: PropTypes.func,
  onTryDemo: PropTypes.func,
  onCreateBlank: PropTypes.func,
  onOpenPackage: PropTypes.func,
  onOpenShortcuts: PropTypes.func,
};
