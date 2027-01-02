// Runs a day's mission checks against the StackScout repo and records results.
import fs from 'node:fs';
import { loadConfig } from './config.js';
import { getDay } from './curriculum.js';
import * as P from './progress.js';
import * as C from './checks.js';
import * as git from './git.js';
import { programDate, dayStart } from './schedule.js';

let running = null; // {day, startedAt, current}

export const isRunning = () => running;

export async function runChecks(n, onlyId = null) {
  if (running) {
    const e = new Error(`Checks already running for day ${running.day}`);
    e.status = 409;
    throw e;
  }
  const day = getDay(n);
  if (!day) throw Object.assign(new Error('unknown day'), { status: 404 });
  if (!P.isUnlocked(n)) throw Object.assign(new Error(`Day ${n} is locked`), { status: 403 });
  const repo = loadConfig().repo;
  running = { day: n, startedAt: new Date().toISOString(), current: null };
  const out = [];
  try {
    if (!fs.existsSync(repo)) throw Object.assign(new Error(`StackScout repo not found at ${repo}`), { status: 500 });
    const since = dayStart(programDate());
    for (const c of day.mission.checks) {
      if (onlyId && c.id !== onlyId) continue;
      if (c.type === 'manual' || c.type === 'mentor') continue;
      running.current = c.id;
      let res;
      try {
        if (c.type === 'files') res = C.runFilesCheck(c.paths, repo);
        else if (c.type === 'pytest') res = await C.runPytestSuite(c.suite, repo);
        else if (c.type === 'vitest') res = await C.runVitestSuite(c.suite, repo);
        else if (c.type === 'command') res = await C.runCommandCheck(c.cmd, c.cwd, repo);
        else if (c.type === 'grep') res = C.runGrepCheck(c.path, c.pattern, repo);
        else if (c.type === 'git') {
          // Commit and push come after working code: while a code check of this day is red, they wait instead of failing.
          const codeRed = day.mission.checks.some((o) => !['git', 'manual', 'mentor'].includes(o.type) && !P.checkStatus(n, o).ok);
          if (codeRed) res = { ok: false, waiting: true, summary: 'waits for the code checks: get them green, then commit and push' };
          else {
            if (c.rule === 'pushed') await git.fetch(repo);
            res = await C.runGitCheck(c.rule, c.value, repo, since);
          }
        } else res = { ok: false, summary: `unknown check type ${c.type}` };
      } catch (e) {
        res = { ok: false, summary: `check crashed: ${e.message}` };
      }
      const keep = { ok: !!res.ok, summary: res.summary, tests: res.tests?.slice(0, 80), output: res.output, ...(res.waiting ? { waiting: true } : {}) };
      P.recordCheck(n, c.id, keep);
      out.push({ id: c.id, ...keep });
    }
  } finally {
    running = null;
  }
  return { results: out, day: P.evaluate(n) };
}

export async function repoStatus() {
  const repo = loadConfig().repo;
  if (!fs.existsSync(repo)) return { exists: false, repo };
  if (!git.isRepo(repo)) return { exists: true, repo, isRepo: false };
  const [s, last, recent] = await Promise.all([git.syncStatus(repo), git.lastCommit(repo), git.recentCommits(repo, 8)]);
  const since = dayStart(programDate());
  const today = await git.commitsSince(repo, since);
  return { exists: true, isRepo: true, repo, ...s, last, recent, commitsToday: today };
}
