// Cartoon faces: 17 faces (catalog.faces), blink, talk mouths, blush and beaks. Smooth curves only (D4, A90):
// eyes are soft ellipses with curved lids, pupils circles with a glint, brows tapered curved strokes, mouths open
// curves or closed smooth shapes with tongue and teeth.
import { h, kg, num, INK, inkLine, ellipseCmds, smoothCmds, cmdsD, tubeCmds, clipHalf, mix } from './svg.mjs';

export const FACE_IDS = ['neutral', 'smile', 'grin', 'sad', 'sob', 'annoyed', 'furious', 'wide', 'shocked', 'worried', 'terrified',
  'focused', 'fierce', 'soft', 'adoring', 'sheepish', 'mortified'];

// faces whose own eyes are already closed or squinted: no blink on top of them
export const FACE_CLOSED = { smile: true, grin: true, sob: true, mortified: true };
// how open the mouth is (for beaks)
const FACE_OPEN = { grin: 1, sob: 1, shocked: 1, terrified: 1, wide: 0.5, furious: 0.4, adoring: 0.6, fierce: 0.3 };

function fillD(cmds, fill) { return h('path', { d: cmdsD(cmds), fill }); }

function outlined(cmds, fill, w) {
  return h('path', { d: cmdsD(cmds), fill, stroke: INK, 'stroke-width': num(w), 'stroke-linejoin': 'round' });
}

function circle(x, y, r, fill) {
  return h('circle', { cx: num(x), cy: num(y), r: num(Math.min(r, 14)), fill });
}

function ring(x, y, rx, ry, n) {
  const out = [];
  for (let i = 0; i < n; i++) { const a = -Math.PI / 2 + (i * 2 * Math.PI) / n; out.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]); }
  return out;
}

// a lid of skin over the top of an eye: the eye cut by the line through (x0, y0) and (x1, y1), its edge inked
function lid(A, x, y, rx, ry, dy0, dy1, out) {
  const e = ring(x, y, rx * 1.12, ry * 1.12, 24);
  const y0 = y + dy0 * ry;
  const y1 = y + dy1 * ry;
  const nx = -(y1 - y0);
  const ny = 2 * rx;
  const l = Math.hypot(nx, ny);
  const cut = [];
  const c = clipHalf(e, nx / l, ny / l, (nx * (x - rx) + ny * y0) / l, cut);
  if (c.length < 3) return;
  out.lids.push(fillD(smoothCmds(c, true, null, cut), A.lid));
  out.lines.push(inkLine([[x - rx * 1.02, y0], [x, (y0 + y1) / 2 + ry * 0.06], [x + rx * 1.02, y1]], A.lw * 1.3));
}

// one open eye: white, a shade under it, the outline with a heavier upper lid, the pupil and its glint
function eyeOpen(A, x, y, sc, opt) {
  const o = opt || {};
  const rx = A.er * sc * (o.big || 1);
  const ry = rx * (o.tall || 1.18);
  const shape = ellipseCmds(x, y, rx, ry);
  const whites = [fillD(shape, A.white)];
  const sl = [];
  for (let i = 0; i <= 4; i++) { const a = 0.18 * Math.PI + (i / 4) * 0.64 * Math.PI; sl.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]); }
  for (let i = 3; i >= 1; i--) { const a = 0.18 * Math.PI + (i / 4) * 0.64 * Math.PI; sl.push([x + Math.cos(a) * rx * 0.82, y + ry * 0.28 + Math.sin(a) * ry * 0.48]); }
  whites.push(fillD(smoothCmds(sl, true, null, [0, 4]), A.whiteShade));
  whites.push(h('path', { d: cmdsD(shape), fill: 'none', stroke: INK, 'stroke-width': num(A.lw) }));
  const up = [];
  for (let i = 0; i <= 4; i++) { const a = Math.PI * (1.12 + (i / 4) * 0.76); up.push([x + Math.cos(a) * rx, y + Math.sin(a) * ry]); }
  whites.push(inkLine(up, A.lw * 1.7));
  const pr = rx * (o.pupil || 0.5);
  const px = x + rx * 0.18 + (o.px || 0) * rx;
  const py = y + ry * 0.05 + (o.py || 0) * ry;
  const pupils = [circle(px, py, pr, INK)];
  if (pr > 3) pupils.push(circle(px - pr * 0.35, py - pr * 0.38, Math.max(1.5, pr * (o.glint || 0.34)), A.white));
  if (o.glint2 && pr > 4) pupils.push(circle(px + pr * 0.38, py + pr * 0.36, Math.max(1.2, pr * o.glint2), A.white));
  return { whites, pupils, rx, ry };
}

function eyesPair(A, opt, lids) {
  const near = eyeOpen(A, A.cx + A.ed, A.ey, 1, opt);
  const far = eyeOpen(A, A.cx - A.ed, A.ey, 0.88, opt);
  const pup = kg(A.k + 'pupils', {}, far.pupils.concat(near.pupils));
  const kids = far.whites.concat(near.whites, [pup]);
  if (lids) {
    const out = { lids: [], lines: [] };
    lid(A, A.cx - A.ed, A.ey, far.rx, far.ry, lids[1], lids[0], out);
    lid(A, A.cx + A.ed, A.ey, near.rx, near.ry, lids[0], lids[1], out);
    kids.push(h('g', { 'data-part': 'lids' }, out.lids.concat(out.lines)));
  }
  return h('g', { 'data-part': 'eyes' }, kids);
}

// closed happy eye: a curve bowed upwards (dir -1) or downwards (dir 1)
function arcEye(A, x, y, sc, dir, thick) {
  const r = A.er * sc;
  const p = [];
  for (let i = 0; i <= 4; i++) {
    const a = Math.PI + (i / 4) * Math.PI;
    p.push([x + Math.cos(a) * r, y + dir * Math.sin(a) * r * 0.7 + dir * r * 0.2]);
  }
  return inkLine(p, thick || A.lw * 1.6, INK);
}

// an eye squeezed shut: two curved strokes meeting at a soft point
function squeezeEye(A, x, y, sc, side) {
  const r = A.er * sc;
  return inkLine([[x - r * side, y - r * 0.7], [x + r * 0.05 * side, y - r * 0.3], [x + r * 0.8 * side, y], [x + r * 0.05 * side, y + r * 0.3], [x - r * side, y + r * 0.7]], A.lw * 1.6, INK, [2]);
}

// brow lifts (in eye radii, negative is up) at the end by the nose and at the outer end, and its arch
const BROWS = {
  flat: [0, 0, 0.15], raised: [-0.45, -0.4, 0.25], high: [-0.85, -0.75, 0.3], sad: [-0.4, 0.15, 0.1], worried: [-0.65, 0, 0.15],
  angry: [0.35, -0.25, 0.05], furious: [0.55, -0.35, 0], annoyed: [0.2, -0.05, 0.05], low: [0.32, 0.22, 0], down: [0.55, -0.2, -0.05],
  gentle: [-0.38, -0.22, 0.25], tilted: [-0.55, -0.05, 0.12]
};

function brows(A, kind) {
  const b = BROWS[kind] || BROWS.flat;
  const t = Math.max(4, A.er * 0.32);
  const out = [];
  for (const side of [-1, 1]) {
    const sc = side < 0 ? 0.88 : 1;
    const w = A.er * 1.25 * sc;
    const x = A.cx + side * A.ed * sc;
    // the near brow's inner end is on its left, the far brow's on its right
    const xin = x - side * w / 2;
    const xout = x + side * w / 2;
    const yin = A.by + b[0] * A.er;
    const yout = A.by + b[1] * A.er;
    const mid = [(xin + xout) / 2, (yin + yout) / 2 - b[2] * A.er];
    out.push(h('path', { d: cmdsD(tubeCmds([[xin, yin], mid, [xout, yout]], [t * 0.58, t * 0.5, t * 0.26])), fill: A.brow }));
  }
  return h('g', { 'data-part': 'brows' }, out);
}

// a closed mouth shape through its knots, with the inside, optional tongue and teeth, and the outline
function openMouth(A, knots, tongue, teeth) {
  const shape = smoothCmds(knots, true);
  const kids = [fillD(shape, A.mouth[2])];
  if (tongue) kids.push(h('g', { 'data-part': 'tongue' }, [fillD(smoothCmds(tongue, true), A.mouth[0])]));
  if (teeth) kids.push(h('g', { 'data-part': 'teeth' }, teeth.map((t) => fillD(smoothCmds(t, true, null, [0, 1]), A.white))));
  kids.push(outlined(shape, 'none', A.lw));
  return h('g', { 'data-part': 'mouth' }, kids);
}

function line(A, p, k) { return h('g', { 'data-part': 'mouth' }, [inkLine(p, A.lw * (k || 1.3))]); }

function mouthShape(A, kind) {
  if (A.beak) return null;
  const x = A.mx !== undefined ? A.mx : A.cx + A.ed * 0.3;
  const y = A.my;
  const w = A.mw;
  switch (kind) {
    case 'flat': return line(A, [[x - w * 0.3, y], [x, y + w * 0.02], [x + w * 0.3, y - w * 0.01]]);
    case 'smile': return line(A, [[x - w * 0.38, y - w * 0.02], [x - w * 0.2, y + w * 0.13], [x + w * 0.04, y + w * 0.19], [x + w * 0.24, y + w * 0.12], [x + w * 0.38, y - w * 0.04]]);
    case 'smallSmile': return line(A, [[x - w * 0.25, y], [x, y + w * 0.11], [x + w * 0.25, y - w * 0.02]]);
    case 'crooked': return line(A, [[x - w * 0.22, y + w * 0.04], [x - w * 0.02, y + w * 0.08], [x + w * 0.17, y + w * 0.01], [x + w * 0.26, y - w * 0.08]]);
    case 'sad': return line(A, [[x - w * 0.32, y + w * 0.13], [x, y - w * 0.04], [x + w * 0.32, y + w * 0.12]]);
    case 'tight': return line(A, [[x - w * 0.16, y + w * 0.06], [x - w * 0.02, y + w * 0.01], [x + w * 0.16, y + w * 0.05]], 1.4);
    case 'firm': return line(A, [[x - w * 0.25, y + w * 0.04], [x - w * 0.12, y], [x + w * 0.12, y], [x + w * 0.25, y + w * 0.04]], 1.6);
    case 'wavy': {
      const p = [];
      for (let i = 0; i <= 6; i++) p.push([x - w * 0.36 + (i * w * 0.72) / 6, y + (i % 2 ? -1 : 1) * w * 0.06]);
      return line(A, p, 1.2);
    }
    case 'wobbly': {
      const p = [];
      for (let i = 0; i <= 4; i++) p.push([x - w * 0.2 + (i * w * 0.4) / 4, y + w * 0.02 + (i % 2 ? -1 : 1) * w * 0.035]);
      return line(A, p, 1.4);
    }
    case 'grin': {
      const top = y - w * 0.08;
      return openMouth(A, [[x - w * 0.5, top], [x, top + w * 0.03], [x + w * 0.5, top], [x + w * 0.34, top + w * 0.3], [x, top + w * 0.44], [x - w * 0.34, top + w * 0.3]],
        [[x - w * 0.22, top + w * 0.36], [x - w * 0.08, top + w * 0.27], [x + w * 0.12, top + w * 0.28], [x + w * 0.22, top + w * 0.36], [x, top + w * 0.42]],
        [[[x - w * 0.42, top + w * 0.02], [x + w * 0.42, top + w * 0.02], [x + w * 0.34, top + w * 0.12], [x, top + w * 0.15], [x - w * 0.34, top + w * 0.12]]]);
    }
    case 'openSmile': {
      const top = y - w * 0.02;
      return openMouth(A, [[x - w * 0.34, top], [x, top + w * 0.04], [x + w * 0.34, top - w * 0.02], [x + w * 0.2, top + w * 0.22], [x, top + w * 0.3], [x - w * 0.2, top + w * 0.22]],
        [[x - w * 0.14, top + w * 0.25], [x, top + w * 0.17], [x + w * 0.14, top + w * 0.24], [x, top + w * 0.29]]);
    }
    case 'sob': return openMouth(A, [[x - w * 0.5, y - w * 0.05], [x - w * 0.2, y - w * 0.16], [x + w * 0.2, y - w * 0.08], [x + w * 0.5, y - w * 0.16], [x + w * 0.38, y + w * 0.3], [x, y + w * 0.36], [x - w * 0.38, y + w * 0.28]],
      [[x - w * 0.26, y + w * 0.28], [x - w * 0.08, y + w * 0.16], [x + w * 0.16, y + w * 0.18], [x + w * 0.28, y + w * 0.3], [x, y + w * 0.34]]);
    case 'teeth': {
      const shape = smoothCmds([[x - w * 0.45, y - w * 0.14], [x, y - w * 0.16], [x + w * 0.45, y - w * 0.14], [x + w * 0.42, y + w * 0.04], [x + w * 0.38, y + w * 0.18], [x, y + w * 0.2], [x - w * 0.38, y + w * 0.18], [x - w * 0.42, y + w * 0.04]], true);
      const lines = [inkLine([[x - w * 0.42, y + w * 0.02], [x, y + w * 0.035], [x + w * 0.42, y + w * 0.02]], A.lw * 0.7)];
      for (let i = -2; i <= 2; i++) lines.push(inkLine([[x + i * w * 0.15, y - w * 0.15], [x + i * w * 0.15, y + w * 0.19]], A.lw * 0.7));
      return h('g', { 'data-part': 'mouth' }, [fillD(shape, A.white)].concat(lines, [outlined(shape, 'none', A.lw)]));
    }
    case 'halfgrin': {
      const shape = smoothCmds([[x - w * 0.34, y + w * 0.04], [x - w * 0.05, y - w * 0.02], [x + w * 0.24, y - w * 0.08], [x + w * 0.42, y - w * 0.16], [x + w * 0.34, y + w * 0.06], [x + w * 0.12, y + w * 0.14], [x - w * 0.14, y + w * 0.12]], true);
      return h('g', { 'data-part': 'mouth' }, [fillD(shape, A.white), inkLine([[x - w * 0.24, y + w * 0.06], [x + w * 0.1, y + w * 0.04], [x + w * 0.36, y - w * 0.05]], A.lw * 0.7), outlined(shape, 'none', A.lw)]);
    }
    case 'o': return h('g', { 'data-part': 'mouth' }, [outlined(ellipseCmds(x, y + w * 0.06, w * 0.13, w * 0.16), A.mouth[2], A.lw)]);
    case 'tall': {
      const s = ellipseCmds(x, y + w * 0.16, w * 0.22, w * 0.36);
      return h('g', { 'data-part': 'mouth' }, [fillD(s, A.mouth[2]), h('g', { 'data-part': 'tongue' }, [fillD(ellipseCmds(x, y + w * 0.38, w * 0.14, w * 0.09), A.mouth[0])]), outlined(s, 'none', A.lw)]);
    }
    case 'wavyOpen': {
      const topL = [];
      const botL = [];
      for (let i = 0; i <= 6; i++) {
        const xx = x - w * 0.45 + (i * w * 0.9) / 6;
        topL.push([xx, y - w * 0.1 + (i % 2 ? -1 : 1) * w * 0.04]);
        botL.push([xx, y + w * 0.3 + (i % 2 ? 1 : -1) * w * 0.04]);
      }
      return openMouth(A, topL.concat(botL.reverse()), null, [
        [[x - w * 0.34, y - w * 0.07], [x + w * 0.34, y - w * 0.07], [x + w * 0.3, y + w * 0.02], [x - w * 0.3, y + w * 0.02]],
        [[x + w * 0.3, y + w * 0.26], [x - w * 0.3, y + w * 0.26], [x - w * 0.34, y + w * 0.18], [x + w * 0.34, y + w * 0.18]]]);
    }
    default: return null;
  }
}

const FACE_SPECS = {
  neutral: { eyes: 'open', brows: 'flat', mouth: 'flat' },
  smile: { eyes: 'happy', brows: 'raised', mouth: 'smile' },
  grin: { eyes: 'squint', brows: 'high', mouth: 'grin' },
  sad: { eyes: 'down', brows: 'sad', mouth: 'sad' },
  sob: { eyes: 'squeeze', brows: 'worried', mouth: 'sob' },
  annoyed: { eyes: 'lidded', brows: 'annoyed', mouth: 'tight' },
  furious: { eyes: 'narrow', brows: 'furious', mouth: 'teeth' },
  wide: { eyes: 'wide', brows: 'raised', mouth: 'o' },
  shocked: { eyes: 'huge', brows: 'high', mouth: 'tall' },
  worried: { eyes: 'dart', brows: 'worried', mouth: 'wavy' },
  terrified: { eyes: 'pin', brows: 'worried', mouth: 'wavyOpen' },
  focused: { eyes: 'focus', brows: 'low', mouth: 'firm' },
  fierce: { eyes: 'hard', brows: 'down', mouth: 'halfgrin' },
  soft: { eyes: 'relaxed', brows: 'gentle', mouth: 'smallSmile' },
  adoring: { eyes: 'shine', brows: 'raised', mouth: 'openSmile' },
  sheepish: { eyes: 'aside', brows: 'tilted', mouth: 'crooked' },
  mortified: { eyes: 'squeeze', brows: 'tilted', mouth: 'wobbly' }
};

function faceEyes(A, kind) {
  const nx = A.cx + A.ed;
  const fx = A.cx - A.ed;
  const y = A.ey;
  switch (kind) {
    case 'happy': return h('g', { 'data-part': 'eyes' }, [arcEye(A, fx, y, 0.88, -1), arcEye(A, nx, y, 1, -1)]);
    case 'squint': return h('g', { 'data-part': 'eyes' }, [arcEye(A, fx, y, 0.9, -1, A.lw * 2.2), arcEye(A, nx, y, 1.05, -1, A.lw * 2.2)]);
    case 'squeeze': return h('g', { 'data-part': 'eyes' }, [squeezeEye(A, fx, y, 0.88, 1), squeezeEye(A, nx, y, 1, -1)]);
    case 'down': return eyesPair(A, { py: 0.3, big: 1.32, tall: 1.3, pupil: 0.62 }, [-0.55, -0.15]);
    // lids: where the lid's edge crosses the eye, inner end then outer end (in eye heights from the centre)
    case 'lidded': return eyesPair(A, { py: 0.25, tall: 0.62 }, [-0.05, 0.1]);
    case 'narrow': return eyesPair(A, { py: 0.1, pupil: 0.45 }, [0.25, -0.35]);
    case 'focus': return eyesPair(A, { py: 0.12, tall: 0.72, pupil: 0.55 }, [-0.3, -0.38]);
    case 'hard': return eyesPair(A, { py: 0.08, tall: 0.86, pupil: 0.5, glint: 0.45 }, [0.2, -0.42]);
    case 'relaxed': return eyesPair(A, { py: 0.22, tall: 0.66, pupil: 0.56 }, [-0.02, 0.02]);
    case 'shine': return eyesPair(A, { big: 1.34, tall: 1.22, pupil: 0.64, glint: 0.46, glint2: 0.2 });
    case 'aside': return eyesPair(A, { big: 0.88, tall: 1.05, pupil: 0.5, px: -0.5, py: 0.12 }, [-0.62, -0.7]);
    case 'wide': return eyesPair(A, { big: 1.38, pupil: 0.4 });
    case 'huge': return eyesPair(A, { big: 1.5, pupil: 0.2 });
    case 'pin': return eyesPair(A, { big: 1.55, pupil: 0.13, tall: 1.3 });
    case 'dart': return eyesPair(A, { big: 1.32, pupil: 0.34, tall: 1.3 });
    default: return eyesPair(A, {});
  }
}

// One face: eyes, brows and mouth. Keys: <k>eyes:<id>, <k>mouth:<id>, <k><id>:pupils.
export function drawFace(faceId, A) {
  const spec = FACE_SPECS[faceId] || FACE_SPECS.neutral;
  const B = Object.assign({}, A, { k: A.k + faceId + ':' });
  const eyes = faceEyes(B, spec.eyes);
  eyes.k = A.k + 'eyes:' + faceId;
  const kids = [brows(B, spec.brows), eyes];
  const m = mouthShape(B, spec.mouth);
  if (m) { m.k = A.k + 'mouth:' + faceId; kids.push(m); }
  return kg(A.k + 'face:' + faceId, {}, kids);
}

export function faceOpenness(faceId) { return FACE_OPEN[faceId] || 0; }

// closed eyes for blinks and faints: two curved lids
export function drawBlink(A) {
  const lidLine = (x, r) => inkLine([[x - r, A.ey], [x, A.ey + r * 0.28], [x + r, A.ey]], A.lw * 1.4);
  const g = kg(A.k + 'blink', { display: 'none' }, [lidLine(A.cx - A.ed, A.er * 0.85), lidLine(A.cx + A.ed, A.er)]);
  g.attrs['data-part'] = 'blink';
  return g;
}

// the blush effect: two soft ovals on the cheeks, under the eyes, the skin mixed half with pink, no outline
export function drawBlush(A, skin, pink) {
  const c = mix(skin, pink, 0.5);
  const y = A.ey + A.er * 1.55;
  const g = kg(A.k + 'blush', { display: 'none', 'data-fx': 'blush' }, [h('g', { 'data-part': 'blush' }, [
    fillD(ellipseCmds(A.cx - A.ed * 0.95, y, A.er * 0.8, A.er * 0.46), c),
    fillD(ellipseCmds(A.cx + A.ed * 1.1, y, A.er * 0.95, A.er * 0.52), c)
  ])]);
  return g;
}

// talk mouths: 0 small, 1 medium, 2 wide; plus shout and whisper
export function drawTalkMouths(A) {
  if (A.beak) return [];
  const x = A.mx !== undefined ? A.mx : A.cx + A.ed * 0.3;
  const y = A.my;
  const w = A.mw;
  const M = A.mouth;
  const make = (key, rx, ry, dy) => {
    const s = smoothCmds([[x - rx, y + dy - ry * 0.2], [x, y + dy - ry], [x + rx, y + dy - ry * 0.25], [x + rx * 0.6, y + dy + ry * 0.75], [x, y + dy + ry], [x - rx * 0.6, y + dy + ry * 0.75]], true);
    const tg = ellipseCmds(x, y + dy + ry * 0.62, rx * 0.5, ry * 0.3);
    return kg(A.k + key, { display: 'none', 'data-part': 'talk' }, [fillD(s, M[2]), fillD(tg, M[0]), outlined(s, 'none', A.lw)]);
  };
  return [
    make('talk0', w * 0.2, w * 0.08, w * 0.02),
    make('talk1', w * 0.28, w * 0.18, w * 0.08),
    make('talk2', w * 0.36, w * 0.28, w * 0.14),
    make('shout', w * 0.55, w * 0.48, w * 0.3),
    make('whisper', w * 0.1, w * 0.07, 0)
  ];
}
