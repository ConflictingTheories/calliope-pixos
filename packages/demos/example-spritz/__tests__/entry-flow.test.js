import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readJson = relativePath => JSON.parse(fs.readFileSync(path.join(root, relativePath), 'utf8'));
const readText = relativePath => fs.readFileSync(path.join(root, relativePath), 'utf8');

describe('Elemental Trials entry flow', () => {
  it('starts at the village hub and uses the engine default start-menu key', () => {
    const manifest = readJson('manifest.json');
    const hub = readJson('maps/village-hub/map.json');

    expect(manifest.initialZones).toEqual(['village-hub']);
    expect(hub.menu.start.children).toContain('start-game');
    expect(hub.menu['start-game'].trigger).toBe('menu/start_game');
    expect(hub.sprites.some(sprite => sprite.zones?.includes('dungeon-entrance'))).toBe(true);
  });

  it('keeps the intro behind Begin Quest instead of playing it on hub load', () => {
    const hubLoad = readText('triggers/zone/village_hub_load.pxs');
    const startGame = readText('triggers/menu/start_game.pxs');

    expect(hubLoad).not.toContain('play_pxc_cutscene');
    expect(hubLoad).not.toContain('play_cutscene');
    expect(startGame).toContain("pixos.play_cutscene('cutscenes/game-intro.pxc')");
    expect(startGame).toContain("pixos.set_flag('intro_played', true)");
  });
});
