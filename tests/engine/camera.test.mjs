// The automatic camera (D10, A102–A107): its plan per group of beats, its moves at 60 fps, the return to
// wide at the end of every scene and the parallax of the sky and the far layer. Measured in Node on the
// camera plan and on the drawing data; the DOM side (A101, A109) lives in browser.test.mjs and the
// composition on the screen (A108) in composition.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { prepare, sampleScene, TITLE_SCENE } from '../../engine/src/core.mjs';
import {
  buildSceneView, renderStill, cameraAt, cameraClamp, cameraTransform, cameraNumbers, parallaxTransform, toScreen,
  MAX_CAMERA_SCALE, MAX_CAMERA_STEP_PX, MAX_CAMERA_SCALE_STEP, PARALLAX_SKY, PARALLAX_FAR,
  CAMERA_MARGIN, CAMERA_BALLOON_GAP, CAMERA_HOLD, CAMERA_MOVE_S, CAMERA_TIGHT_PX, CAMERA_EDGE_PX
} from '../../engine/src/draw/scene.mjs';
import { SPIKE_RATIO, SPIKE_MIN_PX } from '../../engine/src/pose.mjs';
import { h, measure, parseTransform, walkTree } from '../../engine/src/draw/svg.mjs';
import { loadCatalog, allScripts, readJson, FIXTURES } from './helpers/load.mjs';

const catalog = loadCatalog();
const I = [1, 0, 0, 1, 0, 0];
const SCRIPTS = allScripts();
// the stories whose shots A103 checks: the contract example, the examples and the camera fixtures
const WITH_SHOTS = SCRIPTS.filter((s) => !s.name.startsWith('fixtures/') || s.name.startsWith('fixtures/camera-'));
const EXAMPLES = SCRIPTS.filter((s) => s.name.startsWith('examples/'));

// TODO(0.2-camara): prepare() (frente B) does not copy meta.tone yet; until it does, the tests give the
// prepared story the tone of its script so the camera reads it
function prepared(script) {
  const story = prepare(script, catalog);
  if (story.meta.tone === undefined && script.meta && script.meta.tone) story.meta.tone = script.meta.tone;
  return story;
}

// every scene of every story, built once
let built = null;
function scenes() {
  if (built) return built;
  built = [];
  for (const s of SCRIPTS) {
    const story = prepared(s.script);
    for (const sid of Object.keys(story.scenes)) built.push({ name: s.name, story, sid, view: buildSceneView(story, sid), scene: story.scenes[sid] });
  }
  return built;
}

// the instant a group's framing is reached: the end of the last move begun before the group ends, or the
// group's start; never past the group's end
function settled(plan, g) {
  let end = g.start;
  for (const m of plan.moves) if (m.t0 < g.end - 1e-9 && m !== plan.back) end = Math.max(end, m.t0 + m.D);
  return end;
}

// the screen rectangle the camera shows, in stage coordinates
function viewRect(c) {
  return [c.cx - 960 / c.s, c.cy - 540 / c.s, c.cx + 960 / c.s, c.cy + 540 / c.s];
}

function boxesAt(e, t) {
  e.view.update(sampleScene(e.story, e.sid, t, t));
  const out = {};
  for (const b of e.view.boxes()) out[b.id] = b;
  return out;
}

function inside(b, m) {
  return !!b && b[0] >= m - 1e-6 && b[1] >= m - 1e-6 && b[2] <= 1920 - m + 1e-6 && b[3] <= 1080 - m + 1e-6;
}

function median(a) {
  const s = a.slice().sort((x, y) => x - y);
  const n = s.length;
  return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2;
}

// A76's spike check on one track of steps
function spikesIn(steps, where) {
  const out = [];
  let worst = 0;
  for (let i = 0; i < steps.length; i++) {
    const v = steps[i];
    if (v <= SPIKE_MIN_PX) continue;
    const nb = [];
    for (let j = i - 3; j <= i + 3; j++) if (j !== i && j >= 0 && j < steps.length) nb.push(steps[j]);
    if (nb.length < 3) continue;
    const r = v / Math.max(1e-6, median(nb));
    worst = Math.max(worst, r);
    if (r > SPIKE_RATIO) out.push(where + ' frame ' + i + ': ' + v.toFixed(1) + ' px, neighbours ' + median(nb).toFixed(1));
  }
  return { out, worst };
}

test('A106: the camera constants, printed', (t) => {
  t.diagnostic('MAX_CAMERA_SCALE = ' + MAX_CAMERA_SCALE + '; MAX_CAMERA_STEP_PX = ' + MAX_CAMERA_STEP_PX + ' stage px per frame at 60 fps; MAX_CAMERA_SCALE_STEP = ' + MAX_CAMERA_SCALE_STEP + ' per frame at 60 fps');
  t.diagnostic('PARALLAX_SKY = ' + PARALLAX_SKY + '; PARALLAX_FAR = ' + PARALLAX_FAR);
  t.diagnostic('CAMERA_MARGIN = ' + JSON.stringify(CAMERA_MARGIN) + ' stage px; CAMERA_TIGHT_PX = ' + CAMERA_TIGHT_PX + ' screen px; CAMERA_BALLOON_GAP = ' + CAMERA_BALLOON_GAP + ' screen px; CAMERA_EDGE_PX = ' + CAMERA_EDGE_PX + ' stage px');
  t.diagnostic('CAMERA_HOLD = ' + JSON.stringify(CAMERA_HOLD) + '; CAMERA_MOVE_S = ' + JSON.stringify(CAMERA_MOVE_S));
  t.diagnostic('shots of the catalog: ' + Object.entries(catalog.shots).map(([k, v]) => k + ' ' + v.scale).join(', '));
  assert.equal(MAX_CAMERA_SCALE, 1.8);
  assert.equal(MAX_CAMERA_STEP_PX, 40);
  assert.equal(MAX_CAMERA_SCALE_STEP, 0.06);
  assert.equal(PARALLAX_SKY, 0.25);
  assert.equal(PARALLAX_FAR, 0.55);
});

test('A106: at 60 fps inside every scene the camera steps within the caps and has no one-frame spikes', (t) => {
  const errs = [];
  const spikes = [];
  let frames = 0;
  let worstPx = 0;
  let worstS = 0;
  let worstRatio = 0;
  for (const e of scenes()) {
    const plan = e.view.camPlan;
    const tr = { cx: [], cy: [], s: [] };
    let prev = null;
    for (let k = 0; k <= Math.ceil(e.scene.duration * 60); k++) {
      const c = cameraNumbers(cameraAt(plan, Math.min(k / 60, e.scene.duration)));
      frames++;
      if (prev) {
        const dx = Math.abs(c.cx - prev.cx);
        const dy = Math.abs(c.cy - prev.cy);
        const ds = Math.abs(c.s - prev.s);
        worstPx = Math.max(worstPx, dx, dy);
        worstS = Math.max(worstS, ds);
        // the drawn numbers are rounded (0.1 px, 0.001): a step may show that rounding on top of the cap
        if (dx > MAX_CAMERA_STEP_PX + 0.1 || dy > MAX_CAMERA_STEP_PX + 0.1 || ds > MAX_CAMERA_SCALE_STEP + 0.001) errs.push(e.name + ' ' + e.sid + ' @' + (k / 60).toFixed(3) + ': steps ' + dx.toFixed(1) + ', ' + dy.toFixed(1) + ', ' + ds.toFixed(3));
        tr.cx.push(dx);
        tr.cy.push(dy);
        // the scale as screen px: how far it moves the screen's side edges at s = 1
        tr.s.push(ds * 960);
      }
      prev = c;
    }
    for (const k of Object.keys(tr)) {
      const r = spikesIn(tr[k], e.name + ' ' + e.sid + ' ' + k);
      spikes.push(...r.out);
      worstRatio = Math.max(worstRatio, r.worst);
    }
  }
  t.diagnostic('frames ' + frames + ' in ' + scenes().length + ' scenes; worst centre step ' + worstPx.toFixed(1) + ' px (cap ' + MAX_CAMERA_STEP_PX + '), worst scale step ' + worstS.toFixed(3) + ' (cap ' + MAX_CAMERA_SCALE_STEP + ')');
  t.diagnostic('spikes: SPIKE_RATIO = ' + SPIKE_RATIO + ', SPIKE_MIN_PX = ' + SPIKE_MIN_PX + ' (the scale counted as 960 px per unit); worst ratio among steps over ' + SPIKE_MIN_PX + ' px: ' + worstRatio.toFixed(2));
  assert.deepEqual(errs.slice(0, 10), []);
  assert.deepEqual(spikes.slice(0, 10), []);
});

test('A102: in every scene of every path, 0.15 s before its end the camera is wide; the title is always wide', (t) => {
  const errs = [];
  for (const e of scenes()) {
    const c = cameraAt(e.view.camPlan, e.scene.duration - 0.15);
    if (c.s > 1.001) errs.push(e.name + ' ' + e.sid + ': s = ' + c.s.toFixed(3));
    const end = cameraNumbers(cameraAt(e.view.camPlan, e.scene.duration));
    if (Math.abs(end.cx - 960) > 0.5 || Math.abs(end.cy - 540) > 0.5 || Math.abs(end.s - 1) > 0.001) errs.push(e.name + ' ' + e.sid + ' at its end: ' + JSON.stringify(end));
  }
  for (const s of SCRIPTS) {
    const story = prepared(s.script);
    const view = buildSceneView(story, TITLE_SCENE);
    for (const tt of [0, 1, 5]) {
      const c = cameraNumbers(cameraAt(view.camPlan, tt));
      if (c.cx !== 960 || c.cy !== 540 || c.s !== 1) errs.push(s.name + ' title @' + tt + ': ' + JSON.stringify(c));
    }
  }
  t.diagnostic('scenes checked: ' + scenes().length);
  assert.deepEqual(errs.slice(0, 10), []);
});

test('A103: every beat with a shot is seen in it once its move ends, with its characters whole on the screen', (t) => {
  const errs = [];
  const lines = [];
  for (const e of scenes()) {
    if (!WITH_SHOTS.some((s) => s.name === e.name)) continue;
    const plan = e.view.camPlan;
    for (const g of plan.groups) {
      if (g.asked === null) continue;
      const at = Math.min(settled(plan, g), g.end - 1e-3);
      const c = cameraAt(plan, at);
      const scale = catalog.shots[g.fit.shot].scale;
      const which = g.fit.limit === 'shot' ? 'the shot\'s scale' : 'the most its box allows' + (g.fit.limit === 'edge' ? ', at the stage\'s edge' : '');
      const want = g.fit.limit === 'shot' ? scale : g.fit.s;
      const beat = e.scene.beats[g.asked];
      lines.push(e.name + ' ' + e.sid + ' beat ' + g.asked + ' (' + beat.actor + ', ' + beat.shot + '): s = ' + c.s.toFixed(3) + ' at ' + at.toFixed(2) + ' s, wanted ' + want.toFixed(3) + ' (' + which + ')');
      if (Math.abs(c.s - want) > 0.02) errs.push(e.name + ' ' + e.sid + ' beat ' + g.asked + ': s = ' + c.s.toFixed(3) + ', wanted ' + want.toFixed(3) + ' (' + which + ')');
      const boxes = boxesAt(e, at);
      for (const id of g.subjects) if (boxes[id] && !inside(boxes[id].body, 0)) errs.push(e.name + ' ' + e.sid + ' beat ' + g.asked + ': ' + id + ' not whole on the screen ' + boxes[id].body.map(Math.round));
    }
  }
  for (const l of lines) t.diagnostic(l);
  assert.ok(lines.length >= 8, 'beats with a shot checked: ' + lines.length);
  assert.ok(lines.some((l) => l.includes('end_brave')), 'the contract example\'s shot is checked');
  assert.deepEqual(errs.slice(0, 10), []);
});

test('A104: automatic shots in the examples (wide when travelling, close on loud reactions, medium on balloons)', (t) => {
  const errs = [];
  const counts = { wide: 0, medium: 0, close: 0 };
  let travel = 0;
  let loud = 0;
  let crowded = 0;
  let mediumBalloons = 0;
  for (const e of scenes()) {
    if (!EXAMPLES.some((s) => s.name === e.name)) continue;
    const plan = e.view.camPlan;
    for (const g of plan.groups) {
      counts[g.shot]++;
      if (g.asked !== null) continue;
      const beats = e.scene.groups[g.index].beats.map((i) => e.scene.beats[i]);
      const at = settled(plan, g);
      const where = e.name + ' ' + e.sid + ' group ' + g.index;
      if (g.travel) {
        travel++;
        if (at > g.end + 1e-6) errs.push(where + ': the move to wide ends at ' + at.toFixed(2) + ', after the group (' + g.end.toFixed(2) + ')');
        for (let tt = at; tt < g.end; tt += 1 / 30) {
          const c = cameraAt(plan, tt);
          if (Math.abs(c.s - 1) > 0.001) { errs.push(where + ' (travel) @' + tt.toFixed(2) + ': s = ' + c.s.toFixed(3)); break; }
        }
      }
      // a reaction of three characters or more (one of them only looked at) is wide by rule 2 of D10, which
      // comes first: it is counted apart
      const who = new Set();
      for (const b of beats) for (const id of [b.actor, b.receiver, b.targetIsChar ? b.targetId : null]) if (id) who.add(id);
      if (beats.every((b) => b.reaction) && beats.some((b) => b.intensity >= 3) && g.end - g.start >= 0.6 && who.size >= 3) crowded++;
      else if (beats.every((b) => b.reaction) && beats.some((b) => b.intensity >= 3) && g.end - g.start >= 0.6) {
        loud++;
        let most = 0;
        for (let tt = g.start; tt < g.end; tt += 1 / 60) most = Math.max(most, cameraAt(plan, tt).s);
        if (most < 1.5) errs.push(where + ' (reaction of intensity 3): s reaches only ' + most.toFixed(3));
      }
      if (beats.some((b) => b.say !== null) && g.shot === 'medium') {
        const c = cameraAt(plan, Math.min(at, g.end - 1e-3));
        if (c.s >= 1.15 && c.s <= 1.45) mediumBalloons++;
      }
    }
  }
  t.diagnostic('groups per shot in the examples: ' + JSON.stringify(counts));
  t.diagnostic('groups with travel, fall or a high jump: ' + travel + '; reactions of intensity 3 lasting 0.6 s or more: ' + loud + ' (and ' + crowded + ' with three characters or more, wide by rule 2); balloon groups in medium (s 1.15..1.45): ' + mediumBalloons);
  assert.ok(mediumBalloons >= 5, 'balloon groups in medium: ' + mediumBalloons);
  assert.deepEqual(errs.slice(0, 10), []);
});

test('A105: the view never leaves the stage; once framed, the bodies acting and the speaker\'s head keep 20 px on the screen', (t) => {
  const errs = [];
  let groups = 0;
  let skipped = 0;
  let frames = 0;
  for (const e of scenes()) {
    const plan = e.view.camPlan;
    for (let k = 0; k <= Math.ceil(e.scene.duration * 60); k++) {
      const c = cameraAt(plan, Math.min(k / 60, e.scene.duration));
      const r = viewRect(c);
      if (c.s > 1 && (r[0] < -0.01 || r[1] < -0.01 || r[2] > 1920.01 || r[3] > 1080.01)) { errs.push(e.name + ' ' + e.sid + ' @' + (k / 60).toFixed(3) + ': view ' + r.map((v) => v.toFixed(1))); break; }
    }
    for (const g of plan.groups) {
      if (!(g.target.s > 1)) continue;
      const from = settled(plan, g);
      if (from >= g.end - 1e-6) { skipped++; continue; }
      groups++;
      for (let tt = from + 1 / 60; tt < g.end; tt += 1 / 30) {
        frames++;
        const boxes = boxesAt(e, tt);
        const at = e.name + ' ' + e.sid + ' group ' + g.index + ' @' + tt.toFixed(2);
        for (const id of g.actors) if (boxes[id] && !inside(boxes[id].body, 20)) errs.push(at + ': body of ' + id + ' ' + boxes[id].body.map(Math.round));
        if (g.speaker && boxes[g.speaker] && !inside(boxes[g.speaker].head, 20)) errs.push(at + ': head of ' + g.speaker + ' ' + boxes[g.speaker].head.map(Math.round));
      }
    }
  }
  t.diagnostic('framed groups closer than wide: ' + groups + ' (' + frames + ' frames each 1/30 s); groups whose move outlasts them: ' + skipped);
  assert.deepEqual(errs.slice(0, 10), []);
});

// the layer of a scene's tree with this data-layer
function layerOf(view, name) {
  let out = null;
  walkTree(view.tree, (n) => { if (!out && n.attrs && n.attrs['data-layer'] === name) out = n; });
  return out;
}

test('A107: with the camera in every corner at MAX_CAMERA_SCALE, the sky and the far layer cover the screen', (t) => {
  const errs = [];
  const seen = new Set();
  let cams = 0;
  let fullWidth = 0;
  for (const e of scenes()) {
    const key = e.story.sets[e.scene.set].base + ' ' + e.scene.light;
    if (seen.has(key)) continue;
    seen.add(key);
    const G = e.view.camPlan.floor;
    // the sky as drawn, without the flat backdrop the camera puts behind it (its first child)
    const sky = measure(h('g', {}, layerOf(e.view, 'sky').children.slice(1)), I, {}).box;
    const farLayer = layerOf(e.view, 'far');
    const far = farLayer.children.length ? measure(h('g', {}, farLayer.children), I, {}).box : null;
    // a far layer as wide as the stage stays as wide as the screen; a narrower one (a lone hill, a sun)
    // only has to keep its foot on the ground
    const fullFar = !!far && far[0] <= 0 && far[2] >= 1920;
    if (fullFar) fullWidth++;
    const ground = measure(h('g', {}, layerOf(e.view, 'ground').children), I, {}).box;
    for (const s of [1, 1.3, 1.5, MAX_CAMERA_SCALE]) {
      for (const [x, y] of [[0, 0], [1920, 0], [0, 1080], [1920, 1080], [960, 540]]) {
        const c = cameraClamp(x, y, s, G);
        cams++;
        const CM = parseTransform(cameraTransform(c));
        const at = key + ' camera ' + JSON.stringify(cameraNumbers(c));
        const onScreen = (b, f) => {
          const L = parseTransform(parallaxTransform(c, f));
          return toScreen(CM, toScreen(L, b));
        };
        const sk = onScreen(sky, PARALLAX_SKY);
        const gr = toScreen(CM, ground);
        // the sky reaches every side of the screen and, at the bottom, goes under the ground's top edge
        if (!(sk[0] <= 0 && sk[1] <= 0 && sk[2] >= 1920 && sk[3] >= Math.min(1080, gr[1]))) errs.push(at + ': the sky covers ' + sk.map(Math.round) + ', the ground starts at ' + gr[1].toFixed(1));
        if (!(gr[0] <= 0 && gr[2] >= 1920 && gr[3] >= 1080)) errs.push(at + ': the ground covers ' + gr.map(Math.round));
        if (far) {
          const fr = onScreen(far, PARALLAX_FAR);
          if (fullFar && !(fr[0] <= 0 && fr[2] >= 1920)) errs.push(at + ': the far layer spans ' + fr.map(Math.round));
          // the far layer's foot stays on or under the ground's top edge: no strip of sky between them
          if (fr[3] < gr[1] - 0.5) errs.push(at + ': sky shows between the far layer (foot at ' + fr[3].toFixed(1) + ') and the ground (top at ' + gr[1].toFixed(1) + ')');
        }
      }
    }
  }
  t.diagnostic('sets and lights checked: ' + seen.size + ' (' + fullWidth + ' with a far layer as wide as the stage); cameras: ' + cams);
  assert.deepEqual(errs.slice(0, 10), []);
});

test('D10: the camera is a pure function of time, and stills carry it', () => {
  for (const e of scenes().slice(0, 12)) {
    const plan = e.view.camPlan;
    const times = [];
    for (let k = 0; k <= 40; k++) times.push((e.scene.duration * k) / 40);
    const forward = times.map((tt) => cameraAt(plan, tt));
    const backward = times.slice().reverse().map((tt) => cameraAt(plan, tt)).reverse();
    assert.deepEqual(backward, forward, e.name + ' ' + e.sid);
    // drawing frames in between changes nothing
    for (const tt of times.slice(0, 10)) e.view.update(sampleScene(e.story, e.sid, tt, tt));
    assert.deepEqual(times.map((tt) => cameraAt(plan, tt)), forward);
    // a second build plans the same camera
    const again = buildSceneView(e.story, e.sid).camPlan;
    assert.deepEqual(again.moves, plan.moves);
    assert.deepEqual(again.start, plan.start);
  }
  const story = readJson(path.join(FIXTURES, 'camera-shots.tcia.json'));
  const st = prepared(story);
  const view = buildSceneView(st, 'asks');
  const tt = view.camPlan.groups[1].start + 0.6;
  const tree = renderStill(catalog, story, 'asks', tt);
  let cam = null;
  walkTree(tree, (n) => { if (!cam && n.attrs && n.attrs['data-camera'] !== undefined) cam = n; });
  assert.ok(cam, 'the still has a camera group');
  assert.equal(cam.attrs.transform, cameraTransform(cameraAt(view.camPlan, tt)));
  assert.ok(cameraAt(view.camPlan, tt).s > 1.2, 'the still is closer than wide');
});

test('D10: the tone sets the move into a close shot (snap in comedy, soft in tender and drama)', (t) => {
  const lines = [];
  for (const name of ['camera-tender', 'camera-shots']) {
    const script = readJson(path.join(FIXTURES, name + '.tcia.json'));
    for (const tone of ['comedy', 'adventure', 'tender', 'drama']) {
      const story = prepared(script);
      story.meta.tone = tone;
      const soft = tone === 'tender' || tone === 'drama';
      const kinds = {};
      let closes = 0;
      for (const sid of Object.keys(story.scenes)) {
        const plan = buildSceneView(story, sid).camPlan;
        assert.equal(plan.tone, tone);
        for (const g of plan.groups) {
          if (!g.move) continue;
          kinds[g.move.kind] = (kinds[g.move.kind] || 0) + 1;
          if (g.shot !== 'close') { assert.equal(g.move.kind, 'move'); continue; }
          closes++;
          assert.equal(g.move.kind, soft ? 'soft' : 'snap', name + ' ' + tone + ' ' + sid + ' group ' + g.index);
          const nominal = soft ? CAMERA_MOVE_S.soft : CAMERA_MOVE_S.snap;
          // the nominal time, or the group's if shorter; longer only as the steps of A106 ask
          assert.ok(g.move.D >= Math.min(nominal, g.end - g.start) - 1e-9, name + ' ' + sid + ': D = ' + g.move.D);
          if (soft) assert.ok(g.move.D <= nominal * 1.5, name + ' ' + sid + ': D = ' + g.move.D);
        }
      }
      assert.ok(closes > 0, name + ' ' + tone + ': some move into a close shot');
      lines.push(name + ' ' + tone + ': ' + JSON.stringify(kinds));
    }
  }
  // tender and drama close in on a moved speaker (rule 4); comedy keeps a two shot
  const script = readJson(path.join(FIXTURES, 'camera-tender.tcia.json'));
  const shotOf = (tone) => {
    const story = prepared(script);
    story.meta.tone = tone;
    return buildSceneView(story, 'goodbye').camPlan.groups[0].shot;
  };
  assert.equal(shotOf('tender'), 'close');
  assert.equal(shotOf('drama'), 'close');
  assert.equal(shotOf('comedy'), 'medium');
  for (const l of lines) t.diagnostic(l);
});
