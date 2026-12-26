import { getTool, resolveToolForFile } from '../toolRegistry.js';
import { getZipEntries } from '../zipHelpers.js';

const MAP_MODE_BY_TOOL = {
  'portal-editor': 'portals',
  'light-editor': 'lights',
  'behavior-editor': 'objects',
  'skybox-editor': 'skybox',
};

/**
 * Handles selecting `portal-editor`, `light-editor`, or `behavior-editor` from the rail:
 * focuses an open map tab and switches mode, opens the initial/first map in that mode,
 * or falls back to the standalone modal when no map exists.
 * @returns {boolean} True when handled.
 */
export function openMapModeRailTool(
  toolId,
  {
    zip,
    manifestData,
    tabsRef,
    setActiveTabId,
    getEntryFullPath,
    openFileRef,
    pendingMapModeRef,
    modals,
  }
) {
  const targetMode = MAP_MODE_BY_TOOL[toolId];
  if (!targetMode) return false;

  const mapTab = tabsRef.current.find(tab => {
    try {
      return resolveToolForFile(tab.id)?.id === 'map-editor';
    } catch {
      return false;
    }
  });
  if (mapTab) {
    setActiveTabId(mapTab.id);
    setTimeout(() => {
      document.dispatchEvent(new CustomEvent('px:map-mode', { detail: { mode: targetMode } }));
    }, 0);
    return true;
  }

  if (zip) {
    const mapTool = getTool('map-editor');
    const candidates = getZipEntries(zip)
      .filter(e => !e.directory)
      .map(e => ({
        entry: e,
        path: (e.fullName || getEntryFullPath(e) || e.name).toLowerCase(),
      }))
      .filter(c => mapTool?.matches?.(c.path));
    if (candidates.length > 0 && openFileRef.current) {
      const initialZone = manifestData?.initialZones?.[0]?.toLowerCase();
      const chosen =
        (initialZone && candidates.find(c => c.path === `maps/${initialZone}/map.json`)) ||
        candidates.find(c => c.path.endsWith('/map.json')) ||
        candidates[0];
      pendingMapModeRef.current = targetMode;
      openFileRef.current(chosen.entry);
      return true;
    }
  }

  if (toolId === 'skybox-editor') return false;
  if (toolId === 'portal-editor') modals.setPortalEditorOpen(true);
  else if (toolId === 'light-editor') modals.setLightEditorOpen(true);
  else modals.setBehaviorEditorOpen(true);
  return true;
}

const TEMPLATE_BY_TOOL = {
  'map-editor': 'map',
  'sprite-editor': 'sprite',
  'tileset-editor': 'tileset',
  'tile-editor': 'tileset',
  'script-editor': 'pxs',
};

/**
 * Handles the fallback prompt when no existing asset matches a selected rail tool.
 */
export function notifyMissingRailToolAsset({ toolId, zip, skipCreatePrompt, modals, toast }) {
  if (zip) {
    const templateId = TEMPLATE_BY_TOOL[toolId];
    if (!skipCreatePrompt && templateId) {
      toast.info('No matching asset found in this package — create or import one.');
      modals.setNewFileInitialTemplate?.(templateId);
      modals.setNewFileDialogOpen(true);
    } else {
      toast.info('No matching asset open for this workspace yet.');
    }
  } else {
    toast.info('Open or create a package first to edit project assets.');
  }
}
