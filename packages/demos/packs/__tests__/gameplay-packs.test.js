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
});
