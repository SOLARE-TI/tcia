// A8-A10: SKILL.md, the READMEs and CLAUDE.md follow D3 and D18.
// A62-A65 (the parts a test can read): the gag rule, the comedy guide,
// the review step and the gag list in the report template.
// A113-A116 (0.2 spec, D9 and D15): the new frontmatter, the tone rule, the
// "Design the cast" and "Review gags and acting" steps, the acting guide, the
// report with tone, temperaments and dramatic moments, the READMEs and CLAUDE.md.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, SKILL, catalog, schema } from '../validator/helpers.mjs';

const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const skillMd = fs.readFileSync(path.join(SKILL, 'SKILL.md'), 'utf8');
const REFERENCES = ['script-format.md', 'catalog-guide.md', 'story-craft.md', 'errors.md', 'report.md', 'comedy-guide.md', 'acting-guide.md'];
const readRef = (f) => fs.readFileSync(path.join(SKILL, 'references', f), 'utf8');

// D15 of the 0.2 spec: the description of D3 with the new wording and three
// more triggers. The apostrophe of "story’s" is U+2019, so the YAML string has
// no single quote inside.
const FRONTMATTER = `---
name: tcia
description: 'TCIA (Taller Creativo IA Animation) turns a story idea into one self-contained .html file: a 2D cartoon animation with smooth curved drawings, characters that act the story’s mood, speech balloons and 2-3 interactive choices that lead to 3-4 endings. Use it when the user asks, in English or Spanish, for an animation, an animated story, an interactive cartoon or a story with choices and endings, e.g. "create an animation", "make an animated story", "animate this story", "interactive story with choices", "lowpoly cartoon", "animated short", "crea una animación", "haz una historia animada", "anima esta historia", "animación con decisiones", "historia interactiva con finales", "caricatura lowpoly", "dibujo animado", "cortometraje animado". Claude writes only a JSON script; a bundled validator checks it and a fixed engine renders it. Desktop browsers only, no audio, real beings only.'
license: MIT
compatibility: Claude Code. Needs Node.js 22 or newer on PATH. The result opens in desktop browsers.
allowed-tools: Bash(node \${CLAUDE_SKILL_DIR}/scripts/*)
---
`;

// Share of common English words among common English + Spanish words.
const EN = new Set(['the', 'and', 'is', 'of', 'to', 'a', 'in', 'it', 'with', 'for', 'or', 'on', 'each', 'when', 'one', 'every', 'never', 'that', 'not', 'are']);
const ES = new Set(['el', 'la', 'los', 'las', 'de', 'que', 'y', 'en', 'un', 'una', 'con', 'por', 'para', 'es', 'del', 'se', 'cada', 'nunca']);
function englishShare(text) {
  const words = text.replace(/```[\s\S]*?```/g, ' ').replace(/`[^`]*`/g, ' ').toLowerCase().split(/[^a-záéíóúñ]+/u);
  const en = words.filter((w) => EN.has(w)).length;
  const es = words.filter((w) => ES.has(w)).length;
  return en / Math.max(1, en + es);
}

function section(markdown, heading) {
  const start = markdown.indexOf(`\n## ${heading}\n`);
  assert.ok(start >= 0, `section "${heading}"`);
  const rest = markdown.slice(start + 1);
  const end = rest.indexOf('\n## ', 1);
  return end < 0 ? rest : rest.slice(0, end);
}

const headings = (markdown) => markdown.split('\n').filter((l) => l.startsWith('## ')).map((l) => l.slice(3).trim());

test('A8, A113: SKILL.md frontmatter is exactly D15 of the 0.2 spec', () => {
  assert.ok(skillMd.startsWith(FRONTMATTER), 'frontmatter differs from D15');
});

test('SKILL.md runs only the two scripts (no node --version, no node -e)', () => {
  const body = skillMd.slice(FRONTMATTER.length);
  const commands = [...body.matchAll(/```[a-z]*\n([\s\S]*?)```/g)].flatMap((m) => m[1].split('\n')).map((l) => l.trim()).filter(Boolean);
  assert.deepEqual(commands, [
    'node ${CLAUDE_SKILL_DIR}/scripts/validate.mjs <file> --json',
    'node ${CLAUDE_SKILL_DIR}/scripts/build.mjs <file> --json',
  ]);
  const start = section(skillMd, 'Before you start');
  assert.match(start, /Only run these two commands/);
  assert.match(start, /check the Node\.js version themselves/);
  assert.doesNotMatch(section(skillMd, 'Workflow'), /node --version|node -e/);
});

test('beats are numbered from 1 for the user', () => {
  assert.match(section(skillMd, 'Workflow'), /counting beats from 1/);
  const report = fs.readFileSync(path.join(SKILL, 'references', 'report.md'), 'utf8');
  assert.match(report, /Number beats from 1/);
  assert.ok(!/beat <n>(?!,)/.test(report), 'every beat placeholder says it counts from 1');
});

test('no hints about where the style comes from; the style is described in own words (D15)', () => {
  const files = ['README.md', 'README.es.md', 'CLAUDE.md'].map(read)
    .concat(skillMd, ...REFERENCES.map(readRef));
  for (const text of files) assert.doesNotMatch(text, /TV series|series de televisi|studio|estudio de animaci/i);
  assert.match(read('README.md'), /flat cartoon with smooth curved outlines and one flat shadow per part/);
  assert.match(read('README.es.md'), /caricatura plana de contornos curvos y suaves, con una sombra plana por parte/);
  assert.match(read('CLAUDE.md'), /No file names an existing work or credits the style to one\./);
  assert.ok(read('CLAUDE.md').includes(
    "flat cartoon with smooth curved outlines, well-joined parts and one flat shadow per part, no gradients, acting that follows the story's tone"));
  for (const rel of ['README.md', 'README.es.md', 'CLAUDE.md']) assert.doesNotMatch(read(rel), /lowpoly|facet/i, rel);
});

test('A8, A113: description length and triggers in both languages', () => {
  const description = /^description: '(.*)'$/m.exec(skillMd)[1];
  assert.ok(description.length <= 1536, `${description.length} characters`);
  assert.ok(!description.includes("'"));
  assert.ok(description.includes('a 2D cartoon animation with smooth curved drawings, characters that act the story’s mood'));
  assert.ok(!description.includes('2D lowpoly cartoon animation'));
  for (const t of ['create an animation', 'make an animated story', 'animate this story', 'interactive story with choices', 'lowpoly cartoon', 'animated short',
    'crea una animación', 'haz una historia animada', 'anima esta historia', 'animación con decisiones', 'historia interactiva con finales', 'caricatura lowpoly',
    'dibujo animado', 'cortometraje animado']) {
    assert.ok(description.includes(`"${t}"`), t);
  }
});

test('A8: SKILL.md is short, in English, with the D3 sections in order', () => {
  assert.ok(skillMd.split('\n').length < 500);
  const body = skillMd.slice(FRONTMATTER.length);
  assert.ok(englishShare(body) > 0.85, 'body in English');
  assert.deepEqual(headings(body), ['What this skill does', 'Hard rules', 'Before you start', 'Inputs', 'Workflow', 'Files to read', 'Report']);
});

test('A8: every path to contract/, references/, scripts/ and assets/ uses ${CLAUDE_SKILL_DIR}', () => {
  // The one sentence that explains where the folders are when the variable is
  // not replaced (chat on claude.ai) is allowed to name `scripts/` on its own.
  const fallback = /^`\$\{CLAUDE_SKILL_DIR\}` is the folder of this SKILL\.md\. If it is not replaced.*$/m;
  assert.match(skillMd, fallback);
  const body = skillMd.slice(FRONTMATTER.length).replace(fallback, '');
  const bad = [];
  const re = /(\S*?)\b(contract|references|scripts|assets)\//g;
  let m;
  while ((m = re.exec(body)) !== null) {
    if (!m[1].endsWith('${CLAUDE_SKILL_DIR}/')) bad.push(m[0]);
  }
  assert.deepEqual(bad, []);
});

test('D3: the exact validate and build commands, and every file to read', () => {
  assert.ok(skillMd.includes('node ${CLAUDE_SKILL_DIR}/scripts/validate.mjs <file> --json'));
  assert.ok(skillMd.includes('node ${CLAUDE_SKILL_DIR}/scripts/build.mjs <file> --json'));
  const files = section(skillMd, 'Files to read');
  for (const f of ['catalog.json', 'script.schema.json', 'example.tcia.json']) assert.ok(files.includes(`\${CLAUDE_SKILL_DIR}/contract/${f}`), f);
  for (const f of REFERENCES) assert.ok(files.includes(`\${CLAUDE_SKILL_DIR}/references/${f}`), f);
});

test('references: the seven files exist and are in English', () => {
  for (const f of REFERENCES) {
    const text = readRef(f);
    if (f === 'report.md') continue; // it carries a Spanish template on purpose
    assert.ok(englishShare(text) > 0.85, `${f} in English`);
  }
});

test('A62, A113: the hard rules carry the tone rule of D9', () => {
  const rules = section(skillMd, 'Hard rules');
  assert.doesNotMatch(rules, /Comedy at all times/);
  assert.match(rules, /Tone follows the story\. Set `meta\.tone` from the request/);
  for (const tone of Object.keys(catalog.tones)) assert.ok(rules.includes(`\`${tone}\``), tone);
  assert.match(rules, /says nothing about tone/);
  assert.match(rules, /If the user asks for a tone, use that one\./);
  assert.match(rules, /With `comedy` and `adventure`, every scene \(main, branch and ending\) has at least one gag/);
  for (const kind of ['physical gag', 'exaggerated reaction', 'joke']) assert.ok(rules.includes(kind), kind);
  assert.match(rules, /With `tender` and `drama`, no gag is required/);
  assert.match(rules, /never cruel, dark or a punishment/);
  assert.match(rules, /Horror becomes `drama`/);
});

test('A63: short funny balloons, funny bad endings, family humor, no real violence', () => {
  const rules = section(skillMd, 'Hard rules');
  const guide = fs.readFileSync(path.join(SKILL, 'references', 'comedy-guide.md'), 'utf8');
  for (const text of [rules, guide]) {
    assert.match(text, /`comedy`/);
    assert.match(text, /`adventure`/);
    assert.match(text, /short and funny|Short, funny balloons/);
    assert.match(text, /funny too|Bad endings are funny/);
    assert.match(text, /Family humor/);
    assert.match(text, /[Nn]o real violence/);
  }
});

test('A64: the comedy guide maps gags to existing catalog ids', () => {
  const guide = fs.readFileSync(path.join(SKILL, 'references', 'comedy-guide.md'), 'utf8');
  assert.ok(skillMd.includes('${CLAUDE_SKILL_DIR}/references/comedy-guide.md'));
  assert.ok(englishShare(guide) > 0.85);
  for (const rule of ['Sad and scared are comic too', 'Bad endings are funny', 'Family humor', 'No real violence']) assert.ok(guide.includes(rule), rule);
  const table = section(guide, 'Gag table').split('\n').filter((l) => l.startsWith('|') && !l.startsWith('|---'));
  assert.ok(table.length >= 8, 'a gag table');
  for (const kind of ['(physical)', '(reaction)', '(line']) assert.ok(table.some((r) => r.includes(kind)), kind);
  const known = new Set([
    ...Object.keys(catalog.actions), ...Object.values(catalog.actions).flatMap((a) => Object.keys(a.variants)),
    ...Object.keys(catalog.emotions), ...Object.keys(catalog.effects), ...Object.keys(catalog.faces),
    ...Object.keys(catalog.positions), ...Object.keys(catalog.actions.jump.heights), ...Object.keys(catalog.items),
    ...Object.keys(catalog.kinds), ...Object.keys(catalog.pieces), ...Object.keys(catalog.lights), ...Object.keys(catalog.bases),
    ...Object.keys(catalog.tones), ...Object.keys(catalog.temperaments), ...Object.keys(catalog.shots),
    ...Object.keys(schema.$defs.beat.properties),
  ]);
  const unknown = [];
  for (const row of table.slice(1)) {
    for (const m of row.matchAll(/`([^`]+)`/g)) {
      for (const token of m[1].split(/[ .,]+/)) {
        if (/^\d+$/.test(token) || token === '') continue;
        if (!known.has(token)) unknown.push(token);
      }
    }
  }
  assert.deepEqual(unknown, []);
});

test('A65, A113: the workflow reviews gags and acting before building, and the report lists them', () => {
  const workflow = section(skillMd, 'Workflow');
  assert.doesNotMatch(workflow, /Review the gags\./);
  const review = workflow.indexOf('6. **Review gags and acting.**');
  const build = workflow.indexOf('scripts/build.mjs');
  assert.ok(review > 0 && build > review, 'review before the build step');
  const step = workflow.slice(review, build);
  assert.match(step, /every scene, main, branch and ending/);
  assert.match(step, /with `comedy` or `adventure`, name its gag/);
  assert.match(step, /with `tender` or `drama`, name its dramatic moment/);
  assert.match(step, /every change of emotion has a reason/);
  assert.match(step, /intensity 3 is rare \(with `comedy`, only for the gag; with the other tones, at most one per scene\)/);
  const report = readRef('report.md');
  assert.match(report, /\*\*El gag de cada escena\*\*/);
  assert.match(report, /\*\*The gag of each scene\*\*/);
});

test('A113: the workflow designs the cast after mapping and before composing', () => {
  const workflow = section(skillMd, 'Workflow');
  const steps = [...workflow.matchAll(/^(\d)\. \*\*([^*]+)\*\*/gm)].map((m) => [Number(m[1]), m[2]]);
  assert.deepEqual(steps, [
    [1, 'Gather the inputs.'], [2, 'Map to the catalog.'], [3, 'Design the cast.'], [4, 'Compose and write'],
    [5, 'Validate and fix.'], [6, 'Review gags and acting.'], [7, 'Build.'], [8, 'Report'],
  ]);
  const cast = workflow.slice(workflow.indexOf('3. **Design the cast.**'), workflow.indexOf('4. **Compose and write**'));
  assert.match(cast, /`temperament`/);
  assert.match(cast, /looks/);
  assert.match(cast, /role/);
  assert.match(workflow, /the tone: `meta\.tone`/);
  assert.match(workflow, /`"tcia": 2`/);
});

test('A113: acting-guide.md is in "Files to read" with ${CLAUDE_SKILL_DIR}; SKILL.md stays under 500 lines', () => {
  const files = section(skillMd, 'Files to read');
  assert.ok(files.includes('| `${CLAUDE_SKILL_DIR}/references/acting-guide.md` |'));
  assert.ok(skillMd.split('\n').length < 500);
});

test('A114: the acting guide has the D15 sections and cites only catalog ids', () => {
  const guide = readRef('acting-guide.md');
  assert.ok(englishShare(guide) > 0.85);
  assert.deepEqual(headings(guide), ['Choosing the tone', 'Temperaments', 'Intensities and emotions', 'Emotion arcs', 'Who looks at whom', 'Shots']);
  const tones = section(guide, 'Choosing the tone');
  for (const id of Object.keys(catalog.tones)) assert.ok(tones.includes(`| \`${id}\` |`), `tone ${id}`);
  const temperaments = section(guide, 'Temperaments');
  for (const id of Object.keys(catalog.temperaments)) assert.ok(temperaments.includes(`| \`${id}\` |`), `temperament ${id}`);
  const emotions = section(guide, 'Intensities and emotions');
  for (const n of ['| 1 | Natural', '| 2 | Clear', '| 3 | Caricature']) assert.ok(emotions.includes(n), n);
  for (const [id, emotion] of Object.entries(catalog.emotions)) {
    const row = emotions.split('\n').find((l) => l.startsWith(`| \`${id}\` |`));
    assert.ok(row, `emotion ${id}`);
    const cells = row.split('|').slice(2, 5).map((c) => [...c.matchAll(/`([^`]+)`/g)].map((m) => m[1]));
    for (const level of ['1', '2', '3']) {
      const { face, effects } = emotion.levels[level];
      assert.deepEqual(cells[Number(level) - 1], [face, ...effects], `${id} ${level}`);
    }
  }
  const shots = section(guide, 'Shots');
  for (const [id, shot] of Object.entries(catalog.shots)) assert.ok(shots.includes(`| \`${id}\` | ${shot.scale} |`), `shot ${id}`);
  assert.match(section(guide, 'Who looks at whom'), /on its own/);
  // Every code span outside the JSON block names a catalog id, a script field or catalog.json.
  const known = new Set([
    ...Object.keys(catalog.actions), ...Object.values(catalog.actions).flatMap((a) => Object.keys(a.variants)),
    ...Object.keys(catalog.emotions), ...Object.keys(catalog.effects), ...Object.keys(catalog.faces),
    ...Object.keys(catalog.positions), ...Object.keys(catalog.items), ...Object.keys(catalog.kinds), ...Object.keys(catalog.pieces),
    ...Object.keys(catalog.lights), ...Object.keys(catalog.bases), ...Object.keys(catalog.tones), ...Object.keys(catalog.temperaments),
    ...Object.keys(catalog.shots), ...Object.keys(schema.properties),
    ...Object.values(schema.$defs).flatMap((d) => Object.keys(d.properties || {})),
  ]);
  const unknown = [];
  for (const m of guide.replace(/```[\s\S]*?```/g, ' ').matchAll(/`([^`]+)`/g)) {
    if (m[1] === 'catalog.json') continue;
    for (const token of m[1].split(/[ .,:"]+/)) {
      if (token === '' || /^\d+$/.test(token)) continue;
      if (!known.has(token)) unknown.push(token);
    }
  }
  assert.deepEqual(unknown, []);
  // The JSON example is a valid beat of format 2.
  const beat = JSON.parse(/```json\n([\s\S]*?)\n```/.exec(guide)[1]);
  assert.ok(Object.keys(beat).every((k) => k in schema.$defs.beat.properties));
  assert.ok(catalog.shots[beat.shot] && catalog.emotions[beat.emotion] && catalog.actions[beat.action]);
});

test('A115: the report gives the tone, each temperament and the gag or the dramatic moment by tone', () => {
  const report = readRef('report.md');
  assert.match(report, /The tone \(`meta\.tone`\) and the temperament of each character/);
  assert.match(report, /`comedy` and `adventure`: its gag/);
  assert.match(report, /`tender` and `drama`: its dramatic moment/);
  assert.match(report, /\*\*Tono:\*\* .*\*\*Personajes:\*\* <name> \(<temperament>\)/);
  assert.match(report, /\*\*Tone:\*\* .*\*\*Characters:\*\* <name> \(<temperament>\)/);
  assert.match(report, /\*\*El momento dramático de cada escena\*\*/);
  assert.match(report, /\*\*The dramatic moment of each scene\*\*/);
  assert.match(section(skillMd, 'Report'), /the tone and each character's temperament/);
});

const README_EN = ['What it is', 'Examples', 'Install', 'Use', 'What you can ask for', 'Limits', 'Requirements', 'How it works', 'Contributing', 'License'];
const README_ES = ['Qué es', 'Ejemplos', 'Instalar', 'Usar', 'Qué se puede pedir', 'Límites', 'Requisitos', 'Cómo funciona', 'Contribuir', 'Licencia'];
const INSTALL = [
  '/plugin marketplace add SOLARE-TI/tcia',
  '/plugin install tcia@tcia',
  'claude plugin marketplace add SOLARE-TI/tcia',
  'claude plugin install tcia@tcia',
];

test('A9: both READMEs have the same ## headings in the D18 order and the install commands', () => {
  const en = read('README.md');
  const es = read('README.es.md');
  assert.deepEqual(headings(en), README_EN);
  assert.deepEqual(headings(es), README_ES);
  for (const c of INSTALL) {
    assert.ok(en.split('\n').includes(c), `README.md: ${c}`);
    assert.ok(es.split('\n').includes(c), `README.es.md: ${c}`);
  }
  assert.ok(en.includes('README.es.md') && es.includes('README.md'));
  assert.ok(englishShare(en) > 0.85);
  assert.ok(englishShare(es) < 0.3);
});

test('A116: both READMEs explain tone, temperament and camera, and list the six examples', () => {
  const en = read('README.md');
  const es = read('README.es.md');
  for (const w of ['**Tone**', '**Temperament**', '**Camera**', 'Automatic camera']) assert.ok(en.includes(w), w);
  for (const w of ['**Tono**', '**Temperamento**', '**Cámara**', 'Cámara automática']) assert.ok(es.includes(w), w);
  for (const text of [en, es]) {
    for (const folder of fs.readdirSync(path.join(ROOT, 'examples'), { withFileTypes: true }).filter((d) => d.isDirectory())) {
      assert.ok(text.includes(`| \`${folder.name}\` |`), folder.name);
    }
    assert.doesNotMatch(text, /Fixed side camera|Cámara lateral fija/);
  }
});

test('A10: CLAUDE.md is in English with the D18 table and commands', () => {
  const md = read('CLAUDE.md');
  assert.ok(englishShare(md) > 0.85);
  assert.ok(md.includes("| If you're going to… | Read… |"));
  for (const row of [
    'change how something is drawn or animated',
    'change the validator or its messages',
    'change the builder or the engine placeholder',
    'add an action variant, a piece, a kind or any catalog id',
    'change the script format',
    'edit what the skill tells Claude',
    'add or rebuild an example',
    'run the tests',
    'release a version',
  ]) assert.ok(md.includes(`| ${row} |`), row);
  for (const c of ['npm test', 'npm run test:engine', 'npm run test:validator', 'npm run test:examples', 'npm run test:repo',
    'npm run build:engine', 'npm run check:engine', 'npm run build:examples', 'claude plugin validate .', 'claude --plugin-dir ./plugins/tcia']) {
    assert.ok(md.includes(c), c);
  }
  for (const rule of ['Zero dependencies', 'Node.js 22 or newer', 'The contract does not change without a spec', 'is generated', 'under 500 lines', 'No names of existing works', 'Tests never write inside the repository', 'Tone follows the story']) {
    assert.ok(md.includes(rule), rule);
  }
  assert.doesNotMatch(md, /Comedy at all times/);
  assert.ok(md.includes('specs/shared/2026-12-03/00_actuacion-curvas-camara.md'));
  assert.ok(md.includes('references/acting-guide.md'));
});

test('no file says "inspired by" or "in the style of" a work', () => {
  for (const rel of ['README.md', 'README.es.md', 'CLAUDE.md']) {
    assert.doesNotMatch(read(rel), /inspired by|inspirad[oa] en|al estilo de/i, rel);
  }
  assert.doesNotMatch(skillMd, /inspired by|in the style of/i);
});
