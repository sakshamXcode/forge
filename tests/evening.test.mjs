// What a learner must be able to rely on: typed answers survive, a missed round can be read again, a break is not study time.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = tmpDir('forge-evening-');
process.env.FORGE_STATE_DIR = tmp;
process.env.FORGE_NO_NOTIFY = '1';
const A = await import('../server/assess.js');
const P = await import('../server/progress.js');
const F = await import('../server/focus.js');
const S = await import('../server/schedule.js');
const C = await import('../server/config.js');
const { tonight } = await import('../server/tonight.js');

test('answers typed so far come back when the round is opened again', () => {
  const a = A.start(1, 'easy');
  assert.equal(a.answers, null);
  const mine = { [a.questions[0].id]: 2 };
  assert.deepEqual(A.draft(1, 'easy', a.attemptId, mine), { ok: true });
  const again = A.start(1, 'easy');
  assert.equal(again.attemptId, a.attemptId);
  assert.deepEqual(again.answers, mine);
  assert.deepEqual(again.questions.map((q) => q.id), a.questions.map((q) => q.id));
  assert.equal(A.draft(1, 'easy', 'someone-else', {}).ok, false, 'an old window cannot overwrite the open round');
});

test('a round that was not passed can be read again, suggests a break, and can be taken again at once', async () => {
  const a = A.start(1, 'easy');
  assert.throws(() => A.review(1, 'medium'), /not taken/);
  const r = await A.submit(1, 'easy', a.attemptId, {});
  assert.equal(r.passed, false);
  const last = A.review(1, 'easy');
  assert.equal(last.results.length, a.questions.length);
  assert.ok(last.results.every((x) => x.explain_md && (x.solution || x.correctAnswer !== undefined)));
  const round = A.status(1).rounds[0];
  assert.ok(new Date(round.opensAt) > new Date());
  assert.throws(() => A.start(1, 'easy'), /Take it again now/, 'the break is suggested');
  const again = A.start(1, 'easy', { now: true });
  assert.notEqual(again.attemptId, a.attemptId);
  assert.equal(again.attemptNo, a.attemptNo + 1);
  assert.equal(A.status(1).rounds[0].opensAt, null, 'the break is over once you chose to go on');
});

test('a break rings but is not counted as study time; a session is', () => {
  const back = (min) => { const f = path.join(tmp, 'focus.json'); const j = JSON.parse(fs.readFileSync(f, 'utf8')); j.active.startedAt -= min * 60000; fs.writeFileSync(f, JSON.stringify(j)); };
  C.patchConfig({ schedule: { dayStartHour: new Date().getHours() === 4 ? 5 : 4 } }); // "12 minutes ago" must not be yesterday, also just after 4 AM
  F.start({ minutes: 5, label: 'Break' });
  assert.equal(P.timerInfo().running, false);
  F.pause(); F.resume();
  assert.equal(P.timerInfo().running, false);
  back(4); F.finish(true);
  assert.equal(F.status().today.minutes, 0);
  F.start({ minutes: 25, label: 'Python' });
  assert.equal(P.timerInfo().running, true);
  back(12); F.finish(false);
  assert.equal(F.status().today.minutes, 12);
  assert.equal(P.timerInfo().running, false);
});

test('tonight has one answer: work, done, or a day off', () => {
  const today = S.programDate();
  C.patchConfig({ schedule: { startDate: today } });
  assert.equal(tonight().state, 'open');
  assert.equal(tonight().day, 1);
  assert.match(tonight().next.to, /^\/learn/);
  P.dayRec(1).completedAt = new Date().toISOString(); P.save();
  const t = tonight();
  assert.equal(t.state, 'done');
  assert.equal(t.finished, 1);
  assert.equal(t.day, 2);
});
