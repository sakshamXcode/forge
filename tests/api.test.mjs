// End-to-end API test: boots the real server on a spare port with an isolated state dir.
import { test, before, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8790 + Math.floor(Math.random() * 9);
const B = `http://127.0.0.1:${PORT}`;
const H = { 'x-forge': '1', 'content-type': 'application/json' };
const state = tmpDir('forge-api-');
let srv;

const post = async (u, b) => { const r = await fetch(B + u, { method: 'POST', headers: H, body: JSON.stringify(b || {}) }); return [r.status, await r.json().catch(() => null)]; };
const get = async (u) => (await fetch(B + u)).json();

before(async () => {
  srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' },
    stdio: 'ignore', windowsHide: true,
  });
  for (let i = 0; i < 300; i++) {
    try { if ((await fetch(`${B}/api/health`)).ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('server did not start');
});
after(() => { try { srv.kill(); } catch { /* ignore */ } });

test('pages and health respond', async () => {
  for (const p of ['/', '/learn', '/build', '/assess', '/plan', '/settings', '/fuel', '/app.js', '/vendor/marked.js']) {
    assert.equal((await fetch(B + p)).status, 200, p);
  }
  assert.equal((await get('/api/health')).ok, true);
});

test('mutations need the x-forge header and a local origin', async () => {
  let r = await fetch(`${B}/api/timer`, { method: 'POST', body: '{"action":"start"}' });
  assert.equal(r.status, 403);
  r = await fetch(`${B}/api/timer`, { method: 'POST', headers: { ...H, origin: 'https://evil.example' }, body: '{"action":"start"}' });
  assert.equal(r.status, 403);
  // fetch() cannot override Host (DNS-rebinding scenario), so use node:http directly
  const http = await import('node:http');
  const status = await new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port: PORT, path: '/api/health', headers: { host: 'evil.example' } }, (res) => { res.resume(); resolve(res.statusCode); });
    req.on('error', reject);
    req.end();
  });
  assert.equal(status, 421);
});

test('day content never leaks answers; future days are locked', async () => {
  const d = await get('/api/day/1');
  assert.equal(d.day.assessment, undefined);
  assert.ok(!JSON.stringify(d).includes('"solution"'));
  const far = await get('/api/day/40');
  assert.equal(far.locked, true);
  assert.equal(far.day.lessons, undefined);
  const [st] = await post('/api/assess/2/easy/start');
  assert.equal(st, 403, 'day 2 assessment must be locked while day 1 is open');
});

test('round gating and answer hiding', async () => {
  const [s1] = await post('/api/assess/1/hard/start');
  assert.equal(s1, 403);
  const [s2, a] = await post('/api/assess/1/easy/start');
  assert.equal(s2, 200);
  assert.equal(a.questions.length, 4);
  for (const q of a.questions) { assert.equal(q.answer, undefined); assert.equal(q.answers, undefined); assert.equal(q.explain_md, undefined); }
  const [, again] = await post('/api/assess/1/easy/start');
  assert.equal(again.attemptId, a.attemptId, 'reopening returns the same pending attempt');
});

test('lessons, pace, pause, rebase', async () => {
  const [, ev] = await post('/api/day/1/lesson', { id: 'py', done: true });
  assert.equal(ev.learn.done, 1);
  let [s, cfg] = await post('/api/config', { schedule: { pace: 9 } });
  assert.equal(s, 400);
  [s, cfg] = await post('/api/config', { schedule: { pace: 1.5 } });
  assert.equal(cfg.schedule.pace, 1.5);
  const [, sch] = await post('/api/schedule/pause', { from: '2027-01-01', to: '2027-01-02', reason: 'test' });
  assert.equal(sch.pauses.length, 1);
  const [, un] = await post('/api/schedule/unpause', { from: '2027-01-01' });
  assert.equal(un.pauses.length, 0);
  const [rs, rb] = await post('/api/schedule/rebase');
  assert.equal(rs, 200);
  assert.ok(rb.startDate);
});

test('plan lists 84 days with projections', async () => {
  const p = await get('/api/plan');
  assert.equal(p.days.length, 84);
  assert.equal(p.days[0].status, 'current');
  assert.ok(p.days.every((d) => d.projected));
});

test('how-to page: guide, help validation, media stays inside media/', async () => {
  assert.equal((await fetch(`${B}/howto`)).status, 200);
  const g = await get('/api/help');
  assert.match(g.doc, /## Assess/);
  assert.ok('video' in g);
  const [st] = await post('/api/help/ask', { question: '   ' });
  assert.equal(st, 400);
  for (const u of ['/media/..%2Fstate%2Fconfig.json', '/media/../package.json', '/media/%2e%2e/server/index.js']) {
    const r = await fetch(B + u);
    assert.notEqual(r.status, 200, u);
  }
});

test('mentor bar API: instant commands, app control, notes, runnable code, fuel', async () => {
  const [, r] = await post('/api/command', { text: 'open the plan', cid: 'test' });
  assert.equal(r.instant, true);
  assert.equal(r.ui[0].to, '/plan');
  assert.equal((await post('/api/command', { text: ' ' }))[0], 400);
  assert.equal((await post('/api/ui', { action: 'open', to: 'https://evil.example' }))[0], 400);
  assert.equal((await post('/api/ui', { action: 'toast', text: 'hi' }))[1].delivered, 0);
  await post('/api/notes/1', { lesson: 'py', text: 'my note' });
  assert.equal((await get('/api/notes/1')).py.text, 'my note');
  assert.equal((await post('/api/notes/1', { lesson: '../x', text: 'a' }))[0], 400);
  const [, run] = await post('/api/run', { lang: 'python', code: 'print(6 * 7)' });
  assert.equal(run.stdout.trim(), '42');
  assert.match((await post('/api/run', { lang: 'js', code: 'nope()' }))[1].error, /ReferenceError/);
  assert.equal((await post('/api/run', { lang: 'bash', code: 'ls' }))[0], 400);
  const [, f] = await post('/api/fuel', { played: true, like: 'gita-2-47' });
  assert.equal(f.due, false);
  assert.deepEqual(f.likes, ['gita-2-47']);
  assert.equal((await fetch(`${B}/admin`)).status, 200); // old address still works
  const ins = await get('/api/insights');
  assert.equal(ins.focus.length, 14);
  assert.equal(ins.notes[0].text, 'my note');
  assert.ok(ins.topics.every((t) => t.percent >= 0 && t.percent <= 100));
});
