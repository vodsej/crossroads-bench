// Headless harness: stubs just enough DOM/Canvas to run the simulator's logic.
const fs = require('fs');
const path = require('path');

function makeGradient(){
  return { addColorStop(){} };
}
function makeCtx(){
  const noop = () => {};
  const ctx = {
    canvas: null,
    setTransform:noop, resetTransform:noop, transform:noop, translate:noop, scale:noop, rotate:noop,
    save:noop, restore:noop, beginPath:noop, closePath:noop, moveTo:noop, lineTo:noop, arc:noop,
    arcTo:noop, quadraticCurveTo:noop, bezierCurveTo:noop, ellipse:noop, rect:noop,
    fill:noop, stroke:noop, clip:noop, fillRect:noop, strokeRect:noop, clearRect:noop,
    drawImage:noop, fillText:noop, strokeText:noop, setLineDash:noop,
    createLinearGradient:makeGradient, createRadialGradient:makeGradient, createPattern:()=>null,
    measureText:()=>({width:10}),
    fillStyle:'', strokeStyle:'', lineWidth:1, globalAlpha:1, globalCompositeOperation:'source-over',
    font:'', textAlign:'left', textBaseline:'top', lineCap:'butt', lineJoin:'miter', filter:'none',
    shadowBlur:0, shadowColor:'', imageSmoothingEnabled:true,
  };
  return ctx;
}
function makeCanvas(){
  const c = { width:300, height:150, style:{}, getContext:()=>makeCtx(),
              addEventListener(){}, removeEventListener(){}, setPointerCapture(){},
              getBoundingClientRect:()=>({left:0,top:0,width:960,height:540}) };
  return c;
}

const elements = {};
function makeEl(tag){
  return {
    tagName:tag, style:{}, classList:{ _s:new Set(),
      add(c){this._s.add(c);}, remove(c){this._s.delete(c);},
      toggle(c,f){ f===undefined ? (this._s.has(c)?this._s.delete(c):this._s.add(c)) : (f?this._s.add(c):this._s.delete(c)); },
      contains(c){return this._s.has(c);} },
    textContent:'', innerHTML:'', value:'0', disabled:false,
    addEventListener(){}, removeEventListener(){}, appendChild(){}, dataset:{},
  };
}

const documentStub = {
  getElementById(id){
    if (!elements[id]){
      elements[id] = (id === 'cv') ? makeCanvas() : makeEl(id === 'toggleUI' || id === 'emer' ? 'button' : 'div');
    }
    return elements[id];
  },
  createElement(tag){ return tag === 'canvas' ? makeCanvas() : makeEl(tag); },
  addEventListener(){}, removeEventListener(){},
  body: makeEl('body'),
};
elements.cv = makeCanvas();

const listeners = {};
global.document = documentStub;
global.window = {
  innerWidth: 1920, innerHeight: 1080, devicePixelRatio: 1,
  addEventListener(t,f){ (listeners[t] = listeners[t]||[]).push(f); },
  removeEventListener(){}, matchMedia:()=>({matches:false, addEventListener(){}}),
};
global.addEventListener = global.window.addEventListener;
global.performance = { now: () => Date.now() };
let rafQueue = [];
global.requestAnimationFrame = fn => { rafQueue.push(fn); return rafQueue.length; };
global.setInterval = () => 0;
global.setTimeout = () => 0;
global.clearTimeout = () => {};
global.clearInterval = () => {};

const html = fs.readFileSync(path.join(__dirname, process.argv[2] || process.env.HARNESS_FILE || 'index.html'), 'utf8');
const src = html.split('<script>')[1].split('</script>')[0];
const probe = '\n;globalThis.__api = { S, step, draw, PHASES, PATHS, CONF, D_ANGLE, DIRS, pedPoint, dClear, dCenter, yieldsTo, signalFor, pedSignalFor, STOP_S, SPAWN_D, HALF_ROAD, PED_LEN, OUTER_OFF, INNER_OFF, launchEmergency, frame, themeAt, regenTraffic, resolveOverlaps, CROSSINGS };\n';

try {
  new Function(src + probe)();
} catch (e) {
  console.error('RUNTIME ERROR during load/boot:', e && e.stack || e);
  process.exit(1);
}
const api = globalThis.__api;
console.log('booted OK; cars =', api.S.cars.length);
module.exports = api;
