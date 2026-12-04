// Poses: from an actor at an instant (action, variant, phase, progress, emotion) to joint values and
// root squash/stretch. No DOM. Forward is +x (the drawing mirrors for actors facing left).
import { clamp, lerp, smooth, easeIn, phaseOf, seededRandom, fnv1a, TAU, travelProgress, PHASES } from './core.mjs';

export const RIGS = ['biped', 'quadruped', 'bird'];

// Fluidity (anexo «Estilo afinado y fluidez»)
// Poses blend into the next one during BLEND_MS at every boundary between beats and between phases.
export const BLEND_MS = 200;
// No joint moves more than this, in viewBox px, between two frames at 60 fps (except across scene cuts).
// The fastest motions that are meant to be fast set it: a high jump's take-off (the root alone climbs
// about 36 px per frame with the D9 timing and a 360 px jump) with the arms swinging up, and flips.
// Snaps between poses, which this limit exists to catch, measured 150 to 300 px before blending.
export const MAX_JOINT_STEP_PX = 110;
// A one-frame spike: a joint (or a balloon) that moves more than SPIKE_RATIO times the median step of the
// three frames before and the three after, and more than SPIKE_MIN_PX in absolute terms. None is allowed.
export const SPIKE_RATIO = 3;
export const SPIKE_MIN_PX = 30;
// Standing at rest (the title, idle with any emotion but fear), a knee bends at most this much, in degrees
// between thigh and shin (the spec allows 36 at most): the legs are almost straight (97 % of their length,
// about 28 degrees). Walking, a leg whose foot is on the ground keeps within it all through the beat, from
// the start to the settling (guardRestingKnees); only the leg that swings bends more. A sneak crouches on
// purpose and is not held to it.
export const MAX_REST_KNEE_DEG = 36;
// A walk or a run that starts by turning round does it in a little hop this long (s), both feet off the
// ground and back in place: it is not a step.
export const TURN_HOP_S = 0.15;
// A foot (or paw) resting on the ground never slides faster than this, in viewBox px per second
// (half a pixel per frame at 60 fps). Gait feet are placed in the world; what is left is rounding and the
// small settle of a bird landing from a hop.
export const MAX_FOOT_SLIP = 30;

// ---------- acting: tone, temperament and the body of each emotion (spec 0.2, D5 and D6) ----------
// The catalog says which tone, temperament and emotion each character has; the numbers they act with are
// the engine's, and live here. Factors multiply (1 = as before) and angles add, in degrees: lean and
// head are positive forward and down, as in the poses.

// Temperament: the size and rhythm of the gestures (amp, tempo), the step (lift, bounce, stride and arm
// swing), the resting posture (lean, head and arms), how often it blinks, looks round and has a tic, and
// how slowly it breathes. In dogs and cats it sets the tail, its wag, the ears and the head; in the bird,
// the tail, the head and the hops.
export const TEMPERAMENTS = {
  energetic: {
    amp: 1.25, tempo: 1.25, lift: 1.2, bounce: 1.1, stride: 1, swing: 1.1, lean: -1, head: -2, breath: 0.9,
    arms: { aF: [14, 16], aB: [-24, 16] }, blink: [2, 5], tics: { first: [0.5, 1.2], gap: [2, 3], seconds: 0.6 }, looks: [0.9, 1.8],
    quad: { tail: 50, wag: 16, head: -6, ears: 0.6, pitch: 0 }, bird: { tail: 22, head: -8, pitch: 0, hop: 1.2 }
  },
  calm: {
    amp: 0.85, tempo: 0.85, lift: 1, bounce: 0.9, stride: 1, swing: 0.9, lean: 0, head: 0, breath: 1.25,
    arms: null, blink: [3, 6], tics: { first: [3.5, 6], gap: [6, 10], seconds: 1 }, looks: [3, 5],
    quad: { tail: 18, wag: 0, head: 0, ears: 0, pitch: 0 }, bird: { tail: 8, head: 0, pitch: 0, hop: 0.9 }
  },
  shy: {
    amp: 0.7, tempo: 0.9, lift: 0.8, bounce: 0.85, stride: 0.85, swing: 0.7, lean: 3, head: 7, breath: 1,
    arms: { aF: [-15, 75], aB: [15, 50] }, blink: [1.5, 3.5], tics: { first: [1.5, 3], gap: [3, 6], seconds: 0.8 }, looks: [1.2, 2.4],
    quad: { tail: -18, wag: 0, head: 12, ears: -0.6, pitch: 0 }, bird: { tail: -6, head: 12, pitch: 0, hop: 0.85 }
  },
  grumpy: {
    amp: 0.9, tempo: 0.9, lift: 0.9, bounce: 0.85, stride: 1, swing: 0.6, lean: 2, head: 4, breath: 1.1,
    arms: { aF: [45, 165], aB: [50, 160] }, blink: [2, 5], tics: { first: [2, 4], gap: [5, 8], seconds: 1 }, looks: [2.5, 4.5],
    quad: { tail: 6, wag: 0, head: 6, ears: -0.4, pitch: 0 }, bird: { tail: 2, head: 6, pitch: 0, hop: 0.8 }
  },
  proud: {
    amp: 1.1, tempo: 1, lift: 1.05, bounce: 1, stride: 1.05, swing: 1.3, lean: -6, head: -6, breath: 1.05,
    arms: { aF: [-38, 88], aB: [-30, 80] }, blink: [2, 5], tics: { first: [2, 4], gap: [5, 8], seconds: 0.9 }, looks: [2, 4],
    quad: { tail: 62, wag: 4, head: -10, ears: 0.8, pitch: 5 }, bird: { tail: 26, head: -12, pitch: 6, hop: 1 }
  },
  clumsy: {
    amp: 1.15, tempo: 1.05, lift: 1.1, liftF: 1.3, liftB: 0.9, bounce: 1.05, stride: 1, swing: 1.1, uneven: 0.35, lean: 1, head: 0, breath: 1,
    arms: { aF: [24, 22], aB: [-34, 6] }, blink: [2, 5], tics: { first: [1.5, 3.5], gap: [4, 7], seconds: 1 }, looks: [1.5, 3],
    quad: { tail: 34, wag: 10, head: 4, ears: 0.2, pitch: 0 }, bird: { tail: 14, head: 4, pitch: 0, hop: 1.05 }
  }
};

// Emotion: a posture applied with weight INTENSITY_K[intensity] (D6), and how the step changes. arms only
// from intensity 2 (a quiet emotion shows in the head and the torso); crouch and the free knees only in
// fear (A78). Animals: tail, head, ears and pitch (dogs and cats), tail, head and wings (the bird).
export const INTENSITY_K = [0, 0.5, 0.8, 1];
export const EMOTION_BODY = {
  neutral: {},
  happy: { lean: -2, head: -6, lift: 1.2, bounce: 1.3, swing: 1.2,
    quad: { tail: 32, head: -8, ears: 0.5, wag: 14 }, bird: { tail: 16, head: -12, wing: 10 } },
  sad: { lean: 8, head: 12, arms: { aF: [2, 4], aB: [-4, 4] }, lift: 0.6, stride: 0.8, swing: 0.4, bounce: 0.8, breath: 1.3,
    quad: { tail: -40, head: 16, ears: -1 }, bird: { tail: -16, head: 16, wing: -6 } },
  angry: { lean: 6, head: 5, hand: 'fist', arms: { aF: [16, 48], aB: [-10, 48] }, lift: 1.1, bounce: 0.8, swing: 0.8,
    quad: { tail: 16, head: 12, ears: -1 }, bird: { tail: 12, head: 14, wing: 16 } },
  surprised: { lean: -5, head: -6, hand: 'open', arms: { aF: [32, 26], aB: [18, 24] },
    quad: { tail: 28, head: -14, ears: 1 }, bird: { tail: 18, head: -14, wing: 24 } },
  scared: { lean: -4, head: 3, hand: 'open', crouch: 0.06, kneesFree: true, arms: { aF: [10, 135], aB: [12, 100] }, stride: 0.8, tempo: 1.15, breath: 0.6,
    quad: { tail: -45, head: 10, ears: -1, crouch: 0.1 }, bird: { tail: -14, head: 12, wing: -4 } },
  determined: { lean: 6, head: 5, hand: 'fist', arms: { aF: [14, 40], aB: [-14, 40] }, stride: 1.1, swing: 1.2,
    quad: { tail: 22, head: 12, ears: 0.6 }, bird: { tail: 10, head: 14, wing: 6 } },
  tender: { lean: -2, head: 7, arms: { aF: [5, 150], aB: [6, 118] }, lift: 0.9, bounce: 0.8,
    quad: { tail: 14, head: 12, ears: -0.3, wag: 6 }, bird: { tail: 6, head: 14, wing: 4 } },
  embarrassed: { lean: 3, head: 10, arms: { aF: [175, 100] }, stride: 0.85, lift: 0.85,
    quad: { tail: -22, head: 16, ears: -0.7 }, bird: { tail: -10, head: 16, wing: -4 } }
};

// limits of the combined step and posture (D6, «Cómo se combinan»)
const CAPS = { stride: [0.7, 1.2], lift: [0.5, 1.4], swing: [0.3, 1.5], bounce: [0.5, 1.6], lean: [-12, 16], head: [-14, 20] };

// the comic exaggeration of a tone (D5); the catalog gives it to the drawing in the mood
export function toneX(mood) { return mood && typeof mood.X === 'number' ? mood.X : 1; }

// (every field moodBody gives, so a pose asked for without a mood, as the registry's samples are, has no NaN)
export const NO_BODY = { temperament: null, amp: 1, lean: 0, head: 0, crouch: 0, kneesFree: false, hand: null, arms: null, armsK: 0, lift: 1, liftF: 1, liftB: 1, uneven: 0, bounce: 1, stride: 1, swing: 1, tempo: 1, breath: 1, quad: { tail: 0, head: 0, ears: 0, wag: 0, crouch: 0, pitch: 0 }, bird: { tail: 0, head: 0, wing: 0, pitch: 0, hop: 1 }, X: 1, tone: 'comedy' };

function emotionPart(emotion, intensity) {
  const E = EMOTION_BODY[emotion] || EMOTION_BODY.neutral;
  const k = INTENSITY_K[intensity] !== undefined ? INTENSITY_K[intensity] : INTENSITY_K[2];
  const f = (v) => (v === undefined ? 1 : 1 + (v - 1) * k);
  const Q = E.quad || {};
  const W = E.bird || {};
  return {
    lean: (E.lean || 0) * k, head: (E.head || 0) * k, crouch: (E.crouch || 0) * k, kneesFree: !!E.kneesFree,
    hand: intensity >= 2 ? (E.hand || null) : null,
    arms: intensity >= 2 && E.arms ? E.arms : null, armsK: intensity >= 2 && E.arms ? k : 0,
    lift: f(E.lift), bounce: f(E.bounce), stride: f(E.stride), swing: f(E.swing), tempo: f(E.tempo), breath: f(E.breath),
    quad: { tail: (Q.tail || 0) * k, head: (Q.head || 0) * k, ears: (Q.ears || 0) * k, wag: (Q.wag || 0) * k, crouch: (Q.crouch || 0) * k },
    bird: { tail: (W.tail || 0) * k, head: (W.head || 0) * k, wing: (W.wing || 0) * k }
  };
}

function lerpArms(a, b, t) {
  if (!a) return b;
  if (!b) return a;
  const out = {};
  for (const s of ['aF', 'aB']) {
    if (a[s] && b[s]) out[s] = [lerp(a[s][0], b[s][0], t), lerp(a[s][1], b[s][1], t)];
    else out[s] = t < 0.5 ? a[s] : b[s];
  }
  return out;
}

function mixPart(a, b, t) {
  const out = {};
  for (const k of Object.keys(a)) {
    const va = a[k];
    const vb = b[k];
    if (typeof va === 'number') out[k] = lerp(va, vb, t);
    else if (k === 'quad' || k === 'bird') out[k] = mixPart(va, vb, t);
    else if (k === 'arms') out[k] = null;
    else out[k] = t < 0.5 ? va : vb;
  }
  // the arms of the two emotions, each with its weight
  const wa = a.arms ? a.armsK * (1 - t) : 0;
  const wb = b.arms ? b.armsK * t : 0;
  if (a.arms && b.arms) { out.arms = lerpArms(a.arms, b.arms, wb / Math.max(1e-6, wa + wb)); out.armsK = wa + wb; }
  else if (a.arms) { out.arms = a.arms; out.armsK = wa; }
  else if (b.arms) { out.arms = b.arms; out.armsK = wb; }
  else out.armsK = 0;
  return out;
}

// The body a mood asks for: temperament and emotion combined (factors multiply, angles add, with the caps),
// the emotion fading from the previous one over BLEND_MS when it changes. mood: { tone, X, temperament,
// emotion, intensity, prev: { emotion, intensity } | null, w }; without a mood, nothing changes.
export function moodBody(mood) {
  if (!mood) return NO_BODY;
  const T = TEMPERAMENTS[mood.temperament] || null;
  let E = emotionPart(mood.emotion || 'neutral', mood.intensity || 2);
  if (mood.prev && mood.w !== undefined && mood.w < 1) E = mixPart(emotionPart(mood.prev.emotion, mood.prev.intensity), E, clamp(mood.w, 0, 1));
  const t = T || {};
  const cap = (k, v) => clamp(v, CAPS[k][0], CAPS[k][1]);
  const Tq = t.quad || {};
  const Tb = t.bird || {};
  const tArms = t.arms || null;
  // the emotion's arms win over the temperament's resting arms, by the emotion's weight
  let arms = tArms;
  if (E.arms) arms = tArms ? lerpArms(tArms, Object.assign({}, tArms, E.arms), E.armsK) : { aF: E.arms.aF, aB: E.arms.aB, k: E.armsK };
  return {
    temperament: mood.temperament || null, amp: t.amp || 1, tempo: (t.tempo || 1) * E.tempo,
    lift: cap('lift', (t.lift || 1) * E.lift), liftF: t.liftF || 1, liftB: t.liftB || 1, uneven: t.uneven || 0,
    bounce: cap('bounce', (t.bounce || 1) * E.bounce), stride: cap('stride', (t.stride || 1) * E.stride), swing: cap('swing', (t.swing || 1) * E.swing),
    lean: cap('lean', (t.lean || 0) + E.lean), head: cap('head', (t.head || 0) + E.head), crouch: E.crouch, kneesFree: E.kneesFree,
    hand: E.hand, arms, armsK: tArms ? 1 : E.armsK, breath: (t.breath || 1) * E.breath,
    quad: { tail: (Tq.tail === undefined ? 25 : Tq.tail) + E.quad.tail, wag: (Tq.wag || 0) + E.quad.wag, head: (Tq.head || 0) + E.quad.head, ears: clamp((Tq.ears || 0) + E.quad.ears, -1, 1), pitch: Tq.pitch || 0, crouch: E.quad.crouch },
    bird: { tail: (Tb.tail === undefined ? 10 : Tb.tail) + E.bird.tail, head: (Tb.head || 0) + E.bird.head, pitch: Tb.pitch || 0, hop: Tb.hop || 1, wing: E.bird.wing },
    X: toneX(mood), tone: mood.tone || 'comedy'
  };
}

function wave01(t, hz) { return Math.sin(t * hz * TAU); }

export function restPose(rig) {
  // (chest: the torso's vertical scale over the hip, for the breathing, D6)
  const p = { rig, x: 0, y: 0, rot: 0, pivot: 0, sx: 1, sy: 1, spin: 1, chest: 1, phase: 'idle', fx: {}, face: {} };
  if (rig === 'biped') {
    Object.assign(p, { crouch: 0, lean: 0, head: 0, aF: [10, 12], aB: [-20, 14], wF: 0, wB: 0, fF: [0.1, 0], fB: [-0.08, 0], toeF: 0, toeB: 0, hand: null, legs: null });
  } else if (rig === 'quadruped') {
    Object.assign(p, { crouch: 0, pitch: 0, head: 0, tail: 25, tailWag: 0, ears: 0, fFF: [0.04, 0], fFB: [-0.04, 0], fBF: [0.04, 0], fBB: [-0.04, 0], mouth: 0, sitting: 0, lying: 0, rear: 0 });
  } else {
    Object.assign(p, { crouch: 0, pitch: 0, head: 0, wingF: 0, wingB: 0, tail: 10, lF: 8, lB: -8, beak: 0, tuck: 0 });
  }
  return p;
}

// volume-preserving squash: sx = 1/sy (A35)
function setSquash(p, sy) { p.sy = sy; p.sx = 1 / sy; return p; }

// Squash and stretch belong only to jump, fall, sit.flop, the start and the stop of a run and the take of a
// reaction (D5): there, how far sy strays from 1 is multiplied by the tone's exaggeration X (comedy: 1).
function setToneSquash(p, sy, X) { return setSquash(p, 1 + (sy - 1) * X); }

export function copyPose(p) {
  const q = {};
  for (const k of Object.keys(p)) {
    const v = p[k];
    q[k] = Array.isArray(v) ? v.slice() : (v && typeof v === 'object' ? Object.assign({}, v) : v);
  }
  return q;
}

const ANGLES = { rot: true };

export function blendPose(a, b, t) {
  const out = copyPose(t < 0.5 ? a : b);
  out.face = Object.assign({}, a.face, b.face);
  for (const k of Object.keys(a)) {
    let va = a[k];
    const vb = b[k];
    if (typeof va === 'number' && typeof vb === 'number') {
      // whole turns are the same pose: blend angles the short way round
      if (ANGLES[k]) { while (va - vb > 180) va -= 360; while (vb - va > 180) va += 360; }
      out[k] = lerp(va, vb, t);
    } else if (Array.isArray(va) && Array.isArray(vb) && va.length === vb.length) out[k] = va.map((x, i) => lerp(x, vb[i], t));
  }
  out.sx = 1 / out.sy;
  return out;
}

// ---------- shared squash curves ----------

function jumpSquash(ph) {
  if (ph.phase === 'anticipation') return 1 - 0.18 * smooth(ph.u);
  if (ph.phase === 'main') {
    const u = ph.u;
    if (u < 0.12) return lerp(0.82, 1.22, u / 0.12);
    if (u < 0.5) return lerp(1.22, 1.0, (u - 0.12) / 0.38);
    if (u < 0.88) return 1;
    return lerp(1, 1.1, (u - 0.88) / 0.12);
  }
  // rubber bounce on landing: squash, overshoot, settle
  const u = ph.u;
  if (u < 0.22) return lerp(1.1, 0.8, u / 0.22);
  if (u < 0.55) return lerp(0.8, 1.07, smooth((u - 0.22) / 0.33));
  if (u < 0.8) return lerp(1.07, 0.98, smooth((u - 0.55) / 0.25));
  return lerp(0.98, 1, smooth((u - 0.8) / 0.2));
}

function fallSquash(ph, variant) {
  if (ph.phase === 'anticipation') return 1 - (variant === 'faint' ? 0.12 : 0.15) * smooth(ph.u);
  if (ph.phase === 'main') {
    const u = ph.u;
    const s0 = variant === 'faint' ? 0.88 : 0.85;
    if (u < 0.15) return lerp(s0, 1.16, u / 0.15);
    if (u < 0.55) return lerp(1.16, 1, (u - 0.15) / 0.4);
    return 1;
  }
  const u = ph.u;
  if (u < 0.2) return lerp(1, 0.8, u / 0.2);
  if (u < 0.6) return lerp(0.8, 1.06, (u - 0.2) / 0.4);
  return lerp(1.06, 1, (u - 0.6) / 0.4);
}

function flopSquash(ph) {
  if (ph.phase === 'anticipation') return 1 - 0.16 * smooth(ph.u);
  if (ph.phase === 'main') {
    const u = ph.u;
    if (u < 0.2) return lerp(0.84, 1.14, u / 0.2);
    if (u < 0.6) return lerp(1.14, 1, (u - 0.2) / 0.4);
    if (u < 0.75) return lerp(1, 0.78, (u - 0.6) / 0.15);
    return lerp(0.78, 1.06, (u - 0.75) / 0.25);
  }
  if (ph.u < 0.4) return lerp(1.06, 0.97, smooth(ph.u / 0.4));
  return lerp(0.97, 1, smooth((ph.u - 0.4) / 0.6));
}

// A run squashes as it pushes off and as it brakes, and runs straight in between (D5). amt: 0.1 (0.14 for
// dash and panic), before the tone's X. Both are measured in seconds (a quarter of a second, less in a
// short run), so even a dash squashes over several frames, never from one frame to the next.
function runSquash(c, amt) {
  const dur = Math.max(0.05, c.dur || 1);
  const t = clamp(c.t === undefined ? clamp(c.p, 0, 1) * dur : c.t, 0, dur);
  const tp = Math.min(0.26, 0.4 * dur);
  const tb = Math.min(0.26, 0.45 * dur);
  if (t < tp) {
    const u = t / tp;
    if (u < 0.45) return lerp(1, 1 - amt * 0.8, smooth(u / 0.45));
    if (u < 0.75) return lerp(1 - amt * 0.8, 1 + amt * 0.6, smooth((u - 0.45) / 0.3));
    return lerp(1 + amt * 0.6, 1, smooth((u - 0.75) / 0.25));
  }
  if (t > dur - tb) {
    const u = (t - (dur - tb)) / tb;
    if (u < 0.4) return lerp(1, 1 - amt, smooth(u / 0.4));
    if (u < 0.75) return lerp(1 - amt, 1 + amt * 0.4, smooth((u - 0.4) / 0.35));
    return lerp(1 + amt * 0.4, 1, smooth((u - 0.75) / 0.25));
  }
  return 1;
}

// The take of a reaction at full strength (intensity 3, and in comedy also surprised or scared at 2): the
// curve of the 0.1 (a dip, a stretch, a damped wobble that settles on 1), before the tone's X.
function takeSquash(p) {
  const dip = 0.1;
  const peak = 0.12;
  if (p < 0.18) return 1 - dip * Math.sin((p / 0.18) * Math.PI * 0.5);
  if (p < 0.32) return lerp(1 - dip, 1 + peak, smooth((p - 0.18) / 0.14));
  if (p < 0.5) return lerp(1 + peak, 1 + peak * 0.25, smooth((p - 0.32) / 0.18));
  if (p < 0.8) return lerp(1 + peak * 0.25, 1, smooth((p - 0.5) / 0.3));
  const v = (p - 0.8) / 0.2;
  return 1 - 0.045 * Math.sin(v * 3 * Math.PI) * (1 - v * 0.6);
}

// Gestures (walk, talk, think, wave, point, give, pick_up, hug and sit.normal) keep the body whole (sy = 1,
// A93): they anticipate with the joints. Before the gesture the body leans back a little and dips; after
// it, it goes a little past and comes back. a is the size in degrees (temperament and tone in it).
function counterMove(p, rig, ph, a) {
  if (ph.phase === 'anticipation') {
    const s = Math.sin(ph.u * Math.PI);
    if (rig === 'biped') { p.lean = (p.lean || 0) - a * s; p.head = (p.head || 0) + a * 0.5 * s; }
    else if (rig === 'quadruped') { p.pitch = (p.pitch || 0) - a * 0.7 * s; p.head = (p.head || 0) + a * 0.6 * s; }
    else { p.pitch = (p.pitch || 0) - a * 0.7 * s; p.head = (p.head || 0) + a * 0.6 * s; p.crouch = (p.crouch || 0) + 0.05 * s; }
  } else if (ph.phase === 'follow') {
    const s = Math.sin(ph.u * Math.PI) * 0.45;
    if (rig === 'biped') p.lean = (p.lean || 0) + a * s;
    else p.pitch = (p.pitch || 0) + a * 0.7 * s;
  }
}

// how big the counter-movements are: the temperament's amplitude, and a little smaller in the quiet tones
function anticipationDeg(c) {
  const B = c.body || NO_BODY;
  return 6 * (B.amp || 1) * (0.7 + 0.3 * toneX(c.mood));
}

function jumpHeight(ph, h) {
  if (ph.phase !== 'main') return 0;
  const u = ph.u;
  return -h * 4 * u * (1 - u);
}

// ---------- biped ----------

// Gait by distance: a foot on the ground keeps its place in the world; a swing carries it one stride
// ahead. Steps are spread over the distance actually travelled, so the root and the steps stay in step.
const SWING_FRAMES = 10;

// the moment (0..1 of the action) when the travelled distance reaches a, found by bisection
function closeStart(action, D, a) {
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (D * travelProgress(action, m) < a) lo = m; else hi = m; }
  return Math.min(hi, 0.98);
}

function gait(c, action, legs, opts) {
  const L = c.dims.legL;
  const D = Math.abs(c.dist || 0);
  const pp = clamp(c.p, 0, 1);
  const d = D * travelProgress(action, pp);
  // A foot rests on the ground for duty of its cycle and swings for the rest: a walk keeps a little
  // double support (duty > 0.5), a run flies between steps (duty < 0.5). The step is as long as a resting
  // foot can hold (duty x step within reach), so the legs swing over several frames, never in a flick.
  // the faster the body goes, the more it flies: a swing lasts at least SWING_FRAMES frames at 60 fps
  let vmax = 0;
  for (let k = 0; k < 40; k++) vmax = Math.max(vmax, travelProgress(action, (k + 1) / 40) - travelProgress(action, k / 40));
  vmax *= (D * 40) / Math.max(0.1, c.dur || 1);
  const span = (vmax * SWING_FRAMES) / 60;
  const reach = Math.max(1, opts.reach);
  const want = Math.min(opts.duty, Math.max(0.1, 1 / (1 + span / (1.9 * reach))));
  // an even number of steps, as close as can be to the wanted length; then the resting share that fits.
  // A mood with shorter steps (D6: shy, sad, scared...) takes more of them: at least one more pair than the
  // plain step, so the difference shows however the steps round (longer steps come in with a longer reach)
  const plain = Math.max(20, (reach * 0.95) / want);
  const stride = Math.min(1, opts.stride || 1);
  let N = Math.max(2, 2 * Math.round(D / (2 * plain * stride)));
  if (stride <= 0.92) N = Math.max(N, Math.max(2, 2 * Math.round(D / (2 * plain))) + 2);
  const s = D > 0 ? D / N : 1;
  const duty = Math.min(opts.duty, Math.max(0.1, (reach * 0.95) / s));
  const w = (1 - duty) * s;
  const ph = phaseOf(action, pp);
  // a swinging foot travels only once it is a pixel off the ground (and stops before it sets down)
  const marginFor = (amp) => (amp > 2 ? clamp(Math.acos(1 - 2 / amp) / (2 * Math.PI), 0.02, 0.2) : 0.2);
  const i = Math.min(N, Math.floor(d / s + 1e-9) + 1);
  const out = { d, D, s, N, i, q: clamp((d - (i - 1) * s) / s, 0, 1), theta: Math.PI * (d / s), feet: {} };
  for (const leg of legs) {
    // (each leg lifts its own height: a clumsy walk lifts one leg more than the other)
    const liftL = opts.lift * (leg.lift || 1);
    const A = liftL * L;
    const m = marginFor(A);
    const mc = marginFor(A * 0.6);
    // a foot lands half a step ahead of where it left, once per two steps; the last one lands at rest
    const landing = (k) => (k >= N ? D + leg.rest * L : leg.base * L + k * s + s / 2);
    let wx = leg.rest * L;
    let lift = 0;
    // (whether the foot is on its way up: it lets go of the body only once it is clear of the ground)
    let up = false;
    for (let k = 1; k <= N && D > 0; k++) {
      if (k % 2 !== leg.parity) continue;
      // a foot leaves when the hip is duty of a step past it (for its first step, past its rest place)
      const a = Math.max(0, Math.min((k - 0.5) * s - w, wx + duty * s));
      const b = Math.min(D, (k - 0.5) * s + w);
      if (d >= b - 1e-9) { wx = landing(k); continue; }
      if (d > a + 1e-9 && b > a) {
        const q = (d - a) / (b - a);
        // the foot peels off and sets down gently (no kick at the knee as the leg leaves straight), and
        // travels only once it is up, so it never slides on the ground
        wx = lerp(wx, landing(k), smooth(clamp((q - m) / (1 - 2 * m), 0, 1)));
        lift = 0.5 * (1 - Math.cos(2 * Math.PI * q)) * liftL * L;
        up = q < 0.5;
      }
      break;
    }
    if (D > 0 && N % 2 !== leg.parity) {
      // the other foot closes the stance: it leaves when the hip has passed it and arrives at rest as
      // the body settles, over the end of the travel and the follow-through
      const a = Math.min(D, (N - 0.5 + duty) * s);
      if (d > a - 1e-9 && pp > closeStart(action, D, a)) {
        const p0 = closeStart(action, D, a);
        // (a quadruped's closing paws, when the body still has ground to cover, keep pace with it and land as
        // it stops, so they never trail out of reach; otherwise they close over the settling time)
        const q = opts.paced && D - a > 0.05 * s ? clamp((d - a) / (D - a), 0, 1) : clamp((pp - p0) / Math.max(1e-6, 1 - p0), 0, 1);
        wx = lerp(landing(N - 1), D + leg.rest * L, smooth(clamp((q - mc) / (1 - 2 * mc), 0, 1)));
        lift = 0.5 * (1 - Math.cos(2 * Math.PI * q)) * liftL * 0.6 * L;
        up = q < 0.5;
      }
    }
    out.feet[leg.key] = { x: wx - d, lift, up };
  }
  return out;
}

// How high the hips can ride over the feet that are down: a resting leg stays almost straight, so the
// body dips a little as the feet spread (a walk's natural bob) and only the swinging leg bends.
// feet: [{ x, lift, hx }] relative to the root; reach: the leg's straight length (hip to ankle or paw)
function hipOverFeet(feet, reach, base, rest) {
  let h = rest;
  for (const f of feet) {
    // (a foot farther than the leg can reach counts as just within it, so nothing jumps)
    const dx = Math.min(Math.abs(f.x - f.hx), reach * 0.95);
    // a foot that starts to lift lets go of the hip quickly (it no longer holds the body up)
    h = Math.min(h, base + 3 * f.lift + Math.sqrt(reach * reach - dx * dx));
  }
  return h;
}

// horizontal reach of a leg whose hip is hipH above the foot, with two segments of length seg
function legReach(seg, hipH) {
  const r = 2 * seg * 0.97;
  return hipH >= r ? 0 : Math.sqrt(r * r - hipH * hipH);
}

// local foot target (leg-length units) that lands at world offset x and height lift once the root
// is squashed (sx, sy) and lifted by pose.y: a resting foot stays exactly where it is
function footTarget(p, L, f) {
  return [f.x / (p.sx || 1) / L, (f.lift + (p.y || 0)) / ((p.sy || 1) * L)];
}

// the straightest a resting leg gets in a bouncy walk (of thigh + shin), and how far above the standing
// height the hip may ride there (of the leg)
const BOUNCE_STRAIGHT = 0.995;
const BOUNCE_RISE = 0.03;

function bipedWalkCycle(p, c, ph, variant, run) {
  const B = c.body || NO_BODY;
  const L = c.dims.legL;
  const lift = { normal: 0.2, sneak: 0.12, strut: 0.32, stomp: 0.26, dash: 0.3, panic: 0.34 }[variant] || 0.2;
  const dm = c.dims;
  const legLen = (dm.thigh + dm.shin) * 0.97;
  // walking, the hip dips at most ~7 % as the feet spread; running (knees bent) the body flies between steps;
  // sneaking, it creeps low
  const low = run ? 0.15 : (variant === 'sneak' ? 0.22 : 0);
  // (a mood with longer steps walks with a longer reach: the resting leg stays as straight, the hips dip more)
  const reach = low ? legReach(dm.thigh, L * (1 - low) - dm.ankleY) : legLen * 0.37 * Math.max(1, B.stride);
  const G = gait(c, run ? 'run' : 'walk', [{ key: 'fB', rest: -0.08, base: 0, parity: 1, lift: B.liftB }, { key: 'fF', rest: 0.1, base: 0, parity: 0, lift: B.liftF }],
    { reach, duty: run ? (variant === 'panic' ? 0.36 : 0.32) : 0.5, lift: lift * (run ? 1.2 : 1) * B.lift, stride: B.stride });
  const hx = dm.hipSep * 0.4;
  // the resting leg stays almost straight: the hips ride over it (and fly a little when both feet are up)
  const feet = [{ x: G.feet.fF.x, lift: G.feet.fF.lift, hx }, { x: G.feet.fB.x, lift: G.feet.fB.lift, hx: -hx }];
  let hipRide = hipOverFeet(feet, legLen, dm.ankleY, L);
  // the bounce of the mood (D6): the dips of the walk scaled about its top (the hip over the resting
  // leg), and a bouncier walk also rides taller over it (legs straighter). The knee guard keeps a resting
  // knee within its cap at the bottom, and the hip never rides past straight legs at the top
  if (!run && variant !== 'sneak' && B.bounce !== 1) {
    const top = dm.ankleY + legLen;
    const legs = dm.thigh + dm.shin;
    const taller = clamp((B.bounce - 1) / 0.3, 0, 1) * (legs * BOUNCE_STRAIGHT - legLen);
    hipRide = top + taller - B.bounce * (top - hipRide);
    hipRide = Math.min(hipRide, hipOverFeet(feet, legs * BOUNCE_STRAIGHT, dm.ankleY, L * 1.1));
  }
  const pp = clamp(c.p, 0, 1);
  const amp = G.D > 0 ? smooth(clamp(pp / 0.3, 0, 1)) * smooth(clamp((1 - pp) / 0.3, 0, 1)) : 0;
  const sw = Math.cos(G.theta) * amp;
  // the arms swing as much as the mood says; a clumsy walk swings them unevenly
  const swF = 26 * B.swing * (1 + (B.uneven || 0) * Math.sin(G.theta * 0.37 + 0.6));
  const swB = 26 * B.swing * (1 - (B.uneven || 0) * Math.sin(G.theta * 0.29 + 1.9));
  // running, the body keeps low and steady (the strides are chosen to be within reach at that height),
  // and never higher than the resting feet allow; walking, it rides over the resting leg
  // (running, it stays low until both feet are back under it at the very end)
  const hold = smooth(clamp(pp / 0.3, 0, 1)) * (1 - smooth(clamp((pp - 0.92) / 0.08, 0, 1)));
  // (a bouncy walk may ride a little above the standing height: straighter legs, never straight)
  p.crouch = run ? low * hold : clamp(1 - Math.min(hipRide, L * (1 + BOUNCE_RISE * amp) * (1 - low * amp)) / L, -BOUNCE_RISE, 0.6);
  if (run) {
    p.lean = (variant === 'panic' ? -4 : 16) * amp;
    p.aF = [lerp(10, -sw * 50 * B.swing + 10, amp), lerp(12, 95, amp)];
    p.aB = [lerp(-20, sw * 50 * B.swing + 10, amp), lerp(14, 95, amp)];
    p.head = -6 * amp;
  } else {
    p.aF = [lerp(10, -sw * swF + 6, amp), 14 + Math.max(0, -sw) * 18 * Math.min(1, B.swing)];
    p.aB = [lerp(-20, sw * swB + 6, amp), 14 + Math.max(0, sw) * 18 * Math.min(1, B.swing)];
  }
  if (variant === 'sneak') {
    p.lean = 14;
    p.aF = [70 + Math.sin(G.theta) * 8 * amp, 120];
    p.aB = [55 - Math.sin(G.theta) * 8 * amp, 125];
    p.wF = -40; p.wB = -40;
    p.toeF = 18; p.toeB = 18;
    p.head = 8;
  }
  if (variant === 'strut') {
    p.lean = -9;
    p.head = -10;
    p.aF = [p.aF[0] * (1 + 0.6 * amp), 30];
    p.aB = [p.aB[0] * (1 + 0.6 * amp), 30];
  }
  if (variant === 'stomp') {
    p.lean = 6;
    p.hand = 'fist';
    p.aF = [p.aF[0] * 0.6 + 20, 80];
    p.aB = [p.aB[0] * 0.6 + 20, 80];
    if (amp > 0.5 && (G.q < 0.08 || G.q > 0.92)) p.fx.dust = 1;
  }
  if (variant === 'dash') {
    // the legs turn into a blur as soon as the body really moves, and come back once it has nearly stopped
    if (amp > 0.05) p.legs = 'blur';
    // the arms stay swept back to the end: the next beat's blend brings them round, slowly enough
    const rise = smooth(clamp(pp / 0.3, 0, 1));
    p.lean = 26 * rise;
    p.aF = [lerp(10, -60, rise), lerp(12, 40, rise)];
    p.aB = [lerp(-20, -70, rise), lerp(14, 30, rise)];
    p.y = -L * 0.06 * amp;
    p.wheel = (G.d / (L * 1.2)) % 1;
  }
  if (variant === 'panic') {
    const f = Math.sin(c.t * 4 * TAU) * amp;
    p.aF = [lerp(10, 150 + f * 25, amp), 30 + f * 25];
    p.aB = [lerp(-20, 150 - f * 25, amp), 30 - f * 25];
    p.head = Math.sin(c.t * 5 * TAU) * 6 * amp;
    p.lean = -4 * amp;
    if (ph.phase === 'main') p.fx.sweat = 1;
  }
  // the mood's posture rides on the step: leaning in, head down or up, fists, a scared crouch (D6)
  p.lean = (p.lean || 0) + B.lean;
  p.head = (p.head || 0) + B.head;
  if (B.hand && !p.hand) p.hand = B.hand;
  if (B.crouch) p.crouch = (p.crouch || 0) + B.crouch * (run ? 0.5 : 1);
  // anticipation and follow-through: lean against the motion, then overshoot (walking, the resting legs
  // stay straight, A78: the body anticipates with the lean, not with the knees)
  if (ph.phase === 'anticipation') {
    p.lean = (p.lean || 0) - 10 * Math.sin(ph.u * Math.PI);
    if (run || variant === 'sneak') p.crouch = (p.crouch || 0) + 0.08 * Math.sin(ph.u * Math.PI);
  }
  // (only fear bends the resting knees, A78)
  p.kneeGuard = !run && variant !== 'sneak' && !B.kneesFree;
  if (ph.phase === 'follow') p.lean = (p.lean || 0) + 12 * Math.sin(ph.u * Math.PI);
  // a little hop while turning round at the start of the beat, so no foot slides while it turns
  if (c.turning && c.t < TURN_HOP_S) p.y = (p.y || 0) - Math.sin((c.t / TURN_HOP_S) * Math.PI) * 14;
  const turnLift = c.turning && c.t < TURN_HOP_S ? Math.sin((c.t / TURN_HOP_S) * Math.PI) * 10 : 0;
  p.gaitFeet = { fF: { x: G.feet.fF.x, lift: G.feet.fF.lift + turnLift }, fB: { x: G.feet.fB.x, lift: G.feet.fB.lift + turnLift } };
  p.gaitInfo = { s: G.s, N: G.N, D: G.D };
}

function bipedJump(p, c, ph, variant) {
  const L = c.dims.legL;
  const hpx = c.heightPx || 220;
  setToneSquash(p, jumpSquash(ph), toneX(c.mood));
  if (ph.phase === 'anticipation') {
    const k = smooth(ph.u);
    p.crouch = 0.32 * k;
    p.lean = 18 * k;
    p.aF = [lerp(10, -22, k), lerp(12, 30, k)];
    p.aB = [lerp(-20, -28, k), lerp(14, 30, k)];
    p.head = 6 * k;
  } else if (ph.phase === 'main') {
    const u = ph.u;
    p.y = jumpHeight(ph, variant === 'cartwheel' ? Math.max(60, hpx * 0.45) : hpx);
    const tuck = Math.sin(u * Math.PI);
    p.aF = [lerp(128, 105, tuck), -10];
    p.aB = [lerp(165, 120, tuck), 10];
    p.fF = [0.15, 0.25 * tuck];
    p.fB = [-0.15, 0.15 * tuck];
    p.crouch = 0.05;
    p.lean = -6;
    if (variant === 'flip' || variant === 'backflip') {
      const dir = variant === 'flip' ? 1 : -1;
      p.rot = dir * 360 * clamp((u - 0.05) / 0.9, 0, 1);
      p.pivot = c.dims.H * 0.5;
      p.fF = [0.35, 0.7 * tuck];
      p.fB = [0.25, 0.62 * tuck];
      p.aF = [lerp(170, 60, tuck), lerp(20, 80, tuck)];
      p.aB = [lerp(160, 50, tuck), lerp(20, 80, tuck)];
      p.crouch = 0.25 * tuck;
      p.head = 15 * tuck;
    } else if (variant === 'spin') {
      p.spin = Math.cos(clamp((u - 0.1) / 0.8, 0, 1) * 2 * TAU);
      // arms straight up, close to the axis, so the turn reads without hands flying around
      p.aF = [lerp(128, 172, Math.min(1, u * 4)), lerp(-10, 0, Math.min(1, u * 4))];
      p.aB = [lerp(165, 172, Math.min(1, u * 4)), 0];
      p.fF = [0.06, 0.2 * tuck];
      p.fB = [-0.02, 0.05];
    } else if (variant === 'cartwheel') {
      p.rot = 360 * u;
      p.pivot = L * 0.95;
      p.aF = [175, 0];
      p.aB = [175, 0];
      p.fF = [0.55, 0.15];
      p.fB = [-0.55, 0.15];
      p.lean = 0;
    } else if (variant === 'split') {
      const k = Math.sin(clamp((u - 0.15) / 0.7, 0, 1) * Math.PI);
      p.fF = [lerp(0.15, 0.95, k), lerp(0.1, 0.62, k)];
      p.fB = [lerp(-0.15, -0.95, k), lerp(0.1, 0.62, k)];
      p.aF = [lerp(125, 120, k), -15];
      p.aB = [lerp(150, 170, k), 0];
      p.crouch = 0.1 * k;
      p.face.mouth = 2;
    } else {
      p.fF = [0.18, 0.35 * tuck];
      p.fB = [-0.12, 0.2 * tuck];
    }
    if (u > 0.85) { p.aF = [lerp(p.aF[0], 60, (u - 0.85) / 0.15), 30]; p.aB = [lerp(p.aB[0], 50, (u - 0.85) / 0.15), 30]; }
    // the arms swing up from where the anticipation left them, over the first part of the flight
    const sw = smooth(Math.min(1, u / 0.45));
    p.aF = [lerp(-22, p.aF[0], sw), lerp(30, p.aF[1], sw)];
    p.aB = [lerp(-28, p.aB[0], sw), lerp(30, p.aB[1], sw)];
    p.lean = lerp(18, p.lean || 0, sw);
    p.crouch = lerp(0.32, p.crouch || 0, smooth(Math.min(1, u / 0.25)));
  } else {
    const k = 1 - smooth(ph.u);
    p.crouch = 0.3 * Math.sin(Math.min(1, ph.u * 1.6) * Math.PI) * 0.9;
    p.aF = [lerp(10, 60, k), 20];
    p.aB = [lerp(-20, 50, k), 20];
    p.lean = 10 * k;
    if (variant === 'split' || variant === 'cartwheel') { p.aF = [lerp(10, 150, k), 10]; p.aB = [lerp(-20, 140, k), 10]; }
  }
}

function bipedWave(p, c, ph, variant) {
  const B = c.body || NO_BODY;
  // the arms come only half way down by the end: the next beat's blend lowers the rest, gently
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - 0.5 * smooth(ph.u) : 1);
  // (the hand waves as fast and as wide as the temperament's tempo and amplitude)
  const osc = ph.phase === 'main' ? wave01(c.t, 3 * B.tempo) * Math.min(1.3, B.amp) : 0;
  p.aF = [lerp(10, 122, k), lerp(12, 30 + osc * 28, k)];
  p.wF = osc * 18 * k;
  p.head = -6 * k;
  if (variant === 'big') {
    p.aB = [lerp(-20, 155, k), lerp(14, 35 - osc * 28, k)];
    p.wB = -osc * 18 * k;
    p.y = ph.phase === 'main' ? -Math.abs(Math.sin(c.t * 3 * B.tempo * Math.PI)) * 22 * Math.min(1, toneX(c.mood) + 0.2) : 0;
    p.face.mouth = 1;
  }
  counterMove(p, 'biped', ph, anticipationDeg(c));
}

function bipedTalk(p, c, ph, variant) {
  const B = c.body || NO_BODY;
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - smooth(ph.u) : 1);
  // the hand beats the words as fast and as wide as the temperament's tempo and amplitude
  const g = ph.phase === 'main' ? Math.sin(c.t * 1.6 * B.tempo * TAU) * B.amp : 0;
  if (variant === 'shout') {
    // (the whole body leans into the shout, and the shoulders pump with it: the body keeps its size, A93)
    p.lean = (16 + 3 * Math.sin(c.t * 6 * TAU) * (ph.phase === 'main' ? 1 : 0)) * k;
    p.head = -8 * k;
    p.aF = [lerp(10, -30, k), lerp(12, 70, k)];
    p.aB = [lerp(-20, -40, k), lerp(14, 70, k)];
    p.hand = 'fist';
    p.crouch = 0.08 * k;
    if (ph.phase === 'main') p.fx.shout = 1;
    p.face.talk = 'shout';
  } else if (variant === 'whisper') {
    // the hand comes only half way down by the end: the next beat's blend lowers the rest, gently
    if (ph.phase === 'follow') { const kf = 1 - 0.5 * smooth(ph.u); p.aF = [lerp(10, 125, kf), lerp(12, 140, kf)]; }
    p.lean = 14 * k;
    p.x = 26 * k;
    if (ph.phase !== 'follow') p.aF = [lerp(10, 125, k), lerp(12, 140, k)];
    p.wF = 20 * k;
    p.crouch = 0.06 * k;
    p.face.talk = 'whisper';
  } else {
    p.aF = [lerp(10, 45 + g * 12, k), lerp(12, 75 + g * 10, k)];
    p.wF = -25 * k;
    p.head = Math.sin(c.t * 2.2 * B.tempo * TAU) * 4 * B.amp * k;
    p.face.talk = 'talk';
  }
  counterMove(p, 'biped', ph, anticipationDeg(c));
}

function aimAngle(c, shoulderUp, shoulderFwd) {
  const tx = (c.targetDx === undefined ? 300 : c.targetDx) - shoulderFwd;
  const ty = (c.targetUp === undefined ? 200 : c.targetUp) - shoulderUp;
  return clamp((Math.atan2(Math.max(20, tx), -ty) * 180) / Math.PI, 40, 175);
}

function bipedPoint(p, c, ph, variant) {
  const d = c.dims;
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - smooth(ph.u) : 1);
  let a = variant === 'up' ? 140 : aimAngle(c, d.legL + d.torsoH * 0.88, d.shoulderF);
  if (variant === 'accuse') {
    p.lean = 10 * k;
    a += ph.phase === 'main' ? Math.sin(c.t * 14 * TAU) * 4 * (c.body ? c.body.amp : 1) : 0;
    p.face.brow = 1;
  }
  if (variant === 'up') { p.lean = -6 * k; p.head = -12 * k; p.face.eyes = 'up'; }
  p.aF = [lerp(10, a, k), lerp(12, 0, k)];
  p.hand = k > 0.5 ? 'point' : null;
  if (ph.phase === 'anticipation') p.aF = [lerp(10, -20, Math.sin(ph.u * Math.PI)), 40];
  counterMove(p, 'biped', ph, anticipationDeg(c));
}

function sittingPose(p, c, seatH) {
  const L = c.dims.legL;
  // on the floor the thighs (and shorts) rest on the ground, not in it
  const hip = Math.max(0, seatH) + Math.max(L * 0.1, c.dims.legW * 0.75 + 6);
  p.crouch = clamp(1 - hip / L, 0, 0.92);
  if (seatH > 4) { p.fF = [0.5, Math.max(0, seatH / L * 0.15)]; p.fB = [0.42, Math.max(0, seatH / L * 0.15)]; }
  else { p.fF = [0.95, 0.06]; p.fB = [0.85, 0.06]; }
  p.lean = -4;
  p.aF = [24, 40];
  p.aB = [18, 40];
  p.seated = 1;
  return p;
}

function bipedSit(p, c, ph, variant) {
  const seat = c.seatTo || 0;
  const target = sittingPose(restPose('biped'), c, seat);
  if (variant === 'flop') {
    setToneSquash(p, flopSquash(ph), toneX(c.mood));
    if (ph.phase === 'anticipation') { p.crouch = 0.1 * smooth(ph.u); }
    else if (ph.phase === 'main') {
      const u = ph.u;
      if (u < 0.4) { p.y = -Math.sin((u / 0.4) * Math.PI * 0.5) * 50; p.aF = [lerp(10, 150, u / 0.4), 20]; p.aB = [lerp(-20, 140, u / 0.4), 20]; }
      else {
        const k = smooth((u - 0.4) / 0.35);
        const b = blendPose(restPose('biped'), target, k);
        Object.assign(p, { crouch: b.crouch, fF: b.fF, fB: b.fB, lean: b.lean });
        p.y = lerp(-50, 0, k);
        p.aF = [lerp(150, 60, k), 30];
        p.aB = [lerp(140, 50, k), 30];
      }
    } else Object.assign(p, { crouch: target.crouch, fF: target.fF, fB: target.fB, lean: target.lean, aF: target.aF, aB: target.aB });
    return;
  }
  if (ph.phase === 'anticipation') { p.lean = 8 * smooth(ph.u); p.head = -4 * Math.sin(ph.u * Math.PI); }
  else {
    const k = ph.phase === 'main' ? smooth(ph.u) : 1;
    const b = blendPose(restPose('biped'), target, k);
    Object.assign(p, { crouch: b.crouch, fF: b.fF, fB: b.fB, lean: b.lean + 12 * Math.sin(k * Math.PI), aF: b.aF, aB: b.aB });
  }
}

function bipedPick(p, c, ph, variant) {
  let k;
  if (ph.phase === 'anticipation') k = 0.3 * smooth(ph.u);
  else if (ph.phase === 'main') k = ph.u < 0.45 ? lerp(0.3, 1, smooth(ph.u / 0.45)) : lerp(1, 0, smooth((ph.u - 0.45) / 0.55));
  else k = 0;
  p.crouch = 0.42 * k;
  p.lean = 48 * k;
  p.aF = [lerp(10, 40, k), lerp(12, 10, k)];
  p.aB = [lerp(-20, 20, k), 20];
  p.head = 10 * k;
  p.fF = [lerp(0.1, 0.28, k), 0];
  if (ph.phase === 'main' && ph.u >= 0.45) {
    const r = smooth((ph.u - 0.45) / 0.55);
    p.aF = [lerp(40, 95, r), lerp(10, 80, r)];
  }
  if (ph.phase === 'follow') { p.aF = [lerp(95, 45, smooth(ph.u)), lerp(80, 60, smooth(ph.u))]; }
  if (variant === 'snatch' && ph.phase !== 'follow') p.fx.speed = 0.6;
  // (it comes up a little past straight and settles: with the lean, not by stretching the body)
  if (ph.phase === 'follow') p.lean = (p.lean || 0) - 4 * Math.sin(ph.u * Math.PI);
}

function bipedGive(p, c, ph, variant) {
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - smooth(ph.u) : 1);
  if (variant === 'toss') {
    if (ph.phase === 'anticipation') { p.aF = [lerp(10, -50, k), 40]; p.lean = -8 * k; }
    else if (ph.phase === 'main') { const u = smooth(Math.min(1, ph.u * 2)); p.aF = [lerp(-50, 140, u), lerp(40, 10, u)]; p.lean = lerp(-8, 10, u); }
    else p.aF = [lerp(140, 10, smooth(ph.u)), 12];
  } else {
    p.aF = [lerp(10, 80, k), lerp(12, 8, k)];
    p.lean = 10 * k;
    p.x = 14 * k;
  }
  counterMove(p, 'biped', ph, anticipationDeg(c));
}

function bipedReceive(p, c, pp) {
  // the receiver reaches for the item near its arrival
  const k = Math.sin(clamp((pp.p - 0.35) / 0.6, 0, 1) * Math.PI * 0.5);
  const back = pp.p > 0.9 ? 1 - (pp.p - 0.9) / 0.1 : 1;
  p.aF = [lerp(10, 75, k * back), lerp(12, 30, k * back)];
}

function lieLift(dims, lie) { return dims && dims.lieLift ? (dims.lieLift[lie] || 0) : 0; }

function lyingPose(p, c, lie) {
  const back = lie !== 'front';
  p.rot = back ? -90 : 90;
  p.pivot = 0;
  p.y = -lieLift(c.dims, lie);
  // on the back, a dazed arm up in the air; face down, the arms lie along the body: never across the face
  p.aF = back ? [105, 35] : [12, 10];
  p.aB = back ? [62, 25] : [-14, 10];
  p.fF = [0.05, 0];
  p.fB = [-0.05, 0];
  // the head turns back up so the face reads above the ground
  p.head = back ? 78 : -78;
  p.lie = lie;
  if (lie === 'faint') { p.face.eyes = 'closed'; p.aF = [125, 45]; p.aB = [55, 30]; }
  return p;
}

function bipedFall(p, c, ph, variant) {
  const lie = variant === 'trip' ? 'front' : (variant === 'faint' ? 'faint' : 'back');
  const target = lyingPose(restPose('biped'), c, lie);
  setToneSquash(p, fallSquash(ph, variant), toneX(c.mood));
  if (ph.phase === 'anticipation') {
    const k = smooth(ph.u);
    if (variant === 'trip') { p.lean = 14 * k; p.fB = [lerp(-0.08, -0.4, k), 0.12 * k]; p.aF = [lerp(10, 90, k), 30]; p.aB = [lerp(-20, 80, k), 30]; }
    else if (variant === 'slip') { p.fF = [lerp(0.1, 0.45, k), 0.15 * k]; p.lean = -12 * k; p.aF = [lerp(10, 120, k), 20]; p.aB = [lerp(-20, 140, k), 20]; p.face.eyes = 'wide'; }
    else { p.lean = Math.sin(ph.u * TAU) * 10; p.face.eyes = 'closed'; p.crouch = 0.08 * k; }
  } else if (ph.phase === 'main') {
    const u = ph.u;
    if (variant === 'faint') {
      const wob = u < 0.5 ? Math.sin((u / 0.5) * TAU * 2) * 12 * (1 - u) : 0;
      const k = smooth(clamp((u - 0.4) / 0.6, 0, 1));
      p.rot = lerp(wob, target.rot, easeIn(k));
      p.pivot = 0;
      p.y = lerp(0, target.y, k);
      p.head = lerp(0, target.head, k);
      p.aF = [lerp(10, target.aF[0], k), 20];
      p.aB = [lerp(-20, target.aB[0], k), 10];
      p.face.eyes = 'closed';
      p.crouch = 0.06 * (1 - k);
    } else {
      const k = easeIn(smooth(u));
      p.rot = lerp(0, target.rot, k);
      p.pivot = 0;
      p.head = lerp(0, target.head, k);
      p.y = lerp(0, target.y, k) + (variant === 'slip' ? -Math.sin(u * Math.PI) * 70 : -Math.sin(u * Math.PI) * 25);
      if (variant === 'slip') { p.fF = [0.7, 0.5 * Math.sin(u * Math.PI)]; p.fB = [0.5, 0.35 * Math.sin(u * Math.PI)]; p.aF = [150, 20]; p.aB = [170, 20]; p.face.eyes = 'wide'; }
      else { p.aF = [lerp(90, 160, k), 10]; p.aB = [lerp(80, 150, k), 10]; p.fB = [-0.25, 0.2]; }
    }
  } else {
    Object.assign(p, { rot: target.rot, pivot: 0, y: target.y, aF: target.aF, aB: target.aB, fF: target.fF, fB: target.fB, head: target.head });
    if (variant === 'faint') p.face.eyes = 'closed';
    if (ph.u < 0.4) p.fx.impact = 1;
  }
}

function bipedHug(p, c, ph, variant, passive) {
  const dist = Math.abs(c.partnerDx || 240);
  const reach = dist * 0.35;
  let k;
  if (ph.phase === 'anticipation') k = 0;
  else if (ph.phase === 'main') k = smooth(Math.min(1, ph.u * 2.5));
  else k = 1 - smooth(ph.u);
  p.x = reach * k - (ph.phase === 'anticipation' ? 10 * Math.sin(ph.u * Math.PI) : 0);
  p.aF = [lerp(10, 85, k), lerp(12, 75, k)];
  p.aB = [lerp(-20, 80, k), lerp(14, 70, k)];
  p.lean = 6 * k;
  p.face.eyes = k > 0.6 ? 'closed' : null;
  if (variant === 'bear' && ph.phase === 'main') {
    const lift = Math.sin(ph.u * Math.PI);
    p.spin = Math.cos(clamp((ph.u - 0.25) / 0.6, 0, 1) * TAU);
    if (passive) p.y = -40 * lift;
    else p.lean = -10 * lift;
  }
  // before going in, the arms open a little and the body leans back (the one who is hugged only waits)
  if (!passive && ph.phase === 'anticipation') {
    const s = Math.sin(ph.u * Math.PI);
    p.aF = [p.aF[0] + 30 * s, p.aF[1]];
    p.aB = [p.aB[0] + 30 * s, p.aB[1]];
  }
  if (!passive) counterMove(p, 'biped', ph, anticipationDeg(c));
}

function bipedThink(p, c, ph, variant) {
  counterMove(p, 'biped', ph, anticipationDeg(c));
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - smooth(ph.u) : 1);
  p.aF = [lerp(10, 62, k), lerp(12, 150, k)];
  p.wF = 20 * k;
  p.aB = [lerp(-20, 30, k), lerp(14, 90, k)];
  p.head = -10 * k;
  p.face.eyes = k > 0.5 ? 'up' : null;
  if (variant === 'idea' && ph.phase === 'main' && ph.u > 0.4) {
    const r = smooth((ph.u - 0.4) / 0.15);
    p.aF = [lerp(62, 135, r), lerp(150, 5, r)];
    p.hand = 'point';
    p.head = lerp(-10, -16, r);
    p.y = -18 * Math.sin(clamp((ph.u - 0.4) / 0.2, 0, 1) * Math.PI);
    p.fx.idea = (ph.u - 0.4) * c.dur;
    p.face.eyes = 'wide';
  }
}

function reactK(ph) {
  if (ph.phase === 'anticipation') return 0.3 * smooth(ph.u);
  if (ph.phase === 'main') return lerp(0.3, 1, smooth(Math.min(1, ph.u * 3)));
  return 1 - 0.3 * smooth(ph.u);
}

// The take, graded by the intensity (D5): 1 moves only the head and the eyes (and leans 3° at most); 2 the
// torso and the arms, without squashing; 3 (and, in comedy, surprised or scared at 2) the whole take, with
// a dip before it. level: 1, 2 or 3 (3 = the whole take).
function bipedReact(p, c, ph, emotion, level) {
  const k = reactK(ph);
  if (level === 1) {
    const H = { surprised: -6, scared: 4, angry: 5, happy: -5, sad: 7, determined: 5, tender: 6, embarrassed: 8 }[emotion] || 0;
    const Ln = { surprised: -3, scared: -3, angry: 3, happy: -2, sad: 3, determined: 3, tender: -1, embarrassed: 2 }[emotion] || 0;
    p.head = H * k;
    p.lean = Ln * k;
    if (emotion === 'surprised') p.face.eyes = k > 0.5 ? 'wide' : null;
    return;
  }
  const g = level === 2 ? 0.7 : 1;
  const L = (a, b) => [lerp(a[0], b[0], k * g), lerp(a[1], b[1], k * g)];
  const rF = [10, 12];
  const rB = [-20, 14];
  if (emotion === 'surprised') { p.aF = L(rF, [118, -22]); p.aB = L(rB, [150, -10]); p.lean = -10 * k * g; p.wF = -30 * k * g; p.hand = 'open'; }
  else if (emotion === 'scared') { p.aF = L(rF, [78, 70]); p.aB = L(rB, [70, 80]); p.lean = -12 * k * g; if (level === 3) p.crouch = 0.12 * k; }
  else if (emotion === 'angry') { p.aF = L(rF, [30, 100]); p.aB = L(rB, [20, 100]); p.hand = 'fist'; p.lean = 10 * k * g; }
  else if (emotion === 'happy') { p.aF = L(rF, [128, -18]); p.aB = L(rB, [155, -10]); p.hand = 'open'; }
  else if (emotion === 'sad') { p.head = 8 * k; p.lean = 10 * k * g; p.aF = L(rF, [2, 2]); p.aB = L(rB, [-2, 2]); if (level === 3) p.crouch = 0.06 * k; }
  else if (emotion === 'determined') { p.aF = L(rF, [34, 112]); p.aB = L(rB, [18, 100]); p.hand = 'fist'; p.lean = 8 * k * g; p.head = 4 * k; }
  else if (emotion === 'tender') { p.aF = L(rF, [5, 150]); p.aB = L(rB, [6, 118]); p.head = 8 * k; p.lean = -3 * k * g; }
  else if (emotion === 'embarrassed') { p.aF = L(rF, [175, 100]); p.head = 10 * k; p.lean = 4 * k * g; }
  else p.head = 3 * k;
  // the little dip before the whole take, and its way back up, in one curve
  if (level === 3) {
    if (ph.phase === 'anticipation') p.crouch = (p.crouch || 0) + 0.1 * smooth(ph.u);
    else if (ph.phase === 'main') p.crouch = (p.crouch || 0) + 0.1 * (1 - smooth(Math.min(1, ph.u * 3)));
  }
}

// ---------- quadruped ----------

function quadGait(p, c, ph, variant, run) {
  const B = c.body || NO_BODY;
  const Q = B.quad || NO_BODY.quad;
  const L = c.dims.legL;
  const dm = c.dims;
  const pw = dm.legW / 2 + 4.5;
  const legLen = dm.seg * 2 * 0.97;
  // a gallop runs low with bent legs and flies between strides; a walk keeps the legs almost straight
  const low = run ? 0.2 : (variant === 'sneak' ? 0.3 : 0);
  const reach = low ? legReach(dm.seg, L * (1 - low) - pw) : legLen * 0.37 * Math.max(1, B.stride);
  // (the mood lifts the paws more or less; a clumsy one lifts one diagonal more than the other)
  const G = gait(c, run ? 'run' : 'walk', [
    { key: 'fFB', rest: -0.04, base: -0.04, parity: 1, lift: B.liftB }, { key: 'fBF', rest: 0.04, base: 0.04, parity: 1, lift: B.liftF },
    { key: 'fFF', rest: 0.04, base: 0.04, parity: 0, lift: B.liftF }, { key: 'fBB', rest: -0.04, base: -0.04, parity: 0, lift: B.liftB }
  ], { reach, duty: run ? 0.2 : 0.3, lift: (run ? 0.14 : 0.2) * B.lift, paced: !run, stride: B.stride });
  // (a quadruped's paw targets are measured from its own hip)
  // walking, the front and the back of the body each ride over their own resting legs (the body tilts a
  // little), so every leg on the ground stays almost straight
  const legsOf = (keys) => keys.map((k) => ({ x: G.feet[k].x, lift: G.feet[k].lift, hx: 0 }));
  const hipF = hipOverFeet(legsOf(['fFF', 'fFB']), legLen, pw, L);
  const hipB = hipOverFeet(legsOf(['fBF', 'fBB']), legLen, pw, L);
  const pp = clamp(c.p, 0, 1);
  const amp = G.D > 0 ? smooth(clamp(pp / 0.3, 0, 1)) * smooth(clamp((1 - pp) / 0.3, 0, 1)) : 0;
  const hold = smooth(clamp(pp / 0.3, 0, 1)) * (1 - smooth(clamp((pp - 0.92) / 0.08, 0, 1)));
  const capH = L * (1 - low * amp);
  const hB = Math.min(hipB, capH);
  const hF = Math.min(hipF, capH);
  // (running or sneaking, the body keeps one steady crouch; walking it rides over the resting legs)
  const steady = run || variant === 'sneak';
  // (sneaking, the body is already low when the first paw leaves, so every resting paw stays in reach)
  // (and it stands up again once the paws are back under it, so the next beat starts on straight legs)
  const crept = smooth(clamp(pp / 0.2, 0, 1)) * (1 - smooth(clamp((pp - 0.86) / 0.14, 0, 1)));
  // (and lower still if a resting paw would otherwise trail out of reach)
  const sneakLow = Math.max(low * crept, clamp(1 - Math.min(hF, hB) / L, 0, 0.6));
  p.crouch = run ? low * hold : (variant === 'sneak' ? sneakLow : clamp(1 - hB / L, 0, 0.6));
  const walkPitch = steady ? 0 : (Math.asin(clamp((hF - hB) / Math.max(1, dm.hipF[0] - dm.hipB[0]), -0.15, 0.15)) * 180) / Math.PI;
  // the mood's tail, ears and head (D6): high and wagging, low and still...
  p.tail = Q.tail === undefined ? 25 : Q.tail;
  p.ears = Q.ears || 0;
  p.head = Q.head || 0;
  if (run) {
    p.pitch = Math.sin(G.theta) * 6 * amp;
    p.ears = -amp;
    p.tail = lerp(p.tail, 5, amp);
  } else {
    p.tailWag = Math.sin(c.t * 4 * B.tempo * TAU) * (14 + 0.5 * (Q.wag || 0)) * amp * clamp((p.tail + 40) / 65, 0.2, 1);
  }
  if (variant === 'sneak') { p.tail = -10; p.head = 10; p.ears = -1; }
  p.pitch = (p.pitch || 0) + walkPitch;
  if (variant === 'strut') { p.tail = 70; p.head = -12; p.pitch = 6 * amp; p.tailWag = Math.sin(c.t * 5 * TAU) * 20; }
  if (variant === 'stomp') { p.tail = 40; p.tailWag = 0; if (amp > 0.5 && (G.q < 0.08 || G.q > 0.92)) p.fx.dust = 1; }
  if (variant === 'dash') {
    // flying gallop: legs stretched fore and aft, body racing just above the ground
    p.tail = lerp(25, 0, amp); p.pitch = -4 * amp;
    const fly = amp;
    // the paws leave the ground before they stretch out, so none slides while it is still down
    const fx2 = fly * fly;
    const st = Math.sin(c.t * 6 * TAU) * 0.08 * fx2;
    G.feet.fFF = { x: lerp(G.feet.fFF.x, 0.75 * L, fx2) + st * L, lift: lerp(G.feet.fFF.lift, 0.35 * L, fly) };
    G.feet.fFB = { x: lerp(G.feet.fFB.x, 0.6 * L, fx2) + st * L, lift: lerp(G.feet.fFB.lift, 0.3 * L, fly) };
    G.feet.fBF = { x: lerp(G.feet.fBF.x, -0.75 * L, fx2) - st * L, lift: lerp(G.feet.fBF.lift, 0.35 * L, fly) };
    G.feet.fBB = { x: lerp(G.feet.fBB.x, -0.6 * L, fx2) - st * L, lift: lerp(G.feet.fBB.lift, 0.3 * L, fly) };
    p.y = -L * 0.3 * fly;
  }
  if (variant === 'panic') { p.ears = amp; p.tail = lerp(25, 80, amp); p.mouth = 0.8 * amp; if (ph.phase === 'main') p.fx.sweat = 1; p.head = Math.sin(c.t * 5 * TAU) * 6 * amp; }
  if (ph.phase === 'anticipation') {
    if (run || variant === 'sneak') p.crouch = (p.crouch || 0) + 0.15 * Math.sin(ph.u * Math.PI);
    else p.head = (p.head || 0) + 8 * Math.sin(ph.u * Math.PI);
  }
  if (ph.phase === 'follow') p.pitch = (p.pitch || 0) - 6 * Math.sin(ph.u * Math.PI);
  // (a proud dog walks chest up; a scared one low)
  p.pitch = (p.pitch || 0) + (Q.pitch || 0);
  if (Q.crouch) p.crouch = (p.crouch || 0) + Q.crouch * (run ? 0.5 : 1);
  p.kneeGuard = !run && variant !== 'sneak' && !B.kneesFree;
  if (c.turning && c.t < TURN_HOP_S) p.y = (p.y || 0) - Math.sin((c.t / TURN_HOP_S) * Math.PI) * 10;
  const turnLift = c.turning && c.t < TURN_HOP_S ? Math.sin((c.t / TURN_HOP_S) * Math.PI) * 8 : 0;
  p.gaitFeet = {};
  for (const k of ['fFF', 'fFB', 'fBF', 'fBB']) p.gaitFeet[k] = { x: G.feet[k].x, lift: G.feet[k].lift + turnLift, up: G.feet[k].up };
  p.gaitInfo = { s: G.s, N: G.N, D: G.D };
}

function quadJump(p, c, ph, variant) {
  setToneSquash(p, jumpSquash(ph), toneX(c.mood));
  const hpx = c.heightPx || 220;
  if (ph.phase === 'anticipation') { p.crouch = 0.35 * smooth(ph.u); p.pitch = 8 * smooth(ph.u); p.tail = 60; }
  else if (ph.phase === 'main') {
    const u = ph.u;
    const tuck = Math.sin(u * Math.PI);
    p.y = jumpHeight(ph, variant === 'cartwheel' ? Math.max(60, hpx * 0.45) : hpx);
    p.pitch = lerp(20, -20, u);
    p.fFF = [0.3 * tuck, 0.4 * tuck]; p.fFB = [0.2 * tuck, 0.35 * tuck];
    p.fBF = [-0.3 * tuck, 0.3 * tuck]; p.fBB = [-0.2 * tuck, 0.3 * tuck];
    p.tail = 70; p.ears = 1;
    if (variant === 'flip' || variant === 'backflip') { p.rot = (variant === 'flip' ? 1 : -1) * 360 * clamp((u - 0.05) / 0.9, 0, 1); p.pivot = c.dims.H * 0.5; p.pitch = 0; }
    if (variant === 'spin') p.spin = Math.cos(u * 2 * TAU);
    if (variant === 'cartwheel') { p.rot = 360 * smooth(u); p.pivot = c.dims.H * 0.45; }
    if (variant === 'split') { const k = Math.sin(clamp((u - 0.15) / 0.7, 0, 1) * Math.PI); p.fFF = [0.8 * k, 0.5 * k]; p.fFB = [0.7 * k, 0.45 * k]; p.fBF = [-0.8 * k, 0.5 * k]; p.fBB = [-0.7 * k, 0.45 * k]; p.pitch = 0; p.mouth = 0.6; }
  } else { p.crouch = 0.25 * Math.sin(Math.min(1, ph.u * 1.6) * Math.PI); p.pitch = -6 * (1 - ph.u); }
}

function quadSitPose(p, seat) {
  p.sitting = 1;
  p.pitch = 32;
  p.y = -(seat || 0);
  p.tail = -5;
  return p;
}

function quadLyingPose(p, dims, lie) {
  // on its back, paws up; the head turns back upright and the lowest point rests on the ground
  p.lying = 1;
  p.lie = lie || 'back';
  p.rot = 180;
  p.pivot = 0;
  p.y = -lieLift(dims, lie || 'back');
  p.head = 180;
  p.fFF = [0.25, 0.3]; p.fFB = [0.1, 0.35]; p.fBF = [-0.2, 0.35]; p.fBB = [-0.35, 0.3];
  p.tail = -55;
  p.mouth = 0.4;
  return p;
}

function quadPose(action, variant, c, ph, passive) {
  const p = restPose('quadruped');
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - smooth(ph.u) : 1);
  const osc = ph.phase === 'main' ? Math.sin(c.t * 3 * TAU) : 0;
  switch (action) {
    case 'walk': quadGait(p, c, ph, variant, false); break;
    case 'run': quadGait(p, c, ph, variant, true); break;
    case 'jump': quadJump(p, c, ph, variant); break;
    case 'wave':
      p.rear = variant === 'big' ? 0.5 * k : 0;
      p.pitch = 10 * k + (variant === 'big' ? 25 * k : 0);
      p.fFF = [0.5 * k, (0.6 + osc * 0.2) * k];
      if (variant === 'big') { p.fFB = [0.45 * k, (0.5 - osc * 0.2) * k]; p.y = ph.phase === 'main' ? -Math.abs(Math.sin(c.t * 3 * Math.PI)) * 16 : 0; }
      p.tailWag = Math.sin(c.t * 5 * TAU) * 20;
      counterMove(p, 'quadruped', ph, anticipationDeg(c));
      break;
    case 'talk':
      p.mouth = ph.phase === 'main' ? 0.5 + 0.5 * Math.sin(c.t * 8 * TAU) : 0;
      p.head = -10 * k + (variant === 'whisper' ? 14 * k : 0);
      if (variant === 'shout') { p.crouch = 0.12 * k; p.pitch = -6 * k; p.mouth = ph.phase === 'main' ? 0.8 + 0.2 * Math.sin(c.t * 10 * TAU) : 0; p.fx.shout = ph.phase === 'main' ? 1 : 0; }
      else if (ph.phase === 'main') p.fx.bark = 1;
      if (variant === 'whisper') { p.x = 20 * k; p.mouth *= 0.4; p.ears = -1; }
      counterMove(p, 'quadruped', ph, anticipationDeg(c));
      break;
    case 'point':
      p.fFF = [0.85 * k, 0.55 * k];
      p.pitch = 6 * k;
      p.head = variant === 'up' ? -30 * k : -4 * k;
      p.tail = 0;
      p.ears = 1;
      if (variant === 'up') p.fFF = [0.4 * k, 0.9 * k];
      if (variant === 'accuse' && ph.phase === 'main') p.fFF = [0.85, 0.55 + Math.sin(c.t * 14 * TAU) * 0.05];
      counterMove(p, 'quadruped', ph, anticipationDeg(c));
      break;
    case 'sit': {
      if (variant === 'flop') {
        setToneSquash(p, flopSquash(ph), toneX(c.mood));
        if (ph.phase === 'main' && ph.u < 0.4) p.y = -Math.sin((ph.u / 0.4) * Math.PI * 0.5) * 40;
        else if (ph.phase !== 'anticipation') { const kk = ph.phase === 'main' ? smooth((ph.u - 0.4) / 0.35) : 1; p.sitting = kk; p.pitch = 32 * kk; p.y = lerp(-40, -(c.seatTo || 0), kk); }
        else p.crouch = 0.15 * smooth(ph.u);
      } else {
        const kk = ph.phase === 'anticipation' ? 0 : (ph.phase === 'main' ? smooth(ph.u) : 1);
        p.sitting = kk; p.pitch = 32 * kk; p.y = -(c.seatTo || 0) * kk; p.tail = lerp(25, -5, kk);
        if (ph.phase === 'anticipation') p.head = 6 * Math.sin(ph.u * Math.PI);
      }
      break;
    }
    case 'pick_up': {
      let kk;
      if (ph.phase === 'anticipation') kk = 0.3 * smooth(ph.u);
      else if (ph.phase === 'main') kk = ph.u < 0.45 ? lerp(0.3, 1, smooth(ph.u / 0.45)) : lerp(1, 0, smooth((ph.u - 0.45) / 0.55));
      else kk = 0;
      p.pitch = -18 * kk; p.head = 40 * kk; p.crouch = 0.12 * kk;
      if (variant === 'snatch' && ph.phase !== 'follow') p.fx.speed = 0.6;
      break;
    }
    case 'give': {
      const dist = Math.abs(c.partnerDx || 240);
      p.x = (variant === 'toss' ? 0 : dist * 0.25) * k;
      p.head = variant === 'toss' && ph.phase === 'main' ? lerp(20, -35, smooth(Math.min(1, ph.u * 2))) : 10 * k;
      p.mouth = ph.phase === 'main' && ph.u > 0.4 ? 0.6 : 0;
      counterMove(p, 'quadruped', ph, anticipationDeg(c));
      break;
    }
    case 'fall': {
      setToneSquash(p, fallSquash(ph, variant), toneX(c.mood));
      if (ph.phase === 'anticipation') { p.pitch = variant === 'slip' ? 15 * smooth(ph.u) : -12 * smooth(ph.u); p.ears = 1; }
      else if (ph.phase === 'main') {
        const kk = easeIn(smooth(ph.u));
        const lie = variant === 'faint' ? 'faint' : 'back';
        p.rot = lerp(0, 180, kk) + (variant === 'faint' ? Math.sin(ph.u * TAU * 2) * 10 * (1 - ph.u) : 0);
        p.pivot = 0;
        p.head = 180 * kk;
        p.tail = lerp(25, -55, kk);
        p.y = -lieLift(c.dims, lie) * kk - Math.sin(ph.u * Math.PI) * 40;
        p.fFF = [0.25 * kk, 0.3 * kk]; p.fBB = [-0.35 * kk, 0.3 * kk];
        if (variant === 'faint') p.face = { eyes: 'closed' };
      } else { quadLyingPose(p, c.dims, variant === 'faint' ? 'faint' : 'back'); if (variant === 'faint') p.face = { eyes: 'closed' }; if (ph.u < 0.4) p.fx.impact = 1; }
      break;
    }
    case 'hug': {
      const dist = Math.abs(c.partnerDx || 240);
      let kk;
      if (ph.phase === 'anticipation') kk = 0; else if (ph.phase === 'main') kk = smooth(Math.min(1, ph.u * 2.5)); else kk = 1 - smooth(ph.u);
      p.x = dist * 0.35 * kk;
      if (!passive) { p.rear = kk; p.pitch = 55 * kk; p.fFF = [0.5 * kk, 0.3 * kk]; p.fFB = [0.45 * kk, 0.25 * kk]; }
      p.tailWag = Math.sin(c.t * 4 * TAU) * 18 * (0.3 + 0.7 * kk);
      p.face = { eyes: kk > 0.6 ? 'closed' : null };
      if (variant === 'bear' && ph.phase === 'main') { p.spin = Math.cos(clamp((ph.u - 0.25) / 0.6, 0, 1) * TAU); if (passive) p.y = -40 * Math.sin(ph.u * Math.PI); }
      if (!passive) counterMove(p, 'quadruped', ph, anticipationDeg(c));
      break;
    }
    case 'think':
      p.head = -14 * k; p.face.eyes = k > 0.5 ? 'up' : null; p.ears = 0.5 * k;
      counterMove(p, 'quadruped', ph, anticipationDeg(c));
      if (variant === 'idea' && ph.phase === 'main' && ph.u > 0.4) { p.ears = 1; p.fx.idea = (ph.u - 0.4) * c.dur; p.face.eyes = 'wide'; p.tail = 70; p.y = -14 * Math.sin(clamp((ph.u - 0.4) / 0.2, 0, 1) * Math.PI); }
      break;
    default: break;
  }
  return p;
}

// ---------- bird ----------

function birdPose(action, variant, c, ph, passive) {
  const p = restPose('bird');
  const k = ph.phase === 'anticipation' ? smooth(ph.u) : (ph.phase === 'follow' ? 1 - smooth(ph.u) : 1);
  const flap = (hz) => Math.sin(c.t * hz * TAU);
  switch (action) {
    case 'walk': {
      // hops: while the feet rest on the ground the body stays put, then it hops one hop-length ahead
      const D = Math.abs(c.dist || 0);
      const dd = D * travelProgress('walk', clamp(c.p, 0, 1));
      const hops = Math.max(2, Math.round(D / 60));
      const hl = D > 0 ? D / hops : 1;
      const hi = Math.min(hops, Math.floor(dd / hl + 1e-9) + 1);
      const q = clamp((dd - (hi - 1) * hl) / hl, 0, 1);
      const rest = 0.3;
      // it travels first and drops the last bit straight down, so the feet land without sliding
      const e = q < rest ? 0 : smooth(clamp((q - rest) / (0.88 - rest), 0, 1));
      const air = q < rest ? 0 : Math.sin(((q - rest) / (1 - rest)) * Math.PI);
      p.x = D > 0 ? (hi - 1) * hl + e * hl - dd : 0;
      // (a lively bird hops higher, a sad or shy one keeps low)
      const hopK = c.body ? c.body.bird.hop * c.body.lift : 1;
      p.y = -air * (variant === 'strut' ? 30 : 18) * hopK;
      p.lF = 8 - 28 * air;
      p.lB = -8 - 25 * air;
      p.pitch = variant === 'strut' ? -10 : (variant === 'sneak' ? 15 : 5);
      if (variant === 'sneak') { p.crouch = 0.4; }
      if (variant === 'stomp' && q < 0.1 && dd > 0) p.fx.dust = 1;
      // a little hop while turning round, so no foot slides while it turns
      if (c.turning && c.t < TURN_HOP_S) p.y -= Math.sin((c.t / TURN_HOP_S) * Math.PI) * 14;
      p.hopInfo = { hl, hops, D };
      break;
    }
    case 'run': {
      // flies low: rises at the start and lands at the end, smoothly
      const pp = clamp(c.p, 0, 1);
      const fly = smooth(clamp(pp / 0.3, 0, 1)) * smooth(clamp((1 - pp) / 0.3, 0, 1));
      const moving = fly > 0.5;
      p.y = -fly * (c.dims.H * 0.9 + Math.sin(c.t * 2 * TAU) * 8);
      const f = flap(variant === 'dash' ? 6 : 5);
      p.wingF = fly * (40 + f * 40);
      p.wingB = fly * (40 + f * 40);
      p.pitch = -12 * fly;
      p.tuck = fly;
      if (c.turning && c.t < TURN_HOP_S) p.y -= Math.sin((c.t / TURN_HOP_S) * Math.PI) * 14;
      p.hopInfo = { fly };
      if (variant === 'dash' && moving) p.fx.speed = 1;
      if (variant === 'panic') { p.wingF = fly * (60 + f * 50); p.beak = 0.8 * fly; if (moving) p.fx.sweat = 1; p.head = Math.sin(c.t * 5 * TAU) * 8 * fly; }
      if (ph.phase === 'anticipation') { p.crouch = 0.3 * Math.sin(ph.u * Math.PI); setToneSquash(p, 1 - 0.06 * Math.sin(ph.u * Math.PI), toneX(c.mood)); }
      break;
    }
    case 'jump': {
      setToneSquash(p, jumpSquash(ph), toneX(c.mood));
      const hpx = c.heightPx || 220;
      if (ph.phase === 'anticipation') { p.crouch = 0.4 * smooth(ph.u); p.wingF = -10; }
      else if (ph.phase === 'main') {
        const u = ph.u;
        p.y = jumpHeight(ph, variant === 'cartwheel' ? Math.max(60, hpx * 0.45) : hpx);
        const f = flap(6);
        p.wingF = 50 + f * 45; p.wingB = 50 + f * 45; p.tuck = Math.sin(u * Math.PI);
        if (variant === 'flip' || variant === 'backflip') { p.rot = (variant === 'flip' ? 1 : -1) * 360 * clamp((u - 0.05) / 0.9, 0, 1); p.pivot = c.dims.H * 0.5; }
        if (variant === 'spin') p.spin = Math.cos(clamp((u - 0.1) / 0.8, 0, 1) * 2 * TAU);
        if (variant === 'cartwheel') { p.rot = 360 * smooth(u); p.pivot = c.dims.H * 0.5; p.spin = Math.cos(smooth(u) * TAU); }
        if (variant === 'split') { const kk = Math.sin(clamp((u - 0.15) / 0.7, 0, 1) * Math.PI); p.wingF = lerp(60, 110, kk); p.wingB = lerp(60, 110, kk); p.lF = 40 * kk; p.lB = -40 * kk; p.beak = 0.7 * kk; }
      } else p.crouch = 0.3 * Math.sin(Math.min(1, ph.u * 1.6) * Math.PI);
      break;
    }
    case 'wave': {
      const f = ph.phase === 'main' ? flap(3) : 0;
      p.wingF = (70 + f * 35) * k;
      if (variant === 'big') { p.wingB = (70 - f * 35) * k; p.y = ph.phase === 'main' ? -Math.abs(Math.sin(c.t * 3 * Math.PI)) * 14 : 0; }
      counterMove(p, 'bird', ph, anticipationDeg(c));
      break;
    }
    case 'talk':
      p.beak = ph.phase === 'main' ? 0.5 + 0.5 * Math.sin(c.t * 8 * TAU) : 0;
      p.head = -8 * k;
      if (variant === 'shout') { p.beak = ph.phase === 'main' ? 1 : 0; p.pitch = -10 * k; p.wingF = 30 * k; p.wingB = 30 * k; p.fx.shout = ph.phase === 'main' ? 1 : 0; }
      if (variant === 'whisper') { p.x = 16 * k; p.beak *= 0.4; p.wingF = 25 * k; }
      counterMove(p, 'bird', ph, anticipationDeg(c));
      break;
    case 'point':
      p.wingF = (variant === 'up' ? 150 : 95) * k;
      if (variant === 'accuse' && ph.phase === 'main') p.wingF += Math.sin(c.t * 14 * TAU) * 6;
      p.head = variant === 'up' ? -25 * k : 0;
      counterMove(p, 'bird', ph, anticipationDeg(c));
      break;
    case 'sit': {
      if (variant === 'flop') {
        setToneSquash(p, flopSquash(ph), toneX(c.mood));
        if (ph.phase === 'main' && ph.u < 0.4) { p.y = -Math.sin((ph.u / 0.4) * Math.PI * 0.5) * 30; p.wingF = 60; p.wingB = 60; }
        else if (ph.phase !== 'anticipation') { const kk = ph.phase === 'main' ? smooth((ph.u - 0.4) / 0.35) : 1; p.tuck = kk; p.y = lerp(-30, -(c.seatTo || 0), kk); }
        else p.crouch = 0.2 * smooth(ph.u);
      } else {
        const kk = ph.phase === 'anticipation' ? 0 : (ph.phase === 'main' ? smooth(ph.u) : 1);
        p.tuck = kk; p.y = -(c.seatTo || 0) * kk;
        if (ph.phase === 'anticipation') p.head = 6 * Math.sin(ph.u * Math.PI);
      }
      break;
    }
    case 'pick_up': {
      let kk;
      if (ph.phase === 'anticipation') kk = 0.3 * smooth(ph.u);
      else if (ph.phase === 'main') kk = ph.u < 0.45 ? lerp(0.3, 1, smooth(ph.u / 0.45)) : lerp(1, 0, smooth((ph.u - 0.45) / 0.55));
      else kk = 0;
      p.pitch = 45 * kk; p.head = 30 * kk;
      if (variant === 'snatch' && ph.phase !== 'follow') p.fx.speed = 0.6;
      break;
    }
    case 'give': {
      const dist = Math.abs(c.partnerDx || 240);
      p.x = (variant === 'toss' ? 0 : dist * 0.25) * k;
      p.head = variant === 'toss' && ph.phase === 'main' ? lerp(20, -30, smooth(Math.min(1, ph.u * 2))) : 10 * k;
      p.wingF = 30 * k;
      counterMove(p, 'bird', ph, anticipationDeg(c));
      break;
    }
    case 'fall': {
      setToneSquash(p, fallSquash(ph, variant), toneX(c.mood));
      if (ph.phase === 'anticipation') { p.wingF = 60 * smooth(ph.u); p.wingB = 50 * smooth(ph.u); }
      else if (ph.phase === 'main') { const kk = easeIn(smooth(ph.u)); p.rot = lerp(0, 90, kk) + Math.sin(ph.u * TAU * 1.5) * 25 * (1 - ph.u); p.pivot = 0; p.head = -90 * kk; p.y = -lieLift(c.dims, variant === 'faint' ? 'faint' : 'back') * kk - Math.sin(ph.u * Math.PI) * 30; p.wingF = 80; p.wingB = 70; if (variant === 'faint') p.face.eyes = 'closed'; }
      else { p.rot = 90; p.pivot = 0; p.head = -90; p.y = -lieLift(c.dims, variant === 'faint' ? 'faint' : 'back'); p.wingF = 20; if (variant === 'faint') p.face.eyes = 'closed'; if (ph.u < 0.4) p.fx.impact = 1; }
      break;
    }
    case 'hug': {
      const dist = Math.abs(c.partnerDx || 240);
      let kk;
      if (ph.phase === 'anticipation') kk = 0; else if (ph.phase === 'main') kk = smooth(Math.min(1, ph.u * 2.5)); else kk = 1 - smooth(ph.u);
      p.x = dist * 0.35 * kk;
      p.wingF = 110 * kk; p.wingB = 100 * kk;
      p.face.eyes = kk > 0.6 ? 'closed' : null;
      if (variant === 'bear' && ph.phase === 'main') { p.spin = Math.cos(clamp((ph.u - 0.25) / 0.6, 0, 1) * TAU); if (passive) p.y = -40 * Math.sin(ph.u * Math.PI); }
      if (!passive) counterMove(p, 'bird', ph, anticipationDeg(c));
      break;
    }
    case 'think':
      p.head = -18 * k; p.face.eyes = k > 0.5 ? 'up' : null;
      counterMove(p, 'bird', ph, anticipationDeg(c));
      if (variant === 'idea' && ph.phase === 'main' && ph.u > 0.4) { p.wingF = 120; p.fx.idea = (ph.u - 0.4) * c.dur; p.face.eyes = 'wide'; p.y = -12 * Math.sin(clamp((ph.u - 0.4) / 0.2, 0, 1) * Math.PI); }
      break;
    default: break;
  }
  return p;
}

// ---------- registry of pose functions: POSES[action][variant][rig](ctx) ----------

function bipedPose(action, variant, c, ph, passive) {
  const p = restPose('biped');
  switch (action) {
    case 'walk': bipedWalkCycle(p, c, ph, variant, false); break;
    case 'run': bipedWalkCycle(p, c, ph, variant, true); break;
    case 'jump': bipedJump(p, c, ph, variant); break;
    case 'wave': bipedWave(p, c, ph, variant); break;
    case 'talk': bipedTalk(p, c, ph, variant); break;
    case 'point': bipedPoint(p, c, ph, variant); break;
    case 'sit': bipedSit(p, c, ph, variant); break;
    case 'pick_up': bipedPick(p, c, ph, variant); p.reachDown = 1; break;
    case 'give': bipedGive(p, c, ph, variant); break;
    case 'fall': bipedFall(p, c, ph, variant); break;
    case 'hug': bipedHug(p, c, ph, variant, passive); break;
    case 'think': bipedThink(p, c, ph, variant); break;
    default: break;
  }
  return p;
}

// ctx: { p (0..1), t (s since motion start), dur, dist, heightPx, dims, targetDx, targetUp, partnerDx, seatTo }
const ACROBATIC = { flip: true, backflip: true, spin: true, cartwheel: true };

export const GAIT_KEYS = ['fF', 'fB', 'fFF', 'fFB', 'fBF', 'fBB', 'x', 'y', 'lF', 'lB'];

// hip x (root frame) of each quadruped leg, as quadUpdate places them
function quadHipX(d, key) {
  if (key === 'fFF') return d.hipF[0];
  if (key === 'fFB') return d.hipF[0] - d.legW * 0.5;
  if (key === 'fBF') return d.hipB[0];
  return d.hipB[0] + d.legW * 0.5;
}

export function settleFeet(pose, rig, dims) {
  if (!pose.gaitFeet) return;
  const L = dims.legL;
  for (const k of Object.keys(pose.gaitFeet)) {
    const f = pose.gaitFeet[k];
    if (rig === 'quadruped') {
      const hx = quadHipX(dims, k);
      pose[k] = [((hx + f.x) / (pose.sx || 1) - hx) / L, (f.lift + (pose.y || 0)) / ((pose.sy || 1) * L)];
    } else pose[k] = footTarget(pose, L, f);
  }
  guardRestingKnees(pose, rig, dims);
}

// Walking (A78), a leg whose foot is on the ground stays almost straight all through the beat, from the
// start to the settling: the body never sits lower than such a foot allows for a knee of
// MAX_REST_KNEE_DEG (less a little room). The settling is the body's (squash, lean, pitch), not a bent
// resting leg. A foot that starts to lift (past the last half pixel) lets go of the body quickly, so nothing jumps.
const KNEE_ROOM_DEG = 2;
function guardRestingKnees(pose, rig, dims) {
  if (!pose.kneeGuard || (rig !== 'biped' && rig !== 'quadruped')) return;
  const L = dims.legL;
  const cosCap = Math.cos(((MAX_REST_KNEE_DEG - KNEE_ROOM_DEG) * Math.PI) / 180);
  let top = Infinity;
  if (rig === 'biped') {
    const a = dims.thigh;
    const b = dims.shin;
    const dmin = Math.sqrt(a * a + b * b + 2 * a * b * cosCap);
    for (const [k, hx] of [['fF', dims.hipSep * 0.4], ['fB', -dims.hipSep * 0.4]]) {
      const tgt = pose[k];
      const f = pose.gaitFeet[k];
      if (!tgt || !f) continue;
      const dx = tgt[0] * L - hx;
      // the lowest hip height (above the root) that keeps this knee within the cap
      const h = tgt[1] * L + dims.ankleY + Math.sqrt(Math.max(0, dmin * dmin - dx * dx)) - 3 * Math.max(0, f.lift - 0.6);
      top = Math.min(top, 1 - h / L);
    }
    if (top < (pose.crouch || 0)) pose.crouch = top;
    return;
  }
  const seg = dims.seg;
  const dmin = 2 * seg * Math.sqrt((1 + cosCap) / 2);
  const pw = dims.legW / 2 + 4.5;
  const pv = dims.hipB;
  const rmax = 2 * seg * 0.99;
  // For a pitch, how far the front or the back of the body may drop (px): at most what keeps each resting
  // knee within the cap (hi), at least what lets each planted paw still reach the ground (lo). A paw that
  // lifts lets go of both, gradually, so nothing jumps (and one about to land, still far ahead of the body
  // that is catching up, does not pull the body down for the last frame).
  const bounds = (keys, pitch) => {
    const th = (-pitch * Math.PI) / 180;
    const co = Math.cos(th);
    const si = Math.sin(th);
    let lo = -0.1 * L;
    let hi = 0.8 * L;
    for (const k of keys) {
      const tgt = pose[k];
      const f = pose.gaitFeet[k];
      if (!tgt || !f) continue;
      const hx = quadHipX(dims, k);
      const hy = k[1] === 'F' ? dims.hipF[1] : dims.hipB[1];
      // the hip as the body's pitch carries it (before the crouch drops it)
      const rx = pv[0] + co * (hx - pv[0]) - si * (hy - pv[1]);
      const ry = pv[1] + si * (hx - pv[0]) + co * (hy - pv[1]);
      const ex = hx + tgt[0] * L;
      const ey = -tgt[1] * L - pw;
      const dx = ex - rx;
      hi = Math.min(hi, ey - ry - Math.sqrt(Math.max(0, dmin * dmin - dx * dx)) + 3 * Math.max(0, f.lift - 0.6));
      // (a paw that leaves keeps the body within its reach until it is a pixel up, so it never dips back
      // to the ground as it lifts; one that lands lets go gradually, as before)
      const slack = f.up ? 10 * Math.max(0, f.lift - 1) : 10 * f.lift;
      if (Math.abs(dx) < rmax) lo = Math.max(lo, ey - ry - Math.sqrt(rmax * rmax - dx * dx) - slack);
    }
    return [lo, hi];
  };
  // (into [lo, hi]; if the two cross, the knee wins)
  const fit = (x, r) => Math.min(Math.max(x, r[0]), r[1]);
  // The crouch keeps the body's own height as far as the back legs and then the front legs allow; what the
  // front legs still miss, the pitch makes up (the body levels out, or tips, just as much as it takes).
  const lever = Math.max(1, dims.hipF[0] - pv[0]);
  let pitch = pose.pitch || 0;
  let drop = clamp(pose.crouch || 0, -0.1, 0.8) * L;
  const drop0 = drop;
  for (let pass = 0; pass < 3; pass++) {
    const F = bounds(['fFF', 'fFB'], pitch);
    drop = fit(fit(drop0, F), bounds(['fBF', 'fBB'], pitch));
    const miss = fit(drop, F) - drop;
    if (Math.abs(miss) < 1e-3) break;
    // raising the nose by a small angle lifts the front hips by about lever x angle
    pitch += clamp((-miss / (lever * Math.cos((pitch * Math.PI) / 180))) * (180 / Math.PI), -20, 20);
  }
  pose.pitch = pitch;
  pose.crouch = drop / L;
}

export function makePoseFn(action, variant, rig) {
  const raw = rawPoseFn(action, variant, rig);
  return function poseFn(ctx) {
    const pose = raw(ctx);
    // smooth the joints across phase boundaries (anticipation -> main -> follow) during BLEND_MS;
    // squash, effects and the gait stay those of the current instant
    const dur = Math.max(0.05, ctx.dur || 1);
    const W = Math.min(0.25, BLEND_MS / 1000 / dur);
    const ph = PHASES[action] || [0.2, 0.15];
    const pp = clamp(ctx.p, 0, 1);
    for (const bnd of [ph[0], 1 - ph[1]]) {
      if (pp >= bnd && pp < bnd + W) {
        const prev = raw(Object.assign({}, ctx, { p: bnd - 1e-6, t: (bnd - 1e-6) * dur }));
        const mixed = blendPose(prev, pose, smooth((pp - bnd) / W));
        for (const k of ['sy', 'sx', 'phase', 'fx', 'face', 'legs', 'wheel', 'hand', 'gaitInfo', 'gaitFeet', 'hopInfo', 'spin', 'kneeGuard']) mixed[k] = pose[k];
        if (action === 'walk' || action === 'run' || pose.gaitFeet) for (const k of GAIT_KEYS) if (pose[k] !== undefined) mixed[k] = pose[k];
        return mixed;
      }
    }
    return pose;
  };
}

// The arms an action leaves free: they keep the mood's posture (D6, «Prioridad sobre los brazos»)
const FREE_ARMS = {
  talk: { normal: ['aB'], whisper: ['aB'] },
  point: { normal: ['aB'], accuse: ['aB'], up: ['aB'] },
  wave: { normal: ['aB'] },
  give: { normal: ['aB'], toss: ['aB'] }
};

// how much of the mood's posture an action keeps: none once a fall turns the body over, less in a flip
function postureWeight(action, variant, ph) {
  if (action === 'fall') return ph.phase === 'anticipation' ? 1 - smooth(ph.u) : 0;
  if (action === 'jump' && ACROBATIC[variant] && ph.phase === 'main') return 1 - Math.sin(ph.u * Math.PI);
  return 1;
}

// The mood's posture laid over a pose (D6): inclinations add; the arms named in arms move toward the
// mood's arms by their weight. w: 0..1, how much of it.
export function applyMoodPosture(p, rig, B, w, arms) {
  if (!B || B === NO_BODY || !(w > 0)) return p;
  if (rig === 'biped') {
    p.lean = (p.lean || 0) + B.lean * w;
    p.head = (p.head || 0) + B.head * w;
    if (B.crouch) p.crouch = (p.crouch || 0) + B.crouch * w;
    if (arms && arms.length && B.arms) {
      const k = (B.arms.k !== undefined ? B.arms.k : B.armsK) * w;
      for (const s of arms) {
        const a = B.arms[s];
        if (a && p[s]) p[s] = [lerp(p[s][0], a[0], k), lerp(p[s][1], a[1], k)];
      }
    }
  } else if (rig === 'quadruped') {
    const Q = B.quad;
    p.tail = (p.tail === undefined ? 25 : p.tail) + (Q.tail - 25) * w;
    p.head = (p.head || 0) + Q.head * w;
    p.ears = clamp((p.ears || 0) + Q.ears * w, -1, 1);
    p.pitch = (p.pitch || 0) + Q.pitch * w;
    if (Q.crouch) p.crouch = (p.crouch || 0) + Q.crouch * w;
  } else {
    const W = B.bird;
    p.tail = (p.tail === undefined ? 10 : p.tail) + (W.tail - 10) * w;
    p.head = (p.head || 0) + W.head * w;
    p.pitch = (p.pitch || 0) + W.pitch * w;
    if (W.wing) { p.wingF = Math.max(-5, (p.wingF || 0) + W.wing * w); p.wingB = Math.max(-5, (p.wingB || 0) + W.wing * w); }
  }
  return p;
}

// the tones that tone the comic effects down (D5, «Efectos de movimiento»)
function toneOf(ctx) { return (ctx && ctx.mood && ctx.mood.tone) || 'comedy'; }
export function softTone(tone) { return tone === 'tender' || tone === 'drama'; }

function rawPoseFn(action, variant, rig) {
  return function poseFn(ctx0) {
    // the mood's body, worked out once per pose (D6)
    const ctx = ctx0.body || !ctx0.mood ? ctx0 : Object.assign({}, ctx0, { body: moodBody(ctx0.mood) });
    const pp = clamp(ctx.p, 0, 1);
    const ph = phaseOf(action, pp);
    const X = toneX(ctx.mood);
    const tone = toneOf(ctx);
    let pose;
    if (rig === 'biped') pose = bipedPose(action, variant, ctx, ph, ctx.passive);
    else if (rig === 'quadruped') pose = quadPose(action, variant, ctx, ph, ctx.passive);
    else pose = birdPose(action, variant, ctx, ph, ctx.passive);
    pose.phase = ph.phase;
    // squash and stretch (D5): jump, fall and sit.flop keep their own curves (A35, times X); a run
    // squashes as it pushes off and as it brakes; every other action keeps the body whole (A93)
    if (action === 'run' && !ctx.passive) setToneSquash(pose, runSquash(ctx, variant === 'dash' || variant === 'panic' ? 0.14 : 0.1), X);
    pose.sx = 1 / pose.sy;
    // the mood's posture (walks and runs of people and four-legged animals carry it inside their step)
    const inStep = (action === 'walk' || action === 'run') && rig !== 'bird';
    if (ctx.body && !inStep && !ctx.passive) {
      applyMoodPosture(pose, rig, ctx.body, postureWeight(action, variant, ph), FREE_ARMS[action] && FREE_ARMS[action][variant]);
    }
    // comic secondary effects, as the tone allows them (D5)
    const fx = pose.fx;
    if (action === 'run') {
      if (ph.phase === 'anticipation' || (ph.phase === 'main' && ph.u < 0.3)) fx.dust = 1;
      if (ph.phase === 'main') fx.speed = 1;
      if (ph.phase === 'follow') {
        fx.skid = 1; fx.dust = 1;
        const k = Math.sin(ph.u * Math.PI) * (0.5 + 0.5 * X);
        if (rig === 'biped') pose.lean = lerp(pose.lean || 0, -14, k);
        else pose.pitch = lerp(pose.pitch || 0, 10, k);
      }
    }
    if (action === 'walk' && ph.phase === 'follow' && variant === 'stomp') fx.dust = 1;
    if (action === 'jump') {
      if (ph.phase === 'main' && ACROBATIC[variant]) fx.speed = 1;
      if (ph.phase === 'follow') fx.dust = 1;
      if (ph.phase === 'anticipation' && (ctx.heightPx || 0) >= 300 && tone === 'comedy') {
        // legs tremble before a big jump (comedy only)
        pose.x = (pose.x || 0) + 5 * Math.sin((ctx.t || 0) * 12 * TAU);
        fx.tremble = 1;
      }
    }
    if (action === 'fall' && ph.phase === 'follow') { fx.dust = 1; fx.dizzy = 1; }
    if (action === 'sit' && variant === 'flop' && ph.phase === 'main' && ph.u > 0.6 && ph.u < 0.95) fx.dust = 1;
    if (action === 'pick_up' && variant === 'snatch' && ph.phase !== 'follow') fx.speed = 1;
    if (tone === 'adventure') {
      // speed lines only for a dash, a snatch or an acrobatic jump
      if (!((action === 'run' && variant === 'dash') || (action === 'pick_up' && variant === 'snatch') || (action === 'jump' && ACROBATIC[variant]))) delete fx.speed;
    } else if (softTone(tone)) {
      delete fx.speed; delete fx.skid; delete fx.dizzy; delete fx.tremble;
      // dust only when a jump lands and when a fall hits the ground
      const impact = action === 'fall' && ph.phase === 'follow' && ph.u < 0.4;
      if (!(action === 'jump' && ph.phase === 'follow') && !impact) delete fx.dust;
      // after a fall the eyes stay shut a moment, instead of the stars
      if (action === 'fall' && ph.phase === 'follow') pose.face = Object.assign({}, pose.face, { eyes: 'closed' });
    }
    settleFeet(pose, rig, ctx.dims);
    return pose;
  };
}

export function buildPoseTable(catalog) {
  const table = {};
  for (const a of Object.keys(catalog.actions)) {
    table[a] = { variants: {} };
    for (const v of Object.keys(catalog.actions[a].variants)) {
      table[a].variants[v] = {};
      for (const r of RIGS) table[a].variants[v][r] = makePoseFn(a, v, r);
    }
  }
  return table;
}

// ---------- idle, postures, reactions and emotion modifiers ----------

export function posturePose(rig, posture, seatH, lie, dims) {
  const p = restPose(rig);
  if (posture === 'sitting') {
    if (rig === 'biped') sittingPose(p, { dims }, seatH);
    else if (rig === 'quadruped') quadSitPose(p, seatH);
    else { p.tuck = 1; p.y = -(seatH || 0); }
  } else if (posture === 'lying') {
    if (rig === 'biped') lyingPose(p, { dims }, lie);
    else if (rig === 'quadruped') { quadLyingPose(p, dims, lie === 'faint' ? 'faint' : 'back'); if (lie === 'faint') p.face = { eyes: 'closed' }; }
    else { p.rot = 90; p.pivot = 0; p.head = -90; p.y = -lieLift(dims, lie === 'faint' ? 'faint' : 'back'); p.wingF = 20; if (lie === 'faint') p.face.eyes = 'closed'; }
    p.lie = lie || 'back';
  }
  return p;
}

// A posture with the mood's body on it (standing: the arms too; seated: lean and head; lying: as it is)
export function moodPosturePose(rig, posture, seatH, lie, dims, B) {
  const p = posturePose(rig, posture, seatH, lie, dims);
  if (!B || p.lie) return p;
  const standing = !posture || posture === 'standing';
  applyMoodPosture(p, rig, B, 1, standing ? ['aF', 'aB'] : null);
  if (standing && rig === 'biped' && B.hand && !p.hand) p.hand = B.hand;
  return p;
}

export const TAKE_PAUSE = 0.2;

// How big a reaction's take is (D5, «Reacciones»): 1 head and eyes, 2 torso and arms, 3 the whole take.
// In comedy, surprised and scared at intensity 2 also take fully.
export function takeLevel(tone, emotion, intensity) {
  const i = intensity || 2;
  if (i >= 3) return 3;
  if (i === 2 && (tone || 'comedy') === 'comedy' && (emotion === 'surprised' || emotion === 'scared')) return 3;
  return i <= 1 ? 1 : 2;
}

// Reaction beat ("take"): a short frozen pause first (double take), then the take, as big as its level
// (c.level; without one, the whole take of the 0.1). The body starts and ends in the mood's posture.
export function reactionPose(rig, c, emotion) {
  const dur = Math.max(0.3, c.dur || 1.2);
  const t = c.t === undefined ? clamp(c.p, 0, 1) * dur : c.t;
  const B = c.body || (c.mood ? moodBody(c.mood) : null);
  const level = c.level || 3;
  const base = () => (B ? moodPosturePose(rig, 'standing', 0, null, c.dims, B) : restPose(rig));
  if (t < TAKE_PAUSE) {
    const p0 = base();
    p0.phase = 'pause';
    p0.face.look = [t < TAKE_PAUSE * 0.5 ? 1 : -0.4, 0];
    return p0;
  }
  const pp = clamp((t - TAKE_PAUSE) / Math.max(0.1, dur - TAKE_PAUSE), 0, 1);
  const ph = phaseOf('react', pp);
  const p = base();
  const k = reactK(ph);
  if (rig === 'biped') {
    // the take's own arms and lean replace the posture's while it lasts, and give them back at the end
    const q = restPose('biped');
    bipedReact(q, c, ph, emotion, level);
    const w = level === 1 ? 0 : k;
    p.aF = q.aF[0] === 10 && q.aF[1] === 12 ? p.aF : [lerp(p.aF[0], q.aF[0], Math.min(1, w * 1.4)), lerp(p.aF[1], q.aF[1], Math.min(1, w * 1.4))];
    p.aB = q.aB[0] === -20 && q.aB[1] === 14 ? p.aB : [lerp(p.aB[0], q.aB[0], Math.min(1, w * 1.4)), lerp(p.aB[1], q.aB[1], Math.min(1, w * 1.4))];
    p.lean = (p.lean || 0) + (q.lean || 0);
    p.head = (p.head || 0) + (q.head || 0);
    p.crouch = (p.crouch || 0) + (q.crouch || 0);
    p.wF = q.wF || 0;
    if (q.hand) p.hand = q.hand;
    if (q.face.eyes) p.face.eyes = q.face.eyes;
  } else {
    const g = level === 1 ? 0.35 : (level === 2 ? 0.7 : 1);
    const kk = k * g;
    const up = emotion === 'sad' || emotion === 'embarrassed' || emotion === 'tender' ? -1 : 1;
    if (rig === 'quadruped') {
      p.ears = clamp((p.ears || 0) + (emotion === 'sad' || emotion === 'scared' || emotion === 'embarrassed' ? -1 : 1) * kk, -1, 1);
      const tailTo = { sad: -20, happy: 70, scared: -30, tender: 35, embarrassed: -10 }[emotion];
      p.tail = lerp(p.tail, tailTo === undefined ? 40 : tailTo, kk);
      p.head = (p.head || 0) + (up < 0 ? 10 : -6) * kk;
      if (level > 1) p.mouth = (emotion === 'surprised' || emotion === 'scared' ? 0.7 : 0) * kk;
    } else {
      if (level > 1) { p.wingF = lerp(p.wingF, up < 0 ? 0 : 60, kk); p.wingB = lerp(p.wingB, up < 0 ? 0 : 50, kk); }
      p.head = (p.head || 0) + (up < 0 ? 10 : -10) * kk;
      p.tail = (p.tail || 0) + (up < 0 ? -8 : 10) * kk;
    }
  }
  // only the whole take squashes and stretches, by the tone's X
  if (level === 3) setToneSquash(p, takeSquash(pp), toneX(c.mood));
  p.phase = ph.phase;
  return p;
}

// ---------- living idle (D6, «Reposo vivo»; A97): breathing in the chest, blinks, looks, the tics ----------

const LOOKS = [[0, 0], [1, 0], [-1, 0], [0.6, -0.7], [-0.6, -0.5], [1, 0.4]];
// where each temperament looks when nothing draws its eyes: the shy look down and away, the calm look
// ahead, the proud look a little up
const LOOKS_BY = {
  shy: [[0, 0.3], [0.3, 0.9], [-0.8, 0.6], [-1, 0.2], [0.6, 0.7]],
  calm: [[0, 0], [1, 0.1], [0.7, -0.2], [-0.6, 0]],
  proud: [[0, -0.2], [1, -0.4], [-0.8, -0.3], [0.5, -0.6]]
};
// without a temperament (a pose drawn without a mood): the 0.1 rhythm
const IDLE_DEFAULT = { tics: { first: [1.2, 3.5], gap: [3, 6], seconds: 0.7 }, looks: [1.4, 3.0], blink: null };

function schedule(seedKey, first, minGap, maxGap, horizon) {
  const rnd = seededRandom(seedKey);
  const out = [];
  let t = first[0] + rnd() * (first[1] - first[0]);
  while (t < horizon) { out.push({ t, r: rnd() }); t += minGap + rnd() * (maxGap - minGap); }
  return out;
}

const SCHED_CACHE = {};
function cachedSchedule(key, first, minGap, maxGap) {
  if (!SCHED_CACHE[key]) SCHED_CACHE[key] = schedule(key, first, minGap, maxGap, 240);
  return SCHED_CACHE[key];
}

// The idle's calendar at a clock: blink, where it looks, and the tic in progress (tic: 0..1 envelope,
// ticU: 0..1 through it, ticKind). Deterministic: seeded by the character and its temperament.
export function idleState(seedKey, clock, timing, temperament) {
  const T = clock % 240;
  const tp = TEMPERAMENTS[temperament] || IDLE_DEFAULT;
  const tag = TEMPERAMENTS[temperament] ? '~' + temperament : '';
  const bl = tp.blink || [timing.blinkMin, timing.blinkMax];
  const blinks = cachedSchedule(seedKey + '#b' + tag, [0.4, 1.6], bl[0], bl[1]);
  let blink = false;
  for (const b of blinks) { if (T >= b.t && T < b.t + timing.blinkSeconds) { blink = true; break; } if (b.t > T) break; }
  const list = LOOKS_BY[temperament] || LOOKS;
  const looks = cachedSchedule(seedKey + '#l' + tag, [0.8, 1.8], tp.looks[0], tp.looks[1]);
  let look = list[0];
  for (const l of looks) { if (l.t <= T) look = list[1 + Math.floor(l.r * (list.length - 1))]; else break; }
  const tics = cachedSchedule(seedKey + '#t' + tag, tp.tics.first, tp.tics.gap[0], tp.tics.gap[1]);
  let tic = 0;
  let ticU = 0;
  let ticKind = 0;
  const sec = tp.tics.seconds;
  for (const tc of tics) {
    if (T >= tc.t && T < tc.t + sec) { ticU = (T - tc.t) / sec; tic = Math.sin(ticU * Math.PI); ticKind = Math.floor(tc.r * 2); break; }
    if (tc.t > T) break;
  }
  return { blink, look, tic, ticU, ticKind, ticSeconds: sec, tics };
}

// The breathing wave (fast rise, soft fall), -1..1 about 0, with its period in seconds
function breathWave(clock, period, phase) {
  const x = ((clock + (phase || 0)) / period) % 1;
  return (Math.sin(x * TAU) + 0.25 * Math.sin(x * 2 * TAU)) / 1.2;
}

// The breathing period of a mood: breathPeriod times the temperament's and the emotion's factors (D6)
export function breathPeriod(timing, B) { return timing.breathPeriod * ((B && B.breath) || 1); }

// how far the chest rises and falls (vertical scale of the torso over the hip: 1 ± CHEST_BREATH)
export const CHEST_BREATH = 0.012;

// The tics of each temperament (D6). a: 0..1 envelope, u: 0..1 through the tic, kind: 0 or 1.
function temperamentTic(p, rig, temperament, a, u, kind, clock) {
  const wob = Math.sin(u * TAU) * (u < 1 ? 1 : 0);
  if (rig === 'biped') {
    switch (temperament) {
      case 'energetic':
        if (kind === 0) { p.lean -= 5 * a; p.aF = [p.aF[0] + 10 * a, p.aF[1]]; p.aB = [p.aB[0] - 10 * a, p.aB[1]]; }
        else { p.toeF = (p.toeF || 0) + 22 * Math.abs(Math.sin(u * 3 * Math.PI)); p.head -= 4 * a; }
        break;
      case 'calm':
        if (kind === 0) p.head -= 6 * a;
        else { p.lean += 4 * a; p.aF = [p.aF[0] + 8 * a, p.aF[1] + 6 * a]; }
        break;
      case 'shy':
        if (kind === 0) p.head += 8 * a;
        else { p.aF = [p.aF[0] + 12 * a, p.aF[1] + 15 * a]; p.head += 4 * a; }
        break;
      case 'grumpy':
        // a sigh: the chest drops and the head with it; or a tilt of the head
        if (kind === 0) { p.chest = (p.chest || 1) - 0.03 * a; p.head += 7 * a; p.lean += 3 * a; }
        else p.head -= 6 * a;
        break;
      case 'proud':
        if (kind === 0) { p.lean -= 4 * a; p.head -= 5 * a; }
        else { p.aF = [p.aF[0] + 12 * a, p.aF[1]]; p.aB = [p.aB[0] + 12 * a, p.aB[1]]; }
        break;
      case 'clumsy':
        // off balance a moment: a wobble one way and the other, the arms flying open
        p.lean += (kind === 0 ? 7 : -7) * wob;
        p.aF = [p.aF[0] + 25 * a, p.aF[1] - 6 * a];
        p.aB = [p.aB[0] - 25 * a, p.aB[1]];
        break;
      default:
        if (kind === 0) p.head -= 10 * a;
        else { p.aF = [p.aF[0] + 14 * a, p.aF[1] + 20 * a]; p.head += 6 * a; }
    }
  } else if (rig === 'quadruped') {
    switch (temperament) {
      case 'energetic':
        if (kind === 0) { p.tailWag = (p.tailWag || 0) + 25 * a * Math.sin(clock * 4 * TAU); p.head -= 8 * a; }
        else { p.ears = clamp(p.ears + a, -1, 1); p.head -= 10 * a; }
        break;
      case 'calm': p.head -= 6 * a; p.ears = clamp(p.ears + 0.6 * a, -1, 1); break;
      case 'shy': p.head += 10 * a; p.tail -= 10 * a; break;
      case 'grumpy': p.head += 8 * a; p.ears = clamp(p.ears - 0.6 * a, -1, 1); break;
      case 'proud': p.head -= 10 * a; p.pitch = (p.pitch || 0) + 3 * a; break;
      case 'clumsy': p.pitch = (p.pitch || 0) + (kind === 0 ? 7 : -7) * wob; p.head += 8 * a; break;
      default:
        if (kind === 0) p.head -= 12 * a;
        else { p.ears = clamp(p.ears + a, -1, 1); p.head += 6 * a; }
    }
  } else {
    switch (temperament) {
      case 'energetic': p.head += (kind === 0 ? 14 : -14) * a; p.tail += 12 * a; break;
      case 'calm': p.head -= 8 * a; break;
      case 'shy': p.head += 12 * a; break;
      case 'grumpy': p.head += 8 * a; p.tail -= 8 * a; break;
      case 'proud': p.head -= 12 * a; p.pitch = (p.pitch || 0) + 4 * a; break;
      case 'clumsy': p.pitch = (p.pitch || 0) + (kind === 0 ? 7 : -7) * wob; p.head += 6 * a; break;
      default: p.head += (kind === 1 ? 16 : -16) * a;
    }
  }
}

export function idlePose(rig, o) {
  // o: { posture, seatH, lie, dims, clock, seed, timing, mood? (or its body) }
  const B = o.body || (o.mood ? moodBody(o.mood) : null);
  const temperament = o.mood ? o.mood.temperament : null;
  const p = moodPosturePose(rig, o.posture || 'standing', o.seatH || 0, o.lie || null, o.dims, B);
  const st = idleState(o.seed, o.clock, o.timing, temperament);
  p.phase = 'idle';
  // breathing: the chest rises and falls (and, in the animals, the head with it); the root keeps sy = 1
  const w = breathWave(o.clock, breathPeriod(o.timing, B), (fnv1a(o.seed) % 1000) / 400);
  p.chest = 1 + CHEST_BREATH * w;
  if (rig !== 'biped' && !p.lie) p.head = (p.head || 0) + 0.8 * w;
  // a lively or happy dog or cat wags its tail while it waits (D6)
  if (rig === 'quadruped' && !p.lie && B && B.quad.wag > 0) p.tailWag = (p.tailWag || 0) + B.quad.wag * Math.sin(o.clock * 2.5 * B.tempo * TAU);
  if (st.blink && !p.face.eyes) p.face.eyes = 'closed';
  p.face.look = st.look;
  // lying down there is no tic: a stretch or a nod would go into the ground
  if (st.tic > 0 && !p.lie) {
    if (rig === 'biped' && p.seated) { p.head -= 6 * st.tic; }
    else temperamentTic(p, rig, temperament, st.tic, st.ticU, st.ticKind, o.clock);
  }
  return p;
}

// small damped wobble right after an action ends (settling), in the free time before the next beat:
// the joints settle; only a jump, a fall or a run settle the body's squash too, by the tone's X (D5)
export function settleAfter(p, rig, action, since, X) {
  if (!(since >= 0) || since > 0.6) return p;
  const x = X === undefined ? 1 : X;
  const d = Math.exp(-since * 7) * Math.sin(since * 22);
  const amp = (action === 'run' ? 8 : (action === 'jump' || action === 'fall' ? 6 : 3)) * (0.5 + 0.5 * x);
  if (rig === 'biped') p.lean = (p.lean || 0) + (action === 'run' ? -amp : amp) * d;
  else p.pitch = (p.pitch || 0) + amp * d;
  p.head = (p.head || 0) + amp * 0.6 * d;
  if (action === 'jump' || action === 'fall' || action === 'run') {
    const sy = p.sy * (1 + 0.035 * d * x);
    p.sy = sy;
    p.sx = 1 / sy;
  }
  return p;
}

export const EMOTION_AMP = [0, 0.6, 1, 1.6];

// modifiers applied on top of any pose for "loop" emotion effects and bursts
// (opts.X: the tone's exaggeration; opts.body: the mood's body is already on the pose, so the droop
// only adds a little to it)
export function applyEmotion(p, rig, fx, clock, idle, opts) {
  // fx: { loops: {name: amp}, bursts: {name: {u, amp}} }
  const L = fx.loops;
  const X = opts && opts.X !== undefined ? opts.X : 1;
  const sag = opts && opts.body ? 0.35 : 1;
  // lying down, the limbs and the lean keep the posture: a gesture would go into the ground (R4);
  // while a fall turns the body over, the lean fades out with the turn
  const free = !p.lie;
  // seated, the arms and legs keep the sitting pose too (the emotion shows in the face, the head and the root)
  const limbsFree = free && !p.seated;
  const upright = p.lie ? 0 : Math.cos((Math.min(90, Math.abs(p.rot || 0)) * Math.PI) / 180);
  if (L.droop) {
    // lying down the head stays turned up off the ground
    if (!p.lie) p.head = (p.head || 0) + 9 * Math.min(1.1, L.droop) * sag;
    if (rig === 'biped') {
      p.lean = (p.lean || 0) + 5 * L.droop * upright * sag;
      if (idle && limbsFree) { const k = Math.min(1, L.droop); p.aF = [lerp(p.aF[0], 2, k), lerp(p.aF[1], 4, k)]; p.aB = [lerp(p.aB[0], -4, k), lerp(p.aB[1], 4, k)]; }
    }
    const dk = upright * Math.min(1, L.droop) * sag;
    if (rig === 'quadruped') { p.tail = lerp(p.tail === undefined ? 25 : p.tail, -25, dk); p.ears = lerp(p.ears || 0, -1, dk); }
    if (rig === 'bird') { p.wingF = lerp(p.wingF || 0, -5, dk); p.tail = lerp(p.tail || 0, -10, dk); }
  }
  // while walking or running the jitters leave the root alone, so resting feet never slide
  const planted = !!(p.gaitFeet || p.hopInfo);
  if (L.shake) {
    if (!planted) p.x = (p.x || 0) + Math.sin(clock * 30 * TAU) * 3 * L.shake;
    if (rig === 'biped' && idle && limbsFree) {
      const k = Math.min(1, L.shake);
      if (k > 0.5) p.hand = 'fist';
      p.aF = [lerp(p.aF[0], 22, k), lerp(p.aF[1], 95, k)];
      p.aB = [lerp(p.aB[0], 18, k), lerp(p.aB[1], 95, k)];
    }
    if (rig === 'quadruped' && idle && free) {
      const k = Math.min(1, L.shake);
      // (legs straight: an angry dog stands tall and stiff; only fear bends the knees)
      p.ears = lerp(p.ears || 0, -1, k); p.tail = lerp(p.tail === undefined ? 25 : p.tail, 10, k);
    }
  }
  if (L.tremble) {
    if (!planted) p.x = (p.x || 0) + Math.sin(clock * 23 * TAU) * 2.5 * L.tremble;
    if (rig === 'biped' && idle && limbsFree) {
      const k = Math.min(1, L.tremble);
      p.crouch = Math.max(p.crouch || 0, 0.1 * k);
      p.fF = [lerp(p.fF ? p.fF[0] : 0.12, 0.04 + Math.sin(clock * 12 * TAU) * 0.04, k), 0];
      p.fB = [lerp(p.fB ? p.fB[0] : -0.1, -0.02 - Math.sin(clock * 12 * TAU) * 0.04, k), 0];
      p.aF = [lerp(p.aF[0], 40, k), lerp(p.aF[1], 120, k)];
      p.aB = [lerp(p.aB[0], 35, k), lerp(p.aB[1], 120, k)];
    }
    if (rig === 'quadruped' && idle && free) {
      const k = Math.min(1, L.tremble);
      p.crouch = lerp(p.crouch || 0, 0.15, k); p.tail = lerp(p.tail === undefined ? 25 : p.tail, -20, k); p.ears = lerp(p.ears || 0, -1, k);
    }
  }
  if (L.bounce && idle) {
    const ph = (clock * 1.6) % 1;
    const hop = Math.sin(ph * Math.PI);
    p.y = (p.y || 0) - hop * 22 * L.bounce;
    // squashed on landing, stretched in the air: one continuous curve (no jump at the landing)
    const land = smooth(clamp(1 - Math.min(ph, 1 - ph) / 0.1, 0, 1));
    const sq = 1 + (-0.07 * L.bounce * land + 0.04 * L.bounce * hop) * X;
    p.sy = (p.sy || 1) * sq;
    p.sx = 1 / p.sy;
    if (rig === 'biped' && limbsFree) {
      const k = Math.min(1, L.bounce);
      p.aF = [lerp(p.aF[0], 30 + hop * 40, k), lerp(p.aF[1], 30, k)];
      p.aB = [lerp(p.aB[0], 20 + hop * 40, k), lerp(p.aB[1], 30, k)];
    }
    if (rig === 'quadruped' && free) p.tailWag = Math.sin(clock * 6 * TAU) * 25;
  }
  const B = fx.bursts;
  if (B.jump_back) {
    const u = B.jump_back.u;
    const s = Math.sin(u * Math.PI);
    p.x = (p.x || 0) - 50 * s * B.jump_back.amp;
    p.y = (p.y || 0) - 34 * s * B.jump_back.amp;
    // arms thrown up and back down again, smoothly
    if (rig === 'biped' && free) { p.aF = [lerp(p.aF[0], 120, s), lerp(p.aF[1], -20, s)]; p.aB = [lerp(p.aB[0], 150, s), lerp(p.aB[1], -10, s)]; p.lean = lerp(p.lean || 0, -12, s); }
    if (rig === 'bird' && free) { p.wingF = lerp(p.wingF || 0, 90, s); p.wingB = lerp(p.wingB || 0, 90, s); }
  }
  return p;
}

