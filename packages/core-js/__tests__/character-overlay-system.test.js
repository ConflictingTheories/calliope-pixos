import { describe, it, expect } from 'vitest';
import SpriteLayerStack, {
  parseTintColor,
} from '../src/engine/core/scene/sprite/SpriteLayerStack.js';
import {
  CharacterManager,
  CharacterSheet,
  StatusManager,
} from '../src/engine/core/character/index.js';

describe('SpriteLayerStack', () => {
  it('parses hex and array tints and sorts layers with direction-aware z-order', () => {
    expect(parseTintColor('#ff0000')).toEqual([1, 0, 0, 1]);
    expect(parseTintColor([1, 0.5, 0], 0.5)).toEqual([1, 0.5, 0, 0.5]);

    const stack = new SpriteLayerStack(null);
    stack.setLayerSync('back', { src: 'sprites/overlays/back/cape.png', tint: '#991b1b' });
    stack.setLayerSync('hair', { src: 'sprites/overlays/hair/bob.png', tint: '#3b82f6' });
    stack.setLayerSync('weapon', { src: 'sprites/overlays/weapon/sword.png' });

    const south = stack.getSortedDrawList('S').map(l => l.slot);
    expect(south).toEqual(['back', 'body', 'hair', 'weapon']);

    const north = stack.getSortedDrawList('N').map(l => l.slot);
    expect(north.indexOf('weapon')).toBeLessThan(north.indexOf('body'));
    expect(north.indexOf('back')).toBeGreaterThan(north.indexOf('body'));

    stack.setLayerVisible('hair', false);
    expect(stack.getSortedDrawList('S').map(l => l.slot)).not.toContain('hair');
    stack.removeLayer('weapon');
    expect(stack.getLayer('weapon')).toBeNull();
  });
});

describe('StatusManager, CharacterSheet & CharacterManager', () => {
  it('applies, stacks, ticks, and expires statuses while updating resources and modifiers', () => {
    const sm = new StatusManager({
      statuses: [
        {
          id: 'poison',
          name: 'Poison',
          category: 'debuff',
          durationType: 'turns',
          defaultDuration: 2,
          maxStacks: 3,
          modifiers: [{ stat: 'def', op: 'add', value: -2 }],
          tickEffect: { resource: 'hp', delta: -5, scaleByStacks: true },
          visualOverlay: { slot: 'aura', tint: '#55ff55aa' },
        },
      ],
    });

    sm.apply('poison');
    sm.apply('poison');
    expect(sm.get('poison').stacks).toBe(2);
    expect(sm.getStatModifiers()[0].value).toBe(-4);

    let hp = 50;
    const t1 = sm.tickTurn((_res, delta) => {
      hp += delta;
    });
    expect(hp).toBe(40);
    expect(t1.expired).toEqual([]);

    const t2 = sm.tickTurn((_res, delta) => {
      hp += delta;
    });
    expect(hp).toBe(30);
    expect(t2.expired).toEqual(['poison']);
    expect(sm.has('poison')).toBe(false);
  });

  it('syncs appearance, equipment overlays, inventory swaps, and statuses onto a live sprite', async () => {
    const mgr = new CharacterManager(null, 'classic-rpg');
    mgr.registerItems([
      {
        id: 'iron_sword',
        name: 'Iron Sword',
        category: 'weapon',
        equipSlot: 'weapon',
        stats: { atk: 10 },
        overlayLayer: {
          slot: 'weapon',
          src: 'sprites/overlays/weapon/iron_sword.png',
          tint: '#cbd5e1',
        },
      },
      {
        id: 'crimson_cape',
        name: 'Crimson Cape',
        category: 'cape',
        equipSlot: 'back',
        stats: { def: 4 },
        overlayLayer: {
          slot: 'back',
          src: 'sprites/overlays/back/cape.png',
          tint: '#dc2626',
        },
      },
      {
        id: 'antidote',
        name: 'Antidote',
        category: 'consumable',
        usable: true,
        stackable: true,
        maxStack: 10,
        stats: { hp: 15 },
        statusOnUse: [{ statusId: 'regen', duration: 2 }],
      },
    ]);

    const char = mgr.createCharacter({
      id: 'hero_1',
      name: 'Aurelia',
      appearance: {
        hairTint: '#60a5fa',
        layers: [{ slot: 'hair', src: 'sprites/overlays/hair/valkyrie.png' }],
      },
      inventory: ['iron_sword', 'crimson_cape', { id: 'antidote', quantity: 2 }],
    });

    // Headless sprite mock with SpriteLayerStack
    const fakeSprite = {
      layerStack: new SpriteLayerStack(null),
      statusTint: null,
      async applyAppearance(layers) {
        this.layerStack.clearLayers();
        for (const l of layers) this.layerStack.setLayerSync(l.slot, l);
      },
      setStatusTint(tint) {
        this.statusTint = tint;
      },
    };

    await mgr.bindSprite('hero_1', fakeSprite);
    expect(fakeSprite.layerStack.getLayer('hair')?.tint).toBe('#60a5fa');

    const baseAtk = char.getDerivedStats().atk;
    const eqRes = char.equip('weapon', 'iron_sword');
    expect(eqRes.ok).toBe(true);
    expect(char.hasItem('iron_sword')).toBe(false);
    expect(char.getDerivedStats().atk).toBe(baseAtk + 10);
    expect(fakeSprite.layerStack.getLayer('weapon')?.src).toBe(
      'sprites/overlays/weapon/iron_sword.png'
    );

    // Reject incompatible slot
    expect(char.equip('head', 'iron_sword').ok).toBe(false);

    // Apply status -> updates sprite tint + stats
    char.applyStatus('haste');
    expect(fakeSprite.statusTint).toBe('#ffd95caa');

    // Use consumable -> applies regen and restores HP
    char.modifyResource('hp', -20);
    const beforeHp = char.resources.hp;
    const used = await char.useItem('antidote');
    expect(used).toBe(true);
    expect(char.resources.hp).toBe(beforeHp + 15);
    expect(char.hasStatus('regen')).toBe(true);

    // Unequip returns item to inventory and removes weapon overlay
    char.unequip('weapon');
    expect(char.hasItem('iron_sword')).toBe(true);
    expect(fakeSprite.layerStack.getLayer('weapon')).toBeNull();

    // Serialization round-trip
    const snapshot = mgr.serialize();
    const restored = new CharacterManager();
    restored.registerItems(Array.from(mgr.itemCatalog.values()));
    restored.deserialize(snapshot);
    const restoredChar = restored.getCharacter('hero_1');
    expect(restoredChar).toBeInstanceOf(CharacterSheet);
    expect(restoredChar.hasItem('iron_sword')).toBe(true);
  });

  it('unifies UnitDatabase onto CharacterSheet and CharacterManager with modifiers and serialization', async () => {
    const { default: UnitDatabase } = await import('../src/engine/core/database/UnitDatabase.js');
    const mgr = new CharacterManager(null, 'classic-rpg');
    const db = new UnitDatabase(null, mgr);

    const unit = db.addUnit({
      uid: 'valkyrie_1',
      name: 'Aurelia',
      level: 3,
      baseStats: { HP: 40, ATK: 20, DEF: 15 },
      statMultipliers: { ATK: 120 },
    });

    // Backing CharacterSheet is registered in CharacterManager automatically
    expect(unit.sheet).toBeInstanceOf(CharacterSheet);
    expect(mgr.getCharacter('valkyrie_1')).toBe(unit.sheet);

    const beforeAtk = db.computeStats(unit).ATK;
    unit.sheet.addModifier({ stat: 'ATK', op: 'add', value: 15, source: 'blessing' });
    expect(db.computeStats(unit).ATK).toBe(beforeAtk + 15);

    unit.sheet.removeModifiersBySource('blessing');
    expect(db.computeStats(unit).ATK).toBe(beforeAtk);

    // Round-trip serialization preserves backing sheet & modifiers
    unit.sheet.addModifier({ stat: 'DEF', op: 'mul', value: 2, source: 'iron_skin' });
    const boostedDef = db.computeStats(unit).DEF;
    const saved = db.serialize();

    const db2 = new UnitDatabase();
    db2.deserialize(saved);
    const restoredUnit = db2.getUnit('valkyrie_1');
    expect(restoredUnit.sheet).toBeInstanceOf(CharacterSheet);
    expect(db2.computeStats(restoredUnit).DEF).toBe(boostedDef);
  });
});
