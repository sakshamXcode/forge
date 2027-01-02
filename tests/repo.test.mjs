// The project opened inside Forge: what the editor may read and write, that nothing is overwritten or lost, and how the Mentor opens places in it.
import { test, before, beforeEach } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const dir = tmpDir('forge-repo-'); const repo = path.join(dir, 'product'); const state = path.join(dir, 'state');
fs.mkdirSync(state, { recursive: true }); process.env.FORGE_STATE_DIR = state; process.env.FORGE_NO_NOTIFY = '1';
const C = await import('../server/config.js'); const R = await import('../server/repo.js'); const CMD = await import('../server/command.js');
const g = (...a) => execFileSync('git', ['-C', repo, '-c', 'user.name=T', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
const put = (p, t) => { const f = path.join(repo, p); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); return f; };
const disk = (p) => fs.readFileSync(path.join(repo, p), 'utf8');
const status = (fn) => { try { fn(); } catch (e) { return e.status; } return 200; };
const later = async (p) => { try { await p; } catch (e) { return e.status; } return 200; };

before(() => {
  fs.mkdirSync(repo); execFileSync('git', ['init', '-q', '-b', 'main', repo]); g('config', 'core.autocrlf', 'false');
  put('.gitignore', '.env\n__pycache__/\n.venv/\n'); put('.env', 'KEY=secret'); put('backend/app/__init__.py', ''); put('backend/app/jobs.py', 'def load():\n    return 1\n'); put('backend/app/grüße.py', 'x = 1\n'); put('backend/test_jobs.py', 'def test(): pass\n'); put('tool.mjs', 'export {};\n'); put('backend/.venv/pyvenv.cfg', 'home = x\n'); put('backend/.venv/lib/big.py', 'x');
  g('add', '-A'); g('commit', '-qm', 'first'); C.patchConfig({ repo });
});
beforeEach(() => { g('checkout', '-q', '--', '.'); g('clean', '-qfd'); });

test('the tree shows what belongs to the project, what changed, and the ignored files that are theirs, never the environment', async () => {
  put('backend/app/jobs.py', 'changed\n'); put('backend/app/new.py', ''); fs.rmSync(path.join(repo, 'tool.mjs'));
  const t = await R.tree();
  assert.equal(t.name, 'product'); assert.equal(t.branch, 'main'); assert.ok(t.files.includes('backend/app/grüße.py'), 'names with umlauts arrive whole');
  assert.deepEqual(t.changed, { 'backend/app/jobs.py': 'M', 'backend/app/new.py': 'A', 'tool.mjs': 'D' }); assert.ok(!t.files.includes('tool.mjs'));
  assert.deepEqual(t.other, ['.env']); assert.ok(![...t.files, ...t.other].some((f) => /\.venv|\.git\//.test(f)));
});

test('a path can only be a file inside the project', async () => {
  fs.writeFileSync(path.join(dir, 'outside.txt'), 'no');
  for (const p of ['../outside.txt', 'backend/../../outside.txt', '..\\outside.txt', path.join(dir, 'outside.txt'), '/etc/passwd', 'C:/Windows/win.ini', '.git/config', 'backend/.GIT/x', '', '.', 'a\0b', 'nul:', 'x./y', 'a//b']) {
    assert.equal(await later(R.read(p)), 400, `read ${JSON.stringify(p)}`); assert.equal(status(() => R.save({ path: p, text: 'x', version: null })), 400, `save ${JSON.stringify(p)}`);
    assert.equal(status(() => R.remove({ path: p })), 400); assert.equal(status(() => R.move({ from: 'tool.mjs', to: p })), 400);
  }
  let linked = true; try { fs.symlinkSync(dir, path.join(repo, 'way-out'), 'junction'); } catch { linked = false; } // a link that leads out is not a way out
  if (linked) { assert.equal(await later(R.read('way-out/outside.txt')), 400); assert.equal(status(() => R.save({ path: 'way-out/new.txt', text: 'x', version: null })), 400); fs.unlinkSync(path.join(repo, 'way-out')); }
  assert.equal(fs.readFileSync(path.join(dir, 'outside.txt'), 'utf8'), 'no'); assert.ok(!fs.existsSync(path.join(dir, 'new.txt')));
});

test('a save says which version it started from: a newer file on disk is never overwritten unasked', async () => {
  const f = await R.read('backend/app/jobs.py'); const a = R.save({ path: f.path, text: 'mine 1\n', version: f.version }); assert.equal(disk(f.path), 'mine 1\n'); assert.notEqual(a.version, f.version);
  put(f.path, 'from VS Code\n');
  assert.equal(status(() => R.save({ path: f.path, text: 'mine 2\n', version: a.version })), 409); assert.equal(disk(f.path), 'from VS Code\n');
  assert.deepEqual(Object.keys(R.stamps(`${f.path}|nothing.py|../x`)), [f.path, 'nothing.py', '../x']); assert.notEqual(R.stamps(f.path)[f.path], a.version); assert.equal(R.stamps('nothing.py')['nothing.py'], null);
  R.save({ path: f.path, text: 'mine 2\n', version: a.version, keep: true }); assert.equal(disk(f.path), 'mine 2\n', 'only when they say so');
  fs.rmSync(path.join(repo, f.path)); assert.equal(status(() => R.save({ path: f.path, text: 'x', version: a.version })), 409, 'a file that was removed does not come back by itself');
});

test('line ends, a byte order mark and big or binary files are respected', async () => {
  put('win.txt', '\ufeffone\r\ntwo\r\n'); const w = await R.read('win.txt'); assert.equal(w.text, 'one\r\ntwo\r\n'); R.save({ path: 'win.txt', text: 'one\r\n2\r\n', version: w.version }); assert.equal(disk('win.txt'), '\ufeffone\r\n2\r\n');
  fs.writeFileSync(path.join(repo, 'pic.png'), Buffer.from([137, 80, 0, 1])); assert.equal((await R.read('pic.png')).binary, true);
  put('huge.json', 'x'.repeat(1_600_000)); const h = await R.read('huge.json'); assert.equal(h.text, undefined); assert.match(h.why, /too big/);
});

test('new files and folders, moving, removing and bringing back', async () => {
  assert.equal(R.make({ path: 'a/b/c.py' }).path, 'a/b/c.py'); assert.equal(disk('a/b/c.py'), ''); assert.equal(status(() => R.make({ path: 'a/b/c.py' })), 409);
  put('a/b/c.py', 'work\n'); R.move({ from: 'a/b/c.py', to: 'd/e.py' }); assert.equal(disk('d/e.py'), 'work\n'); assert.equal(status(() => R.move({ from: 'd/e.py', to: 'tool.mjs' })), 409); assert.equal(disk('tool.mjs'), 'export {};\n');
  const gone = R.remove({ path: 'd/e.py' }); assert.ok(!fs.existsSync(path.join(repo, 'd/e.py'))); put('d/e.py', 'typed since\n'); R.restore({ undo: gone.undo }); assert.equal(disk('d/e.py'), 'work\n');
  assert.ok(fs.readdirSync(path.join(state, 'trash')).some((x) => fs.readFileSync(path.join(state, 'trash', x, 'kept'), 'utf8') === 'typed since\n'), 'what was in the way is kept too');
  for (const undo of ['../..', '1-zzzzzz', '', null]) assert.equal(status(() => R.restore({ undo })), 404);
});

test('back to the last commit, with a way back; the last commit can be read beside it', async () => {
  put('backend/app/jobs.py', 'half an hour of work\n'); assert.equal((await R.read('backend/app/jobs.py', { head: true })).text, 'def load():\n    return 1\n');
  const d = await R.discard({ path: 'backend/app/jobs.py' }); assert.equal(disk('backend/app/jobs.py').replace(/\r/g, ''), 'def load():\n    return 1\n'); R.restore({ undo: d.undo }); assert.equal(disk('backend/app/jobs.py'), 'half an hour of work\n');
  put('fresh.py', 'x\n'); const n = await R.discard({ path: 'fresh.py' }); assert.ok(!fs.existsSync(path.join(repo, 'fresh.py'))); R.restore({ undo: n.undo }); assert.equal(disk('fresh.py'), 'x\n');
});

test('words are found in the files, and every file is run from the right folder', async () => {
  put('notes.md', 'Return ONE thing\n'); const { hits } = await R.search('return'); assert.deepEqual(hits.map((h) => [h.file, h.line]).sort(), [['backend/app/jobs.py', 2], ['notes.md', 1]]); assert.deepEqual((await R.search('-e x')).hits, [], 'a word is never an option of git'); assert.deepEqual((await R.search('x')).hits, []);
  assert.deepEqual(R.howToRun('backend/app/jobs.py'), { cwd: 'backend', cmd: 'python -m app.jobs', shell: '' }); assert.deepEqual(R.howToRun('backend/test_jobs.py'), { cwd: 'backend', cmd: 'python -m pytest test_jobs.py -q', shell: '' });
  assert.deepEqual(R.howToRun('tool.mjs'), { cwd: '', cmd: 'node tool.mjs', shell: '' }); assert.equal(R.howToRun('notes.md'), null);
});

test('the Mentor opens a file, a step or a passage; anything else in such a command is refused', () => {
  assert.deepEqual(CMD.uiCommand({ action: 'code', file: 'backend\\app\\jobs.py', line: '8', to: 3, text: ' Look here ', more: 1 }), { action: 'code', file: 'backend/app/jobs.py', line: 8, to: 8, text: 'Look here' });
  for (const file of ['../x.py', 'a/../../x', '/etc/passwd', 'C:/x.py', '.git/config', '']) assert.throws(() => CMD.uiCommand({ action: 'code', file }), undefined, file);
  assert.deepEqual(CMD.uiCommand({ action: 'step', n: '2' }), { action: 'step', n: 2 }); assert.throws(() => CMD.uiCommand({ action: 'step', n: 'all' })); assert.throws(() => CMD.uiCommand({ action: 'lesson' }));
});

test('a question carries the place in the code; what looks like a key is left out', () => {
  const t = CMD.screenContext({ page: '/build', title: 'The mission', code: { step: '2 of 8: Write load_jobs()', file: 'backend/app/jobs.py', line: 8, at: 'data = json.loads(path)', problems: [{ line: 8, text: 'not a str' }], terminal: 'PS> echo ghp_abcdefghijklmnopqrstuvwxyz0123456789' } });
  assert.match(t, /2 of 8/); assert.match(t, /backend\/app\/jobs\.py/); assert.match(t, /line 8/); assert.match(t, /not a str/); assert.doesNotMatch(t, /ghp_abcdefghijkl/);
});
