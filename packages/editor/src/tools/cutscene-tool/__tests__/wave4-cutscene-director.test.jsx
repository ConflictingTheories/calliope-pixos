/** @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { drawCompositeExportFrame, wrapCanvasText } from '../cutsceneStageCompositor.js';
import {
  exportSubtitlesSrt,
  exportSubtitlesVtt,
  formatSrtTimestamp,
  formatVttTimestamp,
} from '../model/subtitleExport.js';
import CutsceneTimelinePanel from '../CutsceneTimelinePanel.jsx';
import CutsceneHudOverlay from '../CutsceneHudOverlay.jsx';
import { CharacterCastTab } from '../../character-builder/CharacterCastTab.jsx';
import WelcomeEmptyState from '../../../shell/WelcomeEmptyState.jsx';

vi.mock('../../../data/loadTemplates.js', () => ({
  loadTemplatesIndex: vi.fn().mockResolvedValue({
    templates: [
      { id: 'rpg', name: 'RPG Starter', formatMode: 'game', description: 'Game template' },
      { id: 'pod', name: 'Podcast Room', formatMode: 'podcast', description: 'Podcast template' },
    ],
  }),
}));

describe('Wave 4 — Cutscene Director, Multi-Format Cast & Onboarding', () => {
  it('wraps long dialogue text cleanly without truncating at 110 characters', () => {
    const longLine =
      'This is a deliberately very long dramatic dialogue line that exceeds one hundred and ten characters so we confirm the canvas compositor wraps it cleanly across multiple lines.';
    const fakeCtx = {
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 0,
      font: '',
      globalAlpha: 1,
      imageSmoothingEnabled: true,
      fillRect: vi.fn(),
      strokeRect: vi.fn(),
      drawImage: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      fillText: vi.fn(),
    };

    const lines = wrapCanvasText(fakeCtx, longLine, 420, 4);
    expect(lines.length).toBeGreaterThan(2);

    drawCompositeExportFrame({
      outCtx: fakeCtx,
      width: 640,
      height: 360,
      aspect: '16:9',
      fit: 'cover',
      snap: {
        backdropSrc: null,
        sceneMode: 'backdrop',
        liveActors: {},
        actorSprites: {},
        speaker: 'Narrator',
        dialogueText: longLine,
        activeSubtitle: { speaker: 'Narrator', text: 'Caption line' },
        castSlots: {
          left: { slot: 'left', actor: 'Host A', portraitUrl: 'a.png', active: true },
          center: null,
          right: { slot: 'right', actor: 'Host B', portraitUrl: 'b.png', active: false },
        },
      },
      webglCanvas: null,
      vfxCanvas: null,
      getCachedImageElement: src => ({ src, width: 64, height: 64 }),
    });

    // Drew both left and right portraits
    expect(fakeCtx.drawImage).toHaveBeenCalledTimes(2);
    // Highlighted active speaker slot
    expect(fakeCtx.strokeRect).toHaveBeenCalledTimes(2);
    // Drew wrapped dialogue lines + subtitle caption
    const drawnTexts = fakeCtx.fillText.mock.calls.map(c => c[0]);
    expect(drawnTexts).toContain('Narrator');
    expect(drawnTexts).toContain('Caption line');
    expect(drawnTexts.length).toBeGreaterThanOrEqual(4);
  });

  it('exports valid SRT and WebVTT timestamps and cues', () => {
    expect(formatSrtTimestamp(65_432)).toBe('00:01:05,432');
    expect(formatVttTimestamp(65_432)).toBe('00:01:05.432');
    const ast = [
      { type: 'dialogue', actor: 'Alice', text: 'Hello everyone!' },
      { type: 'subtitle', speaker: 'Bob', text: 'Welcome to episode 1.', duration: 2000 },
    ];
    const srt = exportSubtitlesSrt(ast, { charsPerSec: 60 });
    expect(srt).toContain('-->');
    expect(srt).toContain('Alice: Hello everyone!');
    expect(srt).toContain('Bob: Welcome to episode 1.');

    const vtt = exportSubtitlesVtt(ast, { charsPerSec: 60 });
    expect(vtt.startsWith('WEBVTT')).toBe(true);
    expect(vtt).toContain('<v Alice>Hello everyone!');
    expect(vtt).toContain('<v Bob>Welcome to episode 1.');
  });

  it('CutsceneTimelinePanel renders all 6 lanes and selects clips on click', () => {
    const onSelectEvent = vi.fn();
    render(
      <CutsceneTimelinePanel
        events={[
          { type: 'camera', subcmd: 'zoom' },
          { type: 'dialogue', actor: 'Hero', text: 'Roll out!' },
          { type: 'voice', target: 'audio/vo.wav' },
          { type: 'vfx', preset: 'spark' },
        ]}
        selectedEventIndex={1}
        onSelectEvent={onSelectEvent}
      />
    );
    for (const label of ['Camera', 'Actors', 'Dialogue', 'Audio', 'VFX & Light', 'Flow & FX']) {
      expect(screen.getByText(label)).toBeInTheDocument();
    }
    fireEvent.click(screen.getByRole('button', { name: /@camera zoom/ }));
    expect(onSelectEvent).toHaveBeenCalledWith(0);
  });

  it('CutsceneHudOverlay renders multi-slot cast portraits with Lucide pills (no OS emojis), subtitle, and safe zones', () => {
    const { container } = render(
      <CutsceneHudOverlay
        portraitVisible={false}
        portraitSrc={null}
        castSlots={{
          left: {
            slot: 'left',
            actor: 'Host A',
            portraitSrc: 'a.png',
            expression: 'smile',
            active: true,
          },
          center: null,
          right: {
            slot: 'right',
            actor: 'Host B',
            portraitSrc: 'b.png',
            expression: 'sad',
            active: false,
          },
        }}
        currentExpression="smile"
        activeSubtitle={{ speaker: 'Host A', text: 'On air now' }}
        activeVoice={{ target: 'audio/voice/intro.wav', actor: 'Host A' }}
        lipSyncLevel={0.8}
        showSafeZones
        cutinVisible={false}
        cutinSrc={null}
        sceneMode="backdrop"
        backdropSrc={null}
        zoneBanner={null}
        pendingChoice={null}
        speaker="Host A"
        dialogueText="Welcome!"
        eventsLength={2}
        scrubIndex={0}
        playing={false}
        onScrub={vi.fn()}
        onPlay={vi.fn()}
        onStop={vi.fn()}
        onSkip={vi.fn()}
      />
    );
    expect(container.textContent).not.toMatch(/[😊😢😠😨😐😏😰😴]/u);
    expect(screen.getByText('SMILE')).toBeInTheDocument();
    expect(screen.getByText('SAD')).toBeInTheDocument();
    expect(screen.getByLabelText('Subtitle caption')).toHaveTextContent('On air now');
    expect(screen.getByLabelText('Broadcast safe zone guides')).toBeInTheDocument();
    expect(screen.getByLabelText('Voice activity')).toBeInTheDocument();
  });

  it('CharacterCastTab edits portrait, stage slot, color, and expressions', () => {
    const mutateChar = vi.fn();
    render(
      <CharacterCastTab
        charData={{
          id: 'host_a',
          name: 'Host A',
          portrait: 'portraits/host_a.png',
          defaultSlot: 'left',
          speakerColor: '#5cc4ff',
          expressions: { smile: 'portraits/host_a_smile.png' },
        }}
        packageImagePaths={['portraits/host_a.png']}
        packageAudioPaths={['audio/voice/line1.wav']}
        mutateChar={mutateChar}
        toast={{ success: vi.fn(), info: vi.fn() }}
      />
    );
    fireEvent.click(screen.getByRole('radio', { name: 'Right' }));
    expect(mutateChar).toHaveBeenCalledWith({ defaultSlot: 'right' });
    expect(screen.getByLabelText('smile portrait')).toHaveValue('portraits/host_a_smile.png');
  });

  it('WelcomeEmptyState filters starter templates by format mode', async () => {
    render(
      <WelcomeEmptyState
        creatorSession={{}}
        demoModeBadge={false}
        modals={{
          startIntent: 'make',
          showMoreStart: false,
          setStartIntent: vi.fn(),
          setShowMoreStart: vi.fn(),
          setCreatorGateReason: vi.fn(),
          setCreatorGateOpen: vi.fn(),
          setAssetImportOpen: vi.fn(),
        }}
        loadDemo={vi.fn()}
        zipFileInputRef={{ current: null }}
        handleCreateBlankProject={vi.fn()}
        handleLoadTemplate={vi.fn()}
      />
    );
    expect(await screen.findByText('RPG Starter')).toBeInTheDocument();
    expect(screen.getByText('Podcast Room')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Podcast' }));
    expect(screen.getByText('Podcast Room')).toBeInTheDocument();
    expect(screen.queryByText('RPG Starter')).not.toBeInTheDocument();
  });
});
