const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S, signalFor, DIRS } = api;
S.density = 40; S.cars.length=0; S.peds.length=0; S.passed=0;
for (let i=0;i<45*600;i++){ step(1/45); if (i%300===0) draw(); }
const stopped = S.cars.filter(c=>c.v<1.2);
console.log(`t=600 phase=${PHASES[S.phase].key} cars=${S.cars.length} stopped=${stopped.length} passed=${S.passed}`);
console.log('\nROOT BLOCKERS (free to move but stopped):');
for (const c of stopped){
  const di = DIRS.indexOf(c.dir);
  const sig = signalFor(PHASES[S.phase].key, di);
  const green = c.turn==='left'? sig.l : sig.s;
  const free = c._gl >= 1e9 && c._gp >= 1e9 && c._gy >= 1e9;
  const atLine = c._gs < 1e9;
  if (free && !atLine){
    console.log(`  ${(c.dir+'/'+c.turn).padEnd(13)}#${c.id} s=${c.s.toFixed(0)} v=${c.v.toFixed(1)} GREEN=${green}  <-- BLOCKED BY NOTHING`);
  }
}
console.log('\nAll stopped, sorted by s:');
for (const c of stopped.sort((a,b)=>b.s-a.s).slice(0,14)){
  const f = v => v>=1e9? '--' : v.toFixed(0);
  console.log(`  ${(c.dir+'/'+c.turn).padEnd(13)}#${String(c.id).padStart(4)} s=${c.s.toFixed(0).padStart(4)} gaps[L${f(c._gl)} S${f(c._gs)} Y${f(c._gy)} P${f(c._gp)}]`);
}
