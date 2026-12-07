/*
 * ---------------------------------------------------------------
 *         PixoSpritz – Editor – 3D-to-HD-2D Sprite Baker
 * ---------------------------------------------------------------
 * Brings the Blender `RPG Maker Character-Pixeled.blend` workflow
 * directly into the PixoSpritz Editor IDE with a 100% offline
 * WebGL2 GLB / GLTF 2.0 renderer (no external <model-viewer> CDN):
 *  - Tab 1: In-Browser 3D Bake (load any .glb / .gltf + optional
 *    external colormap texture, pick size 32px..256px, 4/8 dirs,
 *    N frames per clip, pixelate + cel-quantize + 1px dark outline
 *    + ground shadow, bake & import directly into active .pxz with
 *    canonical action animation links & PixoScript declarations)
 *  - Tab 2: Blender Pipeline (.blend / .fbx headless CLI generator)
 *  - Tab 3: Import Baked Pair (drop PNG + JSON from Blender)
 */

/* eslint-disable no-unused-vars */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import PropTypes from 'prop-types';
import {
  Camera,
  CheckCircle2,
  Copy,
  Download,
  Film,
  FolderUp,
  Image as ImageIcon,
  Layers,
  Pause,
  Play,
  Sparkles,
  Terminal,
  Upload,
} from 'lucide-react';
import { Button, Input, InputNumber } from '../ui';
import { useToast } from '../shared/components/Toast.jsx';
import { createGltfWebGLViewer, parseGltfAsset } from './gltfWebGLRenderer.js';
import {
  BAKER_SIZE_PRESETS,
  bakeFromGltfViewer,
  buildBakedSpriteDefinition,
  buildBlenderCommand,
  buildSpritePixoscriptDeclaration,
  getDirectionList,
  mapClipToCanonicalAction,
  sanitizeSpriteId,
  selectCoreRpgClips,
} from './spriteBakerEngine.js';
import './SpriteBaker.css';

function canvasToBlob(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error('Failed to encode PNG sprite sheet'));
    }, 'image/png');
  });
}

export default function SpriteBaker({
  initialModelUrl = null,
  initialModelName = '',
  hasPackage = false,
  onImportBakedSprite = null,
}) {
  const toast = useToast();
  const [activeTab, setActiveTab] = useState('browser'); // 'browser' | 'blender' | 'import'

  // Model source state
  const [modelName, setModelName] = useState(initialModelName || '');
  const [spriteId, setSpriteId] = useState(() => sanitizeSpriteId(initialModelName || 'hero_3d'));
  const [parsedAsset, setParsedAsset] = useState(null);
  const [attachedTextures, setAttachedTextures] = useState([]);
  const [loadError, setLoadError] = useState('');

  const canvasRef = useRef(null);
  const viewerRef = useRef(null);
  const modelFileRef = useRef(null);
  const textureFileRef = useRef(null);
  const importPngRef = useRef(null);
  const importJsonRef = useRef(null);

  // Clips discovered on the loaded GLB/GLTF
  const [availableClips, setAvailableClips] = useState([]);
  const [selectedClips, setSelectedClips] = useState([]);
  const [previewClip, setPreviewClip] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(true);

  // Bake parameters
  const [cellWidth, setCellWidth] = useState(96);
  const [cellHeight, setCellHeight] = useState(128);
  const [dirCount, setDirCount] = useState(8);
  const [framesPerClip, setFramesPerClip] = useState(4);
  const [fps, setFps] = useState(8);
  const [pitchDeg, setPitchDeg] = useState(25);
  const [pixelate, setPixelate] = useState(true);
  const [outline, setOutline] = useState(true);
  const [groundShadow, setGroundShadow] = useState(true);
  const [posterizeLevels, setPosterizeLevels] = useState(12);

  // Blender CLI helper fields
  const [blendFile, setBlendFile] = useState('character.blend');
  const [blenderActions, setBlenderActions] = useState('Idle,Walk,Attack');
  const [blenderOutDir, setBlenderOutDir] = useState('./baked_sprites');

  // Baked output state
  const [baking, setBaking] = useState(false);
  const [progress, setProgress] = useState(null);
  const [bakedCanvas, setBakedCanvas] = useState(null);
  const [bakedDataUrl, setBakedDataUrl] = useState('');
  const [bakedJson, setBakedJson] = useState(null);

  // Import-pair tab state
  const [importPngFile, setImportPngFile] = useState(null);
  const [importJsonFile, setImportJsonFile] = useState(null);

  // Load initialModelUrl (from package ModelPreview "Bake to Sprite")
  useEffect(() => {
    if (!initialModelUrl) return undefined;
    let cancelled = false;
    (async () => {
      try {
        setLoadError('');
        let source = initialModelUrl;
        if (initialModelUrl.startsWith('blob:') || initialModelUrl.startsWith('http')) {
          const res = await fetch(initialModelUrl);
          source = await res.arrayBuffer();
        }
        const asset = parseGltfAsset(source);
        if (cancelled) return;
        setParsedAsset(asset);
        if (initialModelName) {
          setModelName(initialModelName);
          setSpriteId(sanitizeSpriteId(initialModelName));
        }
        const clips = asset.animations.map(a => a.name);
        setAvailableClips(clips);
        const core = selectCoreRpgClips(clips, 6);
        setSelectedClips(core);
        setPreviewClip(core[0] || clips[0] || '');
      } catch (err) {
        if (!cancelled) setLoadError(err?.message || 'Failed to parse 3D model');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialModelUrl, initialModelName]);

  // Mount & drive our self-contained offline WebGL2 viewer whenever parsedAsset changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !parsedAsset || activeTab !== 'browser') return undefined;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const w = Math.max(240, Math.round((rect.width || 480) * dpr));
      const h = Math.max(240, Math.round((rect.height || 340) * dpr));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    };
    resize();

    let viewer;
    try {
      viewer = createGltfWebGLViewer(canvas, parsedAsset, {
        yawDeg: 0,
        pitchDeg,
        initialClip: previewClip,
      });
      viewerRef.current = viewer;
      setLoadError('');
      viewer.renderFrame({ transparent: false });
    } catch (err) {
      setLoadError(err?.message || 'WebGL renderer initialization failed');
      return undefined;
    }

    const onResize = () => {
      resize();
      viewer.renderFrame({ transparent: false });
    };
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
      viewer.dispose();
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedAsset, activeTab]);

  // Sync camera pitch with live viewer
  useEffect(() => {
    const v = viewerRef.current;
    if (!v || baking) return;
    const { yawDeg, distanceScale } = v.getOrbit();
    v.setOrbit(yawDeg, Number(pitchDeg ?? 25), distanceScale);
    v.renderFrame({ transparent: false });
  }, [pitchDeg, baking]);

  // Live animation loop for interactive 3D preview
  useEffect(() => {
    const v = viewerRef.current;
    if (!v || !parsedAsset || baking) return undefined;
    v.setClip(previewClip || '');
    if (!previewPlaying || !previewClip) {
      v.renderFrame({ transparent: false });
      return undefined;
    }
    let rafId = 0;
    let start = performance.now();
    const tick = now => {
      const elapsed = (now - start) / 1000;
      v.setTime(elapsed);
      v.renderFrame({ transparent: false });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [parsedAsset, previewClip, previewPlaying, baking]);

  const handleLoadModelFiles = useCallback(
    async fileList => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      const modelFile = files.find(f => /\.(glb|gltf)$/i.test(f.name));
      const imageFiles = files.filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f.name));

      if (modelFile) {
        try {
          setLoadError('');
          const buf = await modelFile.arrayBuffer();
          const asset = parseGltfAsset(buf);
          setParsedAsset(asset);
          setModelName(modelFile.name);
          setSpriteId(sanitizeSpriteId(modelFile.name));
          setAttachedTextures([]);
          setBakedCanvas(null);
          setBakedDataUrl('');
          setBakedJson(null);

          const clips = asset.animations.map(a => a.name);
          setAvailableClips(clips);
          const core = selectCoreRpgClips(clips, 6);
          setSelectedClips(core);
          setPreviewClip(core[0] || clips[0] || '');

          toast.success(
            `Loaded ${modelFile.name} (${clips.length} animations, auto-selected ${core.length} RPG clips)`
          );

          // If user also dropped/selected companion textures alongside the GLB, bind them after viewer mounts
          if (imageFiles.length > 0) {
            setTimeout(async () => {
              const v = viewerRef.current;
              if (!v) return;
              const boundNames = [];
              for (const imgFile of imageFiles) {
                await v.attachExternalTexture(imgFile, imgFile.name);
                boundNames.push(imgFile.name);
              }
              setAttachedTextures(boundNames);
              toast.info(`Attached companion texture: ${boundNames.join(', ')}`);
            }, 60);
          }
        } catch (err) {
          setLoadError(err?.message || 'Failed to parse 3D model');
          toast.error(`Could not load ${modelFile.name}: ${err?.message || err}`);
        }
      } else if (imageFiles.length > 0 && viewerRef.current) {
        for (const imgFile of imageFiles) {
          await viewerRef.current.attachExternalTexture(imgFile, imgFile.name);
        }
        setAttachedTextures(prev => Array.from(new Set([...prev, ...imageFiles.map(f => f.name)])));
        toast.success(`Attached texture: ${imageFiles.map(f => f.name).join(', ')}`);
      }
    },
    [toast]
  );

  const handleAttachTexture = useCallback(
    async file => {
      if (!file || !viewerRef.current) return;
      try {
        await viewerRef.current.attachExternalTexture(file, file.name);
        setAttachedTextures(prev => Array.from(new Set([...prev, file.name])));
        toast.success(`Applied texture ${file.name}`);
      } catch (err) {
        toast.error(`Texture load failed: ${err?.message || err}`);
      }
    },
    [toast]
  );

  const toggleClip = useCallback(clipName => {
    setSelectedClips(prev =>
      prev.includes(clipName) ? prev.filter(c => c !== clipName) : [...prev, clipName]
    );
  }, []);

  const activeClipSpecs = useMemo(() => {
    if (selectedClips.length > 0) {
      return selectedClips.map(name => ({
        name,
        frameCount: framesPerClip,
        fps,
      }));
    }
    return [{ name: 'idle', frameCount: framesPerClip, fps, loop: true }];
  }, [selectedClips, framesPerClip, fps]);

  const sheetSummary = useMemo(() => {
    const dirs = getDirectionList(dirCount);
    const totalCols = activeClipSpecs.reduce((s, c) => s + c.frameCount, 0);
    return {
      dirs: dirs.length,
      cols: totalCols,
      width: totalCols * cellWidth,
      height: dirs.length * cellHeight,
      totalFrames: totalCols * dirs.length,
    };
  }, [activeClipSpecs, cellHeight, cellWidth, dirCount]);

  const blenderCmd = useMemo(
    () =>
      buildBlenderCommand({
        blendFile,
        spriteId,
        cellWidth,
        cellHeight,
        dirCount,
        framesPerClip,
        actions: blenderActions
          .split(',')
          .map(s => s.trim())
          .filter(Boolean),
        pitchDeg,
        fps,
        pixelate,
        outline,
        posterizeLevels,
        outDir: blenderOutDir,
      }),
    [
      blendFile,
      blenderActions,
      blenderOutDir,
      cellHeight,
      cellWidth,
      dirCount,
      fps,
      framesPerClip,
      outline,
      pitchDeg,
      pixelate,
      posterizeLevels,
      spriteId,
    ]
  );

  const handleBake = useCallback(async () => {
    if (!parsedAsset || !viewerRef.current) {
      toast.warning('Load a .glb or .gltf 3D character model first.');
      return;
    }
    setBaking(true);
    setProgress({ step: 0, total: sheetSummary.totalFrames, dir: 'S', clip: '' });
    try {
      const clipsForCapture =
        selectedClips.length > 0
          ? selectedClips.map(name => ({ name, frameCount: framesPerClip, fps }))
          : [{ name: '', frameCount: framesPerClip, fps }];

      const canvas = await bakeFromGltfViewer(viewerRef.current, {
        cellWidth,
        cellHeight,
        dirCount,
        clips: clipsForCapture,
        pitchDeg,
        filterOpts: {
          pixelate,
          outline,
          groundShadow,
          posterizeLevels,
        },
        onProgress: setProgress,
      });

      const def = buildBakedSpriteDefinition({
        spriteId,
        cellWidth,
        cellHeight,
        dirCount,
        clips: activeClipSpecs,
        sourceModel: modelName || null,
      });

      setBakedCanvas(canvas);
      setBakedDataUrl(canvas.toDataURL('image/png'));
      setBakedJson(def);
      const linkedActions = Object.keys(def.actions || {});
      toast.success(
        `Baked ${sheetSummary.totalFrames} frames (${canvas.width}×${canvas.height}px) · linked actions: ${linkedActions.join(', ') || 'idle'}`
      );
    } catch (err) {
      toast.error(`Bake failed: ${err?.message || err}`);
    } finally {
      setBaking(false);
      setProgress(null);
    }
  }, [
    activeClipSpecs,
    cellHeight,
    cellWidth,
    dirCount,
    fps,
    framesPerClip,
    groundShadow,
    modelName,
    outline,
    parsedAsset,
    pitchDeg,
    pixelate,
    posterizeLevels,
    selectedClips,
    sheetSummary.totalFrames,
    spriteId,
    toast,
  ]);

  const handleImportToPackage = useCallback(async () => {
    if (!bakedCanvas || !bakedJson) {
      toast.warning('Bake a sprite sheet first.');
      return;
    }
    if (!onImportBakedSprite) {
      toast.warning('Open or create a .pxz package first to import directly.');
      return;
    }
    try {
      const id = sanitizeSpriteId(spriteId);
      const pngBlob = await canvasToBlob(bakedCanvas);
      const pixoscriptDecl = buildSpritePixoscriptDeclaration(id, bakedJson);
      await onImportBakedSprite({
        spriteId: id,
        pngBlob,
        spriteJson: bakedJson,
        pixoscriptDecl,
      });
    } catch (err) {
      toast.error(`Import failed: ${err?.message || err}`);
    }
  }, [bakedCanvas, bakedJson, onImportBakedSprite, spriteId, toast]);

  const handleDownloadOutputs = useCallback(async () => {
    if (!bakedCanvas || !bakedJson) return;
    const id = sanitizeSpriteId(spriteId);
    const pngBlob = await canvasToBlob(bakedCanvas);
    const decl = buildSpritePixoscriptDeclaration(id, bakedJson);
    const triggerDownload = (blob, filename) => {
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    };
    triggerDownload(pngBlob, `${id}.png`);
    triggerDownload(
      new Blob([`${JSON.stringify(bakedJson, null, 2)}\n`], { type: 'application/json' }),
      `${id}.json`
    );
    triggerDownload(new Blob([decl], { type: 'text/plain' }), `${id}.pxs`);
    toast.success(`Downloaded ${id}.png + ${id}.json + ${id}.pxs`);
  }, [bakedCanvas, bakedJson, spriteId, toast]);

  const handleImportExternalPair = useCallback(async () => {
    if (!importPngFile) {
      toast.warning('Choose the baked PNG sprite sheet first.');
      return;
    }
    if (!onImportBakedSprite) {
      toast.warning('Open or create a .pxz package first to import.');
      return;
    }
    try {
      const id = sanitizeSpriteId(spriteId || importPngFile.name);
      let spriteJsonObj;
      if (importJsonFile) {
        spriteJsonObj = JSON.parse(await importJsonFile.text());
      } else {
        spriteJsonObj = buildBakedSpriteDefinition({
          spriteId: id,
          cellWidth,
          cellHeight,
          dirCount,
          clips: [{ name: 'idle', frameCount: framesPerClip, fps, loop: true }],
        });
      }
      const pixoscriptDecl = buildSpritePixoscriptDeclaration(id, spriteJsonObj);
      await onImportBakedSprite({
        spriteId: id,
        pngBlob: importPngFile,
        spriteJson: spriteJsonObj,
        pixoscriptDecl,
      });
    } catch (err) {
      toast.error(`Import failed: ${err?.message || err}`);
    }
  }, [
    cellHeight,
    cellWidth,
    dirCount,
    fps,
    framesPerClip,
    importJsonFile,
    importPngFile,
    onImportBakedSprite,
    spriteId,
    toast,
  ]);

  const externalTextureHints = parsedAsset?.externalTextures || [];
  const needsExternalTexture = externalTextureHints.length > 0 && attachedTextures.length === 0;

  return (
    <div
      className="sprite-baker"
      onDragOver={e => e.preventDefault()}
      onDrop={e => {
        e.preventDefault();
        if (e.dataTransfer?.files?.length) handleLoadModelFiles(e.dataTransfer.files);
      }}
    >
      <header className="sprite-baker__header">
        <div className="sprite-baker__title">
          <Camera size={18} aria-hidden="true" />
          <div>
            <h2>3D-to-HD-2D Sprite Baker</h2>
            <p>
              Offline WebGL2 baker: capture any 3D character (.glb / .gltf) into a pixelated,
              outlined 4/8-direction sprite sheet with auto-linked PixoScript action declarations.
            </p>
          </div>
        </div>
        <div className="sprite-baker__tabs" role="tablist" aria-label="Baker modes">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'browser'}
            className={`sprite-baker__tab${activeTab === 'browser' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('browser')}
          >
            <Sparkles size={13} /> In-Browser Bake (GLB/GLTF)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'blender'}
            className={`sprite-baker__tab${activeTab === 'blender' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('blender')}
          >
            <Terminal size={13} /> Blender Pipeline (.blend/.fbx)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'import'}
            className={`sprite-baker__tab${activeTab === 'import' ? ' is-active' : ''}`}
            onClick={() => setActiveTab('import')}
          >
            <FolderUp size={13} /> Import Baked PNG + JSON
          </button>
        </div>
      </header>

      <div className="sprite-baker__body">
        {/* Left Configuration Column */}
        <aside className="sprite-baker__controls">
          {activeTab === 'browser' && (
            <section className="sprite-baker__card">
              <h3>1. 3D Character Source</h3>
              <div className="sprite-baker__row">
                <Button
                  appearance="default"
                  size="sm"
                  onClick={() => modelFileRef.current?.click()}
                >
                  <Upload size={13} /> Load .glb / .gltf
                </Button>
                <span className="sprite-baker__filename">{modelName || 'No model loaded yet'}</span>
              </div>
              <input
                ref={modelFileRef}
                type="file"
                accept=".glb,.gltf,.png,.jpg,.jpeg,.webp"
                multiple
                hidden
                onChange={e => {
                  const files = e.target.files;
                  if (files?.length) handleLoadModelFiles(files);
                  e.target.value = '';
                }}
              />
              {parsedAsset && (
                <div className="sprite-baker__row">
                  <Button
                    appearance={needsExternalTexture ? 'primary' : 'ghost'}
                    size="sm"
                    onClick={() => textureFileRef.current?.click()}
                  >
                    <ImageIcon size={13} />{' '}
                    {attachedTextures.length > 0 ? 'Change Texture' : 'Attach Texture'}
                  </Button>
                  <span className="sprite-baker__filename">
                    {attachedTextures.length > 0
                      ? attachedTextures.join(', ')
                      : needsExternalTexture
                        ? `Needs: ${externalTextureHints.join(', ')}`
                        : 'Embedded / vertex color'}
                  </span>
                  <input
                    ref={textureFileRef}
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,image/*"
                    hidden
                    onChange={e => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      if (f) handleAttachTexture(f);
                    }}
                  />
                </div>
              )}
              <label className="sprite-baker__field">
                <span>Sprite ID</span>
                <Input value={spriteId} onChange={setSpriteId} placeholder="e.g. knight_hero" />
              </label>
            </section>
          )}

          {activeTab === 'blender' && (
            <section className="sprite-baker__card">
              <h3>1. Blender Source (.blend / .fbx)</h3>
              <label className="sprite-baker__field">
                <span>Sprite ID</span>
                <Input value={spriteId} onChange={setSpriteId} placeholder="hero" />
              </label>
              <label className="sprite-baker__field">
                <span>Blend file path</span>
                <Input
                  value={blendFile}
                  onChange={setBlendFile}
                  placeholder="characterMedium.blend"
                />
              </label>
              <label className="sprite-baker__field">
                <span>Actions (comma-separated, blank = all)</span>
                <Input
                  value={blenderActions}
                  onChange={setBlenderActions}
                  placeholder="Idle,Walk,Attack"
                />
              </label>
              <label className="sprite-baker__field">
                <span>Output folder</span>
                <Input
                  value={blenderOutDir}
                  onChange={setBlenderOutDir}
                  placeholder="./baked_sprites"
                />
              </label>
            </section>
          )}

          {activeTab === 'import' && (
            <section className="sprite-baker__card">
              <h3>Import Blender / External Sprite Sheet</h3>
              <label className="sprite-baker__field">
                <span>Sprite ID</span>
                <Input value={spriteId} onChange={setSpriteId} placeholder="hero" />
              </label>
              <div className="sprite-baker__row">
                <Button size="sm" onClick={() => importPngRef.current?.click()}>
                  <Upload size={13} /> Pick PNG Sheet
                </Button>
                <span className="sprite-baker__filename">
                  {importPngFile?.name || 'Required (.png)'}
                </span>
              </div>
              <input
                ref={importPngRef}
                type="file"
                accept=".png,image/png"
                hidden
                onChange={e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) {
                    setImportPngFile(f);
                    if (!spriteId || spriteId === 'hero_3d') setSpriteId(sanitizeSpriteId(f.name));
                  }
                }}
              />
              <div className="sprite-baker__row">
                <Button size="sm" appearance="ghost" onClick={() => importJsonRef.current?.click()}>
                  <Upload size={13} /> Pick JSON (optional)
                </Button>
                <span className="sprite-baker__filename">
                  {importJsonFile?.name || 'Auto-generated if omitted'}
                </span>
              </div>
              <input
                ref={importJsonRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={e => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) setImportJsonFile(f);
                }}
              />
              <Button
                appearance="primary"
                size="sm"
                disabled={!importPngFile || !hasPackage}
                onClick={handleImportExternalPair}
              >
                <CheckCircle2 size={14} /> Import into Package (.pxz)
              </Button>
            </section>
          )}

          <section className="sprite-baker__card">
            <h3>2. Resolution &amp; Turntable</h3>
            <div className="sprite-baker__presets">
              {BAKER_SIZE_PRESETS.map(p => (
                <button
                  key={p.label}
                  type="button"
                  className={`sprite-baker__pill${
                    cellWidth === p.w && cellHeight === p.h ? ' is-active' : ''
                  }`}
                  onClick={() => {
                    setCellWidth(p.w);
                    setCellHeight(p.h);
                  }}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="sprite-baker__grid-2">
              <label className="sprite-baker__field">
                <span>Cell Width (px)</span>
                <InputNumber min={16} max={512} value={cellWidth} onChange={setCellWidth} />
              </label>
              <label className="sprite-baker__field">
                <span>Cell Height (px)</span>
                <InputNumber min={16} max={512} value={cellHeight} onChange={setCellHeight} />
              </label>
              <label className="sprite-baker__field">
                <span>Directions</span>
                <select
                  className="ps-input"
                  value={dirCount}
                  onChange={e => setDirCount(Number(e.target.value))}
                >
                  <option value={4}>4 Directions (S/W/E/N)</option>
                  <option value={8}>8 Directions (45° turntable)</option>
                </select>
              </label>
              <label className="sprite-baker__field">
                <span>Frames / Clip (N)</span>
                <InputNumber min={1} max={16} value={framesPerClip} onChange={setFramesPerClip} />
              </label>
              <label className="sprite-baker__field">
                <span>Playback FPS</span>
                <InputNumber min={1} max={30} value={fps} onChange={setFps} />
              </label>
              <label className="sprite-baker__field">
                <span>Camera Pitch (°)</span>
                <InputNumber min={0} max={75} value={pitchDeg} onChange={setPitchDeg} />
              </label>
            </div>
          </section>

          {activeTab === 'browser' && availableClips.length > 0 && (
            <section className="sprite-baker__card">
              <h3>
                <Film size={13} /> Animations ({selectedClips.length}/{availableClips.length})
              </h3>
              <div className="sprite-baker__presets">
                <button
                  type="button"
                  className="sprite-baker__pill"
                  onClick={() => setSelectedClips(selectCoreRpgClips(availableClips, 6))}
                >
                  Core RPG
                </button>
                <button
                  type="button"
                  className="sprite-baker__pill"
                  onClick={() => setSelectedClips([...availableClips])}
                >
                  All
                </button>
                <button
                  type="button"
                  className="sprite-baker__pill"
                  onClick={() => setSelectedClips([])}
                >
                  None
                </button>
              </div>
              <div className="sprite-baker__clips">
                {availableClips.map(clip => {
                  const checked = selectedClips.includes(clip);
                  const mapped = mapClipToCanonicalAction(clip);
                  return (
                    <label
                      key={clip}
                      className="sprite-baker__check"
                      onClick={() => setPreviewClip(clip)}
                    >
                      <input type="checkbox" checked={checked} onChange={() => toggleClip(clip)} />
                      <span>
                        {clip}
                        {mapped && mapped.action !== clip.toLowerCase() ? (
                          <em style={{ opacity: 0.65, marginLeft: 4 }}>→ {mapped.action}</em>
                        ) : null}
                      </span>
                    </label>
                  );
                })}
              </div>
            </section>
          )}

          <section className="sprite-baker__card">
            <h3>
              <Layers size={13} /> 3. HD-2D Pixelation &amp; Outline Filter
            </h3>
            <div className="sprite-baker__checks">
              <label className="sprite-baker__check">
                <input
                  type="checkbox"
                  checked={pixelate}
                  onChange={e => setPixelate(e.target.checked)}
                />
                <span>Crisp Pixelation (nearest-neighbor + sharp alpha)</span>
              </label>
              <label className="sprite-baker__check">
                <input
                  type="checkbox"
                  checked={outline}
                  onChange={e => setOutline(e.target.checked)}
                />
                <span>1px Dark Ink Silhouette Outline</span>
              </label>
              <label className="sprite-baker__check">
                <input
                  type="checkbox"
                  checked={groundShadow}
                  onChange={e => setGroundShadow(e.target.checked)}
                />
                <span>Ambient Ground Shadow</span>
              </label>
            </div>
            <label className="sprite-baker__field">
              <span>Cel / Palette Quantization</span>
              <select
                className="ps-input"
                value={posterizeLevels}
                onChange={e => setPosterizeLevels(Number(e.target.value))}
              >
                <option value={0}>Off (Full 24-bit color)</option>
                <option value={8}>8 levels (Retro PS1)</option>
                <option value={12}>12 levels (Disgaea HD-2D)</option>
                <option value={16}>16 levels (Painterly HD-2D)</option>
                <option value={24}>24 levels (Subtle Cel)</option>
              </select>
            </label>
          </section>

          {activeTab === 'browser' && (
            <div className="sprite-baker__actions">
              <Button
                appearance="primary"
                size="md"
                onClick={handleBake}
                disabled={baking || !parsedAsset}
                loading={baking}
              >
                <Play size={14} />{' '}
                {baking && progress
                  ? `Baking ${progress.step}/${progress.total} (${progress.dir})…`
                  : `Bake Sprite Sheet (${sheetSummary.width}×${sheetSummary.height}px)`}
              </Button>
              {bakedCanvas && (
                <div className="sprite-baker__row">
                  <Button
                    appearance="primary"
                    size="sm"
                    disabled={!hasPackage}
                    onClick={handleImportToPackage}
                    title={
                      hasPackage
                        ? 'Save textures/sprites/<id>.png + sprites/<id>.json + scripts/sprites/<id>.pxs into active .pxz'
                        : 'Open a package first to import directly'
                    }
                  >
                    <CheckCircle2 size={14} /> Import into Package
                  </Button>
                  <Button appearance="subtle" size="sm" onClick={handleDownloadOutputs}>
                    <Download size={14} /> Download PNG + JSON + PXS
                  </Button>
                </div>
              )}
            </div>
          )}
        </aside>

        {/* Right Live Stage */}
        <main className="sprite-baker__stage">
          {activeTab === 'blender' ? (
            <div className="sprite-baker__blender-panel">
              <h3>Headless Blender Sprite Baker Command</h3>
              <p>
                Run this command on any <code>.blend</code> character rig (such as{' '}
                <code>RPG Maker Character-Pixeled.blend</code> or Kenney{' '}
                <code>Animated Characters Bundle</code>) to render all directions &amp; actions and
                emit a PixoSpritz-ready PNG + JSON pair.
              </p>
              <pre className="sprite-baker__code">{blenderCmd}</pre>
              <div className="sprite-baker__row">
                <Button
                  appearance="primary"
                  size="sm"
                  onClick={() => {
                    navigator.clipboard?.writeText(blenderCmd);
                    toast.success('Copied Blender CLI command');
                  }}
                >
                  <Copy size={13} /> Copy Command
                </Button>
                <Button appearance="subtle" size="sm" onClick={() => setActiveTab('import')}>
                  <FolderUp size={13} /> Import Output into Package →
                </Button>
              </div>
              <div className="sprite-baker__meta-box">
                <strong>Output Sheet Layout:</strong> {sheetSummary.width}×{sheetSummary.height}px (
                {sheetSummary.cols} cols × {sheetSummary.dirs} rows · {cellWidth}×{cellHeight}px
                cells)
              </div>
            </div>
          ) : (
            <>
              <div className="sprite-baker__viewport" style={{ position: 'relative' }}>
                {parsedAsset ? (
                  <>
                    <canvas
                      ref={canvasRef}
                      style={{ width: '100%', height: '100%', display: 'block', cursor: 'grab' }}
                      aria-label={`3D preview of ${modelName || spriteId}`}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        top: 8,
                        left: 8,
                        right: 8,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: 8,
                        pointerEvents: 'none',
                      }}
                    >
                      <div style={{ display: 'flex', gap: 6, pointerEvents: 'auto' }}>
                        {availableClips.length > 0 && (
                          <>
                            <Button
                              size="xs"
                              appearance="subtle"
                              onClick={() => setPreviewPlaying(p => !p)}
                            >
                              {previewPlaying ? <Pause size={12} /> : <Play size={12} />}
                            </Button>
                            <select
                              className="ps-input"
                              aria-label="Preview animation clip"
                              value={previewClip}
                              onChange={e => setPreviewClip(e.target.value)}
                              style={{ padding: '2px 6px', fontSize: 11 }}
                            >
                              {availableClips.map(c => (
                                <option key={c} value={c}>
                                  {c}
                                </option>
                              ))}
                            </select>
                          </>
                        )}
                      </div>
                      <span
                        style={{
                          fontSize: 11,
                          padding: '2px 8px',
                          borderRadius: 4,
                          background: 'rgba(12,14,20,0.72)',
                          color: 'var(--color-text-secondary)',
                        }}
                      >
                        Drag to orbit · Scroll to zoom · WebGL2 Offline
                      </span>
                    </div>
                  </>
                ) : (
                  <div className="sprite-baker__empty">
                    <Camera size={32} opacity={0.45} />
                    <strong>Load a 3D Character (.glb / .gltf)</strong>
                    <span>
                      Drop or select any rigged 3D character (e.g. Kenney Mini Characters GLB +
                      colormap.png) to preview and bake offline into an HD-2D sprite sheet.
                    </span>
                    {loadError && (
                      <span style={{ color: 'var(--color-danger-text)', fontSize: 11 }}>
                        {loadError}
                      </span>
                    )}
                    <Button
                      appearance="primary"
                      size="sm"
                      onClick={() => modelFileRef.current?.click()}
                    >
                      <Upload size={13} /> Choose 3D Model
                    </Button>
                  </div>
                )}
              </div>

              {bakedDataUrl && (
                <section className="sprite-baker__result" aria-label="Baked sprite sheet preview">
                  <div className="sprite-baker__result-header">
                    <strong>
                      Baked Sheet · {bakedCanvas?.width}×{bakedCanvas?.height}px (
                      {sheetSummary.dirs} dirs × {sheetSummary.cols} frames)
                    </strong>
                    <span>
                      {cellWidth}×{cellHeight}px cells · actions:{' '}
                      {Object.keys(bakedJson?.actions || bakedJson?.animations || {}).join(', ')}
                    </span>
                  </div>
                  <div className="sprite-baker__result-canvas px-checkerboard">
                    <img
                      src={bakedDataUrl}
                      alt={`Baked sprite sheet for ${spriteId}`}
                      style={{ imageRendering: 'pixelated' }}
                    />
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}

SpriteBaker.propTypes = {
  initialModelUrl: PropTypes.string,
  initialModelName: PropTypes.string,
  hasPackage: PropTypes.bool,
  onImportBakedSprite: PropTypes.func,
};
