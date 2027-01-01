// Power cuts: whatever a sudden switch-off leaves on the disk, the learner's records come back.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const tmp = tmpDir('forge-storage-');
process.env.FORGE_STATE_DIR = path.join(tmp, 'state');
process.env.FORGE_NO_NOTIFY = '1';
const X = await import('../server/store.js');
const C = await import('../server/config.js');
const dir = (name) => { const d = path.join(tmp, name); fs.mkdirSync(d, { recursive: true }); return d; };
const raw = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));

test('every kind of damage brings back the previous save and repairs the file', () => {
  const f = path.join(dir('kinds'), 'progress.json');
  const full = `${JSON.stringify({ days: { 1: { completedAt: 'x' } }, srs: [] }, null, 2)}\n`;
  for (const [name, bytes] of [['empty', ''], ['zero bytes', Buffer.alloc(300)], ['cut short', full.slice(0, 40)], ['tail of zeros', Buffer.concat([Buffer.from(full.slice(0, 30)), Buffer.alloc(50)])], ['the word null', 'null']]) {
    X.writeJSON(f, { n: 1 });
    X.writeJSON(f, { n: 2 });
    fs.writeFileSync(f, bytes);
    assert.deepEqual(X.readJSON(f, { n: 0 }), { n: 1 }, name);
    assert.deepEqual(raw(f), { n: 1 }, `${name}: repaired on disk`);
  }
  assert.ok(X.incidents.length >= 5, 'each repair is reported, never silent');
});

test('both copies damaged: the newest readable daily backup is used, and only without one it starts fresh, keeping the evidence', () => {
  const d = dir('both');
  const f = path.join(d, 'progress.json');
  X.writeJSON(f, { n: 1 });
  assert.equal(X.backupState(d, '2026-12-22'), true);
  X.writeJSON(f, { n: 2 });
  assert.equal(X.backupState(d, '2026-12-23'), true);
  fs.mkdirSync(path.join(d, 'backups', '2026-12-24'));
  fs.writeFileSync(path.join(d, 'backups', '2026-12-24', 'progress.json'), Buffer.alloc(9)); // the backup itself was cut off
  for (const x of [f, `${f}.bak`]) fs.writeFileSync(x, Buffer.alloc(64));
  assert.deepEqual(X.readJSON(f, { n: 0 }), { n: 2 });
  assert.equal(X.incidents.at(-1).from, 'the backup of 2026-12-23');
  const g = path.join(dir('none'), 'notes.json');
  fs.writeFileSync(g, '{"1":{"py":{"text":"half a no');
  assert.deepEqual(X.readJSON(g, {}), {});
  assert.equal(X.incidents.at(-1).from, null);
  assert.ok(fs.readdirSync(path.dirname(g)).some((n) => n.startsWith('notes.json.damaged-')), 'the damaged text is kept');
});

test('a damaged file never replaces a good .bak, and a file that cannot be read is not treated as empty', () => {
  const f = path.join(dir('bak'), 'progress.json');
  X.writeJSON(f, { n: 1 });
  X.writeJSON(f, { n: 2 });
  fs.writeFileSync(f, Buffer.alloc(64));
  X.writeJSON(f, { n: 3 }); // the server had the data in memory and saves over the damage
  assert.deepEqual(raw(`${f}.bak`), { n: 1 });
  assert.deepEqual(raw(f), { n: 3 });
  assert.throws(() => X.readJSON(dir('bak'), { n: 0 }), 'a read error must not become an empty progress file');
});

test('.bak stays the previous version although it shares its data with the old file', () => {
  const f = path.join(dir('link'), 'progress.json');
  for (let n = 1; n <= 4; n++) X.writeJSON(f, { n });
  fs.writeFileSync(f, '{"n":99}'); // another program edits the file in place
  assert.deepEqual(raw(`${f}.bak`), { n: 3 });
});

test('killed while saving, over and over: the file is always whole', async () => {
  const f = path.join(dir('kill'), 'progress.json');
  X.writeJSON(f, { n: 0 });
  const code = `const { writeJSON } = await import(${JSON.stringify(pathToFileURL(path.resolve('server/store.js')).href)}); for (let n = 1; ; n++) writeJSON(${JSON.stringify(f)}, { n, pad: 'x'.repeat(200000) });`;
  for (let i = 0; i < 6; i++) {
    const c = spawn(process.execPath, ['--input-type=module', '-e', code], { stdio: 'ignore', windowsHide: true });
    await new Promise((r) => setTimeout(r, 350 + i * 37));
    c.kill('SIGKILL');
    await new Promise((r) => c.on('close', r));
    assert.ok(raw(f).n >= 0);
    if (fs.existsSync(`${f}.bak`)) assert.ok(raw(`${f}.bak`).n >= 0); // not there yet if it was killed before its first save
  }
  X.sweepTemp(path.dirname(f));
  assert.deepEqual(fs.readdirSync(path.dirname(f)).sort(), ['progress.json', 'progress.json.bak'], 'left-over temporary files are removed');
});

test('logs survive a torn last line: nothing before or after it is lost', () => {
  const f = path.join(dir('log'), 'log.jsonl');
  fs.writeFileSync(f, '{"a":1}\n{"a":2,"text":"cut o');
  X.appendJSONL(f, { a: 3 });
  assert.deepEqual(X.readJSONL(f), [{ a: 1 }, { a: 3 }]);
  const g = path.join(dir('log'), 'zeros.jsonl');
  fs.writeFileSync(g, Buffer.concat([Buffer.from('{"a":1}\n'), Buffer.alloc(500)]));
  X.appendJSONL(g, { a: 2 });
  assert.deepEqual(X.readJSONL(g), [{ a: 1 }, { a: 2 }]);
  const h = path.join(dir('log'), 'long.jsonl');
  fs.writeFileSync(h, Array.from({ length: 9000 }, (_, i) => `${JSON.stringify({ i, t: '\u0939\u093f'.repeat(40) })}\n`).join('')); // about 2 MB of multi-byte text
  const last = X.readJSONL(h, 700);
  assert.equal(last.length, 700);
  assert.equal(last[0].i, 8300);
  assert.equal(last.at(-1).t, '\u0939\u093f'.repeat(40));
});

test('a day backup that was cut off is completed, keeps the profile, and never holds secrets', () => {
  const d = dir('backup');
  X.writeJSON(path.join(d, 'progress.json'), { n: 1 });
  X.writeJSON(path.join(d, 'secrets.json'), { k: 'v' });
  fs.writeFileSync(path.join(d, 'profile.md'), '# me');
  fs.mkdirSync(path.join(d, 'backups', '2026-12-24'), { recursive: true }); // power went out right after the folder was made
  assert.equal(X.backupState(d, '2026-12-24'), true);
  assert.deepEqual(fs.readdirSync(path.join(d, 'backups', '2026-12-24')).sort(), ['profile.md', 'progress.json']);
  X.writeJSON(path.join(d, 'progress.json'), { n: 2 });
  assert.equal(X.backupState(d, '2026-12-24'), false, 'the hourly call does not copy again');
  assert.equal(X.backupState(d, '2026-12-24', { refresh: true }), true);
  assert.deepEqual(raw(path.join(d, 'backups', '2026-12-24', 'progress.json')), { n: 2 });
});

test('secrets are written whole and leave no second copy behind', () => {
  C.writeSecrets({ telegramToken: 'fake-1', githubToken: 'fake-2' });
  C.writeSecrets({ telegramToken: null });
  assert.deepEqual(C.readSecrets(), { githubToken: 'fake-2' });
  assert.deepEqual(fs.readdirSync(C.STATE).filter((f) => /secrets/.test(f)), ['secrets.json']);
});

test('a lesson pack cut off by a power failure counts as missing, so it is written again', async () => {
  const prog = path.join(tmp, 'prog');
  fs.mkdirSync(path.join(prog, 'days'), { recursive: true });
  fs.copyFileSync(path.join(C.CURRICULUM, 'roadmap.json'), path.join(prog, 'roadmap.json'));
  C.patchConfig({ programDir: prog });
  const { hasDayFile, getDay } = await import('../server/curriculum.js');
  fs.writeFileSync(path.join(prog, 'days', 'day-03.json'), '{"day":3,"lessons":[{"id"');
  assert.equal(hasDayFile(3), false);
  assert.ok(getDay(3).lessons.length, 'meanwhile the roadmap outline is shown');
  assert.equal(fs.readFileSync(path.join(prog, 'days', 'day-03.json'), 'utf8').length, 25, 'reading never touches a file its author may still be writing');
});

test('a save is read back at once, also when the one before had the same size and the same time stamp', () => {
  const f = path.join(dir('quick'), 'quick.json');
  const at = new Date();
  for (let i = 0; i < 40; i++) {
    X.writeJSON(f, { hours: i % 10 }); fs.utimesSync(f, at, at); // the clock did not move between two saves
    assert.equal(X.readJSON(f, {}).hours, i % 10, `save ${i}`);
  }
});
