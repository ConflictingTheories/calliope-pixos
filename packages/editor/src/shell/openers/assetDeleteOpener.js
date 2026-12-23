/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { getZipEntries } from '../zipHelpers.js';

/**
 * Deletes a package asset or an entire zone folder (pruning manifest.maps & initialZones),
 * prompting with cross-reference warnings and cleaning up open editor tabs.
 */
export async function deletePackageAsset({
  explicitTargetId,
  activeTabId,
  activeMapPathRef,
  catalogWithSync,
  confirm,
  findEntryByPath,
  getEntryFullPath,
  manifestData,
  manifestDataRef,
  refreshPackageView,
  setActiveMapData,
  setActiveMapPath,
  setActiveTabId,
  setManifestData,
  setTabs,
  tabsRef,
  toast,
  writeFile,
  zip,
}) {
  const targetId =
    typeof explicitTargetId === 'string' && explicitTargetId ? explicitTargetId : activeTabId;
  if (!targetId) {
    toast('Select an asset first.');
    return;
  }
  const entry = findEntryByPath(targetId);
  if (!entry) {
    toast('Selected asset not found.');
    return;
  }
  const zoneMatch = String(targetId).match(/^maps\/([^/]+)\/map\.json$/);
  const zoneId = zoneMatch ? zoneMatch[1] : null;
  const catalogItem = catalogWithSync.byPath.get(targetId);
  const refs = (catalogItem?.referencedBy || []).map(r => r.label || r.path);
  const refWarning =
    refs.length > 0
      ? ` Warning: Referenced by ${refs.slice(0, 4).join(', ')}${refs.length > 4 ? ` (+${refs.length - 4} more)` : ''}. Deleting this may break those assets.`
      : '';
  const promptLabel = zoneId ? `zone "${zoneId}" and all its files` : entry.name;
  const ok = await confirm(`Delete ${promptLabel}? This cannot be undone.${refWarning}`);
  if (!ok) return;
  try {
    const removedPaths = new Set([targetId]);
    if (zoneId) {
      const zonePrefix = `maps/${zoneId}/`;
      for (const e of getZipEntries(zip)) {
        if (e.directory) continue;
        const p = getEntryFullPath(e) || e.name;
        if (p && p.startsWith(zonePrefix)) {
          await zip.remove(e);
          removedPaths.add(p);
        }
      }
      const zoneDir = getZipEntries(zip).find(
        e => e.directory && (getEntryFullPath(e) || e.name).replace(/\/+$/, '') === `maps/${zoneId}`
      );
      if (zoneDir) await zip.remove(zoneDir);

      const currManifest = manifestDataRef?.current || manifestData;
      if (currManifest && typeof currManifest === 'object') {
        const nextMaps = Array.isArray(currManifest.maps)
          ? currManifest.maps.filter(id => id !== zoneId)
          : currManifest.maps;
        const nextInitialZones = Array.isArray(currManifest.initialZones)
          ? currManifest.initialZones.filter(id => id !== zoneId)
          : currManifest.initialZones;
        const patchedInitial =
          Array.isArray(nextInitialZones) &&
          nextInitialZones.length === 0 &&
          Array.isArray(nextMaps) &&
          nextMaps.length > 0
            ? [nextMaps[0]]
            : nextInitialZones;
        const nextManifest = {
          ...currManifest,
          ...(nextMaps !== undefined ? { maps: nextMaps } : {}),
          ...(patchedInitial !== undefined ? { initialZones: patchedInitial } : {}),
        };
        if (writeFile) {
          await writeFile('manifest.json', JSON.stringify(nextManifest, null, 2));
        }
        if (manifestDataRef) manifestDataRef.current = nextManifest;
        setManifestData?.(nextManifest);
      }
    } else {
      await zip.remove(entry);
    }

    if (removedPaths.has(activeMapPathRef?.current)) {
      setActiveMapPath(null);
      setActiveMapData(null);
    }
    refreshPackageView?.();
    setTabs(prev => prev.filter(t => !removedPaths.has(t.id)));
    if (removedPaths.has(activeTabId)) {
      setActiveTabId(() => {
        const remaining = tabsRef.current.filter(t => !removedPaths.has(t.id));
        return remaining.length ? remaining[remaining.length - 1].id : null;
      });
    }
    toast(zoneId ? `Deleted zone "${zoneId}"` : `Deleted ${entry.name}`);
  } catch (err) {
    toast(`Failed to delete: ${err.message}`);
  }
}
