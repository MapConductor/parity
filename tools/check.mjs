#!/usr/bin/env node
// Checks the manifest against the SDK sources. Exit 1 if an `ok` entry is not
// true any more (file gone, name not declared there, or not in the core layer),
// or a pending entry is past its `until` date. Prints the parity table.
//
//   In a platform's CI (parity is a submodule at <repo>/parity):
//     node parity/tools/check.mjs --platform android --repo .
//   In a workspace with every SDK side by side (the default root is parity/..):
//     node tools/check.mjs [--root DIR] [--table]
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { declaredIn, LAYER_OF, PLATFORMS } from './decl.mjs';

const arg = (name) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : undefined; };
const ROOT = (arg('--root') ?? new URL('../..', import.meta.url).pathname).replace(/\/$/, '');
const REPO = arg('--repo');
const only = arg('--platform');
if (REPO && !only) { console.error('--repo needs --platform'); process.exit(2); }
const repoRoot = (p) => resolve(REPO ?? join(ROOT, PLATFORMS[p].repo));
const platforms = Object.keys(PLATFORMS).filter((p) => !only || p === only);
const today = new Date().toISOString().slice(0, 10);

const failures = [];
const table = [];
for (const file of readdirSync(new URL('../manifest', import.meta.url).pathname).filter((f) => f.endsWith('.json'))) {
  const manifest = JSON.parse(readFileSync(new URL(`../manifest/${file}`, import.meta.url), 'utf8'));
  for (const unit of manifest.units) {
    const row = { unit: unit.name };
    for (const p of platforms) {
      const entry = unit[p];
      if (!entry) { failures.push(`${file}: ${unit.name}: no entry for ${p}`); row[p] = '?'; continue; }
      if (entry.status === 'pending') {
        row[p] = 'pending';
        if (entry.until && entry.until < today) failures.push(`${unit.name} [${p}]: pending past ${entry.until}: ${entry.note ?? ''}`);
        continue;
      }
      const name = entry.name ?? unit.name;
      const root = repoRoot(p);
      const path = join(root, entry.file ?? '');
      if (!entry.file || !existsSync(path)) { failures.push(`${unit.name} [${p}]: file not found: ${entry.file}`); row[p] = 'FAIL'; continue; }
      const declared = declaredIn(root, p, name);
      if (!declared.includes(entry.file)) {
        failures.push(`${unit.name} [${p}]: ${name} is not declared in ${entry.file}` + (declared.length ? ` (declared in: ${declared.join(', ')})` : ' (declared nowhere)'));
        row[p] = 'FAIL'; continue;
      }
      if (LAYER_OF(p, path) !== unit.layer) { failures.push(`${unit.name} [${p}]: ${entry.file} is in the ${LAYER_OF(p, path)} layer, the manifest says ${unit.layer}`); row[p] = 'FAIL'; continue; }
      row[p] = entry.name ? `ok (${entry.name})` : 'ok';
    }
    table.push(row);
  }
}

if (process.argv.includes('--table') || failures.length) {
  const w = Math.max(...table.map((r) => r.unit.length));
  console.log(['unit'.padEnd(w), ...platforms.map((p) => p.padEnd(26))].join(' | '));
  for (const r of table) console.log([r.unit.padEnd(w), ...platforms.map((p) => String(r[p]).padEnd(26))].join(' | '));
  const counts = Object.fromEntries(platforms.map((p) => [p, table.filter((r) => String(r[p]).startsWith('ok')).length]));
  console.log(`\nok per platform (of ${table.length}):`, JSON.stringify(counts));
}
if (failures.length) {
  console.error(`\n${failures.length} problem(s):\n- ${failures.join('\n- ')}`);
  process.exit(1);
}
