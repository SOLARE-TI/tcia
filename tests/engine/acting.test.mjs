// Acting (spec 0.2, D5–D8; A94–A100): the tone, the temperament and the emotion in the body, the gaze,
// the listening and the secondary motion. Scripts are built here (format 2); nothing is written to disk.
import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, sampleScene, PHASES, EMOTION_DELAY } from '../../engine/src/core.mjs';
import { RIGS, idlePose, idleState, reactionPose, moodBody, breathPeriod, TEMPERAMENTS, EMOTION_BODY, INTENSITY_K, TAKE_PAUSE, EMOTION_AMP } from '../../engine/src/pose.mjs';
import { buildSceneView, buildCharacter, rigUpdate, emotionFx, effectAllowed, swingAt, actorAt, SWING_GAIN } from '../../engine/src/draw/scene.mjs';
import { parseTransform } from '../../engine/src/draw/svg.mjs';
import { registry } from '../../engine/src/registry.mjs';
import { loadCatalog, loadExample, allScripts } from './helpers/load.mjs';
import { eachPlayFrame } from './helpers/scenes.mjs';

const catalog = loadCatalog();
const TONES = Object.keys(catalog.tones);
const TEMPS = Object.keys(catalog.temperaments);
const EMOTIONS = Object.keys(catalog.emotions);

const VIEWS = {};
function viewOf(kind) {
  if (VIEWS[kind]) return VIEWS[kind];
  const k = catalog.kinds[kind];
  const set = catalog.attributeSets[k.attributeSet];
  const look = {};
  for (const a of Object.keys(set)) look[a] = k.defaults[a] || set[a].default;
  VIEWS[kind] = buildCharacter({ id: 'x', kind, rig: k.rig, look }, { catalog, light: catalog.lights.day, faces: ['neutral'], fx: {}, key: 'x' });
  return VIEWS[kind];
}
const rigOf = (kind) => catalog.kinds[kind].rig;

function moodFor(tone, temperament, emotion, intensity) {
  const T = catalog.tones[tone || 'comedy'];
  return { tone: tone || 'comedy', X: T.exaggeration, cartoonEffects: T.cartoonEffects, temperament: temperament || null, emotion: emotion || 'neutral', intensity: intensity || 2, prev: null, w: 1 };
}

// 10 s of idle at 60 fps
function rest(kind, mood, seconds) {
  const out = [];
  const v = viewOf(kind);
  for (let k = 0; k <= (seconds || 10) * 60; k++) out.push(idlePose(v.rig, { posture: 'standing', dims: v.dims, clock: k / 60, seed: 'acting:' + kind, timing: catalog.timing.idle, mood }));
  return out;
}

// a walk of `marks` marks at 60 fps, through the registry (as the scene asks for it)
function walk(kind, mood, marks) {
  const v = viewOf(kind);
  const fn = registry.actions.walk.variants.normal[v.rig];
  const dist = 240 * (marks || 2);
  const dur = Math.max(catalog.actions.walk.duration.min, (marks || 2) * catalog.actions.walk.variants.normal.secondsPerMark);
  const out = [];
  for (let k = 0; k <= Math.floor(dur * 60); k++) {
    const t = k / 60;
    out.push(fn({ p: t / dur, t, dur, dist, heightPx: 0, dims: v.dims, mood }));
  }
  return out;
}

const mean = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
const mainOf = (frames) => frames.filter((p) => p.phase === 'main');
const maxLift = (frames, keys) => Math.max(...mainOf(frames).flatMap((p) => Object.entries(p.gaitFeet || {}).filter(([k]) => !keys || keys.includes(k)).map(([, f]) => f.lift)));
const bounce = (frames, kind) => { const c = mainOf(frames).map((p) => p.crouch); return (Math.max(...c) - Math.min(...c)) * viewOf(kind).dims.legL; };
const swingRange = (frames) => { const a = mainOf(frames).map((p) => p.aF[0]); return Math.max(...a) - Math.min(...a); };

// ---------- the scene's side: tone and temperament normalised (B–C frontier) ----------

test('prepare normalises the tone (default comedy) and each temperament (default: its kind\'s)', () => {
  const s = loadExample();
  delete s.meta.tone;
  for (const c of s.characters) delete c.temperament;
  const st = prepare(s, catalog);
  assert.equal(st.meta.tone, 'comedy');
  for (const c of s.characters) assert.equal(st.characters[c.id].temperament, catalog.kinds[c.kind].temperament, c.id);
  const s2 = loadExample();
  s2.meta.tone = 'drama';
  s2.characters[0].temperament = 'shy';
  const st2 = prepare(s2, catalog);
  assert.equal(st2.meta.tone, 'drama');
  assert.equal(st2.characters[s2.characters[0].id].temperament, 'shy');
  const bad = loadExample();
  bad.meta.tone = 'horror';
  assert.throws(() => prepare(bad, catalog), /unknown tone/);
  const bad2 = loadExample();
  bad2.characters[0].temperament = 'sleepy';
  assert.throws(() => prepare(bad2, catalog), /unknown temperament/);
});

// ---------- A94: effects by tone ----------

test('A94: the emotion effects drawn are the level\'s, filtered by the tone\'s cartoonEffects; natural ones always', () => {
  for (const tone of TONES) {
    const T = catalog.tones[tone];
    const mood = moodFor(tone);
    for (const e of EMOTIONS) {
      for (const i of [1, 2, 3]) {
        const lv = catalog.emotions[e].levels[String(i)];
        const actor = { emotion: e, intensity: i, emotionPrev: null, bursts: [{ t: 0.05, emotion: e, intensity: i }], clock: 3 };
        const fx = emotionFx(catalog, actor, undefined, 5, mood);
        const got = Object.keys(fx.loops).concat(Object.keys(fx.bursts)).sort();
        const want = lv.effects.filter((x) => {
          const reg = catalog.effects[x].register;
          return reg === 'natural' || T.cartoonEffects === 'all' || (T.cartoonEffects === 'intensity3' && i === 3);
        }).sort();
        assert.deepEqual(got, want, tone + ' ' + e + '/' + i);
        for (const x of lv.effects) if (catalog.effects[x].register === 'natural') assert.ok(effectAllowed(catalog, mood, x, i), tone + ' natural ' + x);
        // natural effects at max(X, 0.6) of their size
        for (const [x, a] of Object.entries(fx.loops)) {
          if (catalog.effects[x].register === 'natural') assert.ok(Math.abs(a - EMOTION_AMP[i] * Math.max(T.exaggeration, 0.6)) < 1e-9, tone + ' ' + x + ' size');
        }
      }
    }
  }
});

const ACRO = { flip: true, backflip: true, spin: true, cartwheel: true };
test('A94: the motion effects of every action in every tone (poses, 60 fps)', () => {
  const seen = { comedy: new Set(), adventure: new Set(), tender: new Set(), drama: new Set() };
  for (const tone of TONES) {
    for (const a of Object.keys(catalog.actions)) {
      for (const v of Object.keys(catalog.actions[a].variants)) {
        for (const rig of RIGS) {
          const kind = { biped: 'boy', quadruped: 'dog', bird: 'bird' }[rig];
          const fn = registry.actions[a].variants[v][rig];
          const dur = 1.2;
          for (let k = 0; k <= 72; k++) {
            const t = k / 60;
            const p = fn({ p: t / dur, t, dur, dist: a === 'walk' || a === 'run' ? 480 : 0, heightPx: a === 'jump' ? 360 : 0, dims: viewOf(kind).dims, targetDx: 300, targetUp: 250, partnerDx: 240, seatTo: 0, mood: moodFor(tone) });
            const fx = Object.keys(p.fx).filter((x) => p.fx[x]);
            const label = tone + ' ' + a + '.' + v + '/' + rig + ' @' + t.toFixed(3);
            for (const x of fx) seen[tone].add(x);
            if (tone === 'tender' || tone === 'drama') {
              for (const x of ['speed', 'skid', 'dizzy', 'tremble']) assert.ok(!p.fx[x], label + ' has ' + x);
              if (p.fx.dust) assert.ok((a === 'jump' && p.phase === 'follow') || (a === 'fall' && p.phase === 'follow'), label + ' dust');
            }
            if (tone === 'adventure' && p.fx.speed) assert.ok((a === 'run' && v === 'dash') || (a === 'pick_up' && v === 'snatch') || (a === 'jump' && ACRO[v]), label + ' speed lines');
            if (tone !== 'comedy') assert.ok(!p.fx.tremble, label + ' tremble before a high jump');
          }
        }
      }
    }
  }
  // comedy keeps every comic effect of the 0.1 (A56, also checked on the drawing by draw.test.mjs)
  for (const x of ['speed', 'skid', 'dust', 'dizzy', 'tremble']) assert.ok(seen.comedy.has(x), 'comedy has ' + x);
  for (const x of ['speed', 'skid', 'dust', 'dizzy']) assert.ok(seen.adventure.has(x), 'adventure has ' + x);
});

// one script per tone with every comic moment in it
function stuntScript(tone) {
  const B = (o) => Object.assign({ actor: 'a' }, o);
  return {
    tcia: 2, meta: { title: 'Stunts', slug: 'stunts-' + tone, lang: 'en', light: 'day', tone },
    characters: [{ id: 'a', name: 'A', kind: 'girl', temperament: 'energetic' }, { id: 'b', name: 'B', kind: 'dog' }],
    sets: [{ id: 's', base: 'park' }],
    scenes: [{ id: 'one', set: 's', cast: [{ who: 'a', at: 'far_left', facing: 'right' }, { who: 'b', at: 'right', facing: 'left' }],
      items: [{ id: 'k', item: 'ball', at: 'center' }],
      beats: [B({ action: 'run', to: 'center_left' }), B({ action: 'run', variant: 'dash', to: 'left' }), B({ action: 'pick_up', variant: 'snatch', item: 'k' }),
        B({ action: 'jump', variant: 'flip', height: 'high' }), B({ action: 'jump', height: 'high', to: 'center' }), B({ action: 'fall', variant: 'slip' }),
        B({ actor: 'b', action: 'run', variant: 'panic', to: 'far_right' }), B({ actor: 'b', action: 'walk', variant: 'stomp', to: 'center_right' }), B({ actor: 'b', action: 'talk', variant: 'shout', say: 'Woof!' })] }],
    decisions: [],
    endings: [{ id: 'e', title: 'E', scenes: [{ id: 'end', set: 's', cast: [{ who: 'a', at: 'center' }], beats: [B({ action: 'wave' })] }] }]
  };
}

test('A94: in the frames of tender and drama there are no speed lines, skids or dizzy stars, and dust only at landings and impacts (during the beats)', () => {
  for (const tone of ['tender', 'drama', 'adventure']) {
    const story = prepare(stuntScript(tone), catalog);
    const sc = story.scenes.one;
    const view = buildSceneView(story, 'one');
    let frames = 0;
    for (let t = 0; t < sc.content; t += 1 / 60) {
      const f = sampleScene(story, 'one', t, t);
      const upd = view.update(f);
      for (const a of f.actors) {
        if (!a.act || a.act.reaction) continue;
        frames++;
        const sv = view.actors[a.id];
        const on = (k) => upd[sv.key + ':fx:' + k] && upd[sv.key + ':fx:' + k].display === null;
        const label = tone + ' ' + a.id + ' ' + a.act.action + '.' + a.act.variant + ' @' + t.toFixed(3);
        if (tone === 'adventure') {
          if (on('speed')) assert.ok(a.act.variant === 'dash' || a.act.variant === 'snatch' || ACRO[a.act.variant], label + ' speed');
          continue;
        }
        assert.ok(!on('speed') && !on('skid') && !on('tremblelegs'), label + ' speed / skid / tremble');
        for (const i of [0, 1, 2]) assert.ok(!on('dizzy' + i), label + ' dizzy');
        const dust = [0, 1, 2].some((i) => on('dust' + i)) || on('impact');
        if (dust) assert.ok(a.act.action === 'jump' || a.act.action === 'fall', label + ' dust');
      }
    }
    assert.ok(frames > 200, tone + ' frames ' + frames);
  }
});

// TODO(0.2-actuacion): front C. After a beat ends, updateScene (draw/scene.mjs, the motion-effects block)
// still adds dust and a skid after a run, dust after a jump and dizzy stars while lying after a fall, from
// `lastAct`, whatever the tone. The pose already says which of them the tone allows (pose.fx, and
// settleAfter): that block should take them from the pose alone.
test('A94: after the beats too (dust, skid and dizzy after a run, a jump or a fall) — pending front C', { todo: 'updateScene adds motion effects from lastAct whatever the tone' }, () => {
  const story = prepare(stuntScript('drama'), catalog);
  const view = buildSceneView(story, 'one');
  const sc = story.scenes.one;
  for (let t = 0; t < sc.content; t += 1 / 30) {
    const f = sampleScene(story, 'one', t, t);
    const upd = view.update(f);
    for (const a of f.actors) {
      const sv = view.actors[a.id];
      const on = (k) => upd[sv.key + ':fx:' + k] && upd[sv.key + ':fx:' + k].display === null;
      assert.ok(!on('skid') && ![0, 1, 2].some((i) => on('dizzy' + i)), a.id + ' @' + t.toFixed(2));
    }
  }
});

// ---------- reactions graded by intensity (D5) ----------

test('D5: a reaction takes as its intensity says (1 head and eyes, 2 torso and arms, 3 the whole take times X)', () => {
  const v = viewOf('boy');
  for (const e of EMOTIONS.filter((x) => x !== 'neutral')) {
    for (const tone of TONES) {
      const series = (level) => {
        const out = [];
        for (let t = TAKE_PAUSE; t <= 1.2; t += 1 / 60) out.push(reactionPose('biped', { t, dur: 1.2, dims: v.dims, mood: moodFor(tone, 'calm', e, level), level }, e));
        return out;
      };
      const base = idlePose('biped', { posture: 'standing', dims: v.dims, clock: 0, seed: 'r', timing: catalog.timing.idle, mood: moodFor(tone, 'calm', e, 1) });
      const l1 = series(1);
      for (const p of l1) {
        assert.equal(p.sy, 1, tone + ' ' + e + '/1 sy');
        assert.ok(Math.abs(p.lean - base.lean) <= 3 + 1e-9, tone + ' ' + e + '/1 lean ' + (p.lean - base.lean));
      }
      const l2 = series(2);
      for (const p of l2) assert.equal(p.sy, 1, tone + ' ' + e + '/2 sy');
      const l3 = series(3);
      const X = catalog.tones[tone].exaggeration;
      const dev = Math.max(...l3.map((p) => Math.abs(p.sy - 1)));
      assert.ok(Math.abs(dev - 0.12 * X) < 0.01, tone + ' ' + e + '/3 take ' + dev);
    }
  }
});

// ---------- A95: the body of each emotion ----------

const PEOPLE = ['boy', 'man'];
const ANIMALS = ['dog', 'cat', 'bird'];

test('A95: each emotion shows in the body, at rest and walking (intensity 2)', (t) => {
  for (const kind of PEOPLE.concat(ANIMALS)) {
    const rig = rigOf(kind);
    for (const tp of [catalog.kinds[kind].temperament, 'calm', 'grumpy']) {
      const nRest = rest(kind, moodFor('comedy', tp, 'neutral'));
      const nWalk = walk(kind, moodFor('comedy', tp, 'neutral'));
      for (const e of EMOTIONS.filter((x) => x !== 'neutral')) {
        const label = kind + ' ' + tp + ' ' + e;
        const r = rest(kind, moodFor('comedy', tp, e));
        const w = walk(kind, moodFor('comedy', tp, e));
        const d = (fr, nf, f) => mean(fr.map(f)) - mean(nf.map(f));
        if (rig === 'biped') {
          const arm = Math.max(...[0, 1].flatMap((i) => [Math.abs(d(r, nRest, (p) => p.aF[i])), Math.abs(d(r, nRest, (p) => p.aB[i]))]));
          assert.ok(Math.abs(d(r, nRest, (p) => p.lean)) >= 4 || Math.abs(d(r, nRest, (p) => p.head)) >= 4 || arm >= 10, label + ' at rest');
          if (e === 'sad') {
            assert.ok(maxLift(w) <= 0.75 * maxLift(nWalk), label + ' lift ' + (maxLift(w) / maxLift(nWalk)).toFixed(2));
            assert.ok(swingRange(w) <= 0.6 * swingRange(nWalk), label + ' swing ' + (swingRange(w) / swingRange(nWalk)).toFixed(2));
          }
          if (e === 'happy') assert.ok(bounce(w, kind) >= 1.15 * bounce(nWalk, kind), label + ' bounce ' + (bounce(w, kind) / bounce(nWalk, kind)).toFixed(2));
          if (e === 'angry' || e === 'determined') assert.ok(d(mainOf(w), mainOf(nWalk), (p) => p.lean) >= 4, label + ' lean');
          if (e === 'scared') assert.ok(d(mainOf(w), mainOf(nWalk), (p) => p.crouch) >= 0.04, label + ' crouch');
          if (e === 'embarrassed') assert.ok(d(mainOf(w), mainOf(nWalk), (p) => p.head) >= 6, label + ' head');
        } else {
          const far = (fr, nf) => Math.max(Math.abs(d(fr, nf, (p) => p.tail)), Math.abs(d(fr, nf, (p) => p.head)));
          assert.ok(far(r, nRest) >= 8, label + ' at rest ' + far(r, nRest).toFixed(1));
          assert.ok(far(mainOf(w), mainOf(nWalk)) >= 8, label + ' walking ' + far(mainOf(w), mainOf(nWalk)).toFixed(1));
        }
      }
    }
  }
  t.diagnostic('EMOTION_BODY (INTENSITY_K ' + JSON.stringify(INTENSITY_K) + '): ' + JSON.stringify(EMOTION_BODY));
});

// ---------- A96: the temperaments ----------

function ticsIn(kind, tp, seconds) {
  const st = idleState('acting:' + kind, 0, catalog.timing.idle, tp);
  return st.tics.filter((x) => x.t < seconds).length;
}

test('A96: each temperament is measurably itself, at rest and walking (neutral)', (t) => {
  t.diagnostic('TEMPERAMENTS: ' + JSON.stringify(TEMPERAMENTS));
  const T = catalog.timing.idle;
  for (const kind of ['boy', 'girl', 'man', 'old_woman', 'dog', 'cat', 'bird']) {
    const rig = rigOf(kind);
    const R = {};
    const W = {};
    for (const tp of TEMPS) { R[tp] = rest(kind, moodFor('comedy', tp)); W[tp] = walk(kind, moodFor('comedy', tp)); }
    const avg = (tp, f) => mean(R[tp].map(f));
    assert.ok(ticsIn(kind, 'energetic', 10) >= 1.5 * ticsIn(kind, 'calm', 10), kind + ' energetic tics ' + ticsIn(kind, 'energetic', 10) + ' / calm ' + ticsIn(kind, 'calm', 10));
    assert.ok(ticsIn(kind, 'calm', 10) <= 2, kind + ' calm tics');
    assert.ok(breathPeriod(T, moodBody(moodFor('comedy', 'calm'))) >= 1.15 * breathPeriod(T, moodBody(moodFor('comedy', 'energetic'))), 'breath');
    if (rig !== 'bird') assert.ok(maxLift(W.energetic) >= 1.1 * maxLift(W.calm), kind + ' energetic lift');
    if (rig === 'biped') {
      assert.ok(avg('shy', (p) => p.head) - avg('calm', (p) => p.head) >= 4, kind + ' shy head');
      assert.ok(W.shy[0].gaitInfo.s <= 0.9 * W.calm[0].gaitInfo.s, kind + ' shy steps ' + W.shy[0].gaitInfo.s + ' / ' + W.calm[0].gaitInfo.s);
      // grumpy: arms crossed, both wrists in front of the chest within the torso's width
      const v = viewOf(kind);
      const g = Object.assign({}, R.grumpy[0], { ver: 'R' });
      const J = rigUpdate(v, g).joints;
      const top = J.shoulderF[1];
      const waist = J.hipF[1] - v.dims.torsoH * 0.35;
      for (const w of ['wristF', 'wristB']) {
        assert.ok(Math.abs(J[w][0]) <= v.dims.torsoW / 2 && J[w][1] >= top - v.dims.torsoH * 0.15 && J[w][1] <= waist, kind + ' grumpy ' + w + ' ' + J[w].map(Math.round));
      }
      assert.ok(avg('proud', (p) => p.lean) <= -4 && avg('proud', (p) => p.head) <= -4, kind + ' proud');
      // clumsy: at least one wobble of 5° or more that comes back, and two legs that lift unevenly
      const lean = R.clumsy.map((p) => p.lean - R.clumsy[0].lean);
      const far = lean.findIndex((x) => Math.abs(x) >= 5);
      assert.ok(far >= 0 && lean.slice(far).some((x) => Math.abs(x) < 0.5), kind + ' clumsy wobble');
      const lf = maxLift(W.clumsy, ['fF']);
      const lb = maxLift(W.clumsy, ['fB']);
      assert.ok(Math.max(lf, lb) >= 1.2 * Math.min(lf, lb), kind + ' clumsy legs ' + lf.toFixed(1) + ' / ' + lb.toFixed(1));
    } else {
      // dogs, cats and the bird: tail or head of energetic, shy and calm differ 8° or more from each other
      for (const [a, b] of [['energetic', 'shy'], ['energetic', 'calm'], ['shy', 'calm']]) {
        const dd = Math.max(Math.abs(avg(a, (p) => p.tail) - avg(b, (p) => p.tail)), Math.abs(avg(a, (p) => p.head) - avg(b, (p) => p.head)));
        assert.ok(dd >= 8, kind + ' ' + a + ' / ' + b + ' ' + dd.toFixed(1));
      }
      if (rig === 'quadruped') {
        const lean = R.clumsy.map((p) => p.pitch - R.clumsy[0].pitch);
        const far = lean.findIndex((x) => Math.abs(x) >= 5);
        assert.ok(far >= 0 && lean.slice(far).some((x) => Math.abs(x) < 0.5), kind + ' clumsy wobble');
      }
    }
  }
});

// ---------- A98: gaze (examples and every path, each 1/15 s) ----------

function pupilsX(view, id, upd) {
  const sv = view.actors[id];
  const rv = upd[sv.key + ':R:ver'];
  const ver = rv && rv.display === 'none' ? 'L' : 'R';
  const pre = sv.key + ':' + ver + ':';
  const face = sv.need.faces.find((f) => upd[pre + 'face:' + f] && upd[pre + 'face:' + f].display === null);
  const u = face && upd[pre + face + ':pupils'];
  if (!u || !u.transform) return null;
  const m = /translate\(([-\d.e]+),([-\d.e]+)\)/.exec(u.transform);
  const root = parseTransform(upd[sv.key + ':root'].transform);
  return { x: Number(m[1]) * Math.sign(root[0]), y: Number(m[2]) };
}

const SPEAKING = (sc, t) => sc.balloons.filter((b) => b.kind === 'speech' && t >= b.start && t < b.end);

test('A98: listeners look toward whoever speaks, and a speaker toward its target (all scripts, all paths, 1/15 s)', (t) => {
  let checked = 0;
  let speakers = 0;
  const errs = [];
  for (const s of allScripts().filter((x) => !x.name.startsWith('fixtures/'))) {
    const story = prepare(s.script, catalog);
    eachPlayFrame(story, 1 / 15, (f, view, upd) => {
      if (!f.balloon || f.balloon.kind !== 'speech' || f.balloon.age < 0.3 || f.sceneId === undefined) return;
      const sc = view.scene;
      const t = f.t;
      const live = SPEAKING(sc, t).filter((b) => t - b.start >= 0.3);
      if (!live.length) return;
      for (const a of f.actors) {
        if (!a.onstage) continue;
        const px = pupilsX(view, a.id, upd);
        if (!px) continue;
        const own = live.find((b) => b.actor === a.id);
        if (own) {
          const b = sc.beats[own.beat];
          if (b.targetX === null || b.targetX === undefined) continue;
          const dx = b.targetIsChar ? f.actors.find((x) => x.id === b.targetId).x - a.x : b.targetX - a.x;
          if (Math.abs(dx) < 20 || Math.abs(px.x) < 1e-6) continue;
          speakers++;
          if (Math.sign(px.x) !== Math.sign(dx)) errs.push(s.name + ' ' + f.sceneId + ' speaker ' + a.id + ' @' + t.toFixed(2));
          continue;
        }
        if (a.act || a.passive) continue;
        const tp = story.characters[a.id].temperament;
        const sides = live.map((b) => f.actors.find((x) => x.id === b.actor).x - a.x).filter((dx) => Math.abs(dx) >= 20);
        if (!sides.length) continue;
        if (tp === 'shy') {
          const bl = live[live.length - 1];
          if (Math.floor((t - bl.start - 0.2) / 1.0) % 2 === 1) continue;
        }
        checked++;
        if (!sides.some((dx) => Math.sign(dx) === Math.sign(px.x))) errs.push(s.name + ' ' + f.sceneId + ' listener ' + a.id + ' @' + t.toFixed(2) + ' pupils ' + px.x.toFixed(2) + ' speaker at ' + sides.map((x) => x.toFixed(0)));
      }
    });
  }
  t.diagnostic('A98: ' + checked + ' listener frames and ' + speakers + ' speaker frames checked');
  assert.ok(checked > 20, 'listener frames ' + checked);
  assert.deepEqual(errs.slice(0, 10), []);
});

// a short scene to watch the gaze, the nod and the blend of the gaze
function talkScript(listenerTemp, emotion) {
  return {
    tcia: 2, meta: { title: 'Talk', slug: 'talk', lang: 'en', light: 'day', tone: 'tender' },
    characters: [{ id: 'a', name: 'A', kind: 'girl', temperament: 'calm' }, { id: 'b', name: 'B', kind: 'man', temperament: listenerTemp }, { id: 'c', name: 'C', kind: 'cat' }],
    sets: [{ id: 's', base: 'park' }],
    scenes: [{ id: 'one', set: 's', cast: [{ who: 'a', at: 'left', facing: 'right' }, { who: 'b', at: 'center_right', facing: 'left', emotion }, { who: 'c', at: 'far_right', facing: 'left' }],
      beats: [{ actor: 'a', action: 'talk', target: 'b', say: 'We should go home before the rain comes down on us.' },
        { actor: 'b', say: 'Yes, let us go.' },
        { actor: 'a', action: 'walk', to: 'center_left' }] }],
    decisions: [],
    endings: [{ id: 'e', title: 'E', scenes: [{ id: 'end', set: 's', cast: [{ who: 'a', at: 'center' }], beats: [{ actor: 'a', action: 'wave' }] }] }]
  };
}

test('D7: the gaze turns in 0.25 s, the head follows within ±8°, the others watch whoever moves, and listeners nod', () => {
  const story = prepare(talkScript('calm', 'happy'), catalog);
  const sc = story.scenes.one;
  const view = buildSceneView(story, 'one');
  const at = (t) => { const f = sampleScene(story, 'one', t, t); view.update(f); return f; };
  const bl = sc.balloons[0];
  // the cat at far right listens to A: its pupils go from its idle look to A's side within the blend
  const looks = [];
  for (let t = bl.start; t < bl.start + 0.8; t += 1 / 60) { at(t); looks.push({ t, look: view.lastPose.c.drawn.face.look, head: view.lastPose.c.drawn.head }); }
  const after = looks.filter((l) => l.t >= bl.start + 0.2 + 0.26);
  for (const l of after) assert.ok(l.look[0] > 0.5, 'cat looks at A (forward, it faces left) @' + l.t.toFixed(2));
  // no jump bigger than a quarter of the way in one frame
  for (let i = 1; i < looks.length; i++) assert.ok(Math.abs(looks[i].look[0] - looks[i - 1].look[0]) <= 0.25, 'pupils blend @' + looks[i].t.toFixed(2));
  // the head turn toward a taller speaker is up and within ±8°
  for (const l of after) assert.ok(Math.abs(l.head) <= 8 + 2, 'head within the turn');
  // B nods once, 0.3 s before A's balloon goes (happy listener), and not otherwise
  const head = (t) => { at(t); return view.lastPose.b.drawn.head; };
  const ref = head(bl.end - 0.32);
  const peak = Math.max(...[0.15, 0.2, 0.25].map((dt) => head(bl.end - 0.3 + dt)));
  assert.ok(peak - ref >= 6, 'nod ' + (peak - ref).toFixed(2));
  // a shy listener does not nod
  const shy = prepare(talkScript('shy', 'happy'), catalog);
  const v2 = buildSceneView(shy, 'one');
  const hs = (t) => { v2.update(sampleScene(shy, 'one', t, t)); return v2.lastPose.b.drawn.head; };
  const shyBl = shy.scenes.one.balloons[0];
  const shyRef = hs(shyBl.end - 0.32);
  assert.ok(Math.max(...[0.15, 0.2, 0.25].map((dt) => Math.abs(hs(shyBl.end - 0.3 + dt) - shyRef))) < 6, 'shy does not nod');
  // while A walks (third beat) the others look at her
  const w = sc.beats[2];
  for (let t = w.start + 0.3; t < w.end; t += 0.1) {
    const f = at(t);
    const ax = f.actors.find((x) => x.id === 'a').x;
    for (const id of ['b', 'c']) {
      const me = f.actors.find((x) => x.id === id);
      const lx = view.lastPose[id].drawn.face.look[0] * me.facing;
      assert.ok(Math.sign(lx) === Math.sign(ax - me.x), id + ' watches A walk @' + t.toFixed(2));
    }
  }
});

// ---------- A99: secondary motion ----------

test('A99: hair, skirt and tails swing after each run stops and each jump lands, settle within 0.8 s, and a still gives the same numbers as playback', (t) => {
  let events = 0;
  let peaks = [];
  const scripts = allScripts().filter((x) => !x.name.startsWith('fixtures/'));
  scripts.push({ name: 'stunts/drama', script: stuntScript('drama') });
  for (const s of scripts) {
    const story = prepare(s.script, catalog);
    for (const sid of Object.keys(story.scenes)) {
      const sc = story.scenes[sid];
      const view = { scene: sc, story, sceneId: sid };
      for (const b of sc.beats) {
        if (!(b.action === 'run' && b.fromX !== b.toX) && b.action !== 'jump') continue;
        const ch = story.characters[b.actor];
        const parts = ch.rig === 'biped' ? ['hairSwing', 'skirtSwing'] : ['tailSwing'];
        // the instant the root stops (a run) or the feet land (a jump)
        let t0;
        if (b.action === 'jump') t0 = b.motionStart + b.motionDur * (1 - PHASES.jump[1]);
        else { t0 = b.motionStart; while (t0 < b.end && Math.abs(actorAt(sc, b.actor, t0).x - b.toX) > 0.5) t0 += 1 / 120; }
        const next = sc.beats.find((o) => o.actor === b.actor && o.start >= b.end - 1e-9 && (o.action === 'run' || o.action === 'jump' || o.action === 'walk' || o.action === 'fall'));
        const quietTill = next ? next.start : Infinity;
        for (const part of parts) {
          let peak = 0;
          for (let t = t0 - 0.1; t < t0 + 0.5; t += 1 / 60) peak = Math.max(peak, Math.abs(swingAt(view, b.actor, t)[part]));
          peaks.push(peak);
          assert.ok(peak >= 3, s.name + ' ' + sid + ' ' + b.actor + ' ' + b.action + ' ' + part + ' peak ' + peak.toFixed(2));
          if (t0 + 1.0 <= quietTill) {
            for (let t = t0 + 0.8; t < t0 + 1.0; t += 1 / 60) assert.ok(Math.abs(swingAt(view, b.actor, t)[part]) < 1, s.name + ' ' + sid + ' ' + b.actor + ' ' + part + ' settles @' + (t - t0).toFixed(2));
          }
        }
        events++;
      }
    }
  }
  t.diagnostic('A99: ' + events + ' stops and landings; smallest peak ' + Math.min(...peaks).toFixed(2) + '°, largest ' + Math.max(...peaks).toFixed(2) + '°; gains ' + JSON.stringify(SWING_GAIN));
  assert.ok(events > 5);
  // a still drawn alone gives the same swing (and gaze) as the same instant in playback
  const story = prepare(loadExample(), catalog);
  for (const sid of Object.keys(story.scenes)) {
    const sc = story.scenes[sid];
    const play = buildSceneView(story, sid);
    for (let k = 0; k * (1 / 60) < sc.content; k++) {
      const t = k / 60;
      play.update(sampleScene(story, sid, t, t));
      if (k % 9) continue;
      const still = buildSceneView(story, sid);
      still.update(sampleScene(story, sid, t, t));
      for (const id of sc.cast) {
        const p = play.lastPose[id];
        const q = still.lastPose[id];
        if (!p || !q) continue;
        for (const key of ['hairSwing', 'skirtSwing', 'scarfSwing', 'earSwing', 'tailSwing']) assert.equal(p.drawn[key], q.drawn[key], sid + ' ' + id + ' ' + key + ' @' + t.toFixed(3));
        assert.deepEqual(p.drawn.face.look, q.drawn.face.look, sid + ' ' + id + ' look @' + t.toFixed(3));
      }
    }
  }
});

// ---------- A100 and the reaction pause, with the 9 emotions ----------

test('A100: the pause before a reaction holds the root still with every emotion and level, in every tone', () => {
  for (const tone of TONES) {
    const s = loadExample();
    s.meta.tone = tone;
    const extra = EMOTIONS.map((e, i) => ({ actor: 'nico', emotion: e, intensity: 1 + (i % 3) }));
    s.scenes[0].beats.push(...extra);
    const story = prepare(s, catalog);
    const sc = story.scenes.warmup;
    const view = buildSceneView(story, 'warmup');
    for (const b of sc.beats.slice(-extra.length)) {
      const xs = [];
      for (let t = b.start + 0.01; t < b.start + TAKE_PAUSE; t += 1 / 60) {
        view.update(sampleScene(story, 'warmup', t, t));
        const p = view.lastPose.nico.drawn;
        xs.push([p.x || 0, p.y || 0, p.sy]);
      }
      for (const x of xs) assert.ok(Math.abs(x[0] - xs[0][0]) <= 1 && Math.abs(x[1] - xs[0][1]) <= 1, tone + ' ' + b.emotion + ' still');
    }
    assert.ok(EMOTION_DELAY >= 0.15);
  }
});

// ---------- A50: the cost of acting, measured here in Node (the page's own measure is browser.test.mjs) ----------

test('A50 (Node): a frame stays far below 12 ms with the acting on (the contract example and test-people-actions, A50\'s own)', (t) => {
  for (const s of allScripts().filter((x) => x.name === 'contract/example.tcia.json' || x.name === 'examples/test-people-actions')) {
    const story = prepare(s.script, catalog);
    let n = 0;
    let total = 0;
    eachPlayFrame(story, 1 / 30, (f, view) => {
      const t0 = process.hrtime.bigint();
      view.update(f);
      total += Number(process.hrtime.bigint() - t0) / 1e6;
      n++;
    });
    t.diagnostic('A50 (Node) ' + s.name + ': ' + (total / n).toFixed(2) + ' ms per frame over ' + n + ' frames');
    assert.ok(total / n < 6, s.name + ' ' + (total / n).toFixed(2) + ' ms');
  }
});
