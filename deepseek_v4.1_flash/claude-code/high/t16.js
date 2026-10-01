const api = require('./harness.js');
const { S, step, draw, PHASES, DIRS, signalFor, STOP_S } = api;
S.density = 100; S.cars.length=0; S.peds.length=0; S.passed=0;
for (let i=0;i<45*600;i++){ step(1/45); if (i%300===0) draw(); }
const f = v => v>=1e9? '  --' : v.toFixed(0).padStart(4);
console.log(`phase=${PHASES[S.phase].key} cars=${S.cars.length} passed=${S.passed}`);
for (const d of DIRS){
  const arr = S.cars.filter(c=>c.dir===d).sort((a,b)=>b.s-a.s);
  const sig = signalFor(PHASES[S.phase].key, DIRS.indexOf(d));
  console.log(`\n${d} approach  (signal s=${sig.s} l=${sig.l}) queue=${arr.length}`);
  for (const c of arr.slice(0,4)){
    console.log(`   ${c.turn.padEnd(8)}#${String(c.id).padStart(4)} s=${c.s.toFixed(0).padStart(4)} v=${c.v.toFixed(1)} pos=(${c.px.toFixed(0)},${c.py.toFixed(0)}) gaps[L${f(c._gl)} S${f(c._gs)} Y${f(c._gy)} P${f(c._gp)}]`);
  }
}
