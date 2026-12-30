// The Mentor at the door: when it asks, what it asks, that only right answers open Forge, and that there is always a way in.
import { test, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const state = tmpDir('forge-door-');
process.env.FORGE_STATE_DIR = state;
process.env.FORGE_NO_NOTIFY = '1';
const C = await import('../server/config.js');
const S = await import('../server/schedule.js');
const P = await import('../server/progress.js');
const R = await import('../server/revision.js');
const { getDay } = await import('../server/curriculum.js');
const { findQuestion } = await import('../server/assess.js');
C.patchConfig({ repo: path.join(state, 'none') });

const today = S.programDate();
const ago = (n) => new Date(S.dayStart(S.addDays(today, -n)).getTime() + 3 * 3600_000).toISOString();
/** days: {1: 5} = every round of day 1 was passed 5 days ago */
function history(days, srs = []) {
  const p = P.snapshot();
  p.days = {}; p.srs = srs; p.activity = {};
  for (const [n, d] of Object.entries(days)) for (const l of ['easy', 'medium', 'hard']) Object.assign(P.roundRec(Number(n), l), { passed: true, passedAt: ago(d) });
  P.save();
  fs.rmSync(path.join(state, 'revision.json'), { force: true }); fs.rmSync(path.join(state, 'revision.json.bak'), { force: true });
  C.patchConfig({ revision: { everyDays: 1, questions: 3, lastDays: 0, startAfterDays: 3 } });
}
const due = (qid) => ({ qid, day: Number(qid.slice(1, 3)), level: 'easy', box: 1, due: today });
/** What the page would send: the right or a wrong answer to the question as it is shown. */
function reply(q, right = true) {
  const f = findQuestion(q.id).q;
  if (f.type === 'mcq') { const i = q.options.indexOf(f.options[f.answer]); return right ? i : (i + 1) % q.options.length; }
  if (f.type === 'multi') return right ? f.answers.map((a) => q.options.indexOf(f.options[a])) : [q.options.findIndex((o) => !f.answers.some((a) => f.options[a] === o))];
  return right ? f.answers[0] : 'certainly not this';
}

test('it starts after the first days, rests on the chosen days, and never interrupts somebody who is working', () => {
  history({}); assert.equal(R.locked(), false, 'nothing learned yet');
  history({ 1: 0 }); assert.equal(R.locked(), false, 'passed today');
  history({ 1: 2 }); assert.equal(R.locked(), false, 'the first days are free');
  history({ 1: 3 }); assert.equal(R.locked(), true, 'three days later it asks');
  C.patchConfig({ revision: { everyDays: 0 } }); assert.equal(R.locked(), false, 'switched off');
  C.patchConfig({ revision: { everyDays: 1 } });
  P.touch('lesson'); assert.equal(R.locked(), false, 'working right now');
  P.activityOn(today).lastAt = new Date(Date.now() - 2 * 3600_000).toISOString(); assert.equal(R.locked(), true, 'came back two hours later');
});

const queue = () => JSON.parse(fs.readFileSync(path.join(state, 'revision.json'), 'utf8')).today.queue.map((x) => x.qid);
const lecture = (qid) => `${findQuestion(qid).day} ${findQuestion(qid).q.topic}`;

test('it asks quick questions: a missed one first, the others from the lectures, no answers in what the page gets', () => {
  const quick = (n) => getDay(n).assessment.rounds.flatMap((r) => r.questions).filter((q) => q.type !== 'code' && q.match !== 'regex').map((q) => q.id);
  const missed = quick(1).slice(0, 4);
  history({ 1: 9, 2: 6, 3: 5, 4: 4 }, missed.map(due));
  const v = R.view();
  assert.equal(v.total, 3); assert.equal(v.right, 0);
  const ids = queue();
  assert.equal(new Set(ids).size, 3);
  assert.deepEqual(ids.map((x) => missed.includes(x)), [true, false, false]);
  assert.equal(new Set(ids.map(lecture)).size, 3, 'three different lectures');
  for (const x of ids) assert.notEqual(findQuestion(x).q.type, 'code');
  for (const k of ['answer', 'answers', 'explain_md', 'solution']) assert.equal(k in v.question, false, k);
  assert.deepEqual(R.view(), v, 'a reload shows the same question in the same order');
});

test('every lecture so far gets its turn, old and new, before one returns; or only the last days if the learner wants that', () => {
  const file = path.join(state, 'revision.json'); const have = Array.from({ length: 84 }, (_, i) => i + 1).filter((n) => getDay(n).assessment).slice(0, 7); const days = Object.fromEntries(have.map((n, i) => [n, 20 - i])); // a copy without the lessons about the learner's own work has no day 7
  history(days);
  const lectures = new Set(Object.keys(days).flatMap((n) => getDay(Number(n)).assessment.rounds.flatMap((r) => r.questions).filter((q) => q.type !== 'code' && q.match !== 'regex').map((q) => lecture(q.id))));
  const asked = {}; const seen = []; const rounds = Math.ceil(lectures.size / 3);
  for (let i = 0; i < rounds; i++) { // one door after another; the dates only have to grow
    fs.writeFileSync(file, JSON.stringify({ today: null, asked, days: {} })); R.view();
    const ids = queue(); const date = S.addDays(today, i - rounds);
    if (!i) assert.deepEqual([Number(ids[0].slice(1, 3)), Number(ids[1].slice(1, 3)), Number(ids[2].slice(1, 3))], [have[0], have.at(-1), have[0]], 'the oldest, the newest, the next oldest');
    for (const q of ids) { asked[q] = date; seen.push(lecture(q)); }
  }
  assert.equal(new Set(seen.slice(0, lectures.size)).size, lectures.size, 'nothing came twice before everything came once');
  history(days); C.patchConfig({ revision: { lastDays: 3, questions: 7 } }); R.view();
  for (const q of queue()) assert.ok(have.slice(-3).includes(Number(q.slice(1, 3))), q);
});

test('a wrong answer explains, comes back until it is right, and is reviewed again tomorrow; then the door opens for the day', async () => {
  history({ 1: 4, 2: 3 });
  const first = R.view().question;
  await assert.rejects(R.answer(first.id, first.type === 'multi' ? [] : ''), (e) => e.status === 400);
  await assert.rejects(R.answer('d01-nope', 0), (e) => e.status === 409);
  const [a, b] = await Promise.allSettled([R.answer(first.id, reply(first, false)), R.answer(first.id, reply(first, false))]);
  assert.deepEqual([a.status, b.status], ['fulfilled', 'rejected'], 'a double click counts once');
  assert.equal(a.value.correct, false); assert.ok(a.value.explain_md && a.value.correctAnswer); assert.equal(a.value.total, 3);
  assert.equal(P.snapshot().srs.find((x) => x.qid === first.id).due, S.addDays(today, 1));
  let last; let again = 0;
  for (let i = 0; i < 12 && R.locked(); i++) {
    const { question: q } = R.view();
    if (q.id === first.id) { assert.equal(q.again, true); again += 1; }
    last = await R.answer(q.id, reply(q));
    assert.equal(last.correct, true, q.id);
  }
  assert.equal(again, 1); assert.equal(last.done, true); assert.equal(last.missed, 1);
  assert.equal(R.locked(), false); assert.deepEqual(R.view(), { locked: false });
  assert.deepEqual(R.recent().map((x) => [x.date, x.asked, x.missed]), [[today, 3, [first.id]]]);
  assert.equal(P.snapshot().srs.find((x) => x.qid === first.id).box, 1, 'right after the explanation proves nothing');
});

test('every two days means a day of rest in between, and other questions come next time', async () => {
  const file = path.join(state, 'revision.json'); const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  const y = S.addDays(today, -1); const asked = Object.keys(s.asked);
  const back = () => fs.writeFileSync(file, JSON.stringify({ today: { ...s.today, date: y }, asked: Object.fromEntries(asked.map((q) => [q, y])), days: { [y]: s.days[today] } }));
  back(); P.snapshot().srs = [];
  assert.equal(R.locked(), true);
  C.patchConfig({ revision: { everyDays: 2 } }); assert.equal(R.locked(), false);
  C.patchConfig({ revision: { everyDays: 1 } });
  R.view();
  const now = JSON.parse(fs.readFileSync(file, 'utf8')).today.queue.map((x) => x.qid);
  assert.deepEqual(now.filter((q) => asked.includes(q)), []);
});

test('a question that vanished from its lesson pack does not lock anybody out', () => {
  history({ 1: 4 }); R.view();
  const file = path.join(state, 'revision.json'); const s = JSON.parse(fs.readFileSync(file, 'utf8'));
  s.today.queue = [{ qid: 'd01-gone', perm: null }]; fs.writeFileSync(file, JSON.stringify(s));
  assert.deepEqual(R.view(), { locked: false }); assert.equal(R.locked(), false);
  for (const bad of [{ everyDays: 9 }, { questions: 0 }, { lastDays: 1.5 }]) assert.throws(() => C.checkPatch({ revision: bad }), /revision\./);
});

let srv;
after(() => { try { srv?.kill(); } catch { /* gone */ } });
test('while the door is shut a Forge window gets nothing else, and scripts such as the Mentor still work', async () => {
  history({ 1: 4, 2: 3 }); C.patchConfig({ revision: { questions: 1 } });
  fs.writeFileSync(path.join(state, 'setup.json'), JSON.stringify({ complete: true, data: { name: 'T' }, recs: [], run: { status: 'idle', steps: [] } }));
  const PORT = 8840 + Math.floor(Math.random() * 40); const base = `http://127.0.0.1:${PORT}`;
  srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { windowsHide: true, stdio: 'ignore', env: { ...process.env, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' } });
  for (let i = 0; i < 150; i++) { try { if ((await fetch(`${base}/api/health`)).ok) break; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }
  const http = await import('node:http');
  const ask = (method, p, b, headers = { 'sec-fetch-site': 'same-origin' }) => new Promise((ok, no) => { // fetch would not let us set sec-fetch-site
    const r = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers: { ...headers, ...(b ? { 'x-forge': '1' } : {}) } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, json: () => JSON.parse(t) })); });
    r.on('error', no); r.end(b ? JSON.stringify(b) : undefined);
  });
  assert.equal((await ask('GET', '/api/state')).json().revision.locked, true);
  for (const [m, p, b] of [['GET', '/api/day/1'], ['GET', '/api/assess/1'], ['GET', '/api/config'], ['POST', '/api/config', { revision: { everyDays: 0 } }], ['POST', '/api/command', { text: 'open plan' }], ['POST', '/api/day/1/lesson', { id: 'py', done: true }]]) assert.equal((await ask(m, p, b)).status, 423, p);
  assert.equal((await ask('GET', '/learn')).status, 200, 'the page itself loads and shows the question');
  assert.equal((await ask('GET', '/api/day/1', null, {})).status, 200, 'no browser: the Mentor');
  const { question: q } = (await ask('GET', '/api/revision')).json();
  const r = (await ask('POST', '/api/revision', { qid: q.id, answer: reply(q) })).json();
  assert.equal(r.done, true);
  assert.equal((await ask('GET', '/api/day/1')).status, 200);
  assert.equal((await ask('GET', '/api/insights')).json().door.length, 1);
});
