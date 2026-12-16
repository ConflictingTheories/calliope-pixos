/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – migrateTool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-10) Shared adapter for migrating legacy tools onto the new
 * core without redesigning them.  The container:
 *   1. Loads the document through the DocumentRegistry (validates
 *      kind; unknown kinds stay inspectable).
 *   2. Registers the tool's shell commands (palette + keymap).
 *   3. Routes onSave through the CommandBus so edits are undoable
 *      (operation-specific inverses, not snapshots).
 *   4. Exposes resolveAsset() backed by the ProjectRepository,
 *      replacing direct zip.root / getData lookups.
 *
 * The wrapped view component keeps its existing props contract
 * (content/onSave/…) — only the source of those props changes.
 */

import { useEffect, useMemo, useRef } from 'react';
import PropTypes from 'prop-types';
import { createPreviewUrl, revokePreviewUrl } from '../shared/blobUrls.js';

/**
 * Creates migrated tool.
 * @param {Object} spec
 * @param {string} spec.kind            registry kind for the document
 * @param {React.ComponentType} spec.View  the legacy view component
 * @param {Array} [spec.commands]       shell command defs
 * @param {(ctx) => Object} [spec.mapProps]  ctx -> extra view props
 * @returns {*}
 */
export function createMigratedTool({ kind, View, commands: commandDefs = [], mapProps }) {
  /**
   * Renders the MigratedTool component.
   * @param {{ documentPath: string, core: any, bytes: any, text: string, [key: string]: any }} props - Component props.
   * @returns {JSX.Element}
   */
  function MigratedTool({ documentPath, core, bytes, text, mime, initialProps = {} }) {
    const { registry, commands, bus, store, repository } = core;
    const urlRef = useRef('');

    const inspection = useMemo(() => {
      const data = text !== undefined ? text : bytes;
      if (data === undefined) return { kind: 'unknown', data: null, issues: [] };
      return registry.loadDocument(data, { kind, path: documentPath });
    }, [registry, bytes, text, documentPath]);

    // Repository-backed asset resolution (replaces zip.root/getData).
    const resolveAsset = useMemo(
      () => ({
        list: (dir = '') => repository.list(dir),
        read: path => repository.read(path, { as: 'bytes' }),
        exists: path => repository.exists(path),
      }),
      [repository]
    );

    // onSave routed through the command bus (undoable content replace).
    // The bus is synchronous; the async repository I/O happens around
    // it, and the bus records the undoable op with its before/after.
    const handleSave = useMemo(
      () => async newContent => {
        // Legacy views hand back either text or a JS object; normalize to text.
        const data =
          typeof newContent === 'string' ? newContent : JSON.stringify(newContent, null, 2);
        const prev = await repository.read(documentPath).catch(() => null);
        if (!store.getDocument(documentPath)) {
          store.openDocument(documentPath, kind, prev);
        }
        await repository.write(documentPath, data);
        store.touchDocument(documentPath, data);
        store.markSaved(documentPath);
        document.dispatchEvent(
          new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty: false } })
        );
        document.dispatchEvent(
          new CustomEvent('px:package-file-saved', { detail: { path: documentPath, data } })
        );
        bus.execute({
          name: `tool.save.${kind}`,
          documents: [documentPath],
          do: () => ({ prev, next: data }),
          undo: (_ctx, result) => {
            // Async restore; the store is marked dirty once it lands.
            // (Documented caveat: concurrent saves interleave at tool granularity.)
            repository
              .write(documentPath, result.prev ?? '')
              .then(() => store.touchDocument(documentPath, result.prev ?? ''));
          },
        });
      },
      [bus, store, repository, documentPath, kind]
    );

    useEffect(() => {
      const offs = commandDefs.map(def => commands.register(def, { allowMultiple: true }));
      return () => offs.forEach(off => off());
    }, [commands]);

    useEffect(() => () => revokePreviewUrl(urlRef.current), []);

    const previewUrl = useMemo(() => {
      if (bytes === undefined || !mime) return null;
      revokePreviewUrl(urlRef.current);
      urlRef.current = createPreviewUrl(bytes, mime);
      return urlRef.current;
    }, [bytes, mime]);

    const extra = mapProps ? mapProps({ inspection, resolveAsset, previewUrl, documentPath }) : {};

    const content = text !== undefined ? text : inspection.data;
    return (
      <View
        {...extra}
        {...initialProps}
        content={content}
        onSave={handleSave}
        resolveAsset={resolveAsset}
      />
    );
  }

  MigratedTool.displayName = `MigratedTool(${View.displayName || View.name || kind})`;
  MigratedTool.propTypes = {
    documentPath: PropTypes.string,
    core: PropTypes.shape({
      registry: PropTypes.shape({ loadDocument: PropTypes.func }),
      commands: PropTypes.shape({ register: PropTypes.func }),
      bus: PropTypes.shape({ execute: PropTypes.func }),
      store: PropTypes.shape({
        getDocument: PropTypes.func,
        openDocument: PropTypes.func,
        touchDocument: PropTypes.func,
        markSaved: PropTypes.func,
      }),
      repository: PropTypes.shape({
        list: PropTypes.func,
        read: PropTypes.func,
        exists: PropTypes.func,
        write: PropTypes.func,
      }),
    }),
    bytes: PropTypes.any,
    text: PropTypes.string,
    mime: PropTypes.string,
    initialProps: PropTypes.object,
  };
  return MigratedTool;
}

export default createMigratedTool;
