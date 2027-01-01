// How many days a programme has: the arithmetic, the order to the AI, and that nothing stops at day 84 or 99.
import { test, before, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const state = tmpDir('forge-length-');
process.env.FORGE_STATE_DIR = state;
fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ repo: path.join(state, 'none') }));
const L = await import('../server/length.js');
const SETUP = await import('../server/setup.js');
const { validateDay } = await import('../server/schema.js');
const { validateRoadmap } = await import('../tools/validate-roadmap.mjs');
const { route } = await import('../public/journey-data.js');

const idea = { name: 'Tab Splitter', problem: 'Groups never know who owes what after a dinner.', one_liner: 'Splits a bill' };
const learner = { name: 'A B', product: { mode: 'custom', idea }, hoursPerDay: 2, experience: '0-1 years', goals: ['Backend engineer'], goalNotes: '', repoPath: state };
const answer = { parts: [{ title: 'Money', builds: 'Whole paise', days: 9 }, { title: 'Groups', builds: 'Who was there', days: 11 }, { title: 'Online', builds: 'A link', days: 5 }], why: 'Money is the hard part.', later: 'Cards.' };

test('every 7th day is a review and the last day always is one', () => {
  for (const [learn, total] of [[6, 7], [7, 9], [12, 14], [24, 28], [25, 30], [72, 84], [L.MAX_LEARN, 364]]) assert.equal(L.withReviews(learn), total, `${learn} learning days`);
  assert.ok(L.withReviews(L.MAX_LEARN + 1) > L.MAX_DAYS, 'MAX_LEARN is the most that fits');
});

test('the AI gives the parts, Forge does the sum', () => {
  const p = L.toPlan(answer, learner, 'by March');
  assert.deepEqual([p.learn, p.days, p.parts.length, p.capped, p.note], [25, 30, 3, false, 'by March']);
  assert.equal(L.toPlan({ parts: [{ title: 'All', builds: 'x', days: 900 }] }, learner).days, 364);
  assert.equal(L.toPlan({ parts: [{ title: 'All', builds: 'x', days: 900 }] }, learner).capped, true);
  assert.equal(L.toPlan({ parts: [{ title: 'Tiny', builds: 'x', days: 2 }] }, learner).days, L.MIN_DAYS);
  for (const bad of [null, {}, { parts: [] }, { parts: [{ title: '', days: 4 }, { title: 'x', days: 0 }] }]) assert.throws(() => L.toPlan(bad, learner), /no usable estimate/);
});

test('a number somebody typed', () => {
  for (const [v, want] of [[7, 7], ['41', 41], [365, 365], [6, null], [366, null], ['', null], ['abc', null], [12.5, null], [null, null], [undefined, null]]) assert.equal(L.readDays(v), want, String(v));
  assert.throws(() => SETUP.saveData({ length: 3 }), /whole number from 7 to 365/);
});

test('the order to the AI names no usual length, and carries the learner\u2019s own words', () => {
  const t = L.lengthPrompt(learner, 'I have to be ready by 15 March');
  assert.match(t, /ready by 15 March/); assert.match(t, /Tab Splitter/); assert.match(t, /Do not round/);
  const plan = L.toPlan(answer, learner);
  const ask = (x) => SETUP.roadmapPrompt({ ...learner, plan, ...x }, 'programs/tab');
  assert.match(ask({ length: 30, lengthBy: 'ai' }), /^Design a 30-day .*\n.*Money \(9 learning days/);
  assert.match(ask({ length: 14, lengthBy: 'own' }), /chose 14\. Build the parts that matter most/);
  assert.match(ask({ length: 60, lengthBy: 'own' }), /chose 60\. Use the extra days/);
  assert.match(ask({ length: 120, lengthBy: 'ai' }), /several goes of about 30 days/);
  assert.ok(!ask({ length: 30, lengthBy: 'ai' }).includes('84'));
});

test('the estimate is out of date once the product, the hours or the goals change', () => {
  SETUP.saveData({ ...learner, plan: L.toPlan(answer, learner), length: 30, lengthBy: 'ai' });
  assert.equal(SETUP.view().planCurrent, true);
  SETUP.saveData({ hoursPerDay: 4 }); assert.equal(SETUP.view().planCurrent, false);
  SETUP.saveData({ hoursPerDay: 2 }); assert.equal(SETUP.view().planCurrent, true);
  SETUP.saveData({ product: { mode: 'custom', idea: { ...idea, name: 'Other' } } }); assert.equal(SETUP.view().planCurrent, false);
});

test('the sample keeps its own length and asks no AI', async () => {
  SETUP.saveData({ product: { mode: 'sample', idea: { name: 'StackScout' } } });
  const v = await SETUP.estimateLength();
  const days = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum', 'roadmap.json'), 'utf8')).days.length;
  assert.deepEqual([v.data.length, v.data.plan.days, v.data.lengthBy, v.planCurrent], [days, days, 'sample', true]);
});

const roadmap = (n) => ({ program: { name: 'P', product: 'P', tagline: 't', daily_shape: 'd', product_pitch: 'p', days: n, problems: ['a', 'b'] }, phases: [{ title: 'a', goal: 'g', weeks: [1] }, { title: 'b', goal: 'g', weeks: [2] }], repo_layout: 'x',
  days: Array.from({ length: n }, (_, i) => ({ day: i + 1, week: Math.floor(i / 7) + 1, kind: (i + 1) % 7 === 0 || i + 1 === n ? 'review' : 'learn', title: `Day ${i + 1}`, tracks: Object.fromEntries(['python', 'react', 'stack'].map((k) => [k, { title: 't', focus: ['f'] }])), mission: { title: 'm', summary: 's', contract: 'c' } })) });

test('short and long programmes are both valid, from 7 to 365 days', () => {
  for (const n of [7, 9, 30, 84, 120, 200, 365]) assert.deepEqual(validateRoadmap(roadmap(n)), [], `${n} days`);
  for (const n of [6, 366]) assert.ok(validateRoadmap(roadmap(n)).some((e) => e.includes('7..365')), `${n} days`);
});

test('day 84 and day 99 are not the end: lessons, test suites and question ids with three digits', () => {
  const sample = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum', 'days', 'day-01.json'), 'utf8'));
  const day = JSON.parse(JSON.stringify(sample).replaceAll('"day-01"', '"day-120"').replaceAll('"d01-', '"d120-')); day.day = 120; day.week = 18;
  assert.deepEqual(validateDay(day).errors, validateDay(sample).errors);
  assert.ok(validateDay({ ...day, day: 400 }).errors.some((e) => e.includes('1..365')));
});

test('a longer programme goes round the world again and never stays in one city', () => {
  for (const n of [85, 100, 168, 200, 365]) { const r = route(n); assert.equal(r.length, n); for (let i = 1; i < n; i++) assert.notEqual(r[i].name, r[i - 1].name, `${n} days, day ${i + 1}`); assert.equal(r.at(-1).name, route(84).at(-1).name); }
});

// ---------- a whole programme of 120 days, as the pages and the tools see it ----------
const PORT = 8960 + Math.floor(Math.random() * 30); const srvState = tmpDir('forge-long-'); const prog = tmpDir('forge-prog-'); let srv;
const get = async (p) => (await fetch(`http://127.0.0.1:${PORT}${p}`)).json();
before(async () => {
  for (const d of ['days', 'src', 'checkpoints', 'overrides']) fs.mkdirSync(path.join(prog, d));
  fs.writeFileSync(path.join(prog, 'roadmap.json'), JSON.stringify(roadmap(120)));
  const sample = fs.readFileSync(path.join(ROOT, 'curriculum', 'days', 'day-01.json'), 'utf8');
  const q = JSON.parse(sample.replaceAll('"d01-', '"d120-')); q.day = 120; q.week = 18; q.kind = 'review'; fs.writeFileSync(path.join(prog, 'days', 'day-120.json'), JSON.stringify(q));
  fs.writeFileSync(path.join(srvState, 'config.json'), JSON.stringify({ repo: path.join(srvState, 'none'), programDir: prog }));
  fs.writeFileSync(path.join(srvState, 'setup.json'), JSON.stringify({ complete: true, data: { name: 'T' }, recs: [], run: { status: 'idle', steps: [] } }));
  srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, FORGE_STATE_DIR: srvState, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1', FORGE_NO_CONTENTGEN: '1' }, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('server did not start');
});
after(() => { try { srv.kill(); } catch { /* gone */ } });

test('a 120-day programme in the running app', async () => {
  const s = await get('/api/state'); assert.equal(s.total, 120);
  const p = await get('/api/plan'); assert.equal(p.days.length, 120); assert.ok(p.days.at(-1).projected);
  const d = await get('/api/day/120'); assert.equal(d.day.day, 120); assert.equal(d.locked, true, 'the last day is there, and waits its turn');
  assert.equal((await get('/api/setup')).days.max, 365);
});

test('a question of day 120 is found by its id', async () => {
  const { patchConfig } = await import('../server/config.js'); const { findQuestion } = await import('../server/assess.js');
  patchConfig({ programDir: prog });
  const id = JSON.parse(fs.readFileSync(path.join(prog, 'days', 'day-120.json'), 'utf8')).assessment.rounds[0].questions[0].id;
  assert.match(id, /^d120-/); assert.equal(findQuestion(id)?.day, 120); assert.equal(findQuestion('nonsense'), null);
});

test('the lesson check finds day 120 and counts the days that are missing', () => {
  let out = ''; try { out = execFileSync(process.execPath, [path.join(ROOT, 'tools', 'validate.mjs'), '--no-run', '--days', '118-120'], { encoding: 'utf8', env: { ...process.env, FORGE_PROGRAM_DIR: prog } }); } catch (e) { out = `${e.stdout}`; }
  assert.match(out, /Checked 1 day file/); assert.match(out, /118/); assert.match(out, /119/);
});
