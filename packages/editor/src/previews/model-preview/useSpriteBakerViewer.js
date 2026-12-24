/*
 * PixoSpritz — Copyright (c) 2020-2026 Kyle Derby MacInnis
 * Dual-licensed: CC-BY-NC-SA-4.0 (non-commercial) or commercial license. See LICENSE.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { createGltfWebGLViewer } from './gltfWebGLRenderer.js';
import { parse3DModelAsset } from './gltfAssetParser.js';
import { sanitizeSpriteId, selectCoreRpgClips } from './spriteBakerEngine.js';

/**
 * Infers a modular equipment/cosmetic slot from a mesh node or attachment name.
 * @param {string} name
 * @param {string} fallback
 * @returns {string}
 */
function inferSlotFromName(name, fallback = 'body') {
  const lower = (name || '').toLowerCase();
  if (lower.includes('hair')) return 'hair';
  if (lower.includes('hat') || lower.includes('helm')) return 'hat';
  if (lower.includes('weapon') || lower.includes('sword') || lower.includes('staff')) {
    return 'weapon';
  }
  if (lower.includes('shield') || lower.includes('offhand')) return 'offhand';
  if (lower.includes('cape') || lower.includes('wing') || lower.includes('back')) return 'back';
  if (lower.includes('armor')) return 'armor';
  if (
    lower.includes('outfit') ||
    lower.includes('cloth') ||
    lower.includes('shirt') ||
    lower.includes('robe') ||
    lower.includes('tunic')
  ) {
    return 'outfit';
  }
  return fallback;
}

/**
 * Manages 3D model loading, offline WebGL2 viewer lifecycle, live animation
 * playback, external textures, mesh node slots, and 3D attachments for
 * `SpriteBaker`.
 *
 * @param {object} params
 * @returns {object}
 */
export function useSpriteBakerViewer({
  initialModelUrl,
  initialModelName,
  initialMtlContent,
  initialTextures,
  pitchDeg,
  baking,
  canvasRef,
  viewerRef,
  toast,
  onResetBakedOutputs,
}) {
  const [modelName, setModelName] = useState(initialModelName || '');
  const [spriteId, setSpriteId] = useState(() => sanitizeSpriteId(initialModelName || 'hero_3d'));
  const [parsedAsset, setParsedAsset] = useState(null);
  const [attachedTextures, setAttachedTextures] = useState([]);
  const [loadError, setLoadError] = useState('');

  const [meshNodes, setMeshNodes] = useState([]);
  const [rigBones, setRigBones] = useState([]);
  const [attachments, setAttachments] = useState([]);

  const [availableClips, setAvailableClips] = useState([]);
  const [selectedClips, setSelectedClips] = useState([]);
  const [previewClip, setPreviewClip] = useState('');
  const [previewPlaying, setPreviewPlaying] = useState(true);

  // Load initialModelUrl (from package ModelPreview "Bake to Sprite" for GLB, GLTF, or OBJ)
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
        const asset = parse3DModelAsset(source, {
          fileName: initialModelName,
          mtlText: initialMtlContent || '',
          textures: initialTextures || {},
        });
        if (cancelled) return;
        setParsedAsset(asset);
        if (initialModelName) {
          setModelName(initialModelName);
          setSpriteId(sanitizeSpriteId(initialModelName));
        }
        if (initialTextures && Object.keys(initialTextures).length > 0) {
          setAttachedTextures(Object.keys(initialTextures));
        }
        const clips = asset.animations.map(a => a.name);
        setAvailableClips(clips);
        const core = selectCoreRpgClips(clips, 6);
        setSelectedClips(core);
        const idleClip = core.find(c => /idle/i.test(c)) || clips.find(c => /idle/i.test(c));
        setPreviewClip(idleClip || core[0] || clips[0] || '');
      } catch (err) {
        if (!cancelled) setLoadError(err?.message || 'Failed to parse 3D model');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [initialModelUrl, initialModelName, initialMtlContent, initialTextures]);

  const initialTexturesRef = useRef(initialTextures);
  initialTexturesRef.current = initialTextures;
  const pitchDegRef = useRef(pitchDeg);
  pitchDegRef.current = pitchDeg;
  const previewClipRef = useRef(previewClip);
  previewClipRef.current = previewClip;

  // Mount & drive our self-contained offline WebGL2 viewer whenever parsedAsset changes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !parsedAsset) return undefined;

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

    let mounted = true;
    let viewer;
    try {
      viewer = createGltfWebGLViewer(canvas, parsedAsset, {
        yawDeg: 0,
        pitchDeg: pitchDegRef.current,
        initialClip: previewClipRef.current,
      });
      viewerRef.current = viewer;
      setLoadError('');
      const initTex = initialTexturesRef.current;
      if (initTex && Object.keys(initTex).length > 0) {
        (async () => {
          for (const [texName, uri] of Object.entries(initTex)) {
            if (!mounted || viewerRef.current !== viewer) return;
            await viewer.attachExternalTexture(uri, texName).catch(() => {});
          }
          if (mounted && viewerRef.current === viewer) {
            viewer.renderFrame({ transparent: false });
          }
        })();
      }
      const discoveredNodes = viewer.getMeshNodes().map(n => ({
        ...n,
        enabled: true,
        slot: inferSlotFromName(n.name, 'body'),
      }));
      setMeshNodes(discoveredNodes);
      setRigBones(viewer.getBones());
      setAttachments([]);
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
      mounted = false;
      window.removeEventListener('resize', onResize);
      viewer.dispose();
      if (viewerRef.current === viewer) viewerRef.current = null;
    };
  }, [parsedAsset, canvasRef, viewerRef]);

  // Sync camera pitch with live viewer
  useEffect(() => {
    const v = viewerRef.current;
    if (!v || baking) return;
    const { yawDeg, distanceScale } = v.getOrbit();
    v.setOrbit(yawDeg, Number(pitchDeg ?? 25), distanceScale);
    v.renderFrame({ transparent: false });
  }, [pitchDeg, baking, viewerRef]);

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
    const start = performance.now();
    const tick = now => {
      const elapsed = (now - start) / 1000;
      v.setTime(elapsed);
      v.renderFrame({ transparent: false });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [parsedAsset, previewClip, previewPlaying, baking, viewerRef]);

  const handleLoadModelFiles = useCallback(
    async fileList => {
      const files = Array.from(fileList || []);
      if (files.length === 0) return;

      const modelFile = files.find(f => /\.(glb|gltf|obj)$/i.test(f.name));
      const mtlFile = files.find(f => /\.mtl$/i.test(f.name));
      const imageFiles = files.filter(f => /\.(png|jpg|jpeg|webp)$/i.test(f.name));

      if (modelFile) {
        try {
          setLoadError('');
          const isObj = /\.obj$/i.test(modelFile.name);
          const source = isObj ? await modelFile.text() : await modelFile.arrayBuffer();
          const mtlText = mtlFile ? await mtlFile.text() : '';
          const asset = parse3DModelAsset(source, { fileName: modelFile.name, mtlText });
          setParsedAsset(asset);
          setModelName(modelFile.name);
          setSpriteId(sanitizeSpriteId(modelFile.name));
          setAttachedTextures([]);
          onResetBakedOutputs?.();

          const clips = asset.animations.map(a => a.name);
          setAvailableClips(clips);
          const core = selectCoreRpgClips(clips, 6);
          setSelectedClips(core);
          setPreviewClip(core[0] || clips[0] || '');

          toast.success(
            clips.length > 0
              ? `Loaded ${modelFile.name} (${clips.length} animations, auto-selected ${core.length} RPG clips)`
              : `Loaded ${modelFile.name} (${isObj ? 'OBJ/MTL' : '3D'} mesh ready to bake)`
          );

          // If user also dropped/selected companion textures alongside the model, bind them after viewer mounts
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
    [onResetBakedOutputs, toast, viewerRef]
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
    [toast, viewerRef]
  );

  const handleAttach3DPart = useCallback(
    async file => {
      const v = viewerRef.current;
      if (!file || !v) return;
      try {
        const isObj = /\.obj$/i.test(file.name);
        const source = isObj ? await file.text() : await file.arrayBuffer();
        const attAsset = parse3DModelAsset(source, { fileName: file.name });
        const attId = sanitizeSpriteId(file.name);
        const guessedSlot = inferSlotFromName(file.name, 'weapon');
        const added = v.addAttachment(attId, attAsset, {
          name: file.name,
          slot: guessedSlot,
          visible: true,
          scale: 1,
          offset: [0, 0, 0],
        });
        if (added) {
          setAttachments(v.listAttachments());
          toast.success(`Attached 3D part '${attId}' (${added.mode} -> ${guessedSlot})`);
        }
      } catch (err) {
        toast.error(`Failed to attach 3D part: ${err?.message || err}`);
      }
    },
    [toast, viewerRef]
  );

  const handleUpdateAttachment = useCallback(
    (id, patch) => {
      const v = viewerRef.current;
      if (!v) return;
      v.updateAttachment(id, patch);
      setAttachments(v.listAttachments());
    },
    [viewerRef]
  );

  const handleRemoveAttachment = useCallback(
    id => {
      const v = viewerRef.current;
      if (!v) return;
      v.removeAttachment(id);
      setAttachments(v.listAttachments());
    },
    [viewerRef]
  );

  const toggleMeshNode = useCallback(
    nodeIndex => {
      setMeshNodes(prev => {
        const next = prev.map(n => (n.index === nodeIndex ? { ...n, enabled: !n.enabled } : n));
        if (viewerRef.current) {
          const activeIds = next.filter(n => n.enabled).map(n => n.index);
          viewerRef.current.setVisibleNodes(activeIds.length === next.length ? null : activeIds);
          viewerRef.current.renderFrame({ transparent: false });
        }
        return next;
      });
    },
    [viewerRef]
  );

  const setMeshNodeSlot = useCallback((nodeIndex, slot) => {
    setMeshNodes(prev => prev.map(n => (n.index === nodeIndex ? { ...n, slot } : n)));
  }, []);

  const toggleClip = useCallback(clipName => {
    setSelectedClips(prev =>
      prev.includes(clipName) ? prev.filter(c => c !== clipName) : [...prev, clipName]
    );
  }, []);

  return {
    modelName,
    spriteId,
    setSpriteId,
    parsedAsset,
    attachedTextures,
    loadError,
    meshNodes,
    rigBones,
    attachments,
    availableClips,
    selectedClips,
    setSelectedClips,
    previewClip,
    setPreviewClip,
    previewPlaying,
    setPreviewPlaying,
    handleLoadModelFiles,
    handleAttachTexture,
    handleAttach3DPart,
    handleUpdateAttachment,
    handleRemoveAttachment,
    toggleMeshNode,
    setMeshNodeSlot,
    toggleClip,
  };
}
