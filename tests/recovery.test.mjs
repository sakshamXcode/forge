// The real server, started on a state folder as a power cut leaves it, and stopped the way the launcher stops it.
import { test, before, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8840 + Math.floor(Math.random() * 40);
const B = `http://127.0.0.1:${PORT}`;
const state = tmpDir('forge-recovery-');
const at = (f) => path.join(state, f);
const get = async (u) => (await fetch(B + u)).json();
const post = async (u, b) => { const r = await fetch(B + u, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: JSON.stringify(b || {}) }); return [r.status, await r.json()]; };
let srv; let exited;

before(async () => {
  const day = { openedAt: null, completedAt: null, lessons: { py: '2026-12-23T10:00:00.000Z' }, steps: {}, checks: {}, manual: {}, waived: {}, rounds: {} };
  const reviewed = { ...day, mentor: { pending: true, at: '2026-12-23T10:00:00.000Z' } };
  fs.writeFileSync(at('progress.json.bak'), JSON.stringify({ version: 1, days: { 1: reviewed, 2: reviewed }, srs: [], timer: { running: false, since: null }, focus: {}, activity: {} }));
  fs.writeFileSync(at('progress.json'), Buffer.alloc(700)); // a file of zero bytes
  fs.writeFileSync(at('progress.json.4242.tmp'), '{"half');
  fs.writeFileSync(at('config.json'), JSON.stringify({ repo: at('none'), schedule: { startDate: '2026-12-22' } }));
  fs.writeFileSync(at('setup.json'), JSON.stringify({ complete: false, data: {}, recs: [], run: { status: 'running', steps: [{ id: 'roadmap', label: 'x', status: 'running' }] } }));
  fs.mkdirSync(at('reviews'));
  fs.writeFileSync(at('reviews/day-01.json'), JSON.stringify({ verdict: 'needs_work', summary: 'add a test' }));
  srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '1' }, stdio: 'ignore', windowsHide: true });
  exited = new Promise((r) => srv.on('exit', r));
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`${B}/api/health`)).ok) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('server did not start');
});
after(() => { try { srv.kill(); } catch { /* gone */ } });

test('progress comes back, and the page is told', async () => {
  const s = await get('/api/state');
  assert.equal(s.day.eval.learn.done, 1);
  assert.deepEqual(s.repaired.map((x) => [x.file, x.from]), [['progress.json', 'the previous save']]);
  assert.ok(!fs.existsSync(at('progress.json.4242.tmp')));
  assert.match(fs.readFileSync(at('notifications.jsonl'), 'utf8'), /went back to the previous save/);
});

test('nothing stays "running" for ever', async () => {
  const p = JSON.parse(fs.readFileSync(at('progress.json'), 'utf8'));
  assert.equal(p.days[1].mentor.verdict, 'needs_work', 'the verdict was already written: use it');
  assert.equal(p.days[2].mentor.verdict, 'error');
  assert.match(p.days[2].mentor.summary, /cut off/);
  const { run } = await get('/api/setup');
  assert.equal(run.status, 'failed');
  assert.equal(run.steps[0].status, 'failed');
});

test('a second copy started by mistake changes nothing', async () => {
  const before = fs.statSync(at('progress.json')).mtimeMs;
  const two = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1' }, stdio: 'ignore', windowsHide: true });
  assert.equal(await new Promise((r) => two.on('exit', r)), 3);
  assert.equal(fs.statSync(at('progress.json')).mtimeMs, before);
});

test('restart: open pages are told to reconnect, running programs end, and the launcher gets code 75', async () => {
  const stream = await fetch(`${B}/api/chat/stream?cid=t`);
  const reader = stream.body.getReader();
  await reader.read();
  const ended = (async () => { try { while (!(await reader.read()).done); return 'ended'; } catch (e) { return e.message; } })();
  const busy = post('/api/run', { lang: 'python', code: 'import time\nprint("pid")\ntime.sleep(7)' }).catch(() => 'cut');
  await new Promise((r) => setTimeout(r, 700));
  const t0 = Date.now();
  assert.equal((await post('/api/admin/restart'))[0], 200);
  assert.equal(await exited, 75);
  assert.ok(Date.now() - t0 < 6000, `${Date.now() - t0} ms`);
  assert.equal(await ended, 'ended');
  await busy;
});
