// Scans <model>/<harness>[/<effort>]/ for a final HTML file and writes manifest.json.
// Usage: node scripts/build-manifest.mjs
import { readdirSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SKIP = new Set(['scripts', 'node_modules']);
const EFFORT_ORDER = ['low', 'medium', 'high', 'xhigh', 'max'];

const subdirs = (dir) =>
  readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !d.name.startsWith('.') && !SKIP.has(d.name))
    .map((d) => d.name);

// intersection.html > index.html > the single other *.html (ignoring _/. prefixed junk)
function finalHtml(dir) {
  const files = readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.endsWith('.html'))
    .map((d) => d.name);
  if (files.includes('intersection.html')) return 'intersection.html';
  if (files.includes('index.html')) return 'index.html';
  const rest = files.filter((f) => !f.startsWith('_') && !f.startsWith('.'));
  return rest.length === 1 ? rest[0] : null;
}

const natural = new Intl.Collator('en', { numeric: true, sensitivity: 'base' }).compare;
const effortRank = (e) => {
  if (e === null) return -1;
  const i = EFFORT_ORDER.indexOf(e);
  return i === -1 ? EFFORT_ORDER.length : i;
};

const runs = [];
for (const model of subdirs(ROOT)) {
  for (const harness of subdirs(join(ROOT, model))) {
    const hdir = join(ROOT, model, harness);
    const top = finalHtml(hdir);
    if (top) runs.push({ model, harness, effort: null, path: `${model}/${harness}/${top}` });
    for (const effort of subdirs(hdir)) {
      const f = finalHtml(join(hdir, effort));
      if (f) runs.push({ model, harness, effort, path: `${model}/${harness}/${effort}/${f}` });
    }
  }
}

runs.sort(
  (a, b) =>
    natural(a.model, b.model) ||
    natural(a.harness, b.harness) ||
    effortRank(a.effort) - effortRank(b.effort) ||
    natural(a.effort ?? '', b.effort ?? '')
);

writeFileSync(
  join(ROOT, 'manifest.json'),
  JSON.stringify({ generated: new Date().toISOString(), runs }, null, 2) + '\n'
);
console.log(`manifest.json: ${runs.length} runs`);
