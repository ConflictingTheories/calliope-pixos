/*
 * ---------------------------------------------------------------
 *        Pixospritz – Editor – Geometry Editor 3D
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Minimal Geometry Editor 3D placeholder. Full 3D geometry editing
 * is a work-in-progress; this stub provides a safe, non-crashing
 * UI until the feature is implemented.
 */

import { useState } from 'react';
import { Button, Modal } from '../ui';

export default function GeometryEditor3D({ content, onSave, zip, entryName }) {
  const [isOpen, setIsOpen] = useState(true);

  return (
    <>
      <Modal open={isOpen} onClose={() => setIsOpen(false)} size="lg">
        <Modal.Header onClose={() => setIsOpen(false)}>
          <Modal.Title>Geometry Editor 3D</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <p>
            Geometry Editor 3D is not yet implemented. Use the Model Previewer to view OBJ/GLTF
            models, and the Tile Editor to edit tile geometry.
          </p>
          <p>
            File: <code>{entryName || 'geometry.json'}</code>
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
