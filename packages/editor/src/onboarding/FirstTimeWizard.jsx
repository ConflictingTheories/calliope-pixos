import React, { useEffect, useRef, useState } from 'react';
import { Button } from '../ui';
import './FirstTimeWizard.css';

const steps = [
  {
    title: 'Welcome to Pixospritz!',
    content: (
      <>
        <p>
          Let’s get you started making your first game. This wizard will guide you through the
          basics.
        </p>
      </>
    ),
  },
  {
    title: 'Create a Project',
    content: (
      <>
        <p>
          Click <b>New Project</b> to create a blank game, or choose a template to start from an
          example.
        </p>
      </>
    ),
  },
  {
    title: 'Explore the Editor',
    content: (
      <>
        <p>Use the sidebar to access maps, sprites, scripts, and more. Hover any tool for tips.</p>
      </>
    ),
  },
  {
    title: 'Need Help?',
    content: (
      <>
        <p>Check the Help menu or documentation panel for guides and tutorials at any time.</p>
      </>
    ),
  },
];

export default function FirstTimeWizard({ onClose }) {
  const [step, setStep] = useState(0);
  const returnFocusRef = useRef(null);
  const dialogRef = useRef(null);

  useEffect(() => {
    returnFocusRef.current = document.activeElement;
    const handleKeyDown = event => {
      if (event.key === 'Escape') {
        onClose();
        return;
      }
      if (event.key !== 'Tab') return;
      const focusable = dialogRef.current?.querySelectorAll('button:not([disabled])');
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
    document.querySelector('[data-onboarding-close]')?.focus();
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
