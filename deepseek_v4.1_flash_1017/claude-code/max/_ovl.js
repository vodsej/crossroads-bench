const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
      + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M=new Function(src+`
return {S,step:(h,rate)=>{S.time+=h;if(!S.todFreeze)S.tod=(S.tod+h/170)%1;updateSignals(h);
 S.spawnAcc+=h*rate; while(S.spawnAcc>=1){S.spawnAcc-=1;if(S.cars.length<400)spawnCar();}
 updatePeds(h);updateCars(h);
 const cut=S.time-60;while(S.passTimes.length&&S.passTimes[0]<cut)S.passTimes.shift();},
 seed:()=>{S.cars.length=0;S.peds.length=0;S.passed=0;S.waitSum=0;S.waitN=0;S.passTimes.length=0;S.spawnAcc=0;},
 signalState:()=>S.phase};`)();
const {S}=M,H=1/40;
function obb(a,b){
  const ax=Math.cos(a.th),ay=Math.sin(a.th),apx=-ay,apy=ax;
  const bx=Math.cos(b.th),by=Math.sin(b.th),bpx=-by,bpy=bx;
  const dx=b.x-a.x,dy=b.y-a.y;
  const axes=[[ax,ay],[apx,apy],[bx,by],[bpx,bpy]];
  for(const n of axes){
    const ra=Math.abs(a.len/2*(n[0]*ax+n[1]*ay))+Math.abs(a.wid/2*(n[0]*apx+n[1]*apy));
    const rb=Math.abs(b.len/2*(n[0]*bx+n[1]*by))+Math.abs(b.wid/2*(n[0]*bpx+n[1]*bpy));
    if(Math.abs(dx*n[0]+dy*n[1])>ra+rb) return false;
  }
  return true;
}
M.seed();
const rate=2.2;
for(let k=0;k<200/H;k++){
  M.step(H,rate);
  const L=S.cars;
  for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){
    const a=L[i],b=L[j];
    if(!obb(a,b))continue;
    const sameRoute=(a.dir===b.dir&&a.move===b.move);
    const sd=Math.abs(a.s-b.s), vd=Math.abs(a.v-b.v);
    console.log(`OVERLAP ${a.dir}${a.move} vs ${b.dir}${b.move}  sameRoute=${sameRoute}  ds=${sd.toFixed(1)} vs=${vd.toFixed(1)}`);
    console.log(`  A s=${a.s.toFixed(1)} v=${a.v.toFixed(1)} off=${a.off} lat=${a.lat.toFixed(1)} th=${(a.th*180/Math.PI).toFixed(0)} pos=(${a.x.toFixed(0)},${a.y.toFixed(0)}) len=${a.len} em=${a.emergency}`);
    console.log(`  B s=${b.s.toFixed(1)} v=${b.v.toFixed(1)} off=${b.off} lat=${b.lat.toFixed(1)} th=${(b.th*180/Math.PI).toFixed(0)} pos=(${b.x.toFixed(0)},${b.y.toFixed(0)}) len=${b.len} em=${b.emergency}`);
    console.log(`  phase=${S.phase} phaseT=${S.phaseT.toFixed(1)} amber=${S.amberFor} allRed=${S.allRedT.toFixed(1)}  A.stopS=${a.path.stopS} A.exitS=${a.path.exitS.toFixed(0)} B.stopS=${b.path.stopS}`);
    process.exit(0);
  }
}
console.log('no overlap');
