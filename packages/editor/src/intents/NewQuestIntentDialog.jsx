import { useEffect, useMemo, useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { buildNewQuestPlan } from './worldIntents.js';
import './NewNpcIntentDialog.css';

/**
 * @param {{ open: boolean, onClose: Function, onSubmit: Function }} props - Component props.
 * @returns {JSX.Element|null}
 */
export function NewQuestIntentDialog({ open, onClose, onSubmit }) {
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [giver, setGiver] = useState('');
  const [summary, setSummary] = useState('');
  const [stagesText, setStagesText] = useState('');
  const [rewardGold, setRewardGold] = useState(50);
  const [rewardItem, setRewardItem] = useState('');
  const [showErrors, setShowErrors] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setSlug('');
    setSlugTouched(false);
    setGiver('');
    setSummary('');
    setStagesText('');
    setRewardGold(50);
    setRewardItem('');
    setShowErrors(false);
    setSubmitting(false);
    setSubmitError(null);
  }, [open]);

  const plan = useMemo(
    () =>
      buildNewQuestPlan({
        title,
        slug: slugTouched ? slug : '',
        giver,
        summary,
        stages: stagesText,
        rewardGold,
        rewardItem,
      }),
    [title, slug, slugTouched, giver, summary, stagesText, rewardGold, rewardItem]
  );

  if (!open) return null;

  const handleSubmit = async event => {
    event?.preventDefault?.();
    if (!plan.valid) {
      setShowErrors(true);
      return;
    }
    setSubmitting(true);
    setSubmitError(null);
    try {
      await onSubmit?.(plan);
    } catch (err) {
      setSubmitError(err?.message || 'Failed to create quest.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      title="New Quest"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
      footer={
        <div className="px-new-npc-actions">
          <Button variant="ghost" onClick={onClose} disabled={submitting}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handleSubmit} disabled={submitting}>
            {submitting ? 'Creating…' : 'Create Quest'}
          </Button>
        </div>
      }
    >
      <form className="px-new-npc-dialog" onSubmit={handleSubmit}>
        <div className="px-new-npc-row">
          <Field label="Quest Title" htmlFor="px-quest-title" className="px-new-npc-field-flush">
            <Input
              id="px-quest-title"
              value={title}
              onChange={e => setTitle(e.target.value)}
              placeholder="e.g. The Lost Locket"
              autoFocus
            />
          </Field>
          <Field label="Quest ID" htmlFor="px-quest-slug" className="px-new-npc-field-flush">
            <Input
              id="px-quest-slug"
              value={slugTouched ? slug : plan.slug}
              onChange={e => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder="the_lost_locket"
            />
          </Field>
        </div>

        <Field label="Quest Giver" htmlFor="px-quest-giver" className="px-new-npc-field-flush">
          <Input
            id="px-quest-giver"
            value={giver}
            onChange={e => setGiver(e.target.value)}
            placeholder="e.g. Elder Rowan"
          />
        </Field>

        <Field label="Summary" htmlFor="px-quest-summary" className="px-new-npc-field-flush">
          <Input
            id="px-quest-summary"
            value={summary}
            onChange={e => setSummary(e.target.value)}
            placeholder="Recover the heirloom from the old well."
          />
        </Field>

        <Field
          label="Objectives (one per line)"
          htmlFor="px-quest-stages"
          className="px-new-npc-field-flush"
        >
          <textarea
            id="px-quest-stages"
            className="px-new-npc-textarea"
            rows={3}
            value={stagesText}
            onChange={e => setStagesText(e.target.value)}
            placeholder={'Speak with Elder Rowan\nSearch the old well\nReturn the locket'}
          />
        </Field>

        <div className="px-new-npc-row">
          <Field label="Reward Gold" htmlFor="px-quest-gold" className="px-new-npc-field-flush">
            <Input
              id="px-quest-gold"
              type="number"
              min={0}
              value={rewardGold}
              onChange={e => setRewardGold(Number(e.target.value))}
            />
          </Field>
          <Field
            label="Reward Item ID (optional)"
            htmlFor="px-quest-item"
            className="px-new-npc-field-flush"
          >
            <Input
              id="px-quest-item"
              value={rewardItem}
              onChange={e => setRewardItem(e.target.value)}
              placeholder="e.g. silver_key"
            />
          </Field>
        </div>

        <div className="px-new-npc-plan-summary" aria-label="Planned package changes">
          <strong>Will create &amp; wire:</strong>
          <ul>
            <li>Create {plan.scriptFile.path}</li>
            <li>
              Update {plan.databasePath} ({plan.stages.length} stage
              {plan.stages.length === 1 ? '' : 's'})
            </li>
            <li>Register script in manifest.json</li>
          </ul>
        </div>

        {(submitError || (showErrors && !plan.valid)) && (
          <div className="px-new-npc-errors" role="alert">
            {submitError ? (
              <div>{submitError}</div>
            ) : (
              plan.errors.map(err => <div key={err}>{err}</div>)
            )}
          </div>
        )}
      </form>
    </Modal>
  );
}

NewQuestIntentDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
  onSubmit: PropTypes.func.isRequired,
};

export default NewQuestIntentDialog;
