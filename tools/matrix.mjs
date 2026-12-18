#!/usr/bin/env node
// Cross-platform presence matrix of the names extract.mjs found. Names are
// compared case-insensitively after dropping `_` (Dart / Kotlin spelling).
//   node tools/extract.mjs | node tools/matrix.mjs [--kinds types|all]
import { readFileSync } from 'node:fs';
const decls = JSON.parse(readFileSync(0, 'utf8'));
const onlyTypes = !process.argv.includes('--kinds=all');
const TYPE_KINDS = new Set(['class', 'interface', 'struct', 'protocol', 'enum', 'actor', 'mixin', 'typedef', 'typealias', 'type', 'namespace', 'extension type']);
const key = (n) => n.toLowerCase().replace(/_/g, '');
const platforms = ['android', 'ios', 'js', 'flutter'];
const groups = (p) => ({ android: ['android'], ios: ['ios'], js: ['js', 'js-react'], flutter: ['flutter'] }[p]);
const byKey = new Map();
for (const d of decls) {
  if (onlyTypes && !TYPE_KINDS.has(d.kind)) continue;
  const k = key(d.name);
  if (!byKey.has(k)) byKey.set(k, { name: d.name, on: new Set() });
  for (const p of platforms) if (groups(p).includes(d.platform)) byKey.get(k).on.add(p);
}
const rows = [...byKey.values()].sort((a, b) => a.name.localeCompare(b.name));
const count = (pred) => rows.filter(pred).length;
const summary = {
  names: rows.length,
  onAllFour: count((r) => r.on.size === 4),
  androidOnly: count((r) => r.on.size === 1 && r.on.has('android')),
  missingOnlyOn: Object.fromEntries(platforms.map((p) => [p, count((r) => r.on.size === 3 && !r.on.has(p))])),
  onlyOn: Object.fromEntries(platforms.map((p) => [p, count((r) => r.on.size === 1 && r.on.has(p))])),
};
console.log(JSON.stringify(summary, null, 1));
if (process.argv.includes('--rows')) for (const r of rows) console.log(platforms.map((p) => (r.on.has(p) ? 'x' : '.')).join(''), r.name);
