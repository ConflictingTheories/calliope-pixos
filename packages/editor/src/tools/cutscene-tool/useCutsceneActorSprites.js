/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useEffect } from 'react';

/**
 * Resolves real sprite artwork + sprite sheet metadata for live cutscene actors
 * so preview slices the exact single facing frame instead of a full spritesheet.
 * @param {Record<string, any>} options
 */
export function useCutsceneActorSprites({
  liveActors,
  liveMapData,
  actorSprites,
  setActorSprites,
  charSpriteMapRef,
  assetLoader,
  resolveEditorAsset,
}) {
  useEffect(() => {
    const actorIds = Object.keys(liveActors || {});
    if (actorIds.length === 0) return undefined;
    let cancelled = false;
    (async () => {
      for (const id of actorIds) {
        if (actorSprites[id] !== undefined) continue;
        const charRef = charSpriteMapRef.current[id.toUpperCase()];
        const mapSpr = (liveMapData?.sprites || []).find(
          s => s?.id === id || s?.name === id || s?.type === id
        );
        const candidate =
          charRef?.sprite || charRef?.portrait || mapSpr?.src || mapSpr?.type || `sprites/${id}`;
        let spriteMeta = null;
        if (typeof assetLoader === 'function' && candidate) {
          const clean = String(candidate).replace(/^\/+/, '');
          const jsonCand = clean.endsWith('.json')
            ? clean
            : clean.startsWith('sprites/')
              ? `${clean}.json`
              : `sprites/${clean}.json`;
          try {
            const jsonUri = await assetLoader(jsonCand);
            if (jsonUri) {
              const res = await fetch(jsonUri);
              const parsedDef = await res.json();
              if (parsedDef && typeof parsedDef === 'object' && parsedDef.src) {
                const imgUrl = await resolveEditorAsset(parsedDef.src, false, {
                  allowPlaceholder: false,
                });
                if (imgUrl) spriteMeta = { url: imgUrl, def: parsedDef };
              }
            }
          } catch {
            /* fall back to direct image lookup */
          }
        }
        if (!spriteMeta) {
          const resolved = await resolveEditorAsset(candidate, false, {
            allowPlaceholder: false,
          });
          if (resolved) spriteMeta = { url: resolved, def: null };
        }
        if (!cancelled) {
          setActorSprites(prev => (prev[id] !== undefined ? prev : { ...prev, [id]: spriteMeta }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [liveActors, liveMapData, actorSprites, setActorSprites, charSpriteMapRef, assetLoader]);
}
