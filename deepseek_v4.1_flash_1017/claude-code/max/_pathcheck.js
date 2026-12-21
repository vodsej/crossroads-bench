const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'');
const M=new Function(src+'\nreturn {DIRS,buildPath,samplePath,pos,STOP,CROSS_C,KERB,SIDE,laneRoff,OFF1,OFF2,DIRV,EXITS,OPP};')();
const {DIRS,buildPath,samplePath,pos,STOP,SIDE}=M;
let bad=0;
console.log('route  A(x,y)        B(x,y)        R     sweep  |c-A|  |c-B|  preLen arcLen  entryS exitS  bbox-clearance');
for (const d of DIRS) for (const m of ['S','L','R']) {
  const p=buildPath(d,m);
  const A=samplePath(p,p.stopS,{}), B=samplePath(p,p.exitS,{});
  let ra=0,rb=0,sw=0,cx=0,cy=0;
  if (p.arc){ra=Math.hypot(p.arc.cx-A.x,p.arc.cy-A.y); rb=Math.hypot(p.arc.cx-B.x,p.arc.cy-B.y); sw=p.arc.sw*180/Math.PI; cx=p.arc.cx; cy=p.arc.cy;}
  const ok = (!p.arc)||(Math.abs(ra-p.arc.R)<1e-6&&Math.abs(rb-p.arc.R)<1e-6);
  if(!ok)bad++;
  // min distance from the arc to the sidewalk corner it hugs
  let near=1e9;
  for(let s=p.stopS;s<=p.exitS;s+=2){const q=samplePath(p,s,{});
    const dx=Math.abs(q.x)-SIDE, dy=Math.abs(q.y)-SIDE;
    near=Math.min(near,Math.hypot(Math.max(dx,0)+Math.min(dx,0)*0, Math.max(dy,0)));}
  console.log(`${d}->${m}  (${A.x.toFixed(0).padStart(4)},${A.y.toFixed(0).padStart(4)}) (${B.x.toFixed(0).padStart(4)},${B.y.toFixed(0).padStart(4)}) ${p.arc?p.arc.R.toFixed(0).padStart(4):'   -'} ${p.arc?sw.toFixed(0).padStart(5):'    -'}  ${p.arc?ra.toFixed(2).padStart(5):'    -'} ${p.arc?rb.toFixed(2).padStart(5):'    -'}  ${p.preLen.toFixed(0).padStart(6)} ${p.arcLen.toFixed(0).padStart(6)}  ${p.stopS.toFixed(0).padStart(6)} ${p.exitS.toFixed(0).padStart(6)}  corner ${near.toFixed(0)}`);
}
console.log('bad =',bad);
console.log('\narc length vs longest vehicle (96): L ok =',DIRS.every(d=>{const p=buildPath(d,'L');return p.arcLen>96*1.2}),' R ok =',DIRS.every(d=>{const p=buildPath(d,'R');return p.arcLen>96*1.2}));
