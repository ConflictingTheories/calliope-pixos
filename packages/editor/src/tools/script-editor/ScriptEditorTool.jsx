/*
 * ---------------------------------------------------------------
 *           PixoSpritz – Editor – ScriptEditorTool
 * ---------------------------------------------------------------
 * Copyright (c) 2022-2025  Kyle Derby MacInnis
 *
 * Repository-backed script editor tool. Validates via DocumentRegistry
 * (kind 'script') and saves through CommandBus.
 */

import PropTypes from 'prop-types';
import ScriptEditor from './index.jsx';
import { useRepositoryDocument } from '../../shared/hooks/useRepositoryDocument.js';

/**
 * Repository-backed Script Editor tool wrapper.
 * @param {{ documentPath: string, core: object, bytes?: any, text?: string, initialProps?: object }} props
 * @returns {JSX.Element}
 */
export function ScriptEditorTool({ documentPath, core, bytes, text, initialProps = {} }) {
  const { content, resolveAsset, handleSave } = useRepositoryDocument({
    documentPath,
    core,
    kind: 'script',
    bytes,
    text,
  });

  return (
    <ScriptEditor
      tabId={documentPath}
      {...initialProps}
      content={content}
      onSave={initialProps.onSave || handleSave}
      resolveAsset={resolveAsset}
    />
  );
}

ScriptEditorTool.propTypes = {
  documentPath: PropTypes.string,
  core: PropTypes.object,
  bytes: PropTypes.any,
  text: PropTypes.string,
  initialProps: PropTypes.object,
};

export default ScriptEditorTool;
