/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Commits a world-inspector modal map mutation (Portal, Light, Behavior) through
 * Studio's `CommandBus` so it appears in the Unified History popover and can be
 * undone/redone via Ctrl+Z / Ctrl+Shift+Z even after closing the modal.
 *
 * @param {object} params
 * @param {import('../core/commands/commandBus.js').CommandBus|null|undefined} params.bus
 * @param {string} params.mapPath
 * @param {Record<string, any>} params.prevMap
 * @param {Record<string, any>} params.nextMap
 * @param {string} params.name
 * @param {string} params.label
 * @param {(path: string, content: string) => Promise<any>|any} params.writeFile
 * @param {(next: Record<string, any>) => void} params.setActiveMapData
 * @returns {Promise<void>}
 */
export async function commitMapModalMutation({
  bus,
  mapPath,
  prevMap,
  nextMap,
  name,
  label,
  writeFile,
  setActiveMapData,
}) {
  const prevJson = JSON.stringify(prevMap, null, 2);
  const nextJson = JSON.stringify(nextMap, null, 2);

  const applyMap = (mapObj, jsonStr) => {
    const res = writeFile(mapPath, jsonStr);
    setActiveMapData(mapObj);
    return res;
  };

  if (bus && typeof bus.execute === 'function') {
    const execRes = bus.execute({
      name,
      label,
      undoLabel: label,
      documents: [mapPath],
      do: () => applyMap(nextMap, nextJson),
      undo: () => applyMap(prevMap, prevJson),
    });
    if (execRes?.result && typeof execRes.result.then === 'function') {
      await execRes.result;
    }
    return;
  }

  await applyMap(nextMap, nextJson);
}

export default commitMapModalMutation;
