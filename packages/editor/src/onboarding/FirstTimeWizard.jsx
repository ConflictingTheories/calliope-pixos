import { useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { Button } from '@pixospritz/ui/studio';
import { createMachine } from '../shared/stateMachine.js';
import { useMachine } from '../shared/hooks/useMachine.js';
import './FirstTimeWizard.css';

/**
 * Creates wizard machine.
 * @param {number} stepCount - Step count.
 * @returns {*}
 */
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

/**
 * Renders the FirstTimeWizard component.
 * @param {{ onClose: Function, onTryDemo: Function, onCreateBlank: Function, onOpenPackage: Function, onOpenShortcuts: Function }} props - Component props.
 * @returns {JSX.Element}
 */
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
  const returnFocusRef = useRef(null);
  const dialogRef = useRef(null);

  const steps = [
    {
      title: 'Welcome to PixoSpritz Studio',
      content: (
        <>
          <p>
            Build 2.5HD worlds, sprites, cutscenes, and PixoScript logic inside a single{' '}
            <code>.pxz</code> cartridge. Start from <b>Starter Courtyard</b> or explore{' '}
            <b>Emberfall Haven</b>.
          </p>
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '10px' }}>
            {onCreateBlank && (
              <Button
                appearance="primary"
                size="sm"
                onClick={() => {
                  onClose();
                  onCreateBlank();
                }}
              >
                New Starter Courtyard
              </Button>
            )}
            {onTryDemo && (
              <Button
                appearance="default"
                size="sm"
                onClick={() => {
                  onClose();
                  onTryDemo();
                }}
              >
                Explore Emberfall Haven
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
                Open .pxz Cartridge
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
      title: 'Live Guided Quest',
      content: (
        <>
          <p>
            Once your project opens, the floating <b>First Cartridge Quest</b> tracker guides you
            automatically—steps complete themselves as you work with zero manual checkboxes:
          </p>
          <ul style={{ margin: '8px 0 0', paddingLeft: '18px', fontSize: '12px', lineHeight: 1.6 }}>
            <li>Open World Overview or any map in the World perspective</li>
            <li>Paint terrain tiles or place an NPC / portal with a script hook</li>
            <li>
              Press Play (<b>Ctrl+T</b>) to test your scene live in the runtime
            </li>
          </ul>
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
      dialogRef.current?.querySelector(
        '.ps-btn-primary, .px-btn-primary, button[data-onboarding-primary]'
      ) ||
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
