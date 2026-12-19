#!/usr/bin/env node
// Extracts the public top-level declarations of each platform's core / UI layer
// into one shape: { platform, layer, name, kind, source }. Reads the API dumps
// each SDK already keeps for its own freeze gate (Android apiDump, iOS
// api-surface.sh, JS api-surface.mjs); Dart has none, so its lib/src is scanned.
//
//   node tools/extract.mjs [--root /Users/masashi/mapconductor] > out.json
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const rootArg = process.argv.indexOf('--root');
const ROOT = rootArg > 0 ? process.argv[rootArg + 1] : new URL('../..', import.meta.url).pathname;

const SOURCES = [
  { platform: 'android', layer: 'core', file: 'android-sdk/android-sdk-core/api/android-sdk-core.api', parse: parseKotlinApi },
  { platform: 'android', layer: 'ui', file: 'android-sdk/android-sdk-compose/api/android-sdk-compose.api', parse: parseKotlinApi },
  // MapConductorCore only re-exports these two since the split (PLAN.md step 3b).
  { platform: 'ios', layer: 'core', file: 'ios-sdk/ios-sdk-core/api/MapConductorFoundation.api.swift', parse: parseSwiftApi },
  { platform: 'ios', layer: 'ui', file: 'ios-sdk/ios-sdk-core/api/MapConductorSwiftUI.api.swift', parse: parseSwiftApi },
  { platform: 'js', layer: 'core', file: 'react-sdk/js-sdk-core/api/js-sdk-core.api.d.ts', parse: parseDts },
  { platform: 'js-react', layer: 'ui', file: 'react-sdk/js-sdk-react/api/js-sdk-react.api.d.ts', parse: parseDts },
  { platform: 'flutter', layer: 'core', dir: 'flutter-sdk/flatter-sdk-core/lib', parse: parseDart },
];

function parseKotlinApi(text) {
  const out = [];
  // `public final class com.mapconductor.core.marker.MarkerState : ... {`
  const re = /^public (?:(?:final|abstract|static|synthetic) )*(class|interface) ([\w.$]+)/gm;
  for (const m of text.matchAll(re)) {
    const fq = m[2];
    let name = fq.split('.').pop();
    if (/Kt$/.test(name)) continue; // file facades hold top-level functions, not types
    if (name.includes('$')) continue; // nested types (companions, inner classes)
    out.push({ name, kind: m[1], source: fq });
  }
  // Top-level functions live in `XxxKt` facades: `public static final ... name(`
  let facade = null;
  for (const line of text.split('\n')) {
    const f = line.match(/^public final class ([\w.$]+Kt) /);
    if (f) { facade = f[1]; continue; }
    if (line.startsWith('}')) { facade = null; continue; }
    if (!facade) continue;
    const fn = line.match(/^\s+public static final [^(]* ([a-zA-Z_]\w*)\(/);
    if (fn && !fn[1].startsWith('access$') && !/-[A-Za-z0-9]+$/.test(fn[1])) out.push({ name: fn[1], kind: 'function', source: facade });
  }
  return out;
}

function parseSwiftApi(text) {
  const out = [];
  const re = /^(?:@[\w()., ]+ )*(?:public|open) (?:final )?(class|struct|protocol|enum|actor|typealias|func) ([A-Za-z_]\w*)/gm;
  for (const m of text.matchAll(re)) out.push({ name: m[2], kind: m[1], source: 'swiftinterface' });
  return out;
}

function parseDts(text) {
  const out = [];
  const re = /^(?:export )?declare (?:abstract )?(class|interface|function|const|type|namespace|enum) ([A-Za-z_$][\w$]*)/gm;
  for (const m of text.matchAll(re)) out.push({ name: m[2], kind: m[1], source: 'd.ts' });
  // `interface X {` / `type X =` without `declare` (re-exported later)
  for (const m of text.matchAll(/^(interface|type) ([A-Za-z_$][\w$]*)/gm)) out.push({ name: m[2], kind: m[1], source: 'd.ts' });
  return out;
}

function walk(dir) {
  const files = [];
  for (const entry of readdirSync(dir)) {
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) files.push(...walk(p));
    else if (p.endsWith('.dart')) files.push(p);
  }
  return files;
}

function parseDart(_text, dir) {
  const out = [];
  const re = /^(?:(?:abstract|base|final|interface|sealed|mixin) +)*(class|mixin|enum|typedef|extension type) +([A-Za-z]\w*)/gm;
  const fnRe = /^(?!class|enum|import|export|part|typedef|const|final|var|abstract|mixin|extension)[\w<>?, ]+ ([a-z]\w*)\(/gm;
  for (const file of walk(dir)) {
    const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const m of text.matchAll(re)) out.push({ name: m[2], kind: m[1], source: file.slice(dir.length + 1) });
    for (const m of text.matchAll(fnRe)) out.push({ name: m[1], kind: 'function', source: file.slice(dir.length + 1) });
  }
  return out;
}

const result = [];
for (const s of SOURCES) {
  const path = join(ROOT, s.file ?? s.dir);
  if (!existsSync(path)) { console.error(`missing: ${path}`); continue; }
  const decls = s.dir ? s.parse('', path) : s.parse(readFileSync(path, 'utf8'));
  const seen = new Set();
  for (const d of decls) {
    if (d.name.startsWith('_') || seen.has(d.name)) continue;
    seen.add(d.name);
    result.push({ platform: s.platform, layer: s.layer, ...d });
  }
}
process.stdout.write(JSON.stringify(result, null, 1));
