#!/usr/bin/env node
// Authoring helper: computes `expected` for the draft vectors in vectors/drafts
// by running the JS implementations ported from Android (react-sdk, next to
// this repository), and writes the result to vectors/. Run it when adding a
// case, then check the result against Android's runner (Android is the
// reference; this helper only saves computing timelines by hand).
//
//   node tools/fill-expected.mjs        (needs ../react-sdk with node_modules)
import { build } from '../../react-sdk/node_modules/esbuild/lib/main.js';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const here = new URL('..', import.meta.url).pathname;
const react = new URL('../../react-sdk/', import.meta.url).pathname;
const out = join(mkdtempSync(join(tmpdir(), 'parity-')), 'impl.mjs');
await build({
  stdin: {
    contents: `export { AddProgressTracker } from '${react}js-sdk-react/src/AddProgress.ts';
               export { OwnedOverlays } from '${react}js-sdk-react/src/OwnedOverlays.ts';`,
    resolveDir: react, loader: 'ts',
  },
  bundle: true, platform: 'node', format: 'esm', outfile: out, logLevel: 'error',
  alias: { '@mapconductor/js-sdk-core': `${react}js-sdk-core/src/index.ts` },
  nodePaths: [`${react}node_modules`],
});
const { AddProgressTracker, OwnedOverlays } = await import(pathToFileURL(out).href);

/** Android's InfoBubbleOverlay arithmetic (compose/info/InfoWindowOverlay.kt). */
function infoBubbleOffset(i) {
  const axis = (k, size) =>
    i.position[k] + (-i.tailOffset[k] * i.bubbleSize[size]) +
    ((0.5 - i.iconAnchor[k]) * i.iconSize[size]) + ((i.infoAnchor[k] - 0.5) * i.iconSize[size]);
  return { x: axis('x', 'width'), y: axis('y', 'height') };
}

function ownedOverlays(input) {
  const objects = new Map();
  const obj = (s) => { if (!objects.has(s.ref)) objects.set(s.ref, { id: s.id, value: s.value, ref: s.ref }); return objects.get(s.ref); };
  const held = new Map((input.others ?? []).map((s) => [s.id, obj(s)]));
  const collector = {
    batchChanges: (f) => f(),
    applyDiff: (added, removedIds) => { for (const id of removedIds) held.delete(id); for (const s of added) held.set(s.id, s); },
  };
  const owned = new OwnedOverlays(collector, (target, source) => { if (target.value !== source.value) target.value = source.value; });
  return input.steps.map((step) => {
    let added = []; let removedIds = [];
    if (step.clear) {
      const before = new Set(held.keys()); owned.clear();
      removedIds = [...before].filter((id) => !held.has(id));
    } else {
      ({ added, removedIds } = owned.set(step.set.map(obj)));
    }
    return {
      added: added.map((s) => s.ref),
      removedIds: [...removedIds].sort(),
      holds: Object.fromEntries([...held.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([id, s]) => [id, { ref: s.ref, value: s.value }])),
    };
  });
}

function addProgress(input) {
  // Starts far from 0: js keeps lastProgressAt = 0 where Android keeps -inf (drift, PLAN step 2);
  // a clock near 0 would show it, real clocks never are.
  let now = 10_000; let order = 0; const tasks = new Map(); const calls = [];
  const timers = { set: (cb, ms) => { const h = ++order; tasks.set(h, { due: now + ms, order: h, cb }); return h; }, clear: (h) => tasks.delete(h) };
  const tracker = new AddProgressTracker(() => ({
    onAddStart: (t) => calls.push(`start ${t}`),
    onAddProgress: (a, t) => calls.push(`progress ${a}/${t}`),
    onAddEnd: (t) => calls.push(`end ${t}`),
  }), () => now, timers);
  const objects = new Map();
  const obj = (s) => { if (!objects.has(s.ref)) objects.set(s.ref, { id: s.id }); return objects.get(s.ref); };
  let lastIds = new Set();
  for (const step of input.steps) {
    if (step.set) {
      const list = step.set.map(obj);
      const ids = new Set(list.map((s) => s.id));
      const added = list.filter((s) => !lastIds.has(s.id));
      const removedIds = [...lastIds].filter((id) => !ids.has(id));
      tracker.track(added, removedIds, list.length);
      lastIds = ids;
    } else if (step.arrived) {
      tracker.arrived(step.arrived.map((ref) => objects.get(ref)));
    } else if ('drawing' in step) {
      tracker.drawingChanged(step.drawing);
    } else if ('advance' in step) {
      const end = now + step.advance;
      for (;;) {
        const next = [...tasks.values()].filter((t) => t.due <= end).sort((a, b) => a.due - b.due || a.order - b.order)[0];
        if (!next) break;
        tasks.delete(next.order); now = Math.max(now, next.due); next.cb();
      }
      now = end;
    }
  }
  return calls;
}

const fns = { infoBubbleOffset, OwnedOverlays: ownedOverlays, AddProgressTracker: addProgress };
for (const name of ['info-bubble', 'owned-overlays', 'add-progress']) {
  const draft = JSON.parse(readFileSync(join(here, `vectors/drafts/${name}.json`), 'utf8'));
  for (const c of draft.cases) c.expected = fns[c.fn](c.input);
  writeFileSync(join(here, `vectors/${name}.json`), JSON.stringify(draft, null, 1) + '\n');
  console.log(name, draft.cases.map((c) => `${c.id}: ${JSON.stringify(c.expected)}`).join('\n  '));
}
