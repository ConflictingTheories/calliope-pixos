/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

/**
 * PixoSpritz – Editor – ScriptEditorTool
 * Repository-backed script editor tool. Validates via DocumentRegistry
 * (kind 'script') and saves through CommandBus.
 */

import { useMemo } from 'react';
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

  const onRegisterUndoHandler = useMemo(
    () =>
      core?.bus?.registerUndoHandler && documentPath
        ? handler => core.bus.registerUndoHandler(documentPath, handler)
        : null,
    [core, documentPath]
  );

  return (
    <ScriptEditor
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

ScriptEditorTool.propTypes = {
  documentPath: PropTypes.string,
  core: PropTypes.object,
  bytes: PropTypes.any,
  text: PropTypes.string,
  initialProps: PropTypes.object,
};

export default ScriptEditorTool;
