// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { createEnv } from 'pixoscript';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packsRoot = path.resolve(__dirname, '..');

describe('Script-Driven Gameplay Packs', () => {
  it('Quest Journal pack parses, validates JSON, and tracks quest lifecycle cleanly', () => {
    const data = JSON.parse(
      fs.readFileSync(path.join(packsRoot, 'quest-journal/data/quests.json'), 'utf8')
    );
    expect(data.pack).toBe('quest-journal');
    expect(data.quests.length).toBeGreaterThanOrEqual(2);

    const src = fs.readFileSync(
      path.join(packsRoot, 'quest-journal/scripts/quest_journal.pxs'),
      'utf8'
    );
    const env = createEnv();
    expect(() => env.parse(src)).not.toThrow();

    const harness = `
local paid_gold = 0
local paid_items = ""
pixos = {
  add_gold = function(amount) paid_gold = paid_gold + amount end,
  add_item = function(item_id) paid_items = paid_items .. item_id end
}
${src.replace(/return M\s*$/, '')}
M.register("lantern_vigil", "The Lantern Vigil", 2, { gold = 120, item = "ember_key" })
M.start("lantern_vigil")
local s1 = M.get_status("lantern_vigil")
M.advance("lantern_vigil")
local s2 = M.get_status("lantern_vigil")
M.advance("lantern_vigil")
local s3 = M.get_status("lantern_vigil")
M.complete("lantern_vigil")
return s1 .. ":" .. s2 .. ":" .. s3 .. ":" .. tostring(paid_gold) .. ":" .. paid_items
`;
    expect(env.parse(harness).exec()).toBe('active:active:completed:120:ember_key');
  });

  it('Turn-Based Battle pack parses, validates JSON, and resolves combat encounters', () => {
    const data = JSON.parse(
      fs.readFileSync(path.join(packsRoot, 'turn-battle/data/skills.json'), 'utf8')
    );
    expect(data.pack).toBe('turn-battle');
    expect(data.skills.length).toBeGreaterThanOrEqual(3);

    const src = fs.readFileSync(
      path.join(packsRoot, 'turn-battle/scripts/turn_battle.pxs'),
      'utf8'
    );
    const env = createEnv();
    expect(() => env.parse(src)).not.toThrow();

    const harness = `
local earned_gold = 0
local flags = {}
local last_mode = ""
local emitted = ""
local hud_removed = 0
pixos = {
  add_gold = function(g) earned_gold = earned_gold + g end,
  get_flag = function(k) return flags[k] end,
  set_flag = function(k, v) flags[k] = v end,
  set_mode = function(m) last_mode = m end,
  emit = function(evt, _) emitted = evt end,
  ui = {
    remove = function(_) hud_removed = hud_removed + 1 end
  }
}
${src.replace(/return M\s*$/, '')}
local st = M.create_encounter({ name = "Soraia", hp = 100, maxHp = 100, mp = 30, atk = 25, def = 10 }, { name = "Wisp", hp = 40, atk = 10, def = 5, rewardGold = 35, rewardXp = 50 }, { returnMode = "explore" })
M.player_defend(st)
M.player_item(st, { healHp = 25, qty = 1 })
M.player_skill(st, { power = 30, mpCost = 8 })
M.finish_encounter(st)
M.finish_encounter(st)

local st2 = M.create_encounter({ name = "Soraia", hp = 100, atk = 10, def = 5 }, { name = "Slime", hp = 80, atk = 10, def = 5 })
M.player_flee(st2, 0.1)
return st.outcome .. ":" .. tostring(st.enemy.hp) .. ":" .. tostring(st.player.mp) .. ":" .. tostring(earned_gold) .. ":" .. tostring(flags.xp) .. ":" .. last_mode .. ":" .. emitted .. ":" .. tostring(hud_removed > 0) .. ":" .. st2.outcome
`;
    expect(env.parse(harness).exec()).toBe('victory:0:22:35:50:explore:battle:ended:true:fled');
  });

  it('World Clock & Farming pack parses, validates JSON, and advances day phases and crop growth', () => {
    const data = JSON.parse(
      fs.readFileSync(path.join(packsRoot, 'world-clock/data/crops.json'), 'utf8')
    );
    expect(data.pack).toBe('world-clock');
    expect(data.crops.length).toBeGreaterThanOrEqual(2);

    const src = fs.readFileSync(
      path.join(packsRoot, 'world-clock/scripts/world_clock.pxs'),
      'utf8'
    );
    const env = createEnv();
    expect(() => env.parse(src)).not.toThrow();

    const harness = `
local earned_gold = 0
local earned_items = ""
pixos = {
  add_gold = function(amount) earned_gold = earned_gold + amount end,
  add_item = function(id) earned_items = earned_items .. id end,
  toast = function(_) end,
}
${src.replace(/return M\s*$/, '')}
local c = M.create_clock(1, 6, 0)
M.plant(c, "plot_a", "sunberry", 2, 45)
M.water(c, "plot_a")
local phase1 = M.advance_minutes(c, 180)
M.advance_day(c)
M.water(c, "plot_a")
M.advance_day(c)
local ready = M.can_harvest(c, "plot_a")
local h1 = M.harvest(c, "plot_a")
local h2 = M.harvest(c, "plot_a")
return phase1 .. ":" .. tostring(c.day) .. ":" .. tostring(ready) .. ":" .. tostring(h1.crop) .. ":" .. tostring(h1.gold) .. ":" .. tostring(earned_gold) .. ":" .. earned_items .. ":" .. tostring(M.can_harvest(c, "plot_a")) .. ":" .. tostring(h2 == nil)
`;
    expect(env.parse(harness).exec()).toBe('day:3:true:sunberry:45:45:sunberry:false:true');
  });

  it('Explore Kit parses, computes safe dt, and handles proximity prompts', () => {
    const src = fs.readFileSync(
      path.join(packsRoot, 'explore-kit/scripts/explore_kit.pxs'),
      'utf8'
    );
    const env = createEnv();
    expect(() => env.parse(src)).not.toThrow();

    const harness = `
local shown = ""
local ran = ""
pixos = {
  show_interaction_prompt = function(p) shown = p end,
  hide_interaction_prompt = function() shown = "" end,
  is_action_pressed = function(a) return a == "interact" end,
  run_trigger = function(s) ran = s end,
}
${src.replace(/return M\s*$/, '')}
local st = { cooldown = 0 }
local d1 = M.dt(16.5, st)
local d2 = M.dt(1000, st)
local d3 = M.dt(1020, st)
M.update_interact_prompt({ 5, 5 }, { { x = 5.5, y = 5, prompt = "Talk", script = "npc/talk" } }, st)
return tostring(d1) .. ":" .. tostring(d2) .. ":" .. tostring(d3) .. ":" .. shown .. ":" .. ran
`;
    expect(env.parse(harness).exec()).toBe('16.5:16.67:20:Talk:npc/talk');
  });

  it('Tactics Kit parses, computes elevation/geo damage, and picks strategic AI target', () => {
    const src = fs.readFileSync(
      path.join(packsRoot, 'tactics-kit/scripts/tactics_kit.pxs'),
      'utf8'
    );
    const env = createEnv();
    expect(() => env.parse(src)).not.toThrow();

    const harness = `
pixos = {}
${src.replace(/return M\s*$/, '')}
local dmg = M.calc_damage({ id = "hero", atk = 20 }, { id = "foe", def = 10 }, { id = "strike", power = 10 }, { attackerZ = 2, defenderZ = 0, geoBoost = true })
local tgt = M.pick_ai_target({ x = 2, y = 2 }, { { id = "a", x = 8, y = 8, hp = 100 }, { id = "b", x = 3, y = 2, hp = 30 } })
return tostring(M.manhattan(1, 2, 4, 6)) .. ":" .. tostring(dmg > 30) .. ":" .. tgt.id
`;
    expect(env.parse(harness).exec()).toBe('7:true:b');
  });

  it('Platformer, Souls, Detective/Puzzle, Cinema, and Arcade Kits all parse and execute cleanly', () => {
    const kitFiles = [
      'platformer-kit/scripts/platformer_kit.pxs',
      'souls-combat-kit/scripts/souls_combat.pxs',
      'detective-puzzle-kit/scripts/detective_puzzle_kit.pxs',
      'cinema-director-kit/scripts/cinema_director_kit.pxs',
      'arcade-shooter-kit/scripts/arcade_shooter_kit.pxs',
    ];
    for (const rel of kitFiles) {
      const src = fs.readFileSync(path.join(packsRoot, rel), 'utf8');
      const env = createEnv();
      expect(() => env.parse(src)).not.toThrow();
    }

    const puzzleSrc = fs.readFileSync(
      path.join(packsRoot, 'detective-puzzle-kit/scripts/detective_puzzle_kit.pxs'),
      'utf8'
    );
    const env = createEnv();
    const puzzleRes = env
      .parse(
        `
pixos = {}
${puzzleSrc.replace(/return M\s*$/, '')}
local st = M.create_undo_stack()
M.push_state(st, "s1")
M.push_state(st, "s2")
local popped = M.pop_state(st)
local rank = M.calc_par_rating(8, 10)
local seen = M.check_vision_cone({ 0, 0 }, "E", { 3, 0 }, 5, 0.7)
return popped .. ":" .. rank .. ":" .. tostring(seen)
`
      )
      .exec();
    expect(puzzleRes).toBe('s2:S:true');

    const arcadeSrc = fs.readFileSync(
      path.join(packsRoot, 'arcade-shooter-kit/scripts/arcade_shooter_kit.pxs'),
      'utf8'
    );
    const arcadeRes = env
      .parse(
        `
pixos = {}
${arcadeSrc.replace(/return M\s*$/, '')}
local w = M.create_weapon({ maxAmmo = 2, reloadMs = 500 })
local f1 = M.fire(w)
local f2 = M.fire(w)
local f3 = M.fire(w)
M.start_reload(w)
local done = M.tick_reload(w, 600)
local st = {}
local pts, mult = M.add_score(st, 100)
return tostring(f1) .. ":" .. tostring(f2) .. ":" .. tostring(f3) .. ":" .. tostring(done) .. ":" .. tostring(w.ammo) .. ":" .. tostring(pts) .. ":" .. tostring(mult)
`
      )
      .exec();
    expect(arcadeRes).toBe('true:true:false:true:2:100:1');
  });
});
