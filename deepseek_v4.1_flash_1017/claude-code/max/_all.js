
"use strict";
/* =====================================================================
   CITY INTERSECTION — top-down traffic simulation
   Single file, no dependencies, Canvas 2D.
   ===================================================================== */

/* ---------------------------------------------------------------- utils */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = a => a[(Math.random() * a.length) | 0];
function norm(a) { a %= TAU; return a < 0 ? a + TAU : a; }
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; }

/* deterministic pseudo-random — used only for the static city layout */
let seed = 20240611;
function srand() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
const srange = (a, b) => a + srand() * (b - a);
const spick = a => a[(srand() * a.length) | 0];

/* ---------------------------------------------------------------- geometry
   Screen coordinates: +x east, +y south. Junction box = [-100,100]^2.

   An approach is named after the direction the traffic comes FROM, r is the
   driver's right-hand side (screen-right = h rotated +90°, i.e. right-hand
   traffic: southbound uses the west half of the north leg, and so on):
     N  comes from the north, travels south   h=( 0, 1)  r=(-1, 0)
     S  comes from the south, travels north   h=( 0,-1)  r=( 1, 0)
     E  comes from the east,  travels west    h=(-1, 0)  r=( 0,-1)
     W  comes from the west,  travels east    h=( 1, 0)  r=( 0, 1)

   A point on a carriageway is addressed by
        P = -d*h + ro*r          (d = distance still to travel to the centre)
   Lane 0 is the kerb-side lane (ro = OFF2) and lane 1 the median-side lane
   (ro = OFF1). Left turns start from lane 1, right turns and through traffic
   from lane 0 — as in a real intersection.

   A physical LEG is named by where it lies: 'N' is the northern leg.
   Traffic leaving along leg L travels with the vectors of approach OPP[L].
   ------------------------------------------------------------------------ */
const MPH = 0.447;                         // world units per mph-ish (visual balance
                                           // between realism and a readable frame)

const HALF = 100;                          // half size of the junction box
const MEDIAN = 10;                         // painted median between directions
const LANE_W = 34;
const OFF1 = MEDIAN + LANE_W * 0.5;        //  27 – centre of the inner lane
const OFF2 = MEDIAN + LANE_W * 1.5;        //  61 – centre of the outer lane
const KERB = MEDIAN + LANE_W * 2;          //  78 – kerb line
const WALK = 22;                           // sidewalk width
const SIDE = KERB + WALK;                  // 100 – outer edge of the sidewalk
const CROSS_C = 124;                       // crosswalk centreline
const CROSS_W = 34;
const STOP = 143;                          // stop line
const SPAWN_D = 1150;                        // path origin, just off screen

const DIRV = {
  N: { h: [0, 1], r: [-1, 0] },
  S: { h: [0, -1], r: [1, 0] },
  E: { h: [-1, 0], r: [0, -1] },
  W: { h: [1, 0], r: [0, 1] },
};
const DIRS = ['N', 'S', 'E', 'W'];
const OPP = { N: 'S', S: 'N', E: 'W', W: 'E' };
const TH = { N: Math.PI / 2, S: -Math.PI / 2, E: Math.PI, W: 0 };
/* exit LEG for each movement — the leg the traffic drives away down.
   Coming from the west travelling east: straight leaves along the east leg,
   a right turn leaves along the south leg, a left turn along the north leg. */
const EXITS = {
  W: { straight: 'E', right: 'S', left: 'N' },
  E: { straight: 'W', right: 'N', left: 'S' },
  N: { straight: 'S', right: 'W', left: 'E' },
  S: { straight: 'N', right: 'E', left: 'W' },
};
/* The lanes of a departure direction are the lanes of that approach's frame,
   so addressing the outgoing stop line as pos(dirDest, -STOP, laneRoff(k))
   lands exactly on lane k of the destination leg. Left turns enter and leave
   on the median-side lane, through and right turns on the kerb-side lane. */
const exitLane = move => move === 'L' ? 1 : 0;
const laneRoff = lane => lane === 0 ? OFF2 : OFF1;
const PAIR = a => (a === 'N' || a === 'S') ? 'NS' : 'EW';   // street of a leg/approach
/* crosswalk on the northern or southern side spans the north–south street */
const sideAxis = s => (s === 'N' || s === 'S') ? 'NS' : 'EW';

function pos(dir, d, ro) {
  const v = DIRV[dir];
  return { x: -d * v.h[0] + ro * v.r[0], y: -d * v.h[1] + ro * v.r[1] };
}

/* ------------------------------------------------------------ world state */
const S = {
  time: 0,
  tod: 0.30, todFreeze: false,
  scale: 1, paused: false, stepOnce: false, density: 60,
  cars: [], peds: [], emer: null,
  passed: 0, waitSum: 0, waitN: 0, passTimes: [], live: 0,
  spawnAcc: 0, pedAcc: 0, emerCool: 0, emerCount: 0,
  phase: 'NS_T', phaseT: 0, amberFor: null, allRedT: 0,
  queues: { N: 0, S: 0, E: 0, W: 0 },
  hitFlash: 0,
};
const DAY_LEN = 170;                        // seconds per full day
function nightFactor() {
  const t = S.tod, a = 0.145, b = 0.31, c = 0.71, d = 0.87;
  if (t >= b && t <= c) return 0;
  if (t > a && t < b) return 1 - (t - a) / (b - a);
  if (t > c && t < d) return (t - c) / (d - c);
  return 1;
}

/* ------------------------------------------------------- traffic signal FSM
   NS_L → NS_T → EW_L → EW_T → …   each transition amber → all-red.
   'NS' serves the north & south approaches, 'EW' the east & west approaches.
   ------------------------------------------------------------------------ */
const PHASES = {
  NS_L: { pair: 'NS', serve: 'left', dur: 5.0 },
  NS_T: { pair: 'NS', serve: 'thru', dur: 13.0 },
  EW_L: { pair: 'EW', serve: 'left', dur: 5.0 },
  EW_T: { pair: 'EW', serve: 'thru', dur: 13.0 },
};
const AMBER = 2.5, ALLRED = 0.8, PED_LEAD = 1.6;
const PHASE_ORDER = ['NS_L', 'NS_T', 'EW_L', 'EW_T'];
const PHASE_NAME = { NS_L: 'N–S LEFT ARROW', NS_T: 'N–S THROUGH', EW_L: 'E–W LEFT ARROW', EW_T: 'E–W THROUGH' };

const nextPhaseName = f => PHASE_ORDER[(PHASE_ORDER.indexOf(f) + 1) % 4];
/* how many vehicles are waiting for a given phase */
function phaseDemand(name) {
  const ph = PHASES[name];
  let n = 0;
  for (const c of S.cars) {
    if (c.s > c.path.stopS || c.path.stopS - c.s > 520) continue;
    if (PAIR(c.dir) !== ph.pair) continue;
    if (ph.serve === 'left' ? c.move === 'L' : c.move !== 'L') n++;
  }
  return n;
}
/* Actuated control: a protected-left phase nobody is waiting for is skipped,
   and when it does run it is only as long as the queue needs. */
function advancePhase() {
  let next = nextPhaseName(S.phase);
  if (PHASES[next].serve === 'left' && phaseDemand(next) === 0) next = nextPhaseName(next);
  S.phase = next; S.phaseT = 0;
  if (PHASES[next].serve === 'left')
    PHASES[next].dur = clamp(2.6 + phaseDemand(next) * 0.95, 3.6, 9.0);
  else PHASES[next].dur = 13.5;
}
function updateSignals(dt) {
  S.phaseT += dt;
  const ph = PHASES[S.phase];
  if (S.amberFor) {                                  // the pair that just ended
    if (S.phaseT >= AMBER) { S.amberFor = null; S.phaseT = 0; S.allRedT = ALLRED; }
    if (S.phaseT > ph.dur + AMBER) S.phaseT = 0;     // safety net
    return;
  }
  if (S.allRedT > 0) {
    S.allRedT -= dt;
    if (S.allRedT <= 0) { S.allRedT = 0; advancePhase(); }
    return;
  }
  if (S.phaseT >= ph.dur) S.amberFor = ph.pair;       // next phase goes amber
}
/* movement: 'L' left (lane 1) | 'S' through (lane 0) | 'R' right (lane 0) */
function signalState(d, move) {
  const ph = PHASES[S.phase];
  if (S.allRedT > 0 || S.amberFor) return 'red';
  if (PAIR(d) !== ph.pair) return 'red';
  if (ph.serve === 'left') return move === 'L' ? 'green' : 'red';
  return move === 'L' ? 'red' : 'green';
}
/* the lamp shown on the mast of an approach */
function lampFor(d) {
  if (S.amberFor) return PAIR(d) === S.amberFor ? 'amber' : 'red';
  if (S.allRedT > 0) return 'red';
  const ph = PHASES[S.phase];
  return PAIR(d) === ph.pair ? 'green' : 'red';
}
/* the lamp that will follow the one currently displayed */
function nextLampFor(d) {
  const i = PHASE_ORDER.indexOf(S.phase);
  const j = S.amberFor ? (i + 1) % 4 : i;      // amber → the next phase's pair
  return PAIR(d) === PHASES[PHASE_ORDER[j]].pair ? 'green' : 'red';
}
/* seconds of green still available to this approach's pair (0 = held) */
function greenLeft(d) {
  if (S.amberFor || S.allRedT > 0) return 0;
  const ph = PHASES[S.phase];
  return PAIR(d) === ph.pair ? Math.max(0, ph.dur - S.phaseT) : 0;
}
function leftArrow(d) {
  if (S.amberFor || S.allRedT > 0) return false;
  const ph = PHASES[S.phase];
  return PAIR(d) === ph.pair && ph.serve === 'left';
}
/* pedestrians may walk across `axis` while the other street flows */
function pedWalk(axis) {
  if (S.allRedT > 0 || S.amberFor) return false;
  return PAIR(S.phase[0]) !== axis && S.phaseT > PED_LEAD;
}
function pedTimeLeft(axis) {
  if (S.amberFor || S.allRedT > 0) return 0;
  const ph = PHASES[S.phase];
  if (PAIR(S.phase[0]) === axis) return 0;
  return Math.max(0, ph.dur - S.phaseT);
}

/* ==================================================================== paths
   Every vehicle follows one of twelve cached splines: pre-leg (straight),
   optional circular arc through the box, post-leg (straight).
   ------------------------------------------------------------------- */
function accum(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++)
    cum.push(cum[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y));
  return { pts, cum, len: cum[cum.length - 1] };
}
function segAt(leg, s) {
  const { pts, cum } = leg;
  if (s <= 0) return pts[0];
  const L = cum[cum.length - 1];
  if (s >= L) return pts[pts.length - 1];
  let lo = 0, hi = cum.length - 1;
  while (lo < hi - 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const t = (s - cum[lo]) / Math.max(1e-9, cum[lo + 1] - cum[lo]);
  return { x: lerp(pts[lo].x, pts[lo + 1].x, t), y: lerp(pts[lo].y, pts[lo + 1].y, t) };
}

/* unit vector 90° to the LEFT of a screen heading (y points down) */
const Lvec = th => [Math.sin(th), -Math.cos(th)];
/* unit vector 90° to the RIGHT of a screen heading */
const Rvec = th => [-Math.sin(th), Math.cos(th)];
const R_LEFT = 170, R_RIGHT = 82;          // turn radii; 82 lands the tangent on the stop line

const pathCache = {};
function buildPath(dir, move) {
  const key = dir + move;
  if (pathCache[key]) return pathCache[key];

  const exLeg = EXITS[dir][move === 'L' ? 'left' : move === 'R' ? 'right' : 'straight'];
  const dirDest = OPP[exLeg];                          // travel direction on the way out
  const off = laneRoff(move === 'L' ? 1 : 0);          // entry lane offset
  const roOut = laneRoff(exitLane(move));              // departure lane offset
  const h = DIRV[dir].h, hd = DIRV[dirDest].h;
  const ra = DIRV[dir].r, rd = DIRV[dirDest].r;

  let A, B, arc = null, arcLen = 0, dA = STOP, dB = -STOP;
  if (move === 'S') {
    A = pos(dir, STOP, off);                           // entry stop line
    B = pos(dirDest, -STOP, roOut);                    // exit, one stop-line out
  } else {
    const R = move === 'L' ? R_LEFT : R_RIGHT;
    const nv = (move === 'L' ? Lvec : Rvec)(TH[dir]);   // centre side, entering
    const n2 = (move === 'L' ? Lvec : Rvec)(TH[dirDest]); // centre side, leaving
    // centre c = A + nv*R = B + n2*R  with  A = pos(dir,dA,off),
    // B = pos(dirDest,dB,roOut).  h ⟂ hd  ⇒  solve the 2×2 system directly.
    const Dx = roOut * rd[0] - off * ra[0] + (n2[0] - nv[0]) * R;
    const Dy = roOut * rd[1] - off * ra[1] + (n2[1] - nv[1]) * R;
    dA = -(Dx * h[0] + Dy * h[1]);
    dB = (Dx * hd[0] + Dy * hd[1]);
    A = pos(dir, dA, off);
    B = pos(dirDest, dB, roOut);
    const cx = A.x + nv[0] * R, cy = A.y + nv[1] * R;
    const th0 = Math.atan2(A.y - cy, A.x - cx);
    const th1 = Math.atan2(B.y - cy, B.x - cx);
    let sw = norm(th1 - th0);
    if (sw > Math.PI) sw -= TAU;                       // → (−π,π], ±π/2 for a 90° turn
    arc = { cx, cy, R, th0, sw };
    arcLen = Math.abs(sw) * R;
  }

  const farOut = pos(dirDest, -SPAWN_D, roOut);
  const origin = pos(dir, SPAWN_D, off);
  const pre = accum(move === 'S' ? [origin, A, B] : [origin, A]);
  const post = accum([B, farOut]);
  const p = {
    key, dir, move, exLeg, dirDest, off, roOut, pre, post, arc,
    dirTh: TH[dir], depTh: TH[dirDest],
    preLen: pre.len, arcLen, exitLen: post.len,
    stopS: SPAWN_D - STOP,                             // entry stop line
    exitS: (move === 'S' ? pre.len : pre.len + arcLen),
    total: pre.len + arcLen + post.len,
  };
  p.sCrossIn = p.stopS + (STOP - CROSS_C);             // entry crosswalk centre
  p.sCrossOut = p.exitS - (STOP - CROSS_C);            // exit crosswalk centre
  p.pathDirOffset = off;                               // lane offset while inbound
  pathCache[key] = p;
  return p;
}
function allPaths() { const a = []; for (const d of DIRS) for (const m of ['S', 'L', 'R']) a.push(buildPath(d, m)); return a; }

function samplePath(p, s, out) {
  const s1 = p.pre.len, s2 = s1 + p.arcLen;
  if (s <= s1) {
    const q = segAt(p.pre, s); out.x = q.x; out.y = q.y; out.th = p.dirTh;
  } else if (p.arc && s < s2) {
    const a = p.arc, th = a.th0 + a.sw * ((s - s1) / p.arcLen);
    out.x = a.cx + a.R * Math.cos(th); out.y = a.cy + a.R * Math.sin(th);
    out.th = th + (a.sw > 0 ? Math.PI / 2 : -Math.PI / 2);
  } else {
    const q = segAt(p.post, s - s2); out.x = q.x; out.y = q.y; out.th = p.depTh;
  }
  return out;
}
/* curvature at arc-length s (1/radius) */
function curvAt(p, s) {
  if (!p.arc) return 0;
  return (s > p.pre.len && s < p.pre.len + p.arcLen) ? 1 / p.arc.R : 0;
}
/* ================================================================ VEHICLES
   Speeds are world units per second; 1 unit ≈ 0.1 m, so 140 u/s ≈ 50 km/h
   and 46 u/s² ≈ 4.6 m/s².                                           */
const ACC = 46, BRAKE_COMF = 58, BRAKE_MAX = 150, MIN_GAP = 7;
const PED_SPEED = 15;

const MODELS = [
  { n: 'sedan', L: 44, W: 20, heavy: 0 },
  { n: 'sedan', L: 46, W: 20, heavy: 0 },
  { n: 'suv', L: 48, W: 22, heavy: .15 },
  { n: 'hatch', L: 38, W: 19, heavy: 0 },
  { n: 'van', L: 54, W: 22, heavy: .5 },
  { n: 'truck', L: 78, W: 24, heavy: .85 },
  { n: 'bus', L: 96, W: 24, heavy: .8 },
];
const CAR_COLORS = [
  [224, 228, 234], [190, 194, 202], [106, 112, 124], [58, 62, 72],
  [168, 48, 52], [200, 86, 44], [206, 154, 48], [46, 92, 170],
  [42, 122, 94], [94, 62, 142], [214, 216, 216], [32, 34, 40],
  [180, 96, 122], [72, 90, 106], [214, 178, 130], [140, 146, 156],
];
function rndColor() {
  const c = pick(CAR_COLORS);
  return [clamp(c[0] + rand(-15, 15), 0, 255) | 0,
          clamp(c[1] + rand(-15, 15), 0, 255) | 0,
          clamp(c[2] + rand(-15, 15), 0, 255) | 0];
}
/* lateral displacement of the body (emergency pull-over) — held through the
   junction, then blended back to zero as the car leaves */
function extraLat(c) {
  if (c.s <= c.path.exitS) return c.lat;
  const t = clamp((c.s - c.path.exitS) / 55, 0, 1);
  return lerp(c.lat, 0, t);
}
/* 1 = the outer (kerb) lane, 0 = the inner (median) lane */
function laneNorm(c) { return (c.off + c.lat) / OFF2; }

function makeCar(dir, move, opt) {
  opt = opt || {};
  const m = opt.emergency ? { n: 'ambulance', L: 72, W: 26, heavy: .9 } : pick(MODELS);
  const c = {
    dir, move, lane: move === 'L' ? 1 : 0, path: buildPath(dir, move),
    model: m, len: m.L, wid: m.W,
    s: opt.s !== undefined ? opt.s : rand(0, 150), v: 0, lat: 0,
    off: laneRoff(move === 'L' ? 1 : 0),
    x: 0, y: 0, th: 0,
    vmax: opt.emergency ? 205 : rand(116, 152) * (m.heavy > .6 ? .78 : 1),
    acc: ACC * (m.heavy > .6 ? .58 : 1),
    col: opt.emergency ? [246, 248, 252] : rndColor(),
    emergency: !!opt.emergency,
    waited: 0, counted: false, everMoved: false, braking: false, wheel: 0,
  };
  c.v = c.vmax * 0.5;                  // new arrivals always have room to speed up
  return c;
}

function laneLoad(d) {
  let n = 0;
  for (const c of S.cars) if (c.dir === d) n++;
  return n;
}
function spawnCar() {
  const r = Math.random();
  const move = r < .62 ? 'S' : (r < .90 ? 'R' : 'L');
  /* feed the street carrying the least traffic, then take the first safe slot */
  const order = DIRS.slice().sort((a, b) => laneLoad(a) - laneLoad(b));
  const floor = SPAWN_D * 0.34;
  for (const dir of order) {
    let tail = Infinity;
    for (const c of S.cars) if (c.dir === dir && c.move === move && c.s < tail) tail = c.s;
    const at = tail === Infinity ? rand(SPAWN_D * 0.8, SPAWN_D)
                                : tail - rand(92, 175);
    if (at < floor) continue;                  // no room behind the queue here
    const car = makeCar(dir, move);
    car.s = at;
    S.cars.push(car);
    return;
  }
}

/* ================================================================== PEOPLE */
const SKIN = [[232, 198, 162], [206, 158, 118], [150, 102, 72], [238, 212, 180],
              [214, 170, 132], [110, 76, 54], [172, 122, 88], [246, 220, 196]];
const SHIRT = [[212, 78, 78], [66, 110, 192], [64, 152, 112], [226, 192, 72],
               [152, 92, 172], [226, 228, 234], [88, 96, 112], [218, 132, 62],
               [56, 62, 78], [180, 76, 132], [40, 44, 54]];
const PANTS = [[62, 68, 84], [42, 46, 56], [96, 100, 112], [58, 66, 92], [122, 114, 106]];

function makePed() {
  const side = pick(DIRS);
  const sgn = Math.random() < .5 ? 1 : -1;
  const lat = srange(-CROSS_W * .5 + 7, CROSS_W * .5 - 7);
  const edge = SIDE - 3, kerb = KERB + 4;
  return pedSync({
    side, axis: sideAxis(side),
    skin: pick(SKIN), shirt: pick(SHIRT), pants: pick(PANTS),
    scale: srange(.86, 1.12), phase: 0, waitT: 0, step: rand(0, TAU),
    a0: -sgn * edge, a1: -sgn * kerb, a2: sgn * kerb, a3: sgn * edge,
    cross: side === 'N' || side === 'S',
    /* N → y = −CROSS_C, S → y = +CROSS_C, E → x = +CROSS_C, W → x = −CROSS_C */
    fixed: ((side === 'S' || side === 'E') ? CROSS_C : -CROSS_C) + lat,
    p: -sgn * edge, x: 0, y: 0,
  });
}
function pedSync(p) {
  if (p.cross) { p.x = p.p; p.y = p.fixed; } else { p.y = p.p; p.x = p.fixed; }
  return p;
}

function updatePeds(dt) {
  const target = 3 + S.density * 0.035;
  if (S.peds.length < target && Math.random() < dt * (0.4 + S.density * 0.012))
    S.peds.push(makePed());
  const on = { NS: 0, EW: 0 };
  for (let i = S.peds.length - 1; i >= 0; i--) {
    const p = S.peds[i], cur = p.p;
    if (p.phase === 0) {                                   // walk to the kerb
      const st = Math.sign(p.a1 - cur) || 1;
      if (Math.abs(p.a1 - cur) < 1.6) p.phase = 1;
      else p.p = cur + st * PED_SPEED * p.scale * dt;
    } else if (p.phase === 1) {                            // wait for the signal
      p.waitT += dt;
      if (pedWalk(p.axis)) p.phase = 2;
      else if (p.waitT > 45) { S.peds.splice(i, 1); continue; }
    } else if (p.phase === 2) {                            // crossing
      const st = Math.sign(p.a2 - cur) || 1;
      if (Math.abs(p.a2 - cur) < 1.6) p.phase = 3;
      else p.p = cur + st * PED_SPEED * p.scale * dt;
      if (Math.abs(cur) < KERB + 2) on[p.axis]++;          // only counts on the road
    } else {                                               // clear the crossing
      const st = Math.sign(p.a3 - cur) || 1;
      if (Math.abs(p.a3 - cur) < 1.6) { S.peds.splice(i, 1); continue; }
      p.p = cur + st * PED_SPEED * p.scale * dt;
    }
    pedSync(p);
    p.step += dt * 9;
  }
  S.pedOn = on;
}

/* ==================================================================== CARS
   Longitudinal control works in arc length `s` along the route:
     • a red light is a wall at the stop line;
     • the car in front, in the same physical lane, is a wall at its bumper;
     • two routes that merge into the same outgoing lane must not do so at the
       same time — the merge window is reserved.
   ---------------------------------------------------------------------- */
function updateCars(dt) {
  const byDir = { N: [], S: [], E: [], W: [] };
  for (const c of S.cars) byDir[c.dir].push(c);
  for (const k in byDir) byDir[k].sort((a, b) => a.s - b.s);

  /* Spill-back detection: a queue that has grown right up to the far side of
     the junction. Only a *stopped* car close to the exit means the box would
     be blocked — a car that is still rolling is simply driving away. */
  const spill = {};
  for (const o of S.cars) {
    const d = o.s - o.path.exitS;
    if (d > -20 && d < 34 && o.v < 26) spill[o.path.dirDest + '|' + o.path.roOut] = true;
  }
  /* the car nearest the merge point of every outgoing lane ("state" is the
     distance to that lane's entry, so it compares across different routes) */
  const merge = {};
  for (const o of S.cars) {
    const p = o.path, st = o.s - p.exitS;
    if (st > -170 && st < 130) {
      const k = p.dirDest + '|' + p.roOut;
      if (!merge[k] || Math.abs(st) < Math.abs(merge[k].st)) merge[k] = { c: o, st: st };
    }
  }
  function mergeBusy(c) {
    const p = c.path;
    if (!p.arc) return false;
    const m = merge[p.dirDest + '|' + p.roOut];
    return !!(m && m.c !== c && m.st > -120 && m.st < 60);
  }

  /* every car grouped by the lane it will leave on — the coordinate in which
     two merging routes become comparable */
  const byLeg = {};
  for (const o of S.cars) {
    const k = o.path.dirDest + '|' + o.path.roOut;
    (byLeg[k] || (byLeg[k] = [])).push(o);
  }

  const ev = S.emer && !S.emer.done ? S.emer : null;
  const evNear = ev && ev.s < ev.path.stopS + 950;
  S.queues.N = S.queues.S = S.queues.E = S.queues.W = 0;

  for (let i = S.cars.length - 1; i >= 0; i--) {
    const c = S.cars[i], p = c.path, green = signalState(c.dir, c.move) === 'green';
    const ln = laneNorm(c);
    let target = c.vmax, stopAt = Infinity;

    /* --- traffic signal + clearance rule ---------------------------------- */
    if (c.s < p.stopS) {
      if (c.emergency) {
        if (c.s > p.stopS - 320) target = Math.min(target, 120);
      } else {
        const held = evNear && (!ev || ev.dir !== c.dir);
        /* Only enter the box if there is still time to leave it, otherwise a
           car turning off a side street would be caught in the middle when
           the cross traffic starts. */
        let clear = true;
        if (green && !held) {
          const trav = (p.exitS + 40 - p.stopS) / Math.max(c.v, c.vmax * 0.72);
          if (greenLeft(c.dir) + AMBER < trav + 0.3) clear = false;
        }
        if (!green || held || !clear) {
          const rem = p.stopS - c.s;
          if (signalState(c.dir, c.move) === 'red' || held || !clear ||
              rem > c.v * c.v / (2 * 74) + 12) stopAt = Math.min(stopAt, p.stopS - 1);
        } else if (c.s > p.stopS - 60 && spill[p.dirDest + '|' + p.roOut]) {
          /* never block the box while the far side is still jammed */
          stopAt = Math.min(stopAt, p.stopS - 1);
        }
      }
    }

    /* --- merging into a shared outgoing lane ----------------------------- */
    if (!c.emergency && c.s < p.stopS && mergeBusy(c)) stopAt = Math.min(stopAt, p.stopS - 1);

    /* --- a left turn crosses the oncoming stream: wait for a clear box ---- */
    if (!c.emergency && c.move === 'L' && c.s < p.stopS) {
      const opp = byDir[OPP[c.dir]];
      for (let j = 0; j < opp.length; j++) {
        const o = opp[j];
        if (o.emergency) continue;
        if (o.s > o.path.stopS - 4 && o.s < o.path.exitS - 26) {
          stopAt = Math.min(stopAt, p.stopS - 1); break;
        }
      }
    }

    /* --- yield to pedestrians on the crossing being turned across -------- */
    if (!c.emergency && p.arc && c.s < p.stopS && S.pedOn[sideAxis(p.exLeg)] > 0) {
      const rem = p.stopS - c.s;
      if (rem > c.v * c.v / (2 * 52) + 16) stopAt = Math.min(stopAt, p.stopS - 1);
    }

    /* --- the car ahead --------------------------------------------------
       Two cars on the same approach are ordered by arc length; cars that only
       share the outgoing lane (a merging turn) are ordered by how far each is
       past its own exit. Both give a true distance along the shared path. */
    const myFront = c.s + c.len * .5;
    const myOut = c.s - p.exitS;
    const list = byDir[c.dir];
    for (let j = 0; j < list.length; j++) {
      const o = list[j];
      if (o === c) continue;
      if (Math.abs(o.off - c.off) > 15) continue;       // a different entry lane
      if (o.s + o.len * .5 <= myFront) continue;        // its nose is behind mine
      if (o.s - c.s > 900) continue;
      const head = o.s - (o.len + c.len) * .5 - MIN_GAP - (o.v > 1 ? 0 : 5);
      if (head < stopAt) stopAt = head;
    }
    /* cars from another approach that merge into the same outgoing lane */
    const mergedList = byLeg[p.dirDest + '|' + p.roOut];
    if (mergedList) for (let j = 0; j < mergedList.length; j++) {
      const o = mergedList[j];
      if (o === c) continue;
      const oOut = o.s - o.path.exitS;
      const gap = oOut - myOut;
      if (oOut + o.len * .5 <= myFront) continue;
      if (gap > 900) continue;
      const head = c.s + gap - (o.len + c.len) * .5 - MIN_GAP - (o.v > 1 ? 0 : 5);
      if (head < stopAt) stopAt = head;
    }

    /* --- longitudinal control -------------------------------------------- */
    if (stopAt < Infinity) {
      const room = stopAt - c.s;
      if (room <= 1.5) target = 0;
      else { const vSafe = Math.sqrt(2 * BRAKE_COMF * room); if (vSafe < target) target = vSafe; }
    }
    const dv = target - c.v;
    let a = Math.min(c.acc, Math.max(-BRAKE_MAX, dv >= 0 ? dv * 0.95 : dv * 2.0));
    if (!c.everMoved) a = Math.max(a, 0);
    c.v = Math.max(0, c.v + a * dt);
    if (c.v > 1.5) c.everMoved = true;
    c.s += c.v * dt;
    if (stopAt < Infinity && c.s > stopAt) { c.s = stopAt; c.v = 0; }   // never overlap
    c.wheel += c.v * dt;

    /* --- pull over for the emergency vehicle ------------------------------ */
    let wantLat = 0;
    if (ev && ev !== c && ev.dir === c.dir && c.s < p.stopS + 280) {
      const rel = c.s - ev.s;
      if (rel > -1200 && rel < 1700) wantLat = -Math.min(26, c.off * 0.8);
    }
    c.lat += (wantLat - c.lat) * Math.min(1, dt * 2.4);

    /* --- queue accounting -------------------------------------------------- */
    if (c.s < p.stopS && c.s > p.stopS - 820 && c.v < 34) { S.queues[c.dir]++; c.waited += dt; }

    /* --- pose -------------------------------------------------------------- */
    samplePath(p, c.s, c);
    const off = extraLat(c);
    if (off) { const fr = Rvec(c.th); c.x += fr[0] * off; c.y += fr[1] * off; }

    /* --- statistics & retirement ------------------------------------------- */
    if (!c.counted && c.s >= p.exitS) {
      c.counted = true;
      if (!c.emergency) { S.passed++; S.waitSum += c.waited; S.waitN++; S.passTimes.push(S.time); }
    }
    if (c.s >= p.total - 8) {
      if (c.emergency) { S.emer = null; S.emerCool = 3; }
      S.cars.splice(i, 1);
      continue;
    }
    if (!isFinite(c.x) || !isFinite(c.y)) S.cars.splice(i, 1);
  }
}

/* ================================================================ EMERGENCY */
function dispatchEmergency() {
  if (S.emer && !S.emer.done) { S.flash = 1; return; }
  const dir = S.emerDir || (S.emerDir = DIRS[(Math.random() * 4) | 0]);
  const c = makeCar(dir, 'S', { emergency: true, s: 16 });
  c.off = OFF2;
  c.lat = 0;
  S.emer = c;
  S.cars.push(c);
  S.flash = 1;
  S.emerDir = DIRS[(DIRS.indexOf(dir) + 1) % 4];
}

/* ==================================================================== RENDER */
const cv = document.getElementById('c');
const ctx = cv.getContext('2d', { alpha: false });
let dpr = 1, VW = 0, VH = 0;
const V = { x: 0, y: 0, scale: 1, base: 1, min: .2, max: 8, user: false };
const VIEW = 330;

function resize() {
  const w = Math.max(200, window.innerWidth), h = Math.max(200, window.innerHeight);
  dpr = Math.min(window.devicePixelRatio || 1, 2);
  cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
  cv.style.width = w + 'px'; cv.style.height = h + 'px';
  VW = w; VH = h;
  const fit = Math.min(w, h) / (2 * VIEW);
  V.base = fit;
  V.min = fit * .42; V.max = fit * 4.5;
  V.scale = V.user ? clamp(V.scale, V.min, V.max) : fit;
}
window.addEventListener('resize', resize);

/* ---- rounded-rect path helper ---- */
function rr(g, x, y, w, h, r) {
  r = Math.min(r, Math.abs(w) * .5, Math.abs(h) * .5);
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}
const rgb = (c, m, a) => 'rgba(' + clamp(c[0] * m, 0, 255).toFixed(0) + ',' +
  clamp(c[1] * m, 0, 255).toFixed(0) + ',' + clamp(c[2] * m, 0, 255).toFixed(0) + ',' + (a === undefined ? 1 : a) + ')';

/* ---------------------------------------------------- static city prerender */
const ENV = 1250, PX = 1500, EK = PX / (2 * ENV);
let env = null;

function drawMarkings(g) {
  /* the asphalt cross is drawn first; everything here is road paint */
  g.save();
  /* ---- median: double yellow down each street ---- */
  g.strokeStyle = '#c8a52e'; g.lineWidth = 3.2;
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(s * 8, -ENV); g.lineTo(s * 8, ENV); g.stroke();
    g.beginPath(); g.moveTo(-ENV, s * 8); g.lineTo(ENV, s * 8); g.stroke();
  }
  /* ---- edge (kerb-side) lines ---- */
  g.strokeStyle = 'rgba(226,230,236,.62)'; g.lineWidth = 2.4;
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(s * 76, -ENV); g.lineTo(s * 76, ENV); g.stroke();
    g.beginPath(); g.moveTo(-ENV, s * 76); g.lineTo(ENV, s * 76); g.stroke();
  }
  /* ---- dashed lane divider at |offset| = 44 ---- */
  g.strokeStyle = 'rgba(232,236,242,.78)'; g.lineWidth = 3.0;
  g.setLineDash([26, 22]);
  for (const s of [-1, 1]) {
    g.beginPath(); g.moveTo(s * 44, -ENV); g.lineTo(s * 44, -STOP); g.stroke();
    g.beginPath(); g.moveTo(s * 44, STOP); g.lineTo(s * 44, ENV); g.stroke();
    g.beginPath(); g.moveTo(-ENV, s * 44); g.lineTo(-STOP, s * 44); g.stroke();
    g.beginPath(); g.moveTo(STOP, s * 44); g.lineTo(ENV, s * 44); g.stroke();
  }
  g.setLineDash([]);

  /* ---- stop lines ---- */
  g.fillStyle = 'rgba(240,244,250,.88)';
  for (const d of DIRS) {
    const a = pos(d, STOP, KERB), b = pos(d, STOP + 5, MEDIAN);
    g.fillRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x) || 5, Math.abs(b.y - a.y) || 5);
  }

  /* ---- zebra crossings: stripes run with the traffic flow ---- */
  g.fillStyle = 'rgba(238,242,248,.86)';
  const HALFB = CROSS_C, HALFZ = CROSS_W * .5;
  for (const s of [-1, 1]) {                       /* crossing the N–S street */
    for (let x = -KERB + 3; x < KERB - 4; x += 24)
      g.fillRect(x, s * HALFB - HALFZ, 11, CROSS_W);
  }
  for (const s of [-1, 1]) {                       /* crossing the E–W street */
    for (let y = -KERB + 3; y < KERB - 4; y += 24)
      g.fillRect(s * HALFB - HALFZ, y, CROSS_W, 11);
  }
  /* stop bars just before each crossing (the crossing box itself stays clear) */
  g.restore();
}

function drawLaneArrows(g) {
  const arrow = (x, y, ang, kind) => {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = 'rgba(236,240,246,.72)';
    g.beginPath();
    g.moveTo(20, 0); g.lineTo(2, -7); g.lineTo(2, -3);
    g.lineTo(-22, -3); g.lineTo(-22, 3); g.lineTo(2, 3); g.lineTo(2, 7);
    g.closePath(); g.fill();
    if (kind === 'L' || kind === 'R') {
      const s = kind === 'L' ? -1 : 1;
      g.beginPath();
      g.moveTo(-4, s * 18); g.lineTo(-4, s * 4); g.lineTo(-1, s * 4);
      g.lineTo(-8, s * -1.5); g.lineTo(-15, s * 4); g.lineTo(-12, s * 4); g.lineTo(-12, s * 18);
      g.closePath(); g.fill();
    }
    g.restore();
  };
  for (const d of DIRS) {
    arrow(pos(d, STOP + 46, OFF2).x, pos(d, STOP + 46, OFF2).y, TH[d], 'S');
    arrow(pos(d, STOP + 46, OFF1).x, pos(d, STOP + 46, OFF1).y, TH[d], 'LR'[d === 'N' || d === 'S' ? 0 : 1]);
  }
  /* turn-only lane marks in the median-side lane */
  for (const d of DIRS) {
    const q = pos(d, STOP + 108, OFF1);
    g.save(); g.translate(q.x, q.y); g.rotate(TH[d]);
    g.fillStyle = 'rgba(236,240,246,.5)';
    g.font = 'bold 26px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('L', 0, 0);
    g.restore();
  }
}

function buildEnv() {
  env = document.createElement('canvas');
  env.width = env.height = PX;
  const g = env.getContext('2d');
  g.save();
  g.scale(EK, EK); g.translate(ENV, ENV);       /* now drawing in world units */

  /* ground / city block base */
  g.fillStyle = '#191d23'; g.fillRect(-ENV, -ENV, ENV * 2, ENV * 2);

  /* pavement (the "plus" shape) — sidewalk colour */
  g.fillStyle = '#585e66';
  g.fillRect(-SIDE, -ENV, SIDE * 2, ENV * 2);
  g.fillRect(-ENV, -SIDE, ENV * 2, SIDE * 2);
  /* inner pavement shading so the kerb reads */
  g.fillStyle = '#666d75';
  g.fillRect(-SIDE, -ENV, SIDE * 2, ENV * 2);
  g.fillRect(-ENV, -SIDE, ENV * 2, SIDE * 2);

  /* road */
  g.fillStyle = '#33373d';
  g.fillRect(-KERB, -ENV, KERB * 2, ENV * 2);
  g.fillRect(-ENV, -KERB, ENV * 2, KERB * 2);
  /* very subtle asphalt variation */
  g.fillStyle = 'rgba(255,255,255,.012)';
  for (let i = 0; i < 260; i++) {
    const x = srange(-KERB, KERB), y = srange(-ENV, ENV);
    g.fillRect(x, y, srange(20, 90), srange(6, 26));
  }
  for (let i = 0; i < 260; i++) {
    const y = srange(-KERB, KERB), x = srange(-ENV, ENV);
    g.fillRect(x, y, srange(6, 26), srange(20, 90));
  }

  drawMarkings(g);

  /* rounded kerbs at the four corners of the junction */
  g.fillStyle = '#33373d';
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    g.beginPath();
    g.moveTo(sx * KERB, sy * KERB);
    g.arc(sx * KERB, sy * KERB, 15, 0, TAU);
    g.fill();
  }
  drawLaneArrows(g);

  /* ------- city blocks: buildings, shadowed, with a hint of height ------- */
  const blocks = [];
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const x0 = sx * (SIDE + 16), x1 = sx * (ENV - 40);
    const y0 = sy * (SIDE + 16), y1 = sy * (ENV - 40);
    const park = (sx > 0 && sy < 0);            /* NE quadrant becomes a park */
    for (let bx = Math.min(x0, x1); bx < Math.max(x0, x1); bx += 150) {
      for (let by = Math.min(y0, y1); by < Math.max(y0, y1); by += 150) {
        const w = srange(78, 128), h = srange(78, 128);
        if (park) { blocks.push({ x: bx + 20, y: by + 20, w, h, park: 1, t: srand() }); continue; }
        const shade = srange(0, 1);
        blocks.push({
          x: bx + srange(6, 26), y: by + srange(6, 26), w, h,
          c: shade < .3 ? '#2c3138' : shade < .62 ? '#242a32' : '#1e232a',
          top: shade > .55 ? '#333a44' : '#2a3038',
          t: srand(), hgt: srange(10, 30),
        });
      }
    }
  }
  /* building shadows first */
  for (const b of blocks) {
    if (b.park) continue;
    g.fillStyle = 'rgba(0,0,0,.34)';
    rr(g, b.x + 5, b.y + 6, b.w, b.h, 5); g.fill();
  }
  for (const b of blocks) {
    if (b.park) {
      g.fillStyle = '#243a2c'; rr(g, b.x, b.y, b.w, b.h, 10); g.fill();
      continue;
    }
    g.fillStyle = b.c; rr(g, b.x, b.y, b.w, b.h, 5); g.fill();
    g.fillStyle = b.top; rr(g, b.x + 4, b.y + 4, b.w - 8, b.h - 8, 4); g.fill();
    /* roof furniture */
    g.fillStyle = 'rgba(0,0,0,.28)';
    rr(g, b.x + b.w * .18, b.y + b.h * .28, b.w * .28, b.h * .22, 3); g.fill();
    g.fillStyle = 'rgba(255,255,255,.05)';
    rr(g, b.x + b.w * .56, b.y + b.h * .55, b.w * .24, b.h * .2, 3); g.fill();
    /* lit windows at night are added live, not baked in */
  }
  /* trees in the park + along the pavements */
  const tree = (x, y, r) => {
    g.fillStyle = 'rgba(0,0,0,.35)'; g.beginPath(); g.arc(x + 3, y + 4, r, 0, TAU); g.fill();
    g.fillStyle = '#2f5138'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
    g.fillStyle = '#3a6144'; g.beginPath(); g.arc(x - r * .2, y - r * .2, r * .68, 0, TAU); g.fill();
  };
  for (const b of blocks) if (b.park) {
    for (let i = 0; i < 7; i++)
      tree(b.x + srange(12, b.w - 12), b.y + srange(12, b.h - 12), srange(11, 19));
  }
  for (let i = 0; i < 90; i++) {
    const leg = (srand() * 4) | 0, along = srange(-ENV, ENV);
    const side = srand() < .5 ? -1 : 1;
    const lat = side * srange(84, 96);
    let x, y;
    if (leg === 0) { x = lat; y = along; }
    else if (leg === 1) { x = along; y = lat; }
    else if (leg === 2) { x = -lat; y = along; }
    else { x = along; y = -lat; }
    if (Math.abs(x) < SIDE && Math.abs(y) < 260) continue;   /* keep the junction clear */
    tree(x, y, srange(8, 13));
  }
  g.restore();
}

/* --------------------------------------------------------------- sprites */
function makeSprite(w, h, fn) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  fn(c.getContext('2d'), w, h); return c;
}
let sprHead, sprLamp, sprRed, sprBlue, sprAmber, sprSignal;

function buildSprites() {
  sprHead = makeSprite(256, 192, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, w, 0);
    grd.addColorStop(0, 'rgba(255,246,214,.55)');
    grd.addColorStop(.35, 'rgba(255,238,196,.22)');
    grd.addColorStop(1, 'rgba(255,232,180,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.moveTo(0, h / 2); g.lineTo(w * .18, h * .06); g.lineTo(w, 0);
    g.lineTo(w, h); g.lineTo(w * .18, h * .94); g.closePath(); g.fill();
    const c = g.createRadialGradient(0, h / 2, 0, 0, h / 2, h * .5);
    c.addColorStop(0, 'rgba(255,250,225,.85)'); c.addColorStop(1, 'rgba(255,240,200,0)');
    g.fillStyle = c; g.beginPath(); g.arc(0, h / 2, h * .5, 0, TAU); g.fill();
  });
  sprLamp = makeSprite(256, 256, (g, w, h) => {
    const c = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    c.addColorStop(0, 'rgba(255,226,164,.42)');
    c.addColorStop(.45, 'rgba(255,214,150,.16)');
    c.addColorStop(1, 'rgba(255,206,140,0)');
    g.fillStyle = c; g.fillRect(0, 0, w, h);
  });
  const dot = (col, mid, edge) => makeSprite(96, 96, (g, w, h) => {
    const c = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    c.addColorStop(0, 'rgba(255,255,255,.95)');
    c.addColorStop(.18, col);
    c.addColorStop(.42, mid);
    c.addColorStop(1, edge);
    g.fillStyle = c; g.fillRect(0, 0, w, h);
  });
  sprRed = dot('rgba(255,90,80,.9)', 'rgba(255,50,40,.45)', 'rgba(255,40,30,0)');
  sprBlue = dot('rgba(120,180,255,.95)', 'rgba(60,120,255,.5)', 'rgba(40,90,255,0)');
  sprAmber = dot('rgba(255,200,120,.9)', 'rgba(255,150,40,.45)', 'rgba(255,140,30,0)');
}

/* ------------------------------------------------------------------- draw */
function worldTransform() {
  ctx.setTransform(dpr * V.scale, 0, 0, dpr * V.scale,
    dpr * (VW / 2 - V.x * V.scale), dpr * (VH / 2 - V.y * V.scale));
}
function visibleWorld(pad) {
  const hw = VW / (2 * V.scale) + pad, hh = VH / (2 * V.scale) + pad;
  return { x0: V.x - hw, x1: V.x + hw, y0: V.y - hh, y1: V.y + hh };
}

function drawCarBody(c) {
  const L = c.len, W = c.wid, hl = L / 2, hw = W / 2;
  ctx.save();
  ctx.translate(c.x, c.y); ctx.rotate(c.th);
  /* shadow */
  ctx.fillStyle = 'rgba(0,0,0,.30)';
  rr(ctx, -hl + 3, -hw + 4, L, W, Math.min(7, hw)); ctx.fill();
  /* wheels */
  ctx.fillStyle = '#15171b';
  const wx = hl * .58, wy = hw + 1.5;
  rr(ctx, -wx - 7, -wy, 13, 5, 2); ctx.fill();
  rr(ctx, wx - 6, -wy, 13, 5, 2); ctx.fill();
  rr(ctx, -wx - 7, wy - 5, 13, 5, 2); ctx.fill();
  rr(ctx, wx - 6, wy - 5, 13, 5, 2); ctx.fill();
  /* body */
  let grd = c._g;
  if (!grd) {
    grd = ctx.createLinearGradient(0, -hw, 0, hw);
    grd.addColorStop(0, rgb(c.col, .68));
    grd.addColorStop(.16, rgb(c.col, 1.02));
    grd.addColorStop(.52, rgb(c.col, 1.16));
    grd.addColorStop(.86, rgb(c.col, .84));
    grd.addColorStop(1, rgb(c.col, .52));
    c._g = grd;
  }
  ctx.fillStyle = grd;
  rr(ctx, -hl, -hw, L, W, Math.min(c.emergency ? 6 : 7, hw * .95)); ctx.fill();
  /* cabin / windscreen */
  const cab = c.emergency ? .40 : .30;
  ctx.fillStyle = 'rgba(20,26,36,.72)';
  rr(ctx, -hl + L * .26, -hw + W * .17, L * cab, W * .66, 4); ctx.fill();
  ctx.fillStyle = 'rgba(28,36,50,.62)';
  rr(ctx, -hl + L * .58, -hw + W * .2, L * .17, W * .6, 3); ctx.fill();
  /* roof highlight */
  ctx.fillStyle = 'rgba(255,255,255,.11)';
  rr(ctx, -hl + L * .3, -hw + W * .4, L * .24, W * .2, 3); ctx.fill();
  /* long vehicles get a body seam */
  if (L > 66) {
    ctx.strokeStyle = 'rgba(0,0,0,.3)'; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(hl * .12, -hw + 1); ctx.lineTo(hl * .12, hw - 1); ctx.stroke();
  }
  if (c.emergency) {
    ctx.fillStyle = '#d8232a';
    rr(ctx, -hl + L * .10, -hw + 1.5, L * .34, W - 3, 3); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    rr(ctx, -hl + L * .30, -hw + 1.5, 6, W - 3, 2); ctx.fill();
    rr(ctx, -hl + L * .40, -hw + 1.5, 6, W - 3, 2); ctx.fill();
  }
  ctx.restore();
}

/* the light-based parts of a car, drawn in the additive pass */
function drawCarGlow(c, night, t) {
  const hl = c.len / 2, hw = c.wid / 2;
  const fx = Math.cos(c.th), fy = Math.sin(c.th);
  const rx = -fy, ry = fx;
  /* headlights switch on at dusk */
  const on = c.emergency ? 1 : (night > .06 ? night : 0);
  if (on > .02) {
    for (const s of [-1, 1]) {
      const ox = c.x + fx * (hl + 2) + rx * s * hw * .62;
      const oy = c.y + fy * (hl + 2) + ry * s * hw * .62;
      ctx.save();
      ctx.translate(ox, oy); ctx.rotate(c.th);
      ctx.globalAlpha = (c.emergency ? .62 : .46) * (0.35 + on * .65);
      ctx.drawImage(sprHead, -6, -(c.emergency ? 150 : 118) / 2, c.emergency ? 340 : 265, c.emergency ? 150 : 118);
      ctx.restore();
    }
    /* two pooled beams a little way in front */
    ctx.globalAlpha = .30 * (0.3 + on * .7);
    ctx.save();
    ctx.translate(c.x + fx * (hl + (c.emergency ? 150 : 110)), c.y + fy * (hl + (c.emergency ? 150 : 110)));
    ctx.rotate(c.th);
    ctx.drawImage(sprHead, -60, -(c.emergency ? 210 : 150) / 2, 150, c.emergency ? 210 : 150);
    ctx.restore();
  }
  /* tail lamps */
  const brake = c._brake;
  for (const s of [-1, 1]) {
    const ox = c.x - fx * (hl - 1) + rx * s * hw * .6;
    const oy = c.y - fy * (hl - 1) + ry * s * hw * .6;
    ctx.globalAlpha = (brake ? .95 : .55) * (0.45 + night * .55);
    const sz = brake ? 17 : 12;
    ctx.drawImage(sprRed, ox - sz / 2, oy - sz / 2, sz, sz);
  }
  /* emergency flashers */
  if (c.emergency) {
    const onb = (t * 3.6) % 1 < .5;
    const s2 = 30 + Math.sin(t * 24) * 4;
    const A = onb ? sprBlue : sprRed, B = onb ? sprRed : sprBlue;
    ctx.globalAlpha = .95;
    ctx.drawImage(A, c.x + fx * hl * .45 - s2 / 2 - rx * hw, c.y + fy * hl * .45 - s2 / 2 - ry * hw, s2, s2);
    ctx.drawImage(B, c.x + fx * hl * .45 - s2 / 2 + rx * hw, c.y + fy * hl * .45 - s2 / 2 + ry * hw, s2, s2);
  }
  ctx.globalAlpha = 1;
}
/* brake lamps are part of the solid pass so they read in daylight too */
function drawCarTail(c, night) {
  if (c.v > -1 && c._brakeLamp === false) return;
  const hl = c.len / 2, hw = c.wid / 2;
  const fx = Math.cos(c.th), fy = Math.sin(c.th), rx = -fy, ry = fx;
  if (c.v > 4 && !c._braking) return;
  ctx.fillStyle = '#8c1f22';
  for (const s of [-1, 1]) {
    const ox = c.x - fx * (hl - 1.6) + rx * s * hw * .62;
    const oy = c.y - fy * (hl - 1.6) + ry * s * hw * .62;
    ctx.save(); ctx.translate(ox, oy); ctx.rotate(c.th);
    rr(ctx, -2.6, -2.2, 5.2, 4.4, 1.6); ctx.fill();
    ctx.restore();
  }
}

function drawPed(p, wx, wy) {
  const s = p.scale;
  ctx.save();
  ctx.translate(wx, wy);
  ctx.fillStyle = 'rgba(0,0,0,.32)';
  ctx.beginPath(); ctx.ellipse(1.6 * s, 2.4 * s, 5.4 * s, 4 * s, 0, 0, TAU); ctx.fill();
  const sw = Math.sin(p.step) * 2.6 * s;
  /* legs */
  ctx.strokeStyle = rgb(p.pants, 1); ctx.lineWidth = 2.5 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(sw, 4.6 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-sw, 4.6 * s); ctx.stroke();
  /* torso */
  ctx.fillStyle = rgb(p.shirt, 1);
  ctx.beginPath(); ctx.ellipse(0, 0, 3.5 * s, 4.2 * s, 0, 0, TAU); ctx.fill();
  /* arms */
  ctx.strokeStyle = rgb(p.skin, 1); ctx.lineWidth = 2.1 * s;
  ctx.beginPath(); ctx.moveTo(-1 * s, -1 * s); ctx.lineTo(-sw * .9, 2.6 * s); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(1 * s, -1 * s); ctx.lineTo(sw * .9, 2.6 * s); ctx.stroke();
  /* head */
  ctx.fillStyle = rgb(p.skin, 1.04);
  ctx.beginPath(); ctx.arc(0, -3.6 * s, 2.6 * s, 0, TAU); ctx.fill();
  ctx.fillStyle = 'rgba(28,24,20,.6)';
  ctx.beginPath(); ctx.arc(0, -4.4 * s, 2.5 * s, Math.PI * 1.05, Math.PI * 1.95); ctx.fill();
  ctx.restore();
}

/* ------------------------------------------------ traffic signal furniture */
const signalPoles = [];
function initSignals() {
  for (const d of DIRS) {
    /* mast on the far right corner, arm reaching over the approach */
    const base = pos(d, -(HALF + 10), KERB + 8);          /* far side, right */
    const armIn = pos(d, -(HALF + 10), MEDIAN + 8);
    signalPoles.push({ d, x: base.x, y: base.y, ax: armIn.x, ay: armIn.y, th: TH[d] });
  }
}

/* one head on a mast arm: three round lenses plus a protected-left arrow */
function drawFace(bx, by, px, py, th, st, la, span) {
  ctx.save();
  ctx.translate(bx, by); ctx.rotate(th);
  ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(ctx, -span / 2 - 9, -11.5, span + 18, 23, 6); ctx.fill();
  ctx.fillStyle = '#191d24'; rr(ctx, -span / 2 - 10, -12.5, span + 20, 23, 6); ctx.fill();
  ctx.restore();
  const cols = ['#ff3b30', '#ffb020', '#2fdc7a'];
  const on = [st === 'red', st === 'amber', st === 'green'];
  for (let i = 0; i < 3; i++) {
    const off = (i - 1) * (span / 2 - 2);
    const lx = bx + px * off, ly = by + py * off;
    ctx.beginPath(); ctx.arc(lx, ly, 6.2, 0, TAU);
    ctx.fillStyle = on[i] ? cols[i] : 'rgba(255,255,255,.08)'; ctx.fill();
  }
  const lx = bx + px * (span / 2 + 14), ly = by + py * (span / 2 + 14);
  ctx.beginPath(); ctx.arc(lx, ly, 6.0, 0, TAU);
  ctx.fillStyle = la ? '#2fdc7a' : 'rgba(255,255,255,.07)'; ctx.fill();
  if (la) {
    ctx.save(); ctx.translate(lx, ly); ctx.rotate(th);
    ctx.strokeStyle = '#06210f'; ctx.lineWidth = 2.1; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(2.6, 3); ctx.lineTo(-2.4, 3);
    ctx.lineTo(-2.4, -2.6); ctx.lineTo(-4.4, -2.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-1.2, -5.2); ctx.lineTo(-4.6, -2.6);
    ctx.lineTo(-1.2, 0); ctx.stroke();
    ctx.restore();
  }
}

/* pedestrian signal heads at both ends of every crossing */
function drawPedFaces() {
  for (const side of DIRS) {
    const walk = pedWalk(sideAxis(side));
    const tleft = pedTimeLeft(sideAxis(side));
    const amber = !walk && tleft > 0 && tleft < 6;
    for (const s2 of [-1, 1]) {
      let x, y, th;
      if (side === 'N') { x = s2 * (KERB + 12); y = -CROSS_C - 5; th = 0; }
      else if (side === 'S') { x = s2 * (KERB + 12); y = CROSS_C + 5; th = Math.PI; }
      else if (side === 'E') { x = CROSS_C + 5; y = s2 * (KERB + 12); th = -Math.PI / 2; }
      else { x = -CROSS_C - 5; y = s2 * (KERB + 12); th = Math.PI / 2; }
      ctx.save(); ctx.translate(x, y); ctx.rotate(th);
      ctx.fillStyle = 'rgba(0,0,0,.45)'; rr(ctx, -7.6, -7.6, 15.2, 15.2, 3.6); ctx.fill();
      ctx.fillStyle = '#161a20'; rr(ctx, -7.2, -7.2, 14.4, 14.4, 3.2); ctx.fill();
      ctx.beginPath(); ctx.arc(0, 0, 4.6, 0, TAU);
      ctx.fillStyle = walk ? '#31e08a' : (amber ? '#ffb020' : '#ff4d45'); ctx.fill();
      if (walk) {
        ctx.strokeStyle = '#06210f'; ctx.lineWidth = 1.5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(-1.6, 2.6); ctx.lineTo(-0.4, 0.2); ctx.lineTo(0.9, 1.6); ctx.lineTo(1.7, -2.2);
        ctx.stroke();
        ctx.beginPath(); ctx.arc(-0.6, -3.2, 1.15, 0, TAU); ctx.fillStyle = '#06210f'; ctx.fill();
      } else {
        ctx.fillStyle = '#2a0806';
        rr(ctx, -2.2, -3.0, 4.4, 6.0, 2); ctx.fill();
      }
      ctx.restore();
    }
  }
}

function drawSignalBodies(t) {
  for (const s of signalPoles) {
    const d = s.d, st = lampFor(d), la = leftArrow(d);
    const th = s.th;
    const ux = Math.cos(th), uy = Math.sin(th);
    const px = -uy, py = ux;                     /* to the right of the approach */
    ctx.fillStyle = 'rgba(0,0,0,.4)';
    ctx.beginPath(); ctx.arc(s.x + 3, s.y + 4, 7.5, 0, TAU); ctx.fill();
    ctx.fillStyle = '#333940'; ctx.beginPath(); ctx.arc(s.x, s.y, 7, 0, TAU); ctx.fill();
    ctx.fillStyle = '#5a626c'; ctx.beginPath(); ctx.arc(s.x, s.y, 3.6, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#333940'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.ax, s.ay); ctx.stroke();
    /* one head for each of the two lanes of this approach */
    drawFace(s.ax + px * 22, s.ay + py * 22, px, py, th, st, la, 58);
    drawFace(s.ax - px * 20, s.ay - py * 20, px, py, th, st, la, 58);
  }
  drawPedFaces();
}

function drawSignalGlow() {
  for (const s of signalPoles) {
    const d = s.d, st = lampFor(d), la = leftArrow(d);
    const th = s.th, ux = Math.cos(th), uy = Math.sin(th);
    const px = -uy, py = ux;
    for (const k of [-1, 1]) {
      const bx = s.ax + px * 22 * k, by = s.ay + py * 22 * k, span = 58;
      for (let i = 0; i < 3; i++) {
        const lit = (i === 0 && st === 'red') || (i === 1 && st === 'amber') || (i === 2 && st === 'green');
        if (!lit) continue;
        const off = (i - 1) * (span / 2 - 2);
        const lx = bx + px * off, ly = by + py * off, sz = i === 1 ? 58 : 64;
        ctx.globalAlpha = .95;
        ctx.drawImage(i === 0 ? sprRed : i === 1 ? sprAmber : sprBlue, lx - sz / 2, ly - sz / 2, sz, sz);
      }
      if (la) {
        const lx = bx + px * (span / 2 + 14), ly = by + py * (span / 2 + 14), sz = 58;
        ctx.globalAlpha = .9; ctx.drawImage(sprBlue, lx - sz / 2, ly - sz / 2, sz, sz);
      }
    }
  }
  for (const side of DIRS) {
    const walk = pedWalk(sideAxis(side));
    const tleft = pedTimeLeft(sideAxis(side));
    const amber = !walk && tleft > 0 && tleft < 6;
    for (const s2 of [-1, 1]) {
      let x, y;
      if (side === 'N') { x = s2 * (KERB + 12); y = -CROSS_C - 5; }
      else if (side === 'S') { x = s2 * (KERB + 12); y = CROSS_C + 5; }
      else if (side === 'E') { x = CROSS_C + 5; y = s2 * (KERB + 12); }
      else { x = -CROSS_C - 5; y = s2 * (KERB + 12); }
      ctx.globalAlpha = .6; const sz = 34;
      ctx.drawImage(walk ? sprBlue : (amber ? sprAmber : sprRed), x - sz / 2, y - sz / 2, sz, sz);
    }
  }
  ctx.globalAlpha = 1;
}

/* ------------------------------------------------------------ street lamps */
const lamps = [];
function initLamps() {
  for (const d of [1, -1]) {
    for (let i = 0; i < 8; i++) {
      const t = 215 + i * 195;
      lamps.push({ x: 0, y: d * t, r: 1 });
      lamps.push({ x: d * t, y: 0, r: 1 });
      if (i % 2) lamps.push({ x: d * t, y: -86, r: .8 });
      else lamps.push({ x: -86, y: d * t, r: .8 });
    }
  }
}
function drawLampPosts(night) {
  const on = night > .25;
  for (const L of lamps) {
    ctx.fillStyle = 'rgba(0,0,0,.38)';
    ctx.beginPath(); ctx.arc(L.x + 2.5, L.y + 3.5, 5.6 * L.r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#3d434b';
    ctx.beginPath(); ctx.arc(L.x, L.y, 5.2 * L.r, 0, TAU); ctx.fill();
    ctx.fillStyle = on ? '#ffe9bd' : '#767d87';
    ctx.beginPath(); ctx.arc(L.x, L.y, 2.6 * L.r, 0, TAU); ctx.fill();
  }
}
function drawLampGlow(night) {
  if (night <= .02) return;
  for (const L of lamps) {
    const R = 270 * L.r;
    ctx.globalAlpha = night * .8 * L.r;
    ctx.drawImage(sprLamp, L.x - R / 2 - 30, L.y - R / 2 - 30, R, R);
  }
  ctx.globalAlpha = 1;
}

/* ================================================================ SIM LOOP */
const ROADX = 6000;
function stepSim(h) {
  S.time += h;
  if (!S.todFreeze) S.tod = (S.tod + h / DAY_LEN) % 1;
  updateSignals(h);
  /* spawning */
  S.spawnAcc += h * (S.density * 0.0135);         // vehicles per second of sim time
  while (S.spawnAcc >= 1) {
    S.spawnAcc -= 1;
    if (S.cars.length < 400) spawnCar();
  }
  updatePeds(h);
  updateCars(h);
  if (S.emerCool > 0) { S.emerCool -= h; if (S.emerCool <= 0) S.emerCool = 0; }
  /* rolling throughput window */
  const cut = S.time - 60;
  while (S.passTimes.length && S.passTimes[0] < cut) S.passTimes.shift();
  if (S.flash > 0) S.flash = Math.max(0, S.flash - h * 2.2);
  if (S.hitFlash > 0) S.hitFlash = Math.max(0, S.hitFlash - h * 3);
}

/* ================================================================== RENDER */
let vignette = null;
function buildVignette() {
  vignette = document.createElement('canvas');
  vignette.width = Math.max(2, Math.round(VW / 2)); vignette.height = Math.max(2, Math.round(VH / 2));
  const g = vignette.getContext('2d');
  const c = g.createRadialGradient(vignette.width / 2, vignette.height / 2, 0,
    vignette.width / 2, vignette.height / 2, Math.max(vignette.width, vignette.height) * .72);
  c.addColorStop(0, 'rgba(0,0,0,0)');
  c.addColorStop(.62, 'rgba(0,0,0,0)');
  c.addColorStop(1, 'rgba(0,0,0,.5)');
  g.fillStyle = c; g.fillRect(0, 0, vignette.width, vignette.height);
}

function render(t) {
  const night = nightFactor();
  worldTransform();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  /* ground + road bed extending well past the baked environment */
  const hw = VW / (2 * V.scale) + 80, hh = VH / (2 * V.scale) + 80;
  ctx.fillStyle = '#14171c';
  ctx.fillRect(V.x - hw, V.y - hh, hw * 2, hh * 2);
  ctx.fillStyle = '#33373d';
  ctx.fillRect(-KERB, -ROADX, KERB * 2, ROADX * 2);
  ctx.fillRect(-ROADX, -KERB, ROADX * 2, KERB * 2);
  ctx.fillStyle = '#585e66';
  ctx.fillRect(-SIDE, -ROADX, SIDE * 2, ROADX * 2);
  ctx.fillRect(-ROADX, -SIDE, ROADX * 2, SIDE * 2);
  ctx.drawImage(env, -ENV, -ENV, ENV * 2, ENV * 2);

  drawLampPosts(night);
  drawSignalBodies(t);

  const view = { x0: V.x - hw, x1: V.x + hw, y0: V.y - hh, y1: V.y + hh };
  const pad = 120;

  /* pedestrians */
  if (V.scale > .32) {
    for (const p of S.peds) {
      if (p.x < view.x0 - 30 || p.x > view.x1 + 30 || p.y < view.y0 - 30 || p.y > view.y1 + 30) continue;
      drawPed(p, p.x, p.y);
    }
  }
  /* vehicles */
  for (const c of S.cars) {
    if (c.x < view.x0 - pad || c.x > view.x1 + pad) continue;
    if (c.y < view.y0 - pad || c.y > view.y1 + pad) continue;
    drawCarBody(c);
  }

  /* ---- night fall ---- */
  if (night > .01) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.fillStyle = 'rgba(' + (52 + (1 - night) * 200).toFixed(0) + ',' +
      (62 + (1 - night) * 195).toFixed(0) + ',' +
      (96 + (1 - night) * 155).toFixed(0) + ',1)';
    ctx.fillRect(V.x - hw, V.y - hh, hw * 2, hh * 2);
    ctx.restore();
  }

  /* ---- artificial light ---- */
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  drawLampGlow(night);
  for (const c of S.cars) {
    if (c.x < view.x0 - pad || c.x > view.x1 + pad) continue;
    if (c.y < view.y0 - pad || c.y > view.y1 + pad) continue;
    drawCarGlow(c, night, t);
  }
  drawSignalGlow(t, night);
  ctx.restore();

  /* ---- screen-space finish ---- */
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (V.user) {
    /* nothing special — the vignette already frames the view */
  }
  ctx.drawImage(vignette, 0, 0, VW, VH);
  if (S.flash > .01) {
    ctx.fillStyle = 'rgba(255,90,90,' + (S.flash * .28).toFixed(3) + ')';
    ctx.fillRect(0, 0, VW, VH);
  }
}

/* =================================================================== UI */
const $ = id => document.getElementById(id);
const UI = {
  den: $('den'), denVal: $('denVal'), spd: $('spd'), spdVal: $('spdVal'),
  tod: $('tod'), todVal: $('todVal'), bPause: $('bPause'), bStep: $('bStep'),
  bDay: $('bDay'), bEmer: $('bEmer'), bReset: $('bReset'), panel: $('panel'),
  panelHd: $('panelHd'), cv: $('cv'),
  sPassed: $('sPassed'), sWait: $('sWait'), sRate: $('sRate'), sLive: $('sLive'),
  clock: $('clocktxt'), sunico: $('sunico'), sigNS: $('sigNS'), sigEW: $('sigEW'),
  q: { N: $('qN'), S: $('qS'), E: $('qE'), W: $('qW') },
  qb: { N: $('qbN'), S: $('qbS'), E: $('qbE'), W: $('qbW') },
  qr: { N: $('qrowN'), S: $('qrowS'), E: $('qrowE'), W: $('qrowW') },
};
function sliderFill(el) {
  const p = ((el.value - el.min) / (el.max - el.min)) * 100;
  el.style.setProperty('--p', p + '%');
}
UI.den.oninput = () => { S.density = +UI.den.value; UI.denVal.textContent = UI.den.value; sliderFill(UI.den); };
UI.spd.oninput = () => { S.scale = +UI.spd.value; UI.spdVal.textContent = S.scale.toFixed(1) + '×'; sliderFill(UI.spd); };
UI.tod.oninput = () => {
  S.tod = +UI.tod.value; S.todFreeze = true;
  UI.bDay.classList.remove('on'); UI.bDay.querySelector('span').textContent = 'Time frozen';
};
UI.bPause.onclick = () => setPaused(!S.paused);
UI.bStep.onclick = () => { S.paused = true; S.stepOnce = true; syncPause(); };
UI.bDay.onclick = () => {
  S.todFreeze = !S.todFreeze;
  UI.bDay.classList.toggle('on', S.todFreeze);
  UI.bDay.querySelector('span').textContent = S.todFreeze ? 'Time frozen' : 'Freeze time (day)';
  if (S.todFreeze) { UI.tod.value = S.tod; }
};
UI.bEmer.onclick = () => dispatchEmergency();
UI.bReset.onclick = () => {
  S.passed = 0; S.waitSum = 0; S.waitN = 0; S.passTimes.length = 0;
};
UI.panelHd.onclick = () => {
  UI.panel.classList.toggle('collapsed');
  UI.cv.textContent = UI.panel.classList.contains('collapsed') ? '▸' : '▾';
};
function setPaused(v) { S.paused = v; syncPause(); }
function syncPause() {
  UI.bPause.innerHTML = S.paused
    ? '▶ <span>Resume</span> <span class="key">Space</span>'
    : '❚❚ <span>Pause</span> <span class="key">Space</span>';
  UI.bPause.classList.toggle('on', S.paused);
}

document.addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); setPaused(!S.paused); }
  else if (e.key === 'e' || e.key === 'E') dispatchEmergency();
  else if (e.key === 'r' || e.key === 'R') UI.bReset.onclick();
});
window.addEventListener('blur', () => { setPaused(true); });

/* ---- camera ---- */
const pointers = new Map();
let dragBase = null, pinchBase = null;
cv.addEventListener('pointerdown', e => {
  cv.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1) {
    dragBase = { x: e.clientX, y: e.clientY, vx: V.x, vy: V.y };
    cv.classList.add('grabbing');
  } else if (pointers.size === 2) {
    const p = [...pointers.values()];
    pinchBase = { d: Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y), s: V.scale,
      mx: (p[0].x + p[1].x) / 2, my: (p[0].y + p[1].y) / 2, vx: V.x, vy: V.y };
    dragBase = null;
  }
});
cv.addEventListener('pointermove', e => {
  if (!pointers.has(e.pointerId)) return;
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pointers.size === 1 && dragBase) {
    const dx = e.clientX - dragBase.x, dy = e.clientY - dragBase.y;
    if (Math.abs(dx) + Math.abs(dy) > 2) V.user = true;
    V.x = dragBase.vx - dx / V.scale;
    V.y = dragBase.vy - dy / V.scale;
    clampCam();
  } else if (pointers.size === 2 && pinchBase) {
    const p = [...pointers.values()];
    const d = Math.hypot(p[0].x - p[1].x, p[0].y - p[1].y);
    const mx = (p[0].x + p[1].x) / 2, my = (p[0].y + p[1].y) / 2;
    const ns = clamp(pinchBase.s * (d / Math.max(1, pinchBase.d)), V.min, V.max);
    V.scale = ns; V.user = true;
    V.x = pinchBase.vx - (mx - pinchBase.mx) / ns;
    V.y = pinchBase.vy - (my - pinchBase.my) / ns;
    clampCam();
  }
});
function endPointer(e) {
  pointers.delete(e.pointerId);
  if (pointers.size === 0) { dragBase = null; cv.classList.remove('grabbing'); }
  if (pointers.size < 2) pinchBase = null;
}
cv.addEventListener('pointerup', endPointer);
cv.addEventListener('pointercancel', endPointer);
cv.addEventListener('wheel', e => {
  e.preventDefault();
  const f = Math.exp(-e.deltaY * 0.0014);
  const ns = clamp(V.scale * f, V.min, V.max);
  const wx = V.x + (e.clientX - VW / 2) / V.scale;
  const wy = V.y + (e.clientY - VH / 2) / V.scale;
  V.scale = ns; V.user = true;
  V.x = wx - (e.clientX - VW / 2) / ns;
  V.y = wy - (e.clientY - VH / 2) / ns;
  clampCam();
}, { passive: false });
cv.addEventListener('dblclick', () => { V.user = false; V.x = 0; V.y = 0; V.scale = V.base; });
function clampCam() {
  const lim = 1500;
  V.x = clamp(V.x, -lim, lim); V.y = clamp(V.y, -lim, lim);
}
let follow = false;
window.addEventListener('keydown', e => {
  if (e.key === 'f' || e.key === 'F') follow = !follow;
});

/* ---- statistics ---- */
let statAcc = 0;
function updateHud() {
  const q = S.queues;
  UI.sPassed.textContent = S.passed;
  const w = S.waitN ? S.waitSum / S.waitN : 0;
  UI.sWait.innerHTML = w.toFixed(1) + '<span class="u">s</span>';
  UI.sRate.innerHTML = S.passTimes.length + '<span class="u">/min</span>';
  UI.sLive.textContent = S.cars.length;
  const maxq = Math.max(5, q.N, q.S, q.E, q.W);
  for (const d of DIRS) {
    const n = q[d];
    UI.q[d].textContent = n;
    UI.qb[d].style.width = Math.min(100, (n / maxq) * 100) + '%';
    const r = UI.qr[d];
    r.classList.toggle('warn', n >= 5 && n < 11);
    r.classList.toggle('bad', n >= 11);
  }
  const hh = Math.floor(S.tod * 24), mm = Math.floor((S.tod * 24 % 1) * 60);
  UI.clock.textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm;
  const night = nightFactor() > .5;
  UI.sunico.className = night ? 'moon' : 'sun';
  const ph = PHASES[S.phase];
  const nm = S.allRedT > 0 ? 'ALL RED' : S.amberFor ? 'AMBER' : PHASE_NAME[S.phase];
  UI.sigNS.textContent = 'N–S: ' + (PAIR(S.phase[0]) === 'NS' && !S.amberFor && S.allRedT <= 0 ? (ph.serve === 'left' ? 'left arrow' : 'through') : 'stopped');
  UI.sigEW.textContent = 'E–W: ' + (PAIR(S.phase[0]) === 'EW' && !S.amberFor && S.allRedT <= 0 ? (ph.serve === 'left' ? 'left arrow' : 'through') : 'stopped');
  document.title = S.passed + ' cars · ' + nm;
  UI.bEmer.querySelector('span').textContent = S.emer ? 'Emergency en route' : 'Dispatch emergency vehicle';
  UI.bEmer.classList.toggle('on', !!S.emer);
}

/* ================================================================== BOOT */
function boot() {
  resize();
  buildSprites();
  buildEnv();
  initSignals();
  initLamps();
  buildVignette();
  sliderFill(UI.den); sliderFill(UI.spd); sliderFill(UI.tod);
  S.density = +UI.den.value; S.scale = +UI.spd.value; S.tod = +UI.tod.value;
  UI.denVal.textContent = UI.den.value;
  UI.spdVal.textContent = S.scale.toFixed(1) + '×';
  syncPause();
  /* pre-warm the streets so the junction is busy straight away */
  for (let i = 0; i < 70; i++) {
    const c = makeCar(pick(DIRS), Math.random() < .62 ? 'S' : Math.random() < .55 ? 'R' : 'L');
    c.s = rand(0, Math.min(2400, 2400 * i / 70 + 60));
    for (const o of S.cars) if (o.dir === c.dir && o.s > c.s - 60 && o.s < c.s + 60) c.s += 70;
    S.cars.push(c);
  }
  for (let i = 0; i < 14; i++) S.peds.push(makePed());
  last = performance.now();
  requestAnimationFrame(tick);
}

let last = 0;
function tick(now) {
  requestAnimationFrame(tick);
  let dt = (now - last) / 1000;
  last = now;
  if (!isFinite(dt) || dt <= 0) dt = 1 / 60;
  if (dt > 0.5) dt = 1 / 60;                         // tab was hidden

  let simDt;
  if (S.paused) simDt = S.stepOnce ? 1 / 60 : 0;
  else simDt = Math.min(dt * S.scale, 0.30);
  S.stepOnce = false;

  const H = 1 / 40;
  let rest = simDt, guard = 0;
  while (rest > 1e-6 && guard++ < 80) { const h = Math.min(rest, H); stepSim(h); rest -= h; }

  S.live = S.cars.length;
  if (follow && S.emer) { V.x = S.emer.x; V.y = S.emer.y; V.user = true; }

  const t = S.time;
  render(t);

  statAcc += dt;
  if (statAcc > 0.22) { statAcc = 0; updateHud(); }
}

boot();
