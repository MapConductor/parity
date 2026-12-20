// Shared by locate.mjs and check.mjs: where a name is *declared* in a platform's source.
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

/**
 * `repo`: the platform's repository directory in a workspace that has all SDKs
 * side by side; `roots`: where its sources are, relative to that repository.
 * In a platform's own CI, pass `--repo .` and only that platform is read.
 */
export const PLATFORMS = {
  android: { repo: 'android-sdk', roots: ['android-sdk-core/src/main/java', 'android-sdk-compose/src/main/java'], ext: '.kt' },
  ios: { repo: 'ios-sdk', roots: ['ios-sdk-core/Sources'], ext: '.swift' },
  // .tsx too: the React layer's components are there.
  js: { repo: 'react-sdk', roots: ['js-sdk-core/src', 'js-sdk-react/src'], ext: '.ts' },
  flutter: { repo: 'flutter-sdk', roots: ['flatter-sdk-core/lib', 'flatter-sdk-widgets/lib'], ext: '.dart' },
};

export const LAYER_OF = (platform, file) => {
  if (platform === 'android') return file.includes('android-sdk-compose/') ? 'ui' : 'core';
  if (platform === 'js') return file.includes('js-sdk-core/') ? 'core' : 'ui';
  // MapConductorSwiftUI is the UI layer; a file anywhere else that imports
  // SwiftUI is too, so nothing UI-bound passes as core in MapConductorFoundation.
  if (platform === 'ios') return file.includes('/Sources/MapConductorSwiftUI/') || /import SwiftUI/.test(readFileSync(file, 'utf8')) ? 'ui' : 'core';
  // flatter-sdk-widgets is the widget layer (android-sdk-compose's counterpart).
  if (platform === 'flutter') return file.includes('flatter-sdk-widgets/') ? 'ui' : 'core';
  return 'core';
};

const DECL = {
  '.kt': (n) => new RegExp(`^(?:[ \\t]*)(?:@[\\w.]+(?:\\([^)]*\\))?\\s+)*(?:(?:public|internal|private|open|abstract|sealed|data|value|inline|enum|annotation|fun|operator|infix|suspend|final|override) +)*(?:(?:class|interface|object|typealias) +|fun(?: <[^>]+>)? +(?:[\\w<>?, ]+\\.)?|(?:val|var|const val) +)${n}\\b`, 'm'),
  '.swift': (n) => new RegExp(`^\\s*(?:@[\\w()]+\\s+)*(?:(?:public|open|internal|private|fileprivate|final|static|nonisolated|@MainActor) +)*(?:class|struct|protocol|enum|actor|typealias|func|let|var) +${n}\\b`, 'm'),
  '.ts': (n) => new RegExp(`^\\s*export (?:declare )?(?:default )?(?:abstract )?(?:class|interface|function|const|type|namespace|enum|let) +${n}\\b`, 'm'),
  '.dart': (n) => new RegExp(`^(?:(?:abstract|base|final|interface|sealed|mixin) +)*(?:class|mixin|enum|typedef|extension type) +${n}\\b|^[\\w<>?, ]+ +${n}\\(|^(?:const|final) +${n}\\b`, 'm'),
};

function* walk(dir, ext) {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'build' || entry.startsWith('.')) continue;
    const p = join(dir, entry);
    if (statSync(p).isDirectory()) yield* walk(p, ext);
    else if ((p.endsWith(ext) || (ext === '.ts' && p.endsWith('.tsx'))) && !/\.(test|spec)\./.test(p) && !p.includes('/test/')) yield p;
  }
}

const cache = new Map();
export function files(root, platform) {
  root = resolve(root);
  const key = `${root}|${platform}`;
  if (!cache.has(key)) {
    const { roots, ext } = PLATFORMS[platform];
    const list = [];
    for (const r of roots) if (existsSync(join(root, r))) for (const f of walk(join(root, r), ext)) list.push({ path: f, text: readFileSync(f, 'utf8') });
    cache.set(key, list);
  }
  return cache.get(key);
}

/** Files (relative to the platform repository `root`) that declare `name` on `platform`. */
export function declaredIn(root, platform, name) {
  root = resolve(root);
  const ext = PLATFORMS[platform].ext;
  const re = DECL[ext](name);
  return files(root, platform).filter((f) => re.test(f.text)).map((f) => f.path.slice(root.length + 1));
}
