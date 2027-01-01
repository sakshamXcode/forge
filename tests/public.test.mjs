// What stays on this computer when Forge is published: new lessons above all. The list decides, not the day's content.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

process.env.FORGE_STATE_DIR = tmpDir('forge-public-');
const { SAMPLE_DAYS, staysHere } = await import('../tools/public-files.mjs');
const { waiting } = await import('../server/changes.js');

test('a new lesson stays here, the sample programme and everything else goes along', () => {
  for (const f of ['curriculum/days/day-11.json', 'curriculum/src/day_11.py', 'curriculum/days/day-07.json', 'curriculum/src/day_76.py', 'curriculum/days/day-120.json', 'curriculum/days/_rejected/day-09.json', 'curriculum/overrides/day-03.json', 'curriculum/reference/backend/app.py']) assert.equal(staysHere(f), true, f);
  for (const f of ['curriculum/days/day-01.json', 'curriculum/src/day_01.py', 'curriculum/days/day-75.json', 'curriculum/roadmap.json', 'curriculum/src/_build.py', 'curriculum/checkpoints/day-11/test_day11.py', 'server/index.js', 'tests/public.test.mjs']) assert.equal(staysHere(f), false, f);
  assert.equal(staysHere('curriculum/reference/backend/app.py', { withReference: true }), false); assert.equal(staysHere('curriculum/days/day-11.json', { withReference: true }), true);
  assert.ok(SAMPLE_DAYS.has(1), 'the lesson writer takes day 1 as its example');
});

test('a commit that only has a new lesson does not wait to be published', () => {
  const c = (hash, subject, ...files) => `\x1e${[hash, subject, '2027-01-02T10:00:00+05:30'].join('\x1f')}\n\n${files.join('\n')}\n`;
  const list = waiting(c('a1', 'Lesson pack for day 12', 'curriculum/days/day-12.json', 'curriculum/src/day_12.py') + c('b2', 'Notes', 'server/pointers.js', 'curriculum/days/day-12.json') + c('c3', 'forge snapshot 2027-01-02', 'curriculum/overrides/day-03.json') + c('d4', 'an empty commit'));
  assert.deepEqual(list.map((x) => x.hash), ['b2', 'd4']); assert.deepEqual(Object.keys(list[0]), ['hash', 'subject', 'date', 'snapshot']); assert.deepEqual(waiting(''), []);
});

test('git gives the list in the form that is read', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); let out;
  try { out = execFileSync('git', ['log', '-3', '--first-parent', '-m', '--name-only', '--format=%x1e%h%x1f%s%x1f%cI'], { cwd: root, encoding: 'utf8', windowsHide: true }); } catch { return; } // downloaded without git
  for (const x of waiting(out)) { assert.match(x.hash, /^[0-9a-f]{7,}$/); assert.ok(!Number.isNaN(Date.parse(x.date))); }
});
