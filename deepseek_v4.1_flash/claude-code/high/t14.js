const api = require('./harness.js');
const { S, step, PHASES, DIRS, signalFor, arcLengthAt, dClear } = api;
S.density = 40; S.cars.length=0; S.peds.length=0; S.passed=0;
for (let i=0;i<45*600;i++) step(1/45);
const t = S.cars.find(c=>c.v<1.2 && c._gl>=1e9 && c._gp>=1e9 && c._gy>=1e9 && c._gs>=1e9);
if (!t){ console.log('none found this run'); process.exit(0); }
console.log(`watching ${t.dir}/${t.turn}#${t.id} on phase ${PHASES[S.phase].key}`);
for (let k=0;k<90;k++){
  const s0 = t.s, v0 = t.v;
  step(1/45);
  const sig = signalFor(PHASES[S.phase].key, DIRS.indexOf(t.dir));
  console.log(`k=${String(k).padStart(3)} ph=${PHASES[S.phase].key.padEnd(3)} sig(s=${sig.s},l=${sig.l}) s ${s0.toFixed(3)} -> ${t.s.toFixed(3)} (d=${(t.s-s0).toFixed(3)}) v=${t.v.toFixed(2)} gaps[L${t._gl>=1e9?'--':t._gl.toFixed(0)} Y${t._gy>=1e9?'--':t._gy.toFixed(0)}] inList=${S.cars.includes(t)}`);
  if (!S.cars.includes(t)) { console.log('GONE from list at k='+k); break; }
}
