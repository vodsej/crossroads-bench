const api = require('./harness.js');
const { S, step, draw, PHASES, DIRS, signalFor } = api;
S.density = 40; S.cars.length=0; S.peds.length=0; S.passed=0;
for (let i=0;i<45*600;i++){ step(1/45); if (i%300===0) draw(); }
const blocked = S.cars.filter(c=>c.v<1.2 && c._gl>=1e9 && c._gp>=1e9 && c._gy>=1e9 && c._gs>=1e9);
console.log('root blockers:', blocked.length);
for (const c of blocked.slice(0,3)){
  console.log(`\n${c.dir}/${c.turn}#${c.id} s=${c.s.toFixed(1)} L=${c.P.L.toFixed(0)} pos=(${c.px.toFixed(1)},${c.py.toFixed(1)}) h=(${c.hx.toFixed(2)},${c.hy.toFixed(2)})`);
  console.log('  cars within 70 units:');
  for (const o of S.cars){
    if (o===c) continue;
    const d = Math.hypot(o.px-c.px, o.py-c.py);
    if (d < 70){
      const lon = (o.px-c.px)*c.hx + (o.py-c.py)*c.hy;
      const lat = Math.abs(-(o.px-c.px)*c.hy + (o.py-c.py)*c.hx);
      const same = o.P===c.P;
      console.log(`    ${(o.dir+'/'+o.turn).padEnd(13)}#${String(o.id).padStart(4)} d=${d.toFixed(1).padStart(5)} lon=${lon.toFixed(1).padStart(7)} lat=${lat.toFixed(1).padStart(5)} v=${o.v.toFixed(1).padStart(5)} samePath=${same} pos=(${o.px.toFixed(0)},${o.py.toFixed(0)})`);
    }
  }
}
