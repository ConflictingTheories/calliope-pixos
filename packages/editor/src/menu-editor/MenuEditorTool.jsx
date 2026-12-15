/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – MenuEditorTool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Package-backed menu editor. Documents are JSON files that contain a
 * `menus` object (or a legacy single menu). Save routes through the
 * repository so unsaved-state tracking and the shell Save button work
 * like every other tool.
 */

import MenuEditor from './MenuEditor.jsx';
import { createMigratedTool } from '../shell/migrateTool.jsx';

export const MenuEditorTool = createMigratedTool({
  kind: 'json',
  View: MenuEditor,
  mapProps: ({ documentPath, bus }) => ({
    tabId: documentPath,
    documentPath,
    onRegisterUndoHandler:
      bus && documentPath ? handler => bus.registerUndoHandler(documentPath, handler) : null,
  }),
  commands: [
    {
      id: 'menu-editor.add-menu',
      title: 'Menu Editor: add menu',
      group: 'menu-editor',
      run: () => document.dispatchEvent(new CustomEvent('px:menu-add')),
    },
  ],
});

export default MenuEditorTool;
