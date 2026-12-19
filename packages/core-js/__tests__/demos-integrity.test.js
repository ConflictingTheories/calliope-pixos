// @vitest-environment node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import { createEnv } from 'pixoscript';
import { validateManifest, validateMap, validateSprite } from 'pixospritz-specs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '../../..');

async function verifyPxzArchive(archivePath) {
  const zip = await JSZip.loadAsync(fs.readFileSync(archivePath));
  const env = createEnv();

  const pxsFiles = Object.keys(zip.files).filter(
    name => !zip.files[name].dir && name.endsWith('.pxs')
  );
  expect(pxsFiles.length).toBeGreaterThan(0);

  for (const scriptPath of pxsFiles) {
    const code = await zip.file(scriptPath).async('string');
    expect(() => env.parse(code), `Failed parsing ${scriptPath} in ${archivePath}`).not.toThrow();
  }

  const manifestEntry = zip.file('manifest.json');
  expect(manifestEntry).not.toBeNull();
  const manifest = JSON.parse(await manifestEntry.async('string'));
  expect(Array.isArray(manifest.initialZones)).toBe(true);
  expect(manifest.initialZones.length).toBeGreaterThan(0);
  const manifestRes = validateManifest(manifest);
  expect(
    manifestRes.valid,
    `Manifest invalid in ${archivePath}: ${JSON.stringify(manifestRes.issues)}`
  ).toBe(true);

  // §4 semantic rule 3: declared model & media paths must exist inside the archive
  for (const key of ['models', 'textures', 'audio', 'cutscenes']) {
    const entries = Array.isArray(manifest[key]) ? manifest[key] : [];
    for (const item of entries) {
      const rel = typeof item === 'string' ? item : item?.path || item?.src;
      if (!rel) continue;
      expect(
        Boolean(zip.file(rel)),
        `Missing declared ${key} asset "${rel}" in ${archivePath}`
      ).toBe(true);
    }
  }

  const mapFiles = Object.keys(zip.files).filter(
    name => !zip.files[name].dir && /^maps\/[^/]+\/map\.json$/i.test(name)
  );
  for (const mapPath of mapFiles) {
    const mapData = JSON.parse(await zip.file(mapPath).async('string'));
    const res = validateMap(mapData);
    expect(
      res.valid,
      `Map ${mapPath} invalid in ${archivePath}: ${JSON.stringify(res.issues)}`
    ).toBe(true);
    for (const obj of mapData.objects || []) {
      if (!obj?.type) continue;
      const exists =
        Boolean(zip.file(`models/${obj.type}.obj`)) ||
        Boolean(zip.file(`models/${obj.type}.glb`)) ||
        Boolean(zip.file(`models/${obj.type}.gltf`)) ||
        Boolean(zip.file(obj.type));
      expect(
        exists,
        `Missing 3D model for object.type "${obj.type}" in ${mapPath} (${archivePath})`
      ).toBe(true);
    }
  }

  const spriteFiles = Object.keys(zip.files).filter(
    name => !zip.files[name].dir && /^sprites\/.*\.json$/i.test(name)
  );
  for (const spritePath of spriteFiles) {
    const spriteData = JSON.parse(await zip.file(spritePath).async('string'));
    const res = validateSprite(spriteData);
    expect(
      res.valid,
      `Sprite ${spritePath} invalid in ${archivePath}: ${JSON.stringify(res.issues)}`
    ).toBe(true);
  }

  // Portals must be non-blocking so trigger tiles can be stepped onto / interacted
  const portalFiles = Object.keys(zip.files).filter(
    name => !zip.files[name].dir && /sprites\/.*portal.*\.json$/i.test(name)
  );
  for (const portalPath of portalFiles) {
    const sprite = JSON.parse(await zip.file(portalPath).async('string'));
    expect(sprite.blocking).toBe(false);
  }
}

describe('All Demo Packages Integrity & Script Parse Check', () => {
  it('validates astral-sanctum.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(path.join(repoRoot, 'packages/demos/astral-sanctum/astral-sanctum.pxz'));
  });

  it('validates balamb-garden.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(path.join(repoRoot, 'packages/demos/balamb-garden/balamb-garden.pxz'));
  });

  it('validates traverse-town.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(path.join(repoRoot, 'packages/demos/traverse-town/traverse-town.pxz'));
  });

  it('validates verdant-sanctum.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(
      path.join(repoRoot, 'packages/demos/verdant-sanctum/verdant-sanctum.pxz')
    );
  });

  it('validates aether-chronicles.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(
      path.join(repoRoot, 'packages/demos/aether-chronicles/aether-chronicles.pxz')
    );
  });

  it('validates emberfall-haven.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(
      path.join(repoRoot, 'packages/demos/emberfall-haven/emberfall-haven.pxz')
    );
  });

  it('validates skyward-citadel.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(
      path.join(repoRoot, 'packages/demos/skyward-citadel/skyward-citadel.pxz')
    );
  });

  it('validates yuletide-nocturne.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(
      path.join(repoRoot, 'packages/demos/yuletide-nocturne/yuletide-nocturne.pxz')
    );
  });

  it('validates lantern-plaza-mp.pxz scripts, manifest, and portals', async () => {
    await verifyPxzArchive(
      path.join(repoRoot, 'packages/demos/lantern-plaza-mp/lantern-plaza-mp.pxz')
    );
  });

  it('validates example-spritz source scripts, maps, battle triggers, and portals', () => {
    const base = path.join(repoRoot, 'packages/demos/example-spritz');
    const env = createEnv();

    const walkPxs = dir => {
      const results = [];
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) results.push(...walkPxs(full));
        else if (entry.name.endsWith('.pxs')) results.push(full);
      }
      return results;
    };

    const pxsFiles = walkPxs(base);
    expect(pxsFiles.length).toBeGreaterThan(0);
    for (const file of pxsFiles) {
      const code = fs.readFileSync(file, 'utf8');
      expect(() => env.parse(code), `Failed parsing ${file}`).not.toThrow();
    }

    for (const ev of [
      'boss_victory.pxs',
      'boss_defeat.pxs',
      'battle_victory.pxs',
      'battle_defeat.pxs',
    ]) {
      expect(fs.existsSync(path.join(base, 'triggers/event', ev))).toBe(true);
    }

    const portal = JSON.parse(
      fs.readFileSync(path.join(base, 'sprites/furniture/portal.json'), 'utf8')
    );
    expect(portal.blocking).toBe(false);
  });
});
