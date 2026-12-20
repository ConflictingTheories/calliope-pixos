import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
import { IconRail } from '../IconRail.jsx';
import { getWorkspacesForFormatMode } from '../perspectives.js';
import { loadUnifiedTemplates } from '../../data/loadTemplates.js';
import TemplateSelector from '../../tools/ai-generator/TemplateSelector.jsx';
import {
  GameConcept,
  GamePackageOrchestrator,
} from '../../tools/ai-generator/services/gamePackageOrchestrator.js';

describe('Wave 2 Studio Upgrades (Format Modes & Unified Templates)', () => {
  it('filters sub-tools per format mode and supports showAllTools override', () => {
    const podcastWs = getWorkspacesForFormatMode('podcast');
    const charsWs = podcastWs.find(ws => ws.id === 'characters');
    expect(charsWs).toBeTruthy();
    const charToolIds = charsWs.tools.map(t => t.id);
    expect(charToolIds).toContain('sprite-editor');
    expect(charToolIds).not.toContain('sprite-baker');
    expect(charToolIds).not.toContain('model-preview');

    const fullWs = getWorkspacesForFormatMode('podcast', true);
    expect(fullWs).toHaveLength(7);
  });

  it('IconRail shows All/Focus toggle in focused format modes and reveals all workspaces on click', () => {
    render(
      <IconRail
        activeTool="cutscene-tool"
        onSelectTool={() => {}}
        assetsOpen={false}
        onToggleAssets={() => {}}
        formatMode="podcast"
      />
    );

    // Podcast mode shows 3 workspaces initially (World, Chars, Story)
    expect(screen.queryByRole('button', { name: /Systems & Database/i })).toBeNull();

    const toggleBtn = screen.getByRole('button', { name: /Show all Studio tools/i });
    fireEvent.click(toggleBtn);

    // Clicking All reveals Systems & Code workspaces
    expect(screen.getByRole('button', { name: /Systems & Database/i })).toBeTruthy();
    expect(screen.getByRole('button', { name: /Focused format tools/i })).toBeTruthy();
  });

  it('loadUnifiedTemplates merges starter templates and AI Studio prompt templates across all 4 formats', async () => {
    const unified = await loadUnifiedTemplates();
    const byId = new Map(unified.map(t => [t.id, t]));

    expect(byId.has('cinema-short')).toBe(true);
    expect(byId.get('cinema-short').hasStarterZip).toBe(true);
    expect(byId.get('cinema-short').aiPrompt).toBeTruthy();

    expect(byId.has('animated-podcast')).toBe(true);
    expect(byId.get('animated-podcast').hasStarterZip).toBe(true);
    expect(byId.get('animated-podcast').aiPrompt).toBeTruthy();

    expect(byId.has('visual-novel-romance')).toBe(true);
    expect(byId.get('visual-novel-romance').formatMode).toBe('visual-novel');
  });

  it('TemplateSelector filters templates by creative format mode (Game, Visual Novel, Movie, Podcast)', () => {
    render(<TemplateSelector onSelectTemplate={() => {}} selectedTemplate={null} />);
    const formatBar = within(screen.getByTestId('template-format-filters'));

    // Filter to Podcast format
    fireEvent.click(formatBar.getByRole('button', { name: /Podcast/i }));
    expect(screen.getByText('2.5HD Animated Podcast')).toBeTruthy();
    expect(screen.queryByText('2.5HD Cinema Short')).toBeNull();

    // Filter to Movie format
    fireEvent.click(formatBar.getByRole('button', { name: /Movie/i }));
    expect(screen.getByText('2.5HD Cinema Short')).toBeTruthy();
    expect(screen.queryByText('2.5HD Animated Podcast')).toBeNull();

    // Filter to Visual Novel format
    fireEvent.click(formatBar.getByRole('button', { name: /Visual Novel/i }));
    expect(screen.getByText('Visual Novel')).toBeTruthy();
  });

  it('GamePackageOrchestrator modular helpers preserve GameConcept and tileset/grid generation', () => {
    const concept = new GameConcept({
      title: 'Test Film',
      characters: [{ name: 'Lead' }, { name: 'Co-Star' }],
    });
    const validation = concept.validate();
    expect(validation.valid).toBe(true);
    expect(concept.characters[0].type).toBe('player');
    expect(concept.characters[1].type).toBe('npc');

    const orchestrator = new GamePackageOrchestrator();
    const tileset = orchestrator.generateCompleteTileset();
    expect(tileset.tileset.name).toBe('common');
    expect(tileset.tiles.FLOOR).toBeTruthy();
    const cells = orchestrator.generateSimpleCells(5, 5);
    expect(cells).toHaveLength(5);
    expect(cells[0][0]).toBe('NLW_CORNER');
    expect(orchestrator.sanitizeName('Hello World!')).toBe('hello-world');
  });
});
