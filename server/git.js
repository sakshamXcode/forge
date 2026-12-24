// Small git helpers used by checks, the Build page and the nightly sync.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { excludeVenvs } from './venv.js';
import { run } from './proc.js';
import { readSecrets } from './config.js';

// core.fsync=all: git normally leaves new objects in the write cache, and a power cut then leaves a commit full of zeros
const QUIET = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LC_ALL: 'C.UTF-8', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.fsync', GIT_CONFIG_VALUE_0: 'all' };

/** Sign in to github.com with a token, for one command, through the environment (other programs can read a command line). */
const signIn = (token) => (token ? { GIT_CONFIG_COUNT: '2', GIT_CONFIG_KEY_1: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_1: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString('base64')}` } : {});

export async function git(repo, args, { timeoutMs = 120000, env, token } = {}) {
  const r = await run('git', args, { cwd: repo, timeoutMs, keep: 4_000_000, finish: true, env: { ...QUIET, ...signIn(token), ...env } });
  const note = r.timedOut ? `git ${args[0]} took longer than ${Math.round(timeoutMs / 1000)} s and was stopped` : r.error || '';
  return { code: r.timedOut ? -1 : r.code, out: r.out.trim(), err: [r.err.trim(), note].filter(Boolean).join('\n') };
}

export const isRepo = (repo) => fs.existsSync(path.join(repo, '.git'));

export async function currentBranch(repo) {
  const r = await git(repo, ['rev-parse', '--abbrev-ref', 'HEAD']);
  return r.code === 0 ? r.out : null;
}

export async function commitsSince(repo, since) {
  // since: Date
  const r = await git(repo, ['rev-list', '--count', `--since=${since.toISOString()}`, '--all']);
  return r.code === 0 ? Number(r.out) || 0 : 0;
}

export async function commitCount(repo) {
  const r = await git(repo, ['rev-list', '--count', 'HEAD']);
  return r.code === 0 ? Number(r.out) || 0 : 0;
}

export async function remoteUrl(repo) {
  const r = await git(repo, ['remote', 'get-url', 'origin']);
  return r.code === 0 ? r.out : null;
}

/** ahead/behind relative to the upstream as last fetched + dirty flag. */
export async function syncStatus(repo) {
  const url = await remoteUrl(repo);
  const st = await git(repo, ['status', '--porcelain=v2', '--branch']);
  const lines = st.out.split('\n');
  const head = (lines.find((l) => l.startsWith('# branch.head ')) || '').slice(14);
  const up = lines.find((l) => l.startsWith('# branch.upstream '));
  const ab = lines.find((l) => l.startsWith('# branch.ab '));
  let ahead = 0;
  let behind = 0;
  if (ab) {
    const m = ab.match(/\+(\d+) -(\d+)/);
    if (m) { ahead = Number(m[1]); behind = Number(m[2]); }
  }
  const changes = lines.filter((l) => l && !l.startsWith('#'));
  // porcelain v2: "1 XY ... path", "2 XY ... path\torig", "? path", "! path"
  const sample = changes.slice(0, 3).map((l) => (l.startsWith('?') ? l.slice(2) : l.split(' ').slice(8).join(' ').split('\t')[0]));
  return {
    branch: head, noRemote: !url, remote: url && url.replace(/\/\/[^/@]+@/, '//'), noUpstream: !up, ahead, behind,
    dirty: changes.length > 0, changedFiles: changes.length, changedSample: sample,
  };
}

export async function lastCommit(repo) {
  const r = await git(repo, ['log', '-1', '--format=%H%x1f%s%x1f%cI']);
  if (r.code !== 0 || !r.out) return null;
  const [hash, subject, date] = r.out.split('\x1f');
  return { hash: hash.slice(0, 8), subject, date };
}

export async function recentCommits(repo, n = 10) {
  const r = await git(repo, ['log', `-${n}`, '--format=%h%x1f%s%x1f%cI']);
  if (r.code !== 0 || !r.out) return [];
  return r.out.split('\n').map((l) => { const [hash, subject, date] = l.split('\x1f'); return { hash, subject, date }; });
}

export async function hasTag(repo, tag) {
  const r = await git(repo, ['tag', '--list', tag]);
  return r.code === 0 && r.out.split('\n').includes(tag);
}

export async function remoteHasTag(repo, tag) {
  const r = await git(repo, ['ls-remote', '--tags', 'origin', `refs/tags/${tag}`], { timeoutMs: 30000 });
  return r.code === 0 && r.out.includes(`refs/tags/${tag}`);
}

export async function branchMatches(repo, pattern) {
  const r = await git(repo, ['branch', '-a', '--format=%(refname:short)']);
  const re = new RegExp(pattern);
  return r.code === 0 && r.out.split('\n').some((b) => re.test(b));
}

const stamp = (d) => { const z = -d.getTimezoneOffset(); const p = (n) => String(Math.abs(Math.trunc(n))).padStart(2, '0'); return `${Math.floor(d / 1000)} ${z < 0 ? '-' : '+'}${p(z / 60)}${p(z % 60)}`; }; // git's own format, with the local time zone
const turns = new Map(); // repo -> the job that is using it
/** One commit job at a time per repository: two at once (a double click, or the nightly sync during a push) fail on git's own lock. */
export function inTurn(repo, job) {
  const mine = (turns.get(repo) || Promise.resolve()).then(job);
  const done = mine.catch(() => {});
  turns.set(repo, done);
  done.then(() => { if (turns.get(repo) === done) turns.delete(repo); });
  return mine;
}

/** A power cut in the middle of a commit leaves .git/index.lock behind and every later commit fails. A lock older than the last start of this PC has no owner. */
export function clearStaleLocks(repo) {
  const boot = Date.now() - os.uptime() * 1000 - 5000;
  const gone = [];
  const look = (rel, depth) => {
    let list = [];
    try { list = fs.readdirSync(path.join(repo, '.git', rel), { withFileTypes: true }); } catch { return; }
    for (const e of list) {
      const p = path.posix.join(rel, e.name);
      if (e.isDirectory()) { if (depth > 0 && (rel || e.name === 'refs')) look(p, depth - 1); } else if (e.name.endsWith('.lock')) {
        const f = path.join(repo, '.git', p);
        try { if (fs.statSync(f).mtimeMs < boot) { fs.rmSync(f); gone.push(p); } } catch { /* in use after all */ }
      }
    }
  };
  look('', 5);
  return gone;
}

/** Stage everything, commit if needed, push. Returns a log of what happened. date: when the work was done, if that was not now. */
export const commitAndPush = (repo, message, opts) => inTurn(repo, () => commitAndPushNow(repo, message, opts));
async function commitAndPushNow(repo, message, { date } = {}) {
  const log = [];
  const stale = clearStaleLocks(repo);
  if (stale.length) log.push(`removed ${stale.join(', ')} left by a power cut`);
  const kept = excludeVenvs(repo);
  if (kept.length) log.push(`left out virtual environment ${kept.join(', ')}`);
  const add = await git(repo, ['add', '-A']);
  log.push(`git add -A -> ${add.code}`);
  const staged = await git(repo, ['diff', '--cached', '--quiet']);
  if (staged.code === 1) {
    const c = await git(repo, ['commit', '-m', message], date ? { env: { GIT_AUTHOR_DATE: stamp(date), GIT_COMMITTER_DATE: stamp(date) } } : {});
    log.push(`git commit -> ${c.code} ${c.out.split('\n')[0] || c.err}`);
    if (c.code !== 0) return { ok: false, log, error: c.err || c.out };
  } else {
    log.push('nothing new to commit');
  }
  const s = await syncStatus(repo);
  if (s.noRemote) return { ok: false, log, error: 'No GitHub remote (origin) configured' };
  const args = s.noUpstream ? ['push', '-u', 'origin', s.branch || 'main'] : ['push'];
  let p = await git(repo, args, { timeoutMs: 180000 });
  // set up with a pasted token: Git itself has no login for GitHub, so use the stored one
  const token = p.code !== 0 && /https:\/\/github\.com\//.test(s.remote) && /could not read Username|Authentication failed|terminal prompts disabled|40[13]/i.test(p.err) ? readSecrets().githubToken : null;
  if (token) p = await git(repo, args, { timeoutMs: 180000, token });
  log.push(`git ${args.join(' ')} -> ${p.code} ${(p.err || p.out).split('\n').slice(-1)[0] || ''}`);
  const pt = await git(repo, ['push', '--tags'], { timeoutMs: 120000, token });
  log.push(`git push --tags -> ${pt.code}`);
  return { ok: p.code === 0, log, error: p.code === 0 ? undefined : (p.err || p.out) };
}

export async function fetch(repo) {
  return git(repo, ['fetch', '--quiet', 'origin'], { timeoutMs: 60000 });
}
