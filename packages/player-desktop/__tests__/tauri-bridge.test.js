// @vitest-environment node
import { describe, it, expect, vi } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  createTauriDesktopBridge,
  fromBase64,
  installTauriDesktopBridge,
  toBase64,
} from '../src/tauriBridge.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const pkgRoot = path.resolve(__dirname, '..');

describe('Tauri v2 Desktop Bridge & Scaffold', () => {
  it('exposes the full canonical window.pixosDesktop IPC contract', () => {
    const bridge = createTauriDesktopBridge({
      invoke: vi.fn(async () => null),
      listen: vi.fn(async () => () => {}),
    });

    const expectedMethods = [
      'isDesktop',
      'offlineMode',
      'getAppMode',
      'switchMode',
      'openStudioWindow',
      'openConsoleWindow',
      'openProjectDialog',
      'saveProjectFile',
      'exportExecutable',
      'onLoadGame',
      'onLoadAvatar',
      'readLocalFile',
      'getBundledGame',
      'getSaveDir',
      'listSaves',
      'getPendingFiles',
      'readSave',
      'writeSave',
      'deleteSave',
      'listAvatars',
      'readAvatar',
      'writeAvatar',
      'openAvatarDialog',
      'toggleFullscreen',
      'onFullscreenChange',
      'quit',
    ];

    for (const key of expectedMethods) {
      expect(bridge).toHaveProperty(key);
    }
    expect(bridge.runtime).toBe('tauri-v2');
  });

  it('marshals binary archives and saves cleanly via base64 + Tauri invoke', async () => {
    const invoke = vi.fn(async (cmd, args) => {
      if (cmd === 'read_local_file') {
        return {
          path: args.filePath,
          name: 'haven.pxz',
          bytesBase64: toBase64(new Uint8Array([80, 75, 3, 4])),
        };
      }
      if (cmd === 'get_bundled_game') {
        return { path: '/Applications/MyGame.app/Contents/Resources/game.pxz' };
      }
      if (cmd === 'read_save') {
        if (args.slot === 'missing') return null;
        if (args.slot === 'bad') return '{not json';
        return '{"hp":100,"zone":"haven"}';
      }
      return true;
    });
    const listeners = new Map();
    const listen = vi.fn(async (evt, cb) => {
      listeners.set(evt, cb);
      return () => listeners.delete(evt);
    });

    const bridge = createTauriDesktopBridge({ invoke, listen });

    const bundled = await bridge.getBundledGame();
    expect(bundled).toEqual({ path: '/Applications/MyGame.app/Contents/Resources/game.pxz' });

    await bridge.saveProjectFile('game.pxz', new Uint8Array([1, 2, 3, 4]));
    expect(invoke).toHaveBeenCalledWith('save_project_file', {
      suggestedName: 'game.pxz',
      bytesBase64: toBase64(new Uint8Array([1, 2, 3, 4])),
    });

    const readBytes = await bridge.readLocalFile('/tmp/haven.pxz');
    expect(readBytes).toBeInstanceOf(Uint8Array);
    expect(Array.from(readBytes)).toEqual([80, 75, 3, 4]);
    expect(fromBase64(toBase64('hello')).length).toBe(5);

    await bridge.writeSave('slot1', { hp: 100 });
    expect(invoke).toHaveBeenCalledWith('write_save', {
      slot: 'slot1',
      data: '{"hp":100}',
    });

    expect(await bridge.readSave('slot1')).toEqual({ ok: true, data: { hp: 100, zone: 'haven' } });
    expect(await bridge.readSave('missing')).toEqual({ ok: false, data: null });
    expect(await bridge.readSave('bad')).toEqual({ ok: false, data: null });

    const onGame = vi.fn();
    const unsub = bridge.onLoadGame(onGame);
    await new Promise(resolve => setTimeout(resolve, 0));
    listeners.get('load-game')?.({ payload: '/games/demo.pxz' });
    expect(onGame).toHaveBeenCalledWith('/games/demo.pxz');
    unsub();
    expect(listeners.has('load-game')).toBe(false);
  });

  it('auto-installs window.pixosDesktop when __TAURI_INTERNALS__ is present', () => {
    const fakeWin = { __TAURI_INTERNALS__: { invoke: vi.fn() } };
    const installed = installTauriDesktopBridge(fakeWin);
    expect(installed).toBeTruthy();
    expect(fakeWin.pixosDesktop.runtime).toBe('tauri-v2');
  });

  it('has valid Tauri v2 config, capabilities, icons, Cargo.toml, and async dialog Rust commands', () => {
    const tauriConf = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'src-tauri', 'tauri.conf.json'), 'utf8')
    );
    expect(tauriConf.identifier).toBe('com.pixospritz.desktop');
    expect(tauriConf.build.devUrl).toBe('http://localhost:3000');
    expect(tauriConf.build.beforeDevCommand).toContain('dev:console');
    expect(tauriConf.build.beforeBuildCommand).toContain('--target=player');
    expect(tauriConf.build.frontendDist).toBe('../dist-player');
    expect(tauriConf.app.withGlobalTauri).toBe(false);
    expect(tauriConf.app.windows[0].url).toBe('console/index.html');
    expect(tauriConf.bundle.icon).toContain('icons/icon.png');
    expect(fs.existsSync(path.join(pkgRoot, 'src-tauri', 'icons', 'icon.png'))).toBe(true);
    expect(tauriConf.bundle.fileAssociations.map(f => f.ext[0])).toEqual(['pxz', 'pxpack', 'pxa']);

    const tauriStudioConf = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, 'src-tauri', 'tauri.studio.conf.json'), 'utf8')
    );
    expect(tauriStudioConf.productName).toBe('PixoSpritz Studio');
    expect(tauriStudioConf.identifier).toBe('com.pixospritz.studio');
    expect(tauriStudioConf.build.beforeBuildCommand).toContain('--target=studio');
    expect(tauriStudioConf.build.frontendDist).toBe('../dist-studio');
    expect(tauriStudioConf.app.withGlobalTauri).toBe(false);
    expect(tauriStudioConf.app.security?.csp).toContain("object-src 'none'");
    expect(tauriStudioConf.app.windows[0].url).toBe('editor/index.html');

    const libRs = fs.readFileSync(path.join(pkgRoot, 'src-tauri', 'src', 'lib.rs'), 'utf8');
    expect(libRs).toContain('is_standalone');
    expect(libRs).toContain('player-runtime');
    expect(libRs).toContain('async fn open_project_dialog');
    expect(libRs).toContain('async fn open_avatar_dialog');
    expect(libRs).toContain('async fn save_project_file');
    expect(libRs).toContain('async fn export_executable');
    for (const cmd of [
      'get_app_mode',
      'switch_mode',
      'open_project_dialog',
      'save_project_file',
      'export_executable',
      'read_local_file',
      'list_saves',
      'write_save',
      'write_avatar',
      'toggle_fullscreen',
      'quit_app',
    ]) {
      expect(libRs).toContain(cmd);
    }
  });
});
