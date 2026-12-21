const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'');
const M=new Function(src+'\nreturn {DIRS,pos,OFF1,OFF2,STOP,CROSS_C,laneRoff,buildPath,samplePath,DIRV,EXITS,OPP,SIDE,Lvec,Rvec,TH};')();
const {DIRS,pos,buildPath,samplePath,DIRV,EXITS,OPP,SIDE,TH}=M;
let bad=0;
console.log('move   leg  dirIn dirOut  arcStartErr arcEndErr |   R    sweep    centre     side  | exitS stopS');
for (const d of DIRS) for (const m of ['S','L','R']) {
  const p=buildPath(d,m);
  const dirDest=OPP[EXITS[d][m==='L'?'left':m==='R'?'right':'straight']];
  const a=samplePath(p,p.stopS,{}), b=samplePath(p,p.exitS,{});
  const h0=DIRV[d].h, h1=DIRV[dirDest].h;
  const d0=Math.hypot(Math.cos(a.th)-h0[0],Math.sin(a.th)-h0[1]);
  const d1=Math.hypot(Math.cos(b.th)-h1[0],Math.sin(b.th)-h1[1]);
  let se=0,ee=0;
  if(p.arc){const s1=p.pre.len,s2=s1+p.arcLen;
    se=Math.hypot(samplePath(p,s1+1e-7,{}).x-samplePath(p,s1,{}).x, samplePath(p,s1+1e-7,{}).y-samplePath(p,s1,{}).y);
    ee=Math.hypot(samplePath(p,s2-1e-7,{}).x-samplePath(p,s2,{}).x, samplePath(p,s2-1e-7,{}).y-samplePath(p,s2,{}).y);}
  let side='';
  if(p.arc){const nv=(m==='L'?M.Lvec:M.Rvec)(TH[d]);
    const lat=(p.arc.cx-a.x)*nv[0]+(p.arc.cy-a.y)*nv[1]; side=lat>0?(m==='L'?'LEFT':'?RIGHT'):(m==='R'?'right':'?left');}
  const ok=(d0<1e-9&&d1<1e-9&&se<1e-3&&ee<1e-3&&(p.arc?Math.abs(p.arc.R-(m==='L'?120:30))<1e-6:true));
  if(!ok)bad++;
  console.log(`${d}->${m}    ${d0<1e-9?'ok':'BAD'}   ${d1<1e-9?'ok':'BAD'}      ${se.toFixed(4)}    ${ee.toFixed(4)}  | ${p.arc?p.arc.R.toFixed(1):' - '}  ${p.arc?(p.arc.sw*180/Math.PI).toFixed(1).padStart(6):'   -  '}  ${p.arc?'('+p.arc.cx.toFixed(0).padStart(4)+','+p.arc.cy.toFixed(0).padStart(5)+')':'    -      '}  ${side.padEnd(6)}| ${p.exitS.toFixed(0)} ${p.stopS.toFixed(0)}`);
}
console.log('bad =',bad);
console.log('\n-- sidewalk corner clearance --');
for (const d of DIRS) for (const m of ['L','R']) {
  const p=buildPath(d,m); let near=1e9;
  for(let s=0;s<=p.total;s+=1){const q=samplePath(p,s,{});
    const dd=Math.hypot(q.x-Math.sign(q.x||1)*SIDE,q.y-Math.sign(q.y||1)*SIDE); if(dd<near)near=dd;}
  console.log(`  ${d}->${m}: closest to corner = ${near.toFixed(1)} ${near<22?'** CLIPS SIDEWALK **':'ok'}`);
}
console.log('\n-- arc position check: is the apex inside the box? --');
for (const d of DIRS) for (const m of ['L','R']) {
  const p=buildPath(d,m); const mid=samplePath(p,(p.stopS+p.exitS)/2,{});
  console.log(`  ${d}->${m}: midpoint=(${mid.x.toFixed(0)},${mid.y.toFixed(0)}) inside=${Math.abs(mid.x)<SIDE&&Math.abs(mid.y)<SIDE}`);
}
