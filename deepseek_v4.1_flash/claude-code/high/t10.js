const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S, yieldsTo, CONF } = api;
S.density = 40; S.cars.length=0; S.peds.length=0; S.passed=0;
for (let i=0;i<45*120;i++) step(1/45);
// find the longest stopped car
let worst=null, wt=0;
for (const c of S.cars){ if (c.v<1){ const t=120; if(!worst){worst=c;} } }
const tgt = S.cars.filter(c=>c.v<1 && c.turn==='left')[0];
if (!tgt){ console.log('no stopped left-turner; cars=',S.cars.length); process.exit(0); }
console.log(`target ${tgt.dir}/${tgt.turn}#${tgt.id} s=${tgt.s.toFixed(1)} off=${tgt.off.toFixed(1)}`);
const f = v => v>=1e9? '  --' : v.toFixed(0).padStart(4);
for (let k=0;k<45*30;k++){
  step(1/45);
  if (k%45===0){
    const di=0;
    const yields=[];
    for (const o of S.cars){
      if (o===tgt||o.dead) continue;
      if (!yieldsTo(tgt.dir,tgt.turn,o.dir,o.turn)) continue;
      const cf = o.P===tgt.P?null:CONF[tgt.dir+'|'+tgt.turn][o.dir+'|'+o.turn];
      if (o.P!==tgt.P && !cf) continue;
      const myD = o.P===tgt.P?0:cf.dA-tgt.s;
      const oD  = o.P===tgt.P?o.s-tgt.s:cf.dB-o.s;
      yields.push(`${o.dir}/${o.turn[0]}#${o.id}(v${o.v.toFixed(0)},oD${oD.toFixed(0)})`);
    }
    console.log(`t+${(k/45).toFixed(0).padStart(2)} ph=${PHASES[S.phase].key.padEnd(3)} s=${tgt.s.toFixed(0).padStart(4)} v=${tgt.v.toFixed(1)} gaps[L${f(tgt._gl)} S${f(tgt._gs)} Y${f(tgt._gy)} P${f(tgt._gp)}] yields-> ${yields.slice(0,4).join(' ')||'none'}`);
  }
  if (!S.cars.includes(tgt)) { console.log('  FINALLY CLEARED'); break; }
}
