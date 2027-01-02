// The code view over the real server: the page, the editor's files, a real terminal in the project, and the Python help beside the code.
import { test, before, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'); const PORT = 8970 + Math.floor(Math.random() * 20); const B = `http://127.0.0.1:${PORT}`;
const dir = tmpDir('forge-ws-'); const repo = path.join(dir, 'product'); const state = path.join(dir, 'state'); const H = { 'x-forge': '1', 'content-type': 'application/json' }; let srv;
const have = (m) => fs.existsSync(path.join(ROOT, 'node_modules', m));
let pty = have('node-pty'); if (pty) try { await import('node-pty'); } catch { pty = false; }
const post = async (u, b, h = H) => { const r = await fetch(B + u, { method: 'POST', headers: h, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) }; };
const get = async (u, h = {}) => { const r = await fetch(B + u, { headers: h }); return { status: r.status, type: r.headers.get('content-type') || '', text: await r.text() }; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** Listens to a stream of the server and collects what it says. */
function listen(u) { const all = []; const req = http.get(B + u, (res) => { let buf = ''; res.setEncoding('utf8'); res.on('data', (d) => { buf += d; for (let i = buf.indexOf('\n\n'); i >= 0; i = buf.indexOf('\n\n')) { const m = buf.slice(0, i); buf = buf.slice(i + 2); if (m.startsWith('data: ')) all.push(JSON.parse(m.slice(6))); } }); }); req.on('error', () => {}); return { all, until: async (f, ms = 20000) => { for (let t = 0; t < ms; t += 50) { const x = f(all); if (x) return x; await wait(50); } throw new Error(`nothing came: ${JSON.stringify(all).slice(-600)}`); }, end: () => req.destroy() }; }

before(async () => {
  fs.mkdirSync(path.join(repo, 'app'), { recursive: true }); execFileSync('git', ['init', '-q', '-b', 'main', repo]); fs.writeFileSync(path.join(repo, 'app', 'jobs.py'), 'import json\n\ndef load(path: int) -> dict:\n    return json.loads(path)\n'); fs.mkdirSync(state);
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ repo })); fs.writeFileSync(path.join(state, 'setup.json'), JSON.stringify({ complete: true, data: { name: 'T' }, recs: [], run: { status: 'idle', steps: [] } }));
  srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '', FORGE_SECRET_OF_TEST: 'hidden' }, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 200; i++) { try { if ((await fetch(`${B}/api/health`)).ok) return; } catch { /* not yet */ } await wait(100); } throw new Error('server did not start');
});
after(async () => { const { body } = await post('/api/terminal/none', {}).catch(() => ({})); void body; const t = JSON.parse((await get('/api/terminal')).text); for (const x of t.terminals) await post(`/api/terminal/${x.id}`, { close: true }); await wait(300); try { srv.kill(); } catch { /* gone */ } });

test('Learn and Build are one page, with the editor and the terminal served from this computer', async () => {
  const a = await get('/learn'); const b = await get('/build'); assert.equal(a.status, 200); assert.equal(a.text, b.text); assert.match(a.text, /study\/workspace\.js/); assert.doesNotMatch(a.text, /https?:\/\/(?!www\.w3\.org)/);
  for (const [u, type] of [['/vendor/vs/loader.js', /javascript/], ['/vendor/xterm.js', /javascript/], ['/vendor/xterm.css', /css/], ['/vendor/xterm-fit.js', /javascript/], ['/study/mission.js', /javascript/]]) { const r = await get(u); assert.equal(r.status, 200, u); assert.match(r.type, type, u); }
  for (const u of ['/vendor/vs/../../package.json', '/vendor/vs/..%2f..%2fpackage.json', '/vendor/vs/%2e%2e/%2e%2e/package.json']) assert.notEqual((await get(u)).status, 200, u);
});

test('the files of the project can be read and saved by this page only', async () => {
  const t = JSON.parse((await get('/api/repo')).text); assert.ok(t.files.includes('app/jobs.py')); const f = JSON.parse((await get('/api/repo/file?path=app/jobs.py')).text);
  assert.equal((await post('/api/repo/save', { path: 'app/jobs.py', text: 'x', version: f.version }, { 'content-type': 'application/json' })).status, 403, 'another site cannot write');
  assert.equal((await get('/api/repo/file?path=app/jobs.py', { 'sec-fetch-site': 'cross-site' })).status, 403, 'nor read'); assert.equal((await post('/api/repo/save', { path: '../x', text: 'x', version: null })).status, 400); assert.equal((await post('/api/repo/rewrite', {})).status, 404);
  assert.equal((await post('/api/repo/save', { path: 'app/jobs.py', text: `${f.text}# one\n`, version: f.version })).status, 200); const clash = await post('/api/repo/save', { path: 'app/jobs.py', text: 'older', version: f.version }); assert.equal(clash.status, 409); assert.match(fs.readFileSync(path.join(repo, 'app/jobs.py'), 'utf8'), /# one/);
});

test('a real terminal runs in the project, shows what it wrote to a window that comes later, and ends with its programs', { skip: pty ? false : 'node-pty is not installed here' }, async () => {
  const t = (await post('/api/terminal', { cols: 200, rows: 30 })).body; assert.ok(t.id); assert.equal((await post('/api/terminal', {}, { 'content-type': 'application/json' })).status, 403, 'no other site starts one');
  const one = listen(`/api/terminal/${t.id}/stream`); const say = (x) => x.map((e) => e.all || e.d || '').join(''); const win = process.platform === 'win32';
  await one.until((x) => say(x).length > 2); await post(`/api/terminal/${t.id}`, { run: win ? 'echo "sum $(20+22) [$env:FORGE_SECRET_OF_TEST$env:FORGE_STATE_DIR]"' : 'echo "sum $((20+22)) [$FORGE_SECRET_OF_TEST$FORGE_STATE_DIR]"', cwd: 'app' });
  await one.until((x) => /sum 42 \[\]/.test(say(x))); assert.match(say(one.all), /product.app/, 'in the folder it was asked for'); assert.equal((await post(`/api/terminal/${t.id}`, { run: 'dir', cwd: '../..' })).status, 400);
  const two = listen(`/api/terminal/${t.id}/stream`); await two.until((x) => /sum 42/.test(x[0]?.all || '')); assert.equal(JSON.parse((await get('/api/terminal')).text).terminals.length, 1);
  one.end(); two.end(); await post(`/api/terminal/${t.id}`, { close: true }); assert.equal(JSON.parse((await get('/api/terminal')).text).terminals.length, 0); assert.equal((await post(`/api/terminal/${t.id}`, { data: 'x' })).status, 404);
});

test('the editor knows the code: a mistake is underlined, names are completed, help and the place where something is made are found', { skip: have('pyright') ? false : 'pyright is not installed here' }, async () => {
  const text = 'import json\n\ndef load(path: int) -> dict:\n    return json.loads(path)\n\nload(1)\njson.\n'; const ev = listen('/api/chat/stream'); await wait(200);
  assert.equal((await post('/api/lang/look', { path: 'app/jobs.py', text })).status, 200); const p = await ev.until((x) => x.find((e) => e.kind === 'problems' && e.path === 'app/jobs.py' && e.problems.length), 40000); assert.ok(p.problems.some((m) => m.line === 4 && /int/.test(m.text)), JSON.stringify(p.problems).slice(0, 300));
  const c = (await post('/api/lang/complete', { path: 'app/jobs.py', text, line: 7, col: 6 })).body; assert.ok(c.items.some((i) => i.label === 'loads')); assert.match((await post('/api/lang/hover', { path: 'app/jobs.py', text, line: 6, col: 2 })).body.text, /load/);
  assert.deepEqual((await post('/api/lang/definition', { path: 'app/jobs.py', text, line: 6, col: 2 })).body.places.map((x) => [x.path, x.line]), [['app/jobs.py', 3]]); assert.equal((await post('/api/lang/anything', { path: 'app/jobs.py', text, line: 1, col: 1 })).status, 404); ev.end();
});
