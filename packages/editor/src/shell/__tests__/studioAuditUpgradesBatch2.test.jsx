import { describe, expect, it, vi } from 'vitest';
import { render, renderHook, act, fireEvent } from '@testing-library/react';
import { useUndoHistory } from '../../shared/hooks/useUndoHistory.js';
import { formatShortcut } from '../commands/keymap.js';
import { attachContextLossHandlers, releaseWebGLContext } from '../../shared/webglUtils.js';
import NetworkEditor from '../../tools/world-inspectors/NetworkEditor.jsx';
import HudEditorTool from '../../tools/hud-editor/HudEditorTool.jsx';
import { MapViewportBar } from '../../tools/map-editor/panels/MapViewportBar.jsx';

describe('Studio Audit Upgrades — Batch 2 Regressions', () => {
  it('formatShortcut renders macOS glyphs on Apple platforms and Ctrl+ elsewhere', () => {
    expect(formatShortcut('Ctrl+S', true)).toBe('⌘S');
    expect(formatShortcut('Ctrl+Shift+Z', true)).toBe('⇧⌘Z');
    expect(formatShortcut('Ctrl+Alt+K', true)).toBe('⌥⌘K');
    expect(formatShortcut('Ctrl+S', false)).toBe('Ctrl+S');
    expect(formatShortcut('Ctrl+Shift+Z', false)).toBe('Ctrl+Shift+Z');
  });

  it('useUndoHistory safely handles non-cloneable values and memoizes its handle', () => {
    const { result, rerender } = renderHook(() =>
      useUndoHistory({ label: 'initial', fn: () => 'ok' })
    );
    const firstHandle = result.current;
    rerender();
    expect(result.current).toBe(firstHandle);

    act(() => {
      result.current.commit({ label: 'updated', fn: () => 'ok2' });
    });
    expect(result.current.current.label).toBe('updated');
    expect(result.current.canUndo).toBe(true);
  });

  it('webglUtils attaches context-loss handlers and releases contexts safely', () => {
    const canvas = document.createElement('canvas');
    const onLost = vi.fn();
    const onRestored = vi.fn();
    const detach = attachContextLossHandlers(canvas, onLost, onRestored);

    const lostEvent = new Event('webglcontextlost', { cancelable: true });
    canvas.dispatchEvent(lostEvent);
    expect(lostEvent.defaultPrevented).toBe(true);
    expect(onLost).toHaveBeenCalledTimes(1);

    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);

    detach();
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(onRestored).toHaveBeenCalledTimes(1);

    const loseContext = vi.fn();
    releaseWebGLContext({
      isContextLost: () => false,
      getExtension: name => (name === 'WEBGL_lose_context' ? { loseContext } : null),
    });
    expect(loseContext).toHaveBeenCalledTimes(1);
  });

  it('HudEditorTool dispatches px:tool-dirty when edited', () => {
    const events = [];
    const listener = e => events.push(e.detail);
    document.addEventListener('px:tool-dirty', listener);

    const { getByRole } = render(
      <HudEditorTool manifest={{ title: 'Test' }} onSaveManifest={vi.fn()} tabId="hud-editor" />
    );
    fireEvent.click(getByRole('button', { name: /Reset Defaults/i }));

    document.removeEventListener('px:tool-dirty', listener);
    expect(events.some(d => d.path === 'hud-editor' && d.dirty === true)).toBe(true);
  });

  it('NetworkEditor supports Zone Chat toggle and cleans up test WebSocket on unmount', () => {
    const closeSpy = vi.fn();
    const OriginalWebSocket = globalThis.WebSocket;
    globalThis.WebSocket = vi.fn(function MockWS() {
      this.close = closeSpy;
    });

    try {
      const onSave = vi.fn();
      const { getByLabelText, getByRole, unmount } = render(
        <NetworkEditor network={{ enabled: true }} onSave={onSave} onClose={vi.fn()} embedded />
      );
      const chatCheckbox = getByLabelText(/Enable live multiplayer Zone Chat/i);
      expect(chatCheckbox.checked).toBe(true);
      fireEvent.click(chatCheckbox);
      expect(chatCheckbox.checked).toBe(false);

      fireEvent.click(getByRole('button', { name: /^Test$/i }));
      unmount();
      expect(closeSpy).toHaveBeenCalledTimes(1);
    } finally {
      globalThis.WebSocket = OriginalWebSocket;
    }
  });

  it('MapViewportBar exposes 1-click 2.5HD Look Presets and invokes onApplyLookPreset', () => {
    const onApplyLookPreset = vi.fn();
    const { getByLabelText } = render(
      <MapViewportBar
        editorMode="tiles"
        currentTool="paint"
        leftPanelOpen
        onToggleLeftPanel={vi.fn()}
        rightPanelOpen={false}
        onToggleRightPanel={vi.fn()}
        hasActiveInspector={false}
        viewMode="3D"
        onRecenter={vi.fn()}
        onSwitch3D={vi.fn()}
        onSwitch2D={vi.fn()}
        showGrid
        onToggleGrid={vi.fn()}
        skyboxEnabled
        onToggleSkybox={vi.fn()}
        lightsEnabled
        onToggleLights={vi.fn()}
        viewFlags={{ shadows: true, textures: true, atmosphere: true, wireframe: false }}
        onToggleViewFlag={vi.fn()}
        activeLookPresetId=""
        onApplyLookPreset={onApplyLookPreset}
      />
    );

    const select = getByLabelText('2.5HD Look Preset');
    fireEvent.change(select, { target: { value: 'golden_hour' } });
    expect(onApplyLookPreset).toHaveBeenCalledTimes(1);
    expect(onApplyLookPreset.mock.calls[0][0].id).toBe('golden_hour');
  });
});
