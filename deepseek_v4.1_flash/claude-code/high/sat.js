const fs = require('fs');
const api = require('./harness.js');
const { S, step, draw, PATHS, DIRS } = api;

function drain(label, phaseOverride){
  // build a long single-file queue on one path and time how long it takes to drain
  S.cars.length = 0; S.peds.length = 0; S.passed = 0; S.density = 0;
  const P = PATHS['N|straight'];
  const N = 15;
  const cars = [];
  for (let i=0;i<N;i++){
    const c = { id: 1000+i, dir:'N', turn:'straight', P, type:'car', len:18.5, w:9.6,
      body:[200,200,200], s: 560 - i*23, v:0, off:0, offT:0, wait:0, em:false,
      vmax:40, acc:14, dec:25, flash:0, plate:'AA-111-AA' };
    cars.push(c);
  }
  S.cars = cars;
  const want = [];
  for (let i=0;i<45*120;i++){
    step(1/45);
    if (i%300===0) draw();
    if (want.length < N && S.cars.length + want.length === N - 0) {}
  }
  // simpler: count how many have passed by comparing
  return null;
}

// Straightforward: measure discharge headway with the signal forced green
function headway(){
  const html = fs.readFileSync('index.html','utf8');
  let code = html.split('<script>')[1].split('</script>')[0];
  // force every phase to be "NS" green
  code = code.replace('const PHASES = [', 'const PHASES = [');
  return code;
}

// Use the real sim but pin one approach hard and count crossings
const crossings = [];
function run(sec){
  S.density = 100; S.cars.length = 0; S.peds.length = 0; S.passed = 0; S.spawnC={N:0,E:0,S:0,W:0};
  const prevS = new Map();
  for (let i=0;i<sec*45;i++){
    step(1/45);
    for (const c of S.cars){
      const p = prevS.get(c.id);
      if (p !== undefined && p < 580 && c.s >= 580 && c.s < 700) crossings.push({t:i/45, dir:c.dir, turn:c.turn});
      prevS.set(c.id, c.s);
    }
    if (i%300===0) draw();
  }
}
run(300);
console.log('total crossings:', crossings.length, '=', (crossings.length/300).toFixed(2), '/s');
const byTurn = {};
for (const c of crossings) byTurn[c.turn] = (byTurn[c.turn]||0)+1;
console.log('by turn:', JSON.stringify(byTurn));
// headway distribution for consecutive crossings at the junction
const ts = crossings.map(c=>c.t).sort((a,b)=>a-b);
const gaps = [];
for (let i=1;i<ts.length;i++) if (ts[i]-ts[i-1] < 8) gaps.push(ts[i]-ts[i-1]);
gaps.sort((a,b)=>a-b);
console.log('inter-arrival during flow: median', gaps[gaps.length>>1]?.toFixed(2), 's ->', (1/gaps[gaps.length>>1]).toFixed(2), 'cars/s');
