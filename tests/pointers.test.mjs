// Notes made from a marked passage: saved at once, explained by the Mentor right after, never lost and never a way around a test.
// Claude is a stand-in here: a local server that writes the explanation each test wants.
import { test, before, after, beforeEach } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const state = tmpDir('forge-notes-');
process.env.FORGE_STATE_DIR = state;
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';
const C = await import('../server/config.js');
const P = await import('../server/progress.js');
const N = await import('../server/pointers.js');
const CMD = await import('../server/command.js');
const I = await import('../server/insights.js');

const FILE = path.join(state, 'pointers.json');
const asked = []; let fail = null; let answer = {}; let server; let running = 0; let most = 0;
before(async () => {
  server = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      const j = JSON.parse(body); const text = [j.messages[0].content].flat().map((b) => b.text || b).join('');
      asked.push({ card: JSON.parse(text.slice(text.indexOf('{'))), system: JSON.stringify(j.system) });
      running += 1; most = Math.max(most, running); await new Promise((r) => setTimeout(r, 15)); running -= 1;
      if (fail) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: fail } })); return; }
      const out = { title: 'Set or object', key: 'A Set holds values, an object maps names to values.', works: 'It works like this.', example: '```js\nconst o = {};\n```', lang: 'javascript', why: 'You will need it when you group things.', ...answer };
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'msg_0', type: 'message', role: 'assistant', model: j.model, stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: JSON.stringify(out) }], usage: { input_tokens: 10, output_tokens: 5 } }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  C.writeSecrets({ anthropicApiKey: 'sk-test' });
  C.patchConfig({ ai: { provider: 'anthropic-api' }, repo: path.join(state, 'none') });
});
after(() => server.close());
beforeEach(() => { fs.rmSync(FILE, { force: true }); fs.rmSync(`${FILE}.bak`, { force: true }); const p = P.load(); p.days = {}; asked.length = 0; fail = null; answer = {}; most = 0; N.onChange(() => {}); });

const SET = { quote: 'A Set can never look like that', before: 'The expected answer is an object.', after: 'so start with {}', page: '/learn', day: 2, lesson: 'react', title: 'ignored, the lesson has a name' };
const settled = async (id) => { for (let i = 0; i < 300; i++) { const p = N.one(id); if (p.status !== 'writing') return p; await new Promise((r) => setTimeout(r, 10)); } throw new Error('still writing'); };

test('a passage is saved at once and explained right after, with what was around it and the learner\u2019s own words', async () => {
  const told = []; N.onChange((e) => told.push(e));
  const r = N.add({ ...SET, mine: 'I keep mixing these two up' });
  assert.deepEqual(Object.keys(r).sort(), ['day', 'id', 'page', 'status'], 'the answer carries no explanation: it is also sent at the door');
  assert.equal(N.one(r.id).quote, SET.quote, 'on the disk before Claude is even asked');
  const p = await settled(r.id);
  assert.equal(p.status, 'ready'); assert.equal(p.explain.title, 'Set or object'); assert.equal(p.explain.example, 'const o = {};', 'without code fences');
  assert.match(p.link, /^\/learn\?day=2#lesson-react$/); assert.notEqual(p.title, SET.title); assert.equal(p.track, 'react');
  const { card } = asked[0];
  assert.equal(card.passage, SET.quote); assert.equal(card.before, SET.before); assert.equal(card.their_own_words, 'I keep mixing these two up'); assert.match(card.where, /day 2/); assert.equal(card.round_open, undefined);
  assert.deepEqual(told.map((e) => e.status), ['writing', 'ready']); assert.ok(told.every((e) => Object.keys(e).length === 2), 'events say that something changed, not what');
});

test('Learn and Build are one page: what was marked next to the code also stands in the lesson', async () => {
  const a = N.add({ ...SET, page: '/build' }); const b = N.add({ ...SET, page: '/build', quote: 'Create the function', lesson: null, title: 'The mission' }); await settled(a.id); await settled(b.id);
  for (const path of ['/learn', '/build']) assert.equal(N.list({ path, day: 2 }).length, 2, path);
  assert.equal(N.list({ path: '/assess', day: 2 }).length, 0); assert.equal(N.list({ path: '/learn', day: 3 }).length, 0);
  assert.equal(N.one(a.id).link, '/learn?day=2#lesson-react', 'a passage of a lesson opens in the lesson'); assert.equal(N.one(b.id).link, '/build?day=2');
});

test('the same passage twice is one note; new words for it are added and explained again', async () => {
  const a = N.add(SET); await settled(a.id);
  const b = N.add({ ...SET, quote: ' A Set can   never\nlook like that ' }); assert.equal(b.id, a.id); assert.equal(b.twin, true); assert.equal(asked.length, 1, 'nothing to write again');
  N.add({ ...SET, mine: 'because of groupBy' }); const p = await settled(a.id);
  assert.equal(p.mine, 'because of groupBy'); assert.equal(asked.length, 2); assert.equal(N.list().length, 1);
  N.add({ ...SET, day: 3 }); N.add({ ...SET, before: 'somewhere else on the same page entirely' }); assert.equal(N.list().length, 3, 'the same words on another day or in another place are another note');
});

test('without Claude nothing is lost: the note waits, says why, and is explained later by itself', async () => {
  fail = 'your credit balance is too low'; const r = N.add(SET); let p = await settled(r.id);
  assert.equal(p.status, 'waiting'); assert.match(p.trouble, /limit is used up/); assert.equal(p.explain, null);
  fail = null; assert.equal(N.catchUp(), 1); await new Promise((ok) => setTimeout(ok, 5)); for (let i = 0; i < 200 && N.one(r.id).status !== 'ready'; i++) await new Promise((ok) => setTimeout(ok, 10));
  p = N.one(r.id); assert.equal(p.status, 'ready'); assert.equal(p.trouble, null); assert.equal(N.catchUp(), 0);
  // explaining again fails: the explanation that is there stays
  fail = 'something broke'; N.explain(r.id, { note: 'and Map?' }); p = await settled(r.id);
  assert.equal(p.status, 'ready'); assert.equal(p.explain.title, 'Set or object'); assert.match(p.trouble, /something broke/);
});

test('a fault that stays is not asked about for ever; one left open by a restart is picked up', async () => {
  fail = 'broken'; const r = N.add(SET); await settled(r.id);
  const tries = () => JSON.parse(fs.readFileSync(FILE, 'utf8'))[0].tries;
  assert.equal(N.catchUp(), 1); await null; await null; assert.equal(N.catchUp(), 0, 'the one being written right now is not asked for a second time');
  for (let i = 0; i < 8; i++) { for (let k = 0; k < 200 && tries() === i + 1 && i < 3; k++) await new Promise((ok) => setTimeout(ok, 20)); N.catchUp(); }
  assert.equal(tries(), 4); assert.equal(asked.length, 4); fail = null;
  const all = JSON.parse(fs.readFileSync(FILE, 'utf8')); all[0].status = 'writing'; all[0].tries = 0; fs.writeFileSync(FILE, JSON.stringify(all)); // as a power cut leaves it
  assert.equal(N.catchUp(), 1); assert.equal((await settled(r.id)).status, 'ready');
});

test('"explain again" takes the learner\u2019s question and the explanation that did not help', async () => {
  const r = N.add(SET); await settled(r.id); answer = { title: 'Another way' };
  N.explain(r.id, { note: 'What about Map?' }); const p = await settled(r.id);
  assert.equal(p.explain.title, 'Another way'); assert.equal(asked[1].card.what_they_want_now, 'What about Map?'); assert.equal(asked[1].card.your_last_explanation.title, 'Set or object');
});

test('during a round the Mentor is told not to give the answer away; afterwards it is free to', async () => {
  P.roundRec(2, 'easy').pending = { id: 'x', level: 'easy', startedAt: new Date().toISOString(), questions: [] };
  const r = N.add({ ...SET, page: '/assess', lesson: null, title: 'Qualify for day 3' }); let p = await settled(r.id);
  assert.equal(asked[0].card.round_open, true); assert.equal(asked[0].card.questions_they_missed_that_day, undefined); assert.match(asked[0].system, /do not hint at the answer/); assert.equal(p.open, true); assert.equal(p.link, '/assess?day=2');
  P.roundRec(2, 'easy').pending = null; N.explain(r.id); p = await settled(r.id);
  assert.equal(asked[1].card.round_open, undefined); assert.equal(p.open, false);
});

test('questions missed that day are the evidence for "why", only those of the same track', async () => {
  P.roundRec(2, 'medium').attempts.push({ id: 'a', submittedAt: new Date().toISOString(), results: [{ qid: 'd02-m4', correct: false, given: '["py":2]' }, { qid: 'd02-m1', correct: false, given: 'x' }, { qid: 'd02-m2', correct: true, given: 'y' }] });
  const r = N.add(SET); await settled(r.id); const q = asked[0].card.questions_they_missed_that_day;
  assert.equal(q.length, 1); assert.equal(q[0].they_answered, '["py":2]');
});

test('marking many things starts one explanation at a time', async () => {
  const ids = Array.from({ length: 5 }, (_, i) => N.add({ ...SET, quote: `passage number ${i}` }).id); for (const id of ids) assert.equal((await settled(id)).status, 'ready');
  assert.equal(most, 1); assert.equal(asked.length, 5);
});

test('own words, "I know this", remove and undo; a note that is gone is not explained', async () => {
  const r = N.add(SET); await settled(r.id);
  assert.equal(N.edit(r.id, { mine: 'a label on a box' }).mine, 'a label on a box'); assert.ok(N.edit(r.id, { known: true }).known); assert.equal(N.edit(r.id, { known: false }).known, null);
  assert.deepEqual(N.edit(r.id, { gone: true }), { id: r.id, gone: true }); assert.equal(N.list().length, 0); assert.throws(() => N.one(r.id), { status: 404 }); assert.throws(() => N.explain(r.id), { status: 404 });
  assert.equal(N.edit(r.id, { gone: false }).id, r.id); assert.equal(N.list().length, 1);
  assert.throws(() => N.edit('nope', {}), { status: 404 });
});

test('each page gets its own passages; odd input is refused or made harmless', async () => {
  N.add(SET); N.add({ ...SET, quote: 'from the chat', chat: true }); N.add({ ...SET, page: '/resume?line=B2', quote: 'my story' }); N.add({ ...SET, page: 'https://evil.example/x', quote: 'elsewhere', lesson: '../../x' });
  assert.deepEqual(N.list({ path: '/learn', day: '2' }).map((p) => p.quote), [SET.quote], 'an answer of the Mentor is not searched for in the lesson'); assert.equal(N.list({ path: '/learn', day: 3 }).length, 0); assert.equal(N.list({ path: '/resume', day: 9 }).length, 1);
  const odd = N.list().find((p) => p.quote === 'elsewhere'); assert.equal(odd.link, '/'); assert.equal(odd.lesson, null);
  for (const quote of ['', ' \n ', 'x', undefined, null]) assert.throws(() => N.add({ ...SET, quote }), { status: 400 });
  assert.ok(N.one(N.add({ ...SET, quote: 'y'.repeat(9000) }).id).quote.length <= 3001);
  await new Promise((ok) => setTimeout(ok, 200));
});

test('the Mentor sees what was marked, and "add this to my notes" works in the bar', () => {
  N.add({ ...SET, mine: 'why?' }); const [m] = I.insights().marked; assert.equal(m.passage, SET.quote); assert.equal(m.their_words, 'why?'); assert.equal(m.knows_it_now, false);
  const vm = { total: 84, currentDay: 2, tonight: {}, today: {}, schedule: {} }; const say = (t, marked = 'x y z') => CMD.instant(t, vm, { marked });
  for (const t of ['add this to my notes', 'Save this', 'keep it', 'note this down', 'please put that into my notes']) assert.equal(say(t)?.ui[0]?.action, 'keep', t);
  assert.match(say('add this to my notes', '').reply, /Select the text/); assert.equal(say('save my work')?.run, 'sync');
  for (const t of ['notes', 'open my notes', 'show me my notebook']) assert.equal(say(t)?.ui[0]?.to, '/notes', t);
  for (const t of ['add a test for this', 'keep going with this lesson', 'note that i was ill yesterday']) assert.equal(say(t), null, t);
});
