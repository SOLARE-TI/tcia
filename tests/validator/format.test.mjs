// Formats 1 and 2 (0.2 spec, D1 and D11).
// A82: in a format 1 script every use of tone, temperament, shot or a
// format 2 emotion is an E_FORMAT at its own path; tcia 3 is unsupported.
// A84: format 1 scripts keep working: the good fixtures of the 0.1, the
// example test-flow-max and the contract example as it was in the 0.1 give
// the same statistics and seconds as the 0.1 validator.
// D1: tone, temperament and shot never change the timing.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validate } from '../../plugins/tcia/skills/tcia/scripts/lib/validate.mjs';
import { ROOT, catalog, schema, example, readJson } from './helpers.mjs';

const FIX = fileURLToPath(new URL('./fixtures/', import.meta.url));
const FORMAT_1_EXAMPLE = path.join(FIX, 'good', 'contract-example-format-1.tcia.json');
// Statistics of the format 1 scripts computed by the 0.1 validator (d34e437).
const STATS_0_1 = readJson(path.join(FIX, 'format-1-stats.json'));

const run = (script) => validate(script, { catalog, schema });
const formatOne = () => readJson(FORMAT_1_EXAMPLE);

test('A82: tcia 3 (or any value other than 1 and 2) is unsupported', () => {
  for (const [value, shown] of [[3, '3'], [0, '0'], ['2', '"2"'], [null, 'null']]) {
    const s = example();
    s.tcia = value;
    const r = run(s);
    assert.deepEqual(r.errors.map((e) => [e.code, e.path, e.message]),
      [['E_FORMAT', '/tcia', `Unsupported format: "tcia" must be 1 or 2 (found ${shown}).`]]);
  }
  const none = example();
  delete none.tcia;
  assert.equal(run(none).errors[0].message, 'Unsupported format: "tcia" must be 1 or 2 (found nothing).');
});

test('A82: with tcia 1, each use of something new is an E_FORMAT at its path', () => {
  const cases = [
    [(s) => { s.meta.tone = 'comedy'; }, '/meta/tone', '"tone" needs "tcia": 2.'],
    [(s) => { s.characters[1].temperament = 'clumsy'; }, '/characters/1/temperament', '"temperament" needs "tcia": 2.'],
    [(s) => { s.endings[1].scenes[0].beats[0].shot = 'close'; }, '/endings/1/scenes/0/beats/0/shot', '"shot" needs "tcia": 2.'],
    [(s) => { s.scenes[0].beats[1].emotion = 'tender'; }, '/scenes/0/beats/1/emotion', 'Emotion "tender" needs "tcia": 2.'],
    [(s) => { s.scenes[1].cast[0].emotion = 'tender'; }, '/scenes/1/cast/0/emotion', 'Emotion "tender" needs "tcia": 2.'],
    [(s) => { s.scenes[1].beats[1].emotion = 'determined'; }, '/scenes/1/beats/1/emotion', 'Emotion "determined" needs "tcia": 2.'],
    [(s) => { s.decisions[0].options[0].scenes[0].cast[0].emotion = 'embarrassed'; },
      '/decisions/0/options/0/scenes/0/cast/0/emotion', 'Emotion "embarrassed" needs "tcia": 2.'],
  ];
  for (const [mutate, p, message] of cases) {
    const s = formatOne();
    mutate(s);
    const r = run(s);
    assert.deepEqual(r.errors.map((e) => [e.code, e.path, e.message]), [['E_FORMAT', p, message]], p);
    assert.equal(r.stats, null);
  }
});

test('A82: every use is reported, in document order, and the later phases wait', () => {
  const s = formatOne();
  s.meta.tone = 'drama';
  s.characters[0].temperament = 'shy';
  s.scenes[0].cast[0].emotion = 'embarrassed';
  s.scenes[0].beats[0].shot = 'medium';
  s.scenes[0].beats[0].target = 'nobody'; // an E_REF that only shows once the format is fixed
  const r = run(s);
  assert.deepEqual(r.errors.map((e) => e.path), [
    '/meta/tone', '/characters/0/temperament', '/scenes/0/cast/0/emotion', '/scenes/0/beats/0/shot',
  ]);
  assert.ok(r.errors.every((e) => e.code === 'E_FORMAT'));
  s.tcia = 2;
  assert.deepEqual(run(s).errors.map((e) => e.code), ['E_REF']);
});

test('A82: the six emotions of format 1 stay valid in format 1', () => {
  const s = formatOne();
  ['happy', 'sad', 'angry', 'surprised', 'scared', 'neutral'].forEach((emotion, i) => {
    s.scenes[0].beats.push({ actor: 'rocky', emotion, intensity: (i % 3) + 1 });
  });
  assert.deepEqual(run(s).errors, []);
});

test('A84: format 1 scripts give the same statistics as the 0.1 validator', () => {
  assert.ok(Object.keys(STATS_0_1).length >= 7);
  for (const [rel, expected] of Object.entries(STATS_0_1)) {
    const script = readJson(path.join(ROOT, rel));
    assert.equal(script.tcia, 1, rel);
    const r = run(script);
    assert.deepEqual(r.errors, [], rel);
    assert.deepEqual(r.warnings, [], rel);
    assert.deepEqual(r.stats, expected, rel);
  }
});

test('A84: the contract example as it was in the 0.1 gives the D9 figures', () => {
  const r = run(formatOne());
  assert.equal(r.ok, true);
  assert.deepEqual(r.stats.outcomes.map((o) => [o.ending, o.seconds]), [
    ['legend', 22.815], ['brave', 22.855], ['brave', 16.855], ['buddies', 20.785],
  ]);
  assert.deepEqual(STATS_0_1['tests/validator/fixtures/good/contract-example-format-1.tcia.json'], r.stats);
});

test('D1: tone, temperament and shot do not change any duration', () => {
  const base = run(example()).stats;
  for (const tone of Object.keys(catalog.tones)) {
    const s = example();
    s.meta.tone = tone;
    const temperaments = Object.keys(catalog.temperaments);
    s.characters.forEach((c, i) => { c.temperament = temperaments[(i + tone.length) % temperaments.length]; });
    const shots = Object.keys(catalog.shots);
    let k = 0;
    const scenes = [...s.scenes, ...s.decisions.flatMap((d) => d.options.flatMap((o) => o.scenes || [])), ...s.endings.flatMap((e) => e.scenes)];
    for (const scene of scenes) {
      scene.beats.forEach((b) => { if (!b.together) b.shot = shots[k++ % shots.length]; else delete b.shot; });
    }
    const r = run(s);
    assert.deepEqual(r.errors, [], tone);
    assert.deepEqual(r.stats, base, tone);
  }
  // Format 2 example and format 1 example: same seconds.
  assert.deepEqual(run(formatOne()).stats.outcomes, base.outcomes);
});
