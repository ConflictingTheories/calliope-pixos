// @vitest-environment jsdom
import { describe, it, expect, vi } from 'vitest';
import { render, fireEvent } from '@testing-library/react';
import PlayingView from '../PlayingView.jsx';

vi.mock('pixospritz-core', () => ({
  default: () => <div data-testid="mock-pixos-client" />,
}));

function makeProps(overrides = {}) {
  return {
    frameRef: { current: null },
    version: '1.1.0',
    gameTitle: 'Lantern Spire',
    activeManifest: { title: 'Lantern Spire' },
    viewport: { width: 1280, height: 720 },
    manifestUrl: '/demos/lantern/manifest.json',
    activePxzUrl: '/demos/lantern/lantern.pxz',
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

describe('Console Clip & Share / Embed / Remix loop', () => {
  it('opens ClipShareModal with 2.5HD clip presets, embed snippet, and Studio remix link', () => {
    const { getByRole, getByText } = render(<PlayingView {...makeProps()} />);
    fireEvent.click(getByRole('button', { name: 'Clip & Share' }));

    expect(getByText('1. Capture 2.5HD Clip or Snapshot')).toBeTruthy();
    expect(getByRole('button', { name: '16:9 Landscape' })).toBeTruthy();
    expect(getByRole('button', { name: '9:16 Vertical Short' })).toBeTruthy();
    expect(getByRole('button', { name: '1:1 Square' })).toBeTruthy();
    expect(getByRole('button', { name: 'Record 2.5HD Clip' })).toBeTruthy();
    expect(getByRole('button', { name: 'Snapshot PNG' })).toBeTruthy();
    expect(getByRole('button', { name: 'Copy <iframe>' })).toBeTruthy();
    expect(getByRole('link', { name: 'Remix in Studio ↗' })).toBeTruthy();
  });
});
