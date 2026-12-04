// Checks for the D13.2 drawing rules (A34), the curves and the flat shade of the 0.2 (A86–A88), and small
// tree utilities used by several tests.
import { INK, mix, CEL_SHADE } from '../../../engine/src/draw/svg.mjs';

export const ALLOWED_TAGS = new Set(['svg', 'g', 'polygon', 'polyline', 'path', 'rect', 'circle', 'text', 'tspan']);
const COLOR = /^(#[0-9A-Fa-f]{6}|none)$/;
// at most this many fills per g[data-part], ink apart (A87)
export const MAX_PART_FILLS = 2;

function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return u * u * u * p0 + 3 * u * u * t * p1 + 3 * u * t * t * p2 + t * t * t * p3;
}

// the subpaths of a path's d (M L H V C Q Z, absolute, as the engine writes them), curves cut in `steps`
export function flattenD(d, steps) {
  const n = steps || 8;
  const tok = String(d).match(/[MLHVCQZ]|-?\d*\.?\d+(?:e-?\d+)?/g) || [];
  const subs = [];
  let cur = null;
  let cmd = '';
  let x = 0;
  let y = 0;
  let i = 0;
  const num = () => Number(tok[i++]);
  while (i < tok.length) {
    const t = tok[i];
    if (/^[MLHVCQZ]$/.test(t)) {
      cmd = t;
      i++;
      if (t === 'Z' && cur) { cur.closed = true; if (cur.length) { x = cur[0][0]; y = cur[0][1]; } }
      continue;
    }
    if (cmd === 'M') { x = num(); y = num(); cur = [[x, y]]; subs.push(cur); cmd = 'L'; continue; }
    if (cmd === 'L') { x = num(); y = num(); cur.push([x, y]); continue; }
    if (cmd === 'H') { x = num(); cur.push([x, y]); continue; }
    if (cmd === 'V') { y = num(); cur.push([x, y]); continue; }
    if (cmd === 'C' || cmd === 'Q') {
      let x1 = num();
      let y1 = num();
      let x2;
      let y2;
      let x3;
      let y3;
      if (cmd === 'C') { x2 = num(); y2 = num(); x3 = num(); y3 = num(); } else {
        x3 = num(); y3 = num();
        x2 = x3 + ((x1 - x3) * 2) / 3; y2 = y3 + ((y1 - y3) * 2) / 3;
        x1 = x + ((x1 - x) * 2) / 3; y1 = y + ((y1 - y) * 2) / 3;
      }
      for (let k = 1; k <= n; k++) cur.push([bez(x, x1, x2, x3, k / n), bez(y, y1, y2, y3, k / n)]);
      x = x3; y = y3;
      continue;
    }
    i++;
  }
  return subs;
}

export function pathPts(d, steps) { return [].concat(...flattenD(d, steps)); }

// area centroid of a path's d, over all its subpaths (each weighted by its area)
export function dCentroid(d) {
  let a = 0;
  let x = 0;
  let y = 0;
  for (const P of flattenD(d, 8)) {
    let s = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i]; const q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; }
    const c = areaCentroid(P);
    a += Math.abs(s); x += c[0] * Math.abs(s); y += c[1] * Math.abs(s);
  }
  return a ? [x / a, y / a] : areaCentroid(pathPts(d));
}

// area centroid of a closed outline
export function areaCentroid(P) {
  let a = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    const q = P[(i + 1) % P.length];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c; cx += (p[0] + q[0]) * c; cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-9) { let sx = 0; let sy = 0; for (const p of P) { sx += p[0]; sy += p[1]; } return [sx / P.length, sy / P.length]; }
  return [cx / (3 * a), cy / (3 * a)];
}

export function walk(node, fn, visible) {
  if (!node || typeof node !== 'object') return;
  const vis = visible !== false && node.attrs.display !== 'none';
  fn(node, vis);
  for (const c of node.children) walk(c, fn, vis);
}

export function hasShape(tree) {
  let ok = false;
  walk(tree, (n) => { if (n.tag === 'polygon' || n.tag === 'path') ok = true; });
  return ok;
}

function fillsOfPart(part) {
  const fills = new Set();
  const visit = (n, top) => {
    if (!top && n.attrs['data-part'] !== undefined) return;
    const f = n.attrs.fill;
    if (f && f !== 'none' && f.toUpperCase() !== INK) fills.add(f.toUpperCase());
    for (const c of n.children) if (typeof c === 'object') visit(c, false);
  };
  visit(part, true);
  return fills;
}

// returns a list of problems (empty when the tree follows D13.2)
export function checkTree(tree, where) {
  const errs = [];
  const at = where || 'tree';
  walk(tree, (n) => {
    if (!ALLOWED_TAGS.has(n.tag)) errs.push(at + ': element <' + n.tag + '> is not allowed');
    for (const [k, v] of Object.entries(n.attrs)) {
      if (v === undefined || v === null) continue;
      const s = String(v);
      if (s.includes('url(')) errs.push(at + ': url( in ' + k);
      if ((k === 'fill' || k === 'stroke') && !COLOR.test(s)) errs.push(at + ': ' + k + '=' + s);
    }
    // straight segments and curves (C S Q T), never arcs (A34)
    if (n.tag === 'path' && !/^[MLHVZCSQTmlhvzcsqt0-9.,\s-]*$/.test(n.attrs.d || '')) errs.push(at + ': path with commands other than M L H V C S Q T Z');
    if (n.tag === 'circle' && Number(n.attrs.r) > 14) errs.push(at + ': circle r=' + n.attrs.r);
    // the base fill and its flat shade, ink apart (A87)
    if (n.tag === 'g' && n.attrs['data-part'] !== undefined) {
      const f = fillsOfPart(n);
      if (f.size > MAX_PART_FILLS) errs.push(at + ': part "' + n.attrs['data-part'] + '" has ' + f.size + ' fills besides ink (' + [...f].join(' ') + ')');
    }
  });
  return errs;
}

// A73: every stroke has round joins and caps; every flat shade sits over its part's base silhouette (drawn
// after it, in the same group), so no seam shows
export function checkSeams(tree, where) {
  const errs = [];
  let shades = 0;
  const visit = (n) => {
    if (!n || typeof n !== 'object') return;
    const a = n.attrs;
    if (a.stroke && a.stroke !== 'none' && (a['stroke-linejoin'] !== 'round' || a['stroke-linecap'] !== 'round')) errs.push(where + ': <' + n.tag + '> stroke without round join or cap');
    let base = false;
    for (const c of n.children) {
      if (!c || typeof c !== 'object') continue;
      if (c.silhouette) base = true;
      if (c.shade) {
        shades++;
        if (!base) errs.push(where + ': a shade with no silhouette under it');
      }
      visit(c);
    }
  };
  visit(tree);
  return { errs, shades };
}

const HAS_CURVE = /[CQ]/;
// a placeholder written before the first frame places the shape
const PLACEHOLDER = /^M0,0(L1,0L0,1Z)?$/;

// A86: no polygon or polyline; every silhouette is a path; in characters, faces, items, pieces, effects and
// balloons, every silhouette (and every filled shape of a face, and every outlined balloon shape) has curves
export function checkCurves(tree, where) {
  const errs = [];
  const visit = (n, scope) => {
    if (!n || typeof n !== 'object') return;
    let sc = scope;
    const a = n.attrs;
    if (n.k && /:(R|L):ver$/.test(n.k)) sc = 'character';
    else if (n.k && /face:[a-z_]+$/.test(n.k)) sc = 'face';
    else if (a['data-item'] !== undefined) sc = sc || 'item';
    else if (a['data-piece'] !== undefined) sc = 'piece';
    else if (a['data-balloon'] !== undefined) sc = 'balloon';
    else if (a['data-fx'] !== undefined) sc = sc || 'effect';
    if (n.tag === 'polygon' || n.tag === 'polyline') errs.push(where + ': <' + n.tag + '>' + (sc ? ' in a ' + sc : ''));
    if (n.silhouette && n.tag !== 'path') errs.push(where + ': a silhouette drawn as <' + n.tag + '>');
    if (n.tag === 'path' && sc && !PLACEHOLDER.test(a.d || '') && !HAS_CURVE.test(a.d || '')) {
      const filled = a.fill && a.fill !== 'none' && a.fill.toUpperCase() !== INK;
      const want = n.silhouette || (sc === 'face' && filled) || (sc === 'balloon' && a.stroke && a.stroke !== 'none');
      if (want) errs.push(where + ': a ' + sc + ' shape with no curve: ' + String(a.d).slice(0, 60));
    }
    for (const c of n.children) visit(c, sc);
  };
  visit(tree, null);
  return errs;
}

// A87: each flat shade is mix(base, shade, CEL_SHADE) of its part's tones and lies on the side away from the
// light (up and to the left; mirrored drawings, keys with :L:, have it the other way in their own frame)
export function shadeProblems(tree, where) {
  const errs = [];
  let n = 0;
  const visit = (nd, lx, vis) => {
    if (!nd || typeof nd !== 'object') return;
    const v = vis && nd.attrs.display !== 'none';
    const l = nd.k && nd.k.indexOf(':L:') >= 0 ? -1 : (nd.k && nd.k.indexOf(':R:') >= 0 ? 1 : lx);
    let sil = null;
    for (const c of nd.children) {
      if (!c || typeof c !== 'object') continue;
      if (c.silhouette) sil = c;
      if (c.shade && sil && sil.tones && v && !PLACEHOLDER.test(c.attrs.d || '')) {
        n++;
        const want = mix(sil.tones[1], sil.tones[2], CEL_SHADE);
        if (c.attrs.fill.toUpperCase() !== want.toUpperCase()) errs.push(where + ': shade ' + c.attrs.fill + ', expected ' + want);
        const cs = dCentroid(c.attrs.d);
        const cp = dCentroid(sil.attrs.d);
        if ((cs[0] - cp[0]) * 0.6 * l + (cs[1] - cp[1]) * 0.8 <= 0) errs.push(where + ': shade on the lit side of "' + (nd.attrs['data-part'] || nd.k) + '"');
      }
      visit(c, l, v);
    }
  };
  visit(tree, 1, true);
  return { errs, n };
}

// check attribute values carried by a frame's updates
export function checkUpdates(updates, where) {
  const errs = [];
  for (const [k, u] of Object.entries(updates)) {
    for (const [a, v] of Object.entries(u)) {
      if (v === null || v === undefined) continue;
      const s = String(v);
      if (s.includes('url(')) errs.push(where + ': url( in ' + k + '.' + a);
      if ((a === 'fill' || a === 'stroke') && !COLOR.test(s)) errs.push(where + ': ' + k + '.' + a + '=' + s);
      if (a === 'r' && Number(s) > 14) errs.push(where + ': r=' + s);
    }
  }
  return errs;
}

export function texts(tree) {
  const out = [];
  walk(tree, (n) => { if (n.tag === 'text') out.push(n.children.filter((c) => typeof c === 'string').join('')); });
  return out;
}

export function fxValues(tree, onlyVisible) {
  const out = new Set();
  walk(tree, (n, vis) => { if (n.attrs['data-fx'] !== undefined && (!onlyVisible || vis)) out.add(n.attrs['data-fx']); });
  return out;
}

export function indexKeys(tree) {
  const idx = new Map();
  walk(tree, (n) => { if (n.k) idx.set(n.k, n); });
  return idx;
}

export function applyIndexed(idx, updates) {
  for (const [k, u] of Object.entries(updates)) {
    const n = idx.get(k);
    if (!n) continue;
    for (const [a, v] of Object.entries(u)) { if (v === null) delete n.attrs[a]; else n.attrs[a] = v; }
  }
}

export function bboxOf(tree) {
  let x0 = Infinity; let y0 = Infinity; let x1 = -Infinity; let y1 = -Infinity;
  const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; };
  walk(tree, (n) => {
    if (n.tag === 'polygon' || n.tag === 'polyline') {
      for (const pair of String(n.attrs.points).trim().split(/\s+/)) { const [x, y] = pair.split(',').map(Number); add(x, y); }
    } else if (n.tag === 'path') {
      for (const [x, y] of pathPts(n.attrs.d)) add(x, y);
    } else if (n.tag === 'circle') {
      const cx = Number(n.attrs.cx); const cy = Number(n.attrs.cy); const r = Number(n.attrs.r);
      add(cx - r, cy - r); add(cx + r, cy + r);
    }
  });
  return { w: x1 - x0, h: y1 - y0 };
}

export function findPart(tree, name) {
  let found = null;
  walk(tree, (n) => { if (!found && n.attrs['data-part'] === name) found = n; });
  return found;
}

// the turn, in degrees, between each pair of consecutive segments of an outline (points closer than 0.5 px
// to the last one kept are skipped, as the SVG writes them to 0.1 px)
function turns(P) {
  const Q = [];
  for (const p of P) { const q = Q[Q.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) >= 0.5) Q.push(p); }
  const out = [];
  for (let i = 0; i < Q.length; i++) {
    const a = Q[(i + Q.length - 1) % Q.length];
    const b = Q[i];
    const c = Q[(i + 1) % Q.length];
    const u = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const v = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let d = Math.abs(v - u);
    if (d > Math.PI) d = 2 * Math.PI - d;
    out.push({ p: b, deg: (d * 180) / Math.PI });
  }
  return out;
}

// A88 on one drawn limb: its outline (`d`) and its bones (data-bones); returns the problems: not one closed
// outline, a root less than 1.15 times as wide as the tip, or a turn over 40° away from the two round tips
export function limbProblems(d, bones, where) {
  const errs = [];
  const subs = flattenD(d, 10);
  if (subs.length !== 1 || !subs[0].closed) { errs.push(where + ': not one closed outline'); return errs; }
  const P = subs[0];
  const B = String(bones).trim().split(/\s+/).map((q) => q.split(',').map(Number));
  // each outline point belongs to the bone segment nearest to it (t: where it projects along that segment)
  const seg = (p) => {
    let best = null;
    for (let j = 0; j < B.length - 1; j++) {
      const a = B[j];
      const c = B[j + 1];
      const L2 = (c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2 || 1;
      const t = ((p[0] - a[0]) * (c[0] - a[0]) + (p[1] - a[1]) * (c[1] - a[1])) / L2;
      const tc = Math.max(0, Math.min(1, t));
      const dist = Math.hypot(p[0] - a[0] - tc * (c[0] - a[0]), p[1] - a[1] - tc * (c[1] - a[1]));
      if (!best || dist < best.dist) best = { j, t, dist };
    }
    return best;
  };
  const S = P.map(seg);
  // the half width at the root and at the tip: from the bone end to the nearest outline point around it
  const near = (q, ok) => Math.min(...P.filter((_, i) => ok(S[i])).map((p) => Math.hypot(p[0] - q[0], p[1] - q[1])));
  const r0 = near(B[0], (x) => x.j === 0 && x.t <= 0.3);
  const r1 = near(B[B.length - 1], (x) => x.j === B.length - 2 && x.t >= 0.7);
  if (r0 < 1.15 * r1) errs.push(where + ': root ' + r0.toFixed(1) + ' px wide is not 1.15 times the tip ' + r1.toFixed(1));
  for (const t of turns(P)) {
    if (t.deg <= 40) continue;
    // the round tips are exempt
    const tip = Math.min(Math.hypot(t.p[0] - B[0][0], t.p[1] - B[0][1]) - r0, Math.hypot(t.p[0] - B[B.length - 1][0], t.p[1] - B[B.length - 1][1]) - r1);
    if (tip > 1.5) errs.push(where + ': the outline turns ' + t.deg.toFixed(0) + '° at ' + t.p.map((x) => x.toFixed(1)).join(','));
  }
  return errs;
}
