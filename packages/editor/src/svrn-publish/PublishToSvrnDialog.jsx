/**
 * PixoSpritz editor — "Publish to SVRN" dialog.
 *
 * Collects bundle metadata (title, creator, description, tags) and hands
 * it to the publish flow. The pinned player version is shown read-only:
 * SVRN serves exactly this runtime for the bundle.
 */

import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Field, Input, Modal } from '@pixospritz/ui';
import { PINNED_PLAYER_VERSION } from './bundle.js';
import { getRuntimeCapabilities } from '../shared/runtimeCapabilities.js';

export function PublishToSvrnDialog({ open, onClose, onPublish, busy = false }) {
  const [title, setTitle] = useState('');
  const [creator, setCreator] = useState('');
  const [description, setDescription] = useState('');
  const [tags, setTags] = useState('');
  const [error, setError] = useState('');

  if (!open) return null;

  function handlePublish() {
    if (!title.trim()) {
      setError('Give the bundle a title.');
      return;
    }
    setError('');
    onPublish({
      title: title.trim(),
      creator: creator.trim(),
      description: description.trim(),
      tags: tags
        .split(',')
        .map(t => t.trim())
        .filter(Boolean),
    });
  }

  function handleClose() {
    if (busy) return;
    setError('');
    onClose();
  }

  return (
    <Modal
      title="Export release bundle"
      onClose={busy ? undefined : handleClose}
      modalStyle={{ width: 'min(100%, 540px)' }}
      footer={
        <>
          <Button variant="ghost" onClick={handleClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="primary" onClick={handlePublish} disabled={busy}>
            {busy ? 'Building bundle…' : 'Export .svrn bundle'}
          </Button>
        </>
      }
    >
      <p style={{ margin: '0 0 12px', color: 'var(--text-secondary, #9a9aa5)', fontSize: 13 }}>
        Packages the current project as a versioned release bundle (<code>.svrn</code>: game files +
        manifest with content hashes, pinned to player <code>{PINNED_PLAYER_VERSION}</code>) and
        saves it locally.
        {getRuntimeCapabilities().isOffline
          ? ' Offline Desktop Mode: direct Game Gallery / Store upload is disabled; export locally and upload from the online Creator Dashboard when connected.'
          : ' You can publish free games to the PixoSpritz Game Gallery from your Creator Dashboard.'}
      </p>
      <Field label="Title" htmlFor="svrn-title" required>
        <Input
          id="svrn-title"
          value={title}
          onChange={e => setTitle(e.target.value)}
          placeholder="My game"
          disabled={busy}
          error={Boolean(error && !title.trim())}
        />
      </Field>
      <Field label="Creator" htmlFor="svrn-creator">
        <Input
          id="svrn-creator"
          value={creator}
          onChange={e => setCreator(e.target.value)}
          placeholder="Your handle"
          disabled={busy}
        />
      </Field>
      <Field label="Description" htmlFor="svrn-description">
        <Input
          id="svrn-description"
          value={description}
          onChange={e => setDescription(e.target.value)}
          placeholder="What is this?"
          disabled={busy}
        />
      </Field>
      <Field label="Tags (comma-separated)" htmlFor="svrn-tags">
        <Input
          id="svrn-tags"
          value={tags}
          onChange={e => setTags(e.target.value)}
          placeholder="platformer, demo"
          disabled={busy}
        />
      </Field>
      <p style={{ margin: 0, fontSize: 12, color: 'var(--text-secondary, #9a9aa5)' }}>
        Player version: <code>{PINNED_PLAYER_VERSION}</code> (pinned)
      </p>
      {error && (
        <p style={{ margin: '8px 0 0', fontSize: 13, color: 'var(--color-danger, #e5484d)' }}>
          {error}
        </p>
      )}
    </Modal>
  );
}

PublishToSvrnDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  onPublish: PropTypes.func,
  busy: PropTypes.bool,
};

export default PublishToSvrnDialog;
