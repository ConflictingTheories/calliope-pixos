/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – SpriteEditorTool
 * Repository-backed sprite editor tool. Spritesheet lookups resolve
 * through `resolveAsset` and saves execute through `CommandBus`.
 */

import { useEffect, useMemo, useRef } from 'react';
import SpriteEditor from './index.jsx';
import { useRepositoryDocument } from '../../shared/hooks/useRepositoryDocument.js';

/**
 * Encodes binary image bytes as a base64 data URI using chunked conversion.
 * @param {Uint8Array|ArrayBuffer} bytes - Raw image bytes.
 * @param {string} mime - MIME type string.
 * @returns {string}
 */
function bytesToDataUri(bytes, mime) {
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const chunk = 0x8000;
  const parts = [];
  for (let i = 0; i < arr.length; i += chunk) {
    parts.push(String.fromCharCode.apply(null, arr.subarray(i, i + chunk)));
  }
  return `data:${mime};base64,${btoa(parts.join(''))}`;
}

/**
 * Repository-backed Sprite Editor tool wrapper.
 * @param {{ documentPath: string, core: object, bytes?: any, text?: string, initialProps?: object }} props
 * @returns {JSX.Element}
 */
export function SpriteEditorTool({ documentPath, core, bytes, text, initialProps = {} }) {
  const { content, resolveAsset, handleSave } = useRepositoryDocument({
    documentPath,
    core,
    kind: 'json',
    bytes,
    text,
  });

  const blobUrlBySrcRef = useRef(new Map());
  useEffect(() => {
    const urls = blobUrlBySrcRef.current;
    return () => {
      if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
        for (const u of urls.values()) {
          try {
            URL.revokeObjectURL(u);
          } catch {
            /* ignore */
          }
        }
      }
      urls.clear();
    };
  }, [documentPath]);

  const assetHelpers = useMemo(
    () => ({
      listPackageImages: async () => {
        const entries = await resolveAsset.list('');
        return entries.filter(p => /\.(png|jpe?g|gif|bmp|webp)$/i.test(p)).sort();
      },
      resolveSpriteImage: async src => {
        const entries = await resolveAsset.list('');
        const clean = String(src || '').replace(/^\/+/, '');
        const match =
          entries.find(e => e === clean) ||
          entries.find(e => e.endsWith('/' + clean)) ||
          entries.find(e => e.split('/').pop() === clean.split('/').pop());
        if (!match) throw new Error(`Spritesheet image not found: ${src}`);
        const imgBytes = await resolveAsset.read(match);
        const ext = match.split('.').pop().toLowerCase();
        const mime = `image/${ext === 'jpg' ? 'jpeg' : ext}`;
        if (
          typeof URL !== 'undefined' &&
          typeof URL.createObjectURL === 'function' &&
          typeof Blob !== 'undefined'
        ) {
          const prev = blobUrlBySrcRef.current.get(match);
          if (prev) {
            try {
              URL.revokeObjectURL(prev);
            } catch {
              /* ignore */
            }
          }
          const url = URL.createObjectURL(new Blob([imgBytes], { type: mime }));
          blobUrlBySrcRef.current.set(match, url);
          return url;
        }
        return bytesToDataUri(imgBytes, mime);
      },
    }),
    [resolveAsset]
  );

  const onRegisterUndoHandler = useMemo(
    () =>
      core?.bus?.registerUndoHandler && documentPath
        ? handler => core.bus.registerUndoHandler(documentPath, handler)
        : null,
    [core, documentPath]
  );

  return (
    <SpriteEditor
      tabId={documentPath}
      documentPath={documentPath}
      toDataUri={bytesToDataUri}
      onRegisterUndoHandler={onRegisterUndoHandler}
      {...assetHelpers}
      {...initialProps}
      content={content}
      onSave={initialProps.onSave || handleSave}
      resolveAsset={resolveAsset}
    />
  );
}

export default SpriteEditorTool;
