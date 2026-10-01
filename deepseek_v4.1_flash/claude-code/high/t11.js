const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S } = api;
S.density = 40; S.cars.length=0; S.peds.length=0; S.passed=0;
for (let i=0;i<45*400;i++){ step(1/45); if (i%300===0) draw(); }
console.log('t=400s phase=',PHASES[S.phase].key,'cars=',S.cars.length,'passed=',S.passed);
const f = v => v>=1e9? '  --' : v.toFixed(0).padStart(4);
const stopped = S.cars.filter(c=>c.v<1.2).sort((a,b)=>b.s-a.s);
console.log('stopped cars:', stopped.length);
for (const c of stopped.slice(0,18)){
  console.log(`  ${(c.dir+'/'+c.turn).padEnd(13)}#${String(c.id).padStart(4)} s=${c.s.toFixed(0).padStart(4)} off=${c.off.toFixed(1)} gaps[L${f(c._gl)} S${f(c._gs)} Y${f(c._gy)} P${f(c._gp)}]`);
}
