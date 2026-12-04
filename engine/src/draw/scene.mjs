// Scene view: builds every drawing of a scene once (scenery, cast, items, balloons, effects) and, for
// each frame from the player, returns the attribute updates { key: { attr: value } }. No DOM here.
// Composition rules (anexo «Composición»): characters in front of every piece, the actors of the
// current beats in front of the others, balloons placed away from every head, effects that never
// cross another character's head. Fluidity (anexo «Estilo afinado y fluidez»): poses and faces blend.
import { clamp, smooth, lerp, seededRandom, prepare, sampleScene, getScene, TITLE_SCENE, EMOTION_DELAY, travelProgress, PHASES } from '../core.mjs';
import { restPose, blendPose, posturePose, reactionPose, idlePose, settleAfter, applyEmotion, buildPoseTable, EMOTION_AMP, BLEND_MS, TAKE_PAUSE, GAIT_KEYS, settleFeet, moodBody, moodPosturePose, takeLevel, softTone, copyPose } from '../pose.mjs';
import { h, kg, num, mMul, mTrans, mScale, mRot, mApply, walkTree, pts, ngon, applyUpdates, measure, parseTransform, boxesCross, boxCross, boxArea, boxUnion } from './svg.mjs';
import { FACE_CLOSED, faceOpenness } from './face.mjs';
import { buildPerson, bipedUpdate } from './person.mjs';
import { buildQuadruped, quadUpdate, buildBird, birdUpdate } from './animal.mjs';
import { buildHeadFx, animHeadFx, buildMotionFx, animMotionFx } from './effects.mjs';
import { drawItem } from './items.mjs';
import { drawPiece, drawSky, drawBase } from './scenery.mjs';
import { buildBalloon, placeBalloon, balloonBoxes, balloonExtent, trackOffset, MAX_BODY_OVERLAP, MAX_TAIL_PX } from './balloon.mjs';

const POSE_CACHE = new WeakMap();
function poseTable(catalog) {
  let t = POSE_CACHE.get(catalog);
  if (!t) { t = buildPoseTable(catalog); POSE_CACHE.set(catalog, t); }
  return t;
}

export function rigUpdate(view, pose) {
  if (view.rig === 'biped') return bipedUpdate(view, pose);
  if (view.rig === 'quadruped') return quadUpdate(view, pose);
  return birdUpdate(view, pose);
}

// where a pose sits in the viewBox: root at (X, Y), squash, then the rotation about the pivot
export function rootMatrix(X, Y, sx, sy, rot, pivot) {
  return mMul(mMul(mMul(mMul(mTrans(X, Y), mScale(sx, sy)), mTrans(0, -pivot)), mRot(rot)), mTrans(0, pivot));
}

// Build a character, then measure how far its lying poses would sink, so they can rest on the ground
// with the head, the face and the hair above it (R4).
export function buildCharacter(ch, ctx) {
  let view;
  if (ch.rig === 'biped') view = buildPerson(ch, ctx);
  else if (ch.rig === 'quadruped') view = buildQuadruped(ch, ctx);
  else view = buildBird(ch, ctx);
  const GY = ctx.catalog.stage.groundY;
  const verR = view.tree.children[0];
  view.dims.lieLift = {};
  for (const lie of ['back', 'front', 'faint']) {
    const pose = posturePose(view.rig, 'lying', 0, lie, view.dims);
    pose.ver = 'R';
    const u = rigUpdate(view, pose);
    const M = rootMatrix(0, GY + (pose.y || 0), 1, 1, pose.rot || 0, pose.pivot || 0);
    const m = measure(verR, M, u.out);
    view.dims.lieLift[lie] = m.box ? Math.max(0, m.box[3] - GY) + 3 : 0;
  }
  // the static drawing already stands at rest, so its limbs, hands, feet and head are joined
  for (const ver of ['R', 'L']) {
    const pose = restPose(view.rig);
    pose.ver = ver;
    applyUpdates(view.tree, rigUpdate(view, pose).out);
  }
  return view;
}

function findKey(tree, key) {
  let found = null;
  walkTree(tree, (n) => { if (!found && n.k === key) found = n; });
  return found;
}

// face and effect geometry for an actor view (head-centred coordinates)
function fxGeometry(view) {
  const A = view.face;
  const d = view.dims;
  let r;
  let w;
  let headH;
  if (view.rig === 'biped') { r = d.headH / 2; w = d.headW / 2; headH = d.legL + d.torsoH + d.headH * 0.42; }
  else if (view.rig === 'quadruped') { r = d.headR; w = d.headR; headH = -d.neck[1]; }
  else { r = d.headR; w = d.headR; headH = -d.head[1]; }
  return {
    r, w, er: A.er, eye: [A.cx + A.ed, A.ey], eye2: [A.cx - A.ed, A.ey],
    mouth: [A.mx !== undefined ? A.mx : A.cx + A.ed * 0.3, A.my], ground: headH - A.my, hair: view.hair, hasRed1: view.rig === 'biped'
  };
}

export function standingHeight(view) {
  return view.dims.H;
}

// what an actor needs pre-built in this scene: faces, effects and the items it may hold
function actorNeeds(story, scene, id) {
  const cat = story.catalog;
  const faces = new Set(['neutral', 'wide']);
  const fx = new Set();
  for (const m of scene.emotionMarks[id]) {
    const lv = cat.emotions[m.emotion].levels[String(m.intensity)];
    faces.add(lv.face);
    for (const e of lv.effects) fx.add(e);
  }
  const items = new Set();
  const init = scene.initialActors[id];
  if (init.holding) items.add(init.holding);
  for (const iid of scene.items) for (const ev of scene.itemTracks[iid]) { if (ev.actor === id || ev.to === id) items.add(iid); }
  return { faces: Array.from(faces), fx: Array.from(fx), items: Array.from(items) };
}

// a ground shadow: a flat ellipse centred on the ground point, as a path of four curves (D4)
function groundShadowD(rx, ry) {
  const K = 0.5523;
  const p = (x, y) => num(x) + ',' + num(y);
  return 'M' + p(0, -ry) + 'C' + p(K * rx, -ry) + ' ' + p(rx, -K * ry) + ' ' + p(rx, 0) + 'C' + p(rx, K * ry) + ' ' + p(K * rx, ry) + ' ' + p(0, ry) +
    'C' + p(-K * rx, ry) + ' ' + p(-rx, K * ry) + ' ' + p(-rx, 0) + 'C' + p(-rx, -K * ry) + ' ' + p(-K * rx, -ry) + ' ' + p(0, -ry) + 'Z';
}

function shadowNode(key, w, light) {
  const n = h('path', { d: groundShadowD(w / 2, w * 0.09), fill: light.shadow.color, opacity: num(light.shadow.opacity) });
  return kg(key, {}, [n]);
}

// clouds go between the sky bands (and stars) and the sun or moon, so the celestial body stays readable
function skyWithClouds(sky, clouds) {
  const isBody = (n) => n.attrs['data-part'] === 'sun' || n.attrs['data-part'] === 'sunrays' || n.attrs['data-part'] === 'moon';
  return [h('g', sky.attrs, sky.children.filter((n) => !isBody(n)).concat(clouds, sky.children.filter(isBody)))];
}

export function buildSceneView(story, sceneId) {
  const cat = story.catalog;
  const scene = getScene(story, sceneId);
  const set = story.sets[scene.set];
  const light = cat.lights[scene.light];
  const stage = cat.stage;
  const ctx = { catalog: cat, light, far: false, farFade: stage.farFade };
  const fctx = Object.assign({}, ctx, { far: true });
  const GY = stage.groundY;

  // scenery
  const skyPieces = [];
  const farPieces = [];
  const backPieces = [];
  const frontPieces = [];
  const pieceShadows = [];
  set.pieces.forEach((p, i) => {
    const r = seededRandom('piece:' + scene.set + ':' + i);
    const flip = p.flip ? -1 : 1;
    if (p.layer === 'sky') {
      const y = 150 + r() * 170;
      skyPieces.push(h('g', { transform: 'translate(' + num(p.x) + ',' + num(y) + ') scale(' + num(flip * (0.85 + r() * 0.3)) + ',1)' }, [drawPiece(p.piece, p.variant, p.color, ctx)]));
    } else if (p.layer === 'far') {
      farPieces.push(h('g', { transform: 'translate(' + num(p.x) + ',' + num(stage.horizonY + 4) + ') scale(' + num(flip * stage.farScale) + ',' + num(stage.farScale) + ')' }, [drawPiece(p.piece, p.variant, p.color, flip < 0 ? Object.assign({}, fctx, { mirror: true }) : fctx)]));
    } else {
      const node = h('g', { transform: 'translate(' + num(p.x) + ',' + num(GY) + ')' + (flip < 0 ? ' scale(-1,1)' : ''), 'data-piece-layer': p.layer }, [drawPiece(p.piece, p.variant, p.color, flip < 0 ? Object.assign({}, ctx, { mirror: true }) : ctx)]);
      const def = cat.pieces[p.piece];
      if (p.piece !== 'rug' && p.piece !== 'water' && p.piece !== 'window') pieceShadows.push(h('g', { transform: 'translate(' + num(p.x) + ',' + num(GY) + ')' }, [h('path', { d: groundShadowD(def.width * 0.55, def.width * 0.07), fill: light.shadow.color, opacity: num(light.shadow.opacity) })]));
      (p.layer === 'front' ? frontPieces : backPieces).push(node);
    }
  });
  const base = drawBase(set.base, ctx, fctx);

  // cast
  const actors = {};
  const actorNodes = [];
  const shadowNodes = [];
  const fxNodes = [];
  for (const id of scene.cast) {
    const ch = story.characters[id];
    const need = actorNeeds(story, scene, id);
    const fxFlags = {};
    for (const e of need.fx) fxFlags[e] = true;
    const key = 'a:' + id;
    const view = buildCharacter(ch, Object.assign({}, ctx, { faces: need.faces, fx: fxFlags, key }));
    const geo = fxGeometry(view);
    const faceBoxes = {};
    for (const ver of ['R', 'L']) {
      const pre = key + ':' + ver + ':';
      const slot = findKey(view.tree, pre + 'headfx');
      if (slot) slot.children.push(...buildHeadFx(Object.assign({ pre }, geo), need.fx, ctx));
      const held = findKey(view.tree, pre + 'held');
      if (held) {
        for (const iid of need.items) {
          const it = scene.initialItems[iid];
          const off = view.rig === 'biped' ? 'translate(' + num(view.dims.armW * 0.35) + ',' + num(view.dims.armW * 1.1) + ')' : '';
          held.children.push(kg(pre + 'held:' + iid, { display: 'none', transform: off || undefined }, [drawItem(it.item, ctx)]));
        }
      }
      // eye and mouth boxes of every face, for the morph when the emotion changes (A75)
      for (const f of need.faces) {
        const fb = {};
        for (const part of ['eyes', 'mouth']) {
          const n = findKey(view.tree, pre + part + ':' + f);
          const m = n ? measure(n, [1, 0, 0, 1, 0, 0], {}) : null;
          if (m && m.box) fb[part] = m.box;
        }
        faceBoxes[ver + f] = fb;
      }
    }
    const M = { H: view.dims.H, R: geo.r, legW: view.rig === 'biped' ? view.dims.legW : (view.dims.legW || 6) };
    const fxg = kg(key + ':fx', {}, buildMotionFx(key + ':fx:', M, ctx));
    const shW = view.rig === 'biped' ? view.dims.torsoW * 1.3 : (view.rig === 'quadruped' ? view.dims.BL * 1.05 : view.dims.H * 0.8);
    const sh = shadowNode(key + ':shadow', shW, light);
    actors[id] = { id, view, geo, need, key, M, ch, seed: sceneId + ':' + id, faceBoxes, fxNode: fxg };
    actorNodes.push(view.tree);
    shadowNodes.push(sh);
    fxNodes.push(fxg);
  }

  // items in the world (on the ground or flying)
  const itemNodes = [];
  for (const iid of scene.items) {
    const it = scene.initialItems[iid];
    itemNodes.push(kg('item:' + iid, { display: 'none' }, [drawItem(it.item, ctx)]));
  }

  // balloons
  const balloonNodes = {};
  const balloonList = [];
  for (const bl of scene.balloons) {
    const node = buildBalloon('bl:' + bl.beat, bl.kind, bl.lines, cat);
    balloonNodes[bl.beat] = node;
    balloonList.push(node);
  }

  // The world goes through the camera (D10); the sky and the far layer carry their own transform for
  // the parallax, and the balloons stay on the screen, outside the camera, so their text keeps its size.
  // Under the sky, one plain backdrop of its own colour: wherever the parallax takes it, the sky layer
  // covers the whole screen.
  const skyTree = drawSky(scene.light, ctx, scene.set);
  let skyFill = null;
  walkTree(skyTree, (n) => { if (!skyFill && n.tag === 'rect' && n.attrs.fill) skyFill = n.attrs.fill; });
  if (!skyFill) skyFill = light.sky[2];
  const farKids = base.children.filter((c) => c.attrs['data-base-far']).concat(farPieces);
  const groundLayer = h('g', { 'data-layer': 'ground' }, base.children.filter((c) => !c.attrs['data-base-far']));
  const castLayer = kg('layer:cast', { 'data-layer': 'cast' }, actorNodes);
  const camera = kg('camera', { 'data-camera': '' }, [
    kg('layer:sky', { 'data-layer': 'sky' }, [h('rect', { x: '-40', y: '-40', width: '2000', height: '1160', fill: skyFill })].concat(skyWithClouds(skyTree, skyPieces))),
    kg('layer:far', { 'data-layer': 'far' }, farKids),
    groundLayer,
    h('g', { 'data-layer': 'shadows' }, pieceShadows.concat(shadowNodes)),
    h('g', { 'data-layer': 'back' }, backPieces),
    h('g', { 'data-layer': 'front' }, frontPieces),
    h('g', { 'data-layer': 'fx' }, fxNodes),
    castLayer,
    h('g', { 'data-layer': 'items' }, itemNodes)
  ]);
  const tree = h('g', { 'data-scene': sceneId }, [camera, h('g', { 'data-layer': 'balloons' }, balloonList)]);

  const poses = poseTable(cat);
  const view = { sceneId, tree, actors, balloonNodes, scene, story, poses, blendCache: new Map(), lastPose: {}, blendFrom: {}, balloonPlan: {}, lastBoxes: [], lastStageBoxes: [], title: sceneId === TITLE_SCENE };
  // how far below the screen's centre line the ground starts (for the far layer's foot, D10); none
  // when there is no far layer
  const gm = farKids.length ? measure(groundLayer, [1, 0, 0, 1, 0, 0], {}).box : null;
  view.horizonG = farKids.length ? (gm ? gm[1] : stage.horizonY) - 540 : 0;
  if (view.title) view.titleLayout = titleLayout(view);
  view.update = (frame) => updateScene(view, frame);
  // boxes of the characters on the screen (after the camera) and on the stage (before it)
  view.boxes = () => view.lastBoxes;
  view.stageBoxes = () => view.lastStageBoxes;
  view.camera = () => view.lastCamera;
  // forget what was drawn (when the scene is shown again, or after planning the camera and the balloons)
  view.reset = () => { view.blendCache.clear(); view.lastPose = {}; view.blendFrom = {}; };
  // the camera first (D10), then the balloons, placed on the screen that camera shows
  view.sampleCache = new Map();
  view.camPlan = planCamera(view);
  planBalloons(view);
  view.sampleCache = null;
  view.reset();
  const cam0 = cameraAt(view.camPlan, 0);
  camera.attrs.transform = cameraTransform(cam0);
  view.lastCamera = cameraNumbers(cam0);
  return view;
}

// ---------- title screen: every character in a row, feet on the ground line, boxes apart (R5) ----------

function titleLayout(view) {
  const cat = view.story.catalog;
  const GY = cat.stage.groundY;
  const ids = view.scene.cast;
  const widths = [];
  for (const id of ids) {
    const sv = view.actors[id];
    const pose = idlePose(sv.view.rig, { posture: 'standing', dims: sv.view.dims, clock: 0, seed: 'title', timing: cat.timing.idle });
    pose.ver = 'R';
    const u = rigUpdate(sv.view, pose);
    const m = measure(sv.view.tree.children[0], mTrans(0, GY), u.out);
    const box = m.box || [-50, GY - 100, 50, GY];
    // room for arms, tics and breathing
    widths.push({ id, left: -box[0] + 26, right: box[2] + 26 });
  }
  const gap = 36;
  let total = gap * (ids.length - 1);
  for (const w of widths) total += w.left + w.right;
  const scale = Math.min(1, 1820 / Math.max(1, total));
  let x = 960 - (total * scale) / 2;
  const out = {};
  widths.forEach((w, i) => {
    const cx = x + w.left * scale;
    out[w.id] = { x: cx, facing: cx < 960 ? 1 : -1, scale };
    x += (w.left + w.right + gap) * scale;
    if (i === 0 && ids.length === 1) out[w.id].facing = 1;
  });
  return out;
}

// ---------- per-frame solving ----------

// The mood of a character at a frame (spec 0.2, D5 and D6): the story's tone, its temperament, its
// emotion and, while the emotion changes, the previous one with its weight (BLEND_MS, as the face).
export function moodOf(story, a, t) {
  const cat = story.catalog;
  const toneId = (story.meta && story.meta.tone) || 'comedy';
  const tone = cat.tones ? cat.tones[toneId] : null;
  const ch = story.characters[a.id];
  let w = 1;
  if (a.emotionPrev && t !== undefined) w = smooth(clamp((t - (a.emotionSince || 0)) / (BLEND_MS / 1000), 0, 1));
  return {
    tone: toneId, X: tone ? tone.exaggeration : 1, cartoonEffects: tone ? tone.cartoonEffects : 'all',
    temperament: ch ? ch.temperament || null : null,
    emotion: a.emotion, intensity: a.intensity,
    prev: a.emotionPrev && w < 1 ? { emotion: a.emotionPrev, intensity: a.intensityPrev } : null, w
  };
}

// Which of a level's effects are drawn in a tone (D5): natural ones always; cartoon ones as the
// tone's cartoonEffects say (all; only at intensity 3; none).
export function effectAllowed(cat, mood, effect, intensity) {
  const def = cat.effects[effect];
  if (!def) return false;
  if (def.register !== 'cartoon') return true;
  const ce = mood ? mood.cartoonEffects : 'all';
  return ce === 'all' || (ce === 'intensity3' && intensity >= 3);
}

export function emotionFx(cat, actor, clockOverride, t, mood) {
  const loops = {};
  const bursts = {};
  const lv = cat.emotions[actor.emotion].levels[String(actor.intensity)];
  const amp = EMOTION_AMP[actor.intensity] || 1;
  // natural effects follow the tone too, never below 0.6 of their size (D5)
  const nat = mood ? Math.max(mood.X, 0.6) : 1;
  const size = (e, a) => (cat.effects[e] && cat.effects[e].register === 'natural' ? a * nat : a);
  // when the emotion changes, the old loops (droop, shake, bounce...) fade out and the new ones fade in
  // during BLEND_MS, so the body never jumps
  let w = 1;
  if (actor.emotionPrev && t !== undefined) w = smooth(clamp((t - (actor.emotionSince || 0)) / (BLEND_MS / 1000), 0, 1));
  for (const e of lv.effects) if (cat.effects[e].phase === 'loop' && effectAllowed(cat, mood, e, actor.intensity)) loops[e] = size(e, amp) * w;
  if (w < 1) {
    const plv = cat.emotions[actor.emotionPrev].levels[String(actor.intensityPrev)];
    const pamp = EMOTION_AMP[actor.intensityPrev] || 1;
    for (const e of plv.effects) if (cat.effects[e].phase === 'loop' && effectAllowed(cat, mood, e, actor.intensityPrev)) loops[e] = (loops[e] || 0) + size(e, pamp) * (1 - w);
  }
  for (const b of actor.bursts) {
    const blv = cat.emotions[b.emotion].levels[String(b.intensity)];
    for (const e of blv.effects) {
      const def = cat.effects[e];
      if (def.phase === 'burst' && b.t >= 0 && b.t < def.seconds && effectAllowed(cat, mood, e, b.intensity)) bursts[e] = { u: b.t / def.seconds, amp: size(e, EMOTION_AMP[b.intensity] || 1), t: b.t };
    }
  }
  return { loops, bursts, face: lv.face, amp, clock: clockOverride === undefined ? actor.clock : clockOverride };
}

// talking, thinking, waving or pointing while sitting or lying: the upper body acts, the posture stays
const UPPER_BODY = { talk: true, think: true, wave: true, point: true };
const UPPER_KEYS = {
  biped: ['aF', 'aB', 'wF', 'wB', 'hand'],
  quadruped: ['mouth', 'ears', 'tailWag'],
  bird: ['wingF', 'wingB', 'beak']
};

function onPosture(rig, base, act) {
  const out = base;
  // lying down, the limbs keep the posture (a gesture would go into the ground); the face still acts
  for (const k of UPPER_KEYS[rig]) {
    if (act[k] === undefined || (base.lie && k !== 'hand' && k !== 'mouth' && k !== 'beak')) continue;
    out[k] = Array.isArray(act[k]) ? act[k].slice() : act[k];
  }
  if (!base.lie) out.head = (base.head || 0) + (act.head || 0) * 0.5;
  out.face = Object.assign({}, base.face, act.face);
  out.fx = act.fx;
  out.phase = act.phase;
  out.sy = act.sy;
  out.sx = act.sx;
  return out;
}

// during the pause before a reaction (A59) the effects of the previous emotion freeze where they are
function frozenClock(a) {
  if (a.act && a.act.reaction && a.act.t < TAKE_PAUSE) return a.clock - a.act.t;
  return a.clock;
}

// How big a reaction beat's take is: a beat that brings an emotion (or a new intensity) takes as its
// intensity and the tone say (D5); a beat that only speaks reacts with the head and the eyes.
function reactionLevel(view, a, mood) {
  const scene = view.scene;
  const b = scene.beats[a.act.beat];
  const marks = (scene.emotionMarks && scene.emotionMarks[a.id]) || [];
  const brings = !!b && marks.some((m) => Math.abs(m.t - (b.start + EMOTION_DELAY)) < 1e-6);
  return brings ? takeLevel(mood.tone, a.emotion, a.intensity) : 1;
}

function rawPose(view, a, sv, frame) {
  const rig = a.rig;
  const dims = sv.view.dims;
  const cat = view.story.catalog;
  const timing = cat.timing.idle;
  const poses = view.poses;
  // the mood: tone, temperament and emotion, and the body they ask for (D5, D6)
  const mood = moodOf(view.story, a, frame.t);
  const body = moodBody(mood);
  const X = mood.X;
  let pose;
  let idle = false;
  const byId = frame.byId;
  if (a.act && !a.act.reaction) {
    const act = a.act;
    const tgt = act.targetId && byId && byId[act.targetId] ? byId[act.targetId] : null;
    const c = {
      p: act.p, t: Math.max(0, act.t), dur: act.dur, dist: act.dist, heightPx: act.heightPx, dims, turning: act.turning,
      targetDx: act.targetX !== null ? (act.targetX - a.x) * a.facing : undefined,
      targetUp: tgt ? tgt.heightPx * 0.85 : 200,
      partnerDx: act.targetX !== null ? Math.abs(act.targetX - act.fromX) : 240,
      seatTo: act.seatTo, mood, body
    };
    pose = poses[act.action].variants[act.variant][rig](c);
    if (!act.standUp && a.posture !== 'standing' && UPPER_BODY[act.action]) pose = onPosture(rig, moodPosturePose(rig, a.posture, a.seatH, a.lie, dims, body), pose);
    if (act.standUp) {
      const from = moodPosturePose(rig, act.standUp.from, act.standUp.seatH, act.standUp.lie, dims, body);
      const k = smooth(act.standUp.p);
      pose = blendPose(from, pose, k);
      // (getting up is a little push up with the legs; the body keeps its size, D5)
      pose.y = (pose.y || 0) - Math.sin(k * Math.PI) * 26 * (0.5 + 0.5 * X);
      pose.sy = 1;
      pose.sx = 1;
      pose.fx = {};
    }
  } else if (a.act && a.act.reaction) {
    pose = reactionPose(rig, { p: a.act.p, t: a.act.t, dur: a.act.dur, dims, mood, body, level: reactionLevel(view, a, mood) }, a.emotion);
    if (a.posture !== 'standing') {
      const base = moodPosturePose(rig, a.posture, a.seatH, a.lie, dims, body);
      base.sy = pose.sy; base.sx = pose.sx; base.face = Object.assign({}, base.face, pose.face);
      pose = base;
    }
  } else if (a.passive) {
    const pp = a.passive;
    if (pp.type === 'hugged') {
      pose = poses.hug.variants[pp.variant][rig]({ p: pp.p, t: Math.max(0, pp.t), dur: pp.dur, dims, partnerDx: Math.abs(pp.partnerX - a.x), passive: true, mood, body });
      pose.sy = 1; pose.sx = 1;
    } else {
      pose = idlePose(rig, { posture: a.posture, seatH: a.seatH, lie: a.lie, dims, clock: a.clock, seed: sv.seed, timing, mood, body });
      if (rig === 'biped' && a.posture !== 'lying') {
        const k = Math.sin(clamp((pp.p - 0.3) / 0.6, 0, 1) * Math.PI * 0.5) * (pp.p > 0.92 ? 1 - (pp.p - 0.92) / 0.08 : 1);
        pose.aF = [lerp(pose.aF[0], 75, k), lerp(pose.aF[1], 30, k)];
      } else if (rig === 'quadruped') pose.mouth = pp.p > 0.6 ? 0.5 : 0;
    }
  } else {
    pose = idlePose(rig, { posture: a.posture, seatH: a.seatH, lie: a.lie, dims, clock: a.clock, seed: sv.seed, timing, mood, body });
    idle = true;
    if (a.lastAct) {
      settleAfter(pose, rig, a.lastAct.action, a.lastAct.ended, X);
      // in the quiet tones, a fall ends with the eyes shut a moment instead of the stars (D5)
      if (a.lastAct.action === 'fall' && softTone(mood.tone) && a.lastAct.since >= 0 && a.lastAct.since < 0.6) pose.face = Object.assign({}, pose.face, { eyes: 'closed' });
    }
  }
  const emo = emotionFx(cat, a, frozenClock(a), frame.t, mood);
  const freeze = a.act && a.act.reaction && a.act.t < TAKE_PAUSE;
  applyEmotion(pose, rig, freeze ? { loops: emo.loops, bursts: {} } : emo, emo.clock, idle, { X, body });
  if (pose.sy > 1.35) pose.sy = 1.35;
  if (pose.sy < 0.7) pose.sy = 0.7;
  pose.sx = 1 / pose.sy;
  return { pose, idle, emo, mood };
}

// the pose at the end of the previous segment (cached once per boundary)
function prevSegmentPose(view, a, sv, frame) {
  const key = a.id + '@' + a.segStart.toFixed(4);
  let pr = view.blendCache.get(key);
  if (pr) return pr;
  const t0 = a.segStart - 1e-4;
  const f0 = sampleScene(view.story, view.sceneId, t0, a.clock - (frame.t - t0));
  const a0 = f0.actors.find((x) => x.id === a.id);
  const by = {};
  for (const x of f0.actors) by[x.id] = x;
  f0.byId = by;
  pr = rawPose(view, a0, sv, f0).pose;
  if (view.blendCache.size > 400) view.blendCache.clear();
  view.blendCache.set(key, pr);
  return pr;
}

function solvePose(view, a, sv, frame) {
  const r = rawPose(view, a, sv, frame);
  // the core decides beat edges with a 1e-9 tolerance: use the same here
  const since = Math.max(0, frame.t - (a.segStart || 0) + 1e-9);
  const B = BLEND_MS / 1000;
  if (!view.title && a.segStart > 0 && since < B + TAKE_PAUSE) {
    const prev = blendSource(view, a, sv, frame);
    const reaction = a.act && a.act.reaction;
    if (since < B) {
      const k = smooth(since / B);
      const mixed = blendPose(prev, r.pose, k);
      for (const key of ['phase', 'fx', 'face', 'legs', 'wheel', 'hand', 'spin', 'gaitFeet', 'gaitInfo', 'hopInfo', 'kneeGuard']) mixed[key] = r.pose[key];
      // a walk or a run keeps its own feet: resting feet stay put while the body starts to move
      mixed.sy = lerp(prev.sy || 1, r.pose.sy || 1, k);
      mixed.sx = 1 / mixed.sy;
      if (r.pose.gaitFeet || r.pose.hopInfo) {
        for (const key of GAIT_KEYS) if (r.pose[key] !== undefined) mixed[key] = r.pose[key];
      }
      r.pose = mixed;
    }
    if (reaction) {
      // the root holds still through the pause, then eases into the take
      const rk = since < TAKE_PAUSE ? 0 : smooth((since - TAKE_PAUSE) / B);
      for (const key of ['x', 'y', 'rot', 'pivot']) r.pose[key] = lerp(prev[key] || 0, r.pose[key] || 0, rk);
    }
  }
  // the feet of a walk or a run are placed in the world: set them again for the final squash and height
  if (r.pose.gaitFeet) settleFeet(r.pose, sv.view.rig, sv.view.dims);
  // (the next beat blends from the pose before the gaze, the nod and the swing: those are worked out
  // again for every instant, so they never count twice)
  const last = { t: frame.t, segStart: a.segStart, pose: copyPose(r.pose), drawn: r.pose };
  view.lastPose[a.id] = last;
  if (!view.title) {
    applyGaze(view, a, r.pose, frame.t);
    applyNod(view, a, r.pose, frame.t);
  }
  applySwing(view, a, r.pose, frame.t);
  return r;
}

// ---------- acting with the others (spec 0.2, D7): gaze, listening and secondary motion ----------
// All of it is a pure function of the scene's timeline and t: a still drawn alone gives the same
// numbers as the same instant in playback.

const GAZE_BLEND = 0.25;
const GAZE_HEAD_MAX = 8;
const LISTEN_FROM = 0.2;
const LISTEN_AFTER = 0.3;
const SHY_LOOK = 1.0;
const MOVERS = { walk: true, run: true, jump: true, fall: true, give: true, hug: true, point: true, pick_up: true };
const TRAVEL = { walk: true, run: true, jump: true };

// Where a character's root is, which way it faces and its posture at any instant, from the timeline
// (the same numbers sampleScene gives).
export function actorAt(scene, id, t) {
  const init = scene.initialActors[id];
  let x = init.x;
  let facing = init.facing;
  let posture = init.posture;
  let beat = null;
  for (const tr of scene.tracks[id]) {
    if (tr.passive) continue;
    const b = scene.beats[tr.beat];
    if (b.start > t + 1e-9) break;
    if (t < b.end - 1e-9) {
      beat = b;
      x = b.fromX;
      const local = t - b.start;
      const standing = b.standUp > 0 && local < b.standUp;
      if (TRAVEL[b.action] && !standing) {
        const p = b.motionDur > 0 ? clamp((local - b.standUp) / b.motionDur, 0, 1) : 1;
        x = lerp(b.fromX, b.toX, travelProgress(b.action, p));
      }
      facing = b.facingTo !== b.facingFrom && local < 0.075 ? b.facingFrom : b.facingTo;
      posture = standing ? b.postureFrom : (b.postureFrom === 'standing' || b.standUp ? 'standing' : b.postureFrom);
    } else {
      x = b.after.x;
      facing = b.after.facing;
      posture = b.after.posture;
    }
  }
  return { x, facing, posture, beat };
}

function onstageAt(view, x) { return x > -60 && x < 1980; }

// the height of the eyes above the ground, roughly, for a posture
function eyeHeight(view, id, posture) {
  const ch = view.story.characters[id];
  const h = ch ? ch.heightPx : 300;
  if (posture === 'sitting') return h * 0.62;
  if (posture === 'lying') return h * 0.15;
  return ch && ch.rig !== 'biped' ? h * 0.75 : h * 0.88;
}

// The gaze rule that wins at an instant (D7): a key that names it (a change of key starts a blend), and
// where it looks: at a character (id), at a point on the stage (x), at the front, or nothing to change.
function gazeRule(view, id, t) {
  const scene = view.scene;
  const me = actorAt(scene, id, t);
  const tp = view.story.characters[id] ? view.story.characters[id].temperament : null;
  // 1. speaking: at the beat's target; without one, at the nearest character it faces; else ahead
  for (const bl of scene.balloons) {
    if (bl.actor !== id || bl.kind !== 'speech' || t < bl.start || t >= bl.end) continue;
    const b = scene.beats[bl.beat];
    if (b.targetIsChar) return { key: 'say>' + b.targetId, id: b.targetId, me };
    if (b.targetX !== null) return { key: 'say>@' + b.targetX, x: b.targetX, me };
    let best = null;
    for (const o of scene.cast) {
      if (o === id) continue;
      const oa = actorAt(scene, o, t);
      const dx = (oa.x - me.x) * me.facing;
      if (dx > 1 && onstageAt(view, oa.x) && (!best || dx < best.dx)) best = { id: o, dx };
    }
    return best ? { key: 'say>' + best.id, id: best.id, me } : { key: 'say>front', front: true, me };
  }
  const own = me.beat;
  // an action (or a reaction) with a target looks at it
  if (own && own.targetId !== null) return own.targetIsChar ? { key: 'act>' + own.targetId, id: own.targetId, me } : { key: 'act>@' + own.targetX, x: own.targetX, me };
  // 2. listening: at whoever speaks, from LISTEN_FROM after the balloon shows to LISTEN_AFTER after it goes
  // (an action without a target, a jump or a wave, keeps its eyes on whoever speaks too, so nobody looks
  // away and back when it ends)
  let listen = null;
  for (const bl of scene.balloons) {
    if (bl.actor === id || bl.kind !== 'speech') continue;
    if (t >= bl.start + LISTEN_FROM && t < bl.end + LISTEN_AFTER && (!listen || bl.start > listen.start)) listen = bl;
  }
  if (listen) {
    const n = Math.floor((t - listen.start - LISTEN_FROM) / SHY_LOOK);
    // (the shy look at whoever speaks a moment, then down, by turns)
    if (tp === 'shy' && n % 2 === 1) return { key: 'listen>' + listen.beat + ':down', down: true, me, bl: listen };
    return { key: 'listen>' + listen.beat + (tp === 'shy' ? ':' + n : ''), id: listen.actor, me, bl: listen };
  }
  if (own && !own.reaction) return { key: 'none', me };
  // 3. somebody moving in the current group
  for (const g of scene.groups) {
    if (t < g.start || t >= g.start + g.dur) continue;
    for (const bi of g.beats) {
      const b = scene.beats[bi];
      if (b.actor !== id && MOVERS[b.action] && t < b.end) return { key: 'mover>' + b.actor, id: b.actor, me };
    }
  }
  // 4. the temperament's own calendar (the idle pose's looks)
  return { key: 'none', me };
}

// The instants where the gaze rule may change, for one character (cached per view)
function gazeEvents(view, id) {
  if (!view.gazeEvents) view.gazeEvents = {};
  if (view.gazeEvents[id]) return view.gazeEvents[id];
  const scene = view.scene;
  const ev = [];
  for (const bl of scene.balloons) {
    ev.push(bl.start, bl.end, bl.start + LISTEN_FROM, bl.end + LISTEN_AFTER);
    for (let k = bl.start + LISTEN_FROM + SHY_LOOK; k < bl.end + LISTEN_AFTER; k += SHY_LOOK) ev.push(k);
  }
  for (const b of scene.beats) ev.push(b.start, b.end);
  for (const g of scene.groups) ev.push(g.start, g.start + g.dur);
  ev.sort((p, q) => p - q);
  view.gazeEvents[id] = ev;
  return ev;
}

// Where a rule makes the eyes look (local pupils, x forward) and how far the head turns (+ = down).
function gazeAim(view, id, rule, t, tp) {
  if (rule.key === 'none') return null;
  const me = rule.me;
  if (rule.front) return { look: [0, 0], head: 0 };
  if (rule.down) return { look: [0.25, 0.9], head: 6 };
  let tx;
  let ty;
  const myEye = eyeHeight(view, id, me.posture);
  if (rule.id) {
    const o = actorAt(view.scene, rule.id, t);
    tx = o.x;
    ty = eyeHeight(view, rule.id, o.posture);
  } else {
    tx = rule.x;
    ty = myEye;
  }
  const dx = (tx - me.x) * (me.facing >= 0 ? 1 : -1);
  // (screen y grows downward: a target whose eyes are lower is below)
  const dy = myEye - ty;
  const ang = Math.atan2(dy, Math.max(40, Math.abs(dx)));
  const side = Math.abs(dx) < 1 ? 1 : Math.sign(dx);
  const look = [side * Math.cos(ang), 0.8 * Math.sin(ang)];
  let head = clamp((ang * 180) / Math.PI * 0.6, -GAZE_HEAD_MAX, GAZE_HEAD_MAX);
  if (tp === 'grumpy') head *= 0.5;
  if (tp === 'proud') head = clamp(head - 4, -GAZE_HEAD_MAX, GAZE_HEAD_MAX);
  return { look, head };
}

// The gaze at an instant, with the change of target blended in GAZE_BLEND (pupils ease out, the head
// eases in and out). own: the look the pose already has (the idle calendar), for rule 4.
export function gazeAt(view, id, t, own) {
  const tp = view.story.characters[id] ? view.story.characters[id].temperament : null;
  const rule = gazeRule(view, id, t);
  const cur = gazeAim(view, id, rule, t, tp);
  // the last change of rule within the blend
  let since = null;
  const ev = gazeEvents(view, id);
  for (let i = ev.length - 1; i >= 0; i--) {
    const e = ev[i];
    if (e > t + 1e-9) continue;
    if (e <= t - GAZE_BLEND) break;
    if (gazeRule(view, id, e - 1e-4).key !== gazeRule(view, id, e + 1e-6).key) { since = e; break; }
  }
  const base = { look: own || [0, 0], head: 0 };
  const now = cur || base;
  if (since === null) return cur ? Object.assign({ on: true }, cur) : null;
  const before = gazeAim(view, id, gazeRule(view, id, since - 1e-4), since - 1e-4, tp) || base;
  const u = clamp((t - since) / GAZE_BLEND, 0, 1);
  const e1 = 1 - (1 - u) * (1 - u);
  const e2 = smooth(u);
  return { on: true, look: [lerp(before.look[0], now.look[0], e1), lerp(before.look[1], now.look[1], e1)], head: lerp(before.head, now.head, e2) };
}

function applyGaze(view, a, pose, t) {
  // the double take of a reaction's pause keeps its own look (A59)
  if (a.act && a.act.reaction && a.act.t < TAKE_PAUSE) return;
  if (!a.onstage && !a.act) return;
  const g = gazeAt(view, a.id, t, pose.face && pose.face.look);
  if (!g) return;
  pose.face = Object.assign({}, pose.face, { look: g.look, gaze: true });
  // lying down the head stays turned up off the ground: only the eyes follow
  if (!pose.lie && posture(a) !== 'lying') pose.head = (pose.head || 0) + g.head;
}

function posture(a) { return a.posture || 'standing'; }

// Nodding (D7): 0.3 s before a balloon goes, each listener with happy, tender, neutral or determined
// nods once (head +8° and back, in 0.45 s; sad, slower). The shy never nod.
const NOD = { happy: 0.45, tender: 0.45, neutral: 0.45, determined: 0.45, sad: 0.7 };
const NOD_DEG = 8;
export function nodAt(view, a, t) {
  const tp = view.story.characters[a.id] ? view.story.characters[a.id].temperament : null;
  const len = NOD[a.emotion];
  if (!len || tp === 'shy') return 0;
  const scene = view.scene;
  for (const bl of scene.balloons) {
    if (bl.actor === a.id || bl.kind !== 'speech') continue;
    const t0 = bl.end - 0.3;
    if (t < t0 || t >= t0 + len) continue;
    const rule = gazeRule(view, a.id, t0);
    if (rule.key !== 'listen>' + bl.beat) continue;
    return NOD_DEG * Math.sin(((t - t0) / len) * Math.PI);
  }
  return 0;
}

function applyNod(view, a, pose, t) {
  if (a.act && !a.act.reaction) return;
  if (pose.lie || posture(a) === 'lying') return;
  const n = nodAt(view, a, t);
  if (n) pose.head = (pose.head || 0) + n;
}

// ---------- secondary motion (D7): hair, skirt, scarf, ears and tails follow the root ----------

// An underdamped follower of the root's x: its lag d = x̄ - x, in px. Worked out from the timeline over
// the last SWING_SPAN seconds on a fixed grid (the same steps whatever frame asks), so it is pure in t.
const SWING_ZETA = 0.4;
const SWING_HZ = 2;
const SWING_SPAN = 1.2;
const SWING_STEP = 1 / 120;
const SWING_K = 0.16;
const SWING_MAX = 15;
const LAND_DEG = 11;
// how much each part swings
export const SWING_GAIN = { hairSwing: 1, skirtSwing: 0.75, scarfSwing: 1.2, earSwing: 0.9, tailSwing: 0.85 };
const SWING_PARTS = { biped: ['hairSwing', 'skirtSwing', 'scarfSwing'], quadruped: ['earSwing', 'tailSwing'], bird: ['tailSwing'] };

function travelIn(scene, id, t0, t1) {
  for (const tr of scene.tracks[id]) {
    if (tr.passive) continue;
    const b = scene.beats[tr.beat];
    if (!TRAVEL[b.action] || b.fromX === b.toX) continue;
    if (b.motionStart <= t1 && b.motionStart + b.motionDur >= t0) return true;
  }
  return false;
}

export function swingLag(scene, id, t) {
  if (!travelIn(scene, id, t - SWING_SPAN, t)) return 0;
  const w = 2 * Math.PI * SWING_HZ;
  const h = SWING_STEP;
  const n0 = Math.floor((t - SWING_SPAN) / h);
  let y = actorAt(scene, id, n0 * h).x;
  // (starting with the root's own speed, so a walk already under way adds no swing of its own)
  let v = (y - actorAt(scene, id, (n0 - 1) * h).x) / h;
  let x1 = y;
  let n = n0;
  // y'' = w² (x - y) - 2ζw y'  (semi-implicit Euler on the grid, then the last bit to t)
  while ((n + 1) * h <= t + 1e-9) {
    n++;
    x1 = actorAt(scene, id, n * h).x;
    v += h * (w * w * (x1 - y) - 2 * SWING_ZETA * w * v);
    y += h * v;
  }
  const rest = t - n * h;
  if (rest > 1e-9) {
    x1 = actorAt(scene, id, t).x;
    const v2 = v + rest * (w * w * (x1 - y) - 2 * SWING_ZETA * w * v);
    y += rest * v2;
  } else x1 = actorAt(scene, id, t).x;
  return y - x1;
}

// a damped bounce once a jump lands (0.5 s), in degrees
function landingBounce(scene, id, t) {
  let out = 0;
  for (const tr of scene.tracks[id]) {
    if (tr.passive) continue;
    const b = scene.beats[tr.beat];
    if (b.action !== 'jump') continue;
    const land = b.motionStart + b.motionDur * (1 - PHASES.jump[1]);
    const s = t - land;
    if (s >= 0 && s < 1) out += LAND_DEG * Math.exp(-8 * s) * Math.sin(2 * Math.PI * 2.2 * s);
  }
  return out;
}

// The swing of each loose part, in degrees: negative when its free end trails backward (toward -x in
// the character's own drawing, which faces +x). Front A draws them about their roots.
export function swingAt(view, id, t) {
  const scene = view.scene;
  const ch = view.story.characters[id];
  const parts = SWING_PARTS[ch ? ch.rig : 'biped'] || [];
  const me = actorAt(scene, id, t);
  const base = SWING_K * swingLag(scene, id, t) * (me.facing >= 0 ? 1 : -1);
  const land = landingBounce(scene, id, t);
  const out = {};
  for (const k of parts) out[k] = clamp((base + land) * SWING_GAIN[k], -SWING_MAX, SWING_MAX);
  return out;
}

function applySwing(view, a, pose, t) {
  // person.mjs and animal.mjs draw hairSwing, skirtSwing, scarfSwing (people), earSwing and tailSwing
  // (dogs, cats, birds), each rotating the part about its root; also chest and hand (spec 0.2, D14).
  const s = view.title ? null : swingAt(view, a.id, t);
  for (const k of SWING_PARTS[a.rig] || []) pose[k] = s ? s[k] : 0;
}

// Where a blend starts: the pose drawn last for this character, when it was drawn just before (the page
// always plays forward), so nobody jumps at a beat boundary, acting or not; otherwise (a still, a seek)
// the pose the previous segment ends with.
function blendSource(view, a, sv, frame) {
  const held = view.blendFrom[a.id];
  if (held && held.segStart === a.segStart) return held.pose;
  const last = view.lastPose[a.id];
  let pose;
  if (last && last.segStart !== a.segStart && frame.t >= last.t && frame.t - last.t < 0.25) pose = last.pose;
  else pose = prevSegmentPose(view, a, sv, frame);
  view.blendFrom[a.id] = { segStart: a.segStart, pose };
  return pose;
}

function solveActor(view, a, frame) {
  const cat = view.story.catalog;
  const GY = cat.stage.groundY;
  const sv = view.actors[a.id];
  const v = sv.view;
  const visible = a.onstage || !!a.act;
  if (!visible) return { visible: false, sv, a };
  const { pose, idle, emo } = solvePose(view, a, sv, frame);
  let facing = a.facing;
  let tscale = 1;
  let x = a.x;
  if (view.title && view.titleLayout[a.id]) {
    const L = view.titleLayout[a.id];
    x = L.x; facing = L.facing; tscale = L.scale;
  }
  // facing: turn (core) times spin (pose) is a separate multiplier, so the squash keeps sx = 1/sy
  const m = a.turn * (pose.spin === undefined ? 1 : pose.spin);
  const S = (facing >= 0 ? 1 : -1) * (m >= 0 ? 1 : -1);
  const mag = Math.max(0.01, Math.abs(m));
  const ver = S > 0 ? 'R' : 'L';
  pose.ver = ver;
  const X = x + (pose.x || 0) * (facing >= 0 ? 1 : -1);
  const Y = GY + (pose.y || 0) * tscale;
  const pivot = pose.pivot || 0;
  const rot = pose.rot || 0;
  const sx = S * mag * pose.sx * tscale;
  const sy = pose.sy * tscale;
  // on the floor (lying, sitting on the ground, falling) the squash is anchored at the ground line, so
  // a stretch never pushes the head or the hair below it (R4); otherwise at the feet
  const grounded = a.posture === 'lying' || (a.posture === 'sitting' && !(a.seatH > 0)) || (a.act && a.act.action === 'fall');
  const O = grounded ? GY : Y;
  const lift = Math.round((Y - O) * 10) / 10;
  const rootTf = 'translate(' + num(X) + ',' + num(O) + ') scale(' + num4(sx) + ',' + num4(sy) + ')' + (lift ? ' translate(0,' + num(lift) + ')' : '') + (rot ? ' rotate(' + num(rot) + ',0,' + num(-pivot) + ')' : '');
  // measured with the numbers as drawn, so boxes in Node and in the page agree to the last digit
  const rootM = parseTransform(rootTf);
  const ru = rigUpdate(v, pose);
  return { visible: true, sv, a, pose, idle, emo, ver, X, Y, rootM, rootTf, ru, facing, tscale };
}

function measureActor(s) {
  const verNode = s.sv.view.tree.children[s.ver === 'R' ? 0 : 1];
  const u = s.ru.out[verNode.k];
  if (u && u.display === null) return measure(verNode, s.rootM, s.ru.out);
  // the facing in use is the one shown, whatever the drawing says on its own
  const upd = Object.assign({}, s.ru.out);
  upd[verNode.k] = { display: null };
  return measure(verNode, s.rootM, upd);
}

function frameById(frame) {
  const byId = {};
  for (const a of frame.actors) byId[a.id] = a;
  frame.byId = byId;
  return byId;
}

// actors whose beat is in progress go last (drawn in front), the others keep the cast order
function castOrder(view, frame) {
  const still = [];
  const acting = [];
  for (const id of view.scene.cast) {
    const a = frame.byId[id];
    (a && a.act ? acting : still).push('a:' + id + ':root');
  }
  return still.concat(acting).join(',');
}

function updateScene(view, frame) {
  const cat = view.story.catalog;
  const GY = cat.stage.groundY;
  const out = {};
  const byId = frameById(frame);
  // the camera of this instant (D10): one transform for the world, one for each parallax layer
  const cam = cameraAt(view.camPlan, frame.t);
  const camTf = cameraTransform(cam);
  const CM = parseTransform(camTf);
  out.camera = { transform: camTf };
  out['layer:sky'] = { transform: parallaxTransform(cam, PARALLAX_SKY) };
  out['layer:far'] = { transform: parallaxTransform(cam, PARALLAX_FAR) };
  view.lastCamera = cameraNumbers(cam);
  const solved = {};
  for (const a of frame.actors) {
    const s = solveActor(view, a, frame);
    solved[a.id] = s;
    const sv = s.sv;
    out[sv.key + ':root'] = { display: s.visible ? null : 'none' };
    out[sv.key + ':shadow'] = { display: s.visible ? null : 'none' };
    out[sv.key + ':fx'] = { display: s.visible ? null : 'none' };
    if (!s.visible) continue;
    const { pose, idle, emo, ver, X, rootM } = s;
    const a2 = a;
    out[sv.key + ':root'].transform = s.rootTf;
    out[sv.key + ':R:ver'] = { display: ver === 'R' ? null : 'none' };
    out[sv.key + ':L:ver'] = { display: ver === 'L' ? null : 'none' };
    Object.assign(out, s.ru.out);
    const pre = s.ru.pre;
    if (a2.rig === 'biped') {
      out[pre + 'handFfinger'] = { display: pose.hand === 'point' ? null : 'none' };
      out[pre + 'wheel'] = { display: pose.legs === 'blur' ? null : 'none', transform: 'rotate(' + num(((pose.wheel || 0) * 360) % 360) + ')' };
      for (const k of ['legF', 'legB', 'shortsF', 'shortsB', 'footF', 'footB']) {
        for (const suf of [':ink', ':fill', ':hi', '']) { const kk = pre + k + suf; if (out[kk]) out[kk].display = pose.legs === 'blur' ? 'none' : null; }
      }
    }
    if (a2.rig === 'bird') {
      const open = (pose.beak || 0) > 0.4 || faceOpenness(emo.face) > 0.6 || (a2.speaking && a2.speaking.kind === 'speech' && Math.floor(a2.speaking.age * 8) % 2 === 0);
      out[pre + 'beak0'] = { display: open ? 'none' : null };
      out[pre + 'beak1'] = { display: open ? null : 'none' };
    }
    updateFace(out, sv, a2, pose, emo, pre, frame, cat);
    const F = Object.assign({ pre }, sv.geo);
    for (const e of sv.need.fx) {
      const loopAmp = emo.loops[e];
      const b = emo.bursts[e];
      const st = { on: !!(loopAmp || b), t: emo.clock - (a2.emotionSince || 0) + 10, u: b ? b.u : 0, amp: b ? b.amp : (loopAmp || 1), clock: emo.clock, idle };
      animHeadFx(F, e, st, out);
    }
    // world-level comic effects (drawn behind the cast)
    const fsign = s.facing >= 0 ? 1 : -1;
    const hp = mApply(rootM, s.ru.joints.head);
    out[sv.key + ':fx'].transform = 'translate(' + num(X) + ',' + num(GY) + ') scale(' + fsign + ',1)';
    const la = a2.lastAct;
    const lyingAfterFall = a2.posture === 'lying' && la && la.action === 'fall' && la.ended < 3.5;
    const fx = pose.fx || {};
    const ms = {
      speed: fx.speed || 0,
      dust: fx.dust || (idle && la && ((la.action === 'run' && la.ended < 0.35) || (la.action === 'jump' && la.ended < 0.2))) ? 1 : 0,
      dustT: a2.clock, skid: fx.skid || (idle && la && la.action === 'run' && la.ended < 0.35) ? 1 : 0,
      shout: fx.shout || 0, bark: fx.bark || 0,
      impact: a2.act && a2.act.action === 'fall' && pose.phase === 'follow' ? clamp((a2.act.p - 0.8) / 0.2, 0, 0.99) : -1,
      dizzy: fx.dizzy || lyingAfterFall ? a2.clock : -1,
      idea: fx.idea !== undefined ? fx.idea : -1,
      tremble: fx.tremble || 0,
      head: [(hp[0] - X) * fsign, hp[1] - GY], clock: a2.clock
    };
    animMotionFx(sv.key + ':fx:', sv.M, ms, out);
    // shadow
    const lift = clamp(-(pose.y || 0) / 420, 0, 0.6);
    const lying = a2.posture === 'lying' || Math.abs((pose.rot || 0) % 180) > 45;
    out[sv.key + ':shadow'].transform = 'translate(' + num(X) + ',' + num(GY) + ') scale(' + num((1 - lift) * (lying ? 1.5 : 1) * s.tscale) + ',' + num(1 - lift) + ')';
    for (const iid of sv.need.items) {
      for (const vv of ['R', 'L']) out[sv.key + ':' + vv + ':held:' + iid] = { display: vv === ver && a2.holding && a2.holding.id === iid ? null : 'none' };
    }
  }
  out['layer:cast'] = { $order: castOrder(view, frame) };
  if (view.trackJoints) view.lastJoints = trackedJoints(view, solved);
  // boxes of every visible character (body and head), measured on this frame's drawing: on the stage,
  // and on the screen through the camera
  const boxes = [];
  const stageBoxes = [];
  const meas = {};
  for (const id of view.scene.cast) {
    const s = solved[id];
    if (!s || !s.visible) continue;
    const m = measureActor({ sv: s.sv, ver: s.ver, rootM: s.rootM, ru: { out } });
    meas[id] = m;
    stageBoxes.push({ id, body: m.box, head: m.head });
    boxes.push({ id, body: toScreen(CM, m.box), head: toScreen(CM, m.head) });
  }
  // effects never cross the head of another character (A68; on the stage, as on the screen)
  for (const id of Object.keys(meas)) {
    const own = meas[id].fx.concat(measure(view.actors[id].fxNode, [1, 0, 0, 1, 0, 0], out).fx);
    for (const f of own) {
      if (!f.key || !f.b) continue;
      for (const other of stageBoxes) {
        if (other.id === id) continue;
        const hd = other.head;
        if (boxesCross(f.b, [hd[0] - 2, hd[1] - 2, hd[2] + 2, hd[3] + 2])) { out[f.key] = Object.assign(out[f.key] || {}, { display: 'none' }); break; }
      }
    }
  }
  view.lastBoxes = boxes;
  view.lastStageBoxes = stageBoxes;
  // items in the world
  for (const it of frame.items) {
    const key = 'item:' + it.id;
    const size = cat.items[it.item].size;
    if (it.flight) {
      const A = solved[it.flight.from];
      const B = solved[it.flight.to];
      const handOf = (s) => (s && s.visible ? mApply(mMul(s.rootM, s.ru.joints.handM || s.ru.joints.mouthM), s.sv.view.rig === 'biped' ? [s.sv.view.dims.armW * 0.35, s.sv.view.dims.armW * 1.1] : [0, 0]) : [0, GY]);
      const pa = handOf(A);
      const pb = handOf(B);
      const u = smooth(it.flight.u);
      const x = lerp(pa[0], pb[0], u);
      const y = lerp(pa[1], pb[1], u) - it.flight.arc * 4 * u * (1 - u);
      out[key] = { display: null, transform: 'translate(' + num(x) + ',' + num(y) + ') rotate(' + num(it.flight.arc ? u * 360 : 0) + ')' };
    } else if (!it.holder && it.x !== null) {
      out[key] = { display: null, transform: 'translate(' + num(it.x + 40) + ',' + num(GY - size / 2 + 4) + ')' };
    } else out[key] = { display: 'none' };
  }
  // balloon (one at a time), placed on the screen by the plan made when the scene was built
  for (const k of Object.keys(view.balloonNodes)) out['bl:' + k] = { display: 'none' };
  const bl = frame.balloon;
  if (bl && view.balloonNodes[bl.beat] && solved[bl.actor] && solved[bl.actor].visible && meas[bl.actor]) {
    const plan = view.balloonPlan[bl.beat] || { cx: 960, top: 24 };
    const off = trackOffset(plan.track, bl.age);
    const k = plan.k || [1, 1];
    placeBalloon(view.balloonNodes[bl.beat], bl.kind, plan, [off[0] * k[0], off[1] * k[1]], toScreen(CM, meas[bl.actor].head), bl.age, bl.left, out);
  }
  return out;
}

// joints in viewBox coordinates, plus the sole of every foot (tests of A72, A76, A77)
function trackedJoints(view, solved) {
  const res = {};
  for (const id of Object.keys(solved)) {
    const s = solved[id];
    if (!s.visible) continue;
    const J = s.ru.joints;
    const pts0 = {};
    const local = {};
    const hidden = s.pose.legs === 'blur';
    for (const k of Object.keys(J)) {
      const v = J[k];
      if (!Array.isArray(v) || /M$/.test(k)) continue;
      if (hidden && /^(hip|knee|ankle)/.test(k)) continue;
      if (Array.isArray(v[0])) v.forEach((q, i) => { pts0[k + i] = mApply(s.rootM, q); local[k + i] = q; });
      else { pts0[k] = mApply(s.rootM, v); local[k] = v; }
    }
    const d = s.sv.view.dims;
    const soles = {};
    const sy = s.rootM[3];
    if (s.sv.view.rig === 'biped' && !hidden) { for (const f of ['F', 'B']) soles['foot' + f] = mApply(s.rootM, [J['ankle' + f][0], J['ankle' + f][1] + d.ankleY]); }
    if (s.sv.view.rig === 'quadruped') { for (const f of ['FF', 'FB', 'BF', 'BB']) soles['paw' + f] = mApply(s.rootM, [J['paw' + f][0], J['paw' + f][1] + d.legW / 2 + 4.5]); }
    if (s.sv.view.rig === 'bird') { for (const f of ['F', 'B']) soles['foot' + f] = mApply(s.rootM, [J['foot' + f][0], J['foot' + f][1] + d.legW / 2 + 4.5]); }
    res[id] = { joints: pts0, local, soles, rootX: s.X, rootY: s.Y, act: s.a.act ? { action: s.a.act.action, variant: s.a.act.variant, beat: s.a.act.beat, phase: s.pose.phase } : null, sy };
  }
  return res;
}

function num4(v) { const x = Math.round(v * 1000) / 1000; return (Object.is(x, -0) ? 0 : x).toString(); }

const TALK_SEQ = [0, 2, 1, 2, 0, 1];

function scaleAbout(box, sx, sy) {
  const cx = (box[0] + box[2]) / 2;
  const cy = (box[1] + box[3]) / 2;
  return 'translate(' + num(cx) + ',' + num(cy) + ') scale(' + num4(sx) + ',' + num4(sy) + ') translate(' + num(-cx) + ',' + num(-cy) + ')';
}

function updateFace(out, sv, a, pose, emo, pre, frame, cat) {
  const faces = sv.need.faces;
  let face = emo.face;
  const pf = pose.face || {};
  if (pf.eyes === 'wide' && faces.indexOf('wide') >= 0 && face === 'neutral') face = 'wide';
  // when the emotion changes (at the end of the A59 pause) the new face starts at the old eye and mouth
  // sizes and grows or shrinks to its own during BLEND_MS (A75)
  const B = BLEND_MS / 1000;
  const since = frame.t - (a.emotionSince || 0);
  let oldFace = null;
  if (a.emotionPrev && since >= 0 && since < B) {
    const lv = cat.emotions[a.emotionPrev].levels[String(a.intensityPrev)];
    oldFace = lv ? lv.face : null;
  }
  const showFace = face;
  const fbNew = sv.faceBoxes[(pre.indexOf(':L:') >= 0 ? 'L' : 'R') + face] || {};
  const fbOld = oldFace && oldFace !== face ? sv.faceBoxes[(pre.indexOf(':L:') >= 0 ? 'L' : 'R') + oldFace] : null;
  const size = (b, i) => Math.max(1, b[i + 2] - b[i]);
  for (const part of ['eyes', 'mouth']) {
    const b1 = fbNew[part];
    const b0 = fbOld ? fbOld[part] : null;
    if (!b1 || !b0) { out[pre + part + ':' + face] = { transform: null }; continue; }
    const u = smooth(since / B);
    const kx = lerp(size(b0, 0) / size(b1, 0), 1, u);
    const ky = lerp(size(b0, 1) / size(b1, 1), 1, u);
    out[pre + part + ':' + face] = { transform: scaleAbout(b1, kx, ky) };
  }
  for (const f of faces) out[pre + 'face:' + f] = { display: f === showFace ? null : 'none' };
  const closed = pf.eyes === 'closed' && !FACE_CLOSED[showFace];
  const popping = !!emo.bursts.eyes_pop;
  const jaw = !!emo.bursts.jaw_drop;
  out[pre + 'eyes:' + showFace] = Object.assign(out[pre + 'eyes:' + showFace] || {}, { display: closed || popping ? 'none' : null });
  out[pre + 'blink'] = { display: closed && !popping ? null : 'none' };
  let talk = null;
  if (a.speaking && a.speaking.kind === 'speech' && !jaw) {
    if (pf.talk === 'shout') talk = 'shout';
    else if (pf.talk === 'whisper') talk = 'whisper';
    else talk = 'talk' + TALK_SEQ[Math.floor(a.speaking.age * 8) % TALK_SEQ.length];
  } else if (a.rig === 'quadruped' && (pose.mouth || 0) > 0.3) talk = pose.mouth > 0.7 ? 'talk2' : 'talk1';
  if (a.rig !== 'bird') {
    for (const k of ['talk0', 'talk1', 'talk2', 'shout', 'whisper']) out[pre + k] = { display: k === talk ? null : 'none' };
    out[pre + 'mouth:' + showFace] = Object.assign(out[pre + 'mouth:' + showFace] || {}, { display: talk || jaw ? 'none' : null });
  }
  let look = pf.look || [0, 0];
  // looking at somebody (D7), the eyes stay on that side: looking up goes up on that side, and a worried
  // face darts its eyes toward it and back a little; with nobody to look at, they dart side to side
  const dart = Math.sin(emo.clock * 5 * Math.PI * 2) > 0;
  if (pf.eyes === 'up') look = [pf.gaze && look[0] < 0 ? -0.3 : 0.3, -1];
  else if (showFace === 'worried') look = pf.gaze && Math.abs(look[0]) > 0.2 ? [look[0] * (dart ? 1 : 0.55), look[1]] : [dart ? 1 : -1, 0];
  const er = sv.view.face.er;
  out[pre + showFace + ':pupils'] = { transform: 'translate(' + num(look[0] * er * 0.35) + ',' + num(look[1] * er * 0.35) + ')' };
}

// ---------- balloons: choose a place, for the whole beat, away from every head (R2) ----------

const FOLLOW_SMOOTH = 1;
// how much of the head's motion the balloon follows, across and up and down (all, half, one way, none)
const FOLLOWS = [[1, 1], [0.5, 0.5], [1, 0], [0, 1], [0.5, 1], [1, 0.5], [0.5, 0], [0, 0.5], [0, 0]];

// The balloons live on the screen: every box is taken there with the camera of its instant (D10), so
// R2 (A67) and the tail (A79) hold on what is seen, whatever the shot.
function planBalloons(view) {
  const scene = view.scene;
  for (const bl of scene.balloons) {
    const node = view.balloonNodes[bl.beat];
    const frames = [];
    for (const t of sampleTimes(bl.start, bl.end)) {
      const smp = stageSample(view, t);
      const M = parseTransform(cameraTransform(cameraAt(view.camPlan, t)));
      const per = [];
      let speaker = null;
      for (const id of scene.cast) {
        const p = smp.per[id];
        if (!p) continue;
        // idle hops and jitters change with the clock: pad the boxes a little
        const pad = 6;
        const headB = p.head ? toScreen(M, [p.head[0] - pad, p.head[1] - pad - (p.idle ? 36 : 0), p.head[2] + pad, p.head[3] + pad]) : null;
        const raw = toScreen(M, p.head);
        per.push({ id, head: headB, raw, body: toScreen(M, p.body) });
        if (id === bl.actor) speaker = { head: headB, raw };
      }
      if (speaker && speaker.head) frames.push({ per, speaker, age: t - bl.start });
    }
    // between two samples a head can move or spin: each padded head also covers its neighbours
    const swept = frames.map((fr, i) => fr.per.map((o) => {
      if (!o.head) return o.head;
      let b = o.head;
      for (const j of [i - 1, i + 1]) {
        const q = frames[j] && frames[j].per.find((x) => x.id === o.id);
        if (q && q.raw) b = boxUnion(b, [q.raw[0] - 6, q.raw[1] - 6, q.raw[2] + 6, q.raw[3] + 6]);
      }
      return b;
    }));
    frames.forEach((fr, i) => fr.per.forEach((o, k) => {
      if (fr.speaker.head === o.head) fr.speaker.head = swept[i][k];
      o.head = swept[i][k];
    }));
    // the balloon follows the speaker's head, smoothly: the head's centre (a 1-2-1 average over the
    // neighbouring samples),
    // relative to where it starts (so a jump or a run takes the balloon along and the tail stays short)
    const centres = frames.map((fr) => [(fr.speaker.raw[0] + fr.speaker.raw[2]) / 2, (fr.speaker.raw[1] + fr.speaker.raw[3]) / 2]);
    const smoothC = centres.map((c, i) => {
      let x = 0;
      let y = 0;
      let n = 0;
      for (let j = Math.max(0, i - FOLLOW_SMOOTH); j <= Math.min(centres.length - 1, i + FOLLOW_SMOOTH); j++) {
        const wgt = j === i ? 2 : 1;
        x += centres[j][0] * wgt; y += centres[j][1] * wgt; n += wgt;
      }
      return [x / n, y / n];
    });
    const track = { ages: frames.map((fr) => fr.age), offs: smoothC.map((c) => [c[0] - smoothC[0][0], c[1] - smoothC[0][1]]) };
    frames.forEach((fr, i) => {
      fr.off = track.offs[i];
      // how far the head moves to the next sample: in between, the tail can stretch by about that much
      const nx = centres[Math.min(centres.length - 1, i + 1)];
      const pv = centres[Math.max(0, i - 1)];
      fr.drift = Math.max(Math.hypot(nx[0] - centres[i][0], nx[1] - centres[i][1]), Math.hypot(pv[0] - centres[i][0], pv[1] - centres[i][1]));
    });
    const plan = chooseBalloon(view, node, bl, frames);
    plan.track = track;
    view.balloonPlan[bl.beat] = plan;
  }
}

function distToBox(p, b) {
  return Math.hypot(Math.max(b[0] - p[0], 0, p[0] - b[2]), Math.max(b[1] - p[1], 0, p[1] - b[3]));
}

// Candidates: above the head, higher than its highest point, or at the top, each centred, to the left
// or to the right, with the tail pointing down at the head; and beside the head, left or right, with
// the tail pointing at its side. Each one is tried on every sampled frame of the beat.
function chooseBalloon(view, node, bl, frames) {
  const w = node.bw;
  const hh = node.bh;
  if (!frames.length) return { cx: 960, top: 24, evaluated: 1, level: 'top', side: 'center' };
  const first = frames[0].speaker;
  const headW = first.raw[2] - first.raw[0];
  const hx0 = (first.raw[0] + first.raw[2]) / 2;
  const highest = Math.min(...frames.map((q) => q.speaker.head[1]));
  const cands = [];
  for (const level of ['above', 'higher', 'top']) {
    for (const side of ['center', 'left', 'right']) {
      const dx = side === 'center' ? 0 : (side === 'left' ? -1 : 1) * (w / 2 + headW / 2 + 24);
      const top = level === 'above' ? first.head[1] - 40 - hh : (level === 'higher' ? highest - 60 - hh : 24);
      cands.push({ cx: hx0 + dx, top: Math.max(24, top), level, side });
    }
  }
  // beside the head, its middle level with the head's middle at the start, on average, or at its highest
  const ext = balloonExtent(w, hh, bl.kind);
  const mids = frames.map((q) => (q.speaker.raw[1] + q.speaker.raw[3]) / 2);
  const levels = { beside: mids[0], 'beside-mean': mids.reduce((a, b) => a + b, 0) / mids.length, 'beside-high': Math.min(...mids) };
  for (const side of ['left', 'right']) {
    const cx = side === 'left' ? first.raw[0] - 30 - ext[0] : first.raw[2] + 30 + ext[0];
    for (const level of Object.keys(levels)) cands.push({ cx, top: levels[level] - hh / 2, level, side });
  }
  let best = null;
  let evaluated = 0;
  const tryPlan = (plan, order) => {
    evaluated++;
    let headHits = 0;
    let tipBad = 0;
    let worst = 0;
    let outside = 0;
    let reach = 0;
    for (const fr of frames) {
      const off = fr.off ? [fr.off[0] * plan.k[0], fr.off[1] * plan.k[1]] : [0, 0];
      const B = balloonBoxes(w, hh, bl.kind, plan, off, fr.speaker.raw, 1.05);
      // (a head leaving the canvas cannot be followed: the balloon stays on the canvas)
      const inside = fr.speaker.raw[0] >= 0 && fr.speaker.raw[2] <= 1920 && fr.speaker.raw[1] >= 0;
      // (with room for the way the head moves between two samples)
      if (B.tailLen + 0.3 * (fr.drift || 0) > MAX_TAIL_PX - 15 && inside) tipBad++;
      // the balloon stays on the canvas (its tail may point out, at a speaker leaving it)
      if (B.box[0] < 0 || B.box[2] > 1920 || B.box[1] < 0 || B.box[3] > 1080) outside++;
      const own = distToBox(B.tip, fr.speaker.raw);
      // a head out of the canvas cannot be reached: then the tail only has to point its way
      const inCanvas = fr.speaker.raw[2] > 0 && fr.speaker.raw[0] < 1920 && fr.speaker.raw[3] > 0;
      if (own > 60 && inCanvas) tipBad++;
      reach += (B.tail[2] - B.tail[0]) + (B.tail[3] - B.tail[1]);
      for (const o of fr.per) {
        const mine = o.head === fr.speaker.head;
        // the balloon and its tail, each by its own box, never over a head; the tail comes close to its own
        // head (checked against the head itself), never to another
        if (boxesCross(B.box, o.head) || boxesCross(B.tail, mine ? o.raw : o.head)) headHits++;
        // (clearly nearer its own head: between two samples the heads keep moving)
        if (!mine && o.raw && distToBox(B.tip, o.raw) <= own + 30) tipBad++;
        // the share of a body box under the balloon and under its tail, each by its own box (over the
        // speaker's own body only the balloon counts: its tail is meant to reach it)
        if (o.body) worst = Math.max(worst, (boxCross(B.box, o.body) + (mine ? 0 : boxCross(B.tail, o.body))) / Math.max(1, boxArea(o.body)));
      }
    }
    // breaking a rule weighs far more than anything else; then a short tail, then the order of preference
    const score = (headHits + tipBad) * 1e6 + outside * 1e5 + (worst > MAX_BODY_OVERLAP ? 1e4 : 0) + worst * 100 + (reach / frames.length) * 0.01 + order * 0.5;
    const r = { score, plan, headHits, tipBad, worst, outside };
    tried.push(r);
    if (!best || score < best.score) best = r;
  };
  const tried = [];
  // each place, with the balloon following the head all the way, half way, or staying put
  let order = 0;
  for (const c of cands) for (const k of FOLLOWS) tryPlan(Object.assign({ k }, c), order++);
  // nothing clean near the head (a crowd, a big jump): search the whole free sky and the sides
  if (best.headHits || best.tipBad || best.outside || best.worst > MAX_BODY_OVERLAP) {
    for (let dx = -800; dx <= 800; dx += 100) {
      for (let top = 24; top + hh < 900; top += 60) for (const k of FOLLOWS) tryPlan({ k, cx: hx0 + dx, top, level: 'free', side: dx < 0 ? 'left' : (dx > 0 ? 'right' : 'center') }, 60);
    }
  }
  // still nothing clean: nudge the few places that only just fail
  if (best.headHits || best.tipBad || best.outside || best.worst > MAX_BODY_OVERLAP) {
    const near = tried.filter((r) => !r.headHits && !r.outside && r.worst <= MAX_BODY_OVERLAP).sort((a, b) => a.tipBad - b.tipBad).slice(0, 6);
    for (const r of near) {
      for (const dxn of [-50, -25, 25, 50]) for (const dyn of [-30, -15, 0, 15, 30]) tryPlan(Object.assign({}, r.plan, { cx: r.plan.cx + dxn, top: r.plan.top + dyn }), 80);
    }
  }
  const P = best.plan;
  return { cx: P.cx, top: P.top, k: P.k, level: P.level, side: P.side, evaluated, headHits: best.headHits, tipBad: best.tipBad, worstBody: best.worst, frames: frames.length };
}

// ---------- camera (D10): a 2D camera that frames each group of beats and never cuts ----------
// The camera is a centre (cx, cy) on the stage and a scale s: the screen shows the stage rectangle
// [cx - 960/s, cy - 540/s, cx + 960/s, cy + 540/s], always inside [0, 0, 1920, 1080]. The plan is made
// once per scene, before the balloons; then the camera at time t is a pure function of t.

export const MAX_CAMERA_SCALE = 1.8;
// most the centre (stage px) and the scale may change between two frames at 60 fps
export const MAX_CAMERA_STEP_PX = 40;
export const MAX_CAMERA_SCALE_STEP = 0.06;
// share of the camera's motion the sky and the far layer follow (their scale is 1 + (s - 1) * factor)
export const PARALLAX_SKY = 0.25;
export const PARALLAX_FAR = 0.55;
// margin around the framed bodies (stage px), and the room kept above a speaker's head: the balloon's
// height plus this gap (screen px)
export const CAMERA_MARGIN = { medium: 80, close: 60 };
export const CAMERA_BALLOON_GAP = 60;
// narrowest margin of a close shot that cannot reach its scale with CAMERA_MARGIN.close (screen px; the
// bodies keep 20 px or more on the screen, A105)
export const CAMERA_TIGHT_PX = 32;
// bodies this near a side or the top of the stage (stage px) cannot keep a screen margin in a closer shot:
// the group is seen wide
export const CAMERA_EDGE_PX = 20;
// a new framing this near the current one keeps the current one: share of the scale, centre in stage px
export const CAMERA_HOLD = { scale: 0.06, px: 60 };
// seconds of each move: into a close shot (snap in comedy and adventure, soft in tender and drama),
// any other move, and back to wide in the scene's tail
export const CAMERA_MOVE_S = { snap: 0.35, soft: 1, move: 0.8, back: 0.6 };
export const CAMERA_WIDE = { cx: 960, cy: 540, s: 1 };

// the camera as drawn: one transform for the world, numbers rounded as they are written
export function cameraTransform(c) {
  return 'translate(960,540) scale(' + num4(c.s) + ') translate(' + num(-c.cx) + ',' + num(-c.cy) + ')';
}

export function cameraNumbers(c) {
  return { cx: Number(num(c.cx)), cy: Number(num(c.cy)), s: Number(num4(c.s)) };
}

// A parallax layer sits inside the world and undoes part of the camera: on the screen its centre moves
// f times the camera's displacement and its scale is 1 + (s - 1) f.
export function parallaxTransform(c, f) {
  const n = cameraNumbers(c);
  const sf = 1 + (n.s - 1) * f;
  return 'translate(' + num(n.cx) + ',' + num(n.cy) + ') scale(' + (Math.round((sf / n.s) * 1e4) / 1e4) + ') translate(' + num(-(960 + f * (n.cx - 960))) + ',' + num(-(540 + f * (n.cy - 540))) + ')';
}

// a stage box seen through a camera matrix (scale and translation only)
export function toScreen(M, b) {
  return b ? [M[0] * b[0] + M[4], M[3] * b[1] + M[5], M[0] * b[2] + M[4], M[3] * b[3] + M[5]] : null;
}

// The far layer follows the camera less than the ground: looking from high above, its foot would rise
// off the ground's top edge and show the sky between them. The centre stays low enough that it never
// does: with G the ground's top below the screen's centre line (stage px), s' the far layer's scale and
// f its parallax, cy >= 540 + G (s - s') / (s - f s').
function cameraFloor(s, G) {
  if (!(G > 0) || s <= 1) return 540;
  const sf = 1 + (s - 1) * PARALLAX_FAR;
  return 540 + (G * (s - sf)) / (s - PARALLAX_FAR * sf);
}

// any centre and scale made valid: scale in [1, MAX_CAMERA_SCALE], view inside the stage, far layer on
// the ground
export function cameraClamp(cx, cy, s, G) {
  const sc = clamp(s, 1, MAX_CAMERA_SCALE);
  const hw = 960 / sc;
  const hh = 540 / sc;
  return { cx: clamp(cx, hw, 1920 - hw), cy: clamp(Math.max(cy, cameraFloor(sc, G)), hh, 1080 - hh), s: sc };
}

// does camera c show box b (stage coordinates) whole, give or take tol px?
function cameraHolds(c, b, tol) {
  const hw = 960 / c.s;
  const hh = 540 / c.s;
  return c.cx - hw <= b[0] + tol && c.cx + hw >= b[2] - tol && c.cy - hh <= b[1] + tol && c.cy + hh >= b[3] - tol;
}

function stageClip(b) { return [Math.max(0, b[0]), Math.max(0, b[1]), Math.min(1920, b[2]), Math.min(1080, b[3])]; }
function boxPad(b, m) { return [b[0] - m, b[1] - m, b[2] + m, b[3] + m]; }

// A move goes from P0 (cx, cy, s, with velocity V0 per second) at t0 to P1, at rest, at t0 + D: a cubic
// Hermite curve on the three numbers, so a move that takes over from another keeps its speed. With
// V0 = 2 (P1 - P0) / D it is the quadratic ease-out of a snap.
function moveAt(m, t) {
  const u = clamp((t - m.t0) / m.D, 0, 1);
  const u2 = u * u;
  const u3 = u2 * u;
  const a = 2 * u3 - 3 * u2 + 1;
  const b = (u3 - 2 * u2 + u) * m.D;
  const c = 3 * u2 - 2 * u3;
  return [a * m.P0[0] + b * m.V0[0] + c * m.P1[0], a * m.P0[1] + b * m.V0[1] + c * m.P1[1], a * m.P0[2] + b * m.V0[2] + c * m.P1[2]];
}

// the camera at time t of its scene (seconds from the scene's start)
export function cameraAt(plan, t) {
  if (!plan) return Object.assign({}, CAMERA_WIDE);
  let m = null;
  for (const x of plan.moves) { if (x.t0 <= t) m = x; else break; }
  const p = m ? moveAt(m, t) : plan.start;
  return cameraClamp(p[0], p[1], p[2], plan.floor);
}

// every 1/60 s window of the move keeps within the steps of A106 (with a little room)
function moveKeepsSteps(plan, m) {
  const at = (t) => { const p = moveAt(m, t); return cameraClamp(p[0], p[1], p[2], plan.floor); };
  const k = 0.97;
  for (let t = m.t0; t < m.t0 + m.D; t += 1 / 240) {
    const a = at(t);
    const b = at(t + 1 / 60);
    if (Math.abs(b.cx - a.cx) > MAX_CAMERA_STEP_PX * k || Math.abs(b.cy - a.cy) > MAX_CAMERA_STEP_PX * k || Math.abs(b.s - a.s) > MAX_CAMERA_SCALE_STEP * k) return false;
  }
  return true;
}

// Start a move at t0 from wherever the camera is then. A move that would go faster than the steps of
// A106 takes longer; the move back to wide keeps its 0.6 s and, if it must, starts from rest.
function addCameraMove(plan, t0, P1, kind, most) {
  const c0 = cameraAt(plan, t0);
  const c1 = cameraAt(plan, t0 - 1e-3);
  const P0 = [c0.cx, c0.cy, c0.s];
  const V = [(c0.cx - c1.cx) * 1e3, (c0.cy - c1.cy) * 1e3, (c0.s - c1.s) * 1e3];
  const still = Math.hypot(V[0], V[1]) < 1 && Math.abs(V[2]) < 0.01;
  if (still && Math.hypot(P1[0] - P0[0], P1[1] - P0[1]) < 0.05 && Math.abs(P1[2] - P0[2]) < 1e-4) return null;
  const make = (D, rest) => ({ t0, D, P0, P1, kind, V0: kind === 'snap' ? P1.map((v, i) => (2 * (v - P0[i])) / D) : (rest ? [0, 0, 0] : V) });
  let D = most ? Math.min(CAMERA_MOVE_S[kind], most) : CAMERA_MOVE_S[kind];
  let m = make(D, false);
  if (kind === 'back') { if (!moveKeepsSteps(plan, m)) m = make(D, true); }
  else for (let i = 0; i < 60 && !moveKeepsSteps(plan, m); i++) { D *= 1.08; m = make(D, false); }
  plan.moves.push(m);
  return m;
}

// Fit a box of bodies (stage coordinates) for a shot: margin around it, room above the speaker's head
// for the balloon (its screen height, so it depends on the scale), then the largest scale up to the
// shot's that shows it all; the centre is the box's, made valid.
function cameraFit(core, margin, want, bal, G, shot) {
  const topAt = (s) => Math.min(core[1], bal ? bal.top - (bal.h + CAMERA_BALLOON_GAP) / s : Infinity);
  const mAt = (s) => (typeof margin === 'function' ? margin(s) : margin);
  const boxAt = (s) => stageClip([core[0] - mAt(s), topAt(s) - mAt(s), core[2] + mAt(s), core[3] + mAt(s)]);
  let s = 1;
  for (let i = 0; i < 16; i++) {
    const b = boxAt(s);
    const n = clamp(Math.min(want, 1920 / (b[2] - b[0]), 1080 / (b[3] - b[1])), 1, MAX_CAMERA_SCALE);
    const done = Math.abs(n - s) < 1e-4;
    s = n;
    if (done) break;
  }
  let c = null;
  for (let i = 0; i < 100; i++) {
    const b = boxAt(s);
    c = cameraClamp((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, s, G);
    if (c.s <= 1 || cameraHolds(c, b, 0.5)) break;
    s = Math.max(1, s - 0.01);
  }
  return Object.assign(c, { shot, margin: mAt(c.s), want, core: [core[0], topAt(c.s), core[2], core[3]], limit: Math.abs(c.s - want) < 1e-3 ? 'shot' : 'box' });
}

function cameraNear(a, b) {
  return Math.abs(a.s - b.s) / b.s < CAMERA_HOLD.scale && Math.hypot(a.cx - b.cx, a.cy - b.cy) < CAMERA_HOLD.px;
}

function sameCamera(a, b) { return !!a && !!b && Math.abs(a.cx - b.cx) < 0.05 && Math.abs(a.cy - b.cy) < 0.05 && Math.abs(a.s - b.s) < 1e-4; }

function wideShot() { return Object.assign({ shot: 'wide', margin: 0, want: 1, core: null, limit: 'shot' }, CAMERA_WIDE); }

// sample times of an interval each 1/15 s, plus one just before its end (shared by camera and balloons)
function sampleTimes(t0, t1) {
  const out = [];
  for (let k = 0; t0 + k / 15 < t1 - 1e-6; k++) out.push(t0 + k / 15);
  out.push(t1 - 1e-4);
  return out;
}

// every visible character at time t, on the stage, measured on its drawing (kept while planning)
function stageSample(view, t) {
  const key = t.toFixed(5);
  const cache = view.sampleCache;
  let r = cache ? cache.get(key) : null;
  if (r) return r;
  const f = sampleScene(view.story, view.sceneId, t, t);
  frameById(f);
  const per = {};
  for (const a of f.actors) {
    const s = solveActor(view, a, f);
    if (!s.visible) continue;
    const m = measureActor(s);
    per[a.id] = { body: m.box, head: m.head, idle: s.idle };
  }
  r = { t, frame: f, per };
  if (cache) cache.set(key, r);
  return r;
}

function unionOf(samples, ids) {
  let box = null;
  for (const smp of samples) for (const id of ids) { const p = smp.per[id]; if (p && p.body) box = boxUnion(box, p.body); }
  return box;
}

const CAMERA_TRAVEL = { walk: true, run: true, fall: true };

// Which shot a group gets, and on whom: the first rule that holds (D10, «Planos»).
function groupShot(view, g, samples, tone) {
  const scene = view.scene;
  const cat = view.story.catalog;
  const beats = g.beats.map((i) => scene.beats[i]);
  const add = (list, id) => { if (id && list.indexOf(id) < 0) list.push(id); };
  const actors = [];
  const involved = [];
  for (const b of beats) {
    add(actors, b.actor); add(actors, b.receiver);
    add(involved, b.actor); add(involved, b.receiver);
    if (b.targetIsChar) add(involved, b.targetId);
  }
  const talk = beats.find((b) => b.say !== null) || null;
  const speaker = talk ? talk.actor : null;
  const first = samples[0];
  const at = first.frame.byId;
  // the character a beat is aimed at, on stage; for a balloon without one, the nearest on stage within
  // two marks of the speaker
  const partner = (b) => {
    if (b.targetIsChar && at[b.targetId] && at[b.targetId].onstage) return b.targetId;
    if (b.say === null) return null;
    let best = null;
    let bd = 2 * cat.stage.markSpacing + 1e-6;
    for (const id of scene.cast) {
      const a = at[id];
      if (id === b.actor || !a || !a.onstage || !first.per[id]) continue;
      const d = Math.abs(a.x - at[b.actor].x);
      if (d <= bd) { bd = d; best = id; }
    }
    return best;
  };
  const two = (b) => { const s = actors.slice(); add(s, partner(b)); return s; };
  const res = { actors, speaker, talk, asked: null };
  // 1. a beat asks for its shot
  const asked = beats.find((b) => b.shot);
  if (asked) return Object.assign(res, { rule: 1, asked: asked.index, shot: asked.shot, subjects: asked.shot === 'medium' ? two(asked) : actors });
  // 2. somebody travels, enters, leaves, falls or jumps high, or three characters or more take part
  const onstage = (pos) => !!cat.positions[pos].onstage;
  const travel = beats.some((b) => CAMERA_TRAVEL[b.action] || (b.action === 'jump' && (b.toX !== b.fromX || b.variant === 'cartwheel' || b.height === 'high')) || !onstage(b.fromPos) || !onstage(b.toPos));
  res.travel = travel;
  if (travel || involved.length >= 3) return Object.assign(res, { rule: 2, shot: 'wide', subjects: actors });
  // 3. a group of reactions, one of them loud
  const loud = (b) => b.intensity >= 3 || (tone === 'comedy' && b.intensity === 2 && (b.emotion === 'surprised' || b.emotion === 'scared'));
  if (beats.every((b) => b.reaction) && beats.some(loud)) return Object.assign(res, { rule: 3, shot: 'close', subjects: actors });
  // 4. a balloon: a two shot, or a close one on a moved speaker in tender and drama
  if (talk) {
    if ((tone === 'tender' || tone === 'drama') && talk.emotionAfter !== 'neutral' && talk.intensity >= 2) return Object.assign(res, { rule: 4, shot: 'close', subjects: actors });
    return Object.assign(res, { rule: 4, shot: 'medium', subjects: two(talk) });
  }
  // 5. otherwise the shot stays, if the actors still fit
  return Object.assign(res, { rule: 5, shot: 'keep', subjects: actors });
}

function frameShot(view, pick, samples, G) {
  if (pick.shot === 'wide') return wideShot();
  const box = unionOf(samples, pick.subjects);
  if (!box) return wideShot();
  if (box[0] < CAMERA_EDGE_PX || box[1] < CAMERA_EDGE_PX || box[2] > 1920 - CAMERA_EDGE_PX) return Object.assign(wideShot(), { limit: 'edge' });
  let bal = null;
  if (pick.talk) {
    let top = Infinity;
    for (const smp of samples) { const p = smp.per[pick.speaker]; if (p && p.head) top = Math.min(top, p.head[1]); }
    if (top < Infinity) bal = { top, h: view.balloonNodes[pick.talk.index].bh };
  }
  const want = view.story.catalog.shots[pick.shot].scale;
  const c = cameraFit(box, CAMERA_MARGIN[pick.shot], want, bal, G, pick.shot);
  if (pick.shot !== 'close' || c.s >= want - 1e-3) return c;
  // a tall character, or the stretch of a loud take, leaves no room for the close shot with its margin:
  // the margin narrows, down to CAMERA_TIGHT_PX on the screen
  const tight = cameraFit(box, (s) => CAMERA_TIGHT_PX / s, want, bal, G, pick.shot);
  return tight.s > c.s ? tight : c;
}

// The camera plan of a scene: a framing per group of beats and the moves between them. The scene opens
// on the first group's framing; in its tail the camera goes back to wide.
function planCamera(view) {
  const scene = view.scene;
  // prepare() normalizes story.meta.tone (comedy when the script has none)
  const tone = view.story.meta.tone || 'comedy';
  const plan = { floor: view.horizonG, start: [960, 540, 1], moves: [], groups: [], tone };
  if (view.title) return plan;
  const soft = tone === 'tender' || tone === 'drama';
  let prev = null;
  scene.groups.forEach((g, gi) => {
    const end = g.start + g.dur;
    const samples = sampleTimes(g.start, end).map((t) => stageSample(view, t));
    const pick = groupShot(view, g, samples, tone);
    let target;
    let fit = null;
    if (pick.shot === 'keep') {
      const box = unionOf(samples, pick.actors);
      target = prev && (prev.s <= 1 || (box && cameraHolds(prev, stageClip(boxPad(box, prev.margin)), 0.5))) ? prev : wideShot();
    } else {
      target = frameShot(view, pick, samples, plan.floor);
      fit = target;
      // close to the framing in use, and the bodies still well inside it: stay (a shot asked for keeps
      // its scale within 0.015)
      const askedOk = pick.asked === null || Math.abs(target.s - (prev ? prev.s : 1)) <= 0.015;
      if (prev && askedOk && target.shot !== 'wide' && !sameCamera(target, prev) && cameraNear(target, prev) && (!target.core || cameraHolds(prev, stageClip(boxPad(target.core, 30)), 0.5))) target = prev;
    }
    if (sameCamera(target, prev)) target = prev;
    plan.groups.push({ index: gi, start: g.start, end, rule: pick.rule, travel: !!pick.travel, shot: target.shot, asked: pick.asked, subjects: pick.subjects, actors: pick.actors, speaker: pick.speaker, target, fit, move: null });
    if (gi === 0) plan.start = [target.cx, target.cy, target.s];
    else if (target !== prev) {
      const kind = target.shot === 'close' ? (soft ? 'soft' : 'snap') : 'move';
      // a group shorter than its move gets a quicker one, so the group is seen in its shot; only the steps
      // of A106 make it longer, and then it goes on into the next group
      plan.groups[gi].move = addCameraMove(plan, g.start, [target.cx, target.cy, target.s], kind, g.dur);
    }
    prev = target;
  });
  plan.back = addCameraMove(plan, scene.content, [960, 540, 1], 'back', 0);
  return plan;
}

// ---------- stills (Node): build a scene, sample it at time t and return the finished tree ----------

export function renderFrameTree(view, frame) {
  return applyUpdates(view.tree, view.update(frame));
}

export function renderStill(catalog, script, sceneId, t, clock) {
  const story = prepare(script, catalog);
  const sid = sceneId || story.main[0];
  const view = buildSceneView(story, sid);
  const frame = sampleScene(story, sid, t, clock === undefined ? t : clock);
  return renderFrameTree(view, frame);
}

