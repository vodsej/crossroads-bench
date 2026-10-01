const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S, SPAWN_D, DIRS } = api;
S.density = 0; S.cars.length = 0; S.peds.length = 0; S.passed = 0; S.emCd=0; S.emergency=null;
// one clean car on the North approach, no peds at all
const html = require('fs').readFileSync('index.html','utf8');
const code = html.split('<script>')[1].split('</script>')[0];
new Function(code + '\n;globalThis.__x={makeCar};')();
const { makeCar } = globalThis.__x;
let seed = 7;
const r = ()=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed/0x7fffffff; };
const c = makeCar('N','straight', r); c.s = 100; c.v = 25; S.cars.push(c);
// stop spawning
const origRegen = true;
const noSpawn = (dt)=>{};
console.log('t     phase  s      v     stopLineGap');
for (let i=0;i<45*90;i++){
  step(1/45);
  if (S.cars.includes(c) && i%(45*2)===0){
    console.log(`${(i/45).toFixed(0).padStart(4)}s ${PHASES[S.phase].key.padEnd(4)} ${c.s.toFixed(0).padStart(6)} ${c.v.toFixed(1).padStart(6)}  ${(STOP_S-c.s).toFixed(0)}`);
  }
  if (!S.cars.includes(c)) { console.log(`-> PASSED at t=${(i/45).toFixed(1)}s`); break; }
}
