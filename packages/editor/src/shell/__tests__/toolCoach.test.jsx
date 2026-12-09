import { beforeEach, describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import ToolCoach from '../ToolCoach.jsx';

describe('ToolCoach', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('shows a tip the first time a tool is opened', () => {
    render(<ToolCoach toolId="map-editor" enabled replayKey={0} />);
    expect(screen.getByText('Paint a zone')).toBeInTheDocument();
  });

  it('does not render when disabled or when the tool has no tip', () => {
    const { container: disabled } = render(<ToolCoach toolId="map-editor" enabled={false} />);
    expect(disabled).toBeEmptyDOMElement();
    const { container: unknown } = render(<ToolCoach toolId="not-a-tool" enabled />);
    expect(unknown).toBeEmptyDOMElement();
  });

  it('dismisses the tip and remembers it for that tool', () => {
    const { rerender } = render(<ToolCoach toolId="script-editor" enabled replayKey={0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss tip' }));
    expect(screen.queryByText('Write PixoScript')).not.toBeInTheDocument();

    rerender(<ToolCoach toolId="map-editor" enabled replayKey={0} />);
    rerender(<ToolCoach toolId="script-editor" enabled replayKey={0} />);
    expect(screen.queryByText('Write PixoScript')).not.toBeInTheDocument();
    expect(JSON.parse(localStorage.getItem('pixospritz_coach_seen'))).toMatchObject({
      'script-editor': true,
    });
  });

  it('replays a tip even after it was dismissed', () => {
    const { rerender } = render(<ToolCoach toolId="script-editor" enabled replayKey={0} />);
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss tip' }));
    expect(screen.queryByText('Write PixoScript')).not.toBeInTheDocument();

    rerender(<ToolCoach toolId="script-editor" enabled replayKey={1} />);
    expect(screen.getByText('Write PixoScript')).toBeInTheDocument();
  });
});
