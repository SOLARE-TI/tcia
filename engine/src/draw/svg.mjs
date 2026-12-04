// Virtual SVG tree, colours, smooth curves and the flat cel shade. No DOM: every drawing is a {tag, attrs, children} tree.
// Every outline is a path of Bézier curves (D4 of the 0.2 spec): smoothPath for organic shapes, roundedPath for built
// ones, and continuous limbs as one tapered tube each. A part is its base fill, one flat shade and an ink outline.
import { clamp } from '../core.mjs';

export const INK = '#1F1D2B';

export function h(tag, attrs, children) {
  const at = attrs || {};
  if (at.stroke && at.stroke !== 'none') {
    if (!at['stroke-linejoin']) at['stroke-linejoin'] = 'round';
    if (!at['stroke-linecap']) at['stroke-linecap'] = 'round';
  }
  return { tag, attrs: at, children: children || [] };
}

// How far the flat shade goes from the base tone towards the palette's shade tone, 0..1 (0 = one fill per part, A87).
export const CEL_SHADE = 0.6;
// Widest the shade crescent gets, as a share of the larger side of its part's box (A87).
export const CEL_WIDTH = 0.2;
// Cardinal tangent scale of smoothPath: 0.5 is the Catmull-Rom spline.
export const CURVE_TENSION = 0.5;
let cel = CEL_SHADE;
// lx of the parts drawn without one (-1 while drawing something that will be shown mirrored)
let defLx = 1;

// draw with another shade strength (the tests draw with 0 to check that every part turns flat)
export function withCelShade(c, fn) {
  const old = cel;
  cel = c;
  try { return fn(); } finally { cel = old; }
}

// draw something that the scene shows mirrored (scale(-1,1)): its shade goes on the other side, so that on
// screen it still falls away from the light
export function withMirror(fn) {
  const old = defLx;
  defLx = -1;
  try { return fn(); } finally { defLx = old; }
}

// tone i of a palette triple (0 light, 1 base, 2 shade) as drawn: between the base and that tone, by CEL_SHADE
export function celTone(tones, i) {
  if (i === 1 || cel <= 0) return tones[1];
  return mix(tones[1], tones[i], cel);
}

// A keyed group: the DOM layer keeps a handle to it and animates its attributes every frame.
export function kg(key, attrs, children) {
  const n = h('g', attrs, children);
  n.k = key;
  return n;
}

export function num(n) {
  const r = Math.round(n * 10) / 10;
  return (Object.is(r, -0) ? 0 : r).toString();
}

export function pts(arr) {
  let s = '';
  for (let i = 0; i < arr.length; i++) s += (i ? ' ' : '') + num(arr[i][0]) + ',' + num(arr[i][1]);
  return s;
}

// ---------- colors ----------

export function hexRgb(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}

export function rgbHex(c) {
  let s = '#';
  for (let i = 0; i < 3; i++) s += clamp(Math.round(c[i]), 0, 255).toString(16).padStart(2, '0');
  return s.toUpperCase();
}

export function mix(a, b, t) {
  const x = hexRgb(a);
  const y = hexRgb(b);
  return rgbHex([x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t]);
}

// c' = round(c + (tint - c) * strength), per channel (D13.2)
export function tint(color, light) {
  if (!light || !light.tint || !light.tint.strength) return color;
  return mix(color, light.tint.color, light.tint.strength);
}

export function tintTones(tones, light) { return tones.map((c) => tint(c, light)); }

// Colour context: light plus whether the drawing sits on the far layer (then it fades into sky[2]).
export function paint(tones, cx) {
  let t = tintTones(tones, cx && cx.light);
  if (cx && cx.far) t = t.map((c) => mix(c, cx.light.sky[2], cx.farFade));
  return t;
}

// ---------- point lists ----------

// n points on an ellipse (knots for smooth shapes)
export function ngon(cx, cy, rx, ry, n, rot) {
  const out = [];
  const r0 = rot === undefined || rot === null ? -Math.PI / 2 : rot;
  for (let i = 0; i < n; i++) {
    const a = r0 + (i * 2 * Math.PI) / n;
    out.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return out;
}

export function rect(x, y, w, hh) { return [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]]; }

// knots of a polygon with round corners (each corner becomes steps+1 points on a curve of radius r), to pass
// to smoothPath: the shape keeps its corners' places, without a vertex to see
export function roundPoly(poly, r, steps) {
  const n = poly.length;
  const st = steps || 2;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p = poly[i];
    const a = poly[(i + n - 1) % n];
    const b = poly[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1;
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const rr = Math.min(Array.isArray(r) ? r[i] : r, la * 0.45, lb * 0.45);
    const p0 = [p[0] + ((a[0] - p[0]) / la) * rr, p[1] + ((a[1] - p[1]) / la) * rr];
    const p1 = [p[0] + ((b[0] - p[0]) / lb) * rr, p[1] + ((b[1] - p[1]) / lb) * rr];
    for (let k = 0; k <= st; k++) {
      const t = k / st;
      out.push([(1 - t) * (1 - t) * p0[0] + 2 * (1 - t) * t * p[0] + t * t * p1[0], (1 - t) * (1 - t) * p0[1] + 2 * (1 - t) * t * p[1] + t * t * p1[1]]);
    }
  }
  return out;
}

export function shift(poly, dx, dy) { return poly.map((p) => [p[0] + dx, p[1] + dy]); }
export function scalePts(poly, sx, sy, ox, oy) {
  ox = ox || 0; oy = oy || 0;
  return poly.map((p) => [ox + (p[0] - ox) * sx, oy + (p[1] - oy) * sy]);
}
export function mirrorX(poly) { return poly.map((p) => [-p[0], p[1]]).reverse(); }
export function rotPts(poly, deg, ox, oy) {
  const a = (deg * Math.PI) / 180;
  const c = Math.cos(a);
  const s = Math.sin(a);
  ox = ox || 0; oy = oy || 0;
  return poly.map((p) => [ox + (p[0] - ox) * c - (p[1] - oy) * s, oy + (p[0] - ox) * s + (p[1] - oy) * c]);
}

export function centroid(poly) {
  let x = 0;
  let y = 0;
  for (const p of poly) { x += p[0]; y += p[1]; }
  return [x / poly.length, y / poly.length];
}

export function bbox(poly) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  for (const p of poly) {
    if (p[0] < x0) x0 = p[0];
    if (p[1] < y0) y0 = p[1];
    if (p[0] > x1) x1 = p[0];
    if (p[1] > y1) y1 = p[1];
  }
  return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 };
}

// keep the part of a polygon where nx*x + ny*y <= d (Sutherland–Hodgman, one plane); cut gets the indexes of
// the points made on the cutting line (corners to keep sharp when the result is smoothed)
export function clipHalf(poly, nx, ny, d, cut) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const da = nx * a[0] + ny * a[1] - d;
    const db = nx * b[0] + ny * b[1] - d;
    if (da <= 0) out.push(a);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      if (cut) cut.push(out.length);
      out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  return out;
}

// ---------- curves ----------
// A path is a list of commands in absolute coordinates: ['M', x, y], ['L', x, y], ['Q', x1, y1, x, y],
// ['C', x1, y1, x2, y2, x, y] and ['Z']. Only M, L, Q, C and Z are ever written (never arcs, D13.2).

export function cmdsD(cmds) {
  let s = '';
  for (const c of cmds) {
    s += c[0];
    for (let i = 1; i < c.length; i += 2) s += (i > 1 ? ' ' : '') + num(c[i]) + ',' + num(c[i + 1]);
  }
  return s;
}

function isCmds(s) { return Array.isArray(s) && Array.isArray(s[0]) && typeof s[0][0] === 'string'; }

function capLen(v, max) {
  const l = Math.hypot(v[0], v[1]);
  return l > max && l > 0 ? [(v[0] * max) / l, (v[1] * max) / l] : v;
}

// Catmull-Rom (cardinal) spline through the points, as cubic Béziers. sharp: indexes that stay corners.
export function smoothCmds(P, closed, tension, sharp) {
  const n = P.length;
  const out = [['M', P[0][0], P[0][1]]];
  if (n < 2) return out;
  const k = (tension === undefined || tension === null ? CURVE_TENSION : tension) / 3;
  const sh = sharp && sharp.length ? sharp : null;
  const at = (i) => P[closed ? (i + n) % n : clamp(i, 0, n - 1)];
  // the tangent handle at knot i, or null at a corner or at an open end
  const tan = (i) => {
    const j = closed ? (i + n) % n : i;
    if ((!closed && (j === 0 || j === n - 1)) || (sh && sh.indexOf(j) >= 0)) return null;
    const a = at(i - 1);
    const b = at(i + 1);
    return [(b[0] - a[0]) * k, (b[1] - a[1]) * k];
  };
  const segs = closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const p0 = at(i);
    const p1 = at(i + 1);
    const dx = p1[0] - p0[0];
    const dy = p1[1] - p0[1];
    const L = Math.hypot(dx, dy);
    let t0 = tan(i);
    let t1 = tan(i + 1);
    if (!t0 && !t1) { out.push(['L', p1[0], p1[1]]); continue; }
    // at a corner or an open end the curve leaves straight towards the next knot
    if (!t0) t0 = [dx * 2 * k, dy * 2 * k];
    if (!t1) t1 = [dx * 2 * k, dy * 2 * k];
    t0 = capLen(t0, L * 0.5);
    t1 = capLen(t1, L * 0.5);
    out.push(['C', p0[0] + t0[0], p0[1] + t0[1], p1[0] - t1[0], p1[1] - t1[1], p1[0], p1[1]]);
  }
  if (closed) out.push(['Z']);
  return out;
}

// the d of a smooth path through the points (D4): { closed, tension, sharp }
export function smoothPath(points, opts) {
  const o = opts || {};
  return cmdsD(smoothCmds(points, !!o.closed, o.tension, o.sharp));
}

// straight sides with every corner rounded by a quadratic of radius r (a number or one per corner)
export function roundedCmds(P, r) {
  const n = P.length;
  const ins = [];
  const outs = [];
  for (let i = 0; i < n; i++) {
    const p = P[i];
    const a = P[(i + n - 1) % n];
    const b = P[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1;
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const rr = Math.max(0.5, Math.min(Array.isArray(r) ? r[i] : r, la * 0.5, lb * 0.5));
    ins.push([p[0] + ((a[0] - p[0]) / la) * rr, p[1] + ((a[1] - p[1]) / la) * rr]);
    outs.push([p[0] + ((b[0] - p[0]) / lb) * rr, p[1] + ((b[1] - p[1]) / lb) * rr]);
  }
  const out = [['M', outs[0][0], outs[0][1]]];
  for (let s = 1; s <= n; s++) {
    const i = s % n;
    out.push(['L', ins[i][0], ins[i][1]], ['Q', P[i][0], P[i][1], outs[i][0], outs[i][1]]);
  }
  out.push(['Z']);
  return out;
}

export function roundedPath(points, r) { return cmdsD(roundedCmds(points, r)); }

// an ellipse as four cubic Béziers
export function ellipseCmds(cx, cy, rx, ry) {
  const K = 0.5523;
  return [['M', cx, cy - ry], ['C', cx + K * rx, cy - ry, cx + rx, cy - K * ry, cx + rx, cy], ['C', cx + rx, cy + K * ry, cx + K * rx, cy + ry, cx, cy + ry],
    ['C', cx - K * rx, cy + ry, cx - rx, cy + K * ry, cx - rx, cy], ['C', cx - rx, cy - K * ry, cx - K * rx, cy - ry, cx, cy - ry], ['Z']];
}

export function ellipsePath(cx, cy, rx, ry) { return cmdsD(ellipseCmds(cx, cy, rx, ry)); }

// a shape as given to part(): commands as they are, or points smoothed (o.round: rounded corners instead)
export function shapeCmds(shape, o) {
  if (isCmds(shape)) return shape;
  if (o && o.round !== undefined) return roundedCmds(shape, o.round);
  return smoothCmds(shape, true, o && o.tension, o && o.sharp);
}

function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}
function bezD(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return 3 * u * u * (p1 - p0) + 6 * u * t * (p2 - p1) + 3 * t * t * (p3 - p2);
}

// points along a closed path with their outward normals (curves sampled, long lines split): shading and clipping
export function ringOf(cmds) {
  const P = [];
  const T = [];
  let cur = [0, 0];
  let start = [0, 0];
  const line = (a, b) => {
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const l = Math.hypot(dx, dy);
    if (l < 0.01) return;
    const m = Math.max(1, Math.ceil(l / 14));
    for (let i = 0; i < m; i++) { P.push([a[0] + (dx * i) / m, a[1] + (dy * i) / m]); T.push([dx, dy]); }
  };
  for (const c of cmds) {
    if (c[0] === 'M') { cur = [c[1], c[2]]; start = cur; } else if (c[0] === 'L') { line(cur, [c[1], c[2]]); cur = [c[1], c[2]]; } else if (c[0] === 'Z') { line(cur, start); cur = start; } else {
      const q = c[0] === 'Q';
      const x1 = q ? cur[0] + ((c[1] - cur[0]) * 2) / 3 : c[1];
      const y1 = q ? cur[1] + ((c[2] - cur[1]) * 2) / 3 : c[2];
      const x3 = q ? c[3] : c[5];
      const y3 = q ? c[4] : c[6];
      const x2 = q ? x3 + ((c[1] - x3) * 2) / 3 : c[3];
      const y2 = q ? y3 + ((c[2] - y3) * 2) / 3 : c[4];
      const m = Math.max(2, Math.min(6, Math.ceil((Math.abs(x3 - cur[0]) + Math.abs(y3 - cur[1])) / 10)));
      for (let i = 0; i < m; i++) {
        const t = i / m;
        P.push([bez(cur[0], x1, x2, x3, t), bez(cur[1], y1, y2, y3, t)]);
        let tx = bezD(cur[0], x1, x2, x3, t);
        let ty = bezD(cur[1], y1, y2, y3, t);
        if (Math.abs(tx) + Math.abs(ty) < 1e-6) { tx = x3 - cur[0]; ty = y3 - cur[1]; }
        T.push([tx, ty]);
      }
      cur = [x3, y3];
    }
  }
  let area = 0;
  for (let i = 0; i < P.length; i++) { const a = P[i]; const b = P[(i + 1) % P.length]; area += a[0] * b[1] - b[0] * a[1]; }
  const s = area > 0 ? 1 : -1;
  const N = T.map((t) => { const l = Math.hypot(t[0], t[1]) || 1; return [(s * t[1]) / l, (-s * t[0]) / l]; });
  return { p: P, n: N };
}

// A point faces the shade when its outward normal points away from the light by more than this.
const SHADE_FACING = 0.15;

// how much an outward normal faces away from the light (up and to the left; lx = -1 when mirrored)
function away(nx, ny, lx) { return nx * 0.6 * (lx === -1 ? -1 : 1) + ny * 0.8; }

// a strip along the edge points P (in order): the points themselves and, coming back, the same points moved
// inwards by up to depth (none at both ends): towards their anchor A[i] when there are anchors, otherwise
// against their normal N[i], leaning away from the shade
// how far a ray from p along the unit direction (dx, dy) runs inside the closed outline R before leaving it
function rayIn(R, p, dx, dy) {
  let best = Infinity;
  for (let i = 0; i < R.length; i++) {
    const a = R[i];
    const b = R[(i + 1) % R.length];
    const ex = b[0] - a[0];
    const ey = b[1] - a[1];
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-9) continue;
    const wx = a[0] - p[0];
    const wy = a[1] - p[1];
    const t = (wx * ey - wy * ex) / den;
    const u = (wx * dy - wy * dx) / den;
    if (t > 0.75 && u >= 0 && u <= 1 && t < best) best = t;
  }
  return best;
}

function stripCmds(P, N, A, lx, depth, peak, R) {
  const n = P.length;
  const pk = peak === undefined ? 0.5 : peak;
  if (n < 3) return null;
  const us = [0];
  let acc = 0;
  for (let j = 1; j < n; j++) { acc += Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]); us.push(acc); }
  if (acc < depth * 2) return null;
  const sx = lx === -1 ? -0.6 : 0.6;
  // with anchors, the depth follows the width of the tube there (its taper)
  let amax = 0;
  if (A) for (let j = 0; j < n; j++) amax = Math.max(amax, Math.hypot(A[j][0] - P[j][0], A[j][1] - P[j][1]));
  const back = [P[n - 1]];
  for (let j = n - 2; j >= 1; j--) {
    const u = us[j] / acc;
    const dd = depth * Math.pow(Math.sin(Math.PI * (u < pk ? (0.5 * u) / pk : 0.5 + (0.5 * (u - pk)) / (1 - pk))), 0.7);
    let dx;
    let dy;
    if (A) {
      dx = A[j][0] - P[j][0];
      dy = A[j][1] - P[j][1];
      const l = Math.hypot(dx, dy) || 1;
      const m = Math.min((dd * l) / (amax || 1), l * 0.8) / l;
      back.push([P[j][0] + dx * m, P[j][1] + dy * m]);
      continue;
    }
    dx = -N[j][0] - sx * 0.7;
    dy = -N[j][1] - 0.8 * 0.7;
    const l = Math.hypot(dx, dy) || 1;
    // never deeper than 0.45 of the shape's thickness there
    const m = R ? Math.min(dd, 0.45 * rayIn(R, P[j], dx / l, dy / l)) : dd;
    back.push([P[j][0] + (dx * m) / l, P[j][1] + (dy * m) / l]);
  }
  back.push(P[0]);
  return smoothCmds(P, false).concat(smoothCmds(back, false).slice(1), [['Z']]);
}

// area centroid of a closed outline: [x, y, area]
function polyCentroid(P) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    const q = P[(i + 1) % P.length];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-9) return null;
  return [cx / (3 * a), cy / (3 * a), Math.abs(a) / 2];
}

// A shade must read as away from the light: the centroid of its crescents lies on the far side of the part's
// centroid (A87). The pieces of a shade that does not are not drawn.
function awayFrom(pieces, c, lx) {
  if (!c) return false;
  let a = 0;
  let x = 0;
  let y = 0;
  for (const cm of pieces) {
    const q = polyCentroid(ringOf(cm).p);
    if (!q) continue;
    a += q[2];
    x += q[0] * q[2];
    y += q[1] * q[2];
  }
  if (!a) return false;
  return away(x / a - c[0], y / a - c[1], lx) > 0.5;
}

// The flat shade (D4): a crescent along the stretch of the outline that faces away from the light the most
// (the run of points facing the shade with the largest sum of facing × length), depth wide at most where the
// edge faces away the most, never deeper than about half the shape there, and thinning to nothing at both
// ends. A wavy edge (hair locks, cloud bumps) gets one crescent under each wave nearly as long as the first,
// all in the same path.
function crescent(ring, lx, depth) {
  const P = ring.p;
  const N = ring.n;
  const n = P.length;
  if (n < 4 || !(depth > 0.8)) return null;
  const f = [];
  let lit = -1;
  for (let i = 0; i < n; i++) { f.push(away(N[i][0], N[i][1], lx)); if (lit < 0 && f[i] <= SHADE_FACING) lit = i; }
  if (lit < 0) return null;
  const runs = [];
  let cur = null;
  let curW = 0;
  for (let s = 1; s <= n; s++) {
    const i = (lit + s) % n;
    if (f[i] > SHADE_FACING) {
      if (cur) { const q = P[cur[cur.length - 1]]; curW += Math.hypot(P[i][0] - q[0], P[i][1] - q[1]) * f[i]; cur.push(i); } else { cur = [i]; curW = 0; }
    } else if (cur) {
      runs.push({ idx: cur, w: curW });
      cur = null;
    }
  }
  let bestW = 0;
  for (const r of runs) bestW = Math.max(bestW, r.w);
  const strip = (best) => {
    // widest where the edge faces away from the light the most (the middle of that stretch)
    let top = -Infinity;
    for (const i of best) top = Math.max(top, f[i]);
    let acc = 0;
    let first = -1;
    let last = 0;
    for (let k = 0; k < best.length; k++) {
      if (k) acc += Math.hypot(P[best[k]][0] - P[best[k - 1]][0], P[best[k]][1] - P[best[k - 1]][1]);
      if (f[best[k]] >= top - 0.02) { if (first < 0) first = acc; last = acc; }
    }
    return stripCmds(best.map((i) => P[i]), best.map((i) => N[i]), null, lx, depth, clamp(acc ? (first + last) / 2 / acc : 0.5, 0.3, 0.7), P);
  };
  // the stretch that faces away the most and those nearly as long (a wavy edge shades under each wave);
  // failing that, each stretch alone, the longest first
  const big = runs.filter((x) => x.idx.length >= 3 && x.w >= 0.35 * bestW).sort((x, y) => y.w - x.w).slice(0, 3);
  const made = big.map((r) => strip(r.idx));
  const c = polyCentroid(P);
  const tries = [made.filter(Boolean)].concat(made.filter(Boolean).map((m) => [m]));
  for (const t of tries) if (t.length && awayFrom(t, c, lx)) return t.map(cmdsD).join('');
  return null;
}

// ---------- parts ----------

// one shape of a part: base fill (the silhouette), its flat shade, then the ink outline (D4, A87)
function drawShape(kids, cmds, tones, o) {
  const d = cmdsD(cmds);
  const base = h('path', { d, fill: o.flat ? celTone(tones, o.flatTone === undefined ? 1 : o.flatTone) : tones[1] });
  base.silhouette = true;
  base.tones = tones;
  kids.push(base);
  if (!o.flat && cel > 0) {
    const ring = ringOf(cmds);
    const bb = bbox(ring.p);
    const depth = o.depth !== undefined ? o.depth : Math.min(CEL_WIDTH * Math.max(bb.w, bb.h), 0.38 * Math.min(bb.w, bb.h));
    const cd = crescent(ring, o.lx === undefined ? defLx : o.lx, depth);
    if (cd) {
      const s = h('path', { d: cd, fill: celTone(tones, 2) });
      s.shade = true;
      kids.push(s);
    }
  }
  if (o.outline !== false) kids.push(h('path', { d, fill: 'none', stroke: o.ink || INK, 'stroke-width': num(o.sw || 4) }));
}

// One drawable part (D4): a closed shape (points, smoothed; or commands) with its fill, shade and outline.
// opts: lx (-1 when mirrored), sw (ink width), flat (one fill, tone flatTone), outline false, round (rounded
// corners instead of a smooth curve), sharp, depth (widest shade), k (key), transform.
export function part(name, shape, tones, opts) {
  const o = opts || {};
  const kids = [];
  drawShape(kids, shapeCmds(shape, o), tones, o);
  const attrs = { 'data-part': name };
  if (o.transform) attrs.transform = o.transform;
  const g = h('g', attrs, kids);
  if (o.k) g.k = o.k;
  return g;
}

// A part made of several shapes that share the same tones (each with its own shade and outline).
export function multiPart(name, shapes, tones, opts) {
  const o = opts || {};
  const kids = [];
  for (const s of shapes) drawShape(kids, shapeCmds(s, o), tones, o);
  const attrs = { 'data-part': name };
  if (o.transform) attrs.transform = o.transform;
  const g = h('g', attrs, kids);
  if (o.k) g.k = o.k;
  return g;
}

// Flat shape with no ink outline (marks, glints, bands)
export function flat(shape, color, extra) {
  return h('path', Object.assign({ d: cmdsD(shapeCmds(shape, extra && extra.round !== undefined ? { round: extra.round } : null)), fill: color }, extra && extra.round !== undefined ? {} : (extra || {})));
}

// An ink stroke: straight between two points, a smooth curve through more (sharp: indexes kept as corners).
export function inkLine(points, width, color, sharp) {
  const d = points.length > 2 ? cmdsD(smoothCmds(points, false, null, sharp)) : 'M' + pts(points.slice(0, 1)) + 'L' + pts(points.slice(1));
  return h('path', { d, fill: 'none', stroke: color || INK, 'stroke-width': num(width || 4), 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });
}

// ---------- tubes and continuous limbs ----------

// where segments p1-p2 and p3-p4 cross (strictly inside both), or null
function crossAt(p1, p2, p3, p4) {
  const d1x = p2[0] - p1[0];
  const d1y = p2[1] - p1[1];
  const d2x = p4[0] - p3[0];
  const d2y = p4[1] - p3[1];
  const den = d1x * d2y - d1y * d2x;
  if (Math.abs(den) < 1e-9) return null;
  const t = ((p3[0] - p1[0]) * d2y - (p3[1] - p1[1]) * d2x) / den;
  const u = ((p3[0] - p1[0]) * d1y - (p3[1] - p1[1]) * d1x) / den;
  if (t <= 1e-6 || t >= 1 - 1e-6 || u <= 1e-6 || u >= 1 - 1e-6) return null;
  return [p1[0] + d1x * t, p1[1] + d1y * t];
}

// knots of a small round fillet of radius rho at the corner X between the directions ui (in) and uo (out),
// limited to la and lb along each side; [] when the corner is too open to need one
function fillet(X, ui, uo, rho, la, lb) {
  const phi = Math.acos(clamp(ui[0] * uo[0] + ui[1] * uo[1], -1, 1));
  if (phi < 0.25) return [X];
  const tg = Math.tan(Math.min(phi, 2.9) / 2);
  const tl = Math.min(rho * tg, la, lb);
  const rr = tl / tg;
  const Pa = [X[0] - ui[0] * tl, X[1] - ui[1] * tl];
  const turn = ui[0] * uo[1] - ui[1] * uo[0] > 0 ? 1 : -1;
  const C = [Pa[0] - ui[1] * rr * turn, Pa[1] + ui[0] * rr * turn];
  const a0 = Math.atan2(Pa[1] - C[1], Pa[0] - C[0]);
  const st = Math.max(2, Math.ceil(phi / 0.5));
  const out = [];
  for (let i = 0; i <= st; i++) { const q = a0 + (turn * phi * i) / st; out.push([C[0] + rr * Math.cos(q), C[1] + rr * Math.sin(q)]); }
  return out;
}

// A tube folded tighter than its width allows (or with a cap over its other end) crosses itself. Keep only
// the outer contour of what it covers: walk it from its leftmost point, at every crossing taking the turn
// that keeps to the outside, and round each crease that leaves with a small fillet of radius rho.
function outerContour(T, rho) {
  const P = T.p;
  const n = P.length;
  const cuts = P.map(() => []);
  let id = 0;
  for (let i = 0; i < n; i++) {
    const a1 = P[i];
    const a2 = P[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const b1 = P[j];
      const b2 = P[(j + 1) % n];
      if (Math.max(a1[0], a2[0]) < Math.min(b1[0], b2[0]) || Math.max(b1[0], b2[0]) < Math.min(a1[0], a2[0])) continue;
      if (Math.max(a1[1], a2[1]) < Math.min(b1[1], b2[1]) || Math.max(b1[1], b2[1]) < Math.min(a1[1], a2[1])) continue;
      const X = crossAt(a1, a2, b1, b2);
      if (!X) continue;
      const ta = Math.hypot(X[0] - a1[0], X[1] - a1[1]);
      const tb = Math.hypot(X[0] - b1[0], X[1] - b1[1]);
      cuts[i].push({ t: ta, X, id });
      cuts[j].push({ t: tb, X, id });
      id++;
    }
  }
  if (!id) return T;
  // the walk's nodes: every outline point, then its segment's crossings in order (a crossing is one node)
  const seq = [];
  for (let i = 0; i < n; i++) {
    seq.push({ p: P[i], a: T.a[i], s: T.s[i], node: 'v' + i });
    for (const c of cuts[i].sort((x, y) => x.t - y.t)) seq.push({ p: c.X, a: T.a[i], s: 0, node: 'x' + c.id });
  }
  const m = seq.length;
  const at = {};
  for (let k = 0; k < m; k++) (at[seq[k].node] = at[seq[k].node] || []).push(k);
  // edges out of a node: to the next and previous entries of the sequence at each of its positions
  const outs = (node) => {
    const r = [];
    for (const k of at[node]) { r.push((k + 1) % m); r.push((k + m - 1) % m); }
    return r;
  };
  let start = 0;
  for (let k = 1; k < m; k++) if (seq[k].p[0] < seq[start].p[0] || (seq[k].p[0] === seq[start].p[0] && seq[k].p[1] < seq[start].p[1])) start = k;
  // in y-up terms (y negated), go round counterclockwise: arriving heading down, always take the rightmost turn
  const ang = (dx, dy, ex, ey) => Math.atan2(dx * -ey - -dy * ex, dx * ex + dy * ey);
  let din = [0, 1];
  let cur = start;
  let prevNode = null;
  const outP = [];
  const outA = [];
  const outS = [];
  for (let guard = 0; guard < 4 * m; guard++) {
    outP.push(seq[cur].p);
    outA.push(seq[cur].a);
    outS.push(seq[cur].s);
    let best = -1;
    let bestA = Infinity;
    for (const k of outs(seq[cur].node)) {
      if (seq[k].node === prevNode && outs(seq[cur].node).length > 2) continue;
      const ex = seq[k].p[0] - seq[cur].p[0];
      const ey = seq[k].p[1] - seq[cur].p[1];
      if (Math.abs(ex) + Math.abs(ey) < 1e-9) continue;
      const g = ang(din[0], din[1], ex, ey);
      if (g < bestA) { bestA = g; best = k; }
    }
    if (best < 0) break;
    din = [seq[best].p[0] - seq[cur].p[0], seq[best].p[1] - seq[cur].p[1]];
    prevNode = seq[cur].node;
    cur = best;
    if (seq[cur].node === seq[start].node) break;
  }
  if (outP.length < 4) return T;
  // round the creases the crossings leave
  const p = [];
  const a = [];
  const sd = [];
  const k = outP.length;
  for (let i = 0; i < k; i++) {
    const X = outP[i];
    const crease = seq.some((q) => q.p === X && q.s === 0 && q.node[0] === 'x');
    if (!crease) { p.push(X); a.push(outA[i]); sd.push(outS[i]); continue; }
    const pv = outP[(i + k - 1) % k];
    const nx = outP[(i + 1) % k];
    const li = Math.hypot(X[0] - pv[0], X[1] - pv[1]) || 1;
    const lo = Math.hypot(nx[0] - X[0], nx[1] - X[1]) || 1;
    const f = fillet(X, [(X[0] - pv[0]) / li, (X[1] - pv[1]) / li], [(nx[0] - X[0]) / lo, (nx[1] - X[1]) / lo], rho, li * 0.45, lo * 0.45);
    for (const q of f) { p.push(q); a.push(outA[i]); sd.push(0); }
  }
  return { p, a, s: sd };
}

// The outline of a tube along bones (2 or more points) with a radius at each bone point: two sides, a round cap
// at each end, a round outer side at every bend and, on the inner side, the two sides meeting in a small round
// crease (a fold tighter than that crosses itself, and the hidden loop is cut). Returns knots for a closed
// smooth path, each with its anchor (the point of the bone it hangs from) and its side (1, -1, or 0 on caps
// and creases).
export function tubeKnots(B, R) {
  const n = B.length;
  const D = [];
  const N = [];
  const Ls = [];
  for (let j = 0; j < n - 1; j++) {
    let dx = B[j + 1][0] - B[j][0];
    let dy = B[j + 1][1] - B[j][1];
    const l = Math.hypot(dx, dy);
    if (l < 1e-6) { dx = j ? D[j - 1][0] : 0; dy = j ? D[j - 1][1] : 1; } else { dx /= l; dy /= l; }
    D.push([dx, dy]);
    N.push([-dy, dx]);
    Ls.push(l);
  }
  const off = (j, t, s) => {
    const r = R[j] + (R[j + 1] - R[j]) * t;
    const x = B[j][0] + (B[j + 1][0] - B[j][0]) * t;
    const y = B[j][1] + (B[j + 1][1] - B[j][1]) * t;
    return [[x + s * r * N[j][0], y + s * r * N[j][1]], [x, y]];
  };
  const side = (s) => {
    const kp = [];
    const ka = [];
    const add = (pa) => { kp.push(pa[0]); ka.push(pa[1]); };
    // what each bend leaves of the segments around it on this side, and its own knots
    const lo = new Array(n - 1).fill(0);
    const hi = new Array(n - 1).fill(1);
    const bends = [];
    for (let k = 1; k < n - 1; k++) {
      const a = D[k - 1];
      const b = D[k];
      const cr = a[0] * b[1] - a[1] * b[0];
      const ang = Math.atan2(Math.abs(cr), a[0] * b[0] + a[1] * b[1]);
      const kn = [];
      if (ang < 0.1) {
        let mx = N[k - 1][0] + N[k][0];
        let my = N[k - 1][1] + N[k][1];
        const ml = Math.hypot(mx, my) || 1;
        mx /= ml; my /= ml;
        kn.push([[B[k][0] + s * R[k] * mx, B[k][1] + s * R[k] * my], B[k]]);
      } else if (cr * s < 0) {
        // outer side: round, around the joint
        const a0 = Math.atan2(s * N[k - 1][1], s * N[k - 1][0]);
        let da = Math.atan2(s * N[k][1], s * N[k][0]) - a0;
        while (da > Math.PI) da -= 2 * Math.PI;
        while (da < -Math.PI) da += 2 * Math.PI;
        const st = Math.max(1, Math.ceil(Math.abs(da) / 0.6));
        for (let i = 0; i <= st; i++) { const t = a0 + (da * i) / st; kn.push([[B[k][0] + R[k] * Math.cos(t), B[k][1] + R[k] * Math.sin(t)], B[k]]); }
      } else {
        // inner side: the two sides meet in a crease, rounded by a small arc
        const A0 = off(k - 1, 0, s)[0];
        const A1 = off(k - 1, 1, s)[0];
        const B0 = off(k, 0, s)[0];
        const B1 = off(k, 1, s)[0];
        const va = [A1[0] - A0[0], A1[1] - A0[1]];
        const vb = [B1[0] - B0[0], B1[1] - B0[1]];
        const w = [B0[0] - A0[0], B0[1] - A0[1]];
        const det = -va[0] * vb[1] + va[1] * vb[0];
        const t = Math.abs(det) > 1e-9 ? (-w[0] * vb[1] + w[1] * vb[0]) / det : 1;
        const u = Math.abs(det) > 1e-9 ? (va[0] * w[1] - va[1] * w[0]) / det : 0;
        const la = Math.hypot(va[0], va[1]) || 1;
        const lb = Math.hypot(vb[0], vb[1]) || 1;
        if (t > 0.05 && t <= 1.0001 && u >= -0.0001 && u < 0.95) {
          const X = [A0[0] + va[0] * t, A0[1] + va[1] * t];
          const ui = [va[0] / la, va[1] / la];
          const uo = [vb[0] / lb, vb[1] / lb];
          const f = fillet(X, ui, uo, Math.max(3.5, R[k] * 0.35), 0.45 * (t - lo[k - 1]) * la, 0.45 * (hi[k] - u) * lb);
          for (const q of f) kn.push([q, B[k]]);
          hi[k - 1] = t - (f.length > 1 ? Math.hypot(f[0][0] - X[0], f[0][1] - X[1]) / la : 0);
          lo[k] = u + (f.length > 1 ? Math.hypot(f[f.length - 1][0] - X[0], f[f.length - 1][1] - X[1]) / lb : 0);
        } else {
          // folded too tight: both sides run to the joint and cross; outerContour() keeps the outside
          kn.push(off(k - 1, 1, s), off(k, 0, s));
        }
      }
      bends.push(kn);
    }
    add(off(0, 0, s));
    for (let j = 0; j < n - 1; j++) {
      // knots along the visible stretch of the segment, so its side stays straight
      const vis = (hi[j] - lo[j]) * Ls[j];
      const m = Math.min(3, Math.floor(vis / Math.max(10, 1.6 * Math.max(R[j], R[j + 1]))));
      for (let i = 1; i <= m; i++) add(off(j, lo[j] + ((hi[j] - lo[j]) * i) / (m + 1), s));
      if (j < n - 2) for (const kk of bends[j]) add(kk);
    }
    add(off(n - 2, 1, s));
    return { p: kp, a: ka };
  };
  const L = side(1);
  const Rt = side(-1);
  const p = L.p.slice();
  const a = L.a.slice();
  const sd = L.p.map(() => 1);
  const cap = (c, r, nx, ny, dx, dy) => {
    for (const q of [0.25, 0.5, 0.75]) {
      const t = q * Math.PI;
      p.push([c[0] + r * (Math.cos(t) * nx + Math.sin(t) * dx), c[1] + r * (Math.cos(t) * ny + Math.sin(t) * dy)]);
      a.push(c);
      sd.push(0);
    }
  };
  const e = n - 2;
  cap(B[n - 1], R[n - 1], N[e][0], N[e][1], D[e][0], D[e][1]);
  for (let i = Rt.p.length - 1; i >= 0; i--) { p.push(Rt.p[i]); a.push(Rt.a[i]); sd.push(-1); }
  cap(B[0], R[0], -N[0][0], -N[0][1], -D[0][0], -D[0][1]);
  // no two knots on top of each other (their curve would have no direction)
  let T = { p: [p[0]], a: [a[0]], s: [sd[0]] };
  for (let i = 1; i < p.length; i++) {
    const q = T.p[T.p.length - 1];
    if (Math.abs(p[i][0] - q[0]) + Math.abs(p[i][1] - q[1]) > 0.6) { T.p.push(p[i]); T.a.push(a[i]); T.s.push(sd[i]); }
  }
  while (T.p.length > 3 && Math.abs(T.p[0][0] - T.p[T.p.length - 1][0]) + Math.abs(T.p[0][1] - T.p[T.p.length - 1][1]) <= 0.6) { T.p.pop(); T.a.pop(); T.s.pop(); }
  T = outerContour(T, Math.max(3.5, Math.min(R[0], R[n - 1]) * 0.35));
  return T;
}

// The shade of a tube: a strip along the whole side that faces away from the light the most, from cap to cap,
// widest in its middle, its inner edge moved towards the bone.
export function tubeShade(T, lx, depth) {
  const sides = [];
  for (const sd of [1, -1]) {
    const idx = [];
    for (let i = 0; i < T.p.length; i++) if (T.s[i] === sd) idx.push(i);
    if (idx.length < 2) continue;
    let f = 0;
    for (let k = 0; k < idx.length; k++) {
      const i = idx[k];
      const dx = T.p[i][0] - T.a[i][0];
      const dy = T.p[i][1] - T.a[i][1];
      const l = Math.hypot(dx, dy) || 1;
      const j = idx[Math.min(k + 1, idx.length - 1)];
      const h0 = idx[Math.max(k - 1, 0)];
      f += away(dx / l, dy / l, lx) * Math.hypot(T.p[j][0] - T.p[h0][0], T.p[j][1] - T.p[h0][1]);
    }
    sides.push({ idx, f });
  }
  sides.sort((x, y) => y.f - x.f);
  const c = polyCentroid(ringOf(smoothCmds(T.p, true)).p);
  for (const sd of sides) {
    // the side's knots in order along the outline (it may wrap round the start)
    const best = sd.idx;
    let k0 = 0;
    for (let k = 1; k < best.length; k++) if (best[k] !== best[k - 1] + 1) { k0 = k; break; }
    const idx = best.slice(k0).concat(best.slice(0, k0));
    // widest towards the end of the side that lies farther from the light
    const q0 = T.p[idx[0]];
    const q1 = T.p[idx[idx.length - 1]];
    const ql = Math.hypot(q1[0] - q0[0], q1[1] - q0[1]) || 1;
    const g = away((q1[0] - q0[0]) / ql, (q1[1] - q0[1]) / ql, lx);
    const cm = stripCmds(idx.map((i) => T.p[i]), null, idx.map((i) => T.a[i]), lx, depth, 0.5 + 0.3 * clamp(g, -1, 1));
    if (cm && awayFrom([cm], c, lx)) return cmdsD(cm);
  }
  return null;
}

// a static tube (ponytail, braid, palm trunk, tear stream...) as part() takes it
export function tubeCmds(bones, radii) { return smoothCmds(tubeKnots(bones, radii).p, true); }

export const LIMB_SW = 3.5;
// how a limb thins from its root to its tip (D4): elbow or knee 0.9, wrist or ankle 0.75 of the root
const TAPER = { 2: [1, 0.8], 3: [1, 0.9, 0.75], 4: [1, 0.85, 0.7, 0.55] };

// One continuous limb (arm, leg, neck, tail, paw): one closed path recomputed every frame from its bones (D4,
// A88): the base fill, its flat shade (a strip on the side away from the light) and the ink outline. The root
// hides under the body; the hand, foot or paw sits on its last bone point. A sleeve or a shorts leg (cloth) is
// drawn the same way over its limb, marked data-cloth instead of data-limb.
export function limb(key, name, width, tones, cloth) {
  const mark = {};
  mark[cloth ? 'data-cloth' : 'data-limb'] = name;
  const fill = h('path', { d: 'M0,0', fill: tones[1] });
  fill.k = key + ':fill';
  fill.silhouette = true;
  fill.tones = tones;
  const kids = [fill];
  if (cel > 0) {
    const sh = h('path', { d: 'M0,0', fill: celTone(tones, 2) });
    sh.k = key + ':hi';
    sh.shade = true;
    kids.push(sh);
  }
  const ink = h('path', Object.assign({ d: 'M0,0', fill: 'none', stroke: INK, 'stroke-width': num(LIMB_SW) }, mark));
  ink.k = key + ':ink';
  kids.push(ink);
  return h('g', { 'data-part': name }, kids);
}

// write a limb's outline for this frame. width is its thickness inside the ink at the root; taper the share
// of it at each bone point. The bones go on the outline as data-bones, with the same numbers as the parts that
// touch them (A73).
export function limbPoints(out, key, bones, width, lx, taper) {
  const tp = taper || TAPER[bones.length] || TAPER[2];
  const r0 = width / 2 + LIMB_SW / 2;
  const R = bones.map((_, i) => r0 * (tp[i] === undefined ? tp[tp.length - 1] : tp[i]));
  const T = tubeKnots(bones, R);
  const d = cmdsD(smoothCmds(T.p, true));
  out[key + ':fill'] = { d };
  out[key + ':ink'] = { d, 'data-bones': pts(bones) };
  if (cel > 0) out[key + ':hi'] = { d: tubeShade(T, lx, r0 * 0.62) || 'M0,0' };
}

// round to the precision the SVG is written with, so two parts that touch share the same numbers
export function snap(p) { return [Math.round(p[0] * 10) / 10, Math.round(p[1] * 10) / 10]; }

// ---------- 2D affine matrices for forward kinematics ----------

export function mIdent() { return [1, 0, 0, 1, 0, 0]; }
export function mMul(m, n) {
  return [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
  ];
}
export function mTrans(x, y) { return [1, 0, 0, 1, x, y]; }
export function mRot(deg) {
  const a = (deg * Math.PI) / 180;
  return [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
}
export function mScale(sx, sy) { return [sx, 0, 0, sy, 0, 0]; }
export function matStr(m) {
  const r = (v) => { const x = Math.round(v * 10000) / 10000; return (Object.is(x, -0) ? 0 : x).toString(); };
  return 'matrix(' + r(m[0]) + ',' + r(m[1]) + ',' + r(m[2]) + ',' + r(m[3]) + ',' + num(m[4]) + ',' + num(m[5]) + ')';
}
export function mApply(m, p) { return [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]]; }

// walk a vnode tree
export function walkTree(node, fn) {
  fn(node);
  for (const c of node.children) if (c && typeof c === 'object') walkTree(c, fn);
}

function escText(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); }

// serialize a vnode tree to SVG markup (tests and stills)
export function serialize(node) {
  if (typeof node === 'string') return escText(node);
  let s = '<' + node.tag;
  for (const k of Object.keys(node.attrs)) {
    const v = node.attrs[k];
    if (v === undefined || v === null) continue;
    s += ' ' + k + '="' + escText(v).replace(/"/g, '&quot;') + '"';
  }
  if (!node.children.length) return s + '/>';
  s += '>';
  for (const c of node.children) s += serialize(c);
  return s + '</' + node.tag + '>';
}

// apply per-key attribute updates to a tree (Node-side stills; the DOM layer does the same on real nodes)
// $order (a comma-separated list of child keys) reorders a keyed group's children: z-order
export function applyOrder(node, order) {
  const keys = String(order).split(',');
  const byKey = new Map();
  for (const c of node.children) if (c && c.k) byKey.set(c.k, c);
  const placed = keys.map((k) => byKey.get(k)).filter(Boolean);
  const rest = node.children.filter((c) => !c || !c.k || keys.indexOf(c.k) < 0);
  node.children = rest.concat(placed);
}

export function applyUpdates(tree, updates) {
  walkTree(tree, (n) => {
    if (n.k && updates[n.k]) {
      const u = updates[n.k];
      for (const a of Object.keys(u)) {
        if (a === '$order') { applyOrder(n, u[a]); continue; }
        if (u[a] === null || u[a] === undefined) delete n.attrs[a];
        else n.attrs[a] = u[a];
      }
    }
  });
  return tree;
}

// ---------- boxes measured on the drawing data (Node and browser alike) ----------

const TF_CACHE = new Map();

export function parseTransform(str) {
  if (!str) return null;
  let m = TF_CACHE.get(str);
  if (m) return m;
  m = mIdent();
  const re = /(translate|rotate|scale|matrix)\(([^)]*)\)/g;
  let r;
  while ((r = re.exec(str))) {
    const v = r[2].split(/[\s,]+/).filter(Boolean).map(Number);
    if (r[1] === 'translate') m = mMul(m, mTrans(v[0], v[1] || 0));
    else if (r[1] === 'scale') m = mMul(m, mScale(v[0], v.length > 1 ? v[1] : v[0]));
    else if (r[1] === 'rotate') {
      if (v.length > 2) m = mMul(mMul(mMul(m, mTrans(v[1], v[2])), mRot(v[0])), mTrans(-v[1], -v[2]));
      else m = mMul(m, mRot(v[0]));
    } else m = mMul(m, [v[0], v[1], v[2], v[3], v[4], v[5]]);
  }
  if (TF_CACHE.size > 20000) TF_CACHE.clear();
  TF_CACHE.set(str, m);
  return m;
}

function parsePts(s) {
  const out = [];
  const parts = String(s).trim().split(/\s+/);
  for (const p of parts) { const i = p.indexOf(','); out.push([Number(p.slice(0, i)), Number(p.slice(i + 1))]); }
  return out;
}

// where a Bézier coordinate (one axis) turns: the roots of its derivative inside (0, 1)
function turns(p0, p1, p2, p3, out) {
  const a = -p0 + 3 * p1 - 3 * p2 + p3;
  const b = 2 * (p0 - 2 * p1 + p2);
  const c = p1 - p0;
  if (Math.abs(a) < 1e-9) { if (Math.abs(b) > 1e-9) out.push(-c / b); return; }
  const disc = b * b - 4 * a * c;
  if (disc < 0) return;
  const q = Math.sqrt(disc);
  out.push((-b + q) / (2 * a), (-b - q) / (2 * a));
}

// the points that bound a path as drawn (its ends and the extremes of each curve). Only M, L, Q, C and Z.
export function pathPoints(d) {
  const tok = String(d).match(/[MLCQZ]|-?\d*\.?\d+/g) || [];
  const out = [];
  let cmd = '';
  let i = 0;
  let cx = 0;
  let cy = 0;
  let sx = 0;
  let sy = 0;
  const rd = () => Number(tok[i++]);
  while (i < tok.length) {
    const t = tok[i];
    if (t === 'M' || t === 'L' || t === 'C' || t === 'Q' || t === 'Z') { cmd = t; i++; if (t === 'Z') { cx = sx; cy = sy; } continue; }
    if (cmd === 'M' || cmd === 'L') {
      cx = rd(); cy = rd();
      if (cmd === 'M') { sx = cx; sy = cy; }
      out.push([cx, cy]);
    } else if (cmd === 'C' || cmd === 'Q') {
      let x1 = rd();
      let y1 = rd();
      let x2;
      let y2;
      let x;
      let y;
      if (cmd === 'C') { x2 = rd(); y2 = rd(); x = rd(); y = rd(); } else {
        x = rd(); y = rd();
        x2 = x + ((x1 - x) * 2) / 3; y2 = y + ((y1 - y) * 2) / 3;
        x1 = cx + ((x1 - cx) * 2) / 3; y1 = cy + ((y1 - cy) * 2) / 3;
      }
      const ts = [];
      turns(cx, x1, x2, x, ts);
      turns(cy, y1, y2, y, ts);
      for (const u of ts) if (u > 0 && u < 1) out.push([bez(cx, x1, x2, x, u), bez(cy, y1, y2, y, u)]);
      out.push([x, y]);
      cx = x; cy = y;
    } else i++;
  }
  return out;
}

export function boxUnion(a, b) {
  if (!a) return b ? b.slice() : null;
  if (!b) return a;
  return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])];
}

export function boxesCross(a, b) { return !!(a && b) && a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]; }

export function boxArea(a) { return a ? Math.max(0, a[2] - a[0]) * Math.max(0, a[3] - a[1]) : 0; }

export function boxCross(a, b) {
  if (!boxesCross(a, b)) return 0;
  return (Math.min(a[2], b[2]) - Math.max(a[0], b[0])) * (Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
}

function addPts(acc, M, list, pad) {
  let x0 = acc.b ? acc.b[0] : Infinity;
  let y0 = acc.b ? acc.b[1] : Infinity;
  let x1 = acc.b ? acc.b[2] : -Infinity;
  let y1 = acc.b ? acc.b[3] : -Infinity;
  const sx = Math.hypot(M[0], M[1]);
  const pp = (pad || 0) * sx;
  for (const p of list) {
    const x = M[0] * p[0] + M[2] * p[1] + M[4];
    const y = M[1] * p[0] + M[3] * p[1] + M[5];
    if (x - pp < x0) x0 = x - pp;
    if (y - pp < y0) y0 = y - pp;
    if (x + pp > x1) x1 = x + pp;
    if (y + pp > y1) y1 = y + pp;
  }
  acc.b = [x0, y0, x1, y1];
}

// parsed points of each drawn shape, kept while its points (or d) string stays the same
const PTS_CACHE = new WeakMap();

function shapePoints(n, u) {
  const t = n.tag;
  if (t === 'polygon' || t === 'polyline' || t === 'path') {
    const a = t === 'path' ? 'd' : 'points';
    const s = u && u[a] !== undefined ? u[a] : n.attrs[a];
    const c = PTS_CACHE.get(n);
    if (c && c.s === s) return c.p;
    const p = t === 'path' ? pathPoints(s) : parsePts(s);
    PTS_CACHE.set(n, { s, p });
    return p;
  }
  if (t === 'circle') {
    const cx = Number(u && u.cx !== undefined ? u.cx : n.attrs.cx);
    const cy = Number(u && u.cy !== undefined ? u.cy : n.attrs.cy);
    const r = Number(n.attrs.r);
    return [[cx - r, cy - r], [cx + r, cy - r], [cx + r, cy + r], [cx - r, cy + r]];
  }
  if (t === 'rect') {
    const x = Number(n.attrs.x); const y = Number(n.attrs.y); const w = Number(n.attrs.width); const hh = Number(n.attrs.height);
    return [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh]];
  }
  return null;
}

// Walk a drawing (vnode tree) with the attribute updates of the current frame and measure, in the
// coordinates of M: the whole visible box, the head box (data-box="head") and each visible effect.
export function measure(node, M, upd, res) {
  const r = res || { box: { b: null }, head: { b: null }, fx: [] };
  walkMeasure(node, M, upd || {}, r, null, false);
  return { box: r.box.b, head: r.head.b, fx: r.fx };
}

function walkMeasure(n, M, upd, r, fxAcc, inHead) {
  if (!n || typeof n !== 'object') return;
  const u = n.k ? upd[n.k] : null;
  const disp = u && u.display !== undefined ? u.display : n.attrs.display;
  if (disp === 'none') return;
  const tf = u && u.transform !== undefined ? u.transform : n.attrs.transform;
  const m = tf ? mMul(M, parseTransform(tf)) : M;
  let acc = fxAcc;
  if (!acc && n.attrs['data-fx'] !== undefined) {
    acc = { key: n.k || null, fx: n.attrs['data-fx'], b: null };
    r.fx.push(acc);
  }
  const head = inHead || n.attrs['data-box'] === 'head';
  if (n.tag === 'g' || n.tag === 'svg') {
    for (const c of n.children) walkMeasure(c, m, upd, r, acc, head);
    return;
  }
  const list = shapePoints(n, u);
  if (!list) return;
  // an open stroke (a line) is as thick as its stroke; closed shapes are measured on their outline
  const open = n.tag === 'polyline' || (n.tag === 'path' && n.attrs.fill === 'none' && String(u && u.d !== undefined ? u.d : n.attrs.d).indexOf('Z') < 0);
  const stroked = open && n.attrs.stroke && n.attrs.stroke !== 'none';
  const pad = stroked ? Number(n.attrs['stroke-width'] || 0) / 2 : 0;
  if (acc) addPts(acc, m, list, pad);
  else {
    addPts(r.box, m, list, pad);
    if (head) addPts(r.head, m, list, pad);
  }
}
