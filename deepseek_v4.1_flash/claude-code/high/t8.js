const api = require('./harness.js');
const { S, step, draw } = api;
S.density = 100; S.cars.length=0; S.peds.length=0; S.passed=0;
let spawned = 0, removed = 0, prevIds = new Set(), maxS = 0;
for (let i=0;i<45*300;i++){
  const before = new Set(S.cars.map(c=>c.id));
  step(1/45);
  for (const c of S.cars) if (!before.has(c.id)) { }
  const after = new Set(S.cars.map(c=>c.id));
  for (const id of after) if (!prevIds.has(id) && id !== undefined) {}
  prevIds = after;
  if (i%150===0) draw();
}
// recount by re-running with explicit tracking
S.density = 100; S.cars.length=0; S.peds.length=0; S.passed=0;
let seen = new Set(), gone = new Set(), prev = new Set(), mx = 0;
for (let i=0;i<45*300;i++){
  step(1/45);
  const cur = new Set(S.cars.map(c=>c.id));
  for (const id of cur) seen.add(id);
  for (const id of prev) if (!cur.has(id)) gone.add(id);
  prev = cur;
  mx = Math.max(mx, S.cars.length);
}
console.log('ever seen ids:', seen.size, ' removed ids:', gone.size, ' passed counter:', S.passed, ' final cars:', S.cars.length, ' peak on screen:', mx);
// how many of the removed ones actually reached the end?
console.log('removed but NOT counted as passed:', gone.size - S.passed);
