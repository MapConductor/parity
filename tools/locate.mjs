#!/usr/bin/env node
// node tools/locate.mjs Name [Name...] : where each name is declared, per platform (helps writing the manifest).
import { declaredIn, PLATFORMS } from './decl.mjs';
const ROOT = new URL('../..', import.meta.url).pathname.replace(/\/$/, '');
const snake = (n) => n.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toLowerCase();
for (const name of process.argv.slice(2)) {
  const row = {};
  for (const p of Object.keys(PLATFORMS)) row[p] = declaredIn(`${ROOT}/${PLATFORMS[p].repo}`, p, name);
  console.log(JSON.stringify({ name, ...row }));
}
