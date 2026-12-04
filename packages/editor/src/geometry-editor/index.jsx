/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Geometry Editor
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Minimal geometry editor placeholder. Full 3D geometry editing
 * is a work-in-progress; this stub provides a safe, non-crashing
 * UI until the feature is implemented.
 */

import { useState } from 'react';
import { Button, Modal } from '../ui';

export default function GeometryEditor({ content, onSave, zip, entryName }) {
  const [isOpen, setIsOpen] = useState(true);
  const [message, setMessage] = useState(
    'Geometry Editor is not yet implemented. Use the Sprite Editor, Map Editor, and Tile Editor to build your game.'
  );

  return (
    <>
      <Modal open={isOpen} onClose={() => setIsOpen(false)} size="md">
        <Modal.Header onClose={() => setIsOpen(false)}>
          <Modal.Title>Geometry Editor</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>{message}</p>
          <p>
            File: <code>{entryName || 'geometry.json'}</code>
          </p>
          <p>
            To edit 3D geometry, create or edit OBJ/GLTF model files and use the Model Previewer.
            Geometry JSON files define tile collision shapes and can be edited in the Tile Editor.
          </p>
        </Modal.Body>
        <Modal.Footer>
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
            <Button appearance="ghost" onClick={() => setIsOpen(false)}>
              Close
            </Button>
            {onSave && (
              <Button appearance="primary" onClick={() => onSave(content)}>
                Save
              </Button>
            )}
          </div>
        </Modal.Footer>
      </Modal>
    </>
  );
}
