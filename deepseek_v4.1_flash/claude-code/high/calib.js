const api = require('./harness.js');
const { S, step, draw, PHASES } = api;
// first, fix the phase cycle so we can measure raw capacity reliably
function run(seconds, density, warm){
  S.density = density; S.cars.length = 0; S.peds.length = 0;
  S.passed = 0; S.waitAcc = 0; S.waitN = 0;
  const n = Math.round(seconds*45);
  for (let i=0;i<n;i++){ step(1/45); if (i%90===0) draw(); }
  return { cars:S.cars.length, passed:S.passed, wait: S.waitN?(S.waitAcc/S.waitN):0 };
}
for (const d of [0,20,40,60,80,100]){
  const r = run(300, d);
  console.log(`density ${String(d).padStart(3)} -> cars ${String(r.cars).padStart(3)}  passed ${String(r.passed).padStart(5)} in 300s  (${(r.passed/300).toFixed(2)}/s)  avgWait ${r.wait.toFixed(1)}s`);
}
