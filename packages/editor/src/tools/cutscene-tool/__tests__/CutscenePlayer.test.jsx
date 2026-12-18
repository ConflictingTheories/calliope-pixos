import { createRef } from 'react';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act, fireEvent, cleanup, waitFor } from '@testing-library/react';
import CutscenePlayer from '../CutscenePlayer.jsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('CutscenePlayer (backed by canonical PxcPlayer)', () => {
  it('plays dialogue, branching @if/@else, and @camera target via PxcPlayer', async () => {
    const script = [
      '@set hero true',
      '@backdrop bg/castle.png',
      '@camera target (10,20)',
      '@if hero == true',
      'Hero: The gate is open!',
      '@else',
      'Hero: Locked.',
      '@endif',
    ].join('\n');

    const ref = createRef();
    const onPlayStart = vi.fn();
    const onPlayStop = vi.fn();

    render(
      <CutscenePlayer
        ref={ref}
        scriptText={script}
        speed={1000}
        autoAdvance={true}
        onPlayStart={onPlayStart}
        onPlayStop={onPlayStop}
      />
    );

    await act(async () => {
      await ref.current.play();
    });

    expect(onPlayStart).toHaveBeenCalledTimes(1);
    expect(onPlayStop).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Hero')).toBeTruthy();
    expect(screen.getByText('The gate is open!')).toBeTruthy();
  });

  it('renders interactive @choice options and resumes the chosen branch', async () => {
    const script = [
      '? Go left -> left_branch',
      '? Go right -> right_branch',
      '@label left_branch',
      'Guide: Left path chosen.',
      '@goto end',
      '@label right_branch',
      'Guide: Right path chosen.',
      '@label end',
    ].join('\n');

    const ref = createRef();
    render(<CutscenePlayer ref={ref} scriptText={script} speed={1000} autoAdvance={true} />);

    let playPromise;
    act(() => {
      playPromise = ref.current.play();
    });

    const rightBtn = await screen.findByRole('button', { name: /Go right/i });
    await act(async () => {
      fireEvent.click(rightBtn);
      await playPromise;
    });

    expect(screen.getByText('Right path chosen.')).toBeTruthy();
  });

  it('supports deterministic scrubToEvent for @mode live actors, bubbles, and dialogue', () => {
    const script = [
      '@mode live',
      '@sprite hero walk 4 5',
      '@bubble hero Hello there!',
      'Hero: Ready to move.',
    ].join('\n');

    const ref = createRef();
    render(<CutscenePlayer ref={ref} scriptText={script} />);

    act(() => {
      ref.current.scrubToEvent(3);
    });

    expect(screen.getByText(/Live In-Scene/)).toBeTruthy();
    expect(screen.getByText(/hero/)).toBeTruthy();
    expect(screen.getByText('Hello there!')).toBeTruthy();
    expect(screen.getByText('Ready to move.')).toBeTruthy();
  });

  it('handles skip() cleanly and resets display to skipped state', async () => {
    const script = ['Hero: First line that waits for input.', 'Hero: Second line.'].join('\n');
    const ref = createRef();

    render(<CutscenePlayer ref={ref} scriptText={script} speed={1000} autoAdvance={false} />);

    act(() => {
      ref.current.play();
    });

    await waitFor(() => {
      expect(screen.getByText('Hero')).toBeTruthy();
    });

    act(() => {
      ref.current.skip();
    });

    expect(screen.getByText('(skipped)')).toBeTruthy();
  });
});
