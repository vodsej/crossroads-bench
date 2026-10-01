const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
      + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M=new Function(src+`
return {S,step:(h,rate)=>{S.time+=h;if(!S.todFreeze)S.tod=(S.tod+h/170)%1;updateSignals(h);
 S.spawnAcc+=h*rate; while(S.spawnAcc>=1){S.spawnAcc-=1;if(S.cars.length<400)spawnCar();}
 updatePeds(h);updateCars(h);},
 seed:()=>{S.cars.length=0;S.peds.length=0;S.passed=0;S.waitSum=0;S.waitN=0;S.passTimes.length=0;S.spawnAcc=0;}};`)();
const {S}=M,H=1/40;
M.seed();
const crossed={}; const prevS=new Map();
let phaseHist={}, cycles=0, lastPhase=null;
const rate=1.0;
for(let k=0;k<(120+240)/H;k++){ if(k<120/H){M.step(H,rate);continue;} 
  M.step(H,rate);
  if(!phaseHist[S.phase])phaseHist[S.phase]=0;
  phaseHist[S.phase]+=H;
  // count cars crossing their stop line
  for(const c of S.cars){
    const key=c.dir+c.move;
    const p=prevS.get(c);
    if(p!==undefined && p < c.path.stopS && c.s >= c.path.stopS){
      crossed[key]=(crossed[key]||0)+1;
    }
    prevS.set(c,c.s);
  }
}
console.log('steady state (after 120s warm-up, 240s window):');
let tot=0;
for(const k of Object.keys(crossed).sort()){console.log('  ',k,crossed[k],((crossed[k]/240)*60).toFixed(0),'/min'); tot+=crossed[k];}
console.log('total entries',tot, (tot/240*60).toFixed(0),'/min | cars completed:',S.passed,(S.passed/240*60).toFixed(0),'/min');
console.log('phase time distribution (s per 200s):',JSON.stringify(phaseHist));
console.log('cars in system:',S.cars.length,' maxQ:',Math.max(S.queues.N,S.queues.S,S.queues.E,S.queues.W));
