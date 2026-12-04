import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, sampleScene, travelProgress, lerp, EMOTION_DELAY } from '../../engine/src/core.mjs';
import { RIGS, idlePose, idleState, reactionPose, moodBody, breathPeriod, CHEST_BREATH, TEMPERAMENTS, TAKE_PAUSE } from '../../engine/src/pose.mjs';
import { registry } from '../../engine/src/registry.mjs';
import { buildCharacter } from '../../engine/src/draw/scene.mjs';
import { loadCatalog, loadExample } from './helpers/load.mjs';

const catalog = loadCatalog();
const SAMPLE_KIND = { biped: 'boy', quadruped: 'dog', bird: 'bird' };
const dimsOf = {};
for (const rig of RIGS) {
  const kind = SAMPLE_KIND[rig];
  const k = catalog.kinds[kind];
  const set = catalog.attributeSets[k.attributeSet];
  const look = {};
  for (const a of Object.keys(set)) look[a] = k.defaults[a] || set[a].default;
  dimsOf[rig] = buildCharacter({ id: 'x', kind, rig, look }, { catalog, light: catalog.lights.day, faces: ['neutral'], fx: {}, key: 'x' }).dims;
}

// default duration of an action variant (walk/run over 2 marks, jump in place or 2 marks with `to`)
function defaultDuration(action, variant, travel) {
  const act = catalog.actions[action];
  const v = act.variants[variant];
  if (action === 'walk' || action === 'run') return Math.min(act.duration.max, Math.max(act.duration.min, 2 * v.secondsPerMark));
  if (action === 'jump') return act.duration.base + act.duration.perMark * (travel ? 2 : 0);
  return v.defaultDuration !== undefined ? v.defaultDuration : act.duration.default;
}

function samples(action, variant, rig, extra) {
  const travel = !!(extra && extra.travel);
  const dur = defaultDuration(action, variant, travel);
  const fn = registry.actions[action].variants[variant][rig];
  const out = [];
  const n = Math.floor(dur * 60 + 1e-9);
  const ts = [];
  for (let k = 0; k <= n; k++) ts.push(k / 60);
  if (ts[ts.length - 1] < dur) ts.push(dur);
  for (const t of ts) {
    const p = Math.min(1, t / dur);
    const pose = fn(Object.assign({ p, t, dur, dist: travel || action === 'walk' || action === 'run' ? 480 : 0, heightPx: 220, dims: dimsOf[rig], targetDx: 300, targetUp: 250, partnerDx: 240, seatTo: 0 }, extra || {}));
    out.push({ t, p, pose });
  }
  return { dur, out };
}

const ALL = [];
for (const a of Object.keys(catalog.actions)) for (const v of Object.keys(catalog.actions[a].variants)) for (const r of RIGS) ALL.push([a, v, r]);

// a mood as the scene gives it to the poses (spec 0.2, D5 and D6)
function moodFor(tone, temperament, emotion, intensity) {
  const T = catalog.tones[tone];
  return { tone, X: T.exaggeration, cartoonEffects: T.cartoonEffects, temperament: temperament || null, emotion: emotion || 'neutral', intensity: intensity || 2, prev: null, w: 1 };
}
const TONES = Object.keys(catalog.tones);
const SQUASHERS = [];
for (const v of Object.keys(catalog.actions.jump.variants)) SQUASHERS.push(['jump', v]);
for (const v of Object.keys(catalog.actions.fall.variants)) SQUASHERS.push(['fall', v]);
SQUASHERS.push(['sit', 'flop']);
const extraFor = (a, v) => (a === 'jump' && v === 'cartwheel' ? { travel: true } : {});

test('A35: jump, fall and sit.flop squash and stretch in the three rigs', () => {
  const cases = [];
  for (const v of Object.keys(catalog.actions.jump.variants)) cases.push(['jump', v]);
  for (const v of Object.keys(catalog.actions.fall.variants)) cases.push(['fall', v]);
  cases.push(['sit', 'flop']);
  for (const [a, v] of cases) {
    for (const rig of RIGS) {
      const { out } = samples(a, v, rig, a === 'jump' && v === 'cartwheel' ? { travel: true } : undefined);
      const ant = out.filter((s) => s.pose.phase === 'anticipation').map((s) => s.pose.sy);
      const minA = Math.min(...ant);
      const maxS = Math.max(...out.map((s) => s.pose.sy));
      const label = a + '.' + v + '/' + rig;
      assert.ok(ant.length > 0, label + ': has an anticipation');
      assert.ok(minA >= 0.75 && minA <= 0.92, label + ': anticipation min sy ' + minA);
      assert.ok(maxS >= 1.08 && maxS <= 1.3, label + ': max sy ' + maxS);
      for (const s of out) assert.ok(Math.abs(s.pose.sx * s.pose.sy - 1) <= 0.05, label + ' volume at ' + s.t);
    }
  }
});

test('A92: the tone scales how far jump, fall and sit.flop squash and stretch (X x comedy, ±0.01)', () => {
  for (const [a, v] of SQUASHERS) {
    for (const rig of RIGS) {
      const dev = (out) => Math.max(...out.map((s) => Math.abs(s.pose.sy - 1)));
      const comedy = dev(samples(a, v, rig, Object.assign({ mood: moodFor('comedy') }, extraFor(a, v))).out);
      const plain = dev(samples(a, v, rig, extraFor(a, v)).out);
      assert.ok(Math.abs(comedy - plain) < 1e-9, a + '.' + v + '/' + rig + ': comedy is the 0.1 curve');
      for (const tone of TONES) {
        const { out } = samples(a, v, rig, Object.assign({ mood: moodFor(tone) }, extraFor(a, v)));
        const d = dev(out);
        const X = catalog.tones[tone].exaggeration;
        assert.ok(Math.abs(d - X * comedy) <= 0.01, a + '.' + v + '/' + rig + ' ' + tone + ': ' + d.toFixed(4) + ' vs ' + (X * comedy).toFixed(4));
        for (const s of out) assert.ok(Math.abs(s.pose.sx * s.pose.sy - 1) <= 0.05, a + '.' + v + '/' + rig + ' ' + tone + ' volume at ' + s.t);
      }
    }
  }
});

// the joints that can anticipate a gesture, per rig (degrees), and the crouch
const JOINTS = {
  biped: (p) => [p.lean, p.head, p.aF[0], p.aF[1], p.aB[0], p.aB[1], p.wF || 0, p.wB || 0],
  quadruped: (p) => [p.pitch, p.head, p.tail, (p.tailWag || 0), (p.ears || 0) * 18],
  bird: (p) => [p.pitch, p.head, p.wingF, p.wingB, p.tail]
};
const GESTURES = [];
for (const v of Object.keys(catalog.actions.walk.variants)) GESTURES.push(['walk', v]);
for (const a of ['talk', 'think', 'wave', 'point', 'give', 'pick_up', 'hug']) for (const v of Object.keys(catalog.actions[a].variants)) GESTURES.push([a, v]);
GESTURES.push(['sit', 'normal']);

test('A93: gestures keep the body whole (sy in [0.985, 1.015]) and anticipate with the joints, in every tone', (t) => {
  let worst = 0;
  let least = Infinity;
  for (const [a, v] of GESTURES) {
    for (const rig of RIGS) {
      for (const tone of TONES) {
        // (the quietest temperament anticipates least: it must still show)
        for (const tp of [null, 'shy', 'energetic']) {
          const { out } = samples(a, v, rig, { mood: moodFor(tone, tp) });
          const label = a + '.' + v + '/' + rig + ' ' + tone + ' ' + tp;
          for (const s of out) {
            worst = Math.max(worst, Math.abs(s.pose.sy - 1));
            assert.ok(s.pose.sy >= 0.985 && s.pose.sy <= 1.015, label + ' sy ' + s.pose.sy + ' at ' + s.t);
          }
          const first = out.filter((s) => s.p < 0.25);
          const j0 = JOINTS[rig](first[0].pose);
          let move = 0;
          let crouch = 0;
          for (const s of first) {
            JOINTS[rig](s.pose).forEach((x, i) => { move = Math.max(move, Math.abs(x - j0[i])); });
            crouch = Math.max(crouch, Math.abs((s.pose.crouch || 0) - (first[0].pose.crouch || 0)));
          }
          least = Math.min(least, Math.max(move, crouch >= 0.02 ? 3 : 0));
          assert.ok(move >= 3 || crouch >= 0.02, label + ' anticipation: ' + move.toFixed(2) + '° / crouch ' + crouch.toFixed(3));
        }
      }
    }
  }
  t.diagnostic('A93: worst |sy - 1| in gestures ' + worst.toFixed(4) + '; least anticipation ' + least.toFixed(2) + '°');
});

test('A55 (d): the volume is kept in every action x variant x rig (|sx·sy - 1| <= 0.05)', () => {
  for (const [a, v, rig] of ALL) {
    for (const tone of [null].concat(TONES)) {
      const { out } = samples(a, v, rig, Object.assign(tone ? { mood: moodFor(tone) } : {}, extraFor(a, v)));
      for (const s of out) assert.ok(Math.abs(s.pose.sx * s.pose.sy - 1) <= 0.05, a + '.' + v + '/' + rig + ' ' + tone + ' (d) volume');
    }
  }
});

test('A55 (e): walk, run and jump with `to` accelerate and brake (root x is not linear)', () => {
  const travelling = ALL.filter(([a]) => a === 'walk' || a === 'run' || a === 'jump');
  for (const [a, v, rig] of travelling) {
    const { out } = samples(a, v, rig, { travel: true });
    const D = 480;
    let maxDev = 0;
    for (const s of out) {
      const x = lerp(0, D, travelProgress(a, s.p)) + (s.pose.x || 0);
      maxDev = Math.max(maxDev, Math.abs(x - lerp(0, D, s.p)));
    }
    assert.ok(maxDev >= 0.03 * D, a + '.' + v + '/' + rig + ' deviation ' + maxDev);
  }
});

test('A56: legs tremble before a high jump (root x oscillates >= 2 times, amplitude >= 3 px)', () => {
  for (const v of Object.keys(catalog.actions.jump.variants)) {
    for (const rig of RIGS) {
      const { out } = samples('jump', v, rig, { heightPx: 360 });
      const xs = out.filter((s) => s.pose.phase === 'anticipation').map((s) => s.pose.x || 0);
      let changes = 0;
      for (let i = 1; i < xs.length; i++) if (xs[i - 1] * xs[i] < 0) changes++;
      assert.ok(changes >= 4, 'jump.' + v + '/' + rig + ' oscillations ' + changes / 2);
      assert.ok(Math.max(...xs.map(Math.abs)) >= 3, 'jump.' + v + '/' + rig + ' amplitude');
    }
  }
});

const KIND_OF = { biped: 'boy', quadruped: 'dog', bird: 'bird' };
function idleRun(rig, temperament, seconds) {
  const frames = [];
  const mood = moodFor('comedy', temperament);
  for (let k = 0; k <= (seconds || 10) * 60; k++) {
    const p = idlePose(rig, { posture: 'standing', dims: dimsOf[rig], clock: k / 60, seed: 'scene:actor-' + rig, timing: catalog.timing.idle, mood });
    frames.push(p);
  }
  return frames;
}

// the joints a tic moves, in degrees (the toe tap too)
const TIC_JOINTS = {
  biped: (p) => [p.lean, p.head, p.aF[0], p.aF[1], p.aB[0], p.aB[1], p.toeF || 0],
  quadruped: (p) => [p.head, p.pitch, p.tail, p.tailWag || 0, (p.ears || 0) * 18],
  bird: (p) => [p.head, p.pitch, p.tail]
};

test('A97: idle is alive with the root still: breathing in the chest, blinks, looks, the temperament\'s tics; deterministic', () => {
  const T = catalog.timing.idle;
  for (const rig of RIGS) {
    for (const tp of Object.keys(catalog.temperaments)) {
      const label = rig + ' ' + tp;
      const f = idleRun(rig, tp);
      for (const p of f) assert.equal(p.sy, 1, label + ': root sy = 1');
      // the chest rises and falls with the period of D6, where no tic moves it
      const P = breathPeriod(T, moodBody(moodFor('comedy', tp)));
      const chest = (k) => idlePose(rig, { posture: 'standing', dims: dimsOf[rig], clock: k, seed: 'scene:actor-' + rig, timing: T, mood: moodFor('comedy', tp) }).chest;
      const quiet = (c) => idleState('scene:actor-' + rig, c, T, tp).tic === 0;
      let checked = 0;
      for (let c = 0.05; c + P < 10; c += 0.137) {
        if (!quiet(c) || !quiet(c + P)) continue;
        assert.ok(Math.abs(chest(c) - chest(c + P)) < 1e-9, label + ': breath period at ' + c);
        checked++;
      }
      assert.ok(checked >= 5, label + ': breath checked ' + checked);
      const cs = f.map((p) => p.chest);
      assert.ok(Math.max(...cs) - 1 >= CHEST_BREATH * 0.9 && 1 - Math.min(...cs) >= CHEST_BREATH * 0.9, label + ': chest 1 ± ' + CHEST_BREATH);
      let blinks = 0;
      for (let k = 1; k < f.length; k++) if (f[k].face.eyes === 'closed' && f[k - 1].face.eyes !== 'closed') blinks++;
      assert.ok(blinks >= 2, label + ' blinks ' + blinks);
      const looks = new Set(f.map((p) => JSON.stringify(p.face.look)));
      assert.ok(looks.size >= 2, label + ' looks');
      // every tic of the temperament's calendar moves a joint 3° or more, and comes back
      const st = idleState('scene:actor-' + rig, 0, T, tp);
      const tics = st.tics.filter((x) => x.t < 10 - st.ticSeconds);
      assert.ok(tics.length >= 1, label + ': at least one tic');
      for (const tc of tics) {
        const k0 = Math.ceil(tc.t * 60);
        const k1 = Math.floor((tc.t + st.ticSeconds) * 60);
        const j0 = TIC_JOINTS[rig](f[k0 - 1]);
        let move = 0;
        for (let k = k0; k <= k1; k++) TIC_JOINTS[rig](f[k]).forEach((x, i) => { move = Math.max(move, Math.abs(x - j0[i])); });
        assert.ok(move >= 3, label + ': tic at ' + tc.t.toFixed(2) + ' moves ' + move.toFixed(2) + '°');
      }
      assert.equal(JSON.stringify(idleRun(rig, tp)), JSON.stringify(f), label + ' deterministic');
    }
  }
});

test('A59: reaction beats hold the root still during the pause, then take', () => {
  assert.ok(TAKE_PAUSE >= 0.15 && TAKE_PAUSE <= 0.3);
  for (const rig of RIGS) {
    for (let t = 0; t < TAKE_PAUSE; t += 1 / 60) {
      const p = reactionPose(rig, { t, dur: 1.2, dims: dimsOf[rig] }, 'surprised');
      assert.ok(Math.abs(p.x || 0) <= 1 && Math.abs(p.y || 0) <= 1, rig + ' still at ' + t);
    }
    const later = [];
    for (let t = TAKE_PAUSE; t <= 1.2; t += 1 / 60) later.push(reactionPose(rig, { t, dur: 1.2, dims: dimsOf[rig] }, 'surprised').sy);
    assert.ok(Math.min(...later) < 0.97 && Math.max(...later) > 1.03, rig + ' take');
    // (0.2: the take is graded by the intensity; the pause holds for every level and every emotion)
    for (const emotion of Object.keys(catalog.emotions)) {
      for (const level of [1, 2, 3]) {
        for (let t = 0; t < TAKE_PAUSE; t += 1 / 60) {
          const p = reactionPose(rig, { t, dur: 1.2, dims: dimsOf[rig], mood: moodFor('comedy', null, emotion, level), level }, emotion);
          assert.ok(Math.abs(p.x || 0) <= 1 && Math.abs(p.y || 0) <= 1 && p.sy === 1, rig + ' ' + emotion + '/' + level + ' still at ' + t);
        }
      }
    }
  }
});

test('A59: the new face and its bursts arrive 0.15–0.3 s into the beat (reactions and actions)', () => {
  const s = loadExample();
  s.scenes[0].beats.push({ actor: 'nico', emotion: 'surprised', intensity: 3 });
  s.scenes[0].beats.push({ actor: 'rocky', action: 'wave', emotion: 'scared', intensity: 3 });
  const story = prepare(s, catalog);
  const sc = story.scenes.warmup;
  for (const idx of [4, 5]) {
    const b = sc.beats[idx];
    const at = (dt) => sampleScene(story, 'warmup', b.start + dt, b.start + dt).actors.find((a) => a.id === b.actor);
    assert.notEqual(at(0.14).emotion, b.emotion, 'still the old face at 0.14 s');
    assert.equal(at(0.14).bursts.length > 0 && at(0.14).bursts.some((x) => x.t >= 0 && x.emotion === b.emotion), false);
    assert.equal(at(0.3).emotion, b.emotion, 'new face by 0.3 s');
    assert.ok(EMOTION_DELAY >= 0.15 && EMOTION_DELAY <= 0.3);
  }
});
