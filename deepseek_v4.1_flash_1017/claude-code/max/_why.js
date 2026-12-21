const fs=require('fs');
let src=fs.readFileSync('_p2.js.html','utf8').replace(/^<script>/,'').replace(/<\/script>\s*$/,'')
      + fs.readFileSync('_p3.js.html','utf8').replace(/<\/script>\s*$/,'');
const M=new Function(src+`
return {S,step:(h,rate)=>{S.time+=h;if(!S.todFreeze)S.tod=(S.tod+h/170)%1;updateSignals(h);
 S.spawnAcc+=h*rate; while(S.spawnAcc>=1){S.spawnAcc-=1;if(S.cars.length<400)spawnCar();}
 updatePeds(h);updateCars(h);},
 seed:()=>{S.cars.length=0;S.peds.length=0;S.spawnAcc=0;}};`)();
const {S}=M,H=1/40;
M.seed();
for(let k=0;k<60/H;k++) M.step(H,1.0);
// snapshot: cars waiting near their stop line
const waiting=S.cars.filter(c=>c.path.stopS-c.s<30 && c.path.stopS-c.s>-5 && c.v<8);
console.log('cars stalled at/near the stop line:',waiting.length,'of',S.cars.length);
const cnt={};
for(const c of waiting){
  const d=c.dbg||{};
  const key=`${c.dir}${c.move} green=${d.green} clear=${d.clear} merge=${d.merge} spill=${d.spill} stopAt-s=${(d.stopAt-c.s).toFixed(0)}`;
  cnt[key]=(cnt[key]||0)+1;
}
for(const k in cnt) console.log('  ',k,'x',cnt[k]);
console.log('\nwhere are all the cars?');
const zone={pre:0,wait:0,box:0,post:0};
for(const c of S.cars){const d=c.s-c.path.stopS; if(d<-40)zone.pre++; else if(d<0)zone.wait++; else if(c.s<c.path.exitS)zone.box++; else zone.post++;}
console.log(JSON.stringify(zone));
console.log('left-turn cars in system:',S.cars.filter(c=>c.move==='L').length,
            ' their s vs stopS:',S.cars.filter(c=>c.move==='L').slice(0,6).map(c=>(c.s-c.path.stopS).toFixed(0)).join(','));
console.log('through cars in system:',S.cars.filter(c=>c.move==='S').length,
            ' dist to stop:',S.cars.filter(c=>c.move==='S').slice(0,8).map(c=>(c.s-c.path.stopS).toFixed(0)).join(','));
