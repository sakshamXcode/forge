// Mission check runners: files, pytest/vitest checkpoint suites, commands, git, grep, mentor, manual.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as git from './git.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
import { curriculumDir } from './config.js';
export const checkpointsDir = () => path.join(curriculumDir(), 'checkpoints');

export function findVenvPython(repo) {
  const cands = [
    path.join(repo, 'backend', '.venv', 'Scripts', 'python.exe'),
    path.join(repo, '.venv', 'Scripts', 'python.exe'),
    path.join(repo, 'backend', '.venv', 'bin', 'python'),
  ];
  for (const c of cands) if (fs.existsSync(c)) return { python: c, venv: true };
  return { python: process.env.FORGE_PYTHON || 'python', venv: false };
}

/** Spawn a process and collect output (no shell). */
export function run(cmd, args, { cwd, env, timeoutMs = 300000, shell = false } = {}) {
  return new Promise((resolve) => {
    let out = '';
    let timedOut = false;
    let child;
    try {
      child = spawn(cmd, args, { cwd, env: { ...process.env, ...env }, windowsHide: true, shell });
    } catch (e) {
      resolve({ code: -1, out: `failed to start ${cmd}: ${e.message}`, timedOut: false });
      return;
    }
    const timer = setTimeout(() => { timedOut = true; killTree(child); }, timeoutMs);
    child.stdout?.on('data', (d) => { out += d.toString('utf8'); if (out.length > 400000) out = out.slice(-200000); });
    child.stderr?.on('data', (d) => { out += d.toString('utf8'); if (out.length > 400000) out = out.slice(-200000); });
    child.on('error', (e) => { clearTimeout(timer); resolve({ code: -1, out: out + `\n${e.message}`, timedOut }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ code: code ?? -1, out, timedOut }); });
  });
}

export function killTree(child) {
  if (!child || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid) {
    try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true }); } catch { /* ignore */ }
  } else {
    try { child.kill('SIGKILL'); } catch { /* ignore */ }
  }
}

function parseJunit(xml) {
  const tests = [];
  const re = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
  let m;
  while ((m = re.exec(xml))) {
    const attrs = m[1];
    const body = m[3] || '';
    const name = (attrs.match(/\bname="([^"]*)"/) || [])[1] || 'test';
    const cls = (attrs.match(/\bclassname="([^"]*)"/) || [])[1] || '';
    const fail = body.match(/<(failure|error)\b[^>]*?(?:message="([^"]*)")?[^>]*>([\s\S]*?)<\/\1>/) || body.match(/<(failure|error)\b[^>]*?message="([^"]*)"[^>]*\/>/);
    const skipped = /<skipped\b/.test(body);
    tests.push({
      name: unxml(`${cls.split('.').pop()}::${name}`),
      ok: !fail && !skipped,
      skipped,
      message: fail ? unxml((fail[2] || '').trim() || (fail[3] || '').trim().split('\n').slice(-3).join(' ')).slice(0, 700) : undefined,
    });
  }
  return tests;
}
const unxml = (s) => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#10;/g, '\n').replace(/&apos;/g, "'").replace(/&amp;/g, '&');

export async function runPytestSuite(suite, repo) {
  const CHECKPOINTS = checkpointsDir();
  const dir = path.join(CHECKPOINTS, suite);
  if (!fs.existsSync(dir)) return { ok: false, summary: `checkpoint suite ${suite} not found`, tests: [] };
  const { python, venv } = findVenvPython(repo);
  const xml = path.join(os.tmpdir(), `forge-junit-${process.pid}-${Date.now()}.xml`);
  const r = await run(python, ['-m', 'pytest', dir, '-q', '-p', 'no:cacheprovider', `--rootdir=${CHECKPOINTS}`,
    `--junitxml=${xml}`, '-o', 'junit_family=xunit1', '--tb=short', '--color=no'],
  { cwd: repo, env: { FORGE_REPO: repo, PYTHONDONTWRITEBYTECODE: '1', PYTHONIOENCODING: 'utf-8' }, timeoutMs: 180000 });
  let tests = [];
  try { tests = parseJunit(fs.readFileSync(xml, 'utf8')); fs.unlinkSync(xml); } catch { /* no xml */ }
  const passed = tests.filter((t) => t.ok).length;
  const ok = r.code === 0 && tests.length > 0;
  let summary;
  if (/No module named pytest/.test(r.out)) summary = `pytest is not installed in ${venv ? 'backend/.venv' : 'your Python'} - run: python -m pip install pytest`;
  else if (r.timedOut) summary = 'Timed out (infinite loop or hanging network call?)';
  else summary = tests.length ? `${passed}/${tests.length} tests passed` : 'Tests could not be collected - see output';
  return { ok, summary, tests, output: tail(r.out, 6000), python, venv };
}

export async function runVitestSuite(suite, repo) {
  const CHECKPOINTS = checkpointsDir();
  const dir = path.join(CHECKPOINTS, suite);
  const front = path.join(repo, 'frontend');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.test\.(t|j)sx?$/.test(f)) : [];
  if (!files.length) return { ok: false, summary: `no vitest files in checkpoint ${suite}`, tests: [] };
  const vitestBin = path.join(front, 'node_modules', 'vitest', 'vitest.mjs');
  if (!fs.existsSync(vitestBin)) return { ok: false, summary: 'vitest is not installed in frontend/ - run: npm install -D vitest @testing-library/react jsdom', tests: [] };
  const dest = path.join(front, 'src', '__forge__', suite);
  fs.mkdirSync(dest, { recursive: true });
  for (const f of files) fs.copyFileSync(path.join(dir, f), path.join(dest, f));
  const json = path.join(os.tmpdir(), `forge-vitest-${process.pid}-${Date.now()}.json`);
  const r = await run(process.execPath, [vitestBin, 'run', `src/__forge__/${suite}`, '--environment', 'jsdom', '--reporter=json', `--outputFile=${json}`, '--reporter=default'],
    { cwd: front, env: { CI: '1', FORCE_COLOR: '0' }, timeoutMs: 240000 });
  try { fs.rmSync(path.join(front, 'src', '__forge__'), { recursive: true, force: true }); } catch { /* ignore */ }
  let tests = [];
  try {
    const j = JSON.parse(fs.readFileSync(json, 'utf8'));
    fs.unlinkSync(json);
    for (const tr of j.testResults || []) {
      if ((tr.assertionResults || []).length === 0 && tr.status === 'failed') {
        tests.push({ name: path.basename(tr.name || 'suite'), ok: false, message: (tr.message || 'suite failed to load').slice(0, 700) });
      }
      for (const a of tr.assertionResults || []) {
        tests.push({ name: a.fullName || a.title, ok: a.status === 'passed', message: a.status === 'passed' ? undefined : (a.failureMessages || []).join('\n').split('\n').slice(0, 4).join(' ').slice(0, 700) });
      }
    }
  } catch { /* no json */ }
  const passed = tests.filter((t) => t.ok).length;
  const ok = r.code === 0 && tests.length > 0 && passed === tests.length;
  return { ok, summary: tests.length ? `${passed}/${tests.length} tests passed` : 'Vitest produced no results - see output', tests, output: tail(stripAnsi(r.out), 6000) };
}

export async function runCommandCheck(cmd, cwdRel, repo, timeoutMs = 600000) {
  const cwd = path.resolve(repo, cwdRel || '.');
  if (!fs.existsSync(cwd)) return { ok: false, summary: `folder ${cwdRel} does not exist yet`, output: '' };
  const { python, venv } = findVenvPython(repo);
  const extraPath = venv ? path.dirname(python) : '';
  const env = { PYTHONIOENCODING: 'utf-8', CI: '1', FORCE_COLOR: '0' };
  const PATHKEY = Object.keys(process.env).find((k) => k.toUpperCase() === 'PATH') || 'PATH';
  if (extraPath) env[PATHKEY] = `${extraPath}${path.delimiter}${process.env[PATHKEY] || ''}`;
  const r = await run(cmd, [], { cwd, env, timeoutMs, shell: true });
  return { ok: r.code === 0, summary: r.timedOut ? 'Timed out' : `exit code ${r.code}`, output: tail(stripAnsi(r.out), 6000) };
}

export function runFilesCheck(paths, repo) {
  const missing = paths.filter((p) => !fs.existsSync(path.join(repo, p)));
  return { ok: missing.length === 0, summary: missing.length ? `missing: ${missing.join(', ')}` : `${paths.length} file(s) present`, missing };
}

export function runGrepCheck(rel, pattern, repo) {
  const fp = path.join(repo, rel);
  if (!fs.existsSync(fp)) return { ok: false, summary: `${rel} not found` };
  const txt = fs.readFileSync(fp, 'utf8');
  const ok = new RegExp(pattern, 'm').test(txt);
  return { ok, summary: ok ? `${rel} matches /${pattern}/` : `${rel} does not match /${pattern}/` };
}

export async function runGitCheck(rule, value, repo, sinceDate) {
  if (!git.isRepo(repo)) return { ok: false, summary: 'not a git repository' };
  if (rule === 'commit_today') {
    const n = await git.commitsSince(repo, sinceDate);
    return { ok: n > 0, summary: n > 0 ? `${n} commit(s) today` : 'no commit yet today' };
  }
  if (rule === 'pushed') {
    const s = await git.syncStatus(repo);
    if (s.noRemote) return { ok: false, summary: 'no GitHub remote configured' };
    if (s.noUpstream) return { ok: false, summary: 'branch has no upstream - run: git push -u origin main' };
    const ok = s.ahead === 0 && !s.dirty;
    const parts = [];
    if (s.ahead) parts.push(`${s.ahead} commit(s) not pushed - run: git push`);
    if (s.dirty) parts.push(`${s.changedFiles} uncommitted change(s): ${s.changedSample.join(', ')}${s.changedFiles > 3 ? ', ...' : ''} - commit them (or add to .gitignore)`);
    return { ok, summary: ok ? 'everything committed and pushed' : parts.join('; ') };
  }
  if (rule === 'tag') {
    const local = await git.hasTag(repo, value);
    const remote = local ? await git.remoteHasTag(repo, value) : false;
    return { ok: local && remote, summary: !local ? `tag ${value} not created` : remote ? `tag ${value} pushed` : `tag ${value} not pushed (git push origin ${value})` };
  }
  if (rule === 'branch_exists') {
    const ok = await git.branchMatches(repo, value);
    return { ok, summary: ok ? `branch matching ${value} found` : `no branch matching ${value}` };
  }
  if (rule === 'min_commits') {
    const n = await git.commitCount(repo);
    return { ok: n >= Number(value), summary: `${n} commit(s) in history (need ${value})` };
  }
  return { ok: false, summary: `unknown git rule ${rule}` };
}

const tail = (s, n) => (s.length > n ? `...\n${s.slice(-n)}` : s);
const stripAnsi = (s) => s.replace(/\u001b\[[0-9;]*m/g, '');
