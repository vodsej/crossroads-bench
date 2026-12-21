/* ==========================================================================
   Busy Four-Way City Intersection — top-down traffic simulation
   Part 1 — world constants, geometry, route paths, static scene renderer
   ========================================================================== */
'use strict';

/* ---------------------------------------------------------------- helpers */
function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
function lerp(a, b, t) { return a + (b - a) * t; }
function makeRng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function mixHex(h1, h2, t) {
  const a = parseInt(h1.slice(1), 16), b = parseInt(h2.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, t));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, t));
  const bl = Math.round(lerp(a & 255, b & 255, t));
  return 'rgb(' + r + ',' + g + ',' + bl + ')';
}
function rr(g, x, y, w, h, r) {
  if (r > w * 0.5) r = w * 0.5;
  if (r > h * 0.5) r = h * 0.5;
  g.beginPath();
  g.moveTo(x + r, y);
  g.lineTo(x + w - r, y); g.arcTo(x + w, y, x + w, y + r, r);
  g.lineTo(x + w, y + h - r); g.arcTo(x + w, y + h, x + w - r, y + h, r);
  g.lineTo(x + r, y + h); g.arcTo(x, y + h, x, y + h - r, r);
  g.lineTo(x, y + r); g.arcTo(x, y, x + r, y, r);
  g.closePath();
}

/* ------------------------------------------------------------- world dims */
const CX = 600, CY = 600;          // intersection centre (world units)
const H = 88;                      // half-width of intersection square
const LANE_W = 44;                 // lane width
const OFF = [22, 66];              // lane centre offsets from road centre-line
const SW = 60;                     // sidewalk width
const XW = 34, XWG = 4;            // crosswalk width / gap to stop line
const STOP_OFF = H + XW + XWG;     // 126 – stop line distance from centre
const SPAWN_D = 1000;              // spawn / despawn distance from centre
const EDGE = H + SW;               // 148 – road + sidewalk half width

// 1 world unit = 0.1 m  →  100 u/s = 36 km/h
const U_PER_M = 10;

/* -------------------------------------------------------------- cell grid */
const GRID_O = 506.5, CELL = 11, GRID_N = 18;   // covers 506.5 … 704.5
function cellAt(x, y) {
  const c = ((x - GRID_O) / CELL) | 0, r = ((y - GRID_O) / CELL) | 0;
  if (c < 0 || c >= GRID_N || r < 0 || r >= GRID_N) return -1;
  return c * GRID_N + r;
}
function cellCentre(idx, out) {
  const c = (idx / GRID_N) | 0, r = idx % GRID_N;
  out.x = GRID_O + (c + 0.5) * CELL;
  out.y = GRID_O + (r + 0.5) * CELL;
  return out;
}

/* -------------------------------------------------------------- directions */
const DIR_N = 0, DIR_S = 1, DIR_E = 2, DIR_W = 3;
const DV = [
  { d: [0, -1], r: [1, 0] },   // North : travelling -y, right = +x
  { d: [0, 1], r: [-1, 0] },   // South : travelling +y, right = -x
  { d: [1, 0], r: [0, 1] },    // East  : travelling +x, right = +y
  { d: [-1, 0], r: [0, -1] }   // West  : travelling -x, right = -y
];
const DIR_LETTER = ['N', 'S', 'E', 'W'];
const DIR_TITLE = ['Northbound', 'Southbound', 'Eastbound', 'Westbound'];

const M_STRAIGHT = 0, M_LEFT = 1, M_RIGHT = 2;

/* -------------------------------------------------------------- crosswalks */
const XWALKS = [
  { id: 'S', x0: 512, y0: 688, x1: 688, y1: 722, vert: false },  // crosses N-S road, south side
  { id: 'N', x0: 512, y0: 478, x1: 688, y1: 512, vert: false },
  { id: 'E', x0: 688, y0: 512, x1: 722, y1: 688, vert: true },   // crosses E-W road, east side
  { id: 'W', x0: 478, y0: 512, x1: 512, y1: 688, vert: true }
];
const XW_BY_ID = {};
for (const x of XWALKS) XW_BY_ID[x.id] = x;

/* ----------------------------------------------------------- route paths */
function buildPath(dir, man, lane) {
  const dv = DV[dir], d = dv.d, r = dv.r;
  const o = OFF[lane];
  const sx = CX - d[0] * SPAWN_D + r[0] * o;
  const sy = CY - d[1] * SPAWN_D + r[1] * o;
  const pts = [{ x: sx, y: sy }];
  const ex = CX - d[0] * H + r[0] * o;         // where path enters intersection
  const ey = CY - d[1] * H + r[1] * o;
  let entryS = SPAWN_D - H, exitS;
  const xw = [];                                // crosswalks crossed (with entry distance)

  if (man === M_STRAIGHT) {
    pts.push({ x: CX + d[0] * SPAWN_D + r[0] * o, y: CY + d[1] * SPAWN_D + r[1] * o });
    exitS = SPAWN_D + H;
  } else {
    const d2 = man === M_LEFT ? [-r[0], -r[1]] : [r[0], r[1]];
    const r2 = [-d2[1], d2[0]];
    const R = man === M_LEFT ? H + o : H - o;
    const kR = man === M_LEFT ? (o - R) : (o + R);
    const ccx = CX - d[0] * H + r[0] * kR;
    const ccy = CY - d[1] * H + r[1] * kR;
    const a0 = Math.atan2(ey - ccy, ex - ccx);
    const sweep = man === M_LEFT ? -Math.PI / 2 : Math.PI / 2;
    pts.push({ x: ex, y: ey });
    const NSEG = 16;
    for (let i = 1; i <= NSEG; i++) {
      const a = a0 + sweep * (i / NSEG);
      pts.push({ x: ccx + R * Math.cos(a), y: ccy + R * Math.sin(a) });
    }
    pts.push({ x: CX + d2[0] * SPAWN_D + r2[0] * o, y: CY + d2[1] * SPAWN_D + r2[1] * o });
    exitS = entryS + Math.abs(sweep) * R;
  }

  /* arc-length table */
  const n = pts.length, cum = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const dx = pts[i].x - pts[i - 1].x, dy = pts[i].y - pts[i - 1].y;
    cum[i] = cum[i - 1] + Math.sqrt(dx * dx + dy * dy);
  }
  const len = cum[n - 1];

  /* cells occupied inside the intersection (reservation grid) */
  const cellList = [], cellSet = new Set(), cellS = [];
  for (let s = entryS - 6; s <= exitS + 6; s += 6) {
    const p = pathPointRaw(pts, cum, clamp(s, 0, len));
    const c = cellAt(p.x, p.y);
    if (c >= 0 && !cellSet.has(c)) { cellSet.add(c); cellList.push(c); cellS.push(s); }
  }

  /* crosswalk conflict zones, with the point at which the route runs through */
  for (const x of XWALKS) {
    let first = -1, last = -1;
    for (let s = Math.max(0, entryS - 40); s <= Math.min(len, exitS + 60); s += 6) {
      const p = pathPointRaw(pts, cum, s);
      if (p.x >= x.x0 && p.x <= x.x1 && p.y >= x.y0 && p.y <= x.y1) {
        if (first < 0) first = s;
        last = s;
      }
    }
    if (first >= 0) {
      const mid = (first + last) / 2;
      const m = pathPointRaw(pts, cum, mid);
      const rad = Math.min(44, 20 + (last - first) * 0.5);
      const zpts = [];
      for (let k = 0; k < 7; k++) {
        const qs = first + (last - first) * k / 6;
        const q = pathPointRaw(pts, cum, qs);
        zpts.push({ x: q.x, y: q.y, s: qs });
      }
      xw.push({ id: x.id, s: first, rect: x, cx: m.x, cy: m.y, r: rad, r2: rad * rad, pts: zpts });
    }
  }

  return {
    dir: dir, man: man, lane: lane,
    laneKey: DIR_LETTER[dir] + lane,
    pts: pts, cum: cum, len: len,
    entryS: entryS, exitS: exitS,
    cells: cellList, cellSet: cellSet, cellS: cellS,
    xwalks: xw,
    straight: man === M_STRAIGHT
  };
}

function pathPointRaw(pts, cum, s) {
  const n = pts.length;
  if (s <= 0) return { x: pts[0].x, y: pts[0].y };
  if (s >= cum[n - 1]) return { x: pts[n - 1].x, y: pts[n - 1].y };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] <= s) lo = m; else hi = m; }
  const t = (s - cum[lo]) / (cum[lo + 1] - cum[lo] || 1);
  return { x: pts[lo].x + (pts[lo + 1].x - pts[lo].x) * t, y: pts[lo].y + (pts[lo + 1].y - pts[lo].y) * t };
}

/* fast monotonic sampler – keeps a cached segment index on the entity */
function samplePath(path, s, ent) {
  const cum = path.cum, pts = path.pts, n = pts.length;
  if (s < 0) s = 0; else if (s > path.len) s = path.len;
  let i = ent._seg | 0;
  if (i > n - 2) i = n - 2; if (i < 0) i = 0;
  while (i < n - 2 && cum[i + 1] < s) i++;
  while (i > 0 && cum[i] > s) i--;
  ent._seg = i;
  const seg = cum[i + 1] - cum[i] || 1;
  const t = (s - cum[i]) / seg;
  const ax = pts[i].x, ay = pts[i].y, bx = pts[i + 1].x, by = pts[i + 1].y;
  ent.x = ax + (bx - ax) * t;
  ent.y = ay + (by - ay) * t;
  ent.ang = Math.atan2(by - ay, bx - ax);
}

/* ------------------------------------------------------- route path cache */
const PATHS = [];
for (let d = 0; d < 4; d++) {
  PATHS[d] = [];
  for (let m = 0; m < 3; m++) {
    PATHS[d][m] = [buildPath(d, m, 0), buildPath(d, m, 1)];
  }
}

/* ------------------------------------------------------------------------
   Only cells used by more than one approach lane can ever conflict, so those
   are the only ones a vehicle has to reserve.  Everything else is governed by
   ordinary car-following inside its own lane.
   ------------------------------------------------------------------------ */
const USED_ROUTES = [];      // lane 0 turns left, lane 1 goes straight or right
for (let d = 0; d < 4; d++) {
  USED_ROUTES.push([d, M_LEFT, 0], [d, M_STRAIGHT, 1], [d, M_RIGHT, 1]);
}
(function computeConflicts() {
  const users = new Map();
  for (const [d, m, l] of USED_ROUTES) {
    const p = PATHS[d][m][l];
    for (let i = 0; i < p.cells.length; i++) {
      const c = p.cells[i];
      let set = users.get(c);
      if (!set) { set = new Set(); users.set(c, set); }
      set.add(p.laneKey);
    }
  }
  for (const [d, m, l] of USED_ROUTES) {
    const p = PATHS[d][m][l];
    const claim = [];
    for (let i = 0; i < p.cells.length; i++) {
      if (users.get(p.cells[i]).size > 1) claim.push({ c: p.cells[i], s: p.cellS[i] });
    }
    p.claim = claim;
  }
  for (let d = 0; d < 4; d++) for (let m = 0; m < 3; m++) for (let l = 0; l < 2; l++) {
    if (!PATHS[d][m][l].claim) PATHS[d][m][l].claim = [];
  }
})();

/* ---------------------------------------------------- static city furniture */
const BUILDINGS = [];
const TREES = [];
const STREETLIGHTS = [];
(function layoutCity() {
  const rng = makeRng(9931);
  /* corner buildings – big slabs filling each quadrant */
  const corners = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  let bi = 0;
  for (const [sx, sy] of corners) {
    const x = sx > 0 ? CX + EDGE : CX - EDGE - 760;
    const y = sy > 0 ? CY + EDGE : CY - EDGE - 760;
    const b = { x: x, y: y, w: 760, h: 760, roof: [], hvac: [], tanks: [], tone: bi++ };
    const cols = 9, rows = 9;
    const cw = 760 / cols, ch = 760 / rows;
    for (let k = 0; k < 4; k++) {
      b.tanks.push({ x: x + 40 + rng() * 660, y: y + 40 + rng() * 660, r: 15 + rng() * 9 });
    }
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (rng() < 0.30) {
          b.roof.push({
            x: x + i * cw + cw * 0.16 + rng() * cw * 0.1,
            y: y + j * ch + ch * 0.16 + rng() * ch * 0.1,
            w: cw * 0.36, h: ch * 0.36,
            lit: rng() < 0.55
          });
        }
        if (rng() < 0.22) {
          b.hvac.push({
            x: x + i * cw + cw * 0.34, y: y + j * ch + ch * 0.34,
            w: cw * 0.3, h: ch * 0.26, r: rng()
          });
        }
      }
    }
    BUILDINGS.push(b);
  }
  /* trees along the sidewalks */
  const spots = [];
  for (const off of [-1, 1]) {
    for (const t of [0.30, 0.46, 0.62, 0.78]) {
      spots.push([CX + off * 118, CY - SPAWN_D * 0.5 + t * SPAWN_D * 1.0]);
      spots.push([CX - SPAWN_D * 0.5 + t * SPAWN_D * 1.0, CY + off * 118]);
    }
  }
  for (const [x, y] of spots) {
    if (Math.abs(x - CX) < EDGE + 8 && Math.abs(y - CY) < EDGE + 8) continue;
    if (Math.abs(x - CX) > 640 && Math.abs(y - CY) > 640) continue;
    TREES.push({ x: x, y: y, r: 13 + rng() * 5, s: rng() });
  }
  /* street lights: pole on the sidewalk, lamp arm reaching over the kerb */
  const arms = [];
  for (const y of [-880, -600, -320, 320, 600, 880]) {
    arms.push({ px: CX - EDGE - 26, py: CY + y, lx: CX - H - 6, ly: CY + y, dir: 0 });
    arms.push({ px: CX + EDGE + 26, py: CY + y, lx: CX + H + 6, ly: CY + y, dir: 1 });
  }
  for (const x of [-880, -600, -320, 320, 600, 880]) {
    arms.push({ px: CX + x, py: CY - EDGE - 26, lx: CX + x, ly: CY - H - 6, dir: 2 });
    arms.push({ px: CX + x, py: CY + EDGE + 26, lx: CX + x, ly: CY + H + 6, dir: 3 });
  }
  for (const a of arms) STREETLIGHTS.push(a);
})();

/* --------------------------------------------------------- colour palette */
function palette(f) {
  return {
    ground: mixHex('#23262e', '#0b0d11', f),
    block: mixHex('#31353f', '#101218', f),
    roof: mixHex('#3d4250', '#161922', f),
    roofTop: mixHex('#454b5b', '#1b1f2a', f),
    roofEdge: mixHex('#565d70', '#252a37', f),
    hvac: mixHex('#5d6474', '#232833', f),
    skylight: mixHex('#9dc3d4', '#ffd98a', f),
    walk: mixHex('#a5a49c', '#2b2e35', f),
    walkIn: mixHex('#b2b1a8', '#31343c', f),
    kerb: mixHex('#cdcac1', '#3a3d45', f),
    road: mixHex('#45484f', '#1a1c21', f),
    roadDark: mixHex('#3d4046', '#16181d', f),
    line: mixHex('#e6e3da', '#a9a79f', f),
    lineDim: mixHex('#b9b6ad', '#7c7a73', f),
    yellow: mixHex('#dcb446', '#b08f2f', f),
    cross: mixHex('#e2ded5', '#9c9a92', f),
    tree: mixHex('#3d6b39', '#132c17', f),
    treeTop: mixHex('#4d8347', '#193a1d', f),
    pole: mixHex('#3a3d44', '#1b1d22', f)
  };
}

/* -------------------------------------------------------- static renderer */
function renderStatic(g, f) {
  const C = palette(f);

  /* --- ground / blocks ------------------------------------------------- */
  g.fillStyle = C.ground;
  g.fillRect(-4000, -4000, 8000, 8000);

  /* --- sidewalk slabs (cross shape) ------------------------------------ */
  g.fillStyle = C.walk;
  g.fillRect(CX - EDGE, CY - 4000, EDGE * 2, 8000);
  g.fillRect(CX - 4000, CY - EDGE, 8000, EDGE * 2);

  /* --- roads ------------------------------------------------------------ */
  g.fillStyle = C.road;
  g.fillRect(CX - H, CY - 4000, H * 2, 8000);
  g.fillRect(CX - 4000, CY - H, 8000, H * 2);
  /* subtle asphalt banding */
  g.fillStyle = C.roadDark;
  g.globalAlpha = 0.5;
  for (let y = -1400; y < 1400; y += 90) {
    if (Math.abs(y) < 240) continue;
    g.fillRect(CX - H, CY + y, H * 2, 34);
  }
  for (let x = -1400; x < 1400; x += 90) {
    if (Math.abs(x) < 240) continue;
    g.fillRect(CX + x, CY - H, 34, H * 2);
  }
  g.globalAlpha = 1;

  /* --- kerbs along the road edge, cut at every crossing ------------------ */
  g.fillStyle = C.kerb;
  const kerbV = (x, y, h) => { g.fillRect(x, y, 9, h); };
  const kerbH = (x, y, w) => { g.fillRect(x, y, w, 9); };
  for (const sx of [-1, 1]) {
    const x = sx < 0 ? CX - H - 9 : CX + H;
    kerbV(x, CY - 4000, 4000 - H);
    kerbV(x, CY + H, 4000 - H);
  }
  for (const sy of [-1, 1]) {
    const y = sy < 0 ? CY - H - 9 : CY + H;
    kerbH(CX - 4000, y, 4000 - H);
    kerbH(CX + H, y, 4000 - H);
  }

  /* --- lane markings ---------------------------------------------------- */
  const solid = (x, y, w, h) => { g.fillRect(x, y, w, h); };
  const REACH = 1400;                  // how far the road paint runs
  const gapLo = STOP_OFF + 5;          // paint stops short of the crosswalks
  /* double yellow centre lines, broken through the junction */
  g.fillStyle = C.yellow;
  for (const off of [-2.6, 2.6]) {
    solid(CX + off - 1.4, CY - REACH, 2.8, REACH - gapLo);
    solid(CX + off - 1.4, CY + gapLo, 2.8, REACH - gapLo);
  }
  for (const off of [-2.6, 2.6]) {
    solid(CX - REACH, CY + off - 1.4, REACH - gapLo, 2.8);
    solid(CX + gapLo, CY + off - 1.4, REACH - gapLo, 2.8);
  }
  /* dashed white lane dividers */
  g.fillStyle = C.line;
  const dash = (x, y, w, h) => {
    const step = 52, dl = 26;
    if (w > h) { for (let s = x; s < x + w; s += step) g.fillRect(s, y, Math.min(dl, x + w - s), h); }
    else { for (let s = y; s < y + h; s += step) g.fillRect(x, s, w, Math.min(dl, y + h - s)); }
  };
  dash(CX + 42, CY - REACH, 4, REACH - gapLo);
  dash(CX + 42, CY + gapLo, 4, REACH - gapLo);
  dash(CX - 46, CY - REACH, 4, REACH - gapLo);
  dash(CX - 46, CY + gapLo, 4, REACH - gapLo);
  dash(CX - REACH, CY + 42, REACH - gapLo, 4);
  dash(CX + gapLo, CY + 42, REACH - gapLo, 4);
  dash(CX - REACH, CY - 46, REACH - gapLo, 4);
  dash(CX + gapLo, CY - 46, REACH - gapLo, 4);

  /* --- stop lines ------------------------------------------------------- */
  g.fillStyle = C.line;
  solid(CX, CY + STOP_OFF, H, 7);                 // northbound approach
  solid(CX - H, CY - STOP_OFF - 7, H, 7);         // southbound
  solid(CX - STOP_OFF - 7, CY, 7, H);             // eastbound
  solid(CX + STOP_OFF, CY - H, 7, H);             // westbound

  /* --- crosswalks ------------------------------------------------------- */
  g.fillStyle = C.cross;
  g.globalAlpha = 0.92;
  for (const s of XWALKS) {
    if (!s.vert) {
      for (let x = s.x0 + 5; x < s.x1 - 4; x += 26) {
        g.fillRect(x, s.y0 + 3, 14, s.y1 - s.y0 - 6);
      }
    } else {
      for (let y = s.y0 + 5; y < s.y1 - 4; y += 26) {
        g.fillRect(s.x0 + 3, y, s.x1 - s.x0 - 6, 14);
      }
    }
  }
  g.globalAlpha = 1;

  /* --- buildings -------------------------------------------------------- */
  for (const b of BUILDINGS) {
    /* pavement apron + parapet */
    g.fillStyle = C.walkIn;
    rr(g, b.x - 18, b.y - 18, b.w + 36, b.h + 36, 12); g.fill();
    g.fillStyle = C.roofEdge;
    rr(g, b.x - 6, b.y - 6, b.w + 12, b.h + 12, 9); g.fill();
    g.fillStyle = C.roof;
    rr(g, b.x, b.y, b.w, b.h, 7); g.fill();
    /* stepped setbacks */
    g.fillStyle = C.roofTop;
    rr(g, b.x + 34, b.y + 34, b.w - 68, b.h - 68, 6); g.fill();
    g.fillStyle = C.roof;
    rr(g, b.x + 96, b.y + 96, b.w - 192, b.h - 192, 5); g.fill();
    /* roof deck joints */
    g.strokeStyle = C.roofEdge;
    g.globalAlpha = 0.5; g.lineWidth = 2;
    g.beginPath();
    for (let x = b.x + 76; x < b.x + b.w - 40; x += 76) { g.moveTo(x, b.y + 40); g.lineTo(x, b.y + b.h - 40); }
    for (let y = b.y + 76; y < b.y + b.h - 40; y += 76) { g.moveTo(b.x + 40, y); g.lineTo(b.x + b.w - 40, y); }
    g.stroke();
    g.globalAlpha = 1;
    /* water tanks / plant */
    for (const t of b.tanks) {
      g.fillStyle = C.hvac;
      g.beginPath(); g.arc(t.x, t.y, t.r, 0, 6.2832); g.fill();
      g.fillStyle = C.roofTop;
      g.beginPath(); g.arc(t.x - t.r * 0.2, t.y - t.r * 0.2, t.r * 0.55, 0, 6.2832); g.fill();
    }
    for (const h of b.hvac) {
      g.fillStyle = C.roofEdge;
      rr(g, h.x + 3, h.y + 4, h.w, h.h, 3); g.fill();
      g.fillStyle = C.hvac;
      rr(g, h.x, h.y, h.w, h.h, 3); g.fill();
    }
    /* skylights / roof lights */
    for (const w of b.roof) {
      g.fillStyle = w.lit ? C.skylight : C.roofEdge;
      g.globalAlpha = w.lit ? 0.85 : 0.65;
      g.fillRect(w.x, w.y, w.w, w.h);
    }
    g.globalAlpha = 1;
  }

  /* --- trees ------------------------------------------------------------ */
  for (const t of TREES) {
    g.fillStyle = C.tree;
    g.beginPath(); g.arc(t.x, t.y, t.r, 0, 6.2832); g.fill();
    g.fillStyle = C.treeTop;
    g.beginPath(); g.arc(t.x - t.r * 0.25, t.y - t.r * 0.25, t.r * 0.62, 0, 6.2832); g.fill();
  }

  /* --- street light hardware -------------------------------------------- */
  for (const L of STREETLIGHTS) {
    g.strokeStyle = C.pole; g.lineWidth = 5; g.lineCap = 'round';
    g.beginPath(); g.moveTo(L.px, L.py); g.lineTo(L.lx, L.ly); g.stroke();
    g.fillStyle = C.pole;
    g.beginPath(); g.arc(L.px, L.py, 6, 0, 6.2832); g.fill();
    g.fillStyle = f > 0.5 ? '#ffe6ae' : '#8d9099';
    g.beginPath(); g.arc(L.lx, L.ly, 5, 0, 6.2832); g.fill();
  }

  /* --- traffic signal poles (hardware only, lamps drawn live) ----------- */
  g.fillStyle = C.pole;
  for (const p of SIGNAL_POLES) {
    g.beginPath(); g.arc(p.x, p.y, 7, 0, 6.2832); g.fill();
  }
}

/* poles sit on the far-right corner of each approach */
const SIGNAL_POLES = [
  { x: CX + EDGE + 12, y: CY + STOP_OFF + 4, dir: DIR_N },
  { x: CX - EDGE - 12, y: CY - STOP_OFF - 4, dir: DIR_S },
  { x: CX - STOP_OFF - 4, y: CY + EDGE + 12, dir: DIR_E },
  { x: CX + STOP_OFF + 4, y: CY - EDGE - 12, dir: DIR_W }
];

/* ------------------------------------------------------------- glow tiles */
function makeGlow(size, stops) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const st of stops) gr.addColorStop(st[0], st[1]);
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  return c;
}
let GLOW_HEAD = null, GLOW_TAIL = null, GLOW_STREET = null, GLOW_RED = null, GLOW_BLUE = null;
function buildGlows() {
  GLOW_HEAD = makeGlow(256, [[0, 'rgba(255,246,214,0.95)'], [0.18, 'rgba(255,238,180,0.55)'], [0.5, 'rgba(255,226,150,0.16)'], [1, 'rgba(255,220,140,0)']]);
  GLOW_TAIL = makeGlow(128, [[0, 'rgba(255,90,60,0.9)'], [0.25, 'rgba(255,60,40,0.45)'], [1, 'rgba(255,40,20,0)']]);
  GLOW_STREET = makeGlow(512, [[0, 'rgba(255,232,170,0.55)'], [0.22, 'rgba(255,224,150,0.30)'], [0.55, 'rgba(255,214,130,0.09)'], [1, 'rgba(255,200,110,0)']]);
  GLOW_RED = makeGlow(128, [[0, 'rgba(255,60,60,0.95)'], [0.3, 'rgba(255,40,40,0.5)'], [1, 'rgba(255,0,0,0)']]);
  GLOW_BLUE = makeGlow(128, [[0, 'rgba(120,170,255,0.95)'], [0.3, 'rgba(80,140,255,0.5)'], [1, 'rgba(20,60,255,0)']]);
}
