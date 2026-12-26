import { resolveToolForFile } from '../toolRegistry.js';
import { createPreviewUrl } from '../../shared/blobUrls.js';

/**
 * Opens script editor entry.
 * @param {{ entry: any, lang: any, initialLine?: any, getData: any, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openScriptEditorEntry({
  entry,
  lang,
  initialLine = null,
  getData,
  getEntryFullPath,
  openTab,
  toolCore,
  ScriptEditorTool,
  handleAssetSelectRef,
  handleRailToolSelectRef,
}) {
  const script = await getData(entry, true);
  const fullPath = getEntryFullPath(entry);
  openTab(
    fullPath,
    entry.name,
    <ScriptEditorTool
      key={fullPath}
      documentPath={fullPath}
      core={toolCore}
      text={script}
      initialProps={{
        lang,
        type: 'script-only',
        initialLine,
        onOpenAsset: (targetPath, opts) => handleAssetSelectRef.current?.(targetPath, opts),
        onOpenMode: modeName =>
          handleRailToolSelectRef.current?.('mode-editor', { mode: modeName }),
      }}
    />
  );
}

/**
 * Opens image preview entry.
 * @param {{ entry: any, getData: any, getEntryFullPath: string, openTab: any, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openImagePreviewEntry({
  entry,
  getData,
  getEntryFullPath,
  openTab,
  toolCore,
  ImagePreviewTool,
}) {
  const imageBytes = await getData(entry, false);
  const extension = entry.name.split('.').pop().toLowerCase();
  const mime = `image/${extension === 'jpg' ? 'jpeg' : extension}`;
  const fullPath = getEntryFullPath(entry);
  openTab(
    fullPath,
    entry.name,
    <ImagePreviewTool
      key={fullPath}
      documentPath={fullPath}
      core={toolCore}
      imageBytes={imageBytes}
      mime={mime}
    />,
    'preview'
  );
}

/**
 * Opens audio preview entry.
 * @param {{ entry: any, getData: any, getEntryFullPath: string, openTab: any, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openAudioPreviewEntry({
  entry,
  getData,
  getEntryFullPath,
  openTab,
  previewUrlsRef,
  AudioPreview,
}) {
  const audioBytes = await getData(entry, false);
  const extension = entry.name.split('.').pop().toLowerCase();
  const mime = `audio/${extension}`;
  const tabId = getEntryFullPath(entry);
  const prevUrl = previewUrlsRef.current.get(tabId);
  if (prevUrl && prevUrl.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(prevUrl);
    } catch {
      /* ignore */
    }
  }
  const url = createPreviewUrl(audioBytes, mime);
  previewUrlsRef.current.set(tabId, url);
  openTab(
    tabId,
    entry.name,
    <AudioPreview key={tabId} content={url} assetPath={tabId} />,
    'preview'
  );
}

/**
 * Opens sprite baker entry inside the unified Sprite Studio (3D Bake mode).
 * @param {{ initialModel?: any, openTab: any, zip: JSZip, SpriteEditor?: any, SpriteBaker?: any, [key: string]: any }} options - Options object.
 */
export function openSpriteBakerEntry({
  initialModel = null,
  openTab,
  zip,
  SpriteEditor,
  SpriteBaker,
  handleImportBakedSprite,
  handleImportBakedLayerSet,
}) {
  if (SpriteEditor) {
    openTab(
      'sprite-baker',
      'Sprite Studio · 3D Bake',
      <SpriteEditor
        key={`sprite-studio-bake-${initialModel?.name || 'default'}`}
        initialStudioMode="bake"
        initialModel={initialModel}
        hasPackage={Boolean(zip)}
        onImportBakedSprite={handleImportBakedSprite}
        onImportBakedLayerSet={handleImportBakedLayerSet}
      />,
      'tool'
    );
    return;
  }
  openTab(
    'sprite-baker',
    '3D Sprite Baker',
    <SpriteBaker
      key={`sprite-baker-${initialModel?.name || 'default'}`}
      initialModelUrl={initialModel?.url || null}
      initialModelName={initialModel?.name || ''}
      initialMtlContent={initialModel?.mtlContent || ''}
      initialTextures={initialModel?.textures || null}
      hasPackage={Boolean(zip)}
      onImportBakedSprite={handleImportBakedSprite}
      onImportBakedLayerSet={handleImportBakedLayerSet}
    />,
    'tool'
  );
}

/**
 * Opens sprite editor entry (unified Sprite Studio with Slice & Animate + 3D Bake).
 * @param {{ entry: any, zip: JSZip, getData: any, getEntryFullPath: string, [key: string]: any }} options - Options object.
 * @returns {Promise<void>}
 */
export async function openSpriteEditorEntry({
  entry,
  zip,
  getData,
  getEntryFullPath,
  findEntryByPath,
  toDataUri,
  openTab,
  toolCore,
  SpriteEditorTool,
  handleImportBakedSprite,
  handleImportBakedLayerSet,
}) {
  const spriteContent = await getData(entry, true);
  const fullPath = getEntryFullPath(entry);
  const resolveSpriteImage = async src => {
    const target = src.replace(/^\/+/, '');
    let imageEntry = findEntryByPath(target);
    if (!imageEntry && zip?.root?.children) {
      const walk = (node, parentPath = '') => {
        for (const child of node?.children || []) {
          const path = parentPath ? `${parentPath}/${child.name}` : child.name;
          if (!child.directory && (path === target || child.name === target.split('/').pop())) {
            return child;
          }
          if (child.directory) {
            const found = walk(child, path);
            if (found) return found;
          }
        }
        return null;
      };
      imageEntry = walk(zip.root);
    }
    if (!imageEntry) throw new Error(`Spritesheet image not found in package: ${src}`);
    const imagePath = getEntryFullPath(imageEntry);
    const extension = imagePath.split('.').pop().toLowerCase();
    const mime = extension === 'jpg' ? 'image/jpeg' : `image/${extension}`;
    return toDataUri(await getData(imageEntry, false), mime);
  };
  openTab(
    fullPath,
    entry.name,
    <SpriteEditorTool
      key={fullPath}
      documentPath={fullPath}
      core={toolCore}
      text={spriteContent}
      initialProps={{
        resolveSpriteImage,
        hasPackage: Boolean(zip),
        onImportBakedSprite: handleImportBakedSprite,
        onImportBakedLayerSet: handleImportBakedLayerSet,
      }}
    />
  );
}

/**
 * Opens AI generator entry.
 * @param {{ AIGenerator: any, toast: any, activeTabId: string, toolCore: any, [key: string]: any }} options - Options object.
 */
export function openAIGeneratorEntry({
  AIGenerator,
  toast,
  activeTabId,
  toolCore,
  openTab,
  writeFile,
  refreshPackageView,
  buildAssetList,
  zip,
}) {
  if (!AIGenerator) {
    toast?.info?.('AI Generator is disabled in this build');
    return;
  }
  const activeDoc =
    typeof activeTabId === 'string' && activeTabId.includes('/')
      ? {
          path: activeTabId,
          kind: resolveToolForFile(activeTabId)?.id || 'document',
          content: toolCore?.store?.getDocument?.(activeTabId)?.content ?? '',
        }
      : null;
  openTab(
    'ai-generator',
    'AI Generator',
    <AIGenerator
      key="ai-generator"
      writeFile={writeFile}
      projectRepository={toolCore.repository}
      currentDocument={activeDoc}
      refreshFolder={() => {
        refreshPackageView();
        buildAssetList(zip);
      }}
      onFileGenerated={() => {
        refreshPackageView();
        buildAssetList(zip);
      }}
    />,
    'tool'
  );
}
