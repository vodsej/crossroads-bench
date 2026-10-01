const api = require('./harness.js');
const { S, step, draw, PHASES } = api;
function run(sec, d){
  S.density=d; S.cars.length=0; S.peds.length=0; S.passed=0; S.waitAcc=0; S.waitN=0;
  for (const c of []) {}
  const stalled = new Map(); let worst=0, worstCar='';
  const n = sec*45;
  for (let i=0;i<n;i++){
    step(1/45);
    for (const c of S.cars){
      if (c.v < 1.0) {
        const t = (stalled.get(c.id)||0) + 1/45;
        stalled.set(c.id, t);
        if (t>worst){ worst=t; worstCar=`${c.dir}/${c.turn}@s${c.s.toFixed(0)} ph=${PHASES[S.phase].key}`; }
      } else stalled.set(c.id, 0);
    }
    if (i%300===0) draw();
  }
  return { cars:S.cars.length, passed:S.passed, worst, worstCar };
}
for (const d of [40, 100]){
  const r = run(600, d);
  console.log(`density ${d} (10 min): passed=${r.passed} (${(r.passed/600).toFixed(2)}/s)  cars=${r.cars}  longest single stop=${r.worst.toFixed(1)}s  [${r.worstCar}]`);
}
