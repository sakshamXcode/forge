// Change queue: every change to Forge (asked through the mentor or made any other way) becomes a local commit;
// commits not yet published wait in a queue; "Publish" replays each one as its own commit in the public copy
// (sanitised by tools/export-public.mjs) and pushes it.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, statePath } from './config.js';
import { readJSON, writeJSON } from './store.js';
import * as git from './git.js';
import { run } from './proc.js';
import { log } from './log.js';
import { staysHere } from '../tools/public-files.mjs';

const FILE = statePath('publish.json');
export const PUBLIC_DIR = path.join(ROOT, '..', 'forge-public');
const load = () => readJSON(FILE, { lastPublished: null, history: [] });

/** Commit any pending change in Forge. Returns the new commit hash, or null if there was nothing to commit. */
export const commitPending = (request) => git.inTurn(ROOT, () => commitNow(request));
async function commitNow(request) {
  if (!git.isRepo(ROOT)) return null;
  git.clearStaleLocks(ROOT);
  const st = await git.git(ROOT, ['status', '--porcelain']);
  if (!st.out.trim()) return null;
  const subject = String(request || 'update').replace(/\s+/g, ' ').trim().slice(0, 68);
  await git.git(ROOT, ['add', '-A']);
  const c = await git.git(ROOT, ['commit', '-q', '-m', `forge: ${subject}`, '-m', `Requested: ${String(request || '').slice(0, 1500)}`]);
  if (c.code !== 0) return null;
  const h = await git.git(ROOT, ['rev-parse', '--short', 'HEAD']);
  log('changes', `committed ${h.out}: ${subject}`);
  return h.out;
}

/**
 * Commits made since the last publish (oldest first). A merged branch counts as one step: each commit is replayed as a whole snapshot.
 * A commit that only has files that stay on this computer, such as a new lesson, is not waiting for anything.
 */
export async function queue() {
  const s = load();
  if (!git.isRepo(ROOT)) return { items: [], lastPublished: null, publicDir: PUBLIC_DIR, ready: false };
  const range = s.lastPublished ? `${s.lastPublished}..HEAD` : 'HEAD';
  const r = await git.git(ROOT, ['-c', 'core.quotepath=off', 'log', '--first-parent', '-m', '--reverse', '--name-only', '--format=%x1e%h%x1f%s%x1f%cI', range]);
  const items = waiting(r.out);
  return { items: s.lastPublished ? items : [], lastPublished: s.lastPublished, publicDir: PUBLIC_DIR, ready: fs.existsSync(path.join(PUBLIC_DIR, '.git')), history: s.history.slice(-10) };
}

/** The answer of `git log --name-only` as a list, without the commits that have nothing for the public copy. */
export function waiting(out) {
  return String(out || '').split('\x1e').filter((x) => x.trim()).map((x) => {
    const [head, ...files] = x.trim().split('\n'); const [hash, subject, date] = head.split('\x1f'); const list = files.filter(Boolean);
    return { hash, subject, date, snapshot: /^forge snapshot/.test(subject), stays: list.length > 0 && list.every((f) => staysHere(f.trim())) };
  }).filter((x) => !x.stays).map(({ stays, ...x }) => x);
}

export function markPublished(hash) {
  const s = load();
  s.lastPublished = hash;
  writeJSON(FILE, s);
}

let publishing = false;

/** Replay every queued commit into the public copy (one commit each, snapshots folded in) and push. */
export async function publish() {
  if (publishing) throw Object.assign(new Error('already publishing'), { status: 409 });
  publishing = true; // before the first wait, so a second click cannot slip in
  const done = [];
  try {
    const q = await queue();
    if (!q.ready) throw Object.assign(new Error(`public copy not found at ${PUBLIC_DIR}`), { status: 400 });
    if (!q.items.length) return { published: 0 };
    for (const item of q.items) {
      const wt = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-wt-'));
      fs.rmSync(wt, { recursive: true, force: true });
      const add = await git.git(ROOT, ['worktree', 'add', '--detach', wt, item.hash]);
      if (add.code !== 0) throw new Error(`worktree failed: ${add.err}`);
      try {
        const ex = await run(process.execPath, [path.join(ROOT, 'tools', 'export-public.mjs'), PUBLIC_DIR, '--src', wt], { timeoutMs: 300000 });
        if (ex.code !== 0) throw new Error(`export refused commit ${item.hash}: ${(ex.err || ex.out || ex.error || 'timed out').trim().slice(0, 400)}`);
      } finally {
        await git.git(ROOT, ['worktree', 'remove', '--force', wt]);
      }
      await git.git(PUBLIC_DIR, ['add', '-A']);
      const staged = await git.git(PUBLIC_DIR, ['diff', '--cached', '--quiet']);
      if (staged.code === 1) {
        const msg = item.snapshot ? 'chore: sync curriculum and settings' : item.subject.replace(/^forge: /, '');
        const c = await git.git(PUBLIC_DIR, ['commit', '-q', '-m', msg]);
        if (c.code !== 0) throw new Error(`commit failed in the public copy: ${c.err}`);
        done.push({ from: item.hash, message: msg });
      }
      markPublished(item.hash);
    }
    const p = await git.git(PUBLIC_DIR, ['push'], { timeoutMs: 180000 });
    if (p.code !== 0) throw new Error(`push failed: ${(p.err || p.out).split('\n').slice(-2).join(' ')}`);
    const s = load();
    s.history.push({ at: new Date().toISOString(), commits: done.length });
    writeJSON(FILE, s);
    log('changes', `published commits: ${done.length}`);
    return { published: done.length, commits: done };
  } finally {
    publishing = false;
  }
}
