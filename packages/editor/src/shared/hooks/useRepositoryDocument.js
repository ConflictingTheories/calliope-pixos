/**
 * @fileoverview Shared hook for repository-backed document loading, command-bus undoable saves,
 * asset resolution, and shell command registration in standalone editor tools.
 */

import { useEffect, useMemo } from 'react';

/**
 * Coordinates DocumentRegistry loading, repository asset access, command-bus undoable saving,
 * and shell command registration for an editor tool component.
 * @param {object} options
 * @param {string} options.documentPath - Active document path in the repository.
 * @param {object} options.core - Editor shell core services (`registry`, `commands`, `bus`, `store`, `repository`).
 * @param {'json'|'script'|'image'|string} options.kind - Document kind passed to `DocumentRegistry`.
 * @param {Uint8Array|ArrayBuffer} [options.bytes] - Optional binary payload.
 * @param {string} [options.text] - Optional text payload.
 * @param {Array<object>} [options.commandDefs=[]] - Command definitions registered while mounted.
 * @returns {{ content: any, inspection: object, resolveAsset: { list: Function, read: Function, exists: Function }, handleSave: Function }}
 */
export function useRepositoryDocument({ documentPath, core, kind, bytes, text, commandDefs = [] }) {
  const { registry, commands, bus, store, repository } = core || {};

  const inspection = useMemo(() => {
    const data = text !== undefined ? text : bytes;
    if (data === undefined || !registry?.loadDocument) {
      return { kind: 'unknown', data: null, issues: [] };
    }
    return registry.loadDocument(data, { kind, path: documentPath });
  }, [registry, bytes, text, kind, documentPath]);

  const resolveAsset = useMemo(
    () => ({
      list: (dir = '') => repository.list(dir),
      read: path => repository.read(path, { as: 'bytes' }),
      exists: path => repository.exists(path),
    }),
    [repository]
  );

  const handleSave = useMemo(
    () => async newContent => {
      const isJsonDoc =
        kind === 'json' ||
        (typeof documentPath === 'string' && documentPath.toLowerCase().endsWith('.json'));
      const serialized =
        typeof newContent === 'string' ? newContent : JSON.stringify(newContent, null, 2);
      const toStoreModel = raw => {
        if (raw === null || raw === undefined) return raw;
        if (isJsonDoc) {
          if (typeof raw !== 'string') return raw;
          try {
            return JSON.parse(raw);
          } catch {
            return raw;
          }
        }
        if (kind === 'script') {
          if (typeof raw === 'object' && typeof raw.source === 'string') return raw;
          return { source: String(raw), language: 'pixoscript' };
        }
        return raw;
      };
      const storeData = toStoreModel(newContent);
      const prev = await repository.read(documentPath).catch(() => null);
      const prevStoreData = toStoreModel(prev);
      if (!store.getDocument(documentPath)) {
        store.openDocument(documentPath, kind, prevStoreData);
      }
      await repository.write(documentPath, serialized);
      store.touchDocument(documentPath, storeData);
      store.markSaved(documentPath);
      store.setExternalDirty?.(documentPath, false);
      document.dispatchEvent(
        new CustomEvent('px:tool-dirty', { detail: { path: documentPath, dirty: false } })
      );
      document.dispatchEvent(
        new CustomEvent('px:package-file-saved', {
          detail: { path: documentPath, data: serialized },
        })
      );
      bus.execute({
        name: `tool.save.${kind}`,
        documents: [documentPath],
        markDirty: false,
        do: () => ({ prev, prevStoreData, next: serialized, nextStoreData: storeData }),
        undo: (_ctx, result) => {
          const restored = result.prev ?? '';
          repository.write(documentPath, restored).then(() => {
            store.touchDocument(documentPath, result.prevStoreData ?? toStoreModel(restored));
            document.dispatchEvent(
              new CustomEvent('px:package-file-saved', {
                detail: { path: documentPath, data: restored },
              })
            );
          });
        },
      });
    },
    [bus, store, repository, documentPath, kind]
  );

  useEffect(() => {
    if (!commands?.register || commandDefs.length === 0) return undefined;
    const offs = commandDefs.map(def => commands.register(def, { allowMultiple: true }));
    return () => offs.forEach(off => off());
  }, [commands, commandDefs]);

  const content = text !== undefined ? text : inspection.data;
  return { content, inspection, resolveAsset, handleSave };
}

export default useRepositoryDocument;
