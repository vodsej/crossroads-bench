const fs=require('fs');
let src = fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
        + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M = new Function(src + `
return {S,DIRS,step:(h)=>{S.time+=h; if(!S.todFreeze) S.tod=(S.tod+h/170)%1; updateSignals(h);
  const want=S.density*(0.62+0.5*(S.density/140)); S.spawnAcc+=h*want*0.55;
  while(S.spawnAcc>=1){S.spawnAcc-=1; if(S.cars.length<400) spawnCar();}
  updatePeds(h); updateCars(h);
  const cut=S.time-60; while(S.passTimes.length&&S.passTimes[0]<cut)S.passTimes.shift(); },
  PHASES,signalState,pedWalk,lampFor,spawnCar,makeCar,dispatchEmergency,pos,TH,STOP,CROSS_C,KERB,SIDE,OUT:{}};`)();

const S=M.S;
S.density=100;
let worstOverlap=0, worstPair=null, nanCount=0, maxCars=0;
const t0=Date.now();
const H=1/40;
let spawnGuard=0;
for (let step=0; step<120/(1/40); step++) {
  // periodically demand high density
  M.step(H);
  maxCars=Math.max(maxCars,S.cars.length);
  // overlap check within same dir+move
  const groups={};
  for(const c of S.cars){
    if(!isFinite(c.x)||!isFinite(c.y)||!isFinite(c.s)||!isFinite(c.v)){nanCount++;}
    const k=c.dir+'|'+c.move; (groups[k]=groups[k]||[]).push(c);
  }
  for(const k in groups){
    const a=groups[k];
    for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length;j++){
      const need=(a[i].len+a[j].len)/2;
      const gap=Math.abs(a[i].s-a[j].s);
      const lat=Math.abs(a[i].lat-a[j].lat);
      if(lat<Math.min(a[i].wid,a[j].wid)*0.85){
        const ov=need-gap;
        if(ov>worstOverlap){worstOverlap=ov;worstPair=[k,gap.toFixed(1),need.toFixed(1)];}
      }
    }
  }
}
const el=Date.now()-t0;
console.log('sim seconds: 120   wall ms:',el,'  (',(120/(el/1000)).toFixed(1),'x realtime per core )');
console.log('cars passed:',S.passed,' avg wait:',(S.waitSum/Math.max(1,S.waitN)).toFixed(2),'s  waitN:',S.waitN);
console.log('cars on screen at end:',S.cars.length,' max seen:',maxCars);
console.log('peds:',S.peds.length,' pedOn:',JSON.stringify(S.pedOn));
console.log('queues:',JSON.stringify(S.queues));
console.log('worst same-lane overlap (units, >0 means overlapping):',worstOverlap.toFixed(2),worstPair||'');
console.log('NaN/Inf car states:',nanCount);
console.log('phase:',S.phase,'phaseT:',S.phaseT.toFixed(1),'allRedT:',S.allRedT.toFixed(1),'amberFor:',S.amberFor);
// speed distribution
const vs=S.cars.map(c=>c.v);
vs.sort((a,b)=>a-b);
if(vs.length)console.log('car speeds min/med/max:',vs[0].toFixed(0),vs[(vs.length/2)|0].toFixed(0),vs[vs.length-1].toFixed(0));
// any car stuck at s=0 forever?
const stuck=S.cars.filter(c=>c.s<3&&c.v<1).length;
console.log('stuck at spawn:',stuck);
