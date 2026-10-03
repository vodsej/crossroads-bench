/* ==========================================================================
   Part 2 — simulation state: signals, vehicles, pedestrians, junction logic
   ========================================================================== */

/* ------------------------------------------------------------ global state */
const sim = {
  time: 0,
  speed: 1,
  paused: false,
  density: 45,
  targetCars: 54,
  maxCars: 120,
  carsPassed: 0,
  totalWait: 0,
  waitSamples: 0,
  queue: [0, 0, 0, 0],
  cross: [0, 0, 0, 0],
  crossPhase: [0, 0, 0, 0, 0, 0, 0, 0],
  spawnAcc: 0,
  dayTime: 7.2,
  autoCycle: true,
  dayLength: 110,
  night: 0,
  lightsOn: false,
  enterSeq: 0
};

/* ------------------------------------------------------ traffic signal FSM */
const AX_NS = 0, AX_EW = 1;
const PHASES = [
  { k: 'L', ax: AX_NS, dur: 7.5, name: 'North–South left arrow' },
  { k: 'T', ax: AX_NS, dur: 17.5, name: 'North–South through' },
  { k: 'Y', ax: AX_NS, dur: 3.2, name: 'North–South clearance' },
  { k: 'A', ax: -1, dur: 1.4, name: 'All red' },
  { k: 'L', ax: AX_EW, dur: 7.5, name: 'East–West left arrow' },
  { k: 'T', ax: AX_EW, dur: 17.5, name: 'East–West through' },
  { k: 'Y', ax: AX_EW, dur: 3.2, name: 'East–West clearance' },
  { k: 'A', ax: -1, dur: 1.4, name: 'All red' }
];
const SIG_RED = 0, SIG_GREEN = 1, SIG_PERM = 2, SIG_ARROW = 3, SIG_YELLOW = 4;
const light = { idx: 0, t: 0, want: -1 };

function sigState(dir, man) {
  const ph = PHASES[light.idx];
  const ax = (dir === DIR_N || dir === DIR_S) ? AX_NS : AX_EW;
  if (ph.ax !== ax) return SIG_RED;
  if (ph.k === 'L') return man === M_LEFT ? SIG_ARROW : SIG_RED;
  if (ph.k === 'T') return man === M_LEFT ? SIG_PERM : SIG_GREEN;
  if (ph.k === 'Y') return SIG_YELLOW;
  return SIG_RED;
}

/* pedestrian signal: 0 don't walk · 1 flashing · 2 walk */
function pedState(cwid) {
  const ph = PHASES[light.idx];
  const want = (cwid === 'N' || cwid === 'S') ? AX_EW : AX_NS;
  if (ph.ax !== want) return 0;
  if (ph.k === 'T') return (light.t < ph.dur - 6.5) ? 2 : 1;
  if (ph.k === 'Y') return 1;
  return 0;
}

function updateLight(dt) {
  /* emergency pre-emption */
  let want = -1, bestD = 1e9;
  for (const ev of EVS) {
    if (ev.done) continue;
    const d = S_STOP - (ev.s + ev.len / 2);
    if (d > 0 && d < 700) {
      const ax = (ev.dir === DIR_N || ev.dir === DIR_S) ? AX_NS : AX_EW;
      if (d < bestD) { bestD = d; want = ax; }
    }
  }
  light.want = want;

  const ph = PHASES[light.idx];
  light.t += dt;
  let dur = ph.dur;
  if (want >= 0) {
    if (ph.ax === want && ph.k === 'T') dur = Math.max(dur, light.t + 0.6);
    else if (ph.k === 'L' || ph.k === 'T') dur = Math.min(dur, light.t + 1.0);
    else if (ph.k === 'Y') dur = Math.min(dur, light.t + 1.4);
    else dur = Math.min(dur, light.t + 0.6);
  }
  if (light.t >= dur) {
    light.t = 0;
    let n = (light.idx + 1) % PHASES.length;
    if (want >= 0) {
      let guard = 0;
      while ((PHASES[n].ax !== want || PHASES[n].k !== 'T') && guard++ < 8) n = (n + 1) % PHASES.length;
    }
    light.idx = n;
  }
}

/* ----------------------------------------------------------- day / night */
function dayFactor(t) {
  let f;
  if (t >= 7.5 && t <= 17.5) f = 1;
  else if (t >= 6 && t < 7.5) f = (t - 6) / 1.5;
  else if (t > 17.5 && t <= 19.5) f = 1 - (t - 17.5) / 2;
  else f = 0;
  return f * f * (3 - 2 * f);
}
function updateDayNight(dt) {
  if (sim.autoCycle) {
    sim.dayTime += dt * 24 / sim.dayLength;
    while (sim.dayTime >= 24) sim.dayTime -= 24;
  }
  sim.night = 1 - dayFactor(sim.dayTime);
  sim.lightsOn = sim.night > 0.2;
}

/* ---------------------------------------------------------------- vehicles */
const CARS = [];
const EVS = [];
const LANES = {};
for (let d = 0; d < 4; d++) for (let l = 0; l < 2; l++) LANES[DIR_LETTER[d] + l] = [];

const CAR_COLOURS = ['#c0504d', '#4f7fc9', '#dfe0e2', '#3f8f63', '#d9a441', '#8a5fc9',
  '#54bfc0', '#c47b3a', '#39485c', '#e8e6e1', '#a34a7a', '#6d7a86'];
const CAR_TYPES = [
  { len: 39, wid: 18, acc: 17, dec: 24 },
  { len: 46, wid: 19, acc: 15, dec: 22 },
  { len: 58, wid: 21, acc: 12, dec: 20 }
];

const S_STOP = SPAWN_D - STOP_OFF;      // arc length at which the nose meets the stop line

/* ------- live occupancy of the junction grid, rebuilt once per frame ------ */
const CELL_OCC = new Array(GRID_N * GRID_N).fill(null);
const CELL_X = new Float32Array(GRID_N * GRID_N);
const CELL_Y = new Float32Array(GRID_N * GRID_N);
for (let c = 0; c < GRID_N; c++) {
  for (let r = 0; r < GRID_N; r++) {
    const i = c * GRID_N + r;
    CELL_X[i] = GRID_O + (c + 0.5) * CELL;
    CELL_Y[i] = GRID_O + (r + 0.5) * CELL;
  }
}

function cellOfS(p, s) {
  const cum = p.cum, pts = p.pts, n = pts.length;
  if (s <= 0) return cellAt(pts[0].x, pts[0].y);
  if (s >= cum[n - 1]) return cellAt(pts[n - 1].x, pts[n - 1].y);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const t = (s - cum[lo]) / ((cum[lo + 1] - cum[lo]) || 1);
  return cellAt(pts[lo].x + (pts[lo + 1].x - pts[lo].x) * t,
    pts[lo].y + (pts[lo + 1].y - pts[lo].y) * t);
}

function buildCellOcc() {
  for (let i = 0; i < CELL_OCC.length; i++) CELL_OCC[i] = null;
  for (let i = 0; i < CARS.length; i++) {
    const v = CARS[i];
    if (v.done) continue;
    const step = v.len * 0.25;
    for (let k = -2; k <= 2; k++) {
      const c = cellOfS(v.path, v.s + k * step);
      if (c >= 0 && !CELL_OCC[c]) CELL_OCC[c] = v;
    }
  }
}

/* ---------------------------------------------------------------- lanes */
function laneInsert(v) {
  const arr = LANES[v.laneKey];
  arr.push(v);
  v.laneArr = arr;
  v.laneIdx = arr.length - 1;
}
function laneRemove(v) {
  const arr = v.laneArr;
  if (!arr) return;
  let i = v.laneIdx;
  if (!(i >= 0 && i < arr.length && arr[i] === v)) i = arr.indexOf(v);
  if (i >= 0) {
    arr.splice(i, 1);
    for (let j = i; j < arr.length; j++) arr[j].laneIdx = j;
  }
  v.laneArr = null;
  v.laneIdx = -1;
}

const DARK_CACHE = {};
function spawnVehicle(dir, man, lane, isEV, startS) {
  const path = PATHS[dir][man][lane];
  const type = isEV
    ? { len: 60, wid: 22, acc: 16, dec: 26 }
    : CAR_TYPES[(Math.random() < 0.66 ? 0 : (Math.random() < 0.65 ? 1 : 2))];
  const colour = isEV ? '#f4f6f8' : CAR_COLOURS[(Math.random() * CAR_COLOURS.length) | 0];
  if (!DARK_CACHE[colour]) DARK_CACHE[colour] = mixHex(colour, '#0d1524', 0.46);
  const v = {
    dir: dir, man: man, lane: lane, path: path, laneKey: path.laneKey,
    s: startS || 0, v: 0, a: 0, _seg: 0,
    len: type.len, wid: type.wid,
    acc: type.acc, dec: type.dec,
    s0: 11 + Math.random() * 4,
    T: 1.0 + Math.random() * 0.35,
    maxV: isEV ? 152 : (100 + Math.random() * 26),
    colour: colour, colNight: DARK_CACHE[colour],
    isEV: !!isEV,
    entered: false, enterSeq: 0, urgent: false,
    waited: 0, waitT: 0, pull: 0, lat: 0, brake: false, siren: 0,
    x: 0, y: 0, ang: 0,
    laneArr: null, laneIdx: -1, done: false
  };
  samplePath(path, v.s, v);
  laneInsert(v);
  CARS.push(v);
  if (isEV) EVS.push(v);
  return v;
}

function finishVehicle(v) {
  if (v.done) return;
  v.done = true;
  laneRemove(v);
  if (!v.isEV) {
    sim.carsPassed++;
    sim.totalWait += v.waitT;
    sim.waitSamples++;
  }
}

/* ------------------------------------------------------- driving decisions */
/* Nearest vehicle actually ahead of me in my lane.  A plain scan, because
   an ambulance threading past tucked-in cars can overtake inside the lane
   and the array order is then no longer by progress. */
function leaderOf(v) {
  const arr = v.laneArr;
  if (!arr) return null;
  let best = null, bs = 1e9;
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i];
    if (o === v) continue;
    const d = o.s - v.s;
    if (d > 0 && d < bs) { bs = d; best = o; }
  }
  return best;
}

/* Same, but ignoring drivers who have already pulled out of the way. */
function leaderClearOf(ev) {
  const arr = ev.laneArr;
  if (!arr) return null;
  let best = null, bs = 1e9;
  for (let i = 0; i < arr.length; i++) {
    const o = arr[i];
    if (o === ev || o.pull > 0.5) continue;
    const d = o.s - ev.s;
    if (d > 0 && d < bs) { bs = d; best = o; }
  }
  return best;
}

/* Rolling yield: find the closest pedestrian actually standing on the piece
   of crossing this route uses and hand back the arc length to stop before.
   Cars creep through a crossing and only stop for the person in front of
   them, which is both realistic and keeps the junction moving. */
function pedBlockS(v, zone) {
  const r2 = zone.r2, pts = zone.pts, n = pts.length;
  const front = v.s + v.len / 2;
  let best = 1e9;
  for (let i = 0; i < PEDS.length; i++) {
    const p = PEDS[i];
    if (!p.walking) continue;
    const dx0 = p.x - zone.cx, dy0 = p.y - zone.cy;
    if (dx0 * dx0 + dy0 * dy0 > r2) continue;
    let bi = -1, bd = 1e9;
    for (let j = 0; j < n; j++) {
      const dx = p.x - pts[j].x, dy = p.y - pts[j].y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bd) { bd = d2; bi = j; }
    }
    if (bi < 0 || bd > 256) continue;          // further than 16 u off my line
    const zs = pts[bi].s;
    if (zs > front - 8 && zs - 13 < best) best = zs - 13;
  }
  return best;
}

/* permissive left turn: only go with a real gap in the opposing through */
function oncomingBlocked(v) {
  const opp = v.dir ^ 1;
  for (let l = 0; l < 2; l++) {
    const arr = LANES[DIR_LETTER[opp] + l];
    for (let i = 0; i < arr.length; i++) {
      const o = arr[i];
      if (o.man === M_LEFT) continue;
      const gap = S_STOP - (o.s + o.len / 2);
      if (gap < -v.len * 2 || gap > 380) continue;
      if (gap < 150) return true;
      if (Math.max(gap, 0) / Math.max(o.v, 26) < 2.6) return true;
    }
  }
  return false;
}

function mayEnter(v) {
  if (v.isEV) return true;
  const st = sigState(v.dir, v.man);
  if (st === SIG_RED) return false;
  if (st === SIG_YELLOW) {
    const gap = S_STOP - (v.s + v.len / 2);
    if (gap < 0) return true;
    return (v.v * v.v) / (2 * Math.max(gap, 1)) > 34;   // already committed
  }
  if (st === SIG_PERM && oncomingBlocked(v)) return false;
  return true;
}

/* Is a conflicting vehicle about to be where I want to go?  Returns the arc
   length of the first blocked cell, or 1e9 when the way is effectively clear.
   Whoever reached the junction first keeps priority, which keeps the
   resolution deterministic and stops two streams deadlocking. */
function blockAhead(v) {
  const cells = v.path.cells, cs = v.path.cellS, front = v.s + v.len / 2;
  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    if (cs[i] < v.s + 4) continue;
    const o = CELL_OCC[c];
    if (!o || o === v || o.laneKey === v.laneKey) continue;
    if (v.entered && o.entered && o.enterSeq > v.enterSeq) continue;
    const dx = o.x - CELL_X[c], dy = o.y - CELL_Y[c];
    const dOther = Math.sqrt(dx * dx + dy * dy);
    if (dOther < 27 && o.v < 9) return cs[i];            // sitting on my line
    const d = cs[i] - front;
    if (d < 0) continue;
    const tMe = v.v > 2 ? (-v.v + Math.sqrt(v.v * v.v + 28 * d)) / 14 : Math.sqrt(2 * d / 14);
    const tOther = dOther / Math.max(o.v, 12) + 0.7;
    if (tMe < tOther) return cs[i];
  }
  return 1e9;
}

function accelIDM(v, v0, gap, leadV) {
  const a = v.acc, b = v.dec;
  const dv = v.v - leadV;
  const sStar = v.s0 + Math.max(0, v.v * v.T + (v.v * dv) / (2 * Math.sqrt(a * b)));
  const free = 1 - Math.pow(v.v / Math.max(v0, 1), 4);
  let inter;
  if (gap > 0.5) { const r = sStar / gap; inter = r * r; } else inter = 900;
  return a * (free - inter);
}

/* -------------------------------------------------------- vehicle physics */
function updateVehicle(v, dt) {
  const path = v.path;
  const front = v.s + v.len / 2;
  let lead = leaderOf(v);
  let v0 = v.maxV;
  let acc;

  if (!path.straight && v.s > path.entryS - 24 && v.s < path.exitS + 6) v0 = Math.min(v0, 62);
  if (v.isEV && v.s > path.entryS - 90 && v.s < path.exitS) v0 = Math.min(v0, 118);
  if (v.pull > 0.25 && !v.isEV) v0 = Math.min(v0, 58);
  if (v.urgent) v0 = Math.min(v0, 70);

  if (v.isEV) {
    /* an ambulance ignores anyone who has already tucked in out of its way */
    lead = leaderClearOf(v);
    if (v.squeeze) v0 = Math.min(v0, 78);
  }

  if (lead) acc = accelIDM(v, v0, (lead.s - lead.len / 2) - front, lead.v);
  else acc = accelIDM(v, v0, 1e5, 0);

  /* --- things that can stop me ----------------------------------------- */
  let obsS = 1e9;

  if (!v.isEV && !v.entered && front < S_STOP + 1 && !mayEnter(v)) obsS = S_STOP;

  if (!v.isEV) {
    const blk = blockAhead(v);
    if (blk < 1e9) {
      if (!v.entered && front < S_STOP + 1) obsS = Math.min(obsS, S_STOP);
      else obsS = Math.min(obsS, blk - 14);
    }
  }

  /* pedestrians on a crossing this route runs through */
  if (!v.urgent) {
    for (let i = 0; i < path.xwalks.length; i++) {
      const z = path.xwalks[i];
      if (z.s <= front - 4) continue;
      const ps = pedBlockS(v, z);
      if (ps < obsS) obsS = ps;
    }
  }

  /* emergency vehicle crossing on the other axis: stay out of the box */
  if (!v.isEV && EVS.length) {
    const vax = (v.dir === DIR_N || v.dir === DIR_S) ? AX_NS : AX_EW;
    for (let i = 0; i < EVS.length; i++) {
      const ev = EVS[i];
      if (ev.done) continue;
      const eax = (ev.dir === DIR_N || ev.dir === DIR_S) ? AX_NS : AX_EW;
      if (eax === vax) continue;
      const d = S_STOP - (ev.s + ev.len / 2);
      if (d > -80 && d < 430 && front < path.entryS - 4) { obsS = Math.min(obsS, S_STOP); break; }
    }
  }

  if (obsS < 1e9) {
    const oa = accelIDM(v, v0, obsS - front, 0);
    if (oa < acc) acc = oa;
  }

  /* --- integrate -------------------------------------------------------- */
  acc = clamp(acc, -46, 20);
  v.a = acc;
  v.v += acc * dt;
  if (v.v < 0) v.v = 0;
  if (v.v < 2.2 && acc < 0) v.v = 0;
  v.brake = acc < -6;
  v.s += v.v * dt;

  if (!v.entered && front > path.entryS) {
    v.entered = true;
    v.enterSeq = ++sim.enterSeq;
    if (!v.isEV) { sim.cross[v.dir]++; sim.crossPhase[light.idx]++; }
  }
  if (!v.entered && v.v < 12) { v.waited += dt; v.waitT += dt; }
  if (v.v > 25) v.urgent = false;

  samplePath(path, v.s, v);
  if (v.s >= path.len - 1) finishVehicle(v);
}

/* ------------------------------------------------------------ spawn logic */
function laneHasRoom(key, need) {
  const arr = LANES[key];
  let mn = 1e9;
  for (let i = 0; i < arr.length; i++) if (arr[i].s < mn) mn = arr[i].s;
  return mn > need;
}

function trySpawn(dt) {
  let alive = 0;
  for (let i = 0; i < CARS.length; i++) if (!CARS[i].done) alive++;
  if (alive >= sim.targetCars) { sim.spawnAcc = Math.min(sim.spawnAcc, 1); return; }

  const rate = 0.05 + Math.pow(sim.density / 100, 1.5) * 1.35;
  sim.spawnAcc += rate * dt;
  let guard = 0;
  while (sim.spawnAcc >= 1 && guard++ < 4) {
    sim.spawnAcc -= 1;
    /* The left-turn lane only gets the arrow for part of the cycle, so feed
       it proportionally less demand and keep the two queues comparable. */
    let bestKey = null, bestScore = 1e9;
    for (let d = 0; d < 4; d++) {
      for (let l = 0; l < 2; l++) {
        const key = DIR_LETTER[d] + l;
        if (!laneHasRoom(key, 112)) continue;
        const c = LANES[key].length * (l === 0 ? 1.5 : 1);
        if (c < bestScore) { bestScore = c; bestKey = key; }
      }
    }
    if (!bestKey) break;
    const dir = DIR_LETTER.indexOf(bestKey[0]);
    const lane = bestKey.charCodeAt(1) - 48;
    const man = lane === 0 ? M_LEFT : (Math.random() < 0.30 ? M_RIGHT : M_STRAIGHT);
    spawnVehicle(dir, man, lane, false, 0);
  }
}

function spawnEmergency() {
  const dir = (Math.random() * 4) | 0;
  return spawnVehicle(dir, M_STRAIGHT, 1, true, 0);
}

/* ------------------------------------------------------------ pedestrians */
const PEDS = [];
const CW_ENDS = {
  S: { ax: 505, ay: 705, bx: 695, by: 705, horiz: true },
  N: { ax: 505, ay: 495, bx: 695, by: 495, horiz: true },
  E: { ax: 705, ay: 505, bx: 705, by: 695, horiz: false },
  W: { ax: 495, ay: 505, bx: 495, by: 695, horiz: false }
};

function spawnPed(cwid, side) {
  const e = CW_ENDS[cwid];
  const off = (Math.random() - 0.5) * 24;
  let sx = side === 0 ? e.ax : e.bx, sy = side === 0 ? e.ay : e.by;
  const tx = side === 0 ? e.bx : e.ax, ty = side === 0 ? e.by : e.ay;
  const dl = Math.hypot(tx - sx, ty - sy) || 1;
  const back = 5 + Math.random() * 34;
  sx -= (tx - sx) / dl * back; sy -= (ty - sy) / dl * back;
  const p = {
    cw: cwid, side: side,
    ax: sx + (e.horiz ? 0 : off), ay: sy + (e.horiz ? off : 0),
    bx: tx + (e.horiz ? 0 : off), by: ty + (e.horiz ? off : 0),
    t: 0, walking: false, speed: 15 + Math.random() * 6,
    x: 0, y: 0, ph: Math.random() * 6.28, col: (Math.random() * 6) | 0,
    waitT: 0
  };
  p.dist = Math.hypot(p.bx - p.ax, p.by - p.ay);
  p.x = p.ax; p.y = p.ay;
  PEDS.push(p);
  return p;
}

function updatePeds(dt) {
  const dim = sim.night > 0.5 ? 0.4 : 1;
  for (const cw in CW_ENDS) {
    for (let side = 0; side < 2; side++) {
      let waiting = 0;
      for (let i = 0; i < PEDS.length; i++) {
        const p = PEDS[i];
        if (p.cw === cw && p.side === side && !p.walking) waiting++;
      }
      if (waiting < 4 && Math.random() < 0.085 * dim * dt) spawnPed(cw, side);
    }
  }
  for (let i = PEDS.length - 1; i >= 0; i--) {
    const p = PEDS[i];
    if (!p.walking) {
      p.waitT += dt;
      if (pedState(p.cw) === 2) p.walking = true;
    }
    if (p.walking) {
      p.t += p.speed * dt;
      const f = p.t / p.dist;
      if (f >= 1) { PEDS.splice(i, 1); continue; }
      p.x = p.ax + (p.bx - p.ax) * f;
      p.y = p.ay + (p.by - p.ay) * f;
    }
  }
}

/* --------------------------------------------------- emergency behaviour */
function updateEmergency(dt) {
  for (const ev of EVS) if (!ev.done) ev.siren += dt * 5.4;
  for (let i = EVS.length - 1; i >= 0; i--) if (EVS[i].done) EVS.splice(i, 1);
}

function updatePullAside(dt) {
  for (let i = 0; i < CARS.length; i++) {
    const c = CARS[i];
    if (c.isEV || c.done) continue;
    let want = 0;
    if (EVS.length) {
      for (let k = 0; k < EVS.length; k++) {
        const ev = EVS[k];
        if (ev.done || ev.dir !== c.dir) continue;
        const gap = c.s - ev.s;
        if (gap > -16 && gap < 340) { want = 1; break; }
      }
    }
    if (want) c.pull = Math.min(1, c.pull + dt * 2.6);
    else c.pull = Math.max(0, c.pull - dt * 1.6);
    /* everybody slides toward the kerb, the left lane slides across a bit less */
    c.lat = c.pull * (c.lane === 0 ? 14 : 18);
  }
  /* the ambulance threads the gap the others leave, easing toward the centre */
  for (let k = 0; k < EVS.length; k++) {
    const ev = EVS[k];
    if (ev.done) continue;
    let squeeze = 0;
    const arr = ev.laneArr;
    if (arr) {
      for (let i = 0; i < arr.length; i++) {
        const c = arr[i];
        if (c === ev) continue;
        const gap = c.s - ev.s;
        if (gap > -30 && gap < 230 && c.pull > 0.25) { squeeze = 1; break; }
      }
    }
    const target = squeeze ? -9 : 0;
    ev.lat += (target - ev.lat) * Math.min(1, dt * 3.2);
    ev.squeeze = squeeze;
  }
}

/* ------------------------------------------------------------ master step */
function stepSim(dt) {
  sim.time += dt;
  updateDayNight(dt);
  updateLight(dt);
  updatePeds(dt);
  updatePullAside(dt);
  trySpawn(dt);
  buildCellOcc();
  for (let i = 0; i < CARS.length; i++) {
    const v = CARS[i];
    if (!v.done) updateVehicle(v, dt);
  }
  updateEmergency(dt);

  sim.queue[0] = sim.queue[1] = sim.queue[2] = sim.queue[3] = 0;
  for (let i = 0; i < CARS.length; i++) {
    const v = CARS[i];
    if (v.done || v.isEV) continue;
    if (v.s < v.path.entryS && v.v < 26) sim.queue[v.dir]++;
  }
  for (let i = CARS.length - 1; i >= 0; i--) if (CARS[i].done) CARS.splice(i, 1);
}

function resetStats() {
  sim.carsPassed = 0;
  sim.totalWait = 0;
  sim.waitSamples = 0;
  sim.time = 0;
  sim.cross = [0, 0, 0, 0];
  sim.crossPhase = [0, 0, 0, 0, 0, 0, 0, 0];
  sim.queue = [0, 0, 0, 0];
}

/* ------------------------------------------------ initial traffic seeding */
function populate(count) {
  const lanes = [];
  for (let d = 0; d < 4; d++) for (let l = 0; l < 2; l++) lanes.push([d, l]);
  let placed = 0, round = 0;
  while (placed < count && round < 40) {
    for (let i = 0; i < lanes.length && placed < count; i++) {
      const d = lanes[i][0], l = lanes[i][1];
      const s = 70 + round * 74 + Math.random() * 26;
      if (s > S_STOP - 70) continue;
      const man = l === 0 ? M_LEFT : (Math.random() < 0.30 ? M_RIGHT : M_STRAIGHT);
      const v = spawnVehicle(d, man, l, false, s);
      v.v = 55 + Math.random() * 45;
      placed++;
    }
    round++;
  }
  for (const k in LANES) {
    LANES[k].sort((a, b) => b.s - a.s);
    for (let i = 0; i < LANES[k].length; i++) LANES[k][i].laneIdx = i;
  }
}
