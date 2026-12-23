import { lazy, Suspense, useMemo } from 'react';
import { Button as UIButton, Modal } from '@pixospritz/ui';
import ErrorBoundary from '../shared/components/ErrorBoundary.jsx';
import CommandPalette from './commands/CommandPalette.jsx';
import ShortcutHelp from './commands/ShortcutHelp.jsx';
import GlobalSearchModal from './GlobalSearchModal.jsx';
import ProjectSettings from '../project/ProjectSettings.jsx';
import PortalEditor from '../tools/world-inspectors/PortalEditor.jsx';
import BehaviorEditor from '../tools/world-inspectors/BehaviorEditor.jsx';
import LightEditor from '../tools/world-inspectors/LightEditor.jsx';
import SceneTest from '../playtest/SceneTest.jsx';
import TriggerReferenceDrawer from '../dialogs/TriggerReferenceDrawer.jsx';
import AssetImportDialog from '../dialogs/AssetImportDialog.jsx';
import PackExportDialog from '../dialogs/PackExportDialog.jsx';

const AvatarArchiveViewer = lazy(
  () => import('../tools/character-builder/AvatarArchiveViewer.jsx')
);
import CreatorAccountGate from '../project/CreatorAccountGate.jsx';
import FirstTimeWizard from '../onboarding/FirstTimeWizard.jsx';
import FirstCartridgeQuest from '../onboarding/FirstCartridgeQuest.jsx';
import HelpHub from '../onboarding/HelpHub.jsx';
import { NewFileDialog } from '../zip-manager/NewFileDialog.jsx';
import { NewNpcIntentDialog } from '../intents/NewNpcIntentDialog.jsx';
import { NewRoomIntentDialog } from '../intents/NewRoomIntentDialog.jsx';
import { NewPortalIntentDialog } from '../intents/NewPortalIntentDialog.jsx';
import { NewQuestIntentDialog } from '../intents/NewQuestIntentDialog.jsx';
import { ExportDialog } from '../zip-manager/ExportDialog.jsx';
import {
  DEFAULT_PROJECT_MANIFEST,
  getZipEntries,
  stripMapSidecars,
  toLightEditor,
  toMapLight,
} from './zipHelpers.js';
import { commitMapModalMutation } from './mapModalHistory.js';

/**
 * Renders the full stack of shell dialogs, drawers, playtest overlay,
 * onboarding quest, and save-status pill.
 * @param {{ lifecycle: Record<string, any>, workspace: Record<string, any>, modals: Record<string, any>, playtest: Record<string, any>, [key: string]: any }} props - Component props.
 * @returns {JSX.Element}
 */
export function EditorModals({
  lifecycle,
  workspace,
  modals,
  playtest,
  exportPipeline,
  intents,
  openers,
  quest,
  bumpQuest,
  dismissQuest,
  resetQuest,
  loadDemo,
  setCreatorSession,
  zipFileInputRef,
  validationReport,
  onRevalidate,
  errorCount,
  warningCount,
  saveStatus,
  toast,
}) {
  const {
    zip,
    manifestData,
    manifestDataRef,
    setManifestData,
    activeMapData,
    setActiveMapData,
    activeMapPath,
    activeMapPathRef,
    portalsByMap,
    dirtyPaths,
    toolCore,
    getData,
    writeFile,
    writeFilesBatch,
    getEntryFullPath,
    findEntryByPath,
    refreshPackageView,
    flushDirtySaves,
    handleSaveManifest,
    handleCreateFileFromDialog,
    handleImportFilesToFolder,
    handleCreateBlankProject,
  } = lifecycle;

  const { tabs, pendingCloseTab, setPendingCloseTab, doCloseTab } = workspace;
  const { openFile, openPackageAsset, handleAssetSelect, handleRailToolSelect, openFileRef } =
    openers;

  const mapData = activeMapData || {};
  const mapPortals = (mapData.sprites || [])
    .filter(s => (Array.isArray(s.zones) && s.zones.length > 0) || s.targetUri || s.url)
    .map(s => ({
      id: s.id,
      x: typeof s.pos === 'number' ? s.pos : (s.pos?.[0] ?? 0),
      y: typeof s.pos === 'number' ? 0 : (s.pos?.[1] ?? 0),
      z: typeof s.pos === 'number' ? 0 : (s.pos?.[2] ?? 0),
      targetMap: Array.isArray(s.zones) ? s.zones[0] || null : null,
      targetPortal: s.targetPortal || null,
      targetUri: s.targetUri || s.url || null,
    }));
  const mapLights = Array.isArray(mapData.lights) ? mapData.lights : [];
  const mapObjects = Array.isArray(mapData.objects) ? mapData.objects : [];
  const existingPackagePaths = useMemo(
    () =>
      modals.assetImportOpen && zip
        ? getZipEntries(zip)
            .filter(entry => !entry.directory)
            .map(entry => getEntryFullPath(entry))
            .filter(Boolean)
        : [],
    [modals.assetImportOpen, zip, getEntryFullPath]
  );

  return (
    <>
      <HelpHub
        open={modals.helpHubOpen}
        onClose={() => modals.setHelpHubOpen(false)}
        onOpenTour={() => {
          modals.setHelpHubOpen(false);
          modals.setShowWizard(true);
        }}
        onOpenShortcuts={() => {
          modals.setHelpHubOpen(false);
          modals.setShortcutsOpen(true);
        }}
        onOpenDocs={guideId =>
          window.open(
            `https://pixospritz.com/docs.html${guideId ? `?topic=${encodeURIComponent(guideId)}` : ''}`,
            '_blank',
            'noopener,noreferrer'
          )
        }
        onResetQuest={resetQuest}
      />
      {zip && (
        <FirstCartridgeQuest
          quest={quest}
          onDismiss={dismissQuest}
          onReset={resetQuest}
          onAction={stepId => {
            const activeMapMatch = (activeMapPathRef.current || '').match(
              /(?:^|\/)maps\/([^/]+)\//
            );
            const defaultMapId =
              activeMapMatch?.[1] ||
              manifestDataRef.current?.initialZones?.[0] ||
              manifestDataRef.current?.maps?.[0] ||
              '';
            if (stepId === 'openedMap') {
              handleRailToolSelect('map-editor');
            } else if (stepId === 'tested') {
              flushDirtySaves().then(() => {
                playtest.setActiveSceneMapId(null);
                playtest.setSceneTestScope('scene');
                playtest.setSceneTestOpen(true);
              });
            } else if (stepId === 'addedNpc') {
              modals.setNewNpcContext(defaultMapId ? { mapId: defaultMapId } : null);
              modals.setNewNpcDialogOpen(true);
            } else if (stepId === 'linkedPortal') {
              modals.setNewPortalContext(defaultMapId ? { mapId: defaultMapId } : null);
              modals.setNewPortalDialogOpen(true);
            } else if (stepId === 'exported') {
              void exportPipeline.openCartridgeExport();
            }
          }}
        />
      )}
      {modals.showWizard && (
        <FirstTimeWizard
          onClose={modals.handleWizardClose}
          onTryDemo={() => void loadDemo('emberfall-haven')}
          onOpenPackage={() => zipFileInputRef.current?.click()}
          onCreateBlank={() => {
            const starter = lifecycle.templates?.find?.(t => t.id === 'blank');
            if (starter && typeof lifecycle.handleLoadTemplate === 'function') {
              void lifecycle.handleLoadTemplate(starter);
            } else {
              handleCreateBlankProject();
            }
          }}
          onOpenShortcuts={() => modals.setShortcutsOpen(true)}
        />
      )}
      <CommandPalette open={modals.paletteOpen} onClose={() => modals.setPaletteOpen(false)} />
      <GlobalSearchModal
        open={modals.globalSearchOpen}
        onClose={() => modals.setGlobalSearchOpen(false)}
        zip={zip}
        readText={entry => getData(entry, true)}
        onSelectPath={(path, lineNumber) => {
          const entry = findEntryByPath(path);
          if (entry) openFile(entry, { lineNumber });
        }}
      />
      <ShortcutHelp open={modals.shortcutsOpen} onClose={() => modals.setShortcutsOpen(false)} />
      {Boolean(pendingCloseTab) && (
        <Modal
          title="Unsaved changes"
          onClose={() => setPendingCloseTab(null)}
          modalStyle={{ width: 'min(100%, 420px)' }}
          footer={
            <>
              <UIButton variant="ghost" onClick={() => setPendingCloseTab(null)}>
                Keep editing
              </UIButton>
              <UIButton
                variant="danger"
                onClick={() => {
                  const target = pendingCloseTab;
                  setPendingCloseTab(null);
                  doCloseTab(target);
                }}
              >
                Close without saving
              </UIButton>
              <UIButton
                variant="primary"
                onClick={async () => {
                  const target = pendingCloseTab;
                  await flushDirtySaves();
                  setPendingCloseTab(null);
                  doCloseTab(target);
                }}
              >
                Save &amp; close
              </UIButton>
            </>
          }
        >
          <p
            style={{
              margin: 0,
              fontSize: '13px',
              color: 'var(--color-text-secondary)',
              lineHeight: 1.5,
            }}
          >
            “{tabs.find(t => t.id === pendingCloseTab)?.label || pendingCloseTab}” has unsaved
            changes. Closing now will lose them.
          </p>
        </Modal>
      )}
      <NewFileDialog
        open={modals.newFileDialogOpen}
        initialTemplate={modals.newFileInitialTemplate}
        onClose={() => {
          modals.setNewFileDialogOpen(false);
          modals.setNewFileInitialTemplate('pxs');
        }}
        onCreate={handleCreateFileFromDialog}
        onImportFiles={handleImportFilesToFolder}
      />
      <NewNpcIntentDialog
        open={modals.newNpcDialogOpen}
        onClose={() => {
          modals.setNewNpcDialogOpen(false);
          modals.setNewNpcContext(null);
        }}
        onSubmit={intents.handleExecuteNewNpc}
        existingSprites={intents.availableNpcSprites}
        imageAssets={intents.availableNpcImageAssets}
        maps={intents.availableNpcMaps}
        initialContext={modals.newNpcContext}
      />
      <NewRoomIntentDialog
        open={modals.newRoomDialogOpen}
        onClose={() => {
          modals.setNewRoomDialogOpen(false);
          modals.setNewRoomContext(null);
        }}
        onSubmit={intents.handleExecuteNewRoom}
        existingMaps={intents.availableNpcMaps}
        availableTilesets={intents.availableRoomTilesets}
        initialContext={modals.newRoomContext}
      />
      <NewPortalIntentDialog
        open={modals.newPortalDialogOpen}
        onClose={() => {
          modals.setNewPortalDialogOpen(false);
          modals.setNewPortalContext(null);
        }}
        onSubmit={intents.handleExecuteNewPortal}
        maps={intents.availableNpcMaps}
        initialContext={modals.newPortalContext}
      />
      <NewQuestIntentDialog
        open={modals.newQuestDialogOpen}
        onClose={() => modals.setNewQuestDialogOpen(false)}
        onSubmit={intents.handleExecuteNewQuest}
      />
      <ExportDialog
        open={exportPipeline.exportDialogOpen}
        onClose={() => exportPipeline.setExportDialogOpen(false)}
        zip={zip}
        repository={toolCore?.repository}
        validationReport={validationReport}
        onRevalidate={onRevalidate}
        errorCount={errorCount}
        warningCount={warningCount}
        dirtyCount={dirtyPaths.length}
        onNavigateFile={path => handleAssetSelect(path)}
        onExportPack={() => exportPipeline.setPackExportOpen(true)}
        defaultFileName={
          manifestData?.title?.toLowerCase().replace(/\s+/g, '-') || 'pixospritz-game'
        }
      />
      <PackExportDialog
        open={exportPipeline.packExportOpen}
        onClose={() => exportPipeline.setPackExportOpen(false)}
        zip={zip}
        repository={toolCore?.repository}
        manifestData={manifestData}
      />
      <CreatorAccountGate
        open={modals.creatorGateOpen}
        reason={modals.creatorGateReason}
        onClose={() => modals.setCreatorGateOpen(false)}
        onSessionChange={next => setCreatorSession(next)}
        onContinueDemo={() => toast.info('Continuing in Local Offline Mode')}
      />
      <TriggerReferenceDrawer
        open={modals.triggerDrawerOpen}
        zip={zip}
        onClose={() => modals.setTriggerDrawerOpen(false)}
        onOpenFile={path => handleAssetSelect(path)}
      />
      <AssetImportDialog
        open={modals.assetImportOpen}
        initialFormat={modals.assetImportInitialFormat}
        initialPack={modals.initialPack}
        hasProject={Boolean(zip)}
        existingPaths={existingPackagePaths}
        onEnsureProject={handleCreateBlankProject}
        onClose={modals.closeAssetImport}
        onWriteFiles={async filesMap => {
          if (!zip && !lifecycle.sessionRef?.current?.zip) {
            await handleCreateBlankProject();
          }
          await writeFilesBatch(filesMap);
        }}
        onManifestPatch={async patchFn => {
          const activeManifest = manifestData || manifestDataRef.current;
          if (
            (!zip && !lifecycle.sessionRef?.current?.zip) ||
            !activeManifest ||
            typeof patchFn !== 'function'
          )
            return;
          const patch = patchFn(activeManifest);
          if (patch && typeof patch === 'object') {
            const next = { ...activeManifest, ...patch };
            await writeFile('manifest.json', JSON.stringify(next, null, 2));
            manifestDataRef.current = next;
            setManifestData(next);
          }
        }}
        onOpenAsset={path => handleAssetSelect(path)}
      />
      {modals.projectSettingsOpen && (
        <ErrorBoundary
          toolName="Project Settings"
          onReset={() => {
            modals.setProjectSettingsOpen(false);
            modals.setProjectSettingsSection?.('general');
          }}
        >
          <ProjectSettings
            manifest={manifestData || DEFAULT_PROJECT_MANIFEST}
            initialSection={modals.projectSettingsSection || 'general'}
            onSave={handleSaveManifest}
            onOpenHudStudio={() => handleRailToolSelect('hud-editor')}
            onOpenAvatarViewer={() => modals.setAvatarViewerOpen(true)}
            onClose={() => {
              modals.setProjectSettingsOpen(false);
              modals.setProjectSettingsSection?.('general');
            }}
          />
        </ErrorBoundary>
      )}
      {modals.avatarViewerOpen && (
        <ErrorBoundary
          toolName="Avatar Archive Viewer"
          onReset={() => {
            modals.setAvatarViewerOpen(false);
            modals.setAvatarViewerData(null);
          }}
        >
          <Suspense fallback={null}>
            <AvatarArchiveViewer
              projectManifest={manifestData || DEFAULT_PROJECT_MANIFEST}
              initialBytes={modals.avatarViewerData?.bytes || null}
              initialFileName={modals.avatarViewerData?.fileName || ''}
              onOpenSaveBindings={async () => {
                modals.setAvatarViewerOpen(false);
                if (zip) {
                  let entry = findEntryByPath('data/state-schema.json');
                  if (!entry) {
                    await writeFile('data/state-schema.json', '[]');
                    refreshPackageView();
                    entry = findEntryByPath('data/state-schema.json');
                  }
                  if (entry) openFileRef.current?.(entry);
                } else {
                  handleRailToolSelect('game-database-editor');
                }
              }}
              onOpenByocSettings={() => {
                modals.setAvatarViewerOpen(false);
                modals.setProjectSettingsOpen(true);
              }}
              onClose={() => {
                modals.setAvatarViewerOpen(false);
                modals.setAvatarViewerData(null);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      {modals.portalEditorOpen && (
        <ErrorBoundary toolName="Portal Editor" onReset={() => modals.setPortalEditorOpen(false)}>
          <PortalEditor
            portals={mapPortals}
            availableMaps={manifestData?.maps || []}
            portalsByMap={portalsByMap}
            currentMapId={activeMapPath ? activeMapPath.split('/')[1] || null : null}
            onAdd={portal => {
              if (!zip || !activeMapPath) return;
              const cleanMap = stripMapSidecars(activeMapData);
              const targetUri = portal.targetUri || portal.url || null;
              const next = {
                ...cleanMap,
                sprites: [
                  ...(cleanMap.sprites || []),
                  {
                    id: portal.id,
                    type: 'furniture/portal',
                    pos: [portal.x, portal.y, portal.z],
                    zones: !targetUri && portal.targetMap ? [portal.targetMap] : [],
                    targetPortal: !targetUri ? portal.targetPortal || null : null,
                    ...(targetUri ? { targetUri } : {}),
                    facing: 'Down',
                  },
                ],
              };
              return commitMapModalMutation({
                bus: toolCore?.bus,
                mapPath: activeMapPath,
                prevMap: cleanMap,
                nextMap: next,
                name: 'portal.add',
                label: `Add portal ${portal.id || ''}`.trim(),
                writeFile,
                setActiveMapData,
              }).then(() => {
                bumpQuest('changed');
                bumpQuest('linkedPortal');
                modals.setPortalEditorOpen(false);
                toast('Portal added');
              });
            }}
            onUpdate={(portalId, updates) => {
              if (!zip || !activeMapPath) return;
              const cleanMap = stripMapSidecars(activeMapData);
              const { x, y, z, targetMap, targetPortal, targetUri, url, ...restUpdates } =
                updates || {};
              const next = {
                ...cleanMap,
                sprites: (cleanMap.sprites || []).map(s => {
                  if (s.id !== portalId) return s;
                  const prevPos = Array.isArray(s.pos) ? s.pos : [0, 0, 0];
                  const nextPos = [
                    x !== undefined ? x : (prevPos[0] ?? 0),
                    y !== undefined ? y : (prevPos[1] ?? 0),
                    z !== undefined ? z : (prevPos[2] ?? 0),
                  ];
                  const resolvedUri = targetUri !== undefined ? targetUri : url;
                  const updated = {
                    ...s,
                    ...restUpdates,
                    pos: nextPos,
                    zones: targetMap !== undefined ? (targetMap ? [targetMap] : []) : s.zones,
                    targetPortal:
                      targetPortal !== undefined ? targetPortal : s.targetPortal || null,
                  };
                  if (resolvedUri !== undefined) {
                    if (resolvedUri) updated.targetUri = resolvedUri;
                    else delete updated.targetUri;
                    delete updated.url;
                  }
                  return updated;
                }),
              };
              return commitMapModalMutation({
                bus: toolCore?.bus,
                mapPath: activeMapPath,
                prevMap: cleanMap,
                nextMap: next,
                name: 'portal.update',
                label: `Update portal ${portalId}`,
                writeFile,
                setActiveMapData,
              }).then(() => {
                toast('Portal updated');
              });
            }}
            onDelete={portalId => {
              if (!zip || !activeMapPath) return;
              const cleanMap = stripMapSidecars(activeMapData);
              const next = {
                ...cleanMap,
                sprites: (cleanMap.sprites || []).filter(s => s.id !== portalId),
              };
              return commitMapModalMutation({
                bus: toolCore?.bus,
                mapPath: activeMapPath,
                prevMap: cleanMap,
                nextMap: next,
                name: 'portal.delete',
                label: `Delete portal ${portalId}`,
                writeFile,
                setActiveMapData,
              }).then(() => {
                toast('Portal deleted');
              });
            }}
            onClose={() => modals.setPortalEditorOpen(false)}
          />
        </ErrorBoundary>
      )}
      {modals.behaviorEditorOpen &&
        (() => {
          const activeBehaviorObj =
            mapObjects.find(o => o?.id === modals.selectedBehaviorObjectId) ||
            mapObjects[0] ||
            null;
          return (
            <ErrorBoundary
              toolName="Behavior Editor"
              onReset={() => modals.setBehaviorEditorOpen(false)}
            >
              <BehaviorEditor
                object={activeBehaviorObj}
                objects={mapObjects}
                onSelectObject={modals.setSelectedBehaviorObjectId}
                onSave={data => {
                  if (!zip || !activeMapPath || !activeBehaviorObj) return;
                  const cleanMap = stripMapSidecars(activeMapData);
                  const next = {
                    ...cleanMap,
                    objects: (cleanMap.objects || []).map(o =>
                      o.id === activeBehaviorObj.id
                        ? { ...o, behaviors: data.behaviors, scripts: data.scripts }
                        : o
                    ),
                  };
                  return commitMapModalMutation({
                    bus: toolCore?.bus,
                    mapPath: activeMapPath,
                    prevMap: cleanMap,
                    nextMap: next,
                    name: 'behavior.save',
                    label: `Update behaviors on ${activeBehaviorObj.id}`,
                    writeFile,
                    setActiveMapData,
                  }).then(() => {
                    modals.setBehaviorEditorOpen(false);
                    toast('Behavior saved');
                  });
                }}
                onClose={() => modals.setBehaviorEditorOpen(false)}
              />
            </ErrorBoundary>
          );
        })()}
      {modals.lightEditorOpen && (
        <ErrorBoundary toolName="Light Editor" onReset={() => modals.setLightEditorOpen(false)}>
          <LightEditor
            lights={mapLights.map(toLightEditor)}
            onAdd={light => {
              if (!zip || !activeMapPath) return;
              const cleanMap = stripMapSidecars(activeMapData);
              const next = { ...cleanMap, lights: [...(cleanMap.lights || []), toMapLight(light)] };
              return commitMapModalMutation({
                bus: toolCore?.bus,
                mapPath: activeMapPath,
                prevMap: cleanMap,
                nextMap: next,
                name: 'light.add',
                label: `Add light ${light?.id || ''}`.trim(),
                writeFile,
                setActiveMapData,
              }).then(() => {
                modals.setLightEditorOpen(false);
                toast('Light added');
              });
            }}
            onUpdate={(lightId, updates) => {
              if (!zip || !activeMapPath) return;
              const cleanMap = stripMapSidecars(activeMapData);
              const next = {
                ...cleanMap,
                lights: (cleanMap.lights || []).map(l =>
                  l.id === lightId ? toMapLight(updates, l) : l
                ),
              };
              return commitMapModalMutation({
                bus: toolCore?.bus,
                mapPath: activeMapPath,
                prevMap: cleanMap,
                nextMap: next,
                name: 'light.update',
                label: `Update light ${lightId}`,
                writeFile,
                setActiveMapData,
              }).then(() => {
                toast('Light updated');
              });
            }}
            onDelete={lightId => {
              if (!zip || !activeMapPath) return;
              const cleanMap = stripMapSidecars(activeMapData);
              const next = {
                ...cleanMap,
                lights: (cleanMap.lights || []).filter(l => l.id !== lightId),
              };
              return commitMapModalMutation({
                bus: toolCore?.bus,
                mapPath: activeMapPath,
                prevMap: cleanMap,
                nextMap: next,
                name: 'light.delete',
                label: `Delete light ${lightId}`,
                writeFile,
                setActiveMapData,
              }).then(() => {
                toast('Light deleted');
              });
            }}
            onClose={() => modals.setLightEditorOpen(false)}
          />
        </ErrorBoundary>
      )}
      {playtest.sceneTestOpen && (
        <SceneTest
          mapId={
            playtest.activeSceneMapId ||
            manifestData?.initialZones?.[0] ||
            manifestData?.maps?.[0] ||
            'battle'
          }
          mode={playtest.activeSceneModeId}
          zip={zip}
          scope={playtest.sceneTestScope}
          spawnOverride={playtest.sceneTestSpawnOverride}
          onClose={playtest.stopSceneTest}
          onInspectTarget={target => {
            playtest.stopSceneTest();
            if (!target) return;
            if (target.kind === 'portal') {
              handleRailToolSelect('portal-editor');
              toast(`Inspecting portal: ${target.label}`);
              return;
            }
            const entry = target.path ? findEntryByPath(target.path) : null;
            if (entry) {
              openPackageAsset(target.path, entry);
              toast(`Inspecting ${target.label} (${target.path})`);
              return;
            }
            const mapPath = target.zoneId ? `maps/${target.zoneId}/map.json` : null;
            const mapFallback = mapPath ? findEntryByPath(mapPath) : null;
            if (mapFallback) {
              openPackageAsset(mapPath, mapFallback);
              toast(`Opened zone ${target.zoneId} for ${target.label}`);
            } else {
              toast(`Could not locate ${target.path || target.label} in this package.`);
            }
          }}
          onError={err => toast(`Scene test error: ${err.message}`)}
        />
      )}

      {saveStatus.kind !== 'idle' && (
        <div
          className={`editor-save-status editor-save-status--${saveStatus.kind}`}
          role="status"
          aria-live="polite"
        >
          {saveStatus.message}
        </div>
      )}
    </>
  );
}

export default EditorModals;
