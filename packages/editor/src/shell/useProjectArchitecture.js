/*
 * ---------------------------------------------------------------
 *       PixoSpritz – Editor – Project Architecture Hook
 * ---------------------------------------------------------------
 * Wires the core editor architecture (BridgedProjectRepository,
 * DocumentRegistry, ProjectStore, CommandBus, SaveCoordinator,
 * and RecoveryJournal) into a single cohesive hook for the shell.
 */

import { useEffect, useMemo, useRef, useState, useCallback } from 'react';
import { createDefaultRegistry } from '../core/documents/registry.js';
import { CommandBus } from '../core/commands/commandBus.js';
import { ProjectStore } from '../core/project/projectStore.js';
import { BridgedProjectRepository } from '../core/project/repository.js';
import { SaveStatus } from '../core/project/saveCoordinator.js';
import { commands } from './commands/commands.js';
import { reportSaveOk, reportSaveError, reportSaveProgress } from './saveStatus.js';

/**
 * Derive a deterministic project identifier for recovery journaling from
 * manifest metadata (or fallback label when no title is set).
 */
export function deriveProjectId(manifestData, hasZip) {
  if (!hasZip) return null;
  const raw =
    manifestData?.id ||
    manifestData?.slug ||
    manifestData?.title ||
    'untitled-pixozine';
  return (
    String(raw)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'untitled-pixozine'
  );
}

/**
 * Shared project architecture hook for App shell.
 *
 * @param {{ sessionRef: React.MutableRefObject<object>, manifestData: object|null, hasZip: boolean }} params
 */
export function useProjectArchitecture({ sessionRef, manifestData, hasZip }) {
  const projectId = useMemo(
    () => deriveProjectId(manifestData, hasZip),
    [manifestData, hasZip]
  );
  const projectIdRef = useRef(projectId);
  projectIdRef.current = projectId;

  const toolCore = useMemo(() => {
    const repository = new BridgedProjectRepository({
      read: async (path, options = {}) => {
        const s = sessionRef.current;
        const entry = s.findEntryByPath?.(path);
        if (!entry) throw new Error(`not found: ${path}`);
        return s.getData(entry, options.as !== 'bytes');
      },
      write: async (path, data) => {
        const s = sessionRef.current;
        await s.writeFile(path, data);
        s.refreshPackageView?.();
      },
      list: async (dir = '') => {
        const s = sessionRef.current;
        const out = [];
        const walk = (node, prefix) => {
          for (const child of node?.children || []) {
            const p = prefix ? `${prefix}/${child.name}` : child.name;
            if (child.directory) walk(child, p);
            else out.push(p);
          }
        };
        walk(s.zip?.root || s.zip, '');
        return dir ? out.filter(e => e.startsWith(dir + '/')) : out;
      },
      exists: async path => Boolean(sessionRef.current.findEntryByPath?.(path)),
    });

    const registry = createDefaultRegistry();
    const store = new ProjectStore(repository, { registry });
    const saveCoordinator = store.getSaveCoordinator(registry);
    const journal = store.journal;
    const bus = new CommandBus(store, { repository, registry, saveCoordinator, journal });

    return {
      registry,
      commands,
      bus,
      store,
      repository,
      saveCoordinator,
      journal,
    };
  }, [sessionRef]);

  // Wire SaveCoordinator status events into the shell saveStatus bus.
  useEffect(() => {
    const { saveCoordinator } = toolCore;
    if (!saveCoordinator) return undefined;
    const offStatus = saveCoordinator.on('status', ({ path, status }) => {
      if (
        status === SaveStatus.VALIDATING ||
        status === SaveStatus.WRITING ||
        status === SaveStatus.RETRYING
      ) {
        reportSaveProgress(path, status);
      }
    });
    const offSaved = saveCoordinator.on('saved', ({ path }) => {
      reportSaveOk(path, `Saved ${path}`);
    });
    const offErr = saveCoordinator.on('save-error', ({ path, error }) => {
      reportSaveError(path, error);
    });
    return () => {
      offStatus();
      offSaved();
      offErr();
    };
  }, [toolCore]);

  // Wire CommandBus executions and ProjectStore saves into RecoveryJournal.
  useEffect(() => {
    const { bus, store, journal } = toolCore;
    if (!bus || !store || !journal) return undefined;

    const offExec = bus.on('executed', ({ command }) => {
      const pid = projectIdRef.current;
      if (!pid || !command?.name) return;
      const docs = Array.isArray(command.documents) ? command.documents : [];
      journal
        .journalBatch(
          pid,
          [{ name: command.name, documents: docs, label: command.label || command.name }],
          store.revisionCounter
        )
        .catch(() => {
          /* non-fatal: recovery journaling is best-effort */
        });
    });

    const offSave = store.on('save', ({ revision }) => {
      const pid = projectIdRef.current;
      if (!pid) return;
      journal.markSaved(pid, revision ?? store.revisionCounter).catch(() => {});
    });

    return () => {
      offExec();
      offSave();
    };
  }, [toolCore]);

  // Sync store identity and inspect crash-recovery journal when a project opens.
  const [recoveryInfo, setRecoveryInfo] = useState(null);
  useEffect(() => {
    const { store, journal } = toolCore;
    if (!projectId) {
      setRecoveryInfo(null);
      return undefined;
    }
    store.setIdentity({
      id: projectId,
      name: manifestData?.title || projectId,
    });
    let cancelled = false;
    journal
      .inspect(projectId)
      .then(info => {
        if (!cancelled && info?.hasRecovery) {
          setRecoveryInfo({ ...info, projectId });
        } else if (!cancelled) {
          setRecoveryInfo(null);
        }
      })
      .catch(() => {
        if (!cancelled) setRecoveryInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [toolCore, projectId, manifestData?.title]);

  const dismissRecovery = useCallback(async () => {
    const pid = recoveryInfo?.projectId || projectIdRef.current;
    setRecoveryInfo(null);
    if (pid) {
      await toolCore.journal.discard(pid).catch(() => {});
    }
  }, [recoveryInfo, toolCore]);

  const markProjectSaved = useCallback(async () => {
    const pid = projectIdRef.current;
    if (!pid) return;
    await toolCore.journal.markSaved(pid, toolCore.store.revisionCounter).catch(() => {});
  }, [toolCore]);

  return {
    toolCore,
    projectId,
    recoveryInfo,
    dismissRecovery,
    markProjectSaved,
  };
}
