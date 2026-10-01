const api = require('./harness.js');
const { S, step, draw } = api;
// A: normal
function run(seconds, density, killPeds){
  S.density=density; S.cars.length=0; S.peds.length=0; S.passed=0; S.waitAcc=0; S.waitN=0;
  for (let i=0;i<seconds*45;i++){ step(1/45); if (killPeds) S.peds.length=0; if (i%120===0) draw(); }
  return {cars:S.cars.length, passed:S.passed};
}
for (const d of [30,100]){
  const a = run(300, d, false);
  const b = run(300, d, true);
  console.log(`density ${d}:  with peds -> ${a.cars} cars, ${a.passed} passed   |  no peds -> ${b.cars} cars, ${b.passed} passed`);
}
