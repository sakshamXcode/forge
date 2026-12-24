// Scheduler / day-close / brief tests with an isolated state dir and notifications suppressed.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = tmpDir('forge-sched-');
process.env.FORGE_STATE_DIR = tmp;
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';

const C = await import('../server/config.js');
const S = await import('../server/schedule.js');
const P = await import('../server/progress.js');
const J = await import('../server/jobs.js');
const { tick } = await import('../server/scheduler.js');

test('missed days are closed with verdicts, the brief says so, streak resets', async () => {
  const today = S.programDate();
  const start = S.addDays(today, -3);
  C.patchConfig({ schedule: { startDate: start, pace: 1, pauses: [], restWeekdays: [] }, mentor: { enabled: false }, github: { autoSync: false } });
  // day 1 finished during the first program day
  const at = new Date(S.dayStart(start).getTime() + 8 * 3600_000).toISOString();
  P.dayRec(1).completedAt = at;
  P.save();

  await tick(new Date());
  const st = J.schedState();
  assert.equal(st.closed[start].hit, true, 'first day: target 1, completed 1');
  assert.equal(st.closed[S.addDays(start, 1)].hit, false);
  assert.equal(st.closed[S.addDays(start, 2)].hit, false);
  assert.equal(st.closed[today], undefined, 'today is still open');
  assert.ok(fs.existsSync(path.join(tmp, 'daily', `${start}.json`)));

  const status = S.scheduleStatus(P.completedCount());
  assert.equal(status.state, 'behind');
  assert.equal(status.behind, 2);

  const brief = J.morningBrief();
  assert.match(brief.text, /TARGET MISSED/);
  assert.match(brief.text, /2 days behind/);
  assert.match(brief.title, /Day 2/);
  assert.equal(J.streak(), 0);
  const missing = J.missingFor(2);
  assert.ok(missing.some((m) => m.startsWith('Learn 0/')), JSON.stringify(missing));
});

test('jobs run once per program date and are marked done', async () => {
  const today = S.programDate();
  await tick(new Date());
  const done = J.schedState().done[today] || {};
  // every job whose time has passed today is marked exactly once
  for (const job of ['review', 'morning', 'evening', 'finalCall', 'sync']) {
    const due = S.instantFor(today, C.loadConfig().schedule.times[job]) <= new Date();
    assert.equal(!!done[job], due, `${job} marked=${!!done[job]} due=${due}`);
  }
  const first = JSON.stringify(J.schedState().done[today]);
  await tick(new Date());
  assert.equal(JSON.stringify(J.schedState().done[today]), first, 'second tick must not re-run jobs');
});

test('pausing today makes it inactive and does not count against you', () => {
  const today = S.programDate();
  C.patchConfig({ schedule: { pauses: [{ from: today, to: today, reason: 'test' }] } });
  const status = S.scheduleStatus(P.completedCount());
  assert.equal(status.active, false);
  assert.ok(status.paused);
});
