const { execSync } = require('child_process');
const t = `
const api = require('./harness.js');
const {S,step,draw}=api;
function run(sec,d){
  S.density=d;S.cars.length=0;S.peds.length=0;S.passed=0;S.waitAcc=0;S.waitN=0;
  for(let i=0;i<sec*45;i++){step(1/45); if(i%150===0)draw();}
  return {cars:S.cars.length,passed:S.passed,wait:S.waitN?S.waitAcc/S.waitN:0};
}
for(const d of [0,20,40,60,80,100]){const r=run(300,d);console.log('density '+String(d).padStart(3)+' -> cars '+String(r.cars).padStart(3)+'  passed '+String(r.passed).padStart(5)+'/300s  avgWait '+r.wait.toFixed(1)+'s');}
`;
require('fs').writeFileSync('_t2.js', t);
console.log(execSync('node _t2.js',{encoding:'utf8'}));
