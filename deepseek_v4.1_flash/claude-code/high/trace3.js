const api = require('./harness.js');
const { S, step, draw, PHASES, STOP_S, DIRS } = api;
S.density = 0; S.cars.length = 0; S.peds.length = 0; S.passed = 0;
const html = require('fs').readFileSync('index.html','utf8');
const code = html.split('<script>')[1].split('</script>')[0];
new Function(code + '\n;globalThis.__x={makeCar};')();
const { makeCar } = globalThis.__x;
let seed = 11; const r = ()=>{ seed=(seed*1103515245+12345)&0x7fffffff; return seed/0x7fffffff; };
const c = makeCar('N','straight', r); c.s = 100; c.v = 25; S.cars.push(c);
console.log(' t   phase     s     v    minGap leadGap stopGap yieldGap pedGap   leaders');
for (let i=0;i<45*80;i++){
  step(1/45);
  if (i%(45)===0 && S.cars.includes(c)){
    const f = v => v>=1e9? '  --  ' : v.toFixed(0).padStart(5);
    const others = S.cars.filter(o=>o!==c).map(o=>`${o.dir}/${o.turn[0]}@${o.s.toFixed(0)}(v${o.v.toFixed(0)})`);
    console.log(`${(i/45).toFixed(0).padStart(3)}s ${PHASES[S.phase].key.padEnd(4)} ${c.s.toFixed(0).padStart(6)} ${c.v.toFixed(1).padStart(5)}  ${f(Math.min(c._gl,c._gs,c._gy,c._gp))} ${f(c._gl)} ${f(c._gs)} ${f(c._gy)} ${f(c._gp)}   ${others.slice(0,3).join(' ')}`);
  }
  if (!S.cars.includes(c)) { console.log('PASSED t='+(i/45).toFixed(1)); break; }
}
