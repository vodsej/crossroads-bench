const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S, SPAWN_D, CONF } = api;

// conflict table sanity
console.log('CONF entries:', Object.keys(CONF).length);
for (const k of ['N|straight','N|left','N|right']){
  const row = CONF[k];
  const hits = Object.keys(row||{});
  console.log(`  ${k.padEnd(11)} conflicts with:`, hits.join(', '));
}

// let it settle then inspect
for (let i=0;i<45*20;i++) step(1/45);
console.log('\nafter 20s: cars=',S.cars.length,'passed=',S.passed,'phase=',PHASES[S.phase].key);
const byDir = {};
for (const c of S.cars){
  const k = c.dir+'/'+c.turn;
  (byDir[k] = byDir[k]||[]).push(c);
}
for (const k of Object.keys(byDir).sort()){
  const arr = byDir[k];
  const vs = arr.map(c=>c.v);
  const ss = arr.map(c=>c.s);
  console.log(`  ${k.padEnd(14)} n=${String(arr.length).padStart(3)} v[min/med/max]=${Math.min(...vs).toFixed(1)}/${vs.sort((a,b)=>a-b)[vs.length>>1].toFixed(1)}/${Math.max(...vs).toFixed(1)} s[min/max]=${Math.min(...ss).toFixed(0)}/${Math.max(...ss).toFixed(0)}`);
}
// how many are actually stopped at the line (s ~ STOP_S-half)
const half = 9.25;
let atLine = 0, midqueue = 0;
for (const c of S.cars){
  if (Math.abs(c.s - (STOP_S - half)) < 12) atLine++;
  else if (c.s < STOP_S) midqueue++;
}
console.log('  stopped right at a stop line:', atLine, ' elsewhere before line:', midqueue);

// speed histogram
const buckets = [0,0,0,0,0];
for (const c of S.cars){ const b = Math.min(4, Math.floor(c.v/10)); buckets[b]++; }
console.log('  speed histogram 0-10/10-20/20-30/30-40/40+:', buckets.join(' / '));

// run longer
for (let i=0;i<45*60;i++) step(1/45);
console.log('\nafter 80s: cars=',S.cars.length,'passed=',S.passed,'avgWait=', S.waitN?(S.waitAcc/S.waitN).toFixed(1):'-');
const vs2 = S.cars.filter(c=>c.s<STOP_S).map(c=>c.v);
console.log('  cars before the stop line:', vs2.length, ' moving(>3):', vs2.filter(v=>v>3).length);
