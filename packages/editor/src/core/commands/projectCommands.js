/**
 * Canonical project-level CommandBus commands for atomic, undoable cross-document mutations
 * (write, delete, rename, and transactional multi-file updates).
 */

/**
 * Creates an undoable command that writes or updates a document in `ProjectStore`.
 * @param {{ path: string, content: any, label?: string }} opts
 */
export function createWriteDocumentCommand({ path, content, label = null }) {
  return {
    name: 'project:write-document',
    label: label || `Save ${path}`,
    undoLabel: `Undo save ${path}`,
    documentIds: [path],
    do(ctx) {
      const previous = ctx.store.getDocument?.(path) ?? null;
      ctx.store.setDocument(path, content);
      return { previous };
    },
    undo(ctx, doResult) {
      if (doResult?.previous === null || doResult?.previous === undefined) {
        ctx.store.deleteDocument?.(path);
      } else {
        ctx.store.setDocument(path, doResult.previous);
      }
    },
  };
}

/**
 * Creates an undoable command that deletes a document from `ProjectStore`.
 * @param {{ path: string, label?: string }} opts
 */
export function createDeleteDocumentCommand({ path, label = null }) {
  return {
    name: 'project:delete-document',
    label: label || `Delete ${path}`,
    undoLabel: `Restore ${path}`,
    documentIds: [path],
    do(ctx) {
      const previous = ctx.store.getDocument?.(path) ?? null;
      ctx.store.deleteDocument(path);
      return { previous };
    },
    undo(ctx, doResult) {
      if (doResult?.previous !== null && doResult?.previous !== undefined) {
        ctx.store.setDocument(path, doResult.previous);
      }
    },
  };
}

/**
 * Creates an undoable command that atomically renames/moves a document path in `ProjectStore`.
 * @param {{ fromPath: string, toPath: string, label?: string }} opts
 */
export function createRenameDocumentCommand({ fromPath, toPath, label = null }) {
  return {
    name: 'project:rename-document',
    label: label || `Rename ${fromPath} → ${toPath}`,
    undoLabel: `Undo rename ${toPath}`,
    documentIds: [fromPath, toPath],
    do(ctx) {
      const source = ctx.store.getDocument?.(fromPath) ?? null;
      const overwritten = ctx.store.getDocument?.(toPath) ?? null;
      if (source !== null && source !== undefined) {
        ctx.store.setDocument(toPath, source);
        ctx.store.deleteDocument(fromPath);
      }
      return { source, overwritten };
    },
    undo(ctx, doResult) {
      if (doResult?.source !== null && doResult?.source !== undefined) {
        ctx.store.setDocument(fromPath, doResult.source);
      }
      if (doResult?.overwritten !== null && doResult?.overwritten !== undefined) {
        ctx.store.setDocument(toPath, doResult.overwritten);
      } else {
        ctx.store.deleteDocument?.(toPath);
      }
    },
  };
}

/**
 * Executes a cross-document rename + reference rewrite as one atomic `CommandBus` transaction.
 * @param {import('./commandBus.js').CommandBus} commandBus
 * @param {{ fromPath: string, toPath: string, referenceUpdates?: Array<{ path: string, content: any }> }} opts
 */
export function executeAtomicRenameWithReferences(
  commandBus,
  { fromPath, toPath, referenceUpdates = [] }
) {
  const commands = [
    createRenameDocumentCommand({ fromPath, toPath }),
    ...referenceUpdates.map(u => createWriteDocumentCommand({ path: u.path, content: u.content })),
  ];
  return commandBus.transaction(`Rename ${fromPath} → ${toPath}`, commands);
}
