/*
 * ---------------------------------------------------------------
 *                     PixoSpritz – Editor – useConfirm
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Hook for confirmation dialogs. Replaces native confirm() with the
 * ui Modal component. Ensures destructive actions require explicit
 * user confirmation.
 */

import { useState, useCallback } from 'react';
import { Button, Modal } from '@pixospritz/ui';

/**
 * Hook that provides a confirm dialog.
 * @returns {{ confirm: (message: string) => Promise<boolean>, ConfirmDialog: React.Component }}
 */
export function useConfirm() {
  const [state, setState] = useState(null);

  const confirm = useCallback(message => {
    return new Promise(resolve => {
      setState({ message, resolve });
    });
  }, []);

  const handleConfirm = useCallback(() => {
    if (state) {
      state.resolve(true);
      setState(null);
    }
  }, [state]);

  const handleCancel = useCallback(() => {
    if (state) {
      state.resolve(false);
      setState(null);
    }
  }, [state]);

  const ConfirmDialog = useCallback(() => {
    if (!state) return null;
    return (
      <Modal
        title="Confirm"
        onClose={handleCancel}
        modalStyle={{ width: 'min(100%, 420px)' }}
        footer={
          <>
            <Button variant="ghost" onClick={handleCancel}>
              Cancel
            </Button>
            <Button variant="primary" onClick={handleConfirm}>
              Confirm
            </Button>
          </>
        }
      >
        <p style={{ margin: 0 }}>{state.message}</p>
      </Modal>
    );
  }, [state, handleConfirm, handleCancel]);

  return { confirm, ConfirmDialog };
}
