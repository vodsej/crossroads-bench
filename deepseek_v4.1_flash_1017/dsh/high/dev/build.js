/* build.js — inline CSS + JS into a single self-contained HTML file */
const fs = require('fs');
const path = require('path');
const dir = __dirname;
const part = f => fs.readFileSync(path.join(dir, f), 'utf8');
const css = part('style.css');
const js = ['01_core.js', '02_sim.js', '03_render.js'].map(part).join('\n');
let html = part('template.html');
html = html.replace('/*__CSS__*/', () => css);
html = html.replace('/*__JS__*/', () => js);
const raw = ['01_core.js', '02_sim.js', '03_render.js'].map(part).join('\n');
fs.writeFileSync(path.join(dir, '..', 'intersection.html'), html);
fs.writeFileSync(path.join(dir, '_bundle.js'), raw);
console.log('built intersection.html  ' + (html.length / 1024).toFixed(1) + ' KB');
