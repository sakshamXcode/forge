// Child processes that always come back. "close" only fires once every program holding the output pipe is gone, so a check that
// leaves a dev server running, or a push whose helper outlives git, would keep Forge waiting for ever. Here a child is finished
// when it has exited (plus a moment for its last output), and a limit is a limit. Every child is known, so a stop can end them.
import { spawn } from 'node:child_process';

const live = new Map(); // child -> true when a stop should let it finish (git: killing it leaves a lock behind)
const GRACE = 1500;

export function track(child, { finish = false } = {}) {
  live.set(child, finish);
  const gone = () => live.delete(child);
  child.once('exit', gone);
  child.once('error', gone);
  return child;
}

/** End a program and everything it started. */
export function killTree(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === 'win32') {
    const k = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true, stdio: 'ignore' });
    k.on('error', () => { try { child.kill(); } catch { /* gone */ } });
  } else {
    try { child.kill('SIGKILL'); } catch { /* gone */ }
  }
}

/** Calls `done(code, error)` once: on close, or shortly after exit when something else still holds the pipes. */
export function whenGone(child, done) {
  let over = false;
  const end = (code, err) => { if (over) return; over = true; child.stdout?.destroy(); child.stderr?.destroy(); done(code ?? -1, err); };
  child.on('close', (code) => end(code));
  child.on('exit', (code) => setTimeout(() => end(code), GRACE));
  child.on('error', (e) => end(-1, e));
  return end;
}

/**
 * Run a program and collect its text output. Never rejects: {code, out, err, timedOut, error}.
 * both: stderr goes into `out` too, in order. keep: characters kept (the end wins). stopAt: end the program after this much output.
 */
export function run(cmd, args = [], { cwd, env, shell = false, input, timeoutMs = 300000, keep = 400000, stopAt = Infinity, both = false, finish = false } = {}) {
  return new Promise((resolve) => {
    const r = { code: -1, out: '', err: '', timedOut: false, error: null };
    let child;
    try {
      child = track(spawn(cmd, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, shell }), { finish });
    } catch (e) { resolve({ ...r, error: e.message }); return; }
    let seen = 0;
    const add = (key) => (d) => { r[key] += d; if (r[key].length > keep * 1.5) r[key] = r[key].slice(-keep); seen += d.length; if (seen > stopAt) killTree(child); };
    child.stdout.setEncoding('utf8').on('data', add('out'));
    child.stderr.setEncoding('utf8').on('data', add(both ? 'out' : 'err'));
    const end = whenGone(child, (code, e) => { clearTimeout(timer); resolve({ ...r, code, error: e?.message || null }); });
    const timer = setTimeout(() => { r.timedOut = true; killTree(child); setTimeout(() => end(-1), 5000); }, timeoutMs);
    child.stdin.on('error', () => { /* it may exit before reading everything */ });
    child.stdin.end(input ?? '');
  });
}

/** Before Forge stops: end every program except those that should finish, and give those up to `ms`. */
export async function stopAll(ms = 8000) {
  for (const [child, finish] of live) if (!finish) killTree(child);
  const until = Date.now() + ms;
  while (live.size && Date.now() < until) await new Promise((r) => setTimeout(r, 50));
  return live.size;
}
