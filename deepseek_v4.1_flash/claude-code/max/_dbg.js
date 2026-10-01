const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
      + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M=new Function(src+`
return {S,step:(h)=>{S.time+=h;if(!S.todFreeze)S.tod=(S.tod+h/170)%1;updateSignals(h);
 const want=S.density*0.098;S.spawnAcc+=h*want;
 while(S.spawnAcc>=1){S.spawnAcc-=1;if(S.cars.length<400)spawnCar();}
 updatePeds(h);updateCars(h);},
 seed:()=>{S.cars.length=0;S.peds.length=0;S.spawnAcc=0;},
 buildPath,samplePath,DIRS};`)();
const {S}=M,H=1/40;
M.seed(); S.density=80;
let found=null;
for(let k=0;k<120/H && !found;k++){
  M.step(H);
  const L=S.cars;
  for(let i=0;i<L.length&&!found;i++)for(let j=i+1;j<L.length&&!found;j++){
    const a=L[i],b=L[j];
    const d=Math.hypot(a.x-b.x,a.y-b.y);
    if(d<(a.len+b.len)/2-3) found=[a,b,d];
  }
}
if(!found){console.log('no overlap found');process.exit(0);}
const [a,b,d]=found;
for(const c of [a,b]){
  const p=c.path;
  console.log(`${c.dir}${c.move} ${c.model.n} s=${c.s.toFixed(1)} v=${c.v.toFixed(1)} x=${c.x.toFixed(2)} y=${c.y.toFixed(2)} th=${(c.th*180/Math.PI).toFixed(1)} | path stopS=${p.stopS} exitS=${p.exitS} total=${p.total.toFixed(0)} preLen=${p.preLen.toFixed(0)} arcLen=${p.arcLen.toFixed(0)} postLen=${p.exitLen.toFixed(0)} pts=${p.pre.pts.length}`);
}
console.log('distance',d.toFixed(2));
// check samplePath at those s values
for(const c of [a,b]){
  const q=M.samplePath(c.path,c.s,{});
  console.log('resample',c.dir+c.move,c.s.toFixed(1),'->',q.x.toFixed(2),q.y.toFixed(2),'heading',(q.th*180/Math.PI).toFixed(1));
}
