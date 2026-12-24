// The local web server: who may talk to it, what it sends, and that it does not send the same thing twice.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 8900 + Math.floor(Math.random() * 60);
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-http-'));
const H = { 'x-forge': '1', 'content-type': 'application/json' };
let srv;

/** One raw request (fetch would clean up paths and refuse some headers). chunks: send the body in pieces. */
const ask = (method, p, { headers = {}, body, chunks } = {}) => new Promise((resolve, reject) => {
  const req = http.request({ host: '127.0.0.1', port: PORT, method, path: p, headers }, (res) => {
    const b = [];
    res.on('data', (d) => b.push(d));
    res.on('end', () => { const buf = Buffer.concat(b); resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8'), json: () => JSON.parse(buf.toString('utf8')) }); });
  });
  req.on('error', reject);
  if (!chunks) { req.end(body); return; }
  (async () => { for (const c of chunks) { req.write(c); await new Promise((r) => setTimeout(r, 40)); } req.end(); })();
});
const get = (p, headers) => ask('GET', p, { headers });
const post = (p, b, headers) => ask('POST', p, { headers: { ...H, ...headers }, body: typeof b === 'string' ? b : JSON.stringify(b) });

before(async () => {
  fs.writeFileSync(path.join(state, 'config.json'), JSON.stringify({ repo: path.join(state, 'none') }));
  fs.writeFileSync(path.join(state, 'setup.json'), JSON.stringify({ complete: true, data: { name: 'T', github: { method: 'token', token: 'github_pat_from_an_older_version' } }, recs: [], run: { status: 'idle', steps: [] } }));
  srv = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_NOTIFY: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' }, stdio: 'ignore', windowsHide: true });
  for (let i = 0; i < 200; i++) { try { if ((await get('/api/health')).status === 200) return; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 100)); }
  throw new Error('server did not start');
});
after(() => { try { srv.kill(); } catch { /* gone */ } });

test('other sites and other local apps may link to Forge and nothing else', async () => {
  const from = (site, mode, dest) => ({ 'sec-fetch-site': site, 'sec-fetch-mode': mode, 'sec-fetch-dest': dest });
  for (const p of ['/api/state', '/api/chat/stream', '/api/codemap', '/app.js', '/media/lake.jpg']) {
    assert.equal((await get(p, from('cross-site', 'no-cors', 'script'))).status, 403, p);
    assert.equal((await get(p, from('same-site', 'cors', 'empty'))).status, 403, `${p} from another port`);
  }
  assert.equal((await get('/', from('cross-site', 'navigate', 'iframe'))).status, 403);
  assert.equal((await get('/plan', from('cross-site', 'navigate', 'document'))).status, 200, 'the link in a Telegram message works');
  assert.equal((await get('/api/state', from('same-origin', 'cors', 'empty'))).status, 200);
  const h = (await get('/')).headers;
  assert.equal(h['x-frame-options'], 'SAMEORIGIN');
  assert.equal(h['cross-origin-resource-policy'], 'same-origin');
  for (const m of ['PUT', 'DELETE', 'PATCH', 'OPTIONS']) assert.equal((await ask(m, '/api/state')).status, 403, m);
  assert.equal((await ask('POST', '/api/timer', { headers: { ...H, origin: 'null' }, body: '{}' })).status, 403);
});

test('no path leads out of the public and media folders', async () => {
  for (const p of ['/../package.json', '/..%2fpackage.json', '/..%5cpackage.json', '/%2e%2e/%2e%2e/x', '/..%2fpublic%2f..%2fserver%2findex.js', '/media/..%2fstate%2fconfig.json', '/media/..%5cstate%5cconfig.json', '/media/%2e%2e%2fmedia-private%2fx', '/x%00.html']) {
    const r = await get(p);
    assert.ok(r.status === 403 || r.status === 404, `${p} -> ${r.status}`);
  }
  // a folder next to public/ whose name starts the same way
  const { inside } = await import('../server/files.js');
  const root = path.join(state, 'public');
  assert.equal(inside(root, '../public-private/x.txt'), null);
  assert.equal(inside(root, '/a/../b.css'), path.join(root, 'b.css'));
  assert.equal((await get('/%zz')).status, 400);
});

test('request bodies: letters survive packet borders, odd bodies are refused politely, big ones are not kept', async () => {
  const note = Buffer.from(JSON.stringify({ lesson: 'py', text: 'caf\u00e9 \ud83d\ude80 \u0939\u093f' }));
  const cut = note.indexOf(0xf0) + 2; // in the middle of the rocket
  assert.equal((await ask('POST', '/api/notes/1', { headers: { ...H, 'content-length': note.length }, chunks: [note.subarray(0, cut), note.subarray(cut)] })).status, 200);
  assert.equal((await get('/api/notes/1')).json().py.text, 'caf\u00e9 \ud83d\ude80 \u0939\u093f');
  for (const b of ['null', '[]', '3', '{"a":']) assert.equal((await post('/api/timer', b)).status, 400, b);
  const r = await post('/api/notes/1', Buffer.alloc(3_000_000, 97).toString());
  assert.equal(r.status, 413);
  assert.match(r.json().error, /too large/);
  assert.equal((await ask('POST', '/api/notes/1', { headers: { ...H, 'transfer-encoding': 'chunked' }, chunks: [Buffer.alloc(1_500_000, 97), Buffer.alloc(1_500_000, 97)] })).status, 413);
  assert.equal((await get('/api/health')).status, 200);
});

test('a GitHub token goes to secrets.json and nowhere else', async () => {
  const setup = () => fs.readFileSync(path.join(state, 'setup.json'), 'utf8') + fs.readFileSync(path.join(state, 'setup.json.bak'), 'utf8');
  assert.ok(!setup().includes('github_pat_'), 'one that an older version left in setup.json is moved at start-up');
  const r = await post('/api/setup/data', { github: { method: 'token', visibility: 'private', token: 'github_pat_pasted' } });
  assert.deepEqual(r.json().data.github, { method: 'token', visibility: 'private', tokenSaved: true });
  assert.ok(!setup().includes('github_pat_'));
  const { scrub } = await import('../server/log.js');
  const seen = scrub('push to https://me:hunter2@github.com/a/b failed: AUTHORIZATION: basic abc123 ghp_abcdefghijklmnopqrstuvwx 123456789:AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA');
  for (const s of ['hunter2', 'abc123', 'ghp_', 'AAAA']) assert.ok(!seen.includes(s), seen);
});

test('nothing is sent twice: 304 for pages and scripts, long caching for fonts, pictures and vendor code', async () => {
  for (const p of ['/', '/plan', '/app.js', '/app.css', '/vendor/hljs.css']) {
    const a = await get(p);
    assert.equal(a.headers['cache-control'], 'no-cache', p);
    const b = await get(p, { 'if-none-match': a.headers.etag });
    assert.deepEqual([b.status, b.buf.length], [304, 0], p);
  }
  assert.match((await get('/fonts/inter.woff2')).headers['cache-control'], /max-age=604800/);
  assert.match((await get('/vendor/marked.js')).headers['cache-control'], /max-age=604800/);
  assert.match((await get('/img/marble.webp')).headers['cache-control'], /max-age=3600/);
  assert.match((await get('/img/marble.webp?v=2')).headers['cache-control'], /immutable/);
  assert.equal((await get('/api/state')).headers['cache-control'], 'no-store');
  const head = await ask('HEAD', '/app.js');
  assert.deepEqual([head.status, head.buf.length], [200, 0]);
  assert.equal(Number(head.headers['content-length']), fs.statSync(path.join(ROOT, 'public', 'app.js')).size);
});

test('parts of a file (video seeking) and files closed after an interrupted load', async () => {
  const { sendFile } = await import('../server/files.js');
  const file = path.join(state, 'video.mp4');
  const data = Buffer.from(Array.from({ length: 3_000_000 }, (_, i) => i % 251));
  fs.writeFileSync(file, data);
  const s = http.createServer((req, res) => { sendFile(req, res, file); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  const u = `http://127.0.0.1:${s.address().port}/`;
  const part = async (range, more = {}) => { const r = await fetch(u, { headers: { range, ...more } }); return [r.status, r.headers.get('content-range'), Buffer.from(await r.arrayBuffer())]; };
  let [st, cr, b] = await part('bytes=100-199');
  assert.deepEqual([st, cr], [206, 'bytes 100-199/3000000']);
  assert.ok(b.equals(data.subarray(100, 200)));
  [st, cr, b] = await part('bytes=-10');
  assert.deepEqual([st, cr], [206, 'bytes 2999990-2999999/3000000']);
  assert.ok(b.equals(data.subarray(-10)));
  assert.equal((await part('bytes=2999999-'))[2].length, 1);
  assert.deepEqual((await part('bytes=3000000-')).slice(0, 2), [416, 'bytes */3000000']);
  for (const odd of ['bytes=-', 'bytes=0-1,5-6', 'lines=1-2']) assert.equal((await part(odd))[0], 200, odd);
  assert.equal((await part('bytes=0-9', { 'if-range': '"an-older-version"' }))[0], 200, 'the file changed: send all of it');
  const open = new Set();
  const real = fs.createReadStream;
  fs.createReadStream = (...a) => { const x = real(...a); open.add(x); x.on('close', () => open.delete(x)); return x; };
  for (let i = 0; i < 10; i++) await new Promise((resolve) => { const req = http.get(u, (res) => res.once('data', () => { req.destroy(); resolve(); })); });
  await new Promise((r) => setTimeout(r, 300));
  fs.createReadStream = real;
  assert.equal(open.size, 0, 'files left open');
  s.closeAllConnections(); s.close();
});

test('the build value changes with public/ and stays the same otherwise', async () => {
  const a = (await get('/api/state')).json().build;
  assert.match(a, /^[0-9a-f]{10}$/);
  assert.equal((await get('/api/state')).json().build, a);
  const { buildId } = await import('../server/files.js');
  const t = Date.now();
  assert.equal(buildId(t), a, 'the same files give the same value in another process');
  assert.equal(buildId(t + 10_000), a);
});
