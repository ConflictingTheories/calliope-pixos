/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useState, useEffect, useCallback, useRef } from 'react';
import {
  buildMapSaveDocument,
  createEmptyMapGrid,
  parseIncomingMapContent,
} from '../model/mapDocument.js';
import { useMapHistory } from './useMapHistory.js';
import { useShellSave } from '../../../shared/hooks/useShellSave.js';

/**
 * Owns core Map Editor document state (`map`, `cells`, `heights`, `attributes`,
 * `sprites`, `objects`, `triggers`, `lights`, `animatedTiles`), single-source
 * undo/redo history (`useMapHistory`), incoming content parsing, and shell save.
 *
 * @param {object} options
 */
export function useMapDocumentState({
  content,
  onSave,
  documentPath,
  entryName,
  onRegisterUndoHandler,
  toast,
}) {
  const [map, setMap] = useState(null);
  const [cells, setCells] = useState([]);
  const [heights, setHeights] = useState([]);
  const [attributes, setAttributes] = useState([]);
  const [sprites, setSprites] = useState([]);
  const [objects, setObjects] = useState([]);
  const [triggers, setTriggers] = useState({ selectTrigger: '', scripts: [] });
  const [lights, setLights] = useState([]);
  const [animatedTiles, setAnimatedTiles] = useState([]);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState(null);
  const [newMapWidth, setNewMapWidth] = useState(17);
  const [newMapHeight, setNewMapHeight] = useState(19);
  const mapPathRef = useRef(null);

  const restoreSnapshot = useCallback(state => {
    setCells(state.cells);
    setHeights(state.heights);
    setAttributes(state.attributes);
    if (state.sprites) setSprites(state.sprites);
    if (state.objects) setObjects(state.objects);
    if (state.animatedTiles) setAnimatedTiles(state.animatedTiles);
    if (state.triggers) setTriggers(state.triggers);
    if (state.lights) setLights(state.lights);
  }, []);

  const mapHistory = useMapHistory({ onRestore: restoreSnapshot, onRegisterUndoHandler });

  function pushHistory(newCells, newHeights, newAttributes, extras = {}, options = {}) {
    const snap = {
      cells: newCells === cells ? cells : structuredClone(newCells),
      heights: newHeights === heights ? heights : structuredClone(newHeights),
      attributes: newAttributes === attributes ? attributes : structuredClone(newAttributes),
      sprites: extras.sprites ? structuredClone(extras.sprites) : sprites,
      objects: extras.objects ? structuredClone(extras.objects) : objects,
      animatedTiles: extras.animatedTiles ? structuredClone(extras.animatedTiles) : animatedTiles,
      triggers: extras.triggers ? structuredClone(extras.triggers) : triggers,
      lights: extras.lights ? structuredClone(extras.lights) : lights,
    };
    mapHistory.push(snap, options);
    setDirty(true);
  }

  useEffect(() => {
    if (mapPathRef.current) return;
    mapPathRef.current = documentPath || content?.__path || entryName || null;
  }, [content, entryName, documentPath]);

  useEffect(() => {
    if (!content) return;
    try {
      const parsed = parseIncomingMapContent(content);
      setMap(parsed.parsedMap);
      setCells(parsed.cells);
      setSprites(parsed.sprites);
      setObjects(parsed.objects);
      if (parsed.parsedMap) setTriggers(parsed.triggers);
      setLights(parsed.lights);
      setAnimatedTiles(parsed.animatedTiles);
      if (parsed.parsedCells?.length > 0) {
        setNewMapWidth(parsed.parsedCells[0]?.length || 17);
        setNewMapHeight(parsed.parsedCells.length || 19);
      }
      setHeights(parsed.heights);
      setAttributes(parsed.attributes);
      if (parsed.parsedCells) {
        pushHistory(parsed.parsedCells, parsed.heights, parsed.attributes, {
          sprites: parsed.parsedMap?.sprites ?? [],
          objects: parsed.parsedMap?.objects ?? [],
          animatedTiles: parsed.parsedMap?.animatedTiles ?? [],
          lights: parsed.lights,
          triggers: parsed.triggers,
        });
      }
      setError(null);
      setDirty(false);
    } catch (err) {
      console.error('Failed to parse map data:', err);
      setError('Invalid map JSON');
    }
  }, [content]);

  async function handleSave() {
    const mapData = buildMapSaveDocument(map, {
      cells,
      heights,
      attributes,
      sprites,
      objects,
      lights,
      animatedTiles,
      triggers,
    });
    if (onSave) {
      try {
        await onSave(mapData);
        setDirty(false);
      } catch (err) {
        toast.error(err?.message ? `Save failed: ${err.message}` : 'Save failed', {
          title: 'Map save failed',
        });
      }
    }
  }

  useShellSave(mapPathRef.current || documentPath || entryName || null, handleSave, { dirty });

  const createDefaultGrid = tiles => {
    const g = createEmptyMapGrid(newMapWidth, newMapHeight, Object.keys(tiles || {})[0]);
    setCells(g.cells);
    setHeights(g.heights);
    setAttributes(g.attributes);
    setMap(prev => ({ ...(prev || {}), bounds: [0, 0, g.width, g.height] }));
    pushHistory(g.cells, g.heights, g.attributes);
  };

  return {
    map,
    setMap,
    cells,
    setCells,
    heights,
    setHeights,
    attributes,
    setAttributes,
    sprites,
    setSprites,
    objects,
    setObjects,
    triggers,
    setTriggers,
    lights,
    setLights,
    animatedTiles,
    setAnimatedTiles,
    dirty,
    setDirty,
    error,
    setError,
    newMapWidth,
    setNewMapWidth,
    newMapHeight,
    setNewMapHeight,
    mapHistory,
    pushHistory,
    createDefaultGrid,
  };
}
