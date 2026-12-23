/**
 * Canonical project-level CommandBus commands for atomic, undoable cross-document mutations
 * (write, delete, rename, and transactional multi-file updates).
 */

function unwrapDocumentValue(doc) {
  if (doc && typeof doc === 'object' && 'data' in doc && ('path' in doc || 'kind' in doc)) {
    return doc.data;
  }
  return doc;
}

function cloneValue(val) {
  if (val === null || val === undefined || typeof val !== 'object') return val;
  try {
    return typeof structuredClone === 'function'
      ? structuredClone(val)
      : JSON.parse(JSON.stringify(val));
  } catch {
    return val;
  }
}

async function restoreRepositoryContent(ctx, path, value) {
  if (value === undefined || value === null || typeof ctx.repository?.write !== 'function') return;
  const serialized = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  await ctx.repository.write(path, serialized);
  if (typeof document !== 'undefined') {
    document.dispatchEvent(new CustomEvent('px:package-file-saved', { detail: { path } }));
  }
}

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
      const prevDoc = ctx.store.getDocument?.(path) ?? null;
      const hadDoc = prevDoc !== null && prevDoc !== undefined;
      const previous = hadDoc ? cloneValue(unwrapDocumentValue(prevDoc)) : null;
      ctx.store.setDocument(path, content);
      return { previous, hadDoc };
    },
    undo(ctx, doResult) {
      if (!doResult?.hadDoc) {
        ctx.store.deleteDocument?.(path);
        return undefined;
      }
      ctx.store.setDocument(path, cloneValue(doResult.previous));
      return restoreRepositoryContent(ctx, path, doResult.previous);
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
      const prevDoc = ctx.store.getDocument?.(path) ?? null;
      const hadDoc = prevDoc !== null && prevDoc !== undefined;
      const previous = hadDoc ? cloneValue(unwrapDocumentValue(prevDoc)) : null;
      ctx.store.deleteDocument(path);
      return { previous, hadDoc };
    },
    undo(ctx, doResult) {
      if (!doResult?.hadDoc) return undefined;
      ctx.store.setDocument(path, cloneValue(doResult.previous));
      return restoreRepositoryContent(ctx, path, doResult.previous);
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
