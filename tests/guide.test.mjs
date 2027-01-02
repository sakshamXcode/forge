// The full explanation of every step: written once per day ahead of time, checked against the lesson, written again with their own words.
// Claude is a stand-in here: a local server that gives back what each test wants.
import { test, before, after, beforeEach } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const state = tmpDir('forge-guide-'); process.env.FORGE_STATE_DIR = state; process.env.FORGE_NO_NOTIFY = '1';
const C = await import('../server/config.js'); const P = await import('../server/progress.js'); const G = await import('../server/guide.js'); const { getDay } = await import('../server/curriculum.js');
const day = getDay(1); const COUNT = day.mission.steps.length; const LESSON = day.lessons[0]; const QUOTE = LESSON.body_md.split('\n').find((l) => l.length > 40 && !/^[#|`]/.test(l)).slice(0, 60);
const asked = []; let fail = null; let change = (x) => x; let server;
const step = (i) => ({ what: `You make part ${i}.`, why: 'It comes first.', shows: '```text\nin -> out\n```', moves: [{ do: 'Open the file.', look: 'It is empty.' }, { do: '', look: 'nothing to do' }], lesson: [{ id: LESSON.id, quote: QUOTE, need: 'How it starts' }, { id: LESSON.id, quote: 'This sentence stands in no lesson at all.', need: 'Invented' }, { id: 'no-such-lesson', quote: 'x', need: 'y' }], example: { about: 'Cakes', code: '```python\nprint(1)\n```', lang: 'python' }, hints: ['a', 'b', 'c'], traps: ['t'], done: 'It prints 1.', run: { folder: './backend/', command: 'python -m x' }, file: '../secrets.py', minutes: 900 });
before(async () => {
  server = http.createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => {
    const j = JSON.parse(body); const text = [j.messages[0].content].flat().map((b) => b.text || b).join(''); asked.push(text);
    if (fail) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: fail } })); return; }
    const one = /Write the guide for step/.test(text); const out = change(one ? { ...step(0), what: 'Said in another way.' } : { steps: Array.from({ length: COUNT }, (_, i) => step(i + 1)) });
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: j.model, stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 1, output_tokens: 1 } }));
  }); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  C.writeSecrets({ anthropicApiKey: 'sk-test' }); C.patchConfig({ ai: { provider: 'anthropic-api' }, repo: path.join(state, 'none') });
});
after(() => server.close());
beforeEach(() => { fs.rmSync(path.join(state, 'guides'), { recursive: true, force: true }); asked.length = 0; fail = null; change = (x) => x; G.onChange(() => {}); P.load().days = {}; });
const settled = async (n = 1) => { for (let i = 0; i < 400; i++) { const g = G.view(n); if (g.status !== 'writing' && !g.again.length) return g; await new Promise((r) => setTimeout(r, 10)); } throw new Error('still writing'); };

test('the first look writes the guide once; after that it is only read', async () => {
  const told = []; G.onChange((e) => told.push(e.status)); assert.equal(G.view(1).status, 'writing'); G.view(1); const g = await settled();
  assert.equal(g.status, 'ready'); assert.equal(g.steps.length, COUNT); G.view(1); await new Promise((r) => setTimeout(r, 30)); assert.equal(asked.length, 1); assert.deepEqual(told, ['writing', 'ready']); assert.equal(G.brief(1, 0).what, 'You make part 1.');
});

test('only what fits is kept: passages that stand in the lesson, files inside the project, sensible times', async () => {
  G.view(1); const s = (await settled()).steps[0];
  assert.equal(s.shows, 'in -> out'); assert.equal(s.example.code, 'print(1)'); assert.equal(s.moves.length, 1); assert.deepEqual(s.run, { folder: 'backend', command: 'python -m x' }); assert.equal(s.file, ''); assert.equal(s.minutes, 180);
  assert.deepEqual(s.lesson.map((l) => l.id), [LESSON.id, LESSON.id]); assert.equal(s.lesson[0].quote, QUOTE); assert.equal(s.lesson[1].quote, '', 'an invented passage opens the lesson at its start, not at a wrong place');
});

test('one step is written again with their own words, the others stay', async () => {
  G.view(1); await settled(); const v = G.rewrite(1, { idx: 0, note: 'what is a path object?' }); assert.deepEqual(v.again, [0]); assert.equal(v.status, 'ready', 'the guide can be read meanwhile');
  const g = await settled(); assert.equal(g.steps[0].what, 'Said in another way.'); assert.equal(g.steps[0].note, 'what is a path object?'); assert.equal(g.steps[1].what, 'You make part 2.'); assert.match(asked[1], /what is a path object\?/);
});

test('without Claude the steps still work: the guide waits, says why, and three bad answers end the trying', async () => {
  fail = 'your credit balance is too low'; G.view(1); let g = await new Promise((r) => { G.onChange((e) => e.status !== 'writing' && r(G.view(1))); }); assert.match(g.trouble, /comes by itself/); assert.equal(g.steps.length, 0);
  await new Promise((r) => setTimeout(r, 60)); assert.equal(asked.length, 1, 'it does not try again at once'); fail = null; change = () => ({ steps: [step(1)] }); fs.rmSync(path.join(state, 'guides'), { recursive: true, force: true }); asked.length = 0;
  for (let i = 0; i < 4; i++) { G.view(1); await new Promise((r) => setTimeout(r, 50)); } assert.equal(asked.length, 1, 'looking at the page again and again does not ask Claude again and again');
  const file = path.join(state, 'guides', 'day-01.json'); for (let i = 0; i < 5; i++) { fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(fs.readFileSync(file, 'utf8')), failed: '2026-01-01T00:00:00Z' })); G.view(1); await new Promise((r) => setTimeout(r, 50)); } // ten minutes later
  g = G.view(1); assert.equal(asked.length, 3); assert.equal(g.status, 'waiting'); assert.match(g.trouble, /could not write it/);
  change = (x) => x; G.rewrite(1, {}); assert.equal((await settled()).status, 'ready', 'the button tries again');
});

test('a day that is not open gets no guide, and none is written while tests run without Claude', async () => {
  assert.equal(G.view(40).status, 'none'); assert.equal(asked.length, 0); assert.throws(() => G.rewrite(40, {}), /not open|no mission/);
  process.env.FORGE_NO_CONTENTGEN = '1'; try { assert.equal(G.view(1).status, 'none'); assert.equal(G.catchUp(), 0); } finally { delete process.env.FORGE_NO_CONTENTGEN; } assert.equal(asked.length, 0);
  assert.equal(G.catchUp(), 1, 'tonight\u2019s comes first'); await settled(); assert.equal(G.catchUp(), 2, 'then the next one, ahead of time'); await new Promise((r) => setTimeout(r, 150));
});
