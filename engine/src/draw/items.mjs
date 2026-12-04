// The 10 hand items (catalog.items), centred on (0, 0). Smooth or rounded outlines, one flat shade (D4).
import { h, part, multiPart, paint, inkLine, rect, ellipseCmds, roundedCmds, tubeCmds } from './svg.mjs';
import { star4 } from './effects.mjs';

function T(ctx, group, name) {
  const pal = ctx.catalog.palettes;
  return paint(pal[group][name].tones, ctx);
}

// a rectangle with rounded corners
function itemRect(x, y, w, hh, r) { return roundedCmds(rect(x, y, w, hh), r); }

const ITEM_DRAW = {
  ball(s, c) {
    const r = s / 2;
    return [part('ball', ellipseCmds(0, 0, r, r), T(c, 'clothing', 'red'), {}),
      part('ball_band', [[-r * 0.97, -r * 0.1], [0, -r * 0.2], [r * 0.97, -r * 0.1], [r * 0.97, r * 0.14], [0, r * 0.06], [-r * 0.97, r * 0.14]], T(c, 'clothing', 'white'), { flat: true, flatTone: 0, sw: 2.5, sharp: [0, 2, 3, 5] })];
  },
  book(s, c) {
    const w = s;
    const hh = s * 0.75;
    return [part('book_pages', itemRect(-w * 0.44, -hh * 0.42, w * 0.94, hh * 0.88, 4), T(c, 'clothing', 'white'), { flat: true, flatTone: 0, sw: 3 }),
      part('book', itemRect(-w * 0.5, -hh * 0.5, w * 0.92, hh * 0.9, 6), T(c, 'clothing', 'blue'), { sw: 3.5 })];
  },
  flower(s, c) {
    const r = s * 0.2;
    const petals = [];
    for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2; petals.push(ellipseCmds(Math.cos(a) * r * 1.2, -s * 0.22 + Math.sin(a) * r * 1.2, r * 0.75, r * 0.75)); }
    return [part('stem', tubeCmds([[0, -s * 0.15], [s * 0.03, s * 0.18], [0, s * 0.5]], [3, 3, 3]), T(c, 'materials', 'leaf'), { flat: true, sw: 2.5 }),
      part('leaf', [[0, s * 0.2], [s * 0.14, s * 0.06], [s * 0.3, s * 0.05], [s * 0.22, s * 0.2]], T(c, 'materials', 'leaf'), { sw: 2.5, sharp: [0, 2] }),
      multiPart('petals', petals, T(c, 'clothing', 'pink'), { sw: 2.5 }),
      part('flower_eye', ellipseCmds(0, -s * 0.22, r * 0.6, r * 0.6), T(c, 'clothing', 'yellow'), { sw: 2.5 })];
  },
  letter(s, c) {
    const w = s;
    const hh = s * 0.66;
    return [part('letter', itemRect(-w / 2, -hh / 2, w, hh, 5), T(c, 'clothing', 'white'), { sw: 3 }),
      h('g', { 'data-part': 'letter_flap' }, [inkLine([[-w / 2 + 3, -hh / 2 + 3], [-w * 0.2, -hh * 0.1], [0, hh * 0.08], [w * 0.2, -hh * 0.1], [w / 2 - 3, -hh / 2 + 3]], 3, null, [2])]),
      part('seal', ellipseCmds(0, hh * 0.08, s * 0.1, s * 0.1), T(c, 'clothing', 'red'), { flat: true, sw: 2 })];
  },
  key(s, c) {
    const g = T(c, 'clothing', 'yellow');
    return [part('key', ellipseCmds(-s * 0.28, 0, s * 0.22, s * 0.22), g, { sw: 3 }),
      part('key_shaft', itemRect(-s * 0.08, -s * 0.07, s * 0.58, s * 0.14, 4), g, { flat: true, sw: 3 }),
      part('key_teeth', itemRect(s * 0.28, s * 0.05, s * 0.08, s * 0.15, 2), g, { flat: true, flatTone: 2, sw: 2 })];
  },
  apple(s, c) {
    const r = s / 2;
    return [part('apple', [[0, -r * 0.62], [r * 0.6, -r * 0.9], [r, -r * 0.25], [r * 0.75, r * 0.7], [0, r * 0.95], [-r * 0.75, r * 0.7], [-r, -r * 0.25], [-r * 0.6, -r * 0.9]], T(c, 'clothing', 'red'), { sharp: [0] }),
      part('apple_leaf', [[0, -r * 0.8], [r * 0.18, -r * 1.12], [r * 0.5, -r * 1.25], [r * 0.38, -r * 0.92]], T(c, 'materials', 'leaf'), { flat: true, sw: 2.5, sharp: [0, 2] }),
      part('apple_stem', tubeCmds([[0, -r * 0.62], [r * 0.02, -r * 0.9], [r * 0.1, -r * 1.12]], [2.5, 2.2, 2]), T(c, 'materials', 'trunk'), { flat: true, sw: 2 })];
  },
  gift(s, c) {
    const w = s;
    return [part('gift', itemRect(-w / 2, -w * 0.4, w, w * 0.9, 6), T(c, 'clothing', 'purple'), { sw: 3.5 }),
      multiPart('ribbon', [itemRect(-w * 0.08, -w * 0.4, w * 0.16, w * 0.9, 2), itemRect(-w / 2, -w * 0.05, w, w * 0.14, 2),
        [[0, -w * 0.4], [-w * 0.14, -w * 0.58], [-w * 0.3, -w * 0.62], [-w * 0.32, -w * 0.46], [-w * 0.2, -w * 0.4]],
        [[0, -w * 0.4], [w * 0.2, -w * 0.4], [w * 0.32, -w * 0.46], [w * 0.3, -w * 0.62], [w * 0.14, -w * 0.58]]], T(c, 'clothing', 'yellow'), { flat: true, sw: 2.5, sharp: [0] })];
  },
  cup(s, c) {
    const w = s * 0.8;
    return [part('cup_handle', tubeCmds([[w * 0.36, -s * 0.16], [w * 0.68, -s * 0.12], [w * 0.66, s * 0.12], [w * 0.36, s * 0.16]], [s * 0.055, s * 0.06, s * 0.06, s * 0.055]), T(c, 'clothing', 'white'), { flat: true, sw: 3 }),
      part('cup', roundedCmds([[-w / 2, -s * 0.4], [w / 2, -s * 0.4], [w * 0.4, s * 0.45], [-w * 0.4, s * 0.45]], [3, 3, 9, 9]), T(c, 'clothing', 'white'), { sw: 3.5 }),
      part('coffee', ellipseCmds(0, -s * 0.33, w * 0.45, s * 0.06), T(c, 'clothing', 'brown'), { flat: true, outline: false })];
  },
  map(s, c) {
    const w = s;
    const hh = s * 0.72;
    const panels = [[[-w / 2, -hh / 2], [-w / 6, -hh * 0.42], [-w / 6, hh * 0.58], [-w / 2, hh / 2]], [[-w / 6, -hh * 0.42], [w / 6, -hh / 2], [w / 6, hh / 2], [-w / 6, hh * 0.58]], [[w / 6, -hh / 2], [w / 2, -hh * 0.42], [w / 2, hh * 0.58], [w / 6, hh / 2]]];
    return [multiPart('map', panels.map((p) => roundedCmds(p, 3)), T(c, 'materials', 'sand'), { sw: 3 }),
      h('g', { 'data-part': 'map_mark' }, [inkLine([[-w * 0.3, hh * 0.2], [-w * 0.05, -hh * 0.05], [w * 0.15, hh * 0.1]], 3, T(c, 'clothing', 'red')[1]), inkLine([[w * 0.2, -hh * 0.2], [w * 0.34, -hh * 0.04]], 4, T(c, 'clothing', 'red')[2]), inkLine([[w * 0.34, -hh * 0.2], [w * 0.2, -hh * 0.04]], 4, T(c, 'clothing', 'red')[2])])];
  },
  phone(s, c) {
    const w = s * 0.55;
    return [part('phone', itemRect(-w / 2, -s / 2, w, s, 7), T(c, 'clothing', 'black'), { sw: 3 }),
      part('screen', itemRect(-w * 0.38, -s * 0.4, w * 0.76, s * 0.72, 4), T(c, 'materials', 'glass'), { flat: true, flatTone: 0, outline: false }),
      part('screen_glint', star4(w * 0.15, -s * 0.2, s * 0.09, s * 0.03), T(c, 'clothing', 'white'), { flat: true, flatTone: 0, outline: false })];
  }
};

export const ITEM_IDS = Object.keys(ITEM_DRAW);

export function drawItem(itemId, ctx) {
  const size = ctx.catalog.items[itemId].size;
  const fn = ITEM_DRAW[itemId];
  return h('g', { 'data-item': itemId }, fn(size, ctx));
}

