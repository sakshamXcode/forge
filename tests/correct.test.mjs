// Things a learner can do by accident: double clicks, stale pages, odd values. Each of these went wrong once.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = tmpDir('forge-correct-');
process.env.FORGE_STATE_DIR = path.join(tmp, 'state');
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';
const C = await import('../server/config.js');
const S = await import('../server/schedule.js');
const P = await import('../server/progress.js');
const A = await import('../server/assess.js');
const J = await import('../server/jobs.js');
const { getDay } = await import('../server/curriculum.js');

// a programme of our own, so that days can be edited while the test runs
const prog = path.join(tmp, 'prog');
fs.mkdirSync(path.join(prog, 'days'), { recursive: true });
fs.copyFileSync(path.join(C.CURRICULUM, 'roadmap.json'), path.join(prog, 'roadmap.json'));
const dayFile = path.join(prog, 'days', 'day-01.json');
const day1 = JSON.parse(fs.readFileSync(path.join(C.CURRICULUM, 'days', 'day-01.json'), 'utf8'));
let version = 0;
const saveDay = (d) => { fs.writeFileSync(dayFile, JSON.stringify(d)); const t = Date.now() / 1000 + ++version; fs.utimesSync(dayFile, t, t); };
saveDay(day1);
C.patchConfig({ programDir: prog, repo: path.join(tmp, 'none') });
const easy = () => getDay(1).assessment.rounds[0];
const right = (q) => (q.type === 'mcq' ? 'mcq' : q.type === 'multi' ? 'multi' : q.type === 'code' ? q.solution : q.match === 'regex' ? 'x' : q.answers[0]);

test('sending a round twice records one attempt and both windows get the same result', async () => {
  const a = A.start(1, 'easy');
  const answers = Object.fromEntries(a.questions.map((q) => [q.id, right(easy().questions.find((x) => x.id === q.id))]));
  const [x, y] = await Promise.all([A.submit(1, 'easy', a.attemptId, answers), A.submit(1, 'easy', a.attemptId, answers)]);
  assert.equal(P.roundRec(1, 'easy').attempts.length, 1);
  assert.equal(P.roundRec(1, 'easy').attempts[0].id, a.attemptId);
  assert.deepEqual(x, y);
  await assert.rejects(A.submit(1, 'easy', a.attemptId, answers), /no longer active/);
});

test('a round whose questions were rewritten meanwhile starts fresh instead of failing for ever', async () => {
  const rr = P.roundRec(1, 'easy');
  rr.cooldownUntil = null; rr.passed = false;
  const a = A.start(1, 'easy');
  const d = structuredClone(day1);
  const r = d.assessment.rounds[0];
  r.questions = r.questions.filter((q) => q.id !== a.questions[0].id); // the mentor replaced a question
  saveDay(d);
  await assert.rejects(A.submit(1, 'easy', a.attemptId, {}), (e) => e.status === 409 && /changed/.test(e.message));
  const b = A.start(1, 'easy');
  assert.notEqual(b.attemptId, a.attemptId);
  const n = rr.attempts.length;
  await A.submit(1, 'easy', b.attemptId, {});
  assert.equal(rr.attempts.length, n + 1);
  saveDay(day1);
});

test('a warm-up question moves one step per review, however often it is answered, and vanished questions do not block the others', async () => {
  const [q1, q2] = day1.assessment.rounds.flatMap((r) => r.questions).filter((q) => q.type === 'mcq');
  const today = S.programDate();
  P.snapshot().srs = [
    ...['d01-gone1', 'd01-gone2', 'd01-gone3'].map((qid) => ({ qid, day: 1, level: 'easy', box: 1, due: '2026-01-01' })),
    { qid: q1.id, day: 1, level: 'easy', box: 1, due: today }, { qid: q2.id, day: 1, level: 'easy', box: 1, due: today }];
  assert.deepEqual(A.warmup().map((q) => q.id), [q1.id, q2.id]);
  assert.equal(A.warmupDue(), 2);
  const srs = (id) => P.snapshot().srs.find((s) => s.qid === id);
  await Promise.all([A.warmupAnswer(q1.id, q1.answer), A.warmupAnswer(q1.id, q1.answer)]);
  assert.deepEqual([srs(q1.id).box, srs(q1.id).due], [2, S.addDays(today, 3)]);
  await A.warmupAnswer(q2.id, (q2.answer + 1) % q2.options.length);
  await A.warmupAnswer(q2.id, q2.answer); // now that the answer has been shown
  assert.deepEqual([srs(q2.id).box, srs(q2.id).due], [1, S.addDays(today, 1)]);
});

test('unknown days, lessons, steps and checks are refused and leave no trace in the records', () => {
  const before = JSON.stringify(P.snapshot().days);
  for (const f of [() => P.setLesson(999, 'py', true), () => P.setLesson(1, 'nope', true), () => P.setStep(1, 99, true), () => P.setStep(1, NaN, true), () => P.setManual(1, 'nope', true), () => P.setWaiver(1, 'nope', 'x'), () => P.setWaiver(400, 'push', 'x')]) assert.throws(f, (e) => e.status === 400 || e.status === 404);
  assert.equal(P.evaluate(999), null);
  assert.equal(JSON.stringify(P.snapshot().days), before);
});

test('"resume today" inside a longer pause ends the pause today', () => {
  const list = [{ from: '2026-12-24', to: '2026-12-28', reason: 'trip' }, { from: '2027-01-05', to: '2027-01-05' }];
  const after = S.resumeFrom(list, '2026-12-26');
  assert.deepEqual(after, [{ from: '2026-12-24', to: '2026-12-25', reason: 'trip' }, list[1]]);
  assert.deepEqual(S.resumeFrom(list, '2026-12-24'), [list[1]]);
  assert.deepEqual(S.resumeFrom(list, '2026-12-30'), list);
});

test('pausing a day that was already judged as missed takes the miss away, and unpausing brings it back', () => {
  const y = S.addDays(S.programDate(), -1);
  C.patchConfig({ schedule: { startDate: S.addDays(y, -1), pauses: [] } });
  J.closeDay(S.addDays(y, -1));
  assert.equal(J.closeDay(y).hit, false);
  C.patchConfig({ schedule: { pauses: [{ from: y, to: y, reason: 'fever' }] } });
  J.reviseVerdicts();
  const c = J.schedState().closed[y];
  assert.deepEqual([c.active, c.paused, c.hit], [false, true, null]);
  assert.equal(J.schedState().closed[S.addDays(y, -1)].hit, false, 'other days keep their verdict');
  C.patchConfig({ schedule: { pauses: [] } });
  J.reviseVerdicts();
  assert.equal(J.schedState().closed[y].hit, false);
});

test('settings that would stop Forge are refused, and a damaged hand edit falls back to the default', () => {
  const bad = [{ schedule: null }, { schedule: { times: { morning: '9am' } } }, { schedule: { times: { morning: '' } } }, { schedule: { startDate: '2026-13-45' } }, { schedule: { dayStartHour: 'x' } }, { schedule: { dayStartHour: 25 } },
    { schedule: { restWeekdays: [0, 1, 2, 3, 4, 5, 6] } }, { schedule: { restWeekdays: 'sunday' } }, { schedule: { pauses: [{ from: 'soon' }] } }, { mentor: { turnTimeoutMinutes: null } }, { mentor: 'off' }, { notify: { toast: false } }];
  for (const p of bad) assert.throws(() => C.checkPatch(p), (e) => e.status === 400, JSON.stringify(p));
  const ok = { schedule: { pace: 0.75, dayStartHour: '5', restWeekdays: [0], times: { morning: '8:30' }, startDate: '2026-12-22', pauses: [{ from: '2026-12-25', to: '2026-12-25', reason: 'x' }] }, mentor: { maxFiveHourUtilization: 0.7, claudePath: 'x' }, notify: { quietHours: ['', ''], toast: { enabled: false } } };
  const out = C.checkPatch(structuredClone(ok));
  assert.equal(out.schedule.dayStartHour, 5);
  assert.equal(out.schedule.times.morning, '08:30');
  fs.writeFileSync(C.CONFIG_FILE, JSON.stringify({ schedule: { times: null, pace: 'fast', dayStartHour: 3 }, mentor: null, repo: 'x' }));
  fs.utimesSync(C.CONFIG_FILE, 1, 1);
  const cfg = C.loadConfig();
  assert.equal(cfg.schedule.times.morning, '09:00');
  assert.equal(cfg.schedule.pace, 1);
  assert.equal(cfg.schedule.dayStartHour, 3);
  assert.equal(cfg.mentor.enabled, true);
});
