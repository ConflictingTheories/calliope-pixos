/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Shared Shell Save Hook (ED-11)
 * ---------------------------------------------------------------
 * Centralises the `px:shell-save` listener and `px:tool-dirty`
 * notification boilerplate shared across editor tools.
 */

import { useEffect, useRef } from 'react';

/**
 * Subscribe a tool to shell-initiated saves (`px:shell-save`) and optionally
 * broadcast dirty state (`px:tool-dirty`) to the shell.
 *
 * @param {string|null|undefined} tabId  The tool's tab identifier (or null to match any broadcast save).
 * @param {(detail?: object) => void|Promise<void>} onSave  Callback invoked when the shell requests a save.
 * @param {object} [options]
 * @param {boolean} [options.dirty]      When provided, emits `px:tool-dirty` whenever dirty changes.
 * @param {string} [options.dirtyPath]   Optional path reported in `px:tool-dirty` (defaults to `tabId`).
 * @param {boolean} [options.enabled=true] Disable listener when false.
 */
export function useShellSave(tabId, onSave, { dirty, dirtyPath, enabled = true } = {}) {
  const onSaveRef = useRef(onSave);
  onSaveRef.current = onSave;

  useEffect(() => {
    if (!enabled) return undefined;
    const handleShellSave = e => {
      const targetTabId = e?.detail?.tabId;
      if (targetTabId && tabId && targetTabId !== tabId) return;
      if (typeof onSaveRef.current === 'function') {
        const result = Promise.resolve(onSaveRef.current(e?.detail));
        if (Array.isArray(e?.detail?.promises)) {
          e.detail.promises.push(result);
        } else {
          void result;
        }
      }
    };
    document.addEventListener('px:shell-save', handleShellSave);
    return () => document.removeEventListener('px:shell-save', handleShellSave);
  }, [tabId, enabled]);

  const effectivePath = dirtyPath || tabId;
  useEffect(() => {
    if (dirty === undefined || !effectivePath) return undefined;
    document.dispatchEvent(
      new CustomEvent('px:tool-dirty', {
        detail: { path: effectivePath, dirty: Boolean(dirty) },
      })
    );
    return undefined;
  }, [dirty, effectivePath]);
}
