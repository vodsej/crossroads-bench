const api = require('./harness.js');
const { S, step, PHASES, STOP_S, SPAWN_D, DIRS } = api;
S.density = 0; S.cars.length = 0; S.peds.length = 0; S.passed = 0;
const events = [];
let lastPhase = '';
for (let i=0;i<45*240;i++){
  const before = new Set(S.cars);
  step(1/45);
  if (PHASES[S.phase].key !== lastPhase){ lastPhase = PHASES[S.phase].key; events.push(`${(i/45).toFixed(1)}s  PHASE ${lastPhase}`); }
  for (const c of S.cars){
    if (!before.has(c) && c.s > 400) {} // ignore
  }
  if (S.cars.some(c=>c.s<0)) {}
}
console.log('spawned-pool now:', S.cars.length, 'passed:', S.passed);
// print a compact timeline of the first 100s
console.log(events.slice(0,40).join('\n'));

// Now watch one approach's queue over time
console.log('\n--- queue on the North approach ---');
S.cars.length = 0; S.density = 30; S.spawnC={N:0,E:0,S:0,W:0};
for (let i=0;i<45*160;i++){
  step(1/45);
  if (i % (45*10) === 0){
    const ns = S.cars.filter(c=>c.dir==='N').sort((a,b)=>a.s-b.s);
    const stuck = ns.filter(c=>c.v<1).length;
    console.log(`  t=${(i/45).toFixed(0).padStart(3)}s phase=${PHASES[S.phase].key.padEnd(3)} N cars=${String(ns.length).padStart(3)} stopped=${String(stuck).padStart(3)} s=[${ns.slice(0,8).map(c=>c.s.toFixed(0)).join(', ')}${ns.length>8?', ...':''}] passed=${S.passed}`);
  }
}
