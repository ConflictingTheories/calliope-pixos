import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import { SKYBOX_PRESETS as CORE_SKYBOX_PRESETS } from 'pixospritz-core/engine/core/render/lighting/SkyboxManager.js';
import { listPixelVfx } from 'pixospritz-core/engine/core/vfx/PixelVfxLibrary.js';
import { SKYBOX_PRESETS as EDITOR_SKYBOX_PRESETS } from '../../tools/map-editor/render/mapWebGLRenderer.js';
import { VfxPicker } from '../components/VfxPicker.jsx';
import {
  AtmosphereAndLensPanel,
  ENGINE_ATMOSPHERE_PRESETS,
} from '../../tools/map-editor/panels/AtmosphereAndLensPanel.jsx';

describe('Ecosystem parity audit regressions (editor)', () => {
  it('shares the exact canonical SKYBOX_PRESETS reference between core-js and mapWebGLRenderer', () => {
    expect(EDITOR_SKYBOX_PRESETS).toBe(CORE_SKYBOX_PRESETS);
  });

  it('VfxPicker exposes PixelVfxLibrary presets and preserves custom values', () => {
    const onChange = vi.fn();
    const { container } = render(
      <VfxPicker value="custom_boss_aura" onChange={onChange} showPreview={false} />
    );
    const select = container.querySelector('select');
    const optionValues = Array.from(select.querySelectorAll('option')).map(o => o.value);
    expect(optionValues).toContain('custom_boss_aura');
    // Verify library presets beyond the legacy 11 are present
    const libraryIds = listPixelVfx().map(fx => fx.id);
    expect(optionValues).toContain('supernova');
    expect(optionValues).toContain('holy_beam');
    expect(libraryIds.length).toBeGreaterThan(20);
  });

  it('AtmosphereAndLensPanel safely edits string atmosphere presets and exposes all retro post-FX', () => {
    let mapState = { atmosphere: 'dusk', postProcessing: {} };
    const setMap = vi.fn(updater => {
      mapState = typeof updater === 'function' ? updater(mapState) : updater;
    });
    const setDirty = vi.fn();

    const { getByLabelText, getByText } = render(
      <AtmosphereAndLensPanel map={mapState} setMap={setMap} setDirty={setDirty} />
    );

    expect(ENGINE_ATMOSPHERE_PRESETS.length).toBe(10);
    expect(ENGINE_ATMOSPHERE_PRESETS.some(p => p.id === 'noir')).toBe(true);
    expect(getByText('Engine Atmosphere Presets')).toBeTruthy();

    // Toggling a new post-FX effect works
    const scanlinesBox = getByLabelText('Scanlines');
    fireEvent.click(scanlinesBox);
    expect(mapState.postProcessing.scanlines.enabled).toBe(true);

    // Editing atmosphere on a string preset resolves it instead of spreading string chars
    const eclipseBtn = getByText('Eclipse');
    fireEvent.click(eclipseBtn);
    expect(mapState.atmosphere.preset).toBe('eclipse');
    expect(mapState.atmosphere['0']).toBeUndefined();
  });
});
