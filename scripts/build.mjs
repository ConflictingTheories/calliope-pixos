#!/usr/bin/env node
/**
 * Ordered workspace build.
 *
 * Build dependency graph (fail fast, named steps):
 *   1. pixoscript        (tsc -> dist; core-js imports it)
 *   2. pixospritz-specs  (generate; C-header codegen for core-c)
 *   3. pixospritz-math   (no build script; --if-present skips)
 *   4. pixospritz-core   (vite build; needs script dist)
 *   5. pixospritz-editor (vite build; needs core)
 *   6. pixospritz-console(vite build; needs core)
 *   7. pixospritz-website(static; no-op build)
 *
 * Usage: node scripts/build.mjs [--only <pkg>] [--skip <pkg>]
 */
import { spawnSync } from 'node:child_process';

const STEPS = [
  { pkg: 'pixoscript', script: 'build', label: 'script language (tsc)' },
  { pkg: 'pixospritz-specs', script: 'generate', label: 'specs codegen' },
  { pkg: 'pixospritz-math', script: 'build', label: 'math (no-op if absent)' },
  { pkg: 'pixospritz-core', script: 'build', label: 'engine core (vite)' },
  { pkg: 'demos', rootScript: 'build:demos', args: ['--', '--if-missing'], label: 'demo .pxz archives' },
  { pkg: 'pixospritz-editor', script: 'build', label: 'editor (vite)' },
  { pkg: 'pixospritz-console', script: 'build', label: 'console player (vite)' },
  { pkg: 'pixospritz-website', script: 'build', label: 'website (static)' },
];

const args = process.argv.slice(2);
let only = null;
const skip = new Set();
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--only' && i + 1 < args.length) {
    only = args[++i];
  } else if (args[i] === '--skip') {
    while (i + 1 < args.length && !args[i + 1].startsWith('--')) {
      skip.add(args[++i]);
    }
  }
}

for (const step of STEPS) {
  if (only && step.pkg !== only) continue;
  if (skip.has(step.pkg)) {
    console.log(`[build] SKIP ${step.pkg} (${step.label})`);
    continue;
  }
  console.log(`[build] STEP ${step.pkg}: ${step.label}`);
  const npmArgs = step.rootScript
    ? ['run', step.rootScript, ...(step.args || [])]
    : ['run', step.script, '-w', step.pkg, '--if-present'];
  const npmBin = process.platform === 'win32' ? 'npm.cmd' : 'npm';
  const r = spawnSync(npmBin, npmArgs, { stdio: 'inherit' });
  if (r.status !== 0) {
    console.error(`[build] FAILED at step "${step.pkg}" (${step.label}) — aborting.`);
    process.exit(r.status ?? 1);
  }
  console.log(`[build] OK ${step.pkg}`);
}
console.log('[build] all steps succeeded');
