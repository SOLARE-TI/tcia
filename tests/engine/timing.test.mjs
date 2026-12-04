// A36 and A59 of the 0.1 spec; A81 and A84 of the 0.2 spec: the engine's
// durations match D9 for the contract example (format 2) and for the contract
// example as it was in the 0.1 (format 1); tone, temperament and shot never
// change a duration (D1).
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { prepare, outcomes, sceneSeconds, EMOTION_DELAY } from '../../engine/src/core.mjs';
import { REPO, loadCatalog, loadExample, readJson } from './helpers/load.mjs';

const catalog = loadCatalog();
const near = (a, b) => Math.abs(a - b) <= 0.01;
const FORMAT_1_EXAMPLE = path.join(REPO, 'tests', 'validator', 'fixtures', 'good', 'contract-example-format-1.tcia.json');
const D9_OUTCOMES = [
  [{ d1: 'flip', d2: 'again' }, 'legend', 22.815],
  [{ d1: 'flip', d2: 'rest' }, 'brave', 22.855],
  [{ d1: 'safe', d2: 'again' }, 'brave', 16.855],
  [{ d1: 'safe', d2: 'rest' }, 'buddies', 20.785]
];

test('scene durations of the contract example match D9', () => {
  const story = prepare(loadExample(), catalog);
  const want = { warmup: 7.395, the_jump: 4.66, flip_practice: 5.2, end_legend: 2.36, end_brave: 2.4, end_buddies: 6.33 };
  for (const [id, s] of Object.entries(want)) assert.ok(near(sceneSeconds(story, id), s), id + ': ' + sceneSeconds(story, id));
});

test('outcomes of the contract example match D9 (A36), in story order', () => {
  const got = outcomes(prepare(loadExample(), catalog));
  const want = [
    [{ d1: 'flip', d2: 'again' }, 'legend', 22.815],
    [{ d1: 'flip', d2: 'rest' }, 'brave', 22.855],
    [{ d1: 'safe', d2: 'again' }, 'brave', 16.855],
    [{ d1: 'safe', d2: 'rest' }, 'buddies', 20.785]
  ];
  assert.equal(got.length, 4);
  want.forEach(([choices, ending, seconds], i) => {
    assert.deepEqual(got[i].choices, choices);
    assert.deepEqual(Object.keys(got[i].choices), Object.keys(choices));
    assert.equal(got[i].ending, ending);
    assert.ok(near(got[i].seconds, seconds), got[i].seconds + ' vs ' + seconds);
  });
});

test('A84: the 0.1 contract example (format 1) gives the same outcomes', () => {
  const script = readJson(FORMAT_1_EXAMPLE);
  assert.equal(script.tcia, 1);
  const got = outcomes(prepare(script, catalog));
  assert.equal(got.length, 4);
  D9_OUTCOMES.forEach(([choices, ending, seconds], i) => {
    assert.deepEqual(got[i].choices, choices);
    assert.equal(got[i].ending, ending);
    assert.ok(near(got[i].seconds, seconds), got[i].seconds + ' vs ' + seconds);
  });
});

test('D1: tone, temperament and shot do not change durations', () => {
  const want = outcomes(prepare(loadExample(), catalog)).map((o) => o.seconds);
  const temperaments = Object.keys(catalog.temperaments);
  const shots = Object.keys(catalog.shots);
  for (const tone of Object.keys(catalog.tones)) {
    const s = loadExample();
    s.meta.tone = tone;
    s.characters.forEach((c, i) => { c.temperament = temperaments[(i + tone.length) % temperaments.length]; });
    let k = 0;
    for (const scene of [...s.scenes, ...s.decisions.flatMap((d) => d.options.flatMap((o) => o.scenes || [])), ...s.endings.flatMap((e) => e.scenes)]) {
      for (const b of scene.beats) { if (b.together) delete b.shot; else b.shot = shots[k++ % shots.length]; }
    }
    const got = outcomes(prepare(s, catalog)).map((o) => o.seconds);
    got.forEach((x, i) => assert.ok(near(x, want[i]), tone + ' outcome ' + i + ': ' + x + ' vs ' + want[i]));
  }
});

test('the pause before a reaction lives inside the beat (A59): durations do not move', () => {
  assert.ok(EMOTION_DELAY >= 0.15 && EMOTION_DELAY <= 0.3);
  const s = loadExample();
  s.scenes[0].beats.push({ actor: 'nico', emotion: 'surprised', intensity: 3 });
  const story = prepare(s, catalog);
  assert.ok(near(sceneSeconds(story, 'warmup'), 7.395 + catalog.timing.reaction.default));
});

test('walk and run durations use marks; jump uses base + perMark; stand-up adds 0.5', () => {
  const story = prepare(loadExample(), catalog);
  const b = story.scenes.the_jump.beats;
  assert.ok(near(b[0].eff, 0.4));
  assert.ok(near(b[2].eff, 0.56));
  const fp = story.scenes.flip_practice.beats;
  assert.equal(fp[2].standUp, 0.5);
  assert.ok(near(fp[2].eff, 1.9));
});
