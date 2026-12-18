/*                                                 *\
** ----------------------------------------------- **
**          Calliope - Pixos Game Engine           **
** ----------------------------------------------- **
**  Copyright (c) 2020-2026 - Kyle Derby MacInnis  **
**                                                 **
** PixoSpritz Dual License - see LICENSE.          **
** Free for education, non-commercial use, and     **
** individual non-profit artists (CC-BY-NC-SA-4.0) **
** Commercial use requires a purchased license.    **
** ----------------------------------------------- **
\*                                                 */

import { useEffect, useState } from 'react';
import PropTypes from 'prop-types';
import { Upload, CheckCircle2, AlertTriangle } from 'lucide-react';
import { Button, Modal } from '@pixospritz/ui';
import { importTiledMap } from '../core/importers/tiledImporter.js';
import { importLdtkProject } from '../core/importers/ldtkImporter.js';
import { importAsepriteSprite } from '../core/importers/asepriteImporter.js';
import { inspectGltfModel } from '../core/importers/gltfImporter.js';
import PackImportPanel from './PackImportPanel.jsx';

/**
 * First-Class External Asset Importer Dialog (M2-08).
 * Supports PixoPack (.pxpack), Tiled (.tmj/.json + .tsx), LDtk (.ldtk), Aseprite (.json + PNG sheet),
 * and glTF 2.0 (.gltf/.glb + external .bin/textures).
 * @param {{ open: boolean, onClose: Function, onWriteFiles: Function, onManifestPatch: Function, [key: string]: any }} props - Component props.
 * @returns {JSX.Element|null}
 */
export default function AssetImportDialog({
  open,
  onClose,
  onWriteFiles,
  onManifestPatch,
  onOpenAsset,
  hasProject = true,
  existingPaths = [],
  initialFormat = 'pack',
  initialPack = null,
}) {
  const [format, setFormat] = useState(initialFormat || 'pack'); // pack | tiled | ldtk | aseprite | gltf
  useEffect(() => {
    if (open && initialFormat) setFormat(initialFormat);
  }, [open, initialFormat]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState(null);
  const [error, setError] = useState(null);

  const handleFilesSelected = async event => {
    const fileList = Array.from(event.target.files || []);
    event.target.value = '';
    if (!fileList.length) return;
    setBusy(true);
    setError(null);
    setStatus(null);

    try {
      const filesToWrite = {};
      let manifestUpdates = null;
      let openTarget = null;
      let summaryText = '';

      if (format === 'tiled') {
        const tmjFile = fileList.find(f => /\.(tmj|json)$/i.test(f.name));
        if (!tmjFile) throw new Error('Select a Tiled .tmj or .json map file.');
        const tsxFiles = {};
        for (const f of fileList.filter(x => /\.tsx$/i.test(x.name))) {
          tsxFiles[f.name] = await f.text();
        }
        const res = importTiledMap(await tmjFile.text(), {
          mapId: tmjFile.name,
          tsxFiles,
        });
        Object.assign(filesToWrite, res.files);
        for (const img of fileList.filter(x => /\.(png|jpe?g|webp)$/i.test(x.name))) {
          filesToWrite[`textures/${img.name}`] = img;
        }
        manifestUpdates = prev => ({
          maps: Array.from(new Set([...(prev?.maps || []), res.mapId])),
          tilesets: Array.from(new Set([...(prev?.tilesets || []), res.tilesetId])),
        });
        openTarget = `maps/${res.mapId}/map.json`;
        summaryText = `Imported Tiled map "${res.mapId}" (${res.summary.width}×${res.summary.height}, ${res.summary.uniqueTiles} tiles, ${res.summary.sprites} entities, ${res.summary.portals} portals).`;
      } else if (format === 'ldtk') {
        const ldtkFile = fileList.find(f => /\.(ldtk|json)$/i.test(f.name));
        if (!ldtkFile) throw new Error('Select an LDtk .ldtk project file.');
        const res = importLdtkProject(await ldtkFile.text());
        Object.assign(filesToWrite, res.files);
        for (const img of fileList.filter(x => /\.(png|jpe?g|webp)$/i.test(x.name))) {
          filesToWrite[`textures/${img.name}`] = img;
        }
        manifestUpdates = prev => ({
          maps: Array.from(new Set([...(prev?.maps || []), ...res.mapIds])),
          tilesets: Array.from(new Set([...(prev?.tilesets || []), ...res.tilesetIds])),
        });
        openTarget = res.mapIds[0] ? `maps/${res.mapIds[0]}/map.json` : null;
        summaryText = `Imported LDtk project (${res.summary.levels} levels, ${res.summary.tilesets} tilesets, ${res.summary.sprites} entities).`;
      } else if (format === 'aseprite') {
        const jsonFile = fileList.find(f => /\.json$/i.test(f.name));
        if (!jsonFile) throw new Error('Select an Aseprite JSON metadata export.');
        const sheetImg = fileList.find(f => /\.(png|gif|webp)$/i.test(f.name));
        const res = importAsepriteSprite(await jsonFile.text(), {
          ...(sheetImg ? { texturePath: `textures/sprites/${sheetImg.name}` } : {}),
        });
        Object.assign(filesToWrite, res.files);
        if (sheetImg) {
          filesToWrite[`textures/sprites/${sheetImg.name}`] = sheetImg;
        }
        manifestUpdates = prev => ({
          sprites: Array.from(new Set([...(prev?.sprites || []), res.spriteId])),
        });
        openTarget = `sprites/${res.spriteId}.json`;
        summaryText = `Imported Aseprite sprite "${res.spriteId}" (${res.summary.frameCount} frames, animations: ${res.summary.animations.join(', ')}).`;
      } else if (format === 'gltf') {
        const modelFile = fileList.find(f => /\.(glb|gltf)$/i.test(f.name));
        if (!modelFile) throw new Error('Select a .glb or .gltf 2.0 model file.');
        const buf = await modelFile.arrayBuffer();
        const info = inspectGltfModel(modelFile.name, new Uint8Array(buf));
        filesToWrite[info.targetPath] = modelFile;
        for (const extra of fileList) {
          if (extra === modelFile) continue;
          if (/\.bin$/i.test(extra.name)) {
            filesToWrite[`models/${extra.name}`] = extra;
          } else if (/\.(png|jpe?g|webp)$/i.test(extra.name)) {
            filesToWrite[`models/Textures/${extra.name}`] = extra;
          }
        }
        openTarget = info.targetPath;
        summaryText = `Imported glTF 2.0 model "${info.modelId}" (${info.meshCount} mesh(es), ${info.materials.length} PBR material(s), ${info.animations.length} animation clip(s)${info.isSkinned ? ', skinned' : ''}).`;
      }

      if (onWriteFiles) {
        await onWriteFiles(filesToWrite);
      }
      if (manifestUpdates && onManifestPatch) {
        await onManifestPatch(manifestUpdates);
      }
      setStatus({ text: summaryText, openTarget });
    } catch (err) {
      setError(err?.message || String(err));
    } finally {
      setBusy(false);
    }
  };

  const acceptMap = {
    tiled: '.tmj,.json,.tsx,.png,.jpg,.jpeg,.webp',
    ldtk: '.ldtk,.json,.png,.jpg,.jpeg,.webp',
    aseprite: '.json,.png,.gif,.webp',
    gltf: '.glb,.gltf,.bin,.png,.jpg,.jpeg,.webp',
  };

  if (!open) return null;

  return (
    <Modal
      title="Import Standard Game Assets"
      onClose={onClose}
      modalStyle={{ width: 'min(100%, 560px)' }}
      footer={
        <Button variant="ghost" onClick={onClose}>
          Close
        </Button>
      }
    >
      <div style={{ display: 'flex', gap: 6, marginBottom: 14, flexWrap: 'wrap' }}>
        {[
          ['pack', 'Asset Pack (.pxpack)'],
          ['tiled', 'Tiled (.tmj / .tsx)'],
          ['ldtk', 'LDtk (.ldtk)'],
          ['aseprite', 'Aseprite (JSON + PNG)'],
          ['gltf', 'glTF 2.0 (.glb / .gltf)'],
        ].map(([id, label]) => (
          <Button
            key={id}
            size="small"
            variant={format === id ? 'primary' : 'secondary'}
            onClick={() => {
              setFormat(id);
              setError(null);
              setStatus(null);
            }}
          >
            {label}
          </Button>
        ))}
      </div>

      {format === 'pack' && (
        <PackImportPanel
          hasProject={hasProject}
          existingPaths={existingPaths}
          initialPack={initialPack}
          onWriteFiles={onWriteFiles}
          onManifestPatch={onManifestPatch}
        />
      )}

      <p
        style={{
          fontSize: 12,
          color: 'var(--color-text-secondary)',
          marginBottom: 12,
          display: format === 'pack' ? 'none' : undefined,
        }}
      >
        {format === 'tiled' &&
          'Select a Tiled .tmj/.json map (and optional .tsx tileset + PNG atlas) to convert tile layers, elevation, portals, and entities into a native PixoSpritz map.'}
        {format === 'ldtk' &&
          'Select an LDtk .ldtk project (plus tileset PNGs) to import every level, IntGrid elevation, entities, and tilesets.'}
        {format === 'aseprite' &&
          'Select an Aseprite JSON export (Hash or Array format) alongside its PNG sprite sheet to preserve frameTags as named PixoSpritz animations.'}
        {format === 'gltf' &&
          'Select a glTF 2.0 .glb or .gltf model (plus optional .bin and PBR textures) to validate materials/skins/animations and add it to models/.'}
      </p>

      <label
        hidden={format === 'pack'}
        style={{
          display: format === 'pack' ? 'none' : 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          padding: '24px 16px',
          borderRadius: 8,
          border: '2px dashed var(--color-border-strong, #334155)',
          background: 'var(--color-bg-base, #0e1118)',
          cursor: busy ? 'wait' : 'pointer',
        }}
      >
        <Upload size={20} />
        <span style={{ fontSize: 13, fontWeight: 600 }}>
          {busy ? 'Importing…' : `Choose ${format.toUpperCase()} file(s)`}
        </span>
        <span style={{ fontSize: 11, color: 'var(--color-text-tertiary)' }}>
          Accepts: {acceptMap[format]}
        </span>
        <input
          type="file"
          multiple
          accept={acceptMap[format]}
          hidden
          disabled={busy}
          onChange={handleFilesSelected}
        />
      </label>

      {error && (
        <div
          style={{
            marginTop: 12,
            padding: '8px 10px',
            borderRadius: 6,
            background: 'rgba(248, 81, 73, 0.12)',
            border: '1px solid rgba(248, 81, 73, 0.45)',
            color: '#ff7b72',
            fontSize: 12,
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <AlertTriangle size={14} />
          <span>{error}</span>
        </div>
      )}

      {status && (
        <div
          style={{
            marginTop: 12,
            padding: '10px 12px',
            borderRadius: 6,
            background: 'rgba(63, 185, 80, 0.12)',
            border: '1px solid rgba(63, 185, 80, 0.45)',
            color: '#3fb950',
            fontSize: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
          }}
        >
          <div className="ps-row">
            <CheckCircle2 size={14} />
            <span>{status.text}</span>
          </div>
          {status.openTarget && onOpenAsset && (
            <div>
              <Button
                size="small"
                variant="primary"
                onClick={() => {
                  onOpenAsset(status.openTarget);
                  onClose?.();
                }}
              >
                Open {status.openTarget}
              </Button>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

AssetImportDialog.propTypes = {
  open: PropTypes.bool,
  onClose: PropTypes.func,
  onWriteFiles: PropTypes.func,
  onManifestPatch: PropTypes.func,
  onOpenAsset: PropTypes.func,
  hasProject: PropTypes.bool,
  existingPaths: PropTypes.arrayOf(PropTypes.string),
  initialFormat: PropTypes.string,
  initialPack: PropTypes.object,
};
