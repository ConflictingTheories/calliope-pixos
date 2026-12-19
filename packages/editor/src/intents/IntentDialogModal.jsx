import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Modal } from '@pixospritz/ui';
import './NewNpcIntentDialog.css';

/**
 * Shared modal shell for world-authoring intent dialogs (NPC, Portal, Quest, Room).
 * Encapsulates validation error display, async submission state, and modal footer actions.
 * @param {{ open: boolean, title: string, submitLabel: string, submittingLabel?: string, defaultErrorMessage?: string, plan: { valid: boolean, errors?: string[] }, onClose: Function, onSubmit: Function, children: import('react').ReactNode }} props
 * @returns {JSX.Element|null}
 */
export function IntentDialogModal({
  open,
  title,
  submitLabel,
  submittingLabel = 'Creating…',
  defaultErrorMessage = 'Action failed.',
  plan,
  onClose,
  onSubmit,
  children,
}) {
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setShowErrors(false);
    setSubmitting(false);
    setSubmitError(null);
  }, [open]);

  if (!open) return null;

  const handleSubmit = async event => {
    event?.preventDefault?.();
    if (!plan?.valid) {
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit?.(plan);
    } catch (err) {
      setSubmitError(err?.message || defaultErrorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title={title}
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
      footer={
        <div className="px-new-npc-actions">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? submittingLabel : submitLabel}
          </Button>
        </div>
      }
    >
      <form className="px-new-npc-dialog" onSubmit={handleSubmit}>
        {children}
        {(submitError || (showErrors && !plan?.valid)) && (
          <div className="px-new-npc-errors" role="alert">
            {submitError ? (
              <div>{submitError}</div>
            ) : (
              (plan?.errors || []).map(err => <div key={err}>{err}</div>)
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

IntentDialogModal.propTypes = {
  open: PropTypes.bool.isRequired,
  title: PropTypes.string.isRequired,
  submitLabel: PropTypes.string.isRequired,
  submittingLabel: PropTypes.string,
  defaultErrorMessage: PropTypes.string,
  plan: PropTypes.shape({
    valid: PropTypes.bool,
    errors: PropTypes.arrayOf(PropTypes.string),
  }).isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
  children: PropTypes.node.isRequired,
};

export default IntentDialogModal;
