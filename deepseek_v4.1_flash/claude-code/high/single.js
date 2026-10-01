const api = require('./harness.js');
const { S, step, draw, PHASES, DIRS, SPAWN_D } = api;
const src = require('fs').readFileSync('./harness.js','utf8');
// expose makeCar via a second probe
const html = require('fs').readFileSync('index.html','utf8');
const code = html.split('<script>')[1].split('</script>')[0];
const probe = '\n;globalThis.__x = { makeCar, PATHS, STOP_S };\n';
new Function(code + probe)();
const { makeCar, PATHS, STOP_S } = globalThis.__x;

function trial(dir, turn){
  S.cars.length = 0; S.peds.length = 0;
  const r = (()=>{ let i=0; return ()=> (i = (i*1103515245+12345) & 0x7fffffff)/0x7fffffff; })();
  const c = makeCar(dir, turn, r);
  c.s = 60; c.v = 25;
  S.cars.push(c);
  const P = c.P;
  let t = 0, stuckFor = 0, maxStuck = 0, minV = 999;
  for (let i=0;i<45*120 && !c.dead;i++){
    step(1/45); t += 1/45;
    if (c.v < 1) stuckFor += 1/45; else stuckFor = 0;
    maxStuck = Math.max(maxStuck, stuckFor);
    minV = Math.min(minV, c.v);
    if (t > 60 && stuckFor > 12) break;
  }
  return { dead: !!c.dead, s: c.s, L: P.L, t, maxStuck, minV };
}
console.log('single vehicle crossing an empty junction (starts at s=60):');
for (const d of DIRS){
  for (const turn of ['straight','right','left']){
    const r = trial(d, turn);
    const ok = r.dead ? 'PASS' : 'STUCK';
    console.log(`  ${(d+'|'+turn).padEnd(12)} ${ok}  reached s=${r.s.toFixed(0)}/${r.L.toFixed(0)}  t=${r.t.toFixed(1)}s  longestStop=${r.maxStuck.toFixed(1)}s`);
  }
}
