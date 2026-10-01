const fs=require('fs');
// run the sim twice: once normally, once with resolveOverlaps neutralised
function load(mutate){
  delete require.cache[require.resolve('./harness.js')];
  const html = fs.readFileSync('index.html','utf8');
  let code = html.split('<script>')[1].split('</script>')[0];
  if (mutate) code = code.replace('function resolveOverlaps(){', 'function resolveOverlaps(){ if(1) return;');
  const stub = fs.readFileSync('harness.js','utf8');
  // reuse harness but with patched code: emulate by writing a temp file
  fs.writeFileSync('_tmp.html', html.replace(code.replace(' if(1) return;',''), code));
  return null;
}
// simpler: patch the file on disk temporarily
const orig = fs.readFileSync('index.html','utf8');
function trial(label, patched){
  fs.writeFileSync('_t.html', patched);
  // run harness against _t.html
  const out = require('child_process').execSync('node harness.js _t.html >/dev/null 2>&1; node -e "1"', {stdio:'pipe'});
  return out;
}
// direct approach: inline the sim
function runSim(code, seconds, density){
  const src = code.split('<script>')[1].split('</script>')[0];
  const probe = '\n;globalThis.__api={S,step,draw,PHASES};';
  const harness = fs.readFileSync('harness.js','utf8');
  // Build a minimal environment by invoking harness in a child with a patched file
  return null;
}
// Easiest: execSync a tiny script with the patch applied to a temp html
const test = `
const api = require('./harness.js');
const {S,step,draw}=api;
S.density=${100};S.cars.length=0;S.peds.length=0;S.passed=0;
for(let i=0;i<${300*45};i++){step(1/45); if(i%150===0)draw();}
console.log('cars',S.cars.length,'passed',S.passed);
`;
fs.writeFileSync('_t1.js', test);
console.log('--- normal ---');
console.log(require('child_process').execSync('node _t1.js',{encoding:'utf8'}));
const patched = orig.replace('  const list = S.cars.slice().sort((a, b) => b.s - a.s);', '  if (1) return;\n  const list = S.cars.slice().sort((a, b) => b.s - a.s);');
fs.writeFileSync('_patched.html', patched);
console.log('--- resolveOverlaps disabled ---');
console.log(require('child_process').execSync('node _t1.js',{encoding:'utf8', env:{...process.env, HARNESS_FILE:'_patched.html'}}));
