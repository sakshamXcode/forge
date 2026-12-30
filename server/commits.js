// Follows the learner's commits in every repository they name: what changed, which line of the resume it supports, and the story they
// tell about it. Reads only; nothing here ever writes to a repository.
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, patchConfig, checkPatch, statePath, ROOT } from './config.js';
import { readJSON, writeJSON } from './store.js';
import { git as run, isRepo } from './git.js';
import { programDate } from './schedule.js';
import { touch, save as saveProgress } from './progress.js';
import { scrub } from './log.js';
import { notes, bad } from './resume/index.js';
import { plain } from './resume/parse.js';

const STORIES = statePath('commit-stories.json'); // {repo: {sha: {problem, change, reason, proof, at, draft}}}
const FIELDS = ['problem', 'change', 'reason', 'proof'];
const same = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();
const nameOf = (p) => path.basename(path.resolve(p));
const git = (dir, args, o) => run(dir, ['-c', 'core.quotepath=off', ...args], o); // names with accents as they are, not as "\303\244"

export function repos() {
  const cfg = loadConfig(); const list = [];
  for (const r of [{ path: cfg.repo }, ...(cfg.commits.repos || []), { path: ROOT }]) {
    if (!r?.path) continue;
    const known = list.find((x) => same(x.path, r.path)); // naming the project or Forge itself adds its story to it
    if (known) Object.assign(known, r); else list.push({ ...r });
  }
  return list.filter((r) => fs.existsSync(r.path) && isRepo(r.path)).map((r) => ({ id: nameOf(r.path), name: r.name || nameOf(r.path), path: path.resolve(r.path), story: r.story || '', fixed: same(r.path, cfg.repo) || same(r.path, ROOT) }));
}
const who = () => { const c = loadConfig(); return (c.commits.author || String(c.user?.name || '').split(' ')[0] || '').trim(); };

// ---------------- what kind of work it was ----------------
const NOISE = /(^|\/)(node_modules|dist|build|vendor|\.next|__pycache__|\.?(?:my)?env|\.?venv)\/|package-lock\.json|yarn\.lock|poetry\.lock|\.min\.(js|css)$/i;
const SECRET = /(^|\/)(\.env[^/]*|\.?myenv|\.?venv|secrets?[^/]*|.*\.(pem|key|pfx|p12))(\/|$)/i;
const KINDS = [[/\.py$|\.pyw$/i, 'Python'], [/\.tsx$/i, 'React'], [/\.jsx$/i, 'React'], [/\.tsx?$/i, 'TypeScript'], [/\.(mjs|cjs|jsx?)$/i, 'JavaScript'], [/\.(cpp|cc|hpp)$/i, 'C++'], [/\.java$/i, 'Java'], [/\.sql$/i, 'MySQL'], [/schema\.prisma$/i, 'Prisma'], [/tailwind\.config/i, 'Tailwind CSS'], [/next\.config/i, 'Next.js'], [/^\.github\//i, 'GitHub'], [/\.(sh|bash)$/i, 'Linux']];
const WORDS = [[/\bfastapi\b/i, 'FastAPI'], [/\bcelery\b/i, 'Celery'], [/\bredis\b/i, 'Redis'], [/\bmongo/i, 'MongoDB'], [/\bmcp\b/i, 'MCP'], [/\bsqlite\b/i, 'SQLite'], [/\bprompt/i, 'Prompt Engineering'], [/\bhooks?\b.*claude|claude.*\bhooks?\b/i, 'Claude Code Hooks'], [/\bsse\b|server-sent/i, 'Server-Sent Events'], [/\brag\b|retriev/i, 'RAG'], [/playwright/i, 'Playwright'], [/\bscreenshot|headless/i, 'Playwright']];
const area = (files) => (files.length && files.every((f) => /(^|\/)tests?\/|\.test\.|_test\.|test_/.test(f)) ? 'Tests' : files.length && files.every((f) => /\.(md|txt)$|LICENSE/i.test(f)) ? 'Words' : files.some((f) => /\.(css|html|svg|webp|png)$/i.test(f)) && files.every((f) => /\.(css|html|svg|webp|png|jpe?g|js|md)$/i.test(f)) ? 'Interface' : 'Code');
/** The names used in the notes, so that a commit leads to the questions about the same skill. */
function skillsOf(subject, files, known) {
  const n = new Map(); const add = (k, w) => n.set(k, (n.get(k) || 0) + w);
  for (const f of files) for (const [re, k] of KINDS) if (re.test(f.path)) { add(k, 1 + Math.min(4, Math.log2(1 + f.plus + f.minus) / 2)); break; }
  for (const [re, k] of WORDS) if (re.test(subject)) add(k, 6);
  const full = (k) => known.find((x) => x.toLowerCase().startsWith(k.toLowerCase())) || (known.length ? null : k);
  return [...n].sort((a, b) => b[1] - a[1]).map(([k]) => full(k)).filter(Boolean).filter((k, i, a) => a.indexOf(k) === i).slice(0, 3);
}

// ---------------- reading ----------------
// What git says about a commit never changes, so it is read once and kept in state/cache/commits.json; later only the new ones are read.
const CACHE = statePath('cache', 'commits.json');
const V = 2; let kept = null; const reading = new Map();
const raw = (out) => out.split('\x1e').filter(Boolean).map((block) => {
  const [meta, stat = ''] = block.split('\x1d'); const [sha, at, subject, body = ''] = meta.split('\x1f');
  const own = stat.split('\n').map((l) => l.split('\t')).filter((x) => x.length === 3 && !NOISE.test(x[2])).map(([p, m, f]) => [f, Number(p) || 0, Number(m) || 0]);
  const sum = (k) => own.reduce((t, f) => t + f[k], 0);
  return { sha, at, subject: scrub(subject.trim()), body: scrub(body.replace(/^(?:co-authored-by|signed-off-by|claude-session):.*$/gim, '').trim()).slice(0, 1500), helped: /co-authored-by:.*(claude|copilot|cursor|gpt|codex|gemini)/i.test(body), n: own.length, plus: sum(1), minus: sum(2), files: own.sort((a, b) => b[1] + b[2] - a[1] - a[2]).slice(0, 40) };
});
async function history(repo) {
  kept ||= readJSON(CACHE, () => ({})); if (kept.v !== V) kept = { v: V, repos: {} };
  const me = who(); const head = (await git(repo.path, ['rev-parse', 'HEAD'], { timeoutMs: 15000 })).out; const old = kept.repos[repo.path]?.me === me ? kept.repos[repo.path] : null;
  if (!/^[0-9a-f]{40}$/.test(head)) return old?.list || [];
  if (old?.head === head) return old.list;
  const more = old && (await git(repo.path, ['merge-base', '--is-ancestor', old.head, head], { timeoutMs: 15000 })).code === 0;
  const r = await git(repo.path, ['log', '-n', '600', '--no-merges', ...(me ? ['--fixed-strings', '-i', `--author=${me}`] : []), '--date=iso-strict', '--pretty=format:%x1e%H%x1f%aI%x1f%s%x1f%b%x1d', '--numstat', '--no-renames', ...(more ? [`${old.head}..${head}`] : [head])], { timeoutMs: 60000 });
  if (r.code !== 0) return old?.list || [];
  const list = [...raw(r.out), ...(more ? old.list : [])].slice(0, 600);
  kept.repos[repo.path] = { head, me, list }; writeJSON(CACHE, kept);
  return list;
}
function read(repo) { // two windows asking at once read a repository once
  if (!reading.has(repo.path)) reading.set(repo.path, history(repo).finally(() => reading.delete(repo.path)));
  return reading.get(repo.path).then((list) => { const known = notes().bank?.skills.map((s) => s.name) || []; return list.map((c) => { const files = c.files.map(([p, plus, minus]) => ({ path: p, plus, minus })); return { repo: repo.id, sha: c.sha, at: c.at, subject: c.subject, body: c.body, helped: c.helped, paths: files.map((f) => f.path), files: c.n, plus: c.plus, minus: c.minus, area: area(files.map((f) => f.path)), skills: skillsOf(`${c.subject} ${c.body}`, files, known), story: repo.story || '' }; }); });
}
const stories = () => readJSON(STORIES, () => ({}));
const told = (s) => !!s && FIELDS.filter((f) => String(s[f] || '').trim().length > 8).length >= 3;

/** Work commits that are not on this computer: the sentences of the notes that name one. */
function fromNotes() {
  const { bank } = notes(); if (!bank) return [];
  const out = [];
  for (const s of bank.sections) for (const p of s.parts) {
    if (['build', 'basics', 'where'].includes(p.key)) continue;
    for (const block of p.md.replace(/^\s*(?:[-*]|\d+\.)\s+/gm, '\n\n').split(/\n\s*\n/)) {
      const t = plain(block.replace(/^\|.*$/gm, ''));
      for (const m of t.matchAll(/(?:commits? (?:(?:message )?(?:of|dated) )?(\d{1,2} [A-Z][a-z]+(?: \d{4})?)|commit ([0-9a-f]{7,12})\b(?:, (\d{1,2} [A-Z][a-z]+(?: \d{4})?))?|first (?:export |code )?commit (?:is|of|was) (\d{1,2} [A-Z][a-z]+(?: \d{4})?))/g)) {
        const from = Math.max(0, t.lastIndexOf('. ', m.index) + 1); const to = t.indexOf('. ', m.index + m[0].length); const said = t.slice(from, to < 0 ? undefined : to + 1).trim();
        if (said.length > 20 && !out.some((x) => x.text === said)) out.push({ story: s.id, title: s.title, sha: m[2] || '', when: m[1] || m[3] || m[4] || '', text: said.slice(0, 420) });
      }
    }
  }
  return out;
}

export async function overview() {
  const list = repos(); const all = (await Promise.all(list.map(read))).flat().sort((a, b) => b.at.localeCompare(a.at)); const mine = stories();
  const commits = all.map((c) => ({ ...c, body: undefined, paths: undefined, told: told(mine[c.repo]?.[c.sha]), begun: !!mine[c.repo]?.[c.sha] }));
  const small = (c) => c.files === 0 || c.plus + c.minus < 6; // nothing much to tell
  const next = commits.find((c) => !c.told && !small(c)) || null;
  return {
    author: who(), commits, atWork: fromNotes(), next: next && { repo: next.repo, sha: next.sha },
    repos: list.map((r) => { const own = commits.filter((c) => c.repo === r.id); return { ...r, count: own.length, told: own.filter((c) => c.told).length, last: own[0]?.at || null }; }),
    totals: { commits: commits.length, told: commits.filter((c) => c.told).length, plus: commits.reduce((t, c) => t + c.plus, 0), minus: commits.reduce((t, c) => t + c.minus, 0), days: new Set(commits.map((c) => c.at.slice(0, 10))).size },
  };
}

/** The learner's commits that changed one file of the project, for the Code Map. */
export async function ofFile(file) {
  const repo = repos().find((r) => r.fixed && same(r.path, loadConfig().repo)); if (!repo) return { commits: [] };
  const want = String(file || '').replace(/\\/g, '/'); const mine = stories()[repo.id] || {};
  return { commits: (await read(repo)).filter((c) => c.paths.includes(want)).slice(0, 8).map((c) => ({ repo: repo.id, sha: c.sha, at: c.at, subject: c.subject, told: told(mine[c.sha]) })) };
}

async function find(repoId, sha) {
  const repo = repos().find((r) => r.id === String(repoId)); if (!repo) throw bad('unknown repository', 404);
  if (!/^[0-9a-f]{7,40}$/.test(String(sha || ''))) throw bad('unknown commit', 404);
  const c = (await read(repo)).find((x) => x.sha.startsWith(sha)); if (!c) throw bad('unknown commit', 404);
  return { repo, c };
}
const showable = (p) => !NOISE.test(p) && !SECRET.test(p);
async function patch(repo, c, budget) {
  const files = (await git(repo.path, ['show', '--numstat', '--no-renames', '--format=', c.sha], { timeoutMs: 15000 })).out.split('\n').map((l) => l.split('\t')).filter((x) => x.length === 3).map(([p, m, f]) => ({ path: f, plus: Number(p) || 0, minus: Number(m) || 0, binary: p === '-' }));
  const wanted = files.filter((f) => !f.binary && showable(f.path)).sort((a, b) => (b.plus + b.minus) - (a.plus + a.minus)).slice(0, 12);
  const diff = wanted.length ? (await git(repo.path, ['show', '--format=', '--no-renames', '--no-color', '--no-ext-diff', '--no-textconv', '-U2', c.sha, '--', ...wanted.map((f) => `:(literal)${f.path}`)], { timeoutMs: 20000 })).out : '';
  const parts = scrub(diff).split(/^(?=diff --git )/m).filter(Boolean).map((t) => ({ path: /^\+\+\+ b\/(.+)$/m.exec(t)?.[1]?.trim() || /^--- a\/(.+)$/m.exec(t)?.[1]?.trim() || '', text: t.slice(Math.max(0, t.search(/^@@/m))) }));
  parts.sort((a, b) => wanted.findIndex((f) => f.path === a.path) - wanted.findIndex((f) => f.path === b.path));
  const each = Math.floor(budget / Math.max(1, Math.min(parts.length, 6)));
  return { files, diff: parts.map((p) => ({ path: p.path, text: p.text.length > each ? `${p.text.slice(0, p.text.lastIndexOf('\n', each))}\n\u2026` : p.text })) };
}
export async function commit(repoId, sha) {
  const { repo, c } = await find(repoId, sha); const list = await read(repo); const k = list.findIndex((x) => x.sha === c.sha); const bank = notes().bank;
  const s = bank?.sections.find((x) => x.id === c.story);
  return {
    ...c, repoName: repo.name, ...(await patch(repo, c, 24000)), mine: stories()[repo.id]?.[c.sha] || null, storyTitle: s?.title || '', line: s?.lines[0] || '',
    questions: c.skills.map((name) => bank?.skills.find((x) => x.name === name)).filter(Boolean).map((x) => ({ name: x.name, total: x.questions.length })), older: list[k + 1]?.sha || null, newer: list[k - 1]?.sha || null,
  };
}
export async function tell({ repo: id, sha, ...text }) {
  const { repo, c } = await find(id, sha); const all = stories(); const mine = (all[repo.id] ||= {}); const old = mine[c.sha] || {};
  const now = { ...old, ...Object.fromEntries(FIELDS.filter((f) => text[f] !== undefined).map((f) => [f, String(text[f]).slice(0, 4000)])), at: new Date().toISOString() };
  if (FIELDS.some((f) => String(now[f] || '').trim()) || now.draft) mine[c.sha] = now; else delete mine[c.sha];
  writeJSON(STORIES, all);
  if (!told(old) && told(now)) { touch('interview'); saveProgress(); }
  return { saved: true, told: told(mine[c.sha]), day: programDate() };
}
export async function keepDraft(id, sha, draft) {
  const { repo, c } = await find(id, sha); const all = stories(); const mine = (all[repo.id] ||= {});
  mine[c.sha] = { ...mine[c.sha], draft, at: mine[c.sha]?.at || new Date().toISOString() }; writeJSON(STORIES, all);
  return mine[c.sha];
}
/** What the Mentor gets to read when it helps with a story. */
export async function material(id, sha) {
  const { repo, c } = await find(id, sha); const p = await patch(repo, c, 14000); const s = notes().bank?.sections.find((x) => x.id === c.story);
  return { commit: c, repo: repo.name, files: p.files.slice(0, 40).map((f) => `${f.path} +${f.plus} -${f.minus}`), diff: p.diff.map((d) => `--- ${d.path}\n${d.text}`).join('\n\n').slice(0, 16000), line: s ? { id: s.id, text: s.lines.join(' / ') } : null };
}

// ---------------- which repositories ----------------
export async function follow({ path: p, story = '', name = '' }) {
  const dir = path.resolve(String(p || '').trim().replace(/^["']|["']$/g, ''));
  if (!String(p || '').trim() || !fs.existsSync(dir)) throw bad('That folder does not exist on this computer.');
  if (!isRepo(dir)) throw bad('That folder has no Git repository in it (there is no .git folder).');
  if (repos().some((r) => r.id === nameOf(dir) && !same(r.path, dir))) throw bad('A repository with the same folder name is already followed.');
  const list = (loadConfig().commits.repos || []).filter((r) => !same(r.path, dir));
  patchConfig(checkPatch({ commits: { repos: [...list, { path: dir, ...(story ? { story: String(story).toUpperCase().slice(0, 4) } : {}), ...(name ? { name: String(name).slice(0, 60) } : {}) }] } }));
  return { repos: repos() };
}
export function unfollow({ path: p }) {
  patchConfig({ commits: { repos: (loadConfig().commits.repos || []).filter((r) => !same(r.path, String(p || ''))) } });
  return { repos: repos() };
}
export const lately = async (days = 7) => { const from = new Date(Date.now() - days * 86400000).toISOString(); const o = await overview(); return { week: o.commits.filter((c) => new Date(c.at).toISOString() >= from).length, next: o.next && o.commits.find((c) => c.sha === o.next.sha), totals: o.totals }; };
