// Real terminals in the page: the computer's own shell, in the learner's project, with the project's Python environment switched on.
// A terminal belongs to Forge, not to the window: it keeps running while another page is open and shows what it wrote meanwhile.
// node-pty is an optional package with a ready-made program for Windows and macOS; without it everything else still works.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { SAFE, inside } from './files.js';
import { venvPython } from './venv.js';
import { repoRoot } from './repo.js';
import { log } from './log.js';

const KEEP = 200_000; // letters a terminal remembers for a window that comes back
const MOST = 6;
const terms = new Map(); // id -> { id, shell, pty, text, readers, over }
let last = 0;
const bad = (m, status = 400) => Object.assign(new Error(m), { status });

let pty = null;
async function library() {
  if (pty) return pty;
  try { const m = await import('node-pty'); pty = m.default || m; return pty; } catch (e) { log('terminal', `node-pty is missing: ${e.message.split('\n')[0]}`); throw bad('The terminal needs the package node-pty. Run "npm install" in the Forge folder once, then start Forge again.', 501); }
}
/** Git may be installed anywhere; where git.exe is found, its bash stands next to it. */
const GIT_BASH = process.platform === 'win32' ? [...[process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, 'Programs')].filter(Boolean).map((d) => path.join(d, 'Git')),
  ...(process.env.PATH || process.env.Path || '').split(';').filter((d) => d && fs.existsSync(path.join(d, 'git.exe'))).flatMap((d) => [path.resolve(d, '..'), path.resolve(d, '../..')])].map((d) => path.join(d, 'bin', 'bash.exe')).find((p) => fs.existsSync(p)) : null;
/** The shells of this computer: [{ id, name }], the usual one first. */
export const shells = () => (process.platform === 'win32' ? [{ id: 'powershell', name: 'PowerShell' }, ...(GIT_BASH ? [{ id: 'bash', name: 'Git Bash' }] : [])] : [{ id: 'shell', name: path.basename(process.env.SHELL || 'sh') }]);
function program(id) {
  if (process.platform !== 'win32') return [process.env.SHELL || '/bin/sh', ['-l']];
  return id === 'bash' && GIT_BASH ? [GIT_BASH, ['--login', '-i']] : ['powershell.exe', ['-NoLogo']];
}
/** The project's environment as if it had been activated, and nothing of Forge's own settings. Python is left as it is on this computer: a file read without encoding= has to fail here as it fails everywhere. */
function surroundings(repo) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(FORGE|CLAUDE|ANTHROPIC|GIT_CONFIG|npm_)/i.test(k)));
  const v = venvPython(repo); const key = Object.keys(env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  if (v) { env.VIRTUAL_ENV = path.join(repo, v.dir); env[key] = `${path.dirname(v.python)}${path.delimiter}${env[key] || ''}`; }
  return { ...env, CHERE_INVOKING: '1', TERM: 'xterm-256color', COLORTERM: 'truecolor' };
}
const size = (n, low, high, usual) => Math.min(high, Math.max(low, Math.round(Number(n)) || usual));
const tell = (t, ev) => { const data = `data: ${JSON.stringify(ev)}\n\n`; for (const r of t.readers) { if (r.writableLength > 4_000_000) { t.readers.delete(r); r.destroy(); } else r.write(data); } };
const bare = (t) => ({ id: t.id, shell: t.shell, name: t.name, over: t.over });
export const list = () => ({ shells: shells(), terminals: [...terms.values()].map(bare) });

export async function open({ shell, cols, rows } = {}) {
  const lib = await library(); const repo = repoRoot();
  for (const t of terms.values()) if (t.over) terms.delete(t.id);
  if (terms.size >= MOST) throw bad(`There are ${MOST} terminals already. Close one first.`, 409);
  const kind = shells().find((x) => x.id === shell) || shells()[0]; const [cmd, args] = program(kind.id);
  const t = { id: String(++last), shell: kind.id, name: kind.name, text: '', readers: new Set(), over: false };
  t.pty = lib.spawn(cmd, args, { cwd: repo, cols: size(cols, 20, 400, 100), rows: size(rows, 4, 200, 24), env: surroundings(repo), name: 'xterm-256color' });
  t.pty.onData((d) => { t.text += d; if (t.text.length > KEEP * 1.3) t.text = t.text.slice(-KEEP); tell(t, { d }); });
  t.pty.onExit(({ exitCode }) => { t.over = true; tell(t, { over: exitCode }); for (const r of t.readers) r.end(); t.readers.clear(); });
  terms.set(t.id, t);
  return bare(t);
}
const one = (id) => { const t = terms.get(String(id)); if (!t) throw bad('That terminal is closed.', 404); return t; };
/** { data } types into it, { cols, rows } fits it to the window, { cwd, run } goes to a folder of the project and starts a command there. */
export function write(id, { data, cols, rows, cwd, run } = {}) {
  const t = one(id); if (t.over) throw bad('That terminal is closed.', 410);
  if (cols && rows) t.pty.resize(size(cols, 20, 400, 100), size(rows, 4, 200, 24));
  if (typeof data === 'string') t.pty.write(data);
  if (typeof run === 'string') {
    const repo = path.resolve(repoRoot()); const dir = cwd ? inside(repo, String(cwd)) : repo;
    if (!dir || !fs.existsSync(dir)) throw bad('That folder is not in your project.');
    const go = t.shell === 'powershell' ? `cd '${dir.replace(/'/g, "''")}'` : `cd '${dir.replace(/\\/g, '/').replace(/'/g, "'\\''")}'`;
    t.pty.write(`${[go, ...run.replace(/\r/g, '').split('\n').filter((l) => l.trim())].join('\r')}\r`);
  }
  return { ok: true };
}
/** Everything it has written so far, then every new piece, as long as the window listens. */
export function stream(id, req, res) {
  const t = one(id);
  res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write(`data: ${JSON.stringify({ all: t.text })}\n\n`);
  if (t.over) { res.end(`data: ${JSON.stringify({ over: 0 })}\n\n`); return; }
  t.readers.add(res); req.on('close', () => t.readers.delete(res));
}
/** Ends the shell and everything that was started in it. */
export function close(id) {
  const t = terms.get(String(id)); if (!t) return { closed: false };
  terms.delete(t.id); end(t);
  return { closed: true };
}
function end(t) {
  for (const r of t.readers) r.end(); t.readers.clear();
  if (t.over) return;
  if (process.platform === 'win32') spawn('taskkill', ['/pid', String(t.pty.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' }).on('error', () => { /* gone */ });
  else try { t.pty.kill(); } catch { /* gone */ }
}
export const stopAll = () => { for (const t of terms.values()) end(t); terms.clear(); };
setInterval(() => { for (const t of terms.values()) for (const r of t.readers) r.write(': ping\n\n'); }, 25000).unref();
