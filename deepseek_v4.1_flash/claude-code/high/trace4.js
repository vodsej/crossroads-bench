const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S, DIRS, dClear } = api;
S.density = 30; S.cars.length = 0; S.peds.length = 0; S.passed = 0;
for (let i=0;i<45*90;i++){
  step(1/45);
  if (i%(45*5)===0){
    // find a stopped car that is PAST the stop line (shouldn't be, if green)
    const bad = S.cars.filter(c=>c.s>STOP_S+2 && c.v<1.5 && c.s < 900);
    if (bad.length){
      const c = bad[0];
      const f = v => v>=1e9? '--' : v.toFixed(0);
      const others = S.cars.filter(o=>o!==c && Math.abs(o.s-c.s)<120)
        .map(o=>`${o.dir}/${o.turn[0]}#${o.id}@${o.s.toFixed(0)}(v${o.v.toFixed(0)},off${o.off.toFixed(1)})`);
      console.log(`t=${(i/45).toFixed(0)}s ph=${PHASES[S.phase].key} STUCK ${c.dir}/${c.turn}#${c.id} s=${c.s.toFixed(0)} v=${c.v.toFixed(1)} gaps[l/s/y/p]=${f(c._gl)}/${f(c._gs)}/${f(c._gy)}/${f(c._gp)} dClear.k=${dClear(c).k.toFixed(1)}`);
      console.log(`      near: ${others.join('  ')}`);
    }
  }
}
console.log('passed=',S.passed);
