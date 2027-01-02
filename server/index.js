// Forge local server: pages + JSON API + SSE. Binds to 127.0.0.1 only.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, PUBLIC, STATE, loadConfig, checkPatch, patchConfig, saveConfig, publicConfig, migrateSecrets, readSecrets, writeSecrets } from './config.js';
import { roadmap, getDay, hasDayFile, totalDays } from './curriculum.js';
import * as P from './progress.js';
import * as S from './schedule.js';
import * as A from './assess.js';
import { secondLook, byItself } from './secondlook.js';
import * as REV from './revision.js';
import { tonight } from './tonight.js';
import * as B from './build.js';
import * as J from './jobs.js';
import * as git from './git.js';
import { notify, history as notifyHistory, telegram } from './notify/index.js';
import { mentor } from './ai/mentor.js';
import { startScheduler, stopScheduler, tick, lastTick } from './scheduler.js';
import { log, scrub, recent as recentLogs } from './log.js';
import * as CG from './contentgen.js';
import * as SETUP from './setup.js';
import * as AI from './ai/index.js';
import * as HELP from './help.js';
import * as AUTO from './autostart.js';
import * as CHANGES from './changes.js';
import * as CODEMAP from './codemap.js';
import * as CMD from './command.js';
import * as FOCUS from './focus.js';
import * as KIT from './learnkit.js';
import * as RESUME from './resume/index.js';
import * as COACH from './resume/coach.js';
import * as COMMITS from './commits.js';
import { usageGuard } from './guard.js';
import { insights, ownNotes } from './insights.js';
import * as PTR from './pointers.js';
import * as MEM from './memory.js';
import * as REPO from './repo.js';
import * as TERM from './terminal.js';
import * as LANG from './lang.js';
import * as GUIDE from './guide.js';
import { CACHE, SAFE, sendFile, inside, buildId } from './files.js';
import { backupState, sweepTemp, incidents, onIncident } from './store.js';
import { stopAll } from './proc.js';

const VERSION = '1.0.0';
const STARTED = Date.now();
const cfg0 = loadConfig();
const PORT = Number(process.env.FORGE_PORT || cfg0.port);
const ALLOWED_HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

// ---------------- helpers ----------------
const routes = [];
const route = (method, pattern, handler) => {
  const keys = [];
  const re = new RegExp(`^${pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; })}$`);
  routes.push({ method, re, keys, handler });
};
function send(res, status, body, headers = {}) {
  const isBuf = Buffer.isBuffer(body);
  const data = isBuf || typeof body === 'string' ? body : JSON.stringify(body);
  res.writeHead(status, {
    'content-type': isBuf ? 'application/octet-stream' : typeof body === 'string' ? 'text/plain; charset=utf-8' : 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    ...SAFE,
    ...headers,
  });
  res.end(data);
}
/** The JSON object of a request. Too much data is refused without keeping it (the rest is read and dropped, so the answer arrives). */
function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const no = (status, message) => { reject(Object.assign(new Error(message), { status })); req.removeAllListeners('data'); req.resume(); };
    if (Number(req.headers['content-length']) > limit) { no(413, 'body too large'); return; }
    const parts = [];
    let size = 0;
    req.on('data', (d) => { size += d.length; if (size > limit) no(413, 'body too large'); else parts.push(d); });
    req.on('error', (e) => no(400, e.message));
    req.on('end', () => {
      if (size > limit) return;
      if (!size) { resolve({}); return; }
      let body;
      try { body = JSON.parse(Buffer.concat(parts).toString('utf8')); } catch { no(400, 'invalid JSON'); return; }
      if (!body || typeof body !== 'object' || Array.isArray(body)) no(400, 'the body must be a JSON object'); else resolve(body);
    });
  });
}
const VENDOR = {
  '/vendor/marked.js': path.join(ROOT, 'node_modules', 'marked', 'lib', 'marked.esm.js'),
  '/vendor/hljs.js': path.join(ROOT, 'node_modules', '@highlightjs', 'cdn-assets', 'highlight.min.js'),
  '/vendor/xterm.js': path.join(ROOT, 'node_modules', '@xterm', 'xterm', 'lib', 'xterm.mjs'),
  '/vendor/xterm.css': path.join(ROOT, 'node_modules', '@xterm', 'xterm', 'css', 'xterm.css'),
  '/vendor/xterm-fit.js': path.join(ROOT, 'node_modules', '@xterm', 'addon-fit', 'lib', 'addon-fit.mjs'),
  '/fonts/cinzel.woff2': path.join(ROOT, 'node_modules', '@fontsource-variable', 'cinzel', 'files', 'cinzel-latin-wght-normal.woff2'),
  '/fonts/inter.woff2': path.join(ROOT, 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-opsz-normal.woff2'),
  '/fonts/jbmono-400.woff2': path.join(ROOT, 'node_modules', '@fontsource', 'jetbrains-mono', 'files', 'jetbrains-mono-latin-400-normal.woff2'),
  '/fonts/jbmono-600.woff2': path.join(ROOT, 'node_modules', '@fontsource', 'jetbrains-mono', 'files', 'jetbrains-mono-latin-600-normal.woff2'),
};
const PAGES = { '/codemap': 'codemap.html', '/setup': 'setup.html', '/': 'index.html', '/learn': 'study.html', '/build': 'study.html', '/assess': 'assess.html', '/plan': 'plan.html', '/settings': 'settings.html', '/admin': 'settings.html', '/howto': 'howto.html', '/fuel': 'fuel.html', '/progress': 'progress.html', '/resume': 'resume.html', '/interview': 'interview.html', '/commits': 'commits.html', '/notes': 'notes.html', '/memory': 'memory.html' };

const EDITOR = path.join(ROOT, 'node_modules', 'monaco-editor', 'min', 'vs'); // the editor of VS Code, in many small files

function serveStatic(req, res, pathname, versioned) {
  const page = PAGES[pathname];
  if (pathname.startsWith('/vendor/vs/')) return sendFile(req, res, inside(EDITOR, pathname.slice(11)), CACHE.library);
  const file = VENDOR[pathname] || (page ? path.join(PUBLIC, page) : inside(PUBLIC, pathname));
  if (!file) return send(res, 403, 'forbidden');
  const library = VENDOR[pathname] && !file.startsWith(PUBLIC);
  const picture = /\.(webp|png|jpe?g|avif|svg|ico)$/i.test(file);
  return sendFile(req, res, file, library || picture ? (versioned ? CACHE.fixed : library ? CACHE.library : CACHE.picture) : CACHE.check);
}

// ---------------- view models ----------------
function sanitizeDay(day) {
  const { assessment, ...rest } = day;
  return { ...rest, hasAssessment: !!assessment, assessmentShape: assessment ? assessment.rounds.map((r) => ({ level: r.level, ask: r.ask, pass: r.pass })) : null };
}

function weekStrip(s) {
  const cfg = loadConfig();
  const total = totalDays();
  const today = S.programDate(new Date(), cfg);
  return Array.from({ length: 14 }, (_, i) => {
    const d = S.addDays(today, i - 6);
    const c = s.closed[d];
    return { date: d, label: S.fmtDate(d), active: S.isActive(d, cfg), paused: !!S.isPaused(d, cfg), today: d === today, closed: !!c, hit: c ? c.hit : null, finished: c?.finished || [], target: d >= cfg.schedule.startDate ? S.expectedBy(d, total, cfg) : 0 };
  });
}

function stateVM() {
  const cfg = loadConfig();
  const reviews = A.warmupDue();
  const completed = P.completedCount();
  const st = S.scheduleStatus(completed);
  const n = P.currentDay();
  const day = getDay(n);
  const s = J.schedState();
  const missed = Object.values(s.closed).filter((c) => c.active && c.hit === false).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7);
  return {
    version: VERSION,
    build: buildId(), // changes when a file in public/ changes: an open page reloads itself once
    setupComplete: SETUP.isComplete(),
    program: { name: roadmap()?.program?.name, product: roadmap()?.program?.product, trackLabels: roadmap()?.program?.track_labels || null },
    user: cfg.user,
    today: st,
    tonight: tonight(reviews),
    currentDay: n,
    completed,
    total: totalDays(),
    graduated: P.graduated(),
    streak: J.streak(s),
    timer: P.timerInfo(),
    day: day ? { n, title: day.title, tagline: day.tagline, summary_md: day.summary_md, kind: day.kind, week: day.week, minutes: day.minutes, mentor_notes_md: day.mentor_notes_md, remedial_md: day.remedial_md, eval: P.evaluate(n) } : null,
    missing: J.missingFor(n),
    missed,
    week: weekStrip(s),
    activityToday: P.activityOn(st.today),
    telegram: { connected: !!(cfg.notify.telegram?.enabled && cfg.notify.telegram.chatId), bot: cfg.notify.telegram?.bot || '' },
    mentor: mentor.status(),
    schedule: cfg.schedule,
    warmupDue: reviews,
    revision: { locked: REV.locked() },
    focus: FOCUS.status(),
    fuel: KIT.fuelState(),
    scenes: KIT.scenes(),
    photos: KIT.photos(),
    guard: usageGuard(),
    lastTick,
    repaired: incidents.slice(-5), // damaged files that were restored since Forge started: {file, at, from}
    phase: roadmap().phases.find((p) => p.weeks.includes(day?.week)) || null,
  };
}

function planVM() {
  const rm = roadmap();
  const current = P.currentDay();
  return {
    program: rm.program,
    phases: rm.phases,
    current,
    completed: P.completedCount(),
    days: rm.days.map((d) => {
      const rec = P.snapshot().days[String(d.day)];
      return {
        day: d.day, week: d.week, phase: d.phase, kind: d.kind, title: d.title,
        tracks: Object.fromEntries(Object.entries(d.tracks).map(([k, t]) => [k, t.title])),
        mission: d.mission.title,
        status: rec?.completedAt ? 'done' : d.day === current ? 'current' : d.day < current ? 'open' : 'locked',
        completedAt: rec?.completedAt || null,
        projected: S.projectedDate(d.day),
        hasContent: hasDayFile(d.day),
      };
    }),
  };
}

// ---------------- routes ----------------
route('GET', '/api/health', () => ({ ok: true, version: VERSION, uptimeSec: Math.round((Date.now() - STARTED) / 1000), pid: process.pid, supervised: !!process.env.FORGE_SUPERVISED }));
route('GET', '/api/state', () => stateVM());
route('GET', '/api/plan', () => planVM());

route('GET', '/api/day/:n', ({ n }) => {
  const day = getDay(Number(n));
  if (!day) throw Object.assign(new Error('no such day'), { status: 404 });
  const num = Number(n);
  const current = P.currentDay();
  const locked = num > current;
  if (num > current + 2) {
    return { locked: true, peek: false, day: { day: num, title: day.title, tagline: day.tagline, week: day.week, kind: day.kind }, current };
  }
  const rec = P.dayRec(num);
  return {
    locked, peek: locked, current,
    day: sanitizeDay(day),
    progress: { lessons: rec.lessons, steps: rec.steps, mentor: rec.mentor, waived: rec.waived, manual: rec.manual },
    eval: P.evaluate(num),
    roadmap: roadmap().days.find((d) => d.day === num),
  };
});
route('POST', '/api/day/:n/lesson', ({ n }, b) => {
  if (!P.isUnlocked(Number(n))) throw Object.assign(new Error('locked'), { status: 403 });
  return P.setLesson(Number(n), String(b.id), !!b.done);
});
route('POST', '/api/day/:n/step', ({ n }, b) => { P.setStep(Number(n), Number(b.idx), !!b.done); return { ok: true }; });
route('POST', '/api/day/:n/manual', ({ n }, b) => {
  if (!P.isUnlocked(Number(n))) throw Object.assign(new Error('locked'), { status: 403 });
  return P.setManual(Number(n), String(b.id), !!b.done);
});
route('POST', '/api/day/:n/checks/run', async ({ n }, b) => B.runChecks(Number(n), b.id || null));
route('GET', '/api/checks/running', () => ({ running: B.isRunning() }));
route('POST', '/api/day/:n/mentor-review', ({ n }) => {
  const num = Number(n);
  if (!P.isUnlocked(num)) throw Object.assign(new Error('locked'), { status: 403 });
  J.jobMissionReview(num).then((r) => log('review', `day ${num} mission review: ${JSON.stringify(r)}`)).catch((e) => log('review', `day ${num}: ${e.message}`));
  return { accepted: true };
});

route('GET', '/api/assess/:n', ({ n }) => ({ ...A.status(Number(n)), eval: P.evaluate(Number(n)), current: P.currentDay() }));
route('POST', '/api/assess/:n/:level/start', ({ n, level }, b) => A.start(Number(n), level, { now: b?.now === true }));
route('POST', '/api/assess/:n/:level/draft', ({ n, level }, b) => A.draft(Number(n), level, String(b.attemptId), b.answers));
const withSecond = (n, level, r) => ({ ...r, second: byItself(P.roundRec(n, level).attempts.find((a) => a.id === r.attemptId)) }); // what the Mentor looks at again by itself
route('GET', '/api/assess/:n/:level/last', ({ n, level }) => withSecond(Number(n), level, A.review(Number(n), level)));
route('POST', '/api/assess/:n/:level/submit', async ({ n, level }, b) => withSecond(Number(n), level, await A.submit(Number(n), level, b.attemptId, b.answers || {})));
route('POST', '/api/assess/:n/:level/look', ({ n, level }, b) => secondLook(Number(n), level, String(b.attemptId), { qid: b.qid ? String(b.qid) : null, note: b.note }));
route('POST', '/api/assess/try', async (_, b) => A.tryCode(String(b.qid), String(b.code || '')));
route('GET', '/api/warmup', () => ({ questions: A.warmup() }));
route('POST', '/api/warmup', async (_, b) => A.warmupAnswer(String(b.qid), b.answer));

route('GET', '/api/revision', () => REV.view());
route('POST', '/api/revision', async (_, b) => REV.answer(b.qid, b.answer));

route('POST', '/api/timer', (_, b) => { const t = P.timer(b.action === 'start' ? 'start' : 'stop'); FOCUS.watch(); return t; });

route('GET', '/api/git', async () => B.repoStatus());
route('POST', '/api/git/sync', async (_, b) => {
  const cfg = loadConfig();
  const msg = String(b.message || '').trim() || `chore: progress on day ${P.currentDay()}`;
  P.touch('git');
  return git.commitAndPush(cfg.repo, msg);
});

// ---------------- the project inside Forge: files, terminals, Python help, and every step explained ----------------
route('GET', '/api/repo', () => REPO.tree());
route('GET', '/api/repo/file', (_, __, req) => { const q = asked(req); return REPO.read(q.path, { head: q.head === '1' }); });
route('GET', '/api/repo/stamps', (_, __, req) => REPO.stamps(asked(req).paths));
route('GET', '/api/repo/search', (_, __, req) => REPO.search(asked(req).q));
route('GET', '/api/repo/run', (_, __, req) => REPO.howToRun(asked(req).path) || {});
route('POST', '/api/repo/:what', ({ what }, b) => {
  const f = { save: REPO.save, new: REPO.make, move: REPO.move, remove: REPO.remove, restore: REPO.restore, discard: REPO.discard, pull: REPO.pull }[what];
  if (!f) throw Object.assign(new Error('unknown action'), { status: 404 });
  return f(b);
});
route('GET', '/api/terminal', () => TERM.list());
route('POST', '/api/terminal', (_, b) => TERM.open(b));
route('POST', '/api/terminal/:id', ({ id }, b) => (b.close ? TERM.close(id) : TERM.write(id, b)));
route('POST', '/api/lang/look', (_, b) => LANG.look(b));
route('POST', '/api/lang/forget', (_, b) => LANG.forget(b));
route('POST', '/api/lang/:what', ({ what }, b) => LANG.ask(what, b));
LANG.onProblems((p) => broadcast({ kind: 'problems', ...p }));
route('GET', '/api/guide/:n', ({ n }) => GUIDE.view(Number(n)));
route('POST', '/api/guide/:n', ({ n }, b) => GUIDE.rewrite(Number(n), b));
GUIDE.onChange((g) => broadcast({ kind: 'guide', ...g }));

route('GET', '/api/config', () => publicConfig());
route('POST', '/api/config', (_, b) => {
  const allowed = ['schedule', 'notify', 'assess', 'revision', 'mentor', 'user', 'github', 'repo', 'contentgen', 'resume', 'commits'];
  const patch = Object.fromEntries(Object.entries(b || {}).filter(([k]) => allowed.includes(k)));
  if (patch.repo !== undefined && (typeof patch.repo !== 'string' || !fs.existsSync(patch.repo))) throw Object.assign(new Error('repo folder does not exist'), { status: 400 });
  if (patch.commits) patch.commits = { author: patch.commits.author }; // repositories only via /api/commits/follow, which looks at the folder first
  if (patch.notify?.telegram) delete patch.notify.telegram.token; // tokens only via /api/telegram/connect
  patchConfig(checkPatch(patch));
  J.reviseVerdicts();
  log('config', `updated: ${Object.keys(patch).join(', ')}`);
  return publicConfig();
});
const pauseDays = (b) => {
  const cfg = loadConfig();
  const from = String(b.from || S.programDate());
  const to = String(b.to || from);
  const pauses = [...(cfg.schedule.pauses || []).filter((p) => p.from !== from || p.to !== to), { from, to, reason: String(b.reason || 'pause').slice(0, 80) }];
  patchConfig(checkPatch({ schedule: { pauses } }));
  J.reviseVerdicts();
  log('config', `pause ${from}..${to}`);
  return loadConfig().schedule;
};
route('POST', '/api/schedule/pause', (_, b) => pauseDays(b));
const unpauseDays = (b) => {
  const now = loadConfig().schedule.pauses || [];
  const from = String(b.from || '');
  const listed = now.filter((p) => p.from !== from); // a pause picked from the list goes as a whole; a date inside one ends it there
  patchConfig({ schedule: { pauses: listed.length < now.length ? listed : S.resumeFrom(now, from) } });
  J.reviseVerdicts();
  return loadConfig().schedule;
};
route('POST', '/api/schedule/unpause', (_, b) => unpauseDays(b));
route('POST', '/api/schedule/rebase', () => {
  // Accept the delay: move the start date forward until "expected by yesterday" equals what is completed.
  const cfg = loadConfig();
  const completed = P.completedCount();
  const yesterday = S.addDays(S.programDate(), -1);
  let guard = 0;
  while (S.expectedBy(yesterday, totalDays(), cfg) > completed && guard++ < 500) {
    cfg.schedule.startDate = S.addDays(cfg.schedule.startDate, 1);
  }
  saveConfig(cfg);
  log('config', `rebased start date to ${cfg.schedule.startDate}`);
  return { startDate: cfg.schedule.startDate, status: S.scheduleStatus(completed) };
});

route('GET', '/api/notify', () => ({ history: notifyHistory(40) }));
route('POST', '/api/notify/test', async (_, b) => notify({ title: 'Forge test', text: `Test message from your Forge mentor (${new Date().toLocaleString('en-IN')}).`, level: 'info', force: true, phone: b.channel !== 'toast', toast: b.channel !== 'telegram' }));
route('POST', '/api/telegram/connect', async (_, b) => {
  const cfg = loadConfig();
  const token = String(b.token || readSecrets().telegramToken || '').trim();
  if (!/^\d+:[\w-]{30,}$/.test(token)) throw Object.assign(new Error('That does not look like a bot token (format 123456:ABC...)'), { status: 400 });
  const r = await telegram.connect(token).catch((e) => { throw Object.assign(new Error(e.message), { status: 400 }); });
  writeSecrets({ telegramToken: token });
  patchConfig({ notify: { telegram: { bot: r.bot, chatId: r.chatId || '', enabled: !!r.chatId } } });
  if (r.chatId) {
    await telegram.send(token, r.chatId, `Forge is connected. Daily briefs, nudges and missed-target alerts will arrive here.\nhttp://127.0.0.1:${cfg.port}`);
    log('notify', `telegram connected (@${r.bot})`);
  }
  return r;
});
route('POST', '/api/telegram/disconnect', () => { writeSecrets({ telegramToken: null }); patchConfig({ notify: { telegram: { enabled: false, chatId: '', bot: '' } } }); return { ok: true }; });

// ---------------- the Mentor bar: one place that controls the whole app ----------------
const recentInstant = []; // told to Claude with the next message so it knows what already happened
let activeClient = null; // the window the learner used last; app-control commands go there
const say = (reply, links) => mentor.record({ role: 'assistant', text: reply, instant: true, links });
route('POST', '/api/command', async (_, b) => {
  const text = String(b.text || '').trim().slice(0, 8000);
  if (!text) throw Object.assign(new Error('say something first'), { status: 400 });
  activeClient = String(b.cid || '') || activeClient;
  const r = b.ai ? null : CMD.instant(text, stateVM(), { pause: pauseDays, unpause: (from) => unpauseDays({ from }), marked: String(b.screen?.selection || '').trim() });
  if (r) {
    mentor.record({ role: 'user', source: 'user', text, instant: true });
    if (r.run === 'sync') {
      const x = await J.jobSync('asked').catch((e) => ({ ok: false, error: e.message }));
      r.reply = x?.nothing ? 'Nothing new to push. Everything is on GitHub.' : x?.ok ? 'Committed and pushed to GitHub.' : x?.skipped ? 'There is no project repository to push yet. Step 1 of the first mission creates it.' : `The push did not go through: ${x?.error || 'GitHub gave no reason'}.`;
      r.ui = [{ action: 'refresh' }];
    }
    say(r.reply, r.links);
    recentInstant.push(text);
    recentInstant.splice(0, Math.max(0, recentInstant.length - 6));
    broadcast({ kind: 'instant', cid: b.cid || null, text, reply: r.reply, links: r.links });
    log('command', `instant: ${text.slice(0, 80)}`);
    return { instant: true, reply: r.reply, ui: r.ui || [], undo: r.undo || null, links: r.links || [] };
  }
  const guard = usageGuard();
  if (guard.limited && !b.force) return { blocked: true, guard };
  const context = CMD.screenContext(b.screen || {}, recentInstant.splice(0).slice(-6));
  mentor.send(text, { source: 'user', context, about: String(b.screen?.selection || '').trim().slice(0, 300) || undefined, seen: MEM.seenAt(b.screen || {}) }).catch((e) => log('mentor', `turn failed: ${e.message}`));
  return { accepted: true, status: mentor.status() };
});
route('POST', '/api/ui', (_, b) => {
  const cmds = (Array.isArray(b.commands) ? b.commands : [b]).slice(0, 8).map((c) => CMD.uiCommand(c));
  const n = broadcast({ kind: 'ui', commands: cmds }, activeClient);
  return { sent: cmds, delivered: n, note: n ? undefined : 'no Forge window is open right now' };
});

// ---------------- focus sessions, notes, runnable lesson code, Fuel ----------------
route('GET', '/api/focus', () => FOCUS.status());
route('GET', '/api/insights', () => insights());
route('POST', '/api/focus/:what', ({ what }, b) => {
  const f = { start: () => FOCUS.start(b), pause: FOCUS.pause, resume: FOCUS.resume, extend: () => FOCUS.extend(b.minutes), stop: () => FOCUS.finish(false) }[what];
  if (!f) throw Object.assign(new Error('unknown focus action'), { status: 404 });
  const r = f();
  broadcast({ kind: 'focus', focus: r });
  return r;
});
FOCUS.setOnDone(({ minutes, label }) => {
  notify({ title: 'Focus session done', text: `${minutes} minutes${label ? ` on ${label}` : ''}. Stand up, drink water, look far away.`, level: 'info' }).catch(() => {});
  broadcast({ kind: 'focus', focus: FOCUS.status(), done: { minutes, label } });
});
FOCUS.setOnCut(() => { log('focus', 'the clock stopped at the last sign of life (power cut or sleep)'); broadcast({ kind: 'focus', focus: FOCUS.status() }); });
route('GET', '/api/notes/:day', ({ day }) => KIT.notesFor(Number(day)));
route('POST', '/api/notes/:day', ({ day }, b) => KIT.saveNote(Number(day), b.lesson, b.text));
// passages the learner marked, each with the Mentor's explanation (server/pointers.js)
route('GET', '/api/pointers', (_, __, req) => { const q = asked(req); return q.path ? { pointers: PTR.list(q) } : { pointers: PTR.list(), own: ownNotes() }; });
route('GET', '/api/pointers/:id', ({ id }) => PTR.one(id));
route('POST', '/api/pointers', (_, b) => PTR.add(b));
route('POST', '/api/pointers/:id', ({ id }, b) => PTR.edit(id, b));
route('POST', '/api/pointers/:id/explain', ({ id }, b) => PTR.explain(id, b));
PTR.onChange((p) => broadcast({ kind: 'pointer', ...p }));
// what they asked the Mentor, one card per doubt (server/memory.js)
route('GET', '/api/memory', (_, __, req) => (asked(req).brief ? MEM.brief() : MEM.overview()));
route('POST', '/api/memory/read', () => MEM.readNow());
route('GET', '/api/memory/:id', ({ id }) => MEM.one(id));
route('GET', '/api/memory/:id/talk', ({ id }) => MEM.talk(id));
route('POST', '/api/memory/:id', ({ id }, b) => MEM.edit(id, b));
route('POST', '/api/memory/:id/explain', ({ id }, b) => MEM.explain(id, b));
MEM.onChange((m) => broadcast({ kind: 'memory', ...m }));
route('POST', '/api/run', async (_, b) => KIT.runSnippet(b || {}));
// ---------------- the resume: every line, every question about it, every commit behind it ----------------
const asked = (req) => Object.fromEntries(new URL(req.url, 'http://x').searchParams);
route('GET', '/api/resume', () => RESUME.view());
route('GET', '/api/resume/today', async () => { const b = RESUME.brief(); return { ...b, commits: await COMMITS.lately().catch(() => null) }; });
route('GET', '/api/resume/story/:id', ({ id }) => RESUME.full(id));
route('GET', '/api/resume/number/:id', ({ id }) => RESUME.number(id));
route('GET', '/api/resume/reference', () => RESUME.reference());
route('GET', '/api/resume/text/:id', ({ id }, _, req) => ({ text: RESUME.text(id, asked(req).part) })); // for the Mentor: one part of one story
route('GET', '/api/resume/practice', (_, __, req) => { const q = asked(req); return RESUME.practice({ ...q, ids: q.ids?.split(',') }); });
route('GET', '/api/resume/day/:n', ({ n }) => RESUME.forLessons(getDay(Number(n))?.lessons));
route('POST', '/api/resume/mark', (_, b) => RESUME.mark(b));
route('POST', '/api/resume/said', (_, b) => RESUME.said(b));
route('POST', '/api/resume/note', (_, b) => RESUME.note(b));
route('POST', '/api/resume/update', (_, b) => RESUME.update(b));
route('POST', '/api/resume/judge', (_, b) => COACH.judge(b));
route('POST', '/api/resume/mock', (_, b) => COACH.mock(b));
route('POST', '/api/resume/files', (_, b) => { const r = RESUME.bringIn(b); log('resume', `new notes: ${r.files.map((f) => f.what).join(', ')}`); return r; });
route('GET', '/api/commits', () => COMMITS.overview());
route('GET', '/api/commits/file', (_, __, req) => COMMITS.ofFile(asked(req).path));
route('GET', '/api/commits/:repo/:sha', ({ repo, sha }) => COMMITS.commit(repo, sha));
route('POST', '/api/commits/tell', (_, b) => COMMITS.tell(b));
route('POST', '/api/commits/draft', (_, b) => COACH.story(b));
route('POST', '/api/commits/follow', (_, b) => COMMITS.follow(b));
route('POST', '/api/commits/unfollow', (_, b) => COMMITS.unfollow(b));

route('GET', '/api/fuel', () => KIT.fuelState());
route('POST', '/api/fuel', (_, b) => KIT.setFuel(b || {}));

route('GET', '/api/chat/history', () => ({ entries: mentor.history(400), status: mentor.status() }));
route('POST', '/api/chat/send', (_, b) => {
  const text = String(b.text || '').trim();
  if (!text) throw Object.assign(new Error('empty message'), { status: 400 });
  mentor.send(text, { source: 'user' }).catch((e) => log('mentor', `turn failed: ${e.message}`));
  return { accepted: true, status: mentor.status() };
});
route('POST', '/api/chat/interrupt', () => ({ interrupted: mentor.interrupt() }));
route('POST', '/api/chat/release', () => ({ released: mentor.release('manual') }));

route('POST', '/api/jobs/run', async (_, b) => {
  const job = String(b.job);
  if (job === 'morning') return J.jobMorning();
  if (job === 'evening') return J.jobEvening() ?? { skipped: true };
  if (job === 'finalCall') return J.jobFinalCall() ?? { skipped: true };
  if (job === 'sync') return J.jobSync('manual');
  if (job === 'review') { J.jobReview(String(b.date || S.addDays(S.programDate(), -1))); return { accepted: true }; }
  if (job === 'tick') { await tick(); return { ok: true }; }
  if (job === 'prepare') { CG.prepareAhead('manual').then((r) => log('contentgen', `manual run: ${JSON.stringify(r).slice(0, 300)}`)); return { accepted: true }; }
  if (job === 'brief-preview') return J.morningBrief();
  throw Object.assign(new Error('unknown job'), { status: 400 });
});
route('GET', '/api/contentgen', () => CG.status());
route('GET', '/api/setup', () => SETUP.view());
route('POST', '/api/setup/data', (_, b) => SETUP.saveData(b || {}));
route('POST', '/api/setup/engine', async (_, b) => SETUP.setEngine(b || {}));
route('POST', '/api/setup/resume', async (_, b) => SETUP.uploadResume(b || {}));
route('POST', '/api/setup/analyse', async () => SETUP.analyseResume());
route('POST', '/api/setup/recommend', async () => SETUP.recommend());
route('POST', '/api/setup/length', async (_, b) => SETUP.estimateLength(b || {}));
route('POST', '/api/setup/generate', () => SETUP.startGenerate());
route('POST', '/api/setup/restart', () => SETUP.restart());
route('GET', '/api/ai', () => AI.info());
route('GET', '/api/codemap', () => CODEMAP.scan());
route('GET', '/api/codemap/file', (_, __, req) => CODEMAP.fileContent(new URL(req.url, 'http://x').searchParams.get('path') || ''));
route('GET', '/api/changes', () => CHANGES.queue());
route('POST', '/api/changes/commit', async (_, b) => ({ hash: await CHANGES.commitPending(String(b.message || 'manual change')) }));
route('POST', '/api/changes/publish', async () => CHANGES.publish());
route('GET', '/api/autostart', () => AUTO.status());
route('POST', '/api/autostart', (_, b) => (b.enable ? AUTO.enable() : AUTO.disable()));
route('POST', '/api/ai', async (_, b) => SETUP.setEngine(b || {}));
route('GET', '/api/help', () => HELP.guide());
route('POST', '/api/help/ask', async (_, b) => {
  const s = stateVM();
  const summary = { name: s.user?.name, programme: s.program?.name, day: s.currentDay, total: s.total, completed: s.completed, status: s.today?.state,
    behind: s.today?.behind, paused: !!s.today?.paused, pace: s.schedule?.pace, times: s.schedule?.times, dayEndsAt: `${s.schedule?.dayStartHour}:00`,
    projectedFinish: s.today?.projectedFinish, stillToDo: s.missing, telegramConnected: !!s.telegram?.connected, aiEngine: AI.provider(), streak: s.streak };
  const guard = usageGuard();
  if (guard.limited) throw Object.assign(new Error(`your Claude session is at ${Math.round(guard.utilization * 100)}%, so the helper is resting until it resets`), { status: 429 });
  return HELP.ask(b || {}, summary);
});
route('GET', '/api/logs', () => ({ lines: recentLogs(300) }));
route('POST', '/api/admin/waive', (_, b) => P.setWaiver(Number(b.day), String(b.checkId), b.reason ? String(b.reason) : null));
route('POST', '/api/admin/restart', () => {
  if (!process.env.FORGE_SUPERVISED) throw Object.assign(new Error('not running under the Forge launcher; restart it manually'), { status: 409 });
  setTimeout(() => shutdown(75), 300);
  return { restarting: true };
});

// ---------------- SSE: mentor chat stream ----------------
// every change asked through the mentor becomes its own local commit (queued for publishing)
// (a turn that only answered or read files commits nothing: whatever else is pending was not made by it)
const LOOKING = new Set(['Read', 'Grep', 'Glob', 'LS', 'WebSearch', 'WebFetch', 'TodoWrite', 'read_file', 'list_dir']);
const turnText = new Map();
let turnActed = false;
mentor.on('event', (ev) => {
  if (ev.kind === 'queued' && ev.source === 'user') turnText.set(ev.id, ev.text);
  if (turnText.size > 50) turnText.delete(turnText.keys().next().value); // questions that never got a turn (Claude not installed)
  if (ev.kind === 'turn_start') turnActed = false;
  if (ev.kind === 'tool_use' && !LOOKING.has(ev.name)) turnActed = true;
  if (ev.kind === 'turn_end' && turnText.has(ev.id)) {
    broadcast({ kind: 'memory' }); // one more question to remember
    const text = turnText.get(ev.id);
    turnText.delete(ev.id);
    if (!turnActed) return;
    CHANGES.commitPending(text).catch((e) => log('changes', `auto-commit failed: ${e.message}`));
  }
});

const sseClients = new Set();
const AT_THE_DOOR = new Set(['/api/state', '/api/health', '/api/revision', '/api/fuel']); // what an open window may ask while the door is shut
/** Send an event to every open Forge window, or only to window `to` when it is connected. Returns how many got it. */
function broadcast(ev, to = null) {
  const data = `data: ${JSON.stringify(ev)}\n\n`;
  const all = [...sseClients];
  const target = to && all.some((r) => r.forgeCid === to) ? all.filter((r) => r.forgeCid === to) : all;
  for (const res of target) {
    // a window that stopped reading (frozen tab) must not collect events in memory for days: it reconnects by itself
    if (res.writableLength > 4_000_000) { sseClients.delete(res); res.destroy(); continue; }
    try { res.write(data); } catch { /* ignore */ }
  }
  return target.length;
}
mentor.on('event', (ev) => broadcast(ev));
setInterval(() => { for (const res of sseClients) { try { res.write(': ping\n\n'); } catch { /* ignore */ } } }, 25000);

// ---------------- server ----------------
const server = http.createServer(async (req, res) => {
  try {
    if (!ALLOWED_HOSTS.has(req.headers.host || '')) return send(res, 421, 'Forge only answers on 127.0.0.1');
    let url; let pathname;
    try { url = new URL(req.url, `http://${req.headers.host}`); pathname = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'bad address'); }
    // browsers say where a request comes from: another site (or another local app) may link to Forge, nothing else
    const site = req.headers['sec-fetch-site'];
    if (site && site !== 'same-origin' && site !== 'none' && !(req.headers['sec-fetch-mode'] === 'navigate' && req.headers['sec-fetch-dest'] === 'document')) return send(res, 403, { error: 'forbidden' });
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      const origin = req.headers.origin;
      if (req.headers['x-forge'] !== '1' || (origin && !ALLOWED_HOSTS.has(origin.replace(/^https?:\/\//, '')))) return send(res, 403, { error: 'forbidden' });
    }
    if (pathname === '/api/chat/stream') {
      res.writeHead(200, { ...SAFE, 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ kind: 'hello', status: mentor.status() })}\n\n`);
      res.forgeCid = url.searchParams.get('cid') || '';
      sseClients.add(res);
      req.on('close', () => sseClients.delete(res));
      return;
    }
    if (/^\/api\/terminal\/\d+\/stream$/.test(pathname)) return REV.locked() ? send(res, 423, { error: 'Answer the Mentor\u2019s questions first' }) : TERM.stream(pathname.split('/')[3], req, res);
    if (pathname.startsWith('/api/')) {
      // until the Mentor's questions are answered a Forge window gets nothing else; scripts and the Mentor itself (no sec-fetch-site) still work
      if (site && !AT_THE_DOOR.has(pathname) && !(pathname === '/api/pointers' && req.method === 'POST') && REV.locked()) return send(res, 423, { error: 'Answer the Mentor\u2019s questions first' });
      for (const r of routes) {
        if (r.method !== req.method) continue;
        const m = pathname.match(r.re);
        if (!m) continue;
        const params = Object.fromEntries(r.keys.map((k, i) => [k, m[i + 1]]));
        const body = req.method === 'POST' ? await readBody(req, ['/api/setup/resume', '/api/resume/files'].includes(pathname) ? 14_000_000 : 2_000_000) : {};
        const out = await r.handler(params, body, req);
        return send(res, 200, out ?? { ok: true });
      }
      return send(res, 404, { error: 'unknown endpoint' });
    }
    const versioned = url.searchParams.has('v');
    if (pathname === '/resume.pdf') return REV.locked() ? send(res, 423, 'Answer the Mentor\u2019s questions first') : await sendFile(req, res, RESUME.pdfFile(), CACHE.check);
    if (pathname.startsWith('/media/')) return await sendFile(req, res, inside(HELP.MEDIA, pathname.slice(7)), versioned ? CACHE.fixed : CACHE.check);
    return await serveStatic(req, res, pathname, versioned);
  } catch (e) {
    const status = e.status || 500;
    if (status >= 500) log('http', `${req.method} ${req.url}: ${e.stack || e.message}`);
    if (res.headersSent) { res.destroy(); return undefined; }
    return send(res, status, { error: scrub(e.message) });
  }
});

P.events.on('day_completed', (ev) => {
  const m = J.dayCompletedMessage(ev);
  notify({ title: m.title, text: m.text, level: 'success' });
  broadcast({ kind: 'day_completed', day: ev.day });
  log('day', `day ${ev.day} completed`);
});

let stopping = false;
/** Stop in order: no new work, let Claude finish the answer that asked for this restart, close the pages, end every program, then go. */
async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  log('server', `shutting down (${code})`);
  const hard = setTimeout(() => process.exit(code), 40000); // whatever happens, the launcher gets its answer
  hard.unref();
  try {
    stopScheduler();
    if (code === 75) for (let i = 0; i < 80 && mentor.status().busy; i++) await sleep(250);
    server.close();
    for (const res of sseClients) res.end();
    TERM.stopAll(); LANG.stop();
    try { mentor.release('shutdown'); mentor.kill(); } catch { /* ignore */ }
    const left = await stopAll(8000);
    if (left) log('server', `programs that did not end in time: ${left}`);
    server.closeAllConnections();
  } catch (e) { log('server', `shutdown: ${e.message}`); }
  process.exit(code);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
process.on('SIGHUP', () => shutdown(0)); // Windows: the console window was closed or the user signs out
process.on('uncaughtException', (e) => { log('server', `uncaught: ${e.stack || e.message}`); });
process.on('unhandledRejection', (e) => { log('server', `unhandled rejection: ${e?.stack || e}`); });

server.on('error', (e) => {
  log('server', `listen error: ${e.message}`);
  if (e.code === 'EADDRINUSE') { console.error(`Port ${PORT} is busy - is Forge already running?`); process.exit(3); }
});
const tellIncident = (x) => {
  log('state', `${x.file} was damaged; ${x.from ? `restored ${x.from}` : 'no good copy was found, the damaged file is kept next to it'}`);
  if (/^(progress|notes|pointers|memory|config|focus|scheduler)\.json$/.test(x.file)) notify({ title: x.from ? 'Forge repaired a file' : 'Forge: a file was lost', text: `${x.file} was damaged, probably by a power cut. ${x.from ? `Forge went back to ${x.from}.` : 'There was no good copy. The damaged file is kept in state/.'}`, level: x.from ? 'info' : 'alert' }).catch(() => {});
};
const backupToday = () => { try { if (backupState(STATE, S.programDate())) log('state', 'daily backup saved'); } catch (e) { log('state', `backup failed: ${e.message}`); } };
// Only the process that owns the port may repair and change state: a second copy started by mistake stops at "listen" and touches nothing.
server.listen(PORT, '127.0.0.1', () => {
  // Windows starts a scheduled task below normal priority. The editor, the terminal and Git would then wait for every busy program.
  try { if (os.getPriority() > 0) os.setPriority(os.constants.priority.PRIORITY_NORMAL); } catch { /* stays as it is */ }
  for (const [what, job] of Object.entries({
    'damaged files': () => onIncident(tellIncident),
    'temporary files': () => sweepTemp(STATE),
    'set-up': () => { SETUP.migrate(); SETUP.recover(); },
    secrets: () => { if (migrateSecrets()) log('config', 'moved the Telegram token from config.json to secrets.json'); },
    focus: () => FOCUS.restore(),
    reviews: () => J.recoverReviews(),
    backup: backupToday,
  })) { try { job(); } catch (e) { log('server', `start-up, ${what}: ${e.stack || e.message}`); } }
  setInterval(backupToday, 3600000);
  if (!process.env.FORGE_NO_SCHEDULER) { const open = () => { PTR.catchUp(); MEM.catchUp(); GUIDE.catchUp(); }; setTimeout(open, 20000); setInterval(open, 600000); } // explanations a restart or Claude's limit left open, and conversations that are over
  log('server', `Forge ${VERSION} listening on http://127.0.0.1:${PORT} (pid ${process.pid})`);
  console.log(`Forge listening on http://127.0.0.1:${PORT}`);
  if (!process.env.FORGE_NO_SCHEDULER) { startScheduler(); setTimeout(() => COMMITS.overview().catch((e) => log('commits', e.message)), 15000); } // reads the history once, so that the Commits page opens at once
});
