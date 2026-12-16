/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – SpriteEditorTool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * (P3-10) Sprite editor migrated onto the new core.  The legacy
 * `zip` / `getData` props are gone; spritesheet lookup goes
 * through the repository-backed resolveAsset.  Save routes
 * through the command bus (undoable).
 */

import SpriteEditor from './index.jsx';
import { createMigratedTool } from '../shell/migrateTool.jsx';

/**
 * Handles bytes to data uri.
 * @param {Uint8Array|ArrayBuffer} bytes - Bytes.
 * @param {*} mime - Mime.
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

export const SpriteEditorTool = createMigratedTool({
  kind: 'json',
  View: SpriteEditor,
  commands: [],
  mapProps: ({ resolveAsset, documentPath }) => ({
    tabId: documentPath,
    documentPath,
    toDataUri: bytesToDataUri,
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
      const bytes = await resolveAsset.read(match);
      const ext = match.split('.').pop().toLowerCase();
      return bytesToDataUri(bytes, `image/${ext === 'jpg' ? 'jpeg' : ext}`);
    },
  }),
});

export default SpriteEditorTool;
