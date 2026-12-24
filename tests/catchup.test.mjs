// The scheduler after hours without power: late jobs run once, in order, and a job that was cut off is finished.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = tmpDir('forge-catchup-');
process.env.FORGE_STATE_DIR = path.join(tmp, 'state');
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';
const C = await import('../server/config.js');
const S = await import('../server/schedule.js');
const P = await import('../server/progress.js');
const J = await import('../server/jobs.js');
const F = await import('../server/focus.js');
const { readJSONL } = await import('../server/store.js');
const { tick } = await import('../server/scheduler.js');

const FILE = path.join(C.STATE, 'scheduler.json');
const HISTORY = path.join(C.STATE, 'notifications.jsonl');
const at = (day, h, m = 0) => new Date(2026, 11, day, h, m);
const edit = (fn) => { const s = J.schedState(); fn(s); fs.writeFileSync(FILE, JSON.stringify(s)); };
const briefs = () => readJSONL(HISTORY).filter((n) => n.job === 'morning').length;
C.patchConfig({ repo: path.join(tmp, 'none'), schedule: { startDate: '2026-12-01' }, mentor: { enabled: false } });

test('three days without power: every day is judged once, in order, with one message', async () => {
  P.dayRec(1).completedAt = at(1, 22).toISOString();
  P.save();
  await tick(at(1, 23));
  await tick(at(4, 11));
  const s = J.schedState();
  assert.deepEqual(Object.keys(s.closed), ['2026-12-01', '2026-12-02', '2026-12-03']);
  assert.deepEqual(Object.values(s.closed).map((c) => c.hit), [true, false, false]);
  const alerts = readJSONL(HISTORY).filter((n) => /target missed/.test(n.title));
  assert.equal(alerts.length, 1);
  assert.match(alerts[0].text, /between .*2 Dec.* and .*3 Dec.*2 days behind/);
  assert.equal(briefs(), 1);
  assert.equal(s.done['2026-12-04'].evening, undefined, 'the evening nudge is still to come');
  assert.deepEqual(s.open, {}, 'nothing is left open');
});

test('a tick with nothing to do does not touch the disk', async () => {
  const before = fs.statSync(FILE).mtimeMs;
  await new Promise((r) => setTimeout(r, 40));
  await tick(at(4, 11, 1));
  assert.equal(fs.statSync(FILE).mtimeMs, before);
});

test('a brief that was cut off before it was sent goes out; one that was sent does not go out twice', async () => {
  const cut = (iso) => (s) => { s.done['2026-12-04'].morning = iso; s.open = { morning: { date: '2026-12-04', at: iso, tries: 1, run: 'an earlier start' } }; };
  const n = briefs();
  edit(cut(new Date(Date.now() - 1000).toISOString().replace(/^\d{4}/, '2027'))); // started after the last brief we know of
  await tick(at(4, 11, 2));
  assert.equal(briefs(), n + 1);
  edit(cut('2026-01-01T00:00:00.000Z')); // the history shows a brief sent after this start
  await tick(at(4, 11, 3));
  assert.equal(briefs(), n + 1);
  edit((s) => { cut('2027-12-31T00:00:00.000Z')(s); s.open.morning.tries = 3; });
  await tick(at(4, 11, 4));
  assert.equal(briefs(), n + 1, 'a job that takes Forge down every time is not started for ever');
  edit(cut('2027-12-31T00:00:00.000Z'));
  await tick(at(4, 21)); // back only in the evening: the morning brief is no longer useful
  assert.equal(briefs(), n + 1);
  assert.deepEqual(J.schedState().open, {});
});

test('the autosave missed at 03:30 is made at the next start, dated on its own day, and a failed push is tried again', async () => {
  const sh = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const repo = path.join(tmp, 'repo');
  sh(tmp, 'init', '-q', '-b', 'main', repo);
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com']]) sh(repo, 'config', k, v);
  sh(repo, 'remote', 'add', 'origin', path.join(tmp, 'remote.git')); // not there yet, like GitHub without a network
  fs.writeFileSync(path.join(repo, 'late.py'), 'x = 1\n');
  C.patchConfig({ repo });
  await tick(at(5, 11)); // off since the evening of the 4th
  const log = sh(repo, 'log', '--format=%s|%cI').split('\n');
  assert.equal(log.length, 1);
  assert.match(log[0], /nightly autosave - day \d+ \(2026-12-04\)\|2026-12-05T03:59/);
  assert.equal(J.schedState().done['2026-12-04'].sync, undefined, 'the push failed, so it is not done');
  sh(tmp, 'init', '-q', '--bare', '-b', 'main', path.join(tmp, 'remote.git'));
  await tick(at(5, 11, 5));
  assert.equal(J.schedState().done['2026-12-04'].sync, undefined, 'not every 30 seconds');
  await tick(at(5, 11, 16));
  assert.ok(J.schedState().done['2026-12-04'].sync);
  assert.equal(sh(path.join(tmp, 'remote.git'), 'rev-list', '--count', 'main'), '1');
  C.patchConfig({ repo: path.join(tmp, 'none') });
});

test('autosave and review stay on the right side of any day-end hour', () => {
  for (const h of [0, 1, 2, 3, 4, 5, 6]) {
    const cfg = { schedule: { ...C.DEFAULTS.schedule, dayStartHour: h } };
    const start = S.dayStart('2026-12-10', cfg);
    const end = S.dayStart('2026-12-11', cfg);
    const hours = (x, y) => (x - y) / 3600_000;
    const [sync, review, prepare] = ['sync', 'review', 'prepare'].map((j) => S.jobInstant(j, '2026-12-10', cfg));
    assert.ok(hours(end, sync) > 0 && hours(end, sync) <= 3, `day end ${h}: autosave ${sync}`);
    assert.ok(hours(review, start) > 0 && hours(review, start) <= 5, `day end ${h}: review ${review}`);
    assert.ok(hours(prepare, start) >= 0 && hours(prepare, start) <= 5, `day end ${h}: prepare ${prepare}`);
  }
});

test('power out during a focus session: only the time before the cut counts, and the block waits for the learner', () => {
  const H = 3600_000;
  const back = (ms) => { // as if everything had happened `ms` earlier
    P.snapshot().timer.since -= ms;
    P.save();
    const file = path.join(C.STATE, 'focus.json');
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    f.active.startedAt -= ms;
    fs.writeFileSync(file, JSON.stringify(f));
  };
  const total = () => Math.round(Object.values(P.snapshot().focus).reduce((a, b) => a + b, 0) / 60000);
  F.start({ minutes: 25 });
  back(9 * H);
  fs.writeFileSync(path.join(C.STATE, 'alive'), String(Date.now() - 9 * H + 12 * 60000)); // the last sign of life: 12 minutes in
  F.restore();
  assert.equal(total(), 12);
  const a = F.status().active;
  assert.equal(a.paused, true);
  assert.equal(Math.round(a.remainingMs / 60000), 13);
  assert.equal(F.finish(false).recent[0].minutes, 12);
  // a quick restart changes nothing
  F.start({ minutes: 25 });
  back(60000);
  F.restore();
  assert.equal(F.status().active.paused, false);
  F.finish(false);
});
