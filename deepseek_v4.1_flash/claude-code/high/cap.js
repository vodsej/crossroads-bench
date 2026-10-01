const api = require('./harness.js');
const { S, step, draw, PHASES, DIRS } = api;
// Saturate ONE approach only and measure its discharge rate.
function measure(dir, sec){
  S.density = 0; S.cars.length = 0; S.peds.length = 0; S.passed = 0;
  S.spawnC = {N:0,E:0,S:0,W:0};
  const html = null;
  // brute force: keep the approach permanently full
  let passed = 0;
  const ids = new Set();
  for (let i=0;i<sec*45;i++){
    // top up the chosen approach
    let n = S.cars.filter(c=>c.dir===dir).length;
    while (n < 18){
      const turn = (i % 10 === 0) ? 'left' : 'straight';
      const c = api.makeCar ? api.makeCar(dir, turn, S.rnd) : null;
      if (!c) break;
      c.s = 5 + n*22; S.cars.push(c); n++;
    }
    step(1/45);
    if (i%300===0) draw();
  }
  return S.passed;
}
// makeCar isn't exported; use regenTraffic instead with density pinned high on one dir
function measure2(dir, sec){
  S.density = 100; S.cars.length = 0; S.peds.length = 0; S.passed = 0;
  S.spawnC = {N:0,E:0,S:0,W:0};
  for (let i=0;i<sec*45;i++){
    step(1/45);
    // keep only the target approach in the pool
    for (let k=S.cars.length-1;k>=0;k--) if (S.cars[k].dir !== dir && S.cars[k].s < 300) S.cars.splice(k,1);
    if (i%300===0) draw();
  }
  return S.passed;
}
console.log('Discharge capacity, per approach (cars in 300s):');
for (const d of DIRS){
  const p = measure2(d, 300);
  console.log(`  ${d}: ${p}  (${(p/300).toFixed(2)}/s)`);
}
