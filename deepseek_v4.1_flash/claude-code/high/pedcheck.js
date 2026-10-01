const api = require('./harness.js');
const { S, step, PHASES, pedPoint, CROSSINGS, HALF_ROAD } = api;
S.density = 30; S.cars.length=0; S.peds.length=0;
for (let i=0;i<45*25;i++) step(1/45);
console.log('crossings:', JSON.stringify(CROSSINGS.map(c=>({id:c.id,axis:c.axis,at:c.at,grp:c.grp}))));
console.log('\nped   crossing  s      lat    ->  world x,y        onOwnCrossing?');
for (const p of S.peds.slice(0,14)){
  const pt = pedPoint(p);
  const C = p.C;
  // own crossing spans the whole road; the crossing BAND is at |x| or |y| in [24,38]
  let onOwn;
  if (p.axis === 'y') onOwn = Math.abs(pt.y) >= 24 && Math.abs(pt.y) <= 38 && Math.abs(pt.x) <= 22.5;
  else                onOwn = Math.abs(pt.x) >= 24 && Math.abs(pt.x) <= 38 && Math.abs(pt.y) <= 22.5;
  console.log(`#${String(p.id).padStart(3)}  ${C.id}(${p.axis})     ${p.s.toFixed(1).padStart(6)} lat${String(p.lat).padStart(5)}  -> (${pt.x.toFixed(0)}, ${pt.y.toFixed(0)})`.padEnd(56) + (onOwn?'ok':'*** OFF ***'));
}
