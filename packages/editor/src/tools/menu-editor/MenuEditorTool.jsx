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

import { useMemo } from 'react';
import PropTypes from 'prop-types';
import MenuEditor from './MenuEditor.jsx';
import { useRepositoryDocument } from '../../shared/hooks/useRepositoryDocument.js';

const MENU_EDITOR_COMMANDS = [
  {
    id: 'menu-editor.add-menu',
    title: 'Menu Editor: add menu',
    group: 'menu-editor',
    run: () => document.dispatchEvent(new CustomEvent('px:menu-add')),
  },
];

/**
 * Repository-backed Menu Editor tool wrapper.
 * @param {{ documentPath: string, core: object, bytes?: any, text?: string, initialProps?: object }} props
 * @returns {JSX.Element}
 */
export function MenuEditorTool({ documentPath, core, bytes, text, initialProps = {} }) {
  const { content, resolveAsset, handleSave } = useRepositoryDocument({
    documentPath,
    core,
    kind: 'json',
    bytes,
    text,
    commandDefs: MENU_EDITOR_COMMANDS,
  });

  const bus = core?.bus;
  const onRegisterUndoHandler = useMemo(
    () => (bus && documentPath ? handler => bus.registerUndoHandler(documentPath, handler) : null),
    [bus, documentPath]
  );

  return (
    <MenuEditor
      tabId={documentPath}
      documentPath={documentPath}
      onRegisterUndoHandler={onRegisterUndoHandler}
      {...initialProps}
      content={content}
      onSave={initialProps.onSave || handleSave}
      resolveAsset={resolveAsset}
    />
  );
}

MenuEditorTool.propTypes = {
  documentPath: PropTypes.string,
  core: PropTypes.object,
  bytes: PropTypes.any,
  text: PropTypes.string,
  initialProps: PropTypes.object,
};

export default MenuEditorTool;
