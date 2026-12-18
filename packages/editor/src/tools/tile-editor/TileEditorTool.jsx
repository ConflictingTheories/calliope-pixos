/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – TileEditorTool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Document access via DocumentRegistry, save via CommandBus,
 * and shell command registration for the tile editor.
 */

import PropTypes from 'prop-types';
import TileEditor from './index.jsx';
import { useRepositoryDocument } from '../../shared/hooks/useRepositoryDocument.js';

const TILE_EDITOR_COMMANDS = [
  {
    id: 'tile-editor.add-tile',
    title: 'Add tile',
    group: 'tile-editor',
    run: () => document.dispatchEvent(new CustomEvent('px:tile-add')),
  },
];

/**
 * Repository-backed Tile Editor tool wrapper.
 * @param {{ documentPath: string, core: object, bytes?: any, text?: string, initialProps?: object }} props
 * @returns {JSX.Element}
 */
export function TileEditorTool({ documentPath, core, bytes, text, initialProps = {} }) {
  const { content, resolveAsset, handleSave } = useRepositoryDocument({
    documentPath,
    core,
    kind: 'json',
    bytes,
    text,
    commandDefs: TILE_EDITOR_COMMANDS,
  });

  return (
    <TileEditor
      tabId={documentPath}
      documentPath={documentPath}
      {...initialProps}
      content={content}
      onSave={initialProps.onSave || handleSave}
      resolveAsset={resolveAsset}
    />
  );
}

TileEditorTool.propTypes = {
  documentPath: PropTypes.string,
  core: PropTypes.object,
  bytes: PropTypes.any,
  text: PropTypes.string,
  initialProps: PropTypes.object,
};

export default TileEditorTool;
