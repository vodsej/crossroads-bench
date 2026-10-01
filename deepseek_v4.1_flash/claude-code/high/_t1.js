
const api = require('./harness.js');
const {S,step,draw}=api;
S.density=100;S.cars.length=0;S.peds.length=0;S.passed=0;
for(let i=0;i<13500;i++){step(1/45); if(i%150===0)draw();}
console.log('cars',S.cars.length,'passed',S.passed);
