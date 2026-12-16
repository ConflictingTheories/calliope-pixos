/*
 * ---------------------------------------------------------------
 *   PixoSpritz – Editor – Tileset Import & Auto-Slice Section
 * ---------------------------------------------------------------
 * Drag-and-drop / file-picker importer for Tiled (.tsx/.tsj),
 * Aseprite (.json), and TexturePacker (.json) atlases, plus a
 * full-sheet auto-slicer.
 */

import { useState } from 'react';
import PropTypes from 'prop-types';
import { Button, Input } from '@pixospritz/ui';
import { importThirdPartyTileset, autoSliceFullSheet } from './tilesetImporters.js';

const SUPPORTED_FORMATS = ['Tiled .tsx', 'Tiled .tsj', 'Aseprite .json', 'TexturePacker .json'];

/**
 * Renders the TilesetImportSection component.
 * @param {{ sheetW: number, sheetH: number, tileSize: number, cols: number, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function TilesetImportSection({
  sheetW,
  sheetH,
  tileSize,
  cols,
  rows,
  textures,
  onApplyImport,
  onApplyAutoSlice,
}) {
  const [slicePrefix, setSlicePrefix] = useState('TILE');
  const [pasteText, setPasteText] = useState('');
  const [status, setStatus] = useState('');
  const [isDragging, setIsDragging] = useState(false);

  const runImportText = (rawText, sourceLabel = 'pasted data') => {
    try {
      const imported = importThirdPartyTileset(rawText);
      const count = Object.keys(imported.textures || {}).length;
      onApplyImport(imported);
      setStatus(`Imported ${count} tiles from ${imported.format} (${sourceLabel}).`);
      setPasteText('');
    } catch (err) {
      setStatus(`Import error: ${err.message}`);
    }
  };

  const handleFile = async file => {
    if (!file) return;
    const text = await file.text();
    runImportText(text, file.name);
  };

  return (
    <>
      <div className="ps-tileset-editor__setup-group">
        <h3>Auto-Slice Full Sheet</h3>
        <p className="ps-tileset-editor__hint">
          Automatically map every unmapped cell across the {cols}×{rows} grid using a consistent
          prefix.
        </p>
        <div className="ps-import-row">
          <Input
            value={slicePrefix}
            onChange={e => setSlicePrefix(e.target.value)}
            placeholder="TILE"
            aria-label="Auto-slice prefix"
          />
          <Button
            size="small"
            variant="secondary"
            onClick={() => {
              const result = autoSliceFullSheet({
                sheetWidth: sheetW,
                sheetHeight: sheetH,
                tileSize,
                prefix: slicePrefix || 'TILE',
                existingTextures: textures,
                skipOccupied: true,
              });
              if (result.added > 0) {
                onApplyAutoSlice(result.textures);
                setStatus(`Auto-sliced ${result.added} new cells (${result.cols}×${result.rows}).`);
              } else {
                setStatus('All cells in the grid are already mapped.');
              }
            }}
          >
            Slice Entire Sheet ({cols * rows} cells)
          </Button>
        </div>
      </div>

      <div className="ps-tileset-editor__setup-group">
        <h3>Import 3rd-Party Tileset</h3>
        <div className="ps-import-formats">
          {SUPPORTED_FORMATS.map(fmt => (
            <span key={fmt} className="ps-tileset-editor__badge">
              {fmt}
            </span>
          ))}
        </div>

        <label
          className={`ps-import-dropzone${isDragging ? ' is-dragging' : ''}`}
          onDragOver={e => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={async e => {
            e.preventDefault();
            setIsDragging(false);
            await handleFile(e.dataTransfer.files?.[0]);
          }}
        >
          <input
            type="file"
            accept=".tsx,.tsj,.json,.xml"
            className="ps-import-dropzone__input"
            aria-label="Upload third-party tileset file"
            onChange={async e => {
              await handleFile(e.target.files?.[0]);
              e.target.value = '';
            }}
          />
          <strong>Drop a .tsx, .tsj, or .json file here</strong>
          <span>
            or click to browse — imports coordinates, terrain flags &amp; frame animations
          </span>
        </label>

        <details className="ps-import-paste">
          <summary>Or paste raw XML / JSON</summary>
          <textarea
            className="ps-input ps-import-paste__area"
            rows={4}
            value={pasteText}
            onChange={e => setPasteText(e.target.value)}
            placeholder="Paste Tiled .tsx / .tsj, Aseprite .json, or TexturePacker .json here…"
            spellCheck={false}
          />
          <Button
            size="small"
            variant="primary"
            disabled={!pasteText.trim()}
            onClick={() => runImportText(pasteText)}
          >
            Import &amp; Merge Tiles
          </Button>
        </details>

        {status && (
          <p className="ps-tileset-editor__notice is-ok" role="status">
            {status}
          </p>
        )}
      </div>
    </>
  );
}

TilesetImportSection.propTypes = {
  sheetW: PropTypes.number.isRequired,
  sheetH: PropTypes.number.isRequired,
  tileSize: PropTypes.number.isRequired,
  cols: PropTypes.number.isRequired,
  rows: PropTypes.number.isRequired,
  textures: PropTypes.object.isRequired,
  onApplyImport: PropTypes.func.isRequired,
  onApplyAutoSlice: PropTypes.func.isRequired,
};

export default TilesetImportSection;
