const api = require('./harness.js');
const { S, step, draw, PHASES, DIRS, signalFor, STOP_S } = api;
const DENS = +(process.env.D || 100);
S.density = DENS; S.cars.length=0; S.peds.length=0; S.passed=0;
const phaseCount = {};
for (let i=0;i<45*600;i++){
  step(1/45);
  phaseCount[PHASES[S.phase].key] = (phaseCount[PHASES[S.phase].key]||0)+1;
  if (i%300===0) draw();
}
console.log(`density ${DENS}: cars=${S.cars.length} passed=${S.passed} phase ticks=${JSON.stringify(phaseCount)}`);
const stopped = S.cars.filter(c=>c.v<1.2);
console.log('stopped:', stopped.length);
const root = stopped.filter(c => c._gl>=1e9 && c._gp>=1e9 && c._gy>=1e9 && c._gs>=1e9);
console.log('ROOT BLOCKERS:', root.length);
for (const c of root.slice(0,6)) console.log(`   ${c.dir}/${c.turn}#${c.id} s=${c.s.toFixed(0)} pos=(${c.px.toFixed(0)},${c.py.toFixed(0)})`);
const perDir = {};
for (const c of S.cars){ const k=c.dir; perDir[k]=(perDir[k]||0)+1; }
console.log('per direction:', JSON.stringify(perDir));

