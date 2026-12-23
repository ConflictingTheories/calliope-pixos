#!/usr/bin/env node
/**
 * Generates the Complete `pixos.*` API Reference tables in
 * `docs/scripting/PIXOSCRIPT_REFERENCE.md` from the single-source JSON spec
 * `packages/specs/scripting/pixoscript-api.json`.
 *
 * Usage:
 *   node scripts/generate-pixoscript-api.mjs          # update doc in place
 *   node scripts/generate-pixoscript-api.mjs --check  # verify doc & demo coverage
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SPEC_PATH = path.join(REPO_ROOT, 'packages/specs/scripting/pixoscript-api.json');
const DOC_PATH = path.join(REPO_ROOT, 'docs/scripting/PIXOSCRIPT_REFERENCE.md');
const DEMOS_DIR = path.join(REPO_ROOT, 'demos');

const BEGIN_MARKER = '<!-- BEGIN GENERATED PIXOSCRIPT API -->';
const END_MARKER = '<!-- END GENERATED PIXOSCRIPT API -->';

function escapeCell(text) {
  return String(text ?? '')
    .replace(/\r?\n/g, ' ')
    .replace(/\|/g, '\\|')
    .trim();
}

function buildMarkdownSection(api) {
  const byCategory = new Map();
  for (const [name, entry] of Object.entries(api)) {
    const cat = entry.category || 'General';
    if (!byCategory.has(cat)) byCategory.set(cat, []);
    byCategory.get(cat).push([name, entry]);
  }

  const lines = [
    BEGIN_MARKER,
    '',
    '## Complete `pixos.*` API Reference',
    '',
    'The following bindings are generated from `packages/specs/scripting/pixoscript-api.json` and are available with live autocomplete inside **PixoSpritz Studio**.',
    '',
  ];

  const categories = [...byCategory.keys()].sort((a, b) => a.localeCompare(b));
  for (const cat of categories) {
    lines.push(`### ${cat}`);
    lines.push('');
    const entries = byCategory.get(cat).sort(([a], [b]) => a.localeCompare(b));
    const rows = entries.map(([name, entry]) => {
      const sig = entry.signature ? `pixos.${entry.signature}` : `${name}()`;
      return [`\`${escapeCell(sig)}\``, escapeCell(entry.description || '')];
    });
    const col1W = Math.max('Function'.length, ...rows.map(r => r[0].length));
    const col2W = Math.max('Description'.length, ...rows.map(r => r[1].length));
    lines.push(`| ${'Function'.padEnd(col1W)} | ${'Description'.padEnd(col2W)} |`);
    lines.push(
      `| :${'-'.repeat(Math.max(3, col1W - 1))} | :${'-'.repeat(Math.max(3, col2W - 1))} |`
    );
    for (const [fnCell, descCell] of rows) {
      lines.push(`| ${fnCell.padEnd(col1W)} | ${descCell.padEnd(col2W)} |`);
    }
    lines.push('');
  }

  lines.push(END_MARKER);
  return lines.join('\n');
}

function collectPxsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collectPxsFiles(full, out);
    else if (entry.name.endsWith('.pxs')) out.push(full);
  }
  return out;
}

const checkMode = process.argv.includes('--check');
const spec = JSON.parse(fs.readFileSync(SPEC_PATH, 'utf8'));
const api = spec.api || {};
const generated = buildMarkdownSection(api);

const docText = fs.readFileSync(DOC_PATH, 'utf8');
let nextDoc;
const beginIdx = docText.indexOf(BEGIN_MARKER);
const endIdx = docText.indexOf(END_MARKER);

if (beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx) {
  nextDoc = docText.slice(0, beginIdx) + generated + docText.slice(endIdx + END_MARKER.length);
} else {
  const startHeading = docText.indexOf('## Complete `pixos.*` API Reference');
  const endHeading = docText.indexOf('## Sandbox Restrictions');
  if (startHeading === -1 || endHeading === -1 || endHeading <= startHeading) {
    console.error(
      '[generate-pixoscript-api] Missing markers and expected section headings in PIXOSCRIPT_REFERENCE.md'
    );
    process.exit(1);
  }
  nextDoc = docText.slice(0, startHeading) + generated + '\n\n' + docText.slice(endHeading);
}

if (checkMode) {
  const errors = [];
  if (docText !== nextDoc) {
    errors.push(
      'docs/scripting/PIXOSCRIPT_REFERENCE.md is out of sync with packages/specs/scripting/pixoscript-api.json (run npm run generate:pixoscript-api)'
    );
  }
  const used = new Set();
  const callRe = /\bpixos\.([a-zA-Z_]\w*)\s*\(/g;
  for (const file of collectPxsFiles(DEMOS_DIR)) {
    const content = fs.readFileSync(file, 'utf8');
    let m;
    while ((m = callRe.exec(content)) !== null) {
      used.add(`pixos.${m[1]}`);
    }
  }
  const missing = [...used].filter(name => !api[name]).sort();
  if (missing.length > 0) {
    errors.push(
      `demos/**/*.pxs calls undocumented API(s) missing from pixoscript-api.json: ${missing.join(', ')}`
    );
  }
  if (errors.length > 0) {
    console.error('[generate-pixoscript-api] CHECK FAILED:');
    for (const e of errors) console.error('  - ' + e);
    process.exit(1);
  }
  console.log(
    `[generate-pixoscript-api] OK — ${Object.keys(api).length} APIs synced and all demo calls covered`
  );
  process.exit(0);
}

fs.writeFileSync(DOC_PATH, nextDoc, 'utf8');
console.log(
  `[generate-pixoscript-api] Updated docs/scripting/PIXOSCRIPT_REFERENCE.md (${Object.keys(api).length} APIs)`
);
