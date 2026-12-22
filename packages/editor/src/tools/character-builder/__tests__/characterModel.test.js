import { describe, expect, it } from 'vitest';
import {
  CHARACTER_ARCHETYPES,
  buildCharacterLinkSummary,
  buildCharacterScriptSnippet,
  getArchetypeForRole,
  groupRosterByRole,
  inferCharacterRole,
  normalizePlayerConfig,
} from '../characterModel.js';

describe('characterModel (formalized cast roles, party & BYOC helpers)', () => {
  const sampleRoster = [
    {
      id: 'soraia',
      name: 'Soraia',
      path: 'characters/soraia.json',
      level: 3,
      tags: ['protagonist'],
    },
    {
      id: 'kael',
      name: 'Kael',
      path: 'characters/kael.json',
      level: 2,
      role: 'playable',
      playability: { canBeControlled: true, canJoinParty: true, startsAsNpc: true },
    },
    { id: 'orin', name: 'Orin', path: 'characters/orin.json', level: 5, role: 'npc' },
    { id: 'vespera', name: 'Vespera', path: 'characters/vespera.json', level: 10, role: 'boss' },
  ];

  it('normalizes manifest.player and manifest.byoc with sensible defaults', () => {
    const manifest = {
      byoc: { enabled: true, policy: 'universe' },
      player: {
        mode: 'party',
        defaultCharacterId: 'soraia',
        startingParty: ['soraia', 'kael'],
        maxPartySize: 4,
      },
    };
    const cfg = normalizePlayerConfig(manifest, sampleRoster);
    expect(cfg.mode).toBe('party');
    expect(cfg.defaultCharacterId).toBe('soraia');
    expect(cfg.startingParty).toEqual(['soraia', 'kael']);
    expect(cfg.byocEnabled).toBe(true);
    expect(cfg.byocPolicy).toBe('universe');
    expect(cfg.byocTarget).toBe('default_avatar');
  });

  it('infers roles for legacy characters and groups roster cleanly into playable, npc, and enemy', () => {
    const cfg = normalizePlayerConfig(
      {
        byoc: { enabled: true, policy: 'universe' },
        player: { defaultCharacterId: 'soraia', startingParty: ['soraia', 'kael'] },
      },
      sampleRoster
    );

    expect(inferCharacterRole(sampleRoster[0], cfg)).toBe('protagonist');
    expect(inferCharacterRole(sampleRoster[1], cfg)).toBe('playable');
    expect(inferCharacterRole(sampleRoster[2], cfg)).toBe('npc');
    expect(inferCharacterRole(sampleRoster[3], cfg)).toBe('boss');

    const grouped = groupRosterByRole(sampleRoster, cfg);
    expect(grouped.playable.map(e => e.id)).toEqual(['soraia', 'kael']);
    expect(grouped.playable[0].isDefaultAvatar).toBe(true);
    expect(grouped.playable[0].isByocTarget).toBe(true);
    expect(grouped.playable[1].partyIndex).toBe(1);
    expect(grouped.playable[1].startsAsNpc).toBe(true);
    expect(grouped.npc.map(e => e.id)).toEqual(['orin']);
    expect(grouped.enemy.map(e => e.id)).toEqual(['vespera']);
  });

  it('generates accurate PixoScript snippets for NPC promotion and BYOC checks', () => {
    const cfg = normalizePlayerConfig(
      { byoc: { enabled: true, policy: 'universe' } },
      sampleRoster
    );
    const snippet = buildCharacterScriptSnippet(sampleRoster[1], cfg);
    expect(snippet).toContain(
      'set_player_character("kael", { addToParty = true, makeLeader = true })'
    );
    expect(snippet).toContain('swap_party_leader("kael")');
    expect(snippet).toContain('apply_byoc_avatar()');
  });

  it('codifies all 7 roles into 4 clear archetypes and builds a 3-node link summary', () => {
    expect(CHARACTER_ARCHETYPES.map(a => a.id)).toEqual(['playable', 'avatar', 'npc', 'enemy']);
    expect(getArchetypeForRole('protagonist').id).toBe('playable');
    expect(getArchetypeForRole('party_member').id).toBe('playable');
    expect(getArchetypeForRole('avatar_template').id).toBe('avatar');
    expect(getArchetypeForRole('npc').id).toBe('npc');
    expect(getArchetypeForRole('boss').id).toBe('enemy');

    const cfg = normalizePlayerConfig(
      {
        byoc: { enabled: true, policy: 'universe' },
        player: { defaultCharacterId: 'soraia', startingParty: ['soraia', 'kael'] },
      },
      sampleRoster
    );
    const summary = buildCharacterLinkSummary(
      {
        id: 'soraia',
        sprite: 'sprites/soraia.json',
        appearance: { layers: [{ slot: 'hair', src: 'textures/hair.png' }] },
      },
      cfg,
      [{ id: 'town', path: 'maps/town/map.json' }]
    );
    expect(summary.art).toBe('soraia + 1 layer');
    expect(summary.role).toContain('Default Hero');
    expect(summary.world).toBe('1 map · BYOC (universe)');
  });
});
