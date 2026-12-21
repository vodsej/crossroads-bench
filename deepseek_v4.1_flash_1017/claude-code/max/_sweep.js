const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
      + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M=new Function(src+`
return {S,step:(h)=>{S.time+=h;if(!S.todFreeze)S.tod=(S.tod+h/170)%1;updateSignals(h);
 const want=S.density*0.098;S.spawnAcc+=h*want;
 while(S.spawnAcc>=1){S.spawnAcc-=1;if(S.cars.length<400)spawnCar();}
 updatePeds(h);updateCars(h);
 const cut=S.time-60;while(S.passTimes.length&&S.passTimes[0]<cut)S.passTimes.shift();},
 seed:()=>{S.cars.length=0;S.peds.length=0;S.passed=0;S.waitSum=0;S.waitN=0;S.passTimes.length=0;S.spawnAcc=0;},
 VIS:232};`)();
const {S}=M, H=1/40, VIS=232;
for (const den of [40,80,120,140]) {
  M.seed(); S.density=den;
  let maxVis=0,sumVis=0,n=0,overlaps=0,worst=0,who=null;
  const t0=Date.now();
  for(let k=0;k<240/H;k++){
    M.step(H);
    let v=0; for(const c of S.cars) if(Math.abs(c.x)<VIS&&Math.abs(c.y)<VIS) v++;
    if(v>maxVis)maxVis=v; sumVis+=v; n++;
    // true geometric overlap audit
    const L=S.cars;
    for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){
      const a=L[i],b=L[j];
      const d=Math.hypot(a.x-b.x,a.y-b.y);
      const need=(a.len+b.len)/2-3;
      if(d<need){ overlaps++; if(need-d>worst){worst=need-d;who=[a.dir+a.move,b.dir+b.move,d.toFixed(1)];} }
    }
  }
  const el=Date.now()-t0;
  console.log(`den ${String(den).padStart(3)} | visible avg ${(sumVis/n).toFixed(0).padStart(3)} peak ${String(maxVis).padStart(3)} | passed ${String(S.passed).padStart(4)} | wait ${(S.waitSum/Math.max(1,S.waitN)).toFixed(1).padStart(5)}s | rate ${S.passTimes.length}/min | wall ${String(el).padStart(4)}ms/240s (${(240/(el/1000)).toFixed(0)}x) | overlap-frames ${overlaps} worst ${worst.toFixed(1)} ${who?JSON.stringify(who):''}`);
}
