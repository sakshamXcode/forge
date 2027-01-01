// First-run onboarding: collect everything Forge needs, analyse the resume, recommend products, then build the
// programme (profile, config, roadmap, project repo, GitHub, first lesson packs) with visible progress.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import os from 'node:os';
import { ROOT, CURRICULUM, statePath, loadConfig, patchConfig, writeSecrets } from './config.js';
import { readJSON, writeJSON, writeFileAtomic } from './store.js';
import * as ai from './ai/index.js';
import * as gh from './github.js';
import * as git from './git.js';
import { writeDay } from './contentgen.js';
import { validateRoadmap } from '../tools/validate-roadmap.mjs';
import { log } from './log.js';
import * as P from './progress.js';
import * as AUTO from './autostart.js';
import { LENGTH_SCHEMA, MIN_DAYS, MAX_DAYS, lengthKey, lengthPrompt, lengthRules, readDays, toPlan } from './length.js';

const FILE = statePath('setup.json');
export const load = () => readJSON(FILE, { complete: false, data: {}, recs: [], run: { status: 'idle', steps: [] } });
const save = (s) => writeJSON(FILE, s);

/** Existing installs (profile already written) count as onboarded. */
export function migrate() {
  if (fs.existsSync(FILE)) return;
  if (fs.existsSync(statePath('profile.md'))) save({ complete: true, migrated: true, data: {}, recs: [], run: { status: 'done', steps: [] } });
}

/** Forge was stopped while it built a programme: say so and offer "Try again" instead of a progress bar that never moves. */
export function recover() {
  const s = load();
  if (s.data?.github?.token) { s.data = hideToken(s.data); save(s); save(s); } // twice: the previous version (.bak) must not keep it either
  if (s.run?.status !== 'running') return;
  s.run.status = 'failed';
  s.run.error = 'Forge or this PC was switched off while the programme was being built. Press "Try again": finished steps are kept.';
  for (const x of s.run.steps || []) if (x.status === 'running') { x.status = 'failed'; x.detail = 'cut off'; }
  save(s);
}

export const isComplete = () => !!load().complete;

let gitName; // asked once: the set-up page polls this view every few seconds
function gitUserName() {
  if (gitName) return gitName;
  try { gitName = execFileSync('git', ['config', '--global', 'user.name'], { encoding: 'utf8', windowsHide: true, timeout: 5000 }).trim(); } catch { gitName = ''; }
  return gitName;
}

export function view() {
  const s = load();
  const d = { ...s.data };
  if (d.resume) d.resume = { fileName: d.resume.fileName, chars: d.resume.text?.length || null, mediaType: d.resume.mediaType };
  return { planCurrent: !!d.plan && d.plan.for === lengthKey(d), days: { min: MIN_DAYS, max: MAX_DAYS }, complete: s.complete, data: d, recs: s.recs || [], run: s.run || { status: 'idle', steps: [] }, engine: ai.info(), home: os.homedir(), gitUser: gitUserName() };
}

/** A pasted GitHub token goes to state/secrets.json only: set-up data is sent to the page and copied into the daily backups. */
function hideToken(data) {
  if (!data?.github || !('token' in data.github)) return data;
  const { token, ...github } = data.github;
  if (token) { writeSecrets({ githubToken: String(token).trim() }); github.tokenSaved = true; }
  return { ...data, github };
}

export function saveData(patch) {
  patch = hideToken(patch);
  if (patch.length !== undefined && !readDays(patch.length)) throw Object.assign(new Error(`The number of days must be a whole number from ${MIN_DAYS} to ${MAX_DAYS}`), { status: 400 });
  const s = load();
  s.data = { ...s.data, ...patch };
  save(s);
  return view();
}

export function restart() {
  const s = load();
  s.complete = false;
  s.run = { status: 'idle', steps: [] };
  save(s);
  return view();
}

// ---------------- AI engine ----------------
export async function setEngine({ provider, apiKey, model }) {
  if (!['claude-code', 'anthropic-api'].includes(provider)) throw Object.assign(new Error('unknown provider'), { status: 400 });
  if (apiKey !== undefined) writeSecrets({ anthropicApiKey: String(apiKey).trim() || null });
  patchConfig({ ai: { provider, ...(model ? { apiModel: model } : {}) } });
  const t = await ai.test(provider);
  saveData({ engineOk: t.ok });
  return { ...t, engine: ai.info() };
}

// ---------------- resume ----------------
const RESUME_SCHEMA = {
  type: 'object', additionalProperties: false,
  required: ['summary', 'current_role', 'years_experience', 'level', 'skills', 'strengths', 'highlights', 'gaps'],
  properties: {
    summary: { type: 'string' }, current_role: { type: 'string' }, years_experience: { type: 'number' },
    level: { type: 'string', enum: ['student', 'junior', 'mid', 'senior'] },
    skills: { type: 'array', items: { type: 'string' } },
    strengths: { type: 'array', items: { type: 'string' } },
    highlights: { type: 'array', items: { type: 'string' } },
    gaps: { type: 'array', items: { type: 'string' } },
  },
};

export async function uploadResume({ fileName, base64, text }) {
  const dir = statePath('uploads');
  fs.mkdirSync(dir, { recursive: true });
  let resume;
  if (text) {
    resume = { fileName: 'pasted.txt', mediaType: 'text/plain', text: String(text).slice(0, 60000) };
  } else {
    const ext = path.extname(fileName || '').toLowerCase();
    if (!['.pdf', '.docx', '.txt', '.md'].includes(ext)) throw Object.assign(new Error('Upload a PDF, DOCX, TXT or MD file'), { status: 400 });
    const buf = Buffer.from(String(base64 || ''), 'base64');
    if (!buf.length || buf.length > 8_000_000) throw Object.assign(new Error('File is empty or larger than 8 MB'), { status: 400 });
    const p = path.join(dir, `resume${ext}`);
    fs.writeFileSync(p, buf);
    resume = { fileName, path: p, mediaType: ext === '.pdf' ? 'application/pdf' : 'text/plain' };
    if (ext === '.docx') resume.text = docxText(p);
    else if (ext !== '.pdf') resume.text = buf.toString('utf8');
  }
  saveData({ resume, analysis: null });
  return analyseResume();
}

function docxText(p) {
  const py = "import sys,zipfile,re,html\nx=zipfile.ZipFile(sys.argv[1]).read('word/document.xml').decode('utf8')\nparas=re.findall(r'<w:p[ >].*?</w:p>',x,flags=re.S)\nsys.stdout.buffer.write('\\n'.join(t for t in (html.unescape(''.join(re.findall(r'<w:t[^>]*>(.*?)</w:t>',q,flags=re.S))) for q in paras) if t.strip()).encode('utf8'))";
  return execFileSync('python', ['-I', '-c', py, p], { encoding: 'utf8', windowsHide: true, timeout: 30000 }).slice(0, 60000);
}

export async function analyseResume() {
  const s = load();
  const r = s.data.resume;
  if (!r) throw Object.assign(new Error('No resume uploaded yet'), { status: 400 });
  let files = [];
  if (r.text) {
    const tmp = statePath('uploads', 'resume.txt');
    fs.writeFileSync(tmp, r.text);
    files = [{ path: tmp, name: 'resume.txt', mediaType: 'text/plain' }];
  } else files = [{ path: r.path, name: r.fileName, mediaType: r.mediaType }];
  const { data } = await ai.generateJSON({
    system: 'You analyse a developer resume for a learning coach. Be factual; never invent achievements.',
    prompt: `Analyse this resume. Their target: ${(s.data.goals || []).join(', ') || 'a modern startup engineering role'}. ${s.data.goalNotes || ''}\nReturn: one-paragraph summary, current role, years of experience, level, skills (as written), strengths, 3-6 highlights (with numbers when present), and the most important gaps for the target.`,
    schema: RESUME_SCHEMA, files, effort: 'medium',
  });
  saveData({ analysis: data });
  return view();
}

// ---------------- product recommendations ----------------
const RECS_SCHEMA = {
  type: 'object', additionalProperties: false, required: ['ideas'],
  properties: { ideas: { type: 'array', items: {
    type: 'object', additionalProperties: false,
    required: ['name', 'one_liner', 'problem', 'users', 'why_now', 'core_features', 'stack_mapping', 'hiring_signal', 'difficulty', 'rough_weeks'],
    properties: {
      name: { type: 'string' }, one_liner: { type: 'string' }, problem: { type: 'string' }, users: { type: 'string' }, why_now: { type: 'string' },
      core_features: { type: 'array', items: { type: 'string' } },
      stack_mapping: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['skill', 'used_for'], properties: { skill: { type: 'string' }, used_for: { type: 'string' } } } },
      hiring_signal: { type: 'string' }, difficulty: { type: 'string', enum: ['ambitious', 'stretch', 'very ambitious'] }, rough_weeks: { type: 'integer' },
    },
  } } },
};

export async function recommend() {
  const s = load();
  const d = s.data;
  const { data } = await ai.generateJSON({
    system: 'You are a senior startup engineer helping a developer choose ONE portfolio product to build while learning.',
    prompt: [
      `Developer: ${d.name || 'unknown'}, ${d.role || ''}, ${d.experience || ''}.`,
      d.analysis ? `Resume analysis: ${JSON.stringify(d.analysis)}` : '',
      `Goals: ${(d.goals || []).join(', ')}. Notes: ${d.goalNotes || '-'}. Time: about ${d.hoursPerDay || 2} hours a day, for as many weeks as the product needs.`,
      'Recommend exactly 3 distinct products that (1) solve a real, current problem people would pay for or use, (2) use EVERY skill on the resume plus the skills their goal requires (map each skill to a concrete feature), (3) can be built by one person, a small working piece every day, and (4) would impress a startup hiring manager. Let the three differ in size. rough_weeks: an honest guess of how many weeks each takes this learner, never rounded to a usual course length. Avoid generic todo/chat clones. Prefer problems with public data sources or APIs that are allowed to use.',
    ].filter(Boolean).join('\n'),
    schema: RECS_SCHEMA,
  });
  const st = load();
  st.recs = data.ideas.slice(0, 3);
  save(st);
  return view();
}

// ---------------- how many days ----------------
/** The AI works out how long this product takes this learner; `note` is what the learner wants it to know. The sample has its days already. */
export async function estimateLength({ note } = {}) {
  const d = load().data;
  if (!d.product) throw Object.assign(new Error('Choose a product first'), { status: 400 });
  if (d.product.mode === 'sample') {
    const days = JSON.parse(fs.readFileSync(path.join(CURRICULUM, 'roadmap.json'), 'utf8')).days.length;
    return saveData({ plan: { days, learn: days - Math.floor(days / 7), parts: [], why: 'This programme is already written, day by day.', later: '', note: '', for: lengthKey(d) }, length: days, lengthBy: 'sample' });
  }
  const own = String(note || '').trim().slice(0, 1000);
  const { data } = await ai.generateJSON({ system: 'You plan how long it takes one person to learn and build a software product. You are honest about time: neither kind nor strict.', prompt: lengthPrompt(d, own), schema: LENGTH_SCHEMA, effort: 'medium' });
  const plan = toPlan(data, d, own);
  return saveData({ plan, length: plan.days, lengthBy: 'ai' });
}

// ---------------- generation pipeline ----------------
const slugify = (x) => String(x || 'project').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'project';
let running = false;

function step(s, id, status, detail) {
  const st = s.run.steps.find((x) => x.id === id);
  st.status = status;
  if (detail !== undefined) st.detail = detail;
  save(s);
}

export function startGenerate() {
  if (running) throw Object.assign(new Error('Generation is already running'), { status: 409 });
  const s = load();
  const d = s.data;
  if (!d.name) throw Object.assign(new Error('Fill in "About you" first'), { status: 400 });
  if (!d.product) throw Object.assign(new Error('Choose a product first'), { status: 400 });
  if (!d.repoPath) throw Object.assign(new Error('Choose a project folder first'), { status: 400 });
  s.run = {
    status: 'running', startedAt: new Date().toISOString(), error: null,
    steps: [
      { id: 'profile', label: 'Write your learner profile', status: 'todo' },
      { id: 'roadmap', label: d.product.mode === 'sample' ? 'Load the sample programme' : 'Design your day-by-day roadmap (AI, ~5-15 min)', status: 'todo' },
      { id: 'repo', label: 'Create the project repository', status: 'todo' },
      { id: 'github', label: d.github?.method === 'skip' ? 'GitHub (skipped)' : 'Connect GitHub and push', status: 'todo' },
      { id: 'lessons', label: 'Write day 1 (AI, ~5-10 min; later days are written nightly)', status: 'todo' },
      { id: 'autostart', label: d.autostart === false ? 'Start with this computer (skipped)' : 'Start Forge with this computer (background service)', status: 'todo' },
      { id: 'finish', label: 'Start the schedule', status: 'todo' },
    ],
  };
  save(s);
  running = true;
  pipeline().catch((e) => {
    const st = load();
    st.run.status = 'failed';
    st.run.error = e.message;
    const cur = st.run.steps.find((x) => x.status === 'running');
    if (cur) { cur.status = 'failed'; cur.detail = e.message; }
    save(st);
    log('setup', `generation failed: ${e.message}`);
  }).finally(() => { running = false; });
  return view();
}

async function pipeline() {
  let s = load();
  const d = s.data;
  const slug = slugify(d.product.idea?.name || 'project');

  // 1. profile + config
  step(s, 'profile', 'running');
  writeFileAtomic(statePath('profile.md'), profileMarkdown(d));
  const programDir = d.product.mode === 'sample' ? 'curriculum' : `programs/${slug}`;
  const prevDir = loadConfig().programDir;
  patchConfig({
    user: { name: d.name.split(' ')[0] },
    repo: d.repoPath,
    github: { owner: '', name: d.repoName || slug, autoSync: d.github?.method !== 'skip' },
    schedule: { startDate: d.startDate || today(), dayStartHour: Number(d.dayEndsAt ?? 4), restWeekdays: d.restWeekdays || [], pace: 1, pauses: [] },
  });
  step(s, 'profile', 'done', 'state/profile.md');

  // 2. roadmap
  s = load();
  step(s, 'roadmap', 'running');
  if (d.product.mode !== 'sample') {
    const dir = path.join(ROOT, programDir);
    if (!(d.lengthBy === 'own' && d.length) && !view().planCurrent) { await estimateLength({ note: d.plan?.note }); Object.assign(d, load().data); } // nobody looked at the number of days, or the product changed since
    for (const sub of ['days', 'src', 'checkpoints', 'overrides']) fs.mkdirSync(path.join(dir, sub), { recursive: true });
    fs.copyFileSync(path.join(CURRICULUM, 'src', '_build.py'), path.join(dir, 'src', '_build.py'));
    await ai.runTask({ prompt: roadmapPrompt(d, programDir), timeoutMinutes: Math.max(40, Math.ceil(d.length / 2)) }); // a longer plan takes longer to write
    let errors = roadmapErrors(dir, d.length);
    if (errors.length) {
      await ai.runTask({ prompt: `The roadmap at ${programDir}/roadmap.json has validation errors. Fix them all (keep everything else), then run: node tools/validate-roadmap.mjs ${programDir}\nErrors:\n${errors.slice(0, 40).join('\n')}`, timeoutMinutes: 20 });
      errors = roadmapErrors(dir, d.length);
      if (errors.length) throw new Error(`the generated roadmap is still invalid: ${errors.slice(0, 3).join('; ')}`);
    }
  }
  if (programDir !== prevDir) archiveProgress(prevDir);
  patchConfig({ programDir });
  const rm = JSON.parse(fs.readFileSync(path.join(ROOT, programDir, 'roadmap.json'), 'utf8'));
  step(load(), 'roadmap', 'done', `${rm.program.name}: ${rm.days.length} days`);

  // 3. project repo
  s = load();
  step(s, 'repo', 'running');
  const repo = d.repoPath;
  fs.mkdirSync(repo, { recursive: true });
  if (!git.isRepo(repo)) await git.git(repo, ['init', '-q', '-b', 'main']);
  const put = (f, body) => { const p = path.join(repo, f); if (!fs.existsSync(p)) { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, body); } };
  put('README.md', readme(rm));
  put('.gitignore', GITIGNORE);
  put('docs/PRODUCT.md', productDoc(rm, d));
  put('docs/retro/.gitkeep', '');
  await git.git(repo, ['add', '-A']);
  const c = await git.git(repo, ['commit', '-q', '-m', `chore: day 0 - ${rm.program.product} repository created by Forge`]);
  step(load(), 'repo', 'done', `${repo}${c.code === 0 ? '' : ' (nothing new to commit)'}`);

  // 4. GitHub
  s = load();
  if (d.github?.method && d.github.method !== 'skip') {
    step(s, 'github', 'running');
    const token = gh.getToken(d.github.method);
    if (!token) throw new Error(d.github.method === 'token' ? 'No GitHub token was given' : 'Git has no GitHub login stored on this PC - choose "paste a token" instead');
    const r = await gh.ensureRepo(token, { name: d.repoName || slug, isPrivate: d.github.visibility !== 'public', description: rm.program.tagline });
    const remote = await git.remoteUrl(repo);
    if (!remote) await git.git(repo, ['remote', 'add', 'origin', r.cloneUrl]);
    const p = await git.git(repo, ['push', '-u', 'origin', 'main'], { timeoutMs: 180000, token: d.github.method === 'token' ? token : null });
    if (p.code !== 0) throw new Error(`push failed: ${(p.err || p.out).split('\n').slice(-2).join(' ')}`);
    patchConfig({ github: { owner: r.fullName.split('/')[0], name: r.fullName.split('/')[1] } });
    step(load(), 'github', 'done', `${r.url} (${d.github.visibility === 'public' ? 'public' : 'private'})`);
  } else {
    step(s, 'github', 'skipped', 'you can add a remote later');
  }

  // 5. first lesson pack
  step(load(), 'lessons', 'running');
  const day1 = path.join(ROOT, programDir, 'days', 'day-01.json');
  if (!fs.existsSync(day1)) {
    const r = await writeDay(1, 'setup');
    if (!r.ok) throw new Error(`day 1 could not be written: ${r.errors?.join('; ') || r.note || 'unknown error'}`);
  }
  step(load(), 'lessons', 'done', 'day 1 ready - days 2+ are written each morning (or Settings → Daily jobs → Write upcoming days)');

  // 6. run at startup (the learner gave permission in the wizard)
  s = load();
  if (d.autostart !== false) {
    step(s, 'autostart', 'running');
    try { const a = await AUTO.enable(); step(load(), 'autostart', 'done', a.how); } catch (e) { step(load(), 'autostart', 'failed', `${e.message} - you can enable it later in Settings → System`); }
  } else step(s, 'autostart', 'skipped', 'enable it any time in Settings → System');

  // 7. finish
  s = load();
  step(s, 'finish', 'done', `starts ${loadConfig().schedule.startDate}`);
  s = load();
  s.complete = true;
  s.run.status = 'done';
  s.run.finishedAt = new Date().toISOString();
  save(s);
  log('setup', `programme ready: ${rm.program.name} in ${programDir}`);
}

/** days: how many were ordered. A plan that stops early is not finished. */
function roadmapErrors(dir, days) {
  try { const rm = JSON.parse(fs.readFileSync(path.join(dir, 'roadmap.json'), 'utf8')); return [...(rm.days?.length === days ? [] : [`the roadmap has ${rm.days?.length || 0} days, but ${days} were ordered`]), ...validateRoadmap(rm)]; } catch (e) { return [`roadmap.json missing or not JSON: ${e.message}`]; }
}

function archiveProgress(prevDir) {
  const has = fs.existsSync(statePath('progress.json'));
  if (!has) return;
  const dest = statePath('archive', `${new Date().toISOString().replace(/[:.]/g, '-')}-${slugify(prevDir)}`);
  fs.mkdirSync(dest, { recursive: true });
  // the previous saves and the daily backups go along: a damaged file must never bring the old programme back
  for (const f of ['progress.json', 'scheduler.json', 'progress.json.bak', 'scheduler.json.bak', 'revision.json', 'revision.json.bak', 'backups']) if (fs.existsSync(statePath(f))) fs.renameSync(statePath(f), path.join(dest, f));
  P.reload();
  log('setup', `previous programme progress archived to ${dest}`);
}

const today = () => new Date(Date.now() - 4 * 3600_000).toISOString().slice(0, 10);

function profileMarkdown(d) {
  const a = d.analysis || {};
  return [
    '# Learner profile (local only - state/ is never committed)', '',
    `- **Name:** ${d.name}${d.githubHandle ? ` (GitHub: ${d.githubHandle})` : ''}. Call them ${d.name.split(' ')[0]}.`,
    `- **Role:** ${d.role || a.current_role || '-'}; ${d.experience || (a.years_experience != null ? `${a.years_experience} years` : '')} (${a.level || 'level unknown'}).`,
    `- **Goal:** ${(d.goals || []).join(', ')}. ${d.goalNotes || ''}`,
    `- **Schedule:** ~${d.hoursPerDay || 2} h/day; the Forge day ends at ${String(d.dayEndsAt ?? 4).padStart(2, '0')}:00${(d.restWeekdays || []).length ? `; rest weekdays: ${d.restWeekdays.join(', ')}` : ''}.`,
    `- **Machine:** ${d.machine || 'Windows 11, PowerShell/Git Bash'}. Project repo: ${d.repoPath}.`,
    `- **Style:** ${d.style || 'concise, honest, hints before solutions'}.`, '',
    '## Resume analysis', a.summary || '-', '',
    `Skills: ${(a.skills || []).join(', ')}`, `Strengths: ${(a.strengths || []).join('; ')}`,
    `Highlights: ${(a.highlights || []).join('; ')}`, `Gaps for the goal: ${(a.gaps || []).join('; ')}`, '',
    '## Resume (text) - use for resume-defence / STAR lessons; never invent achievements',
    (d.resume?.text || '(PDF resume - see state/uploads)').slice(0, 12000),
  ].join('\n');
}

export function roadmapPrompt(d, programDir) {
  const idea = d.product.idea;
  return [
    `Design a ${d.length}-day learning programme and write it to ${programDir}/roadmap.json.`,
    lengthRules(d),
    'Read state/profile.md (the learner) and curriculum/roadmap.json (the bundled sample programme - copy its exact JSON format, depth and daily rhythm, but not its length).',
    `The learner will build this product day by day: ${JSON.stringify(idea)}`,
    `Goals: ${(d.goals || []).join(', ')}. ${d.goalNotes || ''} About ${d.hoursPerDay || 2} hours a day.`,
    `Rules: program.days = ${d.length}; every 7th day and the last day are kind "review" (recap, DSA/interview practice, resume defence, a tagged release); other days are "learn". ${d.length > 60 ? 'Write the file in several goes of about 30 days, so nothing gets cut off.' : ''}`.trim(),
    'Each day has exactly three tracks with keys python, react, stack (keep these keys) - use program.track_labels to name what the three slots mean for this learner (e.g. {"python":"Backend (Java)","react":"Frontend (Angular)","stack":"Stack"}).',
    'Order topics from fundamentals to advanced, and make each day\'s mission a concrete, testable increment of the product with an exact "contract" (files, function signatures, endpoints, behaviour) on learn days. Cover every skill on the resume and the skills the goal needs; include interview preparation near the end.',
    'Fill program: name, product, tagline, days, weeks, daily_shape, product_pitch, problems (2-4), resume_stack_map, track_labels; phases (title, weeks, goal); repo_layout; days[].',
    `When done run: node tools/validate-roadmap.mjs ${programDir}  and fix every ERROR until it prints 0 errors. Write nothing else.`,
    'Finish with one line: DONE roadmap or FAILED roadmap: <reason>.',
  ].filter(Boolean).join('\n');
}

function readme(rm) {
  const p = rm.program;
  return `# ${p.product}\n\n**${p.tagline}**\n\n${p.product_pitch}\n\n## The problems it solves\n${p.problems.map((x, i) => `${i + 1}. ${x}`).join('\n')}\n\n## Build plan\n| Phase | Weeks | Goal |\n|---|---|---|\n${rm.phases.map((ph) => `| ${ph.title} | ${ph.weeks.join(', ')} | ${ph.goal} |`).join('\n')}\n\n## Repository layout\n\`\`\`\n${rm.repo_layout}\n\`\`\`\n\n## Status\nDay 0 - repository created by Forge. Built one day at a time during ${p.name}.\n`;
}

function productDoc(rm, d) {
  const idea = d.product.idea || {};
  return `# ${rm.program.product} - product brief\n\n## Problem\n${idea.problem || rm.program.problems.join('\n')}\n\n## Users\n${idea.users || '-'}\n\n## Why now\n${idea.why_now || '-'}\n\n## Core features\n${(idea.core_features || []).map((f) => `- ${f}`).join('\n') || '-'}\n${rm.program.later ? `\n## Left for later\n${rm.program.later}\n` : ''}`;
}

const GITIGNORE = `__pycache__/\n*.py[cod]\n.venv/\nvenv/\n*.egg-info/\n.pytest_cache/\n.coverage\nhtmlcov/\nnode_modules/\ndist/\nbuild/\n.next/\ncoverage/\n*.tsbuildinfo\n.env\n.env.*\n!.env.example\nfrontend/src/__forge__/\nscratch/\n.DS_Store\nThumbs.db\n.idea/\n`;
