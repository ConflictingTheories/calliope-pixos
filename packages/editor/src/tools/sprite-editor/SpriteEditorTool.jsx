/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – SpriteEditorTool
 * Repository-backed sprite editor tool. Spritesheet lookups resolve
 * through `resolveAsset` and saves execute through `CommandBus`.
 */

import { useMemo } from 'react';
import PropTypes from 'prop-types';
import SpriteEditor from './index.jsx';
import { useRepositoryDocument } from '../../shared/hooks/useRepositoryDocument.js';

/**
 * Encodes binary image bytes as a base64 data URI.
 * @param {Uint8Array|ArrayBuffer} bytes - Raw image bytes.
 * @param {string} mime - MIME type string.
 * @returns {string}
 */
function bytesToDataUri(bytes, mime) {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return `data:${mime};base64,${btoa(binary)}`;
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
        return bytesToDataUri(imgBytes, `image/${ext === 'jpg' ? 'jpeg' : ext}`);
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

SpriteEditorTool.propTypes = {
  documentPath: PropTypes.string,
  core: PropTypes.object,
  bytes: PropTypes.any,
  text: PropTypes.string,
  initialProps: PropTypes.object,
};

export default SpriteEditorTool;
