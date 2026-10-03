/* ==========================================================================
   Part 3 — rendering, HUD, controls, main loop
   ========================================================================== */

const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });
let vw = 1280, vh = 720, dpr = 1, scale = 1, tx = 0, ty = 0;
let bgDay = null, bgNight = null;

const SKIN = ['#f0c9a0', '#d9a878', '#a9724a', '#f3d9bd', '#8a5a38'];
const SHIRT = ['#c9553f', '#3f6fc9', '#4d9c6a', '#d8b04a', '#8a5fc9', '#3fa8b5', '#d9d9d9'];

function setWorldTransform(g) {
  g.setTransform(scale * dpr, 0, 0, scale * dpr, tx, ty);
}

/* world-space viewport, so off-screen actors cost nothing */
let viewX0 = 0, viewY0 = 0, viewX1 = 0, viewY1 = 0;
function updateViewBounds() {
  const hw = (vw * 0.5) / scale + 40, hh = (vh * 0.5) / scale + 40;
  viewX0 = CX - hw; viewX1 = CX + hw;
  viewY0 = CY - hh; viewY1 = CY + hh;
}
function inView(x, y) {
  return x > viewX0 && x < viewX1 && y > viewY0 && y < viewY1;
}
/* pulls = cars that have shifted sideways, so widen the test a little */
function carInView(v) {
  return inView(v.x, v.y) || inView(v.x + 22, v.y) || inView(v.x - 22, v.y) ||
    inView(v.x, v.y + 22) || inView(v.x, v.y - 22);
}

function makeLayer() {
  const c = document.createElement('canvas');
  c.width = cv.width; c.height = cv.height;
  return c;
}

function buildBackgrounds() {
  bgDay = makeLayer();
  setWorldTransform(bgDay.getContext('2d'));
  renderStatic(bgDay.getContext('2d'), 0);

  /* the night layer already carries the street light pools, so a full night
     frame costs exactly one opaque blit */
  bgNight = makeLayer();
  const g = bgNight.getContext('2d');
  setWorldTransform(g);
  renderStatic(g, 1);
  g.globalCompositeOperation = 'lighter';
  const R = 270;
  for (const L of STREETLIGHTS) {
    g.drawImage(GLOW_STREET, L.lx - R / 2, L.ly - R / 2, R, R);
  }
  g.globalAlpha = 0.32;
  g.drawImage(GLOW_STREET, CX - 250, CY - 250, 500, 500);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

function resize() {
  vw = Math.max(300, window.innerWidth);
  vh = Math.max(300, window.innerHeight);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(vw * dpr);
  cv.height = Math.round(vh * dpr);
  cv.style.width = vw + 'px';
  cv.style.height = vh + 'px';
  scale = clamp(Math.max(vw / 1100, vh / 800), 0.30, 3.6);
  tx = (vw / 2 - CX * scale) * dpr;
  ty = (vh / 2 - CY * scale) * dpr;
  updateViewBounds();
  buildBackgrounds();
}

/* ------------------------------------------------------------- signals UI */
const HEAD_ANCHOR = [
  { x: CX + H + 22, y: CY + STOP_OFF + 6, rot: 0 },              // N approach
  { x: CX - H - 22, y: CY - STOP_OFF - 6, rot: 0 },              // S
  { x: CX - STOP_OFF - 6, y: CY + H + 22, rot: Math.PI / 2 },    // E
  { x: CX + STOP_OFF + 6, y: CY - H - 22, rot: Math.PI / 2 }     // W
];

function drawSignalHead(x, y, rot, st) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(rot);
  /* housing */
  ctx.fillStyle = 'rgba(12,14,18,0.95)';
  rr(ctx, -26, -9, 52, 18, 5); ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1.2; ctx.stroke();
  const lamps = [
    { on: st === SIG_RED, c: '#ff3b30', g: '#ff8a80' },
    { on: st === SIG_YELLOW, c: '#ffb300', g: '#ffd980' },
    { on: st === SIG_GREEN || st === SIG_PERM, c: '#2ee06a', g: '#9df7bd' },
    { on: st === SIG_ARROW, c: '#2ee06a', g: '#9df7bd', arrow: true }
  ];
  for (let i = 0; i < 4; i++) {
    const lx = -19.5 + i * 13;
    const L = lamps[i];
    ctx.beginPath(); ctx.arc(lx, 0, 5.0, 0, 6.2832);
    ctx.fillStyle = L.on ? L.c : 'rgba(255,255,255,0.07)';
    ctx.fill();
    if (L.on) {
      ctx.globalAlpha = 0.45;
      ctx.beginPath(); ctx.arc(lx, 0, 8.5, 0, 6.2832);
      ctx.fillStyle = L.g; ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (L.arrow) {
      ctx.fillStyle = L.on ? '#08300f' : 'rgba(255,255,255,0.13)';
      ctx.beginPath();
      ctx.moveTo(lx - 3.2, 1.2); ctx.lineTo(lx + 0.6, 1.2); ctx.lineTo(lx + 0.6, -0.4);
      ctx.lineTo(lx + 3.4, 1.9); ctx.lineTo(lx + 0.6, 4.2); ctx.lineTo(lx + 0.6, 2.6);
      ctx.lineTo(lx - 3.2, 2.6); ctx.closePath(); ctx.fill();
    }
  }
  ctx.restore();
}

function drawSignals() {
  const t = performance.now() / 1000;
  for (let i = 0; i < 4; i++) {
    const a = HEAD_ANCHOR[i];
    drawSignalHead(a.x, a.y, a.rot, sigState(i, M_STRAIGHT));
  }
  /* pedestrian signals */
  const flashing = (t % 1) < 0.5;
  const ends = [
    [498, 705, 'S'], [702, 705, 'S'], [498, 495, 'N'], [702, 495, 'N'],
    [705, 498, 'E'], [705, 702, 'E'], [495, 498, 'W'], [495, 702, 'W']
  ];
  for (const [x, y, cw] of ends) {
    const st = pedState(cw);
    ctx.fillStyle = 'rgba(12,14,18,0.95)';
    rr(ctx, x - 7, y - 7, 14, 14, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.13)'; ctx.lineWidth = 1; ctx.stroke();
    let col = 'rgba(255,255,255,0.10)';
    if (st === 2) col = '#f2f6ff';
    else if (st === 1 && flashing) col = '#ff9f43';
    ctx.fillStyle = col;
    ctx.beginPath(); ctx.arc(x, y, 4.4, 0, 6.2832); ctx.fill();
    if (st === 2 || (st === 1 && flashing)) {
      ctx.globalAlpha = 0.35;
      ctx.beginPath(); ctx.arc(x, y, 7.5, 0, 6.2832); ctx.fill();
      ctx.globalAlpha = 1;
    }
  }
}

/* ---------------------------------------------------------- pedestrians UI */
const SHIRT_N = SHIRT.map(c => mixHex(c, '#0d1524', 0.5));
const SKIN_N = SKIN.map(c => mixHex(c, '#0d1524', 0.5));
function drawPeds() {
  const night = sim.night;
  const dim = night > 0.5;
  for (let i = 0; i < PEDS.length; i++) {
    const p = PEDS[i];
    if (!inView(p.x, p.y)) continue;
    const bob = p.walking ? Math.sin(p.ph + sim.time * 9) * 0.9 : 0;
    ctx.fillStyle = 'rgba(0,0,0,0.26)';
    ctx.beginPath(); ctx.ellipse(p.x + 1, p.y + 2, 5.4, 3.4, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = (dim ? SHIRT_N : SHIRT)[p.col % SHIRT.length];
    ctx.beginPath(); ctx.ellipse(p.x, p.y + bob, 5.2, 4.2, 0, 0, 6.2832); ctx.fill();
    ctx.fillStyle = (dim ? SKIN_N : SKIN)[p.col % SKIN.length];
    ctx.beginPath(); ctx.arc(p.x, p.y - 1 + bob, 2.9, 0, 6.2832); ctx.fill();
  }
}

/* ------------------------------------------------------------- vehicles UI */
function drawWheel(g, x, y) {
  g.fillStyle = 'rgba(10,12,16,0.85)';
  g.fillRect(x - 3, y - 1.4, 6, 2.8);
}

function drawVehicle(v) {
  const night = sim.night;
  const off = v.lat;
  const rx = -Math.sin(v.ang), ry = Math.cos(v.ang);
  const px = v.x + rx * off, py = v.y + ry * off;
  const L = v.len, W = v.wid;

  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(v.ang);

  /* shadow */
  ctx.fillStyle = 'rgba(0,0,0,' + (0.34 - night * 0.14) + ')';
  rr(ctx, -L / 2 + 2.5, -W / 2 + 3, L, W, 5); ctx.fill();

  /* body */
  ctx.fillStyle = night > 0.15 ? v.colNight : v.colour;
  rr(ctx, -L / 2, -W / 2, L, W, 4.5); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();

  /* roof / cabin highlight */
  ctx.fillStyle = 'rgba(255,255,255,' + (0.10 - night * 0.05) + ')';
  rr(ctx, -L * 0.30, -W / 2 + 1.2, L * 0.60, W - 2.4, 3); ctx.fill();

  /* windscreen + rear glass */
  ctx.fillStyle = 'rgba(18,24,34,0.82)';
  rr(ctx, L * 0.14, -W / 2 + 2.2, L * 0.17, W - 4.4, 2.4); ctx.fill();
  rr(ctx, -L * 0.34, -W / 2 + 2.4, L * 0.14, W - 4.8, 2.4); ctx.fill();

  if (v.isEV) {
    ctx.fillStyle = '#d92b2b';
    ctx.fillRect(-L / 2 + 3, -W / 2, L, 3.4);
    ctx.fillRect(-L / 2 + 3, W / 2 - 3.4, L, 3.4);
    /* light bar */
    const beat = Math.sin(v.siren || 0) > 0;
    ctx.fillStyle = beat ? '#ff2b2b' : '#2b6bff';
    rr(ctx, -4, -W / 2 + 2, 9, W - 4, 2); ctx.fill();
  }

  /* wheels */
  const wx = L * 0.30, wy = W / 2;
  drawWheel(ctx, wx, -wy - 0.5); drawWheel(ctx, wx, wy + 0.5);
  drawWheel(ctx, -wx, -wy - 0.5); drawWheel(ctx, -wx, wy + 0.5);

  /* indicators */
  if (v.man !== M_STRAIGHT && v.s > v.path.entryS - 300 && v.s < v.path.exitS) {
    const on = (sim.time * 1.6) % 1 < 0.5;
    if (on) {
      ctx.fillStyle = '#ffb648';
      const yy = v.man === M_LEFT ? -W / 2 + 1.4 : W / 2 - 1.4;
      ctx.beginPath(); ctx.arc(L / 2 - 1.5, yy, 2.0, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.arc(-L / 2 + 1.5, yy, 2.0, 0, 6.2832); ctx.fill();
    }
  }
  ctx.restore();
}

function drawVehicles() {
  /* draw in order so that the emergency vehicles sit on top */
  for (let i = 0; i < CARS.length; i++) {
    const v = CARS[i];
    if (!v.isEV && carInView(v)) drawVehicle(v);
  }
  for (let i = 0; i < CARS.length; i++) {
    const v = CARS[i];
    if (v.isEV && carInView(v)) drawVehicle(v);
  }
}

/* --------------------------------------------------- additive night lights */
let lightScale = 1;          // eased down automatically on slow devices
function drawNightLights() {
  const n = sim.night;
  if (n < 0.12) return;
  const a = clamp((n - 0.12) / 0.5, 0, 1);
  const LQ = lightScale;
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < CARS.length; i++) {
    const v = CARS[i];
    if (v.isEV || !carInView(v)) continue;
    const fx = Math.cos(v.ang), fy = Math.sin(v.ang);
    ctx.save();
    ctx.translate(v.x + fx * 74, v.y + fy * 74);
    ctx.rotate(v.ang);
    ctx.globalAlpha = a * 0.32;
    ctx.drawImage(GLOW_HEAD, -87.5 * LQ, -47.5 * LQ, 175 * LQ, 95 * LQ);
    ctx.restore();
    /* tail lights */
    ctx.save();
    ctx.translate(v.x - fx * (v.len / 2 - 1), v.y - fy * (v.len / 2 - 1));
    ctx.rotate(v.ang);
    ctx.globalAlpha = a * (v.brake ? 0.5 : 0.17);
    const s = (v.brake ? 38 : 24) * LQ;
    ctx.drawImage(GLOW_TAIL, -6, -v.wid / 2 - s / 2 + 1, s, s);
    ctx.drawImage(GLOW_TAIL, -6, v.wid / 2 - s / 2 - 1, s, s);
    ctx.restore();
  }
  /* emergency beacons */
  for (let i = 0; i < EVS.length; i++) {
    const ev = EVS[i];
    if (ev.done || !carInView(ev)) continue;
    const beat = Math.sin(ev.siren || 0);
    ctx.globalAlpha = a * 0.55;
    ctx.drawImage(beat > 0 ? GLOW_RED : GLOW_BLUE, ev.x - 60, ev.y - 60, 120, 120);
    if (ev.s < ev.path.exitS) {
      ctx.globalAlpha = a * 0.34;
      ctx.save();
      ctx.translate(ev.x + Math.cos(ev.ang) * 86, ev.y + Math.sin(ev.ang) * 86);
      ctx.rotate(ev.ang);
      ctx.drawImage(GLOW_HEAD, -150, -80, 300, 160);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}

/* ------------------------------------------------------------- frame draw */
function render() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const n = sim.night;
  if (n < 0.02) {
    ctx.drawImage(bgDay, 0, 0);
  } else if (n > 0.985) {
    ctx.drawImage(bgNight, 0, 0);          // opaque fast path
  } else {
    ctx.drawImage(bgDay, 0, 0);
    ctx.globalAlpha = n;
    ctx.drawImage(bgNight, 0, 0);
    ctx.globalAlpha = 1;
  }
  setWorldTransform(ctx);
  drawSignals();
  drawPeds();
  drawVehicles();
  drawNightLights();
}

/* ------------------------------------------------------------------- HUD */
const el = {};
['density', 'speed', 'pause', 'emerg', 'clock', 'auto', 'reset', 'panel',
  'collapse', 'sCars', 'sWait', 'sRate', 'sVeh', 'sFps', 'sPhase', 'sClock',
  'vDensity', 'vSpeed', 'vClock', 'q0', 'q1', 'q2', 'q3', 'qb0', 'qb1', 'qb2', 'qb3'
].forEach(id => { el[id] = document.getElementById(id); });

let hudT = 0, fpsAvg = 60;
function updateHUD(dt) {
  hudT += dt;
  if (hudT < 0.18) return;
  hudT = 0;
  const avg = sim.waitSamples ? sim.totalWait / sim.waitSamples : 0;
  const rate = sim.time > 4 ? sim.carsPassed / sim.time * 3600 : 0;
  el.sCars.textContent = sim.carsPassed;
  el.sWait.textContent = avg.toFixed(1) + 's';
  el.sRate.textContent = Math.round(rate);
  el.sVeh.textContent = CARS.length;
  el.sFps.textContent = Math.round(fpsAvg);
  const ph = PHASES[light.idx];
  el.sPhase.textContent = ph.name;
  const h = Math.floor(sim.dayTime), mn = Math.floor((sim.dayTime - h) * 60);
  el.sClock.textContent = (h < 10 ? '0' : '') + h + ':' + (mn < 10 ? '0' : '') + mn;
  if (document.activeElement !== el.clock) el.clock.value = Math.round(sim.dayTime * 60);
  el.vClock.textContent = el.sClock.textContent;
  const maxQ = 12;
  for (let i = 0; i < 4; i++) {
    const q = sim.queue[i];
    el['q' + i].textContent = q;
    el['qb' + i].style.width = Math.min(100, q / maxQ * 100) + '%';
  }
}

/* ---------------------------------------------------------------- controls */
function syncDensity() {
  sim.density = +el.density.value;
  sim.targetCars = Math.round(sim.density / 100 * sim.maxCars);
  el.vDensity.textContent = sim.density + '%';
}
function syncSpeed() {
  sim.speed = +el.speed.value / 100;
  el.vSpeed.textContent = sim.speed.toFixed(1) + '×';
}
function syncPause() {
  el.pause.textContent = sim.paused ? '▶  Resume' : '❚❚  Pause';
  el.pause.classList.toggle('on', sim.paused);
}
function syncAuto() {
  el.auto.classList.toggle('on', sim.autoCycle);
  el.auto.textContent = sim.autoCycle ? 'Auto cycle: on' : 'Auto cycle: off';
}

function wireUI() {
  el.density.addEventListener('input', syncDensity);
  el.speed.addEventListener('input', syncSpeed);
  el.pause.addEventListener('click', () => { sim.paused = !sim.paused; syncPause(); });
  el.emerg.addEventListener('click', () => {
    spawnEmergency();
    el.emerg.classList.add('on');
    setTimeout(() => el.emerg.classList.remove('on'), 420);
  });
  el.reset.addEventListener('click', resetStats);
  el.clock.addEventListener('input', () => {
    sim.autoCycle = false; syncAuto();
    sim.dayTime = (+el.clock.value) / 60;
    sim.night = 1 - dayFactor(sim.dayTime);
    const hh = Math.floor(sim.dayTime), mm = Math.floor((sim.dayTime - hh) * 60);
    el.vClock.textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  });
  el.auto.addEventListener('click', () => { sim.autoCycle = !sim.autoCycle; syncAuto(); });
  const syncPanel = () => {
    const min = el.panel.classList.contains('min');
    el.collapse.textContent = min ? '⚙' : '–';
    el.collapse.title = min ? 'Show controls' : 'Hide controls';
  };
  el.collapse.addEventListener('click', () => { el.panel.classList.toggle('min'); syncPanel(); });
  if (window.innerWidth < 760) el.panel.classList.add('min');
  syncPanel();

  let rzT = 0;
  const queueResize = () => {
    clearTimeout(rzT);
    rzT = setTimeout(() => {
      if (Math.abs(window.innerWidth - vw) < 2 && Math.abs(window.innerHeight - vh) < 2) return;
      resize();
    }, 140);
  };
  window.addEventListener('resize', queueResize, { passive: true });
  window.addEventListener('orientationchange', queueResize);
  window.addEventListener('keydown', e => {
    if (e.code === 'Space') { e.preventDefault(); sim.paused = !sim.paused; syncPause(); }
    if (e.key === 'e' || e.key === 'E') spawnEmergency();
  });
}

/* -------------------------------------------------------------- main loop */
let lastT = 0, fpsAcc = 0, fpsN = 0;

function frame(now) {
  requestAnimationFrame(frame);
  if (!lastT) lastT = now;
  let dt = (now - lastT) / 1000;
  lastT = now;
  if (dt > 0.12) dt = 0.12;
  fpsAcc += dt; fpsN++;
  if (fpsAcc > 0.5) {
    fpsAvg = fpsAvg * 0.5 + (fpsN / fpsAcc) * 0.5; fpsAcc = 0; fpsN = 0;
    /* ease the night lighting back if the device cannot keep up */
    if (fpsAvg < 34 && lightScale > 0.55) lightScale = 0.55;
    else if (fpsAvg > 50 && lightScale < 1) lightScale = 1;
  }

  if (!sim.paused) {
    const simDt = dt * sim.speed;
    const maxStep = 1 / 60;
    let steps = Math.ceil(simDt / maxStep);
    if (steps < 1) steps = 1;
    if (steps > 7) steps = 7;
    const sub = simDt / steps;
    for (let i = 0; i < steps; i++) stepSim(sub);
  }
  render();
  updateHUD(dt);
}

/* ------------------------------------------------------------------- boot */
function boot() {
  buildGlows();
  resize();
  syncDensity();
  syncSpeed();
  syncPause();
  syncAuto();
  wireUI();
  populate(Math.min(46, sim.targetCars));
  requestAnimationFrame(frame);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
