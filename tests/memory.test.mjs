// Memory: every doubt brought to the Mentor becomes a card once, with where it came up; nothing that was asked gets lost, and a question of
// an open round is not answered by it. Claude is a stand-in here: a local server that gives the answer each test wants.
import { test, before, after, beforeEach } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';

const state = tmpDir('forge-memory-');
process.env.FORGE_STATE_DIR = state;
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';
const C = await import('../server/config.js');
const P = await import('../server/progress.js');
const M = await import('../server/memory.js');
const CMD = await import('../server/command.js');
const I = await import('../server/insights.js');
const { appendJSONL } = await import('../server/store.js');

const FILE = path.join(state, 'memory.json'); const LOG = path.join(state, 'chat', 'log.jsonl');
const asked = []; let fail = null; let answer = () => ({}); let server; let hold = null;
before(async () => {
  server = http.createServer((req, res) => {
    let body = ''; req.on('data', (d) => { body += d; });
    req.on('end', async () => {
      const j = JSON.parse(body); const text = [j.messages[0].content].flat().map((b) => b.text || b).join('');
      const got = JSON.parse(text.slice(text.indexOf('{'))); asked.push(got); if (hold) await hold;
      if (fail) { res.writeHead(400, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'invalid_request_error', message: fail } })); return; }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: 'msg_0', type: 'message', role: 'assistant', model: j.model, stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text: JSON.stringify(answer(got)) }], usage: { input_tokens: 10, output_tokens: 5 } }));
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
  C.writeSecrets({ anthropicApiKey: 'sk-test' });
  C.patchConfig({ ai: { provider: 'anthropic-api' }, repo: path.join(state, 'none') });
});
after(() => server.close());
let n = 0;
beforeEach(() => { for (const f of [FILE, `${FILE}.bak`, LOG]) fs.rmSync(f, { force: true }); P.load().days = {}; asked.length = 0; fail = null; hold = null; answer = (g) => (g.card ? CARD : { cards: [{ same_as: '', messages: g.messages.map((m) => m.number), ...CARD }], other: [], pattern: '' }); M.onChange(() => {}); });

const CARD = { title: 'Set or object', asked: 'You asked why a Set does not work here.', unclear: 'That a Set has no keys.', solved: 'You used an object.', settled: true, remember: 'A Set holds values, an object maps names to values.', hook: 'A bag or a cupboard with labels.', example: '```js\nconst o = {};\n```', lang: 'javascript' };
const REACT = { page: '/learn', day: 2, title: 'x', lesson: 'JavaScript arrays & objects' };
/** A question in the chat log with its answer. ago: minutes. */
function ask(text, { ago = 60, reply = `About ${text}`, seen = REACT, about, source = 'user', end = true } = {}) {
  const id = `q${n += 1}`; const at = (s) => new Date(Date.now() - ago * 60000 + s * 1000).toISOString();
  appendJSONL(LOG, { at: at(0), role: 'user', source, text, about, seen, id });
  if (reply) appendJSONL(LOG, { at: at(1), role: 'assistant', text: reply, turn: id });
  if (end) appendJSONL(LOG, { at: at(2), role: 'result', turn: id });
  return id;
}
const settled = async () => { for (let i = 0; i < 400; i++) { const o = M.overview(); if (!o.reading && o.topics.every((t) => t.status !== 'writing')) return o; await new Promise((r) => setTimeout(r, 10)); } throw new Error('still reading'); };
const read = () => { M.readNow(); return settled(); };

test('a conversation becomes one card: where it was, what was unclear, how it was solved, how to remember it', async () => {
  const told = []; M.onChange((e) => told.push(e));
  ask('why not a Set', { about: 'new Set()' }); ask('and now?'); ask('nightly review', { source: 'job' }); appendJSONL(LOG, { at: new Date().toISOString(), role: 'user', source: 'user', text: 'open plan', instant: true });
  const o = await read(); const [t] = o.topics;
  assert.equal(o.topics.length, 1); assert.equal(o.asked, 2, 'orders and scheduled jobs are not questions'); assert.equal(o.waiting, 0); assert.equal(asked.length, 1);
  assert.equal(t.where, 'Day 2, Learn, JavaScript arrays & objects'); assert.equal(t.link, '/learn?day=2#lesson-react'); assert.equal(t.track, 'react'); assert.equal(t.questions, 2);
  assert.equal(t.card.example, 'const o = {};', 'without code fences');
  const [m] = asked[0].messages; assert.equal(m.they_wrote, 'why not a Set'); assert.equal(m.selected_text, 'new Set()'); assert.equal(m.you_answered, 'About why not a Set'); assert.equal(m.round_open, undefined);
  assert.deepEqual(M.talk(t.id).talk.map((x) => [x.text, x.answer]), [['why not a Set', 'About why not a Set'], ['and now?', 'About and now?']]);
  assert.ok(told.length >= 2 && told.every((e) => !Object.keys(e).length), 'events say that something changed, not what');
  M.readNow(); await settled(); assert.equal(asked.length, 1, 'nothing new, so Claude is not asked');
});

test('answers find their question, also in logs from before the turn was kept and when two were asked at once', () => {
  const a = ask('first', { reply: '', end: false }); const b = ask('second', { reply: '', end: false });
  for (const [turn, text] of [[a, 'one'], [b, 'two']]) { appendJSONL(LOG, { at: new Date().toISOString(), role: 'assistant', text, turn }); appendJSONL(LOG, { at: new Date().toISOString(), role: 'result', turn }); }
  appendJSONL(LOG, { at: new Date().toISOString(), role: 'user', source: 'user', text: 'old', id: 'old' }); appendJSONL(LOG, { at: new Date().toISOString(), role: 'assistant', text: 'three' }); appendJSONL(LOG, { at: new Date().toISOString(), role: 'result' });
  answer = (g) => ({ cards: [{ same_as: '', messages: [1, 2, 3], ...CARD }], other: [], pattern: '' });
  return read().then((o) => { assert.deepEqual(M.talk(o.topics[0].id).talk.map((x) => x.answer), ['one', 'two', 'three']); assert.equal(asked[0].messages[2].where, 'The Mentor bar'); });
});

test('the same doubt again: one card, not known any more, and written again with both conversations', async () => {
  ask('why not a Set', { ago: 3 * 1440 }); let o = await read(); const { id } = o.topics[0]; M.edit(id, { known: true });
  ask('Set again'); answer = (g) => (g.card ? { ...CARD, unclear: 'The second time it was has().' } : { cards: [{ same_as: id, messages: [1], ...CARD }], other: [], pattern: 'You reach for a Set first.' });
  o = await read();
  assert.equal(o.topics.length, 1); assert.equal(o.topics[0].questions, 2); assert.equal(o.topics[0].times, 2); assert.equal(o.topics[0].known, null); assert.equal(o.topics[0].card.unclear, 'The second time it was has().'); assert.equal(o.pattern, 'You reach for a Set first.');
  assert.equal(asked[1].memory[0].id, id); assert.deepEqual(asked[2].messages.map((m) => m.they_wrote), ['why not a Set', 'Set again']);
});

test('nothing they asked gets lost: no doubt, forgotten by the answer, or removed by the learner', async () => {
  ask('hello'); ask('why not a Set'); ask('forgotten');
  answer = () => ({ cards: [{ same_as: 'made-up', messages: [2, 2, 99], ...CARD }, { same_as: '', messages: [], ...CARD }], other: [1], pattern: '' });
  let o = await read(); assert.equal(o.topics.length, 1, 'a card without a message is no card'); assert.equal(o.topics[0].questions, 1);
  assert.deepEqual(o.other.map((x) => x.text).sort(), ['forgotten', 'hello']);
  const { id } = o.topics[0]; assert.deepEqual(M.edit(id, { gone: true }), { id, gone: true }); o = await read(); assert.equal(o.topics.length, 0); assert.equal(asked.length, 1, 'a removed card is not read again');
  assert.throws(() => M.one(id), /not in your memory/); M.edit(id, { gone: false, mine: 'bag!' }); assert.equal(M.one(id).mine, 'bag!'); assert.throws(() => M.edit('nope', {}), /not in your memory/);
});

test('without Claude nothing is lost: it waits, says why, and goes on by itself', async () => {
  ask('why not a Set'); fail = 'your credit balance is too low'; let o = await read();
  assert.equal(o.topics.length, 0); assert.equal(o.waiting, 1); assert.match(o.trouble, /limit is used up/);
  fail = null; assert.equal(M.catchUp(), 1); o = await settled(); assert.equal(o.topics.length, 1); assert.equal(o.trouble, null);
  fail = 'something broke'; M.explain(o.topics[0].id, { note: 'and Map?' }); o = await settled(); assert.equal(asked.at(-1).what_they_want_now, 'and Map?');
  assert.equal(o.topics[0].card.title, CARD.title, 'the card that is there stays'); assert.match(o.topics[0].trouble, /something broke/);
  fail = null; assert.equal(M.catchUp(), 1); o = await settled(); assert.equal(o.topics[0].trouble, null); assert.equal(M.catchUp(), 0);
  ask('broken'); fail = 'something broke'; for (let i = 0; i < 4; i++) { assert.equal(M.catchUp(), 1); await settled(); } assert.equal(M.catchUp(), 0, 'it does not try for ever'); fail = null; o = await read(); assert.equal(o.waiting, 0);
});

test('a conversation that is still going on is left alone; a question that a restart cut off is not', async () => {
  ask('just now', { ago: 1 }); assert.equal(M.catchUp(), 0); assert.equal(M.overview().waiting, 1);
  fs.rmSync(LOG); ask('being answered', { ago: 2, end: false }); assert.equal(M.overview().waiting, 0); await read(); assert.equal(asked.length, 0);
  fs.rmSync(LOG); ask('cut off', { ago: 90, reply: '', end: false }); assert.equal(M.catchUp(), 1); const o = await settled(); assert.equal(o.topics.length, 1); assert.match(asked[0].messages[0].you_answered, /cut off/);
});

test('a long history is read in parts, one after the other, and what comes in meanwhile is not lost', async () => {
  for (let i = 0; i < 27; i++) ask(`question ${i}`, { ago: 500 - i }); let go; hold = new Promise((r) => { go = r; });
  M.readNow(); assert.equal(M.overview().reading, true); M.readNow(); ask('meanwhile', { ago: 100 }); go(); const o = await settled();
  assert.deepEqual(asked.map((a) => a.messages.length), [12, 12, 4]); assert.equal(o.topics.reduce((s, t) => s + t.questions, 0), 28); assert.equal(asked[1].memory.length, 1);
});

test('a question of an open round: the card may not give the answer away', async () => {
  P.load().days['2'] = { rounds: { hard: { attempts: [], pending: { id: 'x' } } } };
  ask('is this right?', { seen: { page: '/assess?day=2', day: 2, title: 'Round' } }); const o = await read();
  assert.equal(asked[0].messages[0].round_open, true); assert.equal(o.topics[0].open, true); assert.equal(o.topics[0].link, '/assess?day=2');
  P.load().days = {}; M.explain(o.topics[0].id); assert.equal((await settled()).topics[0].open, false);
});

test('left open in the conversation, but the day was finished afterwards: then it is not open any more', async () => {
  ask('the tests fail', { seen: { page: '/build', day: 2, title: 'Skill extractor' } }); ask('the lesson', { seen: REACT });
  answer = () => ({ cards: [1, 2].map((m) => ({ same_as: '', messages: [m], ...CARD, title: `Card ${m}`, settled: false })), other: [], pattern: '\\"a\\"' });
  let o = await read(); assert.ok(o.topics.every((t) => t.unsolved && !t.later)); assert.equal(o.pattern, '"a"');
  P.load().days['2'] = { rounds: {}, completedAt: new Date().toISOString() }; o = M.overview();
  const of = (t) => o.topics.find((x) => x.card.title === t); assert.equal(of('Card 1').unsolved, false); assert.ok(of('Card 1').later); assert.equal(of('Card 1').where, 'Day 2, Build, Skill extractor');
  assert.equal(of('Card 2').unsolved, true, 'a finished day does not prove that a question about a lesson was solved'); assert.deepEqual(M.brief().map((x) => x.solved).sort(), [false, true]);
});

test('where a question was asked is taken from the screen, and never a foreign address', () => {
  assert.deepEqual(M.seenAt({ page: '/learn?day=2#lesson-react', title: 'Day two', lesson: 'JavaScript arrays & objects' }), { page: '/learn?day=2', day: 2, title: 'Day two', lesson: 'JavaScript arrays & objects' });
  assert.equal(M.seenAt({ page: 'https://example.com//x' }).page, '/'); assert.equal(M.seenAt().page, '/');
});

test('the Mentor and the nightly review can read it in short, and words open it', async () => {
  ask('why not a Set'); await read(); const [b] = M.brief();
  assert.equal(b.idea, CARD.title); assert.equal(b.remember, CARD.remember); assert.equal(b.knows_it_now, false); assert.deepEqual(I.insights().doubts, M.brief());
  for (const t of ['memory', 'open my memory', 'my doubts', 'what I asked', 'what all i asked']) assert.equal(CMD.instant(t, {})?.ui[0]?.to, '/memory', t);
});
