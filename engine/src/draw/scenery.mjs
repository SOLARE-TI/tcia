// Scenery: skies for the 4 lights, the 8 bases (ground + far backdrop) and the 34 pieces.
// Pieces are drawn with their origin at the bottom centre; the scene places and scales them. What grows is
// drawn with smooth curves; what is built, with straight sides and rounded corners (D4).
import { seededRandom } from '../core.mjs';
import { h, part, multiPart, paint, rect, mix, num, inkLine, INK, celTone, roundedCmds, ellipseCmds, smoothCmds, tubeCmds, cmdsD, withMirror } from './svg.mjs';
import { star4 } from './effects.mjs';

function mat(ctx, name) { return paint(ctx.catalog.palettes.materials[name].tones, ctx); }
function cloth(ctx, name) { return paint(ctx.catalog.palettes.clothing[name || 'blue'].tones, ctx); }
function lightTones(ctx, color) {
  let t = [mix(color, '#FFFFFF', 0.35), color, mix(color, INK, 0.18)];
  if (ctx.far) t = t.map((c) => mix(c, ctx.light.sky[2], ctx.farFade));
  return t;
}
function glow(ctx, cx, cy, r) {
  if (!ctx.light.lampsOn) return null;
  return h('g', { 'data-part': 'glow' }, [h('path', { d: cmdsD(ellipseCmds(cx, cy, r, r)), fill: ctx.light.lampGlow, opacity: '0.35' })]);
}
// a rectangle with rounded corners (built things)
function rr(x, y, w, hh, r) { return roundedCmds(rect(x, y, w, hh), r === undefined ? 6 : r); }
// knots of an organic outline whose corners at idx get a small round fillet of radius r (for smoothing)
function soft(points, idx, r) {
  const out = [];
  const n = points.length;
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (idx.indexOf(i) < 0) { out.push(p); continue; }
    const a = points[(i + n - 1) % n];
    const b = points[(i + 1) % n];
    const la = Math.hypot(a[0] - p[0], a[1] - p[1]) || 1;
    const lb = Math.hypot(b[0] - p[0], b[1] - p[1]) || 1;
    const q = Math.min(r, la * 0.3, lb * 0.3);
    const p0 = [p[0] + ((a[0] - p[0]) / la) * q, p[1] + ((a[1] - p[1]) / la) * q];
    const p1 = [p[0] + ((b[0] - p[0]) / lb) * q, p[1] + ((b[1] - p[1]) / lb) * q];
    out.push(p0, [(p0[0] + 2 * p[0] + p1[0]) / 4, (p0[1] + 2 * p[1] + p1[1]) / 4], p1);
  }
  return out;
}
// a lumpy round outline: n bumps around an ellipse (canopies, clouds, puffs)
function lumps(cx, cy, rx, ry, n, dent, a0) {
  const k = [];
  for (let i = 0; i < n * 2; i++) { const a = (a0 || 0) + (i * Math.PI) / n; const f = i % 2 ? 1 - (dent || 0.1) : 1; k.push([cx + Math.cos(a) * rx * f, cy + Math.sin(a) * ry * f]); }
  return k;
}
function windowsGrid(ctx, x0, y0, w, hh, cols, rows, name) {
  const win = lightTones(ctx, ctx.light.window);
  const polys = [];
  const gx = w / cols;
  const gy = hh / rows;
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) polys.push(rr(x0 + i * gx + gx * 0.2, y0 + j * gy + gy * 0.18, gx * 0.6, gy * 0.6, 4));
  return multiPart(name || 'windows', polys, win, { flat: true, flatTone: 1, sw: 3 });
}

// ---------- pieces ----------

const PIECE_DRAW = {
  tree(ctx, W, H, v) {
    const tall = v === 'tall';
    const trunk = soft([[-W * 0.08, 0], [W * 0.08, 0], [W * 0.055, -H * 0.25], [W * 0.05, -H * 0.5], [-W * 0.05, -H * 0.5], [-W * 0.055, -H * 0.25]], [0, 1], 6);
    const canopy = tall ? lumps(0, -H * 0.62, W * 0.34, H * 0.38, 5, 0.08, -Math.PI / 2) : lumps(0, -H * 0.65, W * 0.5, H * 0.35, 6, 0.12, -Math.PI / 2);
    return [part('trunk', trunk, mat(ctx, 'trunk'), {}), part('canopy', canopy, mat(ctx, 'leaf'), {})];
  },
  pine(ctx, W, H) {
    const t = mat(ctx, 'pine');
    const tiers = [];
    for (let i = 0; i < 3; i++) {
      const y0 = -H * (0.18 + i * 0.25);
      const w = W * (0.5 - i * 0.11);
      tiers.push(soft([[-w, y0], [-w * 0.45, y0 + H * 0.015], [0, y0], [w * 0.45, y0 + H * 0.015], [w, y0], [w * 0.4, y0 - H * 0.2], [0, y0 - H * 0.42], [-w * 0.4, y0 - H * 0.2]], [0, 4, 6], W * 0.06));
    }
    return [part('trunk', soft([[-W * 0.08, 0], [W * 0.08, 0], [W * 0.07, -H * 0.2], [-W * 0.07, -H * 0.2]], [0, 1], 5), mat(ctx, 'trunk'), {}), multiPart('pine', tiers, t, {})];
  },
  palm(ctx, W, H) {
    const trunkPts = [[0, 0], [W * 0.06, -H * 0.3], [W * 0.18, -H * 0.6], [W * 0.3, -H * 0.82]];
    const top = trunkPts[3];
    const fronds = [];
    for (let i = 0; i < 6; i++) {
      const a = -Math.PI + (i / 5) * Math.PI;
      const tip = [top[0] + Math.cos(a) * W * 0.55, top[1] + Math.sin(a) * H * 0.16 + (Math.abs(Math.cos(a)) > 0.6 ? H * 0.12 : 0)];
      fronds.push(smoothCmds([[top[0], top[1] - 6], [(top[0] + tip[0]) / 2, (top[1] + tip[1]) / 2 - H * 0.07], tip, [(top[0] + tip[0]) / 2, (top[1] + tip[1]) / 2 + 6]], true, null, [0]));
    }
    return [part('trunk', tubeCmds(trunkPts, [W * 0.065, W * 0.055, W * 0.05, W * 0.045]), mat(ctx, 'trunk'), {}),
      multiPart('fronds', fronds, mat(ctx, 'leaf'), { sw: 3 }),
      h('g', { 'data-part': 'coconuts' }, [h('circle', { cx: num(top[0] - 8), cy: num(top[1] + 12), r: '12', fill: mat(ctx, 'trunk')[2] }), h('circle', { cx: num(top[0] + 12), cy: num(top[1] + 14), r: '12', fill: mat(ctx, 'trunk')[2] })])];
  },
  bush(ctx, W, H) {
    const pl = [];
    for (let i = 0; i <= 8; i++) { const a = Math.PI + (i / 8) * Math.PI; const r = i % 2 ? 0.88 : 1; pl.push([Math.cos(a) * W * 0.5 * r, -H * 0.1 + Math.sin(a) * H * 0.9 * r]); }
    pl.push([W * 0.4, -H * 0.01], [0, 0], [-W * 0.4, -H * 0.01]);
    return [part('bush', pl, mat(ctx, 'leaf'), {})];
  },
  flowers(ctx, W, H, v, color) {
    const leaves = [];
    for (let i = 0; i < 4; i++) { const x = -W * 0.36 + i * W * 0.24; leaves.push(smoothCmds([[x - W * 0.07, 0], [x + W * 0.07, 0], [x + W * 0.06, -H * 0.3], [x + W * 0.02, -H * 0.55], [x - W * 0.05, -H * 0.28]], true, null, [0, 1])); }
    const heads = [];
    for (let i = 0; i < 5; i++) { const x = -W * 0.4 + i * W * 0.2; heads.push(lumps(x, -H * (0.6 + (i % 2) * 0.25), W * 0.085, W * 0.085, 5, 0.3)); }
    return [multiPart('leaves', leaves, mat(ctx, 'leaf'), { sw: 3 }), multiPart('blooms', heads, cloth(ctx, color), { sw: 3 })];
  },
  rock(ctx, W, H) {
    return [part('rock', soft([[-W * 0.5, 0], [-W * 0.46, -H * 0.5], [-W * 0.24, -H * 0.9], [W * 0.08, -H], [W * 0.36, -H * 0.78], [W * 0.5, -H * 0.3], [W * 0.46, 0], [0, H * 0.01]], [0, 6], 10), mat(ctx, 'rock'), {})];
  },
  log(ctx, W, H) {
    return [part('log', rr(-W * 0.5, -H * 0.95, W * 0.92, H * 0.9, H * 0.3), mat(ctx, 'trunk'), {}),
      part('log_end', ellipseCmds(W * 0.42, -H * 0.5, H * 0.3, H * 0.46), mat(ctx, 'wood'), {})];
  },
  hill(ctx, W, H) {
    return [part('hill', soft([[-W * 0.5, 0], [-W * 0.34, -H * 0.55], [-W * 0.1, -H * 0.95], [W * 0.14, -H * 0.94], [W * 0.34, -H * 0.6], [W * 0.5, 0], [0, H * 0.01]], [0, 5], 14), mat(ctx, 'grass'), {})];
  },
  mountain(ctx, W, H, v) {
    const m = soft([[-W * 0.5, 0], [-W * 0.3, -H * 0.46], [-W * 0.1, -H * 0.88], [0, -H], [W * 0.12, -H * 0.88], [W * 0.32, -H * 0.42], [W * 0.5, 0], [0, H * 0.01]], [0, 6], 14);
    const out = [part('mountain', m, mat(ctx, 'rock'), {})];
    if (v === 'snowy') out.push(part('snow', [[-W * 0.1, -H * 0.88], [0, -H], [W * 0.12, -H * 0.88], [W * 0.19, -H * 0.7], [W * 0.08, -H * 0.73], [-W * 0.02, -H * 0.64], [-W * 0.1, -H * 0.71], [-W * 0.19, -H * 0.66]], mat(ctx, 'snow'), {}));
    return out;
  },
  cloud(ctx, W, H) {
    const c = lightTones(ctx, ctx.light.cloud);
    // three round bumps on a flat base
    const k = [[-W * 0.5, -H * 0.02], [-W * 0.48, -H * 0.3], [-W * 0.34, -H * 0.52], [-W * 0.18, -H * 0.62], [-W * 0.08, -H * 0.9], [W * 0.1, -H * 1.02], [W * 0.24, -H * 0.84], [W * 0.38, -H * 0.76], [W * 0.48, -H * 0.42], [W * 0.5, -H * 0.04], [0, 0]];
    return [part('cloud', k, [c[0], c[0], c[1]], { sw: 3, outline: false }), h('g', { 'data-part': 'cloud_line' }, [inkLine([[-W * 0.46, -1], [0, 0], [W * 0.46, -1]], 4, c[2])])];
  },
  water(ctx, W, H, v) {
    const t = mat(ctx, 'water');
    if (v === 'stream') {
      return [part('water', soft([[-W * 0.5, 0], [-W * 0.47, -H * 0.5], [0, -H * 0.58], [W * 0.5, -H * 0.62], [W * 0.47, 0], [0, -H * 0.04]], [0, 1, 3, 4], 10), t, { sw: 3 }),
        h('g', { 'data-part': 'ripples' }, [inkLine([[-W * 0.3, -H * 0.3], [-W * 0.2, -H * 0.34], [-W * 0.1, -H * 0.3]], 3, t[0]), inkLine([[W * 0.1, -H * 0.35], [W * 0.2, -H * 0.39], [W * 0.3, -H * 0.35]], 3, t[0])])];
    }
    return [part('water', ellipseCmds(0, -H * 0.4, W * 0.5, H * 0.42), t, { sw: 3 }), h('g', { 'data-part': 'ripples' }, [inkLine([[-W * 0.2, -H * 0.45], [-W * 0.08, -H * 0.49], [W * 0.05, -H * 0.45]], 3, t[0])])];
  },
  sand(ctx, W, H) {
    return [part('sand', soft([[-W * 0.5, 0], [-W * 0.3, -H * 0.68], [W * 0.05, -H], [W * 0.36, -H * 0.62], [W * 0.5, 0], [0, H * 0.01]], [0, 4], 12), mat(ctx, 'sand'), {})];
  },
  building(ctx, W, H, v, color) {
    let w = W;
    let hh = H;
    if (v === 'short') hh = H * 0.55;
    if (v === 'wide') { w = W * 1.4; hh = H * 0.62; }
    const walls = cloth(ctx, color);
    const cols = v === 'wide' ? 5 : 3;
    const rows = v === 'tall' ? 6 : 3;
    return [part('building', rr(-w / 2, -hh, w, hh, 8), walls, {}),
      part('roof', rr(-w / 2 - 10, -hh - 18, w + 20, 22, 6), mat(ctx, 'concrete'), { flat: true, flatTone: 2, sw: 3 }),
      windowsGrid(ctx, -w / 2 + w * 0.06, -hh + hh * 0.06, w * 0.88, hh * 0.82, cols, rows)];
  },
  house(ctx, W, H, v, color) {
    const two = v === 'two_story';
    const hh = two ? H * 0.72 : H * 0.5;
    const walls = cloth(ctx, color);
    const roof = roundedCmds([[-W * 0.56, -hh], [0, -H], [W * 0.56, -hh]], [6, 10, 6]);
    const out = [part('house', rr(-W / 2, -hh, W, hh, 6), walls, {}), part('roof', roof, mat(ctx, 'brick'), {}),
      part('door', roundedCmds(rect(-W * 0.1, -H * 0.3, W * 0.2, H * 0.3), [10, 10, 3, 3]), mat(ctx, 'wood'), { flat: true, sw: 3 })];
    const win = [rr(-W * 0.4, -H * 0.36, W * 0.2, H * 0.17, 5), rr(W * 0.2, -H * 0.36, W * 0.2, H * 0.17, 5)];
    if (two) win.push(rr(-W * 0.4, -H * 0.64, W * 0.2, H * 0.15, 5), rr(W * 0.2, -H * 0.64, W * 0.2, H * 0.15, 5));
    out.push(multiPart('windows', win, lightTones(ctx, ctx.light.window), { flat: true, sw: 3 }));
    return out;
  },
  shop(ctx, W, H, v, color) {
    const walls = cloth(ctx, color);
    const aw = [];
    const n = 6;
    for (let i = 0; i < n; i++) if (i % 2 === 0) aw.push(rr(-W * 0.52 + (i * W * 1.04) / n, -H * 0.72, (W * 1.04) / n, H * 0.14, 3));
    return [part('shop', rr(-W / 2, -H, W, H, 8), walls, {}),
      part('awning', rr(-W * 0.52, -H * 0.72, W * 1.04, H * 0.14, 6), cloth(ctx, 'white'), { flat: true, flatTone: 0, sw: 3 }),
      multiPart('awning_stripes', aw, walls, { flat: true, flatTone: 2, outline: false }),
      multiPart('shop_window', [rr(-W * 0.42, -H * 0.5, W * 0.46, H * 0.32, 6)], lightTones(ctx, ctx.light.window), { flat: true, sw: 3 }),
      part('door', roundedCmds(rect(W * 0.12, -H * 0.5, W * 0.26, H * 0.5), [8, 8, 3, 3]), mat(ctx, 'wood'), { flat: true, sw: 3 })];
  },
  lamp_post(ctx, W, H) {
    const m = mat(ctx, 'metal');
    const out = [];
    const g = glow(ctx, 0, -H * 0.93, W * 1.6);
    if (g) out.push(g);
    out.push(part('pole', roundedCmds([[-W * 0.14, 0], [W * 0.14, 0], [W * 0.08, -H * 0.88], [-W * 0.08, -H * 0.88]], 3), m, { flat: true, sw: 3 }));
    out.push(part('lamp', roundedCmds([[-W * 0.4, -H * 0.86], [W * 0.4, -H * 0.86], [W * 0.26, -H], [-W * 0.26, -H]], 6), m, { sw: 3 }));
    out.push(part('bulb', rr(-W * 0.22, -H * 0.97, W * 0.44, H * 0.08, 4), lightTones(ctx, ctx.light.lampsOn ? ctx.light.lampGlow : ctx.light.window), { flat: true, sw: 2.5 }));
    return out;
  },
  bench(ctx, W, H) {
    const w = mat(ctx, 'wood');
    const m = mat(ctx, 'metal');
    return [multiPart('bench_legs', [rr(-W * 0.42, -H * 0.8, W * 0.06, H * 0.8, 3), rr(W * 0.36, -H * 0.8, W * 0.06, H * 0.8, 3)], m, { flat: true, sw: 3 }),
      multiPart('bench', [rr(-W / 2, -H * 0.86, W, H * 0.14, 6), rr(-W / 2, -H * 1.18, W, H * 0.12, 6)], w, { sw: 3 })];
  },
  fence(ctx, W, H) {
    const posts = [];
    for (let i = 0; i < 5; i++) { const x = -W / 2 + i * (W / 4); posts.push(roundedCmds([[x - 9, 0], [x + 9, 0], [x + 9, -H * 0.85], [x, -H], [x - 9, -H * 0.85]], [3, 3, 4, 6, 4])); }
    const rails = [rr(-W / 2, -H * 0.72, W, H * 0.12, 4), rr(-W / 2, -H * 0.36, W, H * 0.12, 4)];
    return [multiPart('rails', rails, mat(ctx, 'wood'), { flat: true, sw: 3 }), multiPart('posts', posts, mat(ctx, 'wood'), { sw: 3 })];
  },
  trash_can(ctx, W, H) {
    const m = mat(ctx, 'metal');
    return [part('can', roundedCmds([[-W * 0.42, 0], [W * 0.42, 0], [W * 0.5, -H * 0.86], [-W * 0.5, -H * 0.86]], 8), m, {}),
      part('lid', roundedCmds([[-W * 0.56, -H * 0.84], [W * 0.56, -H * 0.84], [W * 0.4, -H], [-W * 0.4, -H]], 6), m, { flat: true, flatTone: 2, sw: 3 })];
  },
  hydrant(ctx, W, H, v, color) {
    const c = cloth(ctx, color);
    return [part('hydrant', roundedCmds([[-W * 0.34, 0], [W * 0.34, 0], [W * 0.3, -H * 0.72], [W * 0.16, -H * 0.92], [0, -H], [-W * 0.16, -H * 0.92], [-W * 0.3, -H * 0.72]], [3, 3, 8, 10, 10, 10, 8]), c, {}),
      part('nozzle', rr(-W * 0.5, -H * 0.6, W, H * 0.14, 6), c, { flat: true, flatTone: 2, sw: 3 })];
  },
  car(ctx, W, H, v, color) {
    const c = cloth(ctx, color);
    const body = roundedCmds([[-W * 0.5, -H * 0.18], [-W * 0.48, -H * 0.5], [-W * 0.28, -H * 0.56], [-W * 0.16, -H * 0.95], [W * 0.22, -H * 0.95], [W * 0.36, -H * 0.56], [W * 0.5, -H * 0.5], [W * 0.5, -H * 0.18]], [8, 10, 8, 10, 10, 8, 10, 8]);
    const wheels = [ellipseCmds(-W * 0.28, -H * 0.16, H * 0.17, H * 0.17), ellipseCmds(W * 0.3, -H * 0.16, H * 0.17, H * 0.17)];
    return [part('car', body, c, {}), multiPart('car_windows', [roundedCmds([[-W * 0.12, -H * 0.88], [W * 0.02, -H * 0.88], [W * 0.02, -H * 0.6], [-W * 0.22, -H * 0.6]], 6), roundedCmds([[W * 0.08, -H * 0.88], [W * 0.2, -H * 0.88], [W * 0.3, -H * 0.6], [W * 0.08, -H * 0.6]], 6)], mat(ctx, 'glass'), { flat: true, flatTone: 0, sw: 3 }),
      multiPart('wheels', wheels, paint(ctx.catalog.palettes.clothing.black.tones, ctx), { sw: 3 })];
  },
  ramp(ctx, W, H) {
    return [part('ramp', roundedCmds([[-W * 0.5, 0], [W * 0.5, -H], [W * 0.5, 0]], [4, 6, 5]), mat(ctx, 'wood'), {}),
      h('g', { 'data-part': 'ramp_planks' }, [inkLine([[-W * 0.1, -H * 0.36], [-W * 0.1, -4]], 3), inkLine([[W * 0.2, -H * 0.66], [W * 0.2, -4]], 3)])];
  },
  crate(ctx, W, H) {
    return [part('crate', rr(-W / 2, -H, W, H, 6), mat(ctx, 'wood'), {}),
      h('g', { 'data-part': 'crate_planks' }, [inkLine([[-W / 2 + 6, -H + 6], [W / 2 - 6, -6]], 4), inkLine([[-W / 2 + 3, -H * 0.5], [W / 2 - 3, -H * 0.5]], 3)])];
  },
  beach_umbrella(ctx, W, H, v, color) {
    const c = cloth(ctx, color);
    // a dome of cloth, scalloped along its edge
    const canopy = [[-W * 0.5, -H * 0.72], [-W * 0.36, -H * 0.88], [-W * 0.16, -H * 0.98], [0, -H], [W * 0.16, -H * 0.98], [W * 0.36, -H * 0.88], [W * 0.5, -H * 0.72], [W * 0.33, -H * 0.76], [W * 0.17, -H * 0.72], [0, -H * 0.76], [-W * 0.17, -H * 0.72], [-W * 0.33, -H * 0.76]];
    const stripes = [smoothCmds([[-W * 0.3, -H * 0.92], [-W * 0.1, -H * 0.99], [-W * 0.13, -H * 0.74], [-W * 0.25, -H * 0.73]], true, null, [0, 1, 3]),
      smoothCmds([[W * 0.1, -H * 0.99], [W * 0.3, -H * 0.92], [W * 0.25, -H * 0.73], [W * 0.13, -H * 0.74]], true, null, [0, 1, 2])];
    return [part('pole', rr(-5, -H * 0.98, 10, H * 0.98, 3), mat(ctx, 'wood'), { flat: true, sw: 3 }),
      part('umbrella', canopy, c, { sharp: [0, 6] }), multiPart('umbrella_stripes', stripes, cloth(ctx, 'white'), { flat: true, flatTone: 0, outline: false })];
  },
  window(ctx, W, H) {
    const lift = H * 0.35;
    const g = cloth(ctx, 'white');
    return [part('window_frame', rr(-W / 2, -H - lift, W, H, 8), mat(ctx, 'wood'), { flat: true, sw: 4 }),
      part('glass', rr(-W * 0.42, -H * 0.93 - lift, W * 0.84, H * 0.86, 5), lightTones(ctx, ctx.light.window), {}),
      h('g', { 'data-part': 'window_bars' }, [inkLine([[0, -H * 0.93 - lift], [0, -H * 0.07 - lift]], 5, g[2]), inkLine([[-W * 0.42, -H * 0.5 - lift], [W * 0.42, -H * 0.5 - lift]], 5, g[2])])];
  },
  door(ctx, W, H, v, color) {
    const c = cloth(ctx, color);
    return [part('door', roundedCmds(rect(-W / 2, -H, W, H), [10, 10, 3, 3]), c, {}),
      multiPart('door_panels', [rr(-W * 0.36, -H * 0.9, W * 0.72, H * 0.34, 6), rr(-W * 0.36, -H * 0.48, W * 0.72, H * 0.34, 6)], c, { flat: true, flatTone: 2, sw: 3 }),
      h('g', { 'data-part': 'knob' }, [h('circle', { cx: num(W * 0.32), cy: num(-H * 0.5), r: '9', fill: paint(['#FFE27A'], ctx)[0], stroke: INK, 'stroke-width': '3' })])];
  },
  table(ctx, W, H) {
    const w = mat(ctx, 'wood');
    return [multiPart('table_legs', [rr(-W * 0.44, -H * 0.86, W * 0.07, H * 0.86, 3), rr(W * 0.37, -H * 0.86, W * 0.07, H * 0.86, 3)], w, { flat: true, flatTone: 2, sw: 3 }),
      part('table', rr(-W / 2, -H, W, H * 0.16, 6), w, {})];
  },
  chair(ctx, W, H) {
    const w = mat(ctx, 'wood');
    return [multiPart('chair_legs', [rr(-W * 0.4, -H * 0.5, W * 0.1, H * 0.5, 3), rr(W * 0.3, -H * 0.5, W * 0.1, H * 0.5, 3)], w, { flat: true, flatTone: 2, sw: 3 }),
      multiPart('chair', [rr(-W * 0.48, -H * 0.56, W * 0.96, H * 0.08, 4), rr(-W * 0.48, -H, W * 0.14, H * 0.46, 5)], w, { sw: 3 })];
  },
  sofa(ctx, W, H, v, color) {
    const c = cloth(ctx, color);
    return [part('sofa_back', rr(-W * 0.46, -H, W * 0.92, H * 0.6, 10), c, { flat: true, flatTone: 2, sw: 3.5 }),
      part('sofa', rr(-W * 0.5, -H * 0.53, W, H * 0.4, 10), c, {}),
      multiPart('sofa_arms', [rr(-W * 0.52, -H * 0.72, W * 0.12, H * 0.6, 10), rr(W * 0.4, -H * 0.72, W * 0.12, H * 0.6, 10)], c, { flat: true, flatTone: 0, sw: 3.5 }),
      multiPart('sofa_feet', [rr(-W * 0.44, -H * 0.13, 18, H * 0.13, 3), rr(W * 0.44 - 18, -H * 0.13, 18, H * 0.13, 3)], mat(ctx, 'wood'), { flat: true, sw: 3 })];
  },
  bed(ctx, W, H, v, color) {
    return [part('bed_frame', roundedCmds([[-W * 0.5, 0], [-W * 0.5, -H], [-W * 0.42, -H], [-W * 0.42, -H * 0.5], [W * 0.5, -H * 0.5], [W * 0.5, 0]], [3, 6, 6, 4, 6, 3]), mat(ctx, 'wood'), { sw: 3.5 }),
      part('pillow', rr(-W * 0.4, -H * 0.82, W * 0.2, H * 0.22, 10), cloth(ctx, 'white'), { flat: true, flatTone: 0, sw: 3 }),
      part('blanket', rr(-W * 0.22, -H * 0.72, W * 0.72, H * 0.34, 8), cloth(ctx, color), {})];
  },
  shelf(ctx, W, H) {
    const w = mat(ctx, 'wood');
    const books = [];
    const cols = ['red', 'blue', 'yellow', 'green'];
    const out = [part('shelf', rr(-W / 2, -H, W, H, 6), w, { flat: true, flatTone: 2, sw: 3.5 }),
      multiPart('boards', [0.3, 0.62, 0.94].map((f) => rr(-W / 2, -H * f, W, 12, 3)), w, { flat: true, flatTone: 0, sw: 3 })];
    for (let i = 0; i < 4; i++) books.push(multiPart('books' + i, [rr(-W * 0.4 + i * W * 0.2, -H * 0.3 - H * 0.2, W * 0.14, H * 0.2, 3), rr(-W * 0.38 + i * W * 0.2, -H * 0.62 - H * 0.18, W * 0.14, H * 0.18, 3)], cloth(ctx, cols[i]), { flat: true, sw: 2.5 }));
    return out.concat(books);
  },
  floor_lamp(ctx, W, H) {
    const out = [];
    const g = glow(ctx, 0, -H * 0.85, W * 1.6);
    if (g) out.push(g);
    out.push(part('lamp_pole', roundedCmds([[-W * 0.4, 0], [W * 0.4, 0], [W * 0.06, -H * 0.06], [W * 0.06, -H * 0.75], [-W * 0.06, -H * 0.75], [-W * 0.06, -H * 0.06]], 3), mat(ctx, 'metal'), { flat: true, sw: 3 }));
    out.push(part('lampshade', roundedCmds([[-W * 0.5, -H * 0.72], [W * 0.5, -H * 0.72], [W * 0.3, -H], [-W * 0.3, -H]], 6), lightTones(ctx, ctx.light.lampsOn ? ctx.light.lampGlow : '#F6E7CF'), {}));
    return out;
  },
  rug(ctx, W, H, v, color) {
    return [part('rug', roundedCmds([[-W * 0.5, 0], [-W * 0.42, -H], [W * 0.42, -H], [W * 0.5, 0]], 10), cloth(ctx, color), { flat: true, sw: 3 }),
      h('g', { 'data-part': 'rug_stripe' }, [inkLine([[-W * 0.36, -H * 0.5], [W * 0.36, -H * 0.5]], 4, cloth(ctx, color)[0])])];
  },
  potted_plant(ctx, W, H) {
    const leaves = [];
    for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.45; leaves.push(smoothCmds([[0, -H * 0.38], [Math.cos(a) * W * 0.6 - 8, -H * 0.38 + Math.sin(a) * H * 0.6], [Math.cos(a) * W * 0.66, -H * 0.38 + Math.sin(a) * H * 0.66], [Math.cos(a) * W * 0.6 + 8, -H * 0.38 + Math.sin(a) * H * 0.6]], true, null, [0])); }
    return [multiPart('plant', leaves, mat(ctx, 'leaf'), { sw: 3 }), part('pot', roundedCmds([[-W * 0.36, -H * 0.4], [W * 0.36, -H * 0.4], [W * 0.26, 0], [-W * 0.26, 0]], 6), mat(ctx, 'brick'), {})];
  }
};

export const PIECE_IDS = Object.keys(PIECE_DRAW);

// a piece in local coordinates (bottom centre at 0,0) for a context { catalog, light, far, farFade }
// lit pieces whose drawing has no lamp of its own get a soft halo around their windows when lampsOn
const LIT_HALO = { building: [0.55, 0.6], house: [0.36, 0.5], shop: [0.4, 0.42], window: [0.62, 0.48] };

// ctx.mirror: the scene shows the piece flipped (scale(-1,1)), so its shade is drawn on the other side
export function drawPiece(pieceId, variant, color, ctx) {
  if (ctx.mirror) return withMirror(() => drawPiece(pieceId, variant, color, Object.assign({}, ctx, { mirror: false })));
  const def = ctx.catalog.pieces[pieceId];
  let kids = PIECE_DRAW[pieceId](ctx, def.width, def.height, variant, color || def.defaultColor);
  const halo = LIT_HALO[pieceId];
  if (halo && def.lit && ctx.light.lampsOn) {
    const hh = pieceId === 'window' ? def.height * 1.35 : (variant === 'short' ? def.height * 0.55 : (variant === 'wide' ? def.height * 0.62 : def.height));
    const g = glow(ctx, 0, -hh * halo[1], def.width * halo[0]);
    if (g) kids = [g].concat(kids);
  }
  return h('g', { 'data-piece': pieceId }, kids.filter(Boolean));
}

// ---------- skies ----------

export function drawSky(lightId, ctx, seedKey) {
  const L = ctx.catalog.lights[lightId];
  const horizon = ctx.catalog.stage.horizonY;
  const b1 = horizon * 0.36;
  const b2 = horizon * 0.68;
  const wave = (y, n, amp, seed) => {
    const r = seededRandom(seed);
    const out = [];
    for (let i = 0; i <= n; i++) out.push([(i * 1920) / n, y + (r() - 0.5) * amp]);
    return out;
  };
  // a band from the top of the sky down to a soft wavy edge (its corners stay square, off the edges)
  const band = (edge, color, name) => {
    const k = [[0, 0], [1920, 0]].concat(edge.slice().reverse());
    return h('g', { 'data-part': name }, [h('path', { d: cmdsD(smoothCmds(k, true, null, [0, 1, 2, k.length - 1])), fill: color })]);
  };
  const kids = [
    h('rect', { x: '0', y: '0', width: '1920', height: num(horizon + 300), fill: L.sky[2] }),
    band(wave(b2, 6, 36, 'sky2'), L.sky[1], 'sky_band'),
    band(wave(b1, 5, 30, 'sky1'), L.sky[0], 'sky_top')
  ];
  const sky = h('g', { 'data-part': 'sky' }, kids);
  const out = [sky];
  if (L.stars) {
    const r = seededRandom('stars:' + (seedKey || ''));
    const polys = [];
    for (let i = 0; i < 26; i++) {
      const x = 40 + r() * 1840;
      const y = 30 + r() * (horizon - 140);
      const s = 6 + r() * 8;
      polys.push(h('path', { d: cmdsD(star4(x, y, s, s * 0.3)), fill: '#FFF8D6' }));
    }
    out.push(h('g', { 'data-part': 'stars' }, polys));
  }
  if (L.celestial) {
    const c = L.celestial;
    const tones = [mix(c.color, '#FFFFFF', 0.45), c.color, mix(c.color, '#F2826B', c.kind === 'sun' ? 0.25 : 0)];
    if (c.kind === 'sun') {
      const rays = [];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        rays.push(h('path', { d: cmdsD(tubeCmds([[c.x + Math.cos(a) * c.r * 1.18, c.y + Math.sin(a) * c.r * 1.18], [c.x + Math.cos(a) * c.r * 1.5, c.y + Math.sin(a) * c.r * 1.5]], [c.r * 0.12, c.r * 0.04])), fill: c.color }));
      }
      out.push(h('g', { 'data-part': 'sunrays' }, rays));
      out.push(part('sun', ellipseCmds(c.x, c.y, c.r, c.r), tones, { sw: 4 }));
    } else {
      const moon = [];
      for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + (i / 6) * Math.PI; moon.push([c.x + Math.cos(a) * c.r, c.y + Math.sin(a) * c.r]); }
      for (let i = 5; i >= 1; i--) { const a = -Math.PI / 2 + (i / 6) * Math.PI; moon.push([c.x + Math.cos(a) * c.r * 0.35 - c.r * 0.05, c.y + Math.sin(a) * c.r * 0.92]); }
      out.push(part('moon', moon, tones, { sw: 4, sharp: [0, 6] }));
    }
  }
  return h('g', { 'data-light': lightId }, out);
}

// ---------- bases: far backdrop and ground ----------

function groundTop(baseId, ctx) {
  if (baseId === 'beach') return 720;
  if (baseId === 'room') return 720;
  return ctx.catalog.stage.horizonY;
}

// a long shape whose two ends sit on the line y (hills, ridges of trees): curves above, the base straight
function ridge(points) { return smoothCmds(points, true, null, [0, points.length - 1]); }

function farBackdrop(baseId, fctx) {
  const hz = fctx.catalog.stage.horizonY;
  const r = seededRandom('far:' + baseId);
  switch (baseId) {
    case 'city': {
      const out = [];
      let x = -40;
      while (x < 1960) {
        const w = 90 + r() * 110;
        const hh = 90 + r() * 170;
        out.push(roundedCmds(rect(x, hz - hh, w - 10, hh + 4), [6, 6, 2, 2]));
        x += w;
      }
      return [multiPart('skyline', out, mat(fctx, 'concrete'), { sw: 3 })];
    }
    case 'forest': {
      const out = [];
      for (let x = -40; x < 1980; x += 70 + r() * 30) { const hh = 110 + r() * 90; out.push(ridge(soft([[x - 50, hz + 4], [x - 22, hz - hh * 0.45], [x, hz - hh], [x + 22, hz - hh * 0.45], [x + 50, hz + 4]], [2], 14))); }
      return [multiPart('treeline', out, mat(fctx, 'pine'), { sw: 3 })];
    }
    case 'beach': {
      const t = mat(fctx, 'water');
      return [part('sea', roundedCmds([[0, hz - 6], [1920, hz - 10], [1920, 724], [0, 724]], 4), t, { sw: 3 }),
        h('g', { 'data-part': 'waves' }, [inkLine([[200, 670], [300, 664], [400, 670]], 4, t[0]), inkLine([[900, 690], [1000, 684], [1100, 690]], 4, t[0]), inkLine([[1500, 668], [1600, 662], [1700, 668]], 4, t[0])])];
    }
    case 'mountain': {
      const peaks = [];
      const caps = [];
      for (let i = 0; i < 5; i++) {
        const cx = 180 + i * 400 + r() * 80;
        const hh = 200 + r() * 140;
        const w = 300 + r() * 100;
        peaks.push(ridge(soft([[cx - w, hz + 4], [cx - w * 0.5, hz - hh * 0.5], [cx, hz - hh], [cx + w * 0.5, hz - hh * 0.5], [cx + w, hz + 4]], [2], 26)));
        caps.push(soft([[cx - w * 0.22, hz - hh * 0.78], [cx, hz - hh], [cx + w * 0.22, hz - hh * 0.78], [cx + w * 0.08, hz - hh * 0.72], [cx - w * 0.06, hz - hh * 0.8]], [1], 22));
      }
      return [multiPart('peaks', peaks, mat(fctx, 'rock'), { sw: 3 }), multiPart('snowcaps', caps, mat(fctx, 'snow'), { flat: true, flatTone: 0, sw: 3 })];
    }
    case 'park': {
      return [multiPart('hills', [ridge([[-100, hz + 4], [200, hz - 120], [520, hz - 150], [800, hz + 4]]), ridge([[1100, hz + 4], [1400, hz - 110], [1700, hz - 140], [2020, hz + 4]])], mat(fctx, 'grass'), { sw: 3 })];
    }
    case 'countryside': {
      const hills = [ridge([[-100, hz + 4], [140, hz - 110], [300, hz - 160], [470, hz - 110], [700, hz + 4]]), ridge([[500, hz + 4], [780, hz - 85], [1000, hz - 120], [1220, hz - 85], [1450, hz + 4]]),
        ridge([[1250, hz + 4], [1480, hz - 115], [1650, hz - 170], [1830, hz - 115], [2050, hz + 4]])];
      return [multiPart('rolling_hills', hills, mat(fctx, 'grass'), { sw: 3 }),
        h('g', { 'data-part': 'fields' }, [inkLine([[180, hz - 60], [300, hz - 44], [420, hz - 20]], 4, mat(fctx, 'dirt')[0]), inkLine([[1500, hz - 70], [1625, hz - 54], [1750, hz - 30]], 4, mat(fctx, 'dirt')[0])])];
    }
    case 'room': {
      const wall = mat(fctx, 'wall');
      return [part('wall', rect(0, 0, 1920, 724), wall, { flat: true, flatTone: 0, outline: false, round: 0 }),
        multiPart('wall_shade', [roundedCmds([[0, 0], [260, 0], [200, 640], [0, 640]], [0, 4, 4, 0]), roundedCmds([[1700, 0], [1920, 0], [1920, 640], [1760, 640]], [4, 0, 0, 4])], wall, { flat: true, flatTone: 1, outline: false }),
        multiPart('wainscot', [roundedCmds(rect(0, 640, 1920, 84), [3, 3, 0, 0])], wall, { flat: true, flatTone: 2, sw: 4 }),
        h('g', { 'data-part': 'wall_lines' }, [inkLine([[480, 0], [480, 640]], 3, wall[2]), inkLine([[1440, 0], [1440, 640]], 3, wall[2])])];
    }
    default: return [];
  }
}

// the ground: one flat colour, a softer light band under the horizon and its flat shade in soft waves below
function groundFill(top, tones, seed) {
  const r = seededRandom(seed);
  const kids = [h('path', { d: 'M0,' + num(top) + 'L1920,' + num(top) + 'L1920,1080L0,1080Z', fill: tones[1] })];
  kids[0].silhouette = true;
  const span = 1080 - top;
  const wave = (y, amp, n) => { const out = []; for (let i = 0; i <= n; i++) out.push([(i * 1920) / n, y + (r() - 0.5) * amp]); return out; };
  const shade = celTone(tones, 2);
  if (shade !== tones[1]) {
    const edge = wave(top + span * 0.58, span * 0.16, 5);
    const k = edge.concat([[1920, 1080], [0, 1080]]);
    const n = h('path', { d: cmdsD(smoothCmds(k, true, null, [0, edge.length - 1, edge.length, edge.length + 1])), fill: shade });
    n.shade = true;
    kids.push(n);
  }
  const light = mix(tones[1], tones[0], 0.35);
  const out = [h('g', { 'data-part': 'ground' }, kids)];
  if (shade !== tones[1]) {
    const lo = wave(top + span * 0.2, span * 0.08, 4);
    const k = [[0, top], [1920, top]].concat(lo.slice().reverse());
    out.push(h('g', { 'data-part': 'ground_light' }, [h('path', { d: cmdsD(smoothCmds(k, true, null, [0, 1, 2, k.length - 1])), fill: light })]));
  }
  return out;
}

export function drawBase(baseId, ctx, fctx) {
  const B = ctx.catalog.bases[baseId];
  const out = [];
  const farKids = farBackdrop(baseId, baseId === 'room' ? ctx : fctx);
  if (farKids.length) out.push(h('g', { 'data-base-far': B.far }, farKids));
  const top = groundTop(baseId, ctx);
  const gt = mat(ctx, B.ground);
  const ground = groundFill(top, gt, 'ground:' + baseId);
  ground.push(h('g', { 'data-part': 'horizon' }, [inkLine([[0, top], [1920, top]], 4)]));
  out.push(h('g', { 'data-part': 'ground_all' }, ground));
  const acc = B.groundAccent ? mat(ctx, B.groundAccent) : null;
  if (baseId === 'city') {
    out.push(part('road', roundedCmds(rect(0, 975, 1920, 105), [4, 4, 0, 0]), acc, { sw: 4 }));
    const dashes = [];
    for (let x = 40; x < 1920; x += 200) dashes.push(rr(x, 1022, 110, 12, 5));
    out.push(multiPart('road_lines', dashes, paint(ctx.catalog.palettes.clothing.yellow.tones, ctx), { flat: true, outline: false }));
    out.push(part('curb', roundedCmds(rect(0, 958, 1920, 18), 4), mat(ctx, 'concrete'), { flat: true, flatTone: 2, sw: 3 }));
    const tiles = [];
    for (let x = 120; x < 1920; x += 240) tiles.push(inkLine([[x, top + 40], [x - 30, 958]], 3, gt[2]));
    out.push(h('g', { 'data-part': 'tiles' }, tiles));
  } else if (baseId === 'beach') {
    out.push(part('shore', [[0, 718], [960, 716], [1920, 714], [1920, 748], [1300, 756], [700, 742], [0, 752]], acc, { flat: true, flatTone: 0, sw: 3, sharp: [0, 2, 3, 6] }));
    out.push(h('g', { 'data-part': 'foam' }, [inkLine([[0, 752], [700, 742], [1300, 756], [1920, 748]], 5, '#FFFFFF')]));
  } else if (baseId === 'mountain') {
    out.push(multiPart('ground_rocks', [lumps(300, 990, 60, 26, 3, 0.12, 0.3), lumps(1250, 1020, 80, 30, 4, 0.1, 0.2), lumps(1700, 950, 40, 18, 3, 0.12, 0.5)], acc, { sw: 3 }));
  } else if (baseId === 'room') {
    const lines = [];
    for (let y = 760; y < 1080; y += 60) lines.push(inkLine([[0, y], [1920, y]], 3, gt[2]));
    out.push(h('g', { 'data-part': 'floorboards' }, lines));
  } else if (acc && (B.groundAccent === 'dirt')) {
    out.push(part('path', [[0, 870], [700, 864], [1300, 872], [1920, 866], [1920, 936], [1200, 944], [600, 938], [0, 944]], acc, { sw: 3, sharp: [0, 3, 4, 7] }));
  }
  return h('g', { 'data-base': baseId }, out);
}
