// Programs Forge starts (checks, lesson code, git, Claude) always come back, whatever they leave behind.
import { test } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PassThrough } from 'node:stream';

const tmp = tmpDir('forge-proc-');
process.env.FORGE_STATE_DIR = path.join(tmp, 'state');
process.env.FORGE_NO_NOTIFY = '1';
const { runCommandCheck } = await import('../server/checks.js');
const { runCode } = await import('../server/runner.js');
const { run, stopAll } = await import('../server/proc.js');
const git = await import('../server/git.js');
const { mentor } = await import('../server/claude.js');
const C = await import('../server/config.js');
const node = `"${process.execPath}"`;

const orphan = path.join(tmp, 'orphan.mjs'); // starts a program that keeps the output open, then exits at once (a dev server left running)
fs.writeFileSync(orphan, "import { spawn } from 'node:child_process';\nspawn(process.execPath, ['-e', 'setTimeout(() => {}, 9000)'], { stdio: 'inherit', detached: true, cwd: process.env.TEMP || '/' }).unref();\nconsole.log('started');\nprocess.exit(0);\n");

test('a check that leaves a program running still finishes, with its own result', async () => {
  const t0 = Date.now();
  const r = await runCommandCheck(`${node} "${orphan}"`, '.', tmp, 20000);
  assert.equal(r.ok, true);
  assert.match(r.output, /started/);
  assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
});

test('a time limit holds even when the code started another program', async () => {
  const t0 = Date.now();
  const r = await runCode({ lang: 'python', code: 'import subprocess, sys\nsubprocess.Popen([sys.executable, "-c", "import time; time.sleep(9)"])\nwhile True: pass', tests: [{ name: 'x', code: 'assert True' }], timeoutMs: 1500 });
  assert.equal(r.timedOut, true);
  assert.ok(Date.now() - t0 < 7500, `${Date.now() - t0} ms`);
});

test('a missing program is a result, not a crash', async () => {
  const r = await run('forge-no-such-program', ['x']);
  assert.equal(r.code, -1);
  assert.match(r.error, /ENOENT/);
});

test('stopping Forge ends the programs it started', async () => {
  const p = run(process.execPath, ['-e', 'setTimeout(() => {}, 60000)']);
  await new Promise((r) => setTimeout(r, 200));
  assert.equal(await stopAll(5000), 0);
  assert.notEqual((await p).code, 0);
});

const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }).trim();
function project(name) {
  const bare = path.join(tmp, `${name}.git`);
  const dir = path.join(tmp, name);
  sh(tmp, 'init', '-q', '--bare', '-b', 'main', bare);
  sh(tmp, 'init', '-q', '-b', 'main', dir);
  for (const [k, v] of [['user.name', 'T'], ['user.email', 't@example.com'], ['core.autocrlf', 'false']]) sh(dir, 'config', k, v);
  sh(dir, 'remote', 'add', 'origin', bare);
  return dir;
}

test('two pushes at once take turns instead of failing on the git lock', async () => {
  const dir = project('twice');
  for (let i = 0; i < 40; i++) fs.writeFileSync(path.join(dir, `f${i}.txt`), `${i}`.repeat(2000));
  const [a, b] = await Promise.all([git.commitAndPush(dir, 'first \u2728'), git.commitAndPush(dir, 'second')]);
  assert.equal(a.ok, true, JSON.stringify(a));
  assert.equal(b.ok, true, JSON.stringify(b));
  assert.deepEqual((await git.recentCommits(dir)).map((c) => c.subject), ['first \u2728']);
});

test('a lock left by a power cut is removed; a lock from this session is respected', async () => {
  const dir = project('locked');
  fs.writeFileSync(path.join(dir, 'a.txt'), 'a');
  const lock = path.join(dir, '.git', 'index.lock');
  fs.writeFileSync(lock, '');
  assert.equal((await git.commitAndPush(dir, 'one')).ok, false, 'someone may be committing right now');
  assert.ok(fs.existsSync(lock));
  const before = Date.now() / 1000 - os.uptime() - 3600; // an hour before this PC was started
  fs.utimesSync(lock, before, before);
  const r = await git.commitAndPush(dir, 'two', { date: new Date(2026, 11, 20, 3, 59) });
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.match(r.log[0], /index\.lock/);
  assert.equal(await git.commitsSince(dir, new Date(2026, 11, 20, 4)), 0, 'a late autosave is dated on the day the work was done');
});

test('a message sent while the old Claude process is closing goes to the next one, not into the void', async () => {
  C.patchConfig({ mentor: { claudePath: process.execPath, turnTimeoutMinutes: 25 } });
  const made = [];
  mentor.launch = () => {
    const c = Object.assign(new EventEmitter(), { stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), exitCode: null, signalCode: null, got: '' });
    c.stdin.on('data', (d) => { c.got += d; });
    made.push(c);
    return c;
  };
  const tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  const answer = (c, text) => c.stdout.write(`${JSON.stringify({ type: 'result', subtype: 'success', result: text })}\n`);
  const one = mentor.send('one', { about: 'the selected words' });
  assert.equal(mentor.history(5).at(-1).about, 'the selected words', 'the conversation remembers what "this" was');
  await tick();
  answer(made[0], 'first');
  assert.equal((await one).text, 'first');
  assert.equal(mentor.release('idle'), true);
  const two = mentor.send('two'); // the process has been told to stop but has not ended yet
  await tick();
  assert.equal(made.length, 1);
  assert.ok(!made[0].got.includes('"two"'));
  made[0].emit('exit', 0); made[0].emit('close', 0);
  await tick();
  assert.equal(made.length, 2);
  assert.ok(made[1].got.includes('two'));
  const three = mentor.send('three');
  mentor.kill(); // what the time limit does
  mentor.finishTurn({ error: 'timed out' });
  await assert.rejects(two, /timed out/);
  await tick();
  assert.ok(!made[1].got.includes('three'), 'the next question is not thrown into the process that is being stopped');
  made[1].emit('exit', 1); made[1].emit('close', 1);
  await tick();
  answer(made[2], 'third');
  assert.equal((await three).text, 'third');
  clearTimeout(mentor.idleTimer);
});
