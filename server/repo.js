// The learner's project, opened inside Forge: its files are listed, read, saved, made, renamed and removed here, never outside the
// repository folder and never inside .git. Files on disk stay the only truth: VS Code, the Mentor and the terminal may change them at any
// time, so every save says which version it started from, and an older one never overwrites a newer one.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, statePath } from './config.js';
import { writeFileAtomic } from './store.js';
import { inside } from './files.js';
import { git, isRepo, inTurn } from './git.js';
import { run } from './proc.js';
import { venvDirs, excludeVenvs } from './venv.js';
import * as P from './progress.js';
import { log } from './log.js';

const MAX_TEXT = 1_500_000;
const MAX_FILES = 4000;
const TRASH = statePath('trash');
const bad = (m, status = 400, more = {}) => Object.assign(new Error(m), { status, ...more });
const SKIP = /(^|\/)(node_modules|__pycache__|\.next|dist|coverage|\.pytest_cache|\.ruff_cache|\.mypy_cache)(\/|$)/;

export function repoRoot() {
  const repo = loadConfig().repo;
  if (!repo || !fs.existsSync(repo)) throw bad('There is no project folder yet. Step 1 of the first mission creates it.', 404);
  return repo;
}
/** A path the page sent -> the file, or an error when it is not a place where the learner's own files live. */
function at(rel) {
  const clean = String(rel ?? '').replace(/\\/g, '/').replace(/^\.\//, '').replace(/\/+$/, '');
  const parts = clean.split('/');
  if (!clean || clean.length > 400 || path.isAbsolute(clean) || /^[a-z]:/i.test(clean) || /[\u0000-\u001f<>:"|?*]/.test(clean) || parts.some((p) => !p || p === '.' || p === '..' || /[. ]$/.test(p))) throw bad('That is not a path inside your project.');
  if (parts.some((p) => p.toLowerCase() === '.git')) throw bad('Git looks after that folder itself. Use the terminal for it.');
  const repo = repoRoot(); const file = inside(path.resolve(repo), clean);
  if (!file) throw bad('That is not a path inside your project.');
  // a link inside the project must not lead out of it: the nearest folder that exists decides
  let near = file; while (!fs.existsSync(near)) near = path.dirname(near);
  const real = fs.realpathSync.native(near); const home = fs.realpathSync.native(repo);
  if (real !== home && !real.startsWith(home + path.sep)) throw bad('That leads out of your project.');
  return { rel: clean, file, repo };
}
const versionOf = (buf) => crypto.createHash('sha1').update(buf).digest('hex').slice(0, 16);
const known = new Map(); // file -> {key, version}: looked at every few seconds while it is open
function stamp(file) {
  let st; try { st = fs.statSync(file); } catch { known.delete(file); return null; }
  if (!st.isFile()) return null;
  const key = `${st.mtimeMs}:${st.size}`;
  if (known.get(file)?.key !== key) try { known.set(file, { key, version: versionOf(fs.readFileSync(file)) }); } catch { return known.get(file)?.version ?? null; } // someone is writing it right now
  return known.get(file).version;
}

// ---------------- looking ----------------
const lines = (t) => t.split('\n').filter(Boolean).map((x) => x.replace(/\\/g, '/'));
/** { name, branch, files, other, changed }: what belongs to the project, what Git ignores (one level: folders end with "/"), and what differs from the last commit. */
export async function tree() {
  const repo = repoRoot(); const name = path.basename(repo);
  if (!isRepo(repo)) {
    const files = [];
    const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = rel ? `${rel}/${e.name}` : e.name; if (files.length >= MAX_FILES || SKIP.test(p) || e.name === '.git') continue; if (e.isDirectory()) { if (!fs.existsSync(path.join(d, e.name, 'pyvenv.cfg'))) walk(path.join(d, e.name), p); } else files.push(p); } };
    walk(repo, '');
    return { name, git: false, branch: null, files: files.sort(), other: [], changed: {} };
  }
  excludeVenvs(repo);
  const q = ['-c', 'core.quotepath=off']; const quick = { timeoutMs: 20000 };
  const [mine, ignored, st] = await Promise.all([
    git(repo, [...q, 'ls-files', '--cached', '--others', '--exclude-standard', '--deduplicate'], quick),
    git(repo, [...q, 'ls-files', '--others', '--ignored', '--exclude-standard', '--directory'], quick),
    git(repo, [...q, 'status', '--porcelain=v2', '--branch', '--untracked-files=all', '--no-renames'], quick),
  ]);
  const changed = {}; let branch = null;
  for (const l of st.out.split('\n')) {
    if (l.startsWith('# branch.head ')) branch = l.slice(14);
    else if (l.startsWith('1 ')) { const x = l.split(' '); const p = x.slice(8).join(' '); changed[p] = /D/.test(x[1]) ? 'D' : x[1][0] === 'A' ? 'A' : 'M'; } else if (l.startsWith('u ')) changed[l.split(' ').slice(10).join(' ')] = '!'; else if (l.startsWith('? ')) changed[l.slice(2)] = 'A';
  }
  const venvs = venvDirs(repo);
  return {
    name, git: true, branch, changed,
    files: lines(mine.out).filter((f) => changed[f] !== 'D').slice(0, MAX_FILES).sort(),
    other: lines(ignored.out).filter((f) => !SKIP.test(f) && !venvs.some((v) => f.startsWith(v))).slice(0, 60), // .env and friends: not in Git, but theirs to edit
  };
}

/** { path, text, version } or { path, binary } . head: the version of the last commit instead of the one on disk. */
export async function read(rel, { head = false } = {}) {
  const { rel: p, file, repo } = at(rel);
  if (head) {
    const r = await run('git', ['-c', 'core.quotepath=off', 'show', `HEAD:${p}`], { cwd: repo, timeoutMs: 20000, keep: MAX_TEXT, finish: true });
    return { path: p, text: r.code === 0 ? r.out.replace(/^\ufeff/, '') : '', missing: r.code !== 0 };
  }
  let st; try { st = await fs.promises.stat(file); } catch { throw bad(`${p} is not there any more.`, 404); }
  if (!st.isFile()) throw bad(`${p} is a folder.`);
  if (st.size > MAX_TEXT) return { path: p, binary: true, size: st.size, why: 'This file is too big to edit here.' };
  const buf = await fs.promises.readFile(file);
  if (buf.subarray(0, 8000).includes(0)) return { path: p, binary: true, size: st.size, why: 'This is not a text file.' };
  return { path: p, text: buf.toString('utf8').replace(/^\ufeff/, ''), version: versionOf(buf) };
}
/** The versions on disk of the files that are open, so that a window notices what VS Code, the Mentor or a command changed. */
export const stamps = (paths) => Object.fromEntries(String(paths || '').split('|').filter(Boolean).slice(0, 30).map((p) => { try { return [p, stamp(at(p).file)]; } catch { return [p, null]; } }));

export async function search(q) {
  const text = String(q || '').slice(0, 200); if (text.trim().length < 2) return { hits: [] };
  const repo = repoRoot();
  const r = await git(repo, ['-c', 'core.quotepath=off', 'grep', '-n', '-I', '-i', '-F', '--untracked', '--max-count=40', '-z', '-e', text], { timeoutMs: 15000 });
  const hits = r.out.split('\n').map((l) => l.split('\0')).filter((x) => x.length >= 3).slice(0, 200).map(([file, line, ...rest]) => ({ file, line: Number(line), text: rest.join(' ').trim().slice(0, 200) }));
  return { hits };
}

// ---------------- changing ----------------
/** { path, text, version }: version is what the window last read; null for a file that should not exist yet. keep: save mine although the file changed. */
export function save({ path: rel, text, version = null, keep = false } = {}) {
  const { rel: p, file } = at(rel);
  if (typeof text !== 'string') throw bad('There is no text to save.');
  if (text.length > MAX_TEXT) throw bad('That is too big to save here.', 413);
  const now = stamp(file);
  if (!keep && now !== version) throw bad(now === null ? `${p} was removed or renamed meanwhile.` : `${p} changed on disk meanwhile.`, 409);
  let bom = '';
  if (now !== null) { const fd = fs.openSync(file, 'r'); const b = Buffer.alloc(3); try { if (fs.readSync(fd, b, 0, 3, 0) === 3 && b.toString('hex') === 'efbbbf') bom = '\ufeff'; } finally { fs.closeSync(fd); } }
  writeFileAtomic(file, bom + text);
  P.touch('code');
  return { path: p, version: stamp(file) };
}
export function make({ path: rel, folder = false } = {}) {
  const { rel: p, file } = at(rel);
  if (fs.existsSync(file)) throw bad(`${p} exists already.`, 409);
  if (folder) { fs.mkdirSync(file, { recursive: true }); return { path: p, folder: true }; }
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, '', { flag: 'wx' });
  return { path: p, version: stamp(file) };
}
export function move({ from, to } = {}) {
  const a = at(from); const b = at(to);
  if (!fs.existsSync(a.file)) throw bad(`${a.rel} is not there any more.`, 404);
  if (fs.existsSync(b.file) && a.file.toLowerCase() !== b.file.toLowerCase()) throw bad(`${b.rel} exists already.`, 409);
  fs.mkdirSync(path.dirname(b.file), { recursive: true }); fs.renameSync(a.file, b.file);
  return { path: b.rel, from: a.rel };
}
/** Nothing is thrown away for good: it goes into Forge's own bin for 30 days, and "undo" brings it back. */
export function remove({ path: rel } = {}) {
  const { rel: p, file } = at(rel);
  if (!fs.existsSync(file)) throw bad(`${p} is not there any more.`, 404);
  const undo = intoTheBin(p, file);
  fs.rmSync(file, { recursive: true, maxRetries: 4, retryDelay: 60 });
  log('repo', `removed ${p} (kept in state/trash/${undo})`);
  return { path: p, undo };
}
function intoTheBin(rel, file) {
  const id = `${Date.now()}-${crypto.randomBytes(3).toString('hex')}`; const box = path.join(TRASH, id);
  fs.mkdirSync(box, { recursive: true });
  fs.cpSync(file, path.join(box, 'kept'), { recursive: true }); fs.writeFileSync(path.join(box, 'from.json'), JSON.stringify({ path: rel, at: new Date().toISOString() }));
  for (const d of fs.readdirSync(TRASH)) if (Number(d.split('-')[0]) < Date.now() - 30 * 86400000) fs.rmSync(path.join(TRASH, d), { recursive: true, force: true });
  return id;
}
export function restore({ undo } = {}) {
  const id = String(undo || ''); const box = path.join(TRASH, id);
  if (!/^\d+-[0-9a-f]{6}$/.test(id) || !fs.existsSync(box)) throw bad('That cannot be brought back any more.', 404);
  const { rel: p, file } = at(JSON.parse(fs.readFileSync(path.join(box, 'from.json'), 'utf8')).path);
  if (fs.existsSync(file)) intoTheBin(p, file); // what is there now is kept too
  fs.mkdirSync(path.dirname(file), { recursive: true }); fs.cpSync(path.join(box, 'kept'), file, { recursive: true, force: true });
  known.delete(file);
  return { path: p };
}
/** One file back to the last commit. What was there is kept in the bin first. */
export async function discard({ path: rel } = {}) {
  const { rel: p, file, repo } = at(rel);
  const inHead = (await git(repo, ['cat-file', '-e', `HEAD:${p}`])).code === 0;
  if (!inHead) return remove({ path: p });
  const undo = fs.existsSync(file) ? intoTheBin(p, file) : null;
  const r = await inTurn(repo, () => git(repo, ['checkout', 'HEAD', '--', p]));
  if (r.code !== 0) throw bad(r.err || 'Git could not do that.', 500);
  known.delete(file);
  return { path: p, undo };
}
/** Bring in what is on GitHub, only when nothing has to be mixed. */
export async function pull() {
  const repo = repoRoot(); const r = await inTurn(repo, () => git(repo, ['pull', '--ff-only'], { timeoutMs: 120000 }));
  return { ok: r.code === 0, text: (r.code === 0 ? r.out : r.err || r.out).slice(0, 800) };
}

/** How a file is run, and from which folder: a module of a package needs the folder above the package. */
export function howToRun(rel) {
  const { rel: p, file, repo } = at(rel); const dir = path.posix.dirname(p); const name = path.posix.basename(p);
  const up = (d) => (d === '.' ? '' : d);
  if (/(^test_.*|_test)\.py$/.test(name)) { const top = dir.split('/')[0]; const from = fs.existsSync(path.join(repo, top, 'pyproject.toml')) || venvDirs(repo).some((v) => v.startsWith(`${top}/`)) ? top : ''; return { cwd: from, cmd: `python -m pytest ${from ? p.slice(from.length + 1) : p} -q`, shell: '' }; }
  if (name.endsWith('.py')) {
    const parts = [name.replace(/\.py$/, '')]; let d = path.dirname(file); let r = dir;
    while (fs.existsSync(path.join(d, '__init__.py')) && d !== path.resolve(repo)) { parts.unshift(path.basename(d)); d = path.dirname(d); r = path.posix.dirname(r); }
    return parts.length > 1 ? { cwd: up(r), cmd: `python -m ${parts.filter((x, i) => x !== '__init__' || i < parts.length - 1).join('.')}`, shell: '' } : { cwd: up(dir), cmd: `python ${name}`, shell: '' };
  }
  if (/\.(mjs|js|ts)$/.test(name) && !/\.(test|spec)\./.test(name)) return { cwd: up(dir), cmd: `node ${name}`, shell: '' };
  if (/\.(test|spec)\.[jt]sx?$/.test(name)) { const top = dir.split('/')[0]; return { cwd: top === '.' ? '' : top, cmd: `npx vitest run ${p.slice(top.length + 1)}`, shell: '' }; }
  return null;
}
