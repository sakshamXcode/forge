import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { venvDirs, venvPython, excludeVenvs } from '../server/venv.js';
import { commitAndPush } from '../server/git.js';
import { findVenvPython } from '../server/checks.js';

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-venv-'));
const put = (f, s = '') => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
const sh = (cwd, ...a) => { const r = spawnSync('git', a, { cwd, encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
const makeVenv = (d) => { put(path.join(d, 'pyvenv.cfg'), 'home = x'); put(path.join(d, 'Scripts', 'python.exe')); put(path.join(d, 'Lib', 'site-packages', 'pip', 'main.py'), 'x = 1'); };
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

test('a virtual environment is found by its marker, not its name', () => {
  const repo = path.join(tmp, 'names');
  put(path.join(repo, 'backend', 'stackscout', 'text.py'));
  assert.deepEqual(venvDirs(repo), []);
  assert.equal(venvPython(repo), null);
  assert.equal(findVenvPython(repo).venv, false);
  makeVenv(path.join(repo, 'tools-env')); makeVenv(path.join(repo, 'backend', '.myenv'));
  assert.deepEqual(venvDirs(repo), ['backend/.myenv', 'tools-env']);
  assert.equal(findVenvPython(repo).python, path.join(repo, 'backend', '.myenv', 'Scripts', 'python.exe'));
  makeVenv(path.join(repo, 'backend', '.venv'));
  assert.equal(venvDirs(repo)[0], 'backend/.venv', 'the usual name wins when both exist');
});

test('the autosave pushes the work and never the virtual environment', async () => {
  const remote = path.join(tmp, 'remote.git'); const repo = path.join(tmp, 'repo');
  sh(tmp, 'init', '-q', '--bare', remote); sh(tmp, 'init', '-q', '-b', 'main', repo);
  sh(repo, 'config', 'user.name', 'Test'); sh(repo, 'config', 'user.email', 'test@example.com'); sh(repo, 'remote', 'add', 'origin', remote);
  put(path.join(repo, 'backend', 'app.py'), 'print(1)\n'); makeVenv(path.join(repo, 'backend', '.myenv'));
  const r = await commitAndPush(repo, 'autosave');
  assert.ok(r.ok, r.error);
  assert.match(r.log.join('\n'), /left out virtual environment \/backend\/\.myenv\//);
  assert.equal(sh(repo, 'ls-tree', '-r', '--name-only', 'origin/main'), 'backend/app.py');
  assert.deepEqual(excludeVenvs(repo), [], 'written once');
  assert.ok(fs.existsSync(path.join(repo, 'backend', '.myenv', 'pyvenv.cfg')), 'still on disk');
});

test('Forge\'s own checkpoint tests never reach the learner\'s commits, even when a run is cut off', async () => {
  const { excludeLocal } = await import('../server/venv.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-ex-'));
  spawnSync('git', ['init', '-q', dir], { windowsHide: true });
  assert.deepEqual(excludeLocal(dir, ['/frontend/src/__forge__/']), ['/frontend/src/__forge__/']);
  assert.deepEqual(excludeLocal(dir, ['/frontend/src/__forge__/']), []);
  fs.mkdirSync(path.join(dir, 'frontend', 'src', '__forge__', 'day-03'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'frontend', 'src', '__forge__', 'day-03', 'x.test.ts'), '');
  assert.equal(spawnSync('git', ['status', '--porcelain'], { cwd: dir, encoding: 'utf8', windowsHide: true }).stdout, '');
});
