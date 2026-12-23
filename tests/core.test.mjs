// Unit tests for Forge's core logic. Run: npm test   (uses an isolated temp state dir)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-unit-'));
process.env.FORGE_STATE_DIR = tmp;
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';

const C = await import('../server/config.js');
const S = await import('../server/schedule.js');
const { grade } = await import('../server/assess.js');
const { runCode } = await import('../server/runner.js');
const { validateDay } = await import('../server/schema.js');

function withSchedule(patch, fn) {
  const before = structuredClone(C.loadConfig());
  C.patchConfig({ schedule: patch });
  try { return fn(C.loadConfig()); } finally { C.saveConfig(before); }
}

test('programDate respects the late-night day boundary', () => {
  withSchedule({ dayStartHour: 4 }, (cfg) => {
    assert.equal(S.programDate(new Date(2026, 11, 23, 1, 30), cfg), '2026-12-22');
    assert.equal(S.programDate(new Date(2026, 11, 23, 4, 0), cfg), '2026-12-23');
    assert.equal(S.programDate(new Date(2026, 11, 23, 23, 59), cfg), '2026-12-23');
  });
});

test('instantFor maps early-morning times to the next calendar day', () => {
  withSchedule({ dayStartHour: 4 }, (cfg) => {
    assert.equal(S.instantFor('2026-12-22', '03:30', cfg).getDate(), 23);
    assert.equal(S.instantFor('2026-12-22', '09:00', cfg).getDate(), 22);
  });
});

test('expectedBy counts active days times pace, minus pauses and rest days', () => {
  withSchedule({ startDate: '2026-12-22', pace: 1, pauses: [], restWeekdays: [] }, (cfg) => {
    assert.equal(S.expectedBy('2026-12-22', 84, cfg), 1);
    assert.equal(S.expectedBy('2026-12-28', 84, cfg), 7);
  });
  withSchedule({ startDate: '2026-12-22', pace: 1, pauses: [{ from: '2026-12-25', to: '2026-12-25' }], restWeekdays: [] }, (cfg) => {
    assert.equal(S.expectedBy('2026-12-28', 84, cfg), 6);
    assert.equal(S.isActive('2026-12-25', cfg), false);
  });
  withSchedule({ startDate: '2026-12-22', pace: 0.5, pauses: [], restWeekdays: [] }, (cfg) => {
    assert.equal(S.expectedBy('2026-12-22', 84, cfg), 0);
    assert.equal(S.expectedBy('2026-12-23', 84, cfg), 1);
  });
  withSchedule({ startDate: '2026-12-22', pace: 1, pauses: [], restWeekdays: [0] }, (cfg) => {
    // 2026-12-27 is a Sunday
    assert.equal(S.isActive('2026-12-27', cfg), false);
    assert.equal(S.expectedBy('2026-12-28', 84, cfg), 6);
  });
});

test('scheduleStatus reports behind / on track / ahead', () => {
  withSchedule({ startDate: '2026-12-20', pace: 1, pauses: [], restWeekdays: [], dayStartHour: 4 }, (cfg) => {
    const noon = new Date(2026, 11, 22, 12, 0); // 3rd active day
    assert.equal(S.scheduleStatus(0, noon, 84, cfg).state, 'behind');
    assert.equal(S.scheduleStatus(0, noon, 84, cfg).behind, 2);
    assert.equal(S.scheduleStatus(2, noon, 84, cfg).state, 'on_track');
    assert.equal(S.scheduleStatus(3, noon, 84, cfg).state, 'done_today');
    assert.equal(S.scheduleStatus(5, noon, 84, cfg).state, 'ahead');
  });
});

test('projectedDate moves with pace', () => {
  withSchedule({ startDate: '2026-12-22', pace: 1, pauses: [], restWeekdays: [] }, (cfg) => {
    assert.equal(S.projectedDate(84, cfg), '2027-03-15');
  });
  withSchedule({ startDate: '2026-12-22', pace: 2, pauses: [], restWeekdays: [] }, (cfg) => {
    assert.equal(S.projectedDate(84, cfg), '2027-02-01');
  });
});

test('grading: mcq with shuffled options, multi, output, fill', async () => {
  const mcq = { id: 'x', type: 'mcq', options: ['a', 'b', 'c'], answer: 2, explain_md: '' };
  // displayed order is perm [2,0,1]: display index 0 shows original 2 (correct)
  assert.equal((await grade(mcq, 0, [2, 0, 1])).correct, true);
  assert.equal((await grade(mcq, 1, [2, 0, 1])).correct, false);
  assert.equal((await grade(mcq, null, [2, 0, 1])).correct, false);
  const multi = { id: 'm', type: 'multi', options: ['a', 'b', 'c', 'd'], answers: [0, 3], explain_md: '' };
  assert.equal((await grade(multi, [3, 0], null)).correct, true);
  assert.equal((await grade(multi, [0], null)).correct, false);
  const out = { id: 'o', type: 'output', answers: ['scout STACK\nout'], explain_md: '' };
  assert.equal((await grade(out, '  scout STACK   \r\nout\n', null)).correct, true);
  assert.equal((await grade(out, 'scout stack\nout', null)).correct, false);
  const fill = { id: 'f', type: 'fill', answers: ['.1f'], explain_md: '' };
  assert.equal((await grade(fill, ' .1F ', null)).correct, true);
  const rx = { id: 'r', type: 'fill', answers: ['^git (add|stage)'], match: 'regex', explain_md: '' };
  assert.equal((await grade(rx, 'git add .', null)).correct, true);
});

test('code runner: python and javascript, partial credit, errors, timeouts', async () => {
  const py = await runCode({ lang: 'python', code: 'def f(x):\n    return x * 2\n', tests: [{ name: 'a', code: 'assert f(2) == 4' }, { name: 'b', code: 'assert f(3) == 7' }] });
  assert.equal(py.passed, 1);
  assert.equal(py.total, 2);
  const unicode = await runCode({ lang: 'python', code: 'def g(s):\n    return s.upper()\n', tests: [{ name: 'u', code: "assert g('é—x') == 'É—X'" }] });
  assert.equal(unicode.allPassed, true, 'UTF-8 must survive the stdin pipe on Windows');
  const bad = await runCode({ lang: 'python', code: 'def f(:\n', tests: [{ name: 'a', code: 'assert True' }] });
  assert.ok(bad.compile_error);
  const js = await runCode({ lang: 'javascript', code: 'const add = (a, b) => a + b;', tests: [{ name: 'x', code: 'assert.strictEqual(add(1, 2), 3)' }, { name: 'y', code: 'await Promise.resolve(); assert.deepStrictEqual([add(1,1)], [2])' }] });
  assert.equal(js.allPassed, true);
  const loop = await runCode({ lang: 'python', code: 'while True:\n    pass\n', tests: [{ name: 'a', code: 'assert True' }], timeoutMs: 2500 });
  assert.equal(loop.allPassed, false);
});

test('every existing day file passes the schema', () => {
  const dir = path.join(C.CURRICULUM, 'days');
  const rm = JSON.parse(fs.readFileSync(path.join(C.CURRICULUM, 'roadmap.json'), 'utf8'));
  for (const f of fs.readdirSync(dir).filter((x) => /^day-\d\d\.json$/.test(x))) {
    const d = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    const { errors } = validateDay(d, rm.days.find((x) => x.day === d.day));
    assert.deepEqual(errors, [], `${f} has schema errors`);
  }
});

test('a power cut while saving never loses progress', async () => {
  const { readJSON, writeJSON, backupState } = await import('../server/store.js');
  const os = await import('node:os'); const fsx = await import('node:fs'); const px = await import('node:path');
  const dir = fsx.mkdtempSync(px.join(os.tmpdir(), 'forge-store-'));
  const f = px.join(dir, 'progress.json');
  writeJSON(f, { days: 1 }); writeJSON(f, { days: 2 });
  fsx.writeFileSync(f, Buffer.alloc(40)); // what Windows leaves behind after a sudden power-off
  assert.deepEqual(readJSON(f, { days: 0 }), { days: 1 });
  assert.deepEqual(JSON.parse(fsx.readFileSync(f, 'utf8')), { days: 1 }, 'the file itself is repaired');
  fsx.rmSync(f);
  assert.deepEqual(readJSON(f, { days: 0 }), { days: 0 }, 'a deliberately deleted file stays deleted');
  writeJSON(f, { days: 3 }); fsx.writeFileSync(px.join(dir, 'secrets.json'), '{"k":1}');
  assert.equal(backupState(dir, '2026-12-24'), true);
  assert.equal(backupState(dir, '2026-12-24'), false);
  assert.deepEqual(fsx.readdirSync(px.join(dir, 'backups', '2026-12-24')), ['progress.json'], 'no secrets in backups');
});
