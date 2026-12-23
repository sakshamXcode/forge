// Small git helpers used by checks, the Build page and the nightly sync.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { excludeVenvs } from './venv.js';

export function git(repo, args, { timeoutMs = 120000, env } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let err = '';
    const child = spawn('git', args, {
      cwd: repo, windowsHide: true,
      env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', LC_ALL: 'C.UTF-8', ...env },
    });
    const timer = setTimeout(() => { try { child.kill(); } catch { /* */ } }, timeoutMs);
    child.stdout.on('data', (d) => { out += d.toString('utf8'); });
    child.stderr.on('data', (d) => { err += d.toString('utf8'); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out, err: err + e.message }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code, out: out.trim(), err: err.trim() }); });
  });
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
    branch: head, noRemote: !url, remote: url, noUpstream: !up, ahead, behind,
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

/** Stage everything, commit if needed, push. Returns a log of what happened. */
export async function commitAndPush(repo, message) {
  const log = [];
  const kept = excludeVenvs(repo);
  if (kept.length) log.push(`left out virtual environment ${kept.join(', ')}`);
  const add = await git(repo, ['add', '-A']);
  log.push(`git add -A -> ${add.code}`);
  const staged = await git(repo, ['diff', '--cached', '--quiet']);
  if (staged.code === 1) {
    const c = await git(repo, ['commit', '-m', message]);
    log.push(`git commit -> ${c.code} ${c.out.split('\n')[0] || c.err}`);
    if (c.code !== 0) return { ok: false, log, error: c.err || c.out };
  } else {
    log.push('nothing new to commit');
  }
  const s = await syncStatus(repo);
  if (s.noRemote) return { ok: false, log, error: 'No GitHub remote (origin) configured' };
  const args = s.noUpstream ? ['push', '-u', 'origin', s.branch || 'main'] : ['push'];
  const p = await git(repo, args, { timeoutMs: 180000 });
  log.push(`git ${args.join(' ')} -> ${p.code} ${(p.err || p.out).split('\n').slice(-1)[0] || ''}`);
  const pt = await git(repo, ['push', '--tags'], { timeoutMs: 120000 });
  log.push(`git push --tags -> ${pt.code}`);
  return { ok: p.code === 0, log, error: p.code === 0 ? undefined : (p.err || p.out) };
}

export async function fetch(repo) {
  return git(repo, ['fetch', '--quiet', 'origin'], { timeoutMs: 60000 });
}
