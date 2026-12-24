// Python virtual environments in a project, whatever the learner called them (.venv, venv, .myenv ...): `python -m venv` always
// writes pyvenv.cfg, so that file is the marker. Checks run with their Python; the Code Map and the autosave leave them alone.
import fs from 'node:fs';
import path from 'node:path';

const dirs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && e.name !== '.git' && e.name !== 'node_modules').map((e) => e.name); } catch { return []; } };
const isVenv = (d) => fs.existsSync(path.join(d, 'pyvenv.cfg'));

/** Relative paths with forward slashes, e.g. ['backend/.venv']: in the repo folder or one folder down, backend/ first. */
export function venvDirs(repo) {
  const out = [];
  for (const top of dirs(repo)) {
    if (isVenv(path.join(repo, top))) { out.push(top); continue; }
    for (const sub of dirs(path.join(repo, top))) if (isVenv(path.join(repo, top, sub))) out.push(`${top}/${sub}`);
  }
  const rank = (p) => (p === 'backend/.venv' ? 0 : p.startsWith('backend/') ? 1 : 2);
  return out.sort((a, b) => rank(a) - rank(b));
}

export function venvPython(repo) {
  for (const dir of venvDirs(repo)) {
    for (const exe of [['Scripts', 'python.exe'], ['bin', 'python']]) { const p = path.join(repo, dir, ...exe); if (fs.existsSync(p)) return { python: p, dir }; }
  }
  return null;
}

/** Keep virtual environments out of every commit, through this copy's own .git/info/exclude (the project's files stay untouched). */
export const excludeVenvs = (repo) => excludeLocal(repo, venvDirs(repo).map((d) => `/${d}/`));

/** Add lines to .git/info/exclude (once). Returns the ones that were new. */
export function excludeLocal(repo, lines) {
  const info = path.join(repo, '.git', 'info');
  if (!fs.existsSync(path.join(repo, '.git', 'HEAD'))) return [];
  const file = path.join(info, 'exclude');
  const now = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  const have = new Set(now.split(/\r?\n/));
  const add = lines.filter((l) => !have.has(l));
  if (add.length) { fs.mkdirSync(info, { recursive: true }); fs.appendFileSync(file, `${now && !now.endsWith('\n') ? '\n' : ''}${add.join('\n')}\n`); }
  return add;
}
