/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * Monaco Editor Worker Configuration
 * Configures Monaco Editor web workers for Vite builds.
 * This must be imported before any Monaco Editor usage.
 */

import * as monaco from 'monaco-editor';
import editorWorker from 'monaco-editor/esm/vs/editor/editor.worker?worker';
import jsonWorker from 'monaco-editor/esm/vs/language/json/json.worker?worker';

// Configure Monaco to use only the bundled workers PixoSpritz actually needs
// (generic editor for .pxs/.pxc/.pxsl/txt and JSON for manifests/maps/data).
// Omitting unused CSS, HTML, and TypeScript workers keeps the build and PWA
// precache several megabytes lighter.
self.MonacoEnvironment = {
  /**
   * Gets worker.
   * @param {*} _ - Input parameter.
   * @param {string} label - Label.
   * @returns {jsonWorker|editorWorker}
   */
  getWorker(_, label) {
    if (label === 'json') {
      return new jsonWorker();
    }
    return new editorWorker();
  },
};

export { monaco };
