const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'');
const A=new Function(src+'\nreturn {DIRS,pos,OFF1,OFF2,STOP,CROSS_C,SPAWN_D,laneRoff,buildPath,samplePath,DIRV,EXITS,OPP,TH,HALF,SIDE};')();
const {DIRS,pos,OFF1,OFF2,STOP,SPAWN_D,buildPath,samplePath,DIRV,EXITS,OPP,TH,HALF,SIDE}=A;
let bad=0;
console.log('move  leg  join exit dirIn dirOut   radius  sweep   straight?  laneIn->laneOut  bbox');
for (const d of DIRS) for (const m of ['S','L','R']) {
  const p=buildPath(d,m);
  const exLeg=EXITS[d][m==='L'?'left':m==='R'?'right':'straight'];
  const dirDest=OPP[exLeg];
  const Ain=pos(d,STOP,m==='L'?OFF1:OFF2), B=pos(dirDest,-STOP,p.roOut);
  const a=samplePath(p,p.stopS,{}), b=samplePath(p,p.exitS,{});
  const e1=Math.hypot(a.x-Ain.x,a.y-Ain.y), e2=Math.hypot(b.x-B.x,b.y-B.y);
  const v0=Math.cos(a.th), w0=Math.sin(a.th), h0=DIRV[d].h;
  const v1=Math.cos(b.th), w1=Math.sin(b.th), h1=DIRV[dirDest].h;
  const d0=Math.hypot(v0-h0[0],w0-h0[1]), d1=Math.hypot(v1-h1[0],w1-h1[1]);
  // sample whole path, check bbox + no jump
  let minx=1e9,maxx=-1e9,miny=1e9,maxy=-1e9, maxGap=0, prev=null;
  for(let s=0;s<=p.total;s+=2){const q=samplePath(p,s,{});
    minx=Math.min(minx,q.x);maxx=Math.max(maxx,q.x);miny=Math.min(miny,q.y);maxy=Math.max(maxy,q.y);
    if(prev)maxGap=Math.max(maxGap,Math.hypot(q.x-prev.x,q.y-prev.y)); prev=q;}
  const ok=(e1<1e-9&&e2<1e-9&&d0<1e-9&&d1<1e-9&&maxGap<2.5);
  if(!ok)bad++;
  // does the arc stay inside the sidewalk box?
  const inside = (maxx<=SPAWN_D+1)&&(minx>=-(SPAWN_D+1));
  const laneIn=m==='L'?1:0;
  console.log(`${d}->${m}  ${exLeg}  ${e1<1e-9?'ok':'BAD'} ${e2<1e-9?'ok':'BAD'} ${d0<1e-9?'ok':'BAD'} ${d1<1e-9?'ok':'BAD'}  R=${p.arc?p.arc.R.toFixed(1):'  -  '} ${p.arc?(p.arc.sw*180/Math.PI).toFixed(1).padStart(6):'     -'}  gap=${maxGap.toFixed(2)}  lane${laneIn}->lane${p.roOut===OFF1?1:0}  c=(${p.arc?p.arc.cx.toFixed(0):'-'},${p.arc?p.arc.cy.toFixed(0):'-'})`);
}
console.log('\nbad =',bad,'  (STOP='+STOP+')');
// turning radius vs a car -- a 90deg turn must not clip the sidewalk corner at |x|=100
for (const d of DIRS) for (const m of ['L','R']) {
  const p=buildPath(d,m); let closest=1e9;
  for(let s=0;s<=p.total;s+=1){const q=samplePath(p,s,{});
    const ax=Math.abs(Math.abs(q.x)-SIDE), ay=Math.abs(Math.abs(q.y)-SIDE);
    closest=Math.min(closest,Math.hypot(Math.abs(q.x),Math.abs(q.y)));}
  // closest approach of the arc to the corner point (SIDE,SIDE)
  let near=1e9;
  for(let s=p.stopS;s<=p.exitS;s+=1){const q=samplePath(p,s,{});
    if(Math.abs(q.x)<=SIDE+40&&Math.abs(q.y)<=SIDE+40) near=Math.min(near,Math.hypot(Math.abs(q.x)-0,Math.abs(q.y)-0));}
}

console.log('\n--- arc endpoint accuracy ---');
let worst=0;
for (const d of DIRS) for (const m of ['L','R']) {
  const p=buildPath(d,m);
  const s1=p.pre.len, s2=s1+p.arcLen;
  const q0=samplePath(p,s1+1e-6,{}), q1=samplePath(p,s2-1e-6,{});
  const A=samplePath(p,s1,{}), B=samplePath(p,s2,{});
  const a=samplePath(p,s1+1e-6,{});
  // A is the point at the very end of pre; compare first arc sample to it
  const e=Math.hypot(a.x-A.x,a.y-A.y);
  const f=Math.hypot(q1.x-B.x,q1.y-B.y);
  worst=Math.max(worst,e,f);
  console.log(`${d}->${m} R=${p.arc.R.toFixed(2)} c=(${p.arc.cx.toFixed(1)},${p.arc.cy.toFixed(1)}) th0=${(p.arc.th0*180/Math.PI).toFixed(1)} sw=${(p.arc.sw*180/Math.PI).toFixed(1)}  | dist(c,A)=${Math.hypot(p.arc.cx-A.x,p.arc.cy-A.y).toFixed(1)} | dist(c,B)=${Math.hypot(p.arc.cx-B.x,p.arc.cy-B.y).toFixed(1)}  startErr=${e.toFixed(3)} endErr=${f.toFixed(3)}`);
}
console.log('worst arc endpoint error =',worst.toFixed(4));
