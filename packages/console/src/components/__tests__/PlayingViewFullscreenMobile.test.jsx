// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import PlayingView from '../PlayingView.jsx';

vi.mock('pixospritz-core', () => ({
  default: ({ showTouchControls }) => (
    <div data-testid="mock-pixos-client" data-touch-mode={String(showTouchControls)} />
  ),
}));

function makeProps(overrides = {}) {
  return {
    frameRef: { current: null },
    version: '1.0.0',
    gameTitle: 'Test Cartridge',
    activeManifest: { title: 'Test Cartridge' },
    viewport: { width: 1280, height: 720 },
    manifestUrl: '/demos/test/manifest.json',
    activePxzUrl: null,
    gameFile: null,
    preValidatedArchive: null,
    isChromeless: false,
    embedMode: false,
    standaloneMode: false,
    muted: false,
    onToggleMute: vi.fn(),
    touchPadMode: 'auto',
    onToggleTouchPad: vi.fn(),
    isFullscreen: false,
    onToggleFullscreen: vi.fn(),
    showSaveDrawer: false,
    onToggleSaveDrawer: vi.fn(),
    showControls: false,
    onToggleControls: vi.fn(),
    saveSlots: [],
    maxSaveSlots: 3,
    activeAvatarName: null,
    cardAvatars: [],
    activeAvatarId: null,
    accountSignedIn: false,
    saveNotice: '',
    onSaveSlot: vi.fn(),
    onLoadSlot: vi.fn(),
    onDeleteSlot: vi.fn(),
    onSelectAvatar: vi.fn(),
    onTriggerAvatarPicker: vi.fn(),
    onExportPxa: vi.fn(),
    onPushCloudCard: vi.fn(),
    onPullCloudCard: vi.fn(),
    onCloseSaveDrawer: vi.fn(),
    onCloseControls: vi.fn(),
    onReturnToLauncher: vi.fn(),
    onEngineReady: vi.fn(),
    ...overrides,
  };
}

describe('PlayingView mobile & fullscreen layout', () => {
  it('preserves aspectRatio in windowed desktop mode and omits is-fullscreen', () => {
    const { container } = render(<PlayingView {...makeProps({ isFullscreen: false })} />);
    const frame = container.querySelector('.console-frame');
    const screen = container.querySelector('.screen-container');
    expect(frame.classList.contains('is-fullscreen')).toBe(false);
    expect(screen.style.aspectRatio).toBe('1280 / 720');
  });

  it('adds is-fullscreen class and removes inline aspectRatio when fullscreen is active', () => {
    const { container } = render(<PlayingView {...makeProps({ isFullscreen: true })} />);
    const frame = container.querySelector('.console-frame');
    const screen = container.querySelector('.screen-container');
    expect(frame.classList.contains('is-fullscreen')).toBe(true);
    expect(screen.style.aspectRatio).toBe('');
  });

  it('exposes quick Pad toggle in console header and invokes onToggleTouchPad', () => {
    const onToggleTouchPad = vi.fn();
    const { getByRole, getByTestId } = render(
      <PlayingView {...makeProps({ touchPadMode: 'auto', onToggleTouchPad })} />
    );
    const padBtn = getByRole('button', { name: 'Pad: Auto' });
    expect(getByTestId('mock-pixos-client').getAttribute('data-touch-mode')).toBe('auto');
    fireEvent.click(padBtn);
    expect(onToggleTouchPad).toHaveBeenCalledTimes(1);
  });
});
