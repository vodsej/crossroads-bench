const api = require('./harness.js');
const { S, step, draw, PHASES, PATHS, DIRS, pedPoint, STOP_S, SPAWN_D, HALF_ROAD, PED_LEN } = api;

let fail = 0;
const bad = (m) => { console.log('  FAIL:', m); fail++; };

// ---------- 1. geometry sanity ----------
console.log('\n[1] path geometry');
for (const k in PATHS){
  const P = PATHS[k];
  // every path must start on its approach axis at -SPAWN_D and end at +SPAWN_D
  const a = P.pts[0], b = P.pts[P.pts.length-1];
  const mainCoord = ['N','S'].includes(P.dir) ? 'y' : 'x';
  const startOk = P.dir==='N'? (Math.abs(a[0]+16.5)<0.6 && Math.abs(a[1]+620)<0.6)
                : P.dir==='S'? (Math.abs(a[0]-16.5)<0.6 && Math.abs(a[1]-620)<0.6)
                : P.dir==='E'? (Math.abs(a[0]-620)<0.6 && Math.abs(a[1]-16.5)<0.6)
                :              (Math.abs(a[0]+620)<0.6 && Math.abs(a[1]+16.5)<0.6);
  if (!startOk) bad(`${k} start = ${a}`);
  const endOk = P.dir==='N'? (Math.abs(b[0]-16.5)<1.2 && Math.abs(b[1]-620)<0.6)
              : P.dir==='S'? (Math.abs(b[0]+16.5)<1.2 && Math.abs(b[1]+620)<0.6)
              : P.dir==='E'? (Math.abs(b[0]+620)<0.6 && Math.abs(b[1]+16.5)<1.2)
              :              (Math.abs(b[0]+620)<0.6 && Math.abs(b[1]-16.5)<1.2);
  if (!endOk) bad(`${k} end = ${b}`);
  // continuity: no jump bigger than a few units between samples
  let maxJump = 0;
  for (let i=1;i<P.pts.length;i++){
    const d = Math.hypot(P.pts[i][0]-P.pts[i-1][0], P.pts[i][1]-P.pts[i-1][1]);
    maxJump = Math.max(maxJump, d);
  }
  if (maxJump > 4) bad(`${k} polyline has a ${maxJump.toFixed(1)} unit gap (arc continuity broken)`);
  // L must be identical for the same turn across approaches
}
for (const t of ['straight','right','left']){
  const Ls = DIRS.map(d => PATHS[d+'|'+t].L);
  const spread = Math.max(...Ls) - Math.min(...Ls);
  if (spread > 0.5) bad(`path length for "${t}" differs across approaches by ${spread.toFixed(2)}`);
  console.log(`  ${t.padEnd(9)} L = ${Ls[0].toFixed(1)}`);
}
// the stop line s must equal SPAWN_D-STOP_D on every path
for (const k in PATHS) if (Math.abs(STOP_S - (SPAWN_D-40)) > 0.01) bad('STOP_S mismatch');
console.log('  STOP_S =', STOP_S);

// ---------- 2. signals ----------
console.log('\n[2] signal plan');
let sum = PHASES.reduce((a,p)=>a+p.dur,0);
if (sum !== 48) bad('cycle length is ' + sum + 's');
let leftPhases = PHASES.filter(p=>p.key.endsWith('L'));
if (leftPhases.length !== 2) bad('expected 2 protected left phases, got ' + leftPhases.length);
console.log('  cycle', sum.toFixed(1)+'s, phases:', PHASES.map(p=>p.key).join(' -> '));

// ---------- 3. long run with invariants ----------
console.log('\n[3] 6 simulated minutes at density 42');
S.density = 42;
let worstOverlap = 0, worstOverlapPair = '';
let maxCars = 0, minCars = 1e9;
const MAXSTEP = 1/45;
for (let i=0;i<6*60/MAXSTEP;i++){
  step(MAXSTEP);
  if (i % 240 === 0) draw();
  maxCars = Math.max(maxCars, S.cars.length);
  if (i > 600) minCars = Math.min(minCars, S.cars.length);
  // overlap check every 10 steps
  if (i % 10 === 0){
    for (let a=0;a<S.cars.length;a++){
      for (let b=a+1;b<S.cars.length;b++){
        const A=S.cars[a], B=S.cars[b];
        const dx=B.px-A.px, dy=B.py-A.py;
        const dist=Math.hypot(dx,dy);
        // only meaningful when close
        if (dist < 40){
          const perp = Math.abs(dx*(-A.hy) + dy*A.hx);
          const lon  = Math.abs(dx*A.hx + dy*A.hy);
          const bothAligned = Math.abs(A.ph-B.ph) < 0.6 || Math.abs(Math.abs(A.ph-B.ph)-Math.PI) < 0.6;
          if (bothAligned){
            const minSep = (A.w + B.w)*0.5 - 0.6;
            if (perp < minSep){
              const minLon = (A.len+B.len)*0.5 - 0.8;
              if (lon < minLon){
                const pen = minLon - lon;
                if (pen > worstOverlap){ worstOverlap = pen; worstOverlapPair = `${A.dir}/${A.turn}#${A.id} vs ${B.dir}/${B.turn}#${B.id}`; }
              }
            }
          }
        }
      }
    }
  }
}
console.log('  cars on screen: min', minCars, 'max', maxCars, '(final', S.cars.length + ')');
console.log('  passed', S.passed, 'avg wait', S.waitN ? (S.waitAcc/S.waitN).toFixed(1) : '-', 's');
console.log('  worst longitudinal overlap penetration:', worstOverlap.toFixed(2), 'units', worstOverlapPair);
if (worstOverlap > 2.0) bad('cars overlapped by more than 2 units');

// ---------- 4. nobody left the world ----------
let stray = 0;
for (const c of S.cars) if (Math.abs(c.px)>760 || Math.abs(c.py)>760) stray++;
if (stray) bad(stray + ' cars are outside the world bounds');
let nan = S.cars.filter(c=>!isFinite(c.px)||!isFinite(c.py)||!isFinite(c.s)||!isFinite(c.v)).length;
if (nan) bad(nan + ' cars have non-finite state');
console.log('  stray:', stray, ' non-finite:', nan);

// ---------- 5. pedestrians stay on their crossing ----------
console.log('\n[4] pedestrians');
let pedOut = 0, pedMax = 0;
for (const p of S.peds){
  const pt = pedPoint(p);
  const ok = p.axis==='y' ? Math.abs(pt.x) <= HALF_ROAD+3 : Math.abs(pt.y) <= HALF_ROAD+3;
  if (!ok) pedOut++;
  pedMax++;
}
console.log('  alive:', S.peds.length, ' off-crossing:', pedOut);
if (pedOut) bad('pedestrians left their crossing');
if (S.peds.length === 0) bad('no pedestrians ever spawned');
let crossed = S.peds.filter(p=>p.walking).length;
console.log('  currently walking:', crossed);

// ---------- 6. density scaling ----------
console.log('\n[5] density sweep');
for (const d of [0, 25, 60, 100]){
  S.density = d; S.cars.length = 0; S.peds.length = 0;
  for (let i=0;i<200;i++){ step(1/45); if (i%50===0) draw(); }
  console.log(`  density ${String(d).padStart(3)} -> ${S.cars.length} cars`);
}
S.density = 100;
S.cars.length = 0;
for (let i=0;i<45*40;i++){ step(1/45); }
console.log('  density 100 sustained: ', S.cars.length, 'cars  (must be able to reach ~100)');
if (S.cars.length < 55) bad('could not sustain 100-car density (only ' + S.cars.length + ')');

// ---------- 7. emergency ----------
console.log('\n[6] emergency vehicle');
api.launchEmergency('N','straight');
if (!S.emergency) bad('emergency not created');
const ev0 = S.emergency;
for (let i=0;i<45*20;i++){ step(1/45); if (i%200===0) draw(); }
const moved = ev0.dead || ev0.s > 300;
console.log('  ambulance progress: s =', ev0.s.toFixed(0), 'dead =', !!ev0.dead);
if (!moved) bad('emergency vehicle did not clear the junction');

// ---------- 8. night lighting path ----------
console.log('\n[7] day/night');
for (const tod of [0.0, 0.25, 0.5, 0.75, 0.99]){
  const th = api.themeAt(tod);
  if (!isFinite(th.glow) || !isFinite(th.lit)) bad('non-finite theme at tod=' + tod);
  console.log(`  tod ${tod.toFixed(2)} glow ${th.glow.toFixed(2)} light ${th.light.toFixed(2)} sky ${th.sky1}`);
}

console.log('\n' + (fail ? `*** ${fail} FAILURES ***` : '=== ALL CHECKS PASSED ==='));
process.exit(fail ? 1 : 0);
