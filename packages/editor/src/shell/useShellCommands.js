import { useEffect } from 'react';
import { keymap } from './commands/keymap.js';
import { commands } from './commands/commands.js';
import { FORMAT_MODES } from './perspectives.js';
import { isToolAvailable } from './toolRegistry.js';

/**
 * Registers all global shell, project, tool, and intent commands with the
 * command palette & single global keydown dispatcher.
 * @param {{ modals: any, exportPipeline: any, playtest: any, sessionRef: any, [key: string]: any }} options - Options object.
 */
export function useShellCommands({
  modals,
  exportPipeline,
  playtest,
  sessionRef,
  activeMapPathRef,
  manifestDataRef,
  activeTabIdRef,
  dirtyPathsRef,
  flushDirtySavesRef,
  handleRailToolSelectRef,
  handleUndoLastIntentRef,
  handleRedoLastIntentRef,
  handleOpenFolderProjectRef,
  toast,
}) {
  useEffect(() => {
    const getDefaultMapId = () => {
      const activePath = activeMapPathRef.current || '';
      const activeMapMatch = activePath.match(/(?:^|\/)maps\/([^/]+)\//);
      return (
        activeMapMatch?.[1] ||
        manifestDataRef.current?.initialZones?.[0] ||
        manifestDataRef.current?.maps?.[0] ||
        ''
      );
    };

    const offList = [
      commands.register({
        id: 'shell.command-palette',
        title: 'Open command palette',
        group: 'shell',
        shortcut: 'ctrl+k',
        run: () => modals.setPaletteOpen(true),
      }),
      commands.register({
        id: 'shell.global-search',
        title: 'Search project content',
        group: 'shell',
        shortcut: 'ctrl+p',
        run: () => modals.setGlobalSearchOpen(true),
      }),
      commands.register({
        id: 'pack.export',
        title: 'Export PixoPack (.pxpack)…',
        group: 'project',
        run: () => exportPipeline.setPackExportOpen(true),
      }),
      commands.register({
        id: 'pack.import',
        title: 'Import PixoPack (.pxpack)…',
        group: 'project',
        run: () => modals.openPackImport(null),
      }),
      commands.register({
        id: 'project.pack-plugins',
        title: 'Packs & Script Libraries (pixos.lib)…',
        group: 'project',
        run: () => handleRailToolSelectRef.current?.('pack-plugins'),
      }),
      commands.register({
        id: 'project.open-folder',
        title: 'Open Local Folder Workspace (Git)…',
        group: 'project',
        run: () => void handleOpenFolderProjectRef?.current?.(),
      }),
      commands.register({
        id: 'project.settings',
        title: 'Project Settings…',
        group: 'project',
        run: () => modals.setProjectSettingsOpen(true),
      }),
      commands.register({
        id: 'tools.avatar-viewer',
        title: 'Universal Avatar (.pxa) Viewer…',
        group: 'tools',
        run: () =>
          handleRailToolSelectRef.current
            ? handleRailToolSelectRef.current('avatar-viewer')
            : modals.setAvatarViewerOpen(true),
      }),
      commands.register({
        id: 'project.mode-editor',
        title: 'Mode Editor…',
        group: 'project',
        run: () => handleRailToolSelectRef.current?.('mode-editor'),
      }),
      commands.register({
        id: 'project.network-editor',
        title: 'Network & Multiplayer…',
        group: 'project',
        run: () => handleRailToolSelectRef.current?.('network-editor'),
      }),
      commands.register({
        id: 'project.update-tracker',
        title: 'Update History…',
        group: 'project',
        run: () => handleRailToolSelectRef.current?.('update-tracker'),
      }),
      commands.register({
        id: 'project.triggers-drawer',
        title: 'Triggers & Script References…',
        group: 'project',
        run: () => modals.setTriggerDrawerOpen(true),
      }),
      commands.register({
        id: 'tools.import-standard-assets',
        title: 'Import Tiled / LDtk / Aseprite / glTF…',
        group: 'tools',
        run: () => modals.setAssetImportOpen(true),
      }),
      commands.register({
        id: 'intent.new-npc',
        title: 'New NPC Character (Sprite + Talk Script)…',
        group: 'world',
        run: () => {
          if (!sessionRef.current?.zip) {
            toast('Open or create a package first.');
            return;
          }
          const defaultMapId = getDefaultMapId();
          modals.setNewNpcContext(defaultMapId ? { mapId: defaultMapId } : null);
          modals.setNewNpcDialogOpen(true);
        },
      }),
      commands.register({
        id: 'intent.new-room',
        title: 'New Room / Map (Map + Cells + Optional Portal)…',
        group: 'world',
        run: () => {
          if (!sessionRef.current?.zip) {
            toast('Open or create a package first.');
            return;
          }
          const sourceMapId = getDefaultMapId();
          modals.setNewRoomContext(sourceMapId ? { sourceMapId } : null);
          modals.setNewRoomDialogOpen(true);
        },
      }),
      commands.register({
        id: 'intent.new-portal',
        title: 'New Portal / Room Link (One-Way or Two-Way)…',
        group: 'world',
        run: () => {
          if (!sessionRef.current?.zip) {
            toast('Open or create a package first.');
            return;
          }
          const defaultMapId = getDefaultMapId();
          modals.setNewPortalContext(defaultMapId ? { mapId: defaultMapId } : null);
          modals.setNewPortalDialogOpen(true);
        },
      }),
      commands.register({
        id: 'intent.new-quest',
        title: 'New Quest (Script + Quest Journal Entry)…',
        group: 'world',
        run: () => {
          if (!sessionRef.current?.zip) {
            toast('Open or create a package first.');
            return;
          }
          modals.setNewQuestDialogOpen(true);
        },
      }),
      commands.register({
        id: 'intent.undo-last',
        title: 'Undo Last Intent Action (NPC / Room / Portal / Quest)',
        group: 'world',
        run: () => handleUndoLastIntentRef.current?.(),
      }),
      commands.register({
        id: 'intent.redo-last',
        title: 'Redo Last Intent Action (NPC / Room / Portal / Quest)',
        group: 'world',
        run: () => handleRedoLastIntentRef.current?.(),
      }),
      commands.register({
        id: 'tools.shader-editor',
        title: 'Shader Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('shader-editor'),
      }),
      commands.register({
        id: 'tools.portal-editor',
        title: 'Portal Editor…',
        group: 'tools',
        run: () => {
          if (handleRailToolSelectRef.current) {
            handleRailToolSelectRef.current('portal-editor');
          } else {
            modals.setPortalEditorOpen(true);
          }
        },
      }),
      commands.register({
        id: 'tools.behavior-editor',
        title: 'Behavior Editor…',
        group: 'tools',
        run: () => {
          if (handleRailToolSelectRef.current) {
            handleRailToolSelectRef.current('behavior-editor');
          } else {
            modals.setBehaviorEditorOpen(true);
          }
        },
      }),
      commands.register({
        id: 'tools.light-editor',
        title: 'Light Editor…',
        group: 'tools',
        run: () => {
          if (handleRailToolSelectRef.current) {
            handleRailToolSelectRef.current('light-editor');
          } else {
            modals.setLightEditorOpen(true);
          }
        },
      }),
      commands.register({
        id: 'tools.scene-test',
        title: 'Test Scene…',
        group: 'tools',
        shortcut: 'ctrl+t',
        run: async () => {
          await flushDirtySavesRef.current?.();
          const tabId = activeTabIdRef.current;
          if (typeof tabId === 'string') {
            const match = tabId.match(/(?:^|\/)maps\/([^/]+)\//);
            if (match && match[1]) {
              playtest.setActiveSceneMapId(match[1]);
            }
          }
          playtest.setSceneTestScope('scene');
          playtest.setSceneTestOpen(true);
        },
      }),
      commands.register({
        id: 'tools.menu-editor',
        title: 'Menu Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('menu-editor'),
      }),
      commands.register({
        id: 'tools.hud-editor',
        title: 'HUD & UI Theme Studio…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('hud-editor'),
      }),
      commands.register({
        id: 'tools.skybox-editor',
        title: 'Skybox presets…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('skybox-editor'),
      }),
      commands.register({
        id: 'tools.world-overview',
        title: 'World Overview…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('world-overview'),
      }),
      commands.register({
        id: 'tools.map-editor',
        title: 'Map Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('map-editor'),
      }),
      commands.register({
        id: 'tools.sprite-editor',
        title: 'Sprite Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('sprite-editor'),
      }),
      commands.register({
        id: 'tools.tileset-editor',
        title: 'Tileset Studio…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('tileset-editor'),
      }),
      commands.register({
        id: 'tools.tile-editor',
        title: 'Tileset Studio: Tile Composer…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('tile-editor'),
      }),
      commands.register({
        id: 'tools.geometry-editor',
        title: 'Tileset Studio: Geometry Bricks…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('geometry-editor'),
      }),
      commands.register({
        id: 'tools.script-editor',
        title: 'Script Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('script-editor'),
      }),
      commands.register({
        id: 'tools.cutscene-tool',
        title: 'Cutscene Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('cutscene-tool'),
      }),
      commands.register({
        id: 'tools.character-builder',
        title: 'Character Designer…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('character-builder'),
      }),
      commands.register({
        id: 'tools.game-database-editor',
        title: 'State & World Database…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('game-database-editor'),
      }),
      commands.register({
        id: 'tools.vfx-skill-editor',
        title: 'VFX & Skill Editor…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('vfx-skill-editor'),
      }),
      commands.register({
        id: 'tools.sprite-baker',
        title: '3D Sprite Baker…',
        group: 'tools',
        run: () => handleRailToolSelectRef.current?.('sprite-baker'),
      }),
      ...(isToolAvailable('ai-generator')
        ? [
            commands.register({
              id: 'tools.ai-generator',
              title: 'AI Asset Generator…',
              group: 'tools',
              run: () => handleRailToolSelectRef.current?.('ai-generator'),
            }),
          ]
        : []),
      commands.register({
        id: 'shell.cycle-format-mode',
        title: 'Cycle Studio Format Mode (Game / Visual Novel / Movie)',
        group: 'shell',
        shortcut: 'ctrl+shift+m',
        run: () => {
          document.dispatchEvent(new CustomEvent('px:cycle-format-mode'));
        },
      }),
      ...FORMAT_MODES.map(mode =>
        commands.register({
          id: `shell.format-mode.${mode.id}`,
          title: `Format Mode: ${mode.label}`,
          group: 'shell',
          run: () => {
            document.dispatchEvent(
              new CustomEvent('px:set-format-mode', { detail: { modeId: mode.id } })
            );
          },
        })
      ),
      commands.register({
        id: 'shell.shortcuts',
        title: 'Keyboard shortcuts',
        group: 'shell',
        shortcut: 'shift+?',
        run: () => modals.setShortcutsOpen(true),
      }),
      commands.register({
        id: 'shell.save',
        title: 'Save',
        group: 'shell',
        shortcut: 'ctrl+s',
        run: () => {
          document.dispatchEvent(
            new CustomEvent('px:shell-save', {
              detail: { tabId: activeTabIdRef.current },
            })
          );
        },
      }),
      commands.register({
        id: 'shell.save-all',
        title: 'Save All',
        group: 'shell',
        shortcut: 'ctrl+shift+s',
        run: () => {
          for (const tabId of dirtyPathsRef.current) {
            document.dispatchEvent(new CustomEvent('px:shell-save', { detail: { tabId } }));
          }
        },
      }),
    ];

    const onKeyDown = e => {
      if (playtest.sceneTestOpenRef.current) return;
      keymap.handleKeyDown(e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      for (const off of offList) off();
    };
  }, []);
}

export default useShellCommands;
