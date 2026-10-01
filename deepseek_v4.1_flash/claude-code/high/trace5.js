const api = require('./harness.js');
const { S, step, PHASES, STOP_S, pedPoint } = api;
S.density = 30; S.cars.length=0; S.peds.length=0; S.passed=0;
let dumped = 0;
for (let i=0;i<45*60;i++){
  step(1/45);
  if (dumped < 8 && i%(45*3)===0){
    // find a car with a small pedGap
    const c = S.cars.find(x=>x._gp < 1e9);
    if (c){
      const noseX = c.px + c.hx*(c.len*0.5+5), noseY = c.py + c.hy*(c.len*0.5+5);
      let best=null, bg=1e9;
      for (const p of S.peds){
        const pp = pedPoint(p);
        const dx=pp.x-noseX, dy=pp.y-noseY;
        const lon=dx*c.hx+dy*c.hy, perp=Math.abs(-dx*c.hy+dy*c.hx);
        if (lon>-10&&lon<46&&perp<c.w*0.5+2.6 && lon<bg){ bg=lon; best={p,pp,lon,perp}; }
      }
      if (best){
        dumped++;
        console.log(`t=${(i/45).toFixed(0)}s ph=${PHASES[S.phase].key} car ${c.dir}/${c.turn}#${c.id} at s=${c.s.toFixed(0)} v=${c.v.toFixed(1)}`);
        console.log(`    nose=(${noseX.toFixed(0)},${noseY.toFixed(0)}) heading=(${c.hx.toFixed(2)},${c.hy.toFixed(2)})`);
        console.log(`    PED #${best.p.id} crossing ${best.p.C.id}(axis ${best.p.axis}) s=${best.p.s.toFixed(1)} lat=${best.p.lat} -> world (${best.pp.x.toFixed(0)},${best.pp.y.toFixed(0)})  lon=${best.lon.toFixed(1)} perp=${best.perp.toFixed(1)}`);
      }
    }
  }
}
console.log('passed=',S.passed, 'cars=',S.cars.length);
