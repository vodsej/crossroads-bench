const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
      + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M=new Function(src+`
return {S,step:(h,rate)=>{S.time+=h;if(!S.todFreeze)S.tod=(S.tod+h/170)%1;updateSignals(h);
 S.spawnAcc+=h*rate;
 while(S.spawnAcc>=1){S.spawnAcc-=1;if(S.cars.length<400)spawnCar();}
 updatePeds(h);updateCars(h);
 const cut=S.time-60;while(S.passTimes.length&&S.passTimes[0]<cut)S.passTimes.shift();},
 seed:()=>{S.cars.length=0;S.peds.length=0;S.passed=0;S.waitSum=0;S.waitN=0;S.passTimes.length=0;S.spawnAcc=0;},
 VIS:340};`)();
const {S}=M,H=1/40;
/* --- SAT overlap test between two oriented car rectangles --- */
function obb(a,b){
  const ax=Math.cos(a.th),ay=Math.sin(a.th),apx=-ay,apy=ax;
  const bx=Math.cos(b.th),by=Math.sin(b.th),bpx=-by,bpy=bx;
  const dx=b.x-a.x,dy=b.y-a.y;
  const A=[ax,ay],AP=[apx,apy],B=[bx,by],BP=[bpx,bpy];
  const axes=[A,AP,B,BP];
  for(const n of axes){
    const ra=Math.abs(a.len/2*(n[0]*ax+n[1]*ay))+Math.abs(a.wid/2*(n[0]*apx+n[1]*apy));
    const rb=Math.abs(b.len/2*(n[0]*bx+n[1]*by))+Math.abs(b.wid/2*(n[0]*bpx+n[1]*bpy));
    if(Math.abs(dx*n[0]+dy*n[1])>ra+rb) return false;
  }
  return true;
}
function run(rate,label){
  M.seed();
  let maxVis=0,sumVis=0,n=0,ovl=0,worst=0,who=null,maxQ=0;
  const t0=Date.now();
  for(let k=0;k<300/H;k++){
    M.step(H,rate);
    let v=0; for(const c of S.cars){ if(c.x>-340&&c.x<340&&c.y>-340&&c.y<340) v++; }
    if(v>maxVis)maxVis=v; sumVis+=v; n++;
    maxQ=Math.max(maxQ,S.queues.N,S.queues.S,S.queues.E,S.queues.W);
    const L=S.cars;
    for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){
      if(obb(L[i],L[j])){ovl++;const dd=Math.hypot(L[i].x-L[j].x,L[i].y-L[j].y);if(dd>worst){worst=dd;who=[L[i].dir+L[i].move,L[j].dir+L[j].move];}}
    }
  }
  const el=Date.now()-t0;
  console.log(`${label} rate=${rate}/s | cars ${String(S.cars.length).padStart(3)} | visibleavg ${(sumVis/n).toFixed(0).padStart(3)} peak ${String(maxVis).padStart(3)} | passed ${String(S.passed).padStart(4)} (${(S.passed/5).toFixed(0)}/min) | wait ${(S.waitSum/Math.max(1,S.waitN)).toFixed(1)}s | maxQ ${maxQ} | SAT-overlap-frames ${ovl} ${who?JSON.stringify(who):''} | ${(300/(el/1000)).toFixed(0)}x`);
}
run(0.5,'free ');
run(1.2,'light');
run(2.0,'med  ');
run(3.0,'heavy');
run(5.0,'max  ');
