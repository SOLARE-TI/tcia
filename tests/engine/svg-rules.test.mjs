import test from 'node:test';
import assert from 'node:assert/strict';
import { prepare, createPlayer } from '../../engine/src/core.mjs';
import { buildSceneView } from '../../engine/src/draw/scene.mjs';
import { CEL_SHADE, CEL_WIDTH, CURVE_TENSION, withCelShade, mix } from '../../engine/src/draw/svg.mjs';
import { loadCatalog, allScripts, combos, playPath } from './helpers/load.mjs';
import { drawAll } from './helpers/drawn.mjs';
import { checkTree, checkUpdates, checkSeams, checkCurves, shadeProblems, limbProblems, indexKeys, applyIndexed, walk, MAX_PART_FILLS } from './helpers/svgcheck.mjs';
import { jointProblems, charactersIn } from './helpers/joints.mjs';

const catalog = loadCatalog();
// every registry drawing, drawn once for the tests of this file
let drawn = null;
const all = () => drawn || (drawn = drawAll(catalog));

test('A34: registry drawings use only the D13.2 elements, colours and rules', () => {
  const errs = [];
  for (const d of all()) errs.push(...checkTree(d.tree, d.id));
  assert.deepEqual(errs.slice(0, 20), []);
});

test('A34: frames of every path (each 1/15 s) follow the same rules', () => {
  for (const s of allScripts()) {
    const story = prepare(s.script, catalog);
    const views = {};
    const errs = [];
    for (const picks of combos(story)) {
      playPath(createPlayer, story, picks, 1 / 15, (f) => {
        let v = views[f.sceneId];
        if (!v) {
          v = buildSceneView(story, f.sceneId);
          v.index = indexKeys(v.tree);
          views[f.sceneId] = v;
          errs.push(...checkTree(v.tree, s.name + ':' + f.sceneId));
        }
        const u = v.update(f);
        errs.push(...checkUpdates(u, s.name + ':' + f.sceneId + '@' + f.t.toFixed(2)));
        applyIndexed(v.index, u);
      });
    }
    for (const v of Object.values(views)) errs.push(...checkTree(v.tree, s.name + ':' + v.sceneId + ':after'));
    assert.deepEqual(errs.slice(0, 20), [], s.name);
  }
});

test('A73: round joins and caps on every stroke, every flat shade over its silhouette', (t) => {
  const errs = [];
  let shades = 0;
  for (const d of all()) {
    const r = checkSeams(d.tree, d.id);
    shades += r.shades;
    errs.push(...r.errs);
  }
  t.diagnostic('CEL_SHADE = ' + CEL_SHADE + '; shades checked: ' + shades);
  if (CEL_SHADE > 0) assert.ok(shades > 100);
  assert.deepEqual(errs.slice(0, 20), []);
});

test('A86: no polygon or polyline; silhouettes are paths, with curves in characters, faces, items, effects, balloons and pieces', () => {
  const errs = [];
  for (const d of all()) if (d.tree) errs.push(...checkCurves(d.tree, d.id));
  // every scene of the scripts, built and after a few frames (limbs, tails and balloons written)
  for (const s of allScripts()) {
    const story = prepare(s.script, catalog);
    const views = {};
    playPath(createPlayer, story, combos(story)[0], 1 / 4, (f) => {
      let v = views[f.sceneId];
      if (!v) { v = buildSceneView(story, f.sceneId); v.index = indexKeys(v.tree); views[f.sceneId] = v; errs.push(...checkCurves(v.tree, s.name + ':' + f.sceneId)); }
      applyIndexed(v.index, v.update(f));
    });
    for (const v of Object.values(views)) errs.push(...checkCurves(v.tree, s.name + ':' + v.sceneId + ':after'));
  }
  assert.deepEqual(errs.slice(0, 20), []);
});

test('A87: one flat shade per part, CEL_SHADE and CEL_WIDTH printed; the shade mixes base and shade tones and falls away from the light', (t) => {
  t.diagnostic('CEL_SHADE = ' + CEL_SHADE + ' (0 = one fill per part; engine/src/draw/svg.mjs)');
  t.diagnostic('CEL_WIDTH = ' + CEL_WIDTH + ' (widest shade, share of the larger side of its part)');
  t.diagnostic('CURVE_TENSION = ' + CURVE_TENSION + ' (0.5 = Catmull-Rom)');
  assert.ok(CEL_SHADE >= 0 && CEL_SHADE <= 1);
  assert.ok(CEL_WIDTH > 0 && CEL_WIDTH < 0.5);
  assert.equal(MAX_PART_FILLS, 2);
  const errs = [];
  let n = 0;
  for (const d of all()) {
    if (!d.tree) continue;
    const r = shadeProblems(d.tree, d.id);
    n += r.n;
    errs.push(...r.errs);
    // no gradients, filters or clips anywhere
    walk(d.tree, (nd) => { if (/Gradient|filter|clipPath|mask|pattern/.test(nd.tag)) errs.push(d.id + ': <' + nd.tag + '>'); });
  }
  t.diagnostic('shades checked against their part: ' + n);
  assert.ok(n > 300);
  assert.deepEqual(errs.slice(0, 20), []);
});

test('A87: drawn with withCelShade(0), no shade is drawn and every part made of silhouettes has one fill', () => {
  const flat = withCelShade(0, () => drawAll(catalog));
  const errs = [];
  for (const d of flat) {
    if (!d.tree) continue;
    walk(d.tree, (nd) => {
      if (nd.shade) errs.push(d.id + ': a shade drawn with CEL_SHADE 0');
      if (nd.tag !== 'g' || nd.attrs['data-part'] === undefined) return;
      const sil = nd.children.filter((c) => c && c.silhouette);
      if (!sil.length) return;
      const fills = new Set(nd.children.filter((c) => c && typeof c === 'object' && c.tag !== 'g' && c.attrs.fill && c.attrs.fill !== 'none').map((c) => c.attrs.fill.toUpperCase()));
      const tones = new Set(sil.map((c) => c.attrs.fill.toUpperCase()));
      if (fills.size !== tones.size) errs.push(d.id + ': part "' + nd.attrs['data-part'] + '" has ' + fills.size + ' fills for ' + tones.size + ' tone(s)');
    });
  }
  assert.deepEqual(errs.slice(0, 20), []);
  // and the shade tone, with the palette
  for (const group of Object.values(catalog.palettes)) for (const e of Object.values(group)) if (Array.isArray(e.tones) && e.tones.length === 3) assert.equal(mix(e.tones[1], e.tones[2], CEL_SHADE).length, 7);
});

test('A88: every limb is one tapered closed outline per frame, bent in a curve (no turn over 40° but at its tips)', (t) => {
  const errs = [];
  let n = 0;
  const check = (tree, where) => walk(tree, (nd) => {
    if (nd.tag !== 'path' || nd.attrs['data-limb'] === undefined || !nd.attrs['data-bones']) return;
    n++;
    errs.push(...limbProblems(nd.attrs.d, nd.attrs['data-bones'], where + ' ' + nd.attrs['data-limb']));
  });
  for (const d of all()) if (d.tree && d.id.startsWith('actions.')) check(d.tree, d.id);
  for (const s of allScripts().filter((x) => !x.name.startsWith('fixtures/'))) {
    const story = prepare(s.script, catalog);
    const views = {};
    playPath(createPlayer, story, combos(story)[0], 1 / 15, (f) => {
      let v = views[f.sceneId];
      if (!v) { v = buildSceneView(story, f.sceneId); v.index = indexKeys(v.tree); views[f.sceneId] = v; }
      applyIndexed(v.index, v.update(f));
      if (Math.round(f.t * 15) % 3 === 0) check(v.tree, s.name + ' ' + f.sceneId + '@' + f.t.toFixed(2));
    });
  }
  t.diagnostic('limb outlines checked: ' + n);
  assert.ok(n > 1000);
  assert.deepEqual(errs.slice(0, 20), []);
});

test('A73: the two parts of every declared joint are written with the same numbers (A33 drawings and frames each 1/15 s)', (t) => {
  const errs = [];
  let n = 0;
  for (const d of all()) {
    for (const c of charactersIn(d.tree)) { n++; errs.push(...jointProblems(c.rig, c.ver, c.pre, null, d.id + ' ' + c.pre)); }
  }
  for (const s of allScripts().filter((x) => !x.name.startsWith('fixtures/'))) {
    const story = prepare(s.script, catalog);
    const views = {};
    playPath(createPlayer, story, combos(story)[0], 1 / 15, (f) => {
      let v = views[f.sceneId];
      if (!v) { v = buildSceneView(story, f.sceneId); v.index = indexKeys(v.tree); v.chars = charactersIn(v.tree); views[f.sceneId] = v; }
      applyIndexed(v.index, v.update(f));
      for (const c of v.chars) {
        if (c.ver.attrs.display === 'none') continue;
        n++;
        errs.push(...jointProblems(c.rig, c.ver, c.pre, null, s.name + ' ' + f.sceneId + '@' + f.t.toFixed(2) + ' ' + c.pre));
      }
    });
  }
  t.diagnostic('character drawings checked: ' + n);
  assert.deepEqual(errs.slice(0, 20), []);
});
