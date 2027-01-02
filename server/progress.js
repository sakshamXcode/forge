// Learner progress: lessons, mission checks, assessment rounds, completion, activity, spaced repetition.
import { EventEmitter } from 'node:events';
import { statePath, loadConfig } from './config.js';
import { readJSON, writeJSON } from './store.js';
import { getDay, totalDays } from './curriculum.js';
import { programDate, addDays } from './schedule.js';

const refuse = (status, message) => { throw Object.assign(new Error(message), { status }); };
const knownDay = (n) => (Number.isInteger(n) && getDay(n)) || refuse(404, 'no such day');

const FILE = statePath('progress.json');
export const events = new EventEmitter();
let P = null;

function fresh() {
  return { version: 1, days: {}, srs: [], timer: { running: false, since: null }, focus: {}, activity: {}, accepted: {} };
}

export function load() {
  if (!P) P = readJSON(FILE, fresh);
  for (const k of Object.keys(fresh())) if (P[k] === undefined) P[k] = fresh()[k];
  return P;
}
export function save() { writeJSON(FILE, load()); }
/** Drop the in-memory copy (after the progress file was archived or replaced). */
export function reload() { P = null; return load(); }

export function dayRec(n) {
  const p = load();
  const k = String(n);
  if (!p.days[k]) {
    p.days[k] = { openedAt: null, completedAt: null, lessons: {}, steps: {}, checks: {}, manual: {}, waived: {}, mentor: null, rounds: {} };
  }
  return p.days[k];
}

export function completedCount() {
  const p = load();
  let n = 0;
  while (n < totalDays() && p.days[String(n + 1)]?.completedAt) n++;
  return n;
}
export const currentDay = () => Math.min(totalDays(), completedCount() + 1);
export const isUnlocked = (n) => Number.isInteger(n) && n >= 1 && n <= currentDay();
export const graduated = () => completedCount() >= totalDays();

/** Record that the learner did something now (drives "did you work today?" logic). */
export function touch(kind) {
  const p = load();
  const d = programDate();
  const a = (p.activity[d] ||= { firstAt: null, lastAt: null, count: 0, kinds: {} });
  const now = new Date().toISOString();
  a.firstAt ||= now;
  a.lastAt = now;
  a.count++;
  a.kinds[kind] = (a.kinds[kind] || 0) + 1;
}

// ---------- lessons & steps ----------
export function setLesson(n, lessonId, done) {
  const day = knownDay(n);
  if (done && !day.lessons.some((l) => l.id === lessonId)) refuse(400, 'no such lesson');
  const r = dayRec(n);
  r.openedAt ||= new Date().toISOString();
  if (done) r.lessons[lessonId] = new Date().toISOString();
  else delete r.lessons[lessonId];
  touch('lesson');
  save();
  return evaluate(n);
}

export function setStep(n, idx, done) {
  const day = knownDay(n);
  if (!Number.isInteger(idx) || idx < 0 || idx >= Math.max(1, day.mission?.steps?.length || 0)) refuse(400, 'no such step');
  const r = dayRec(n);
  if (done) r.steps[idx] = true; else delete r.steps[idx];
  touch('step');
  save();
}

// ---------- checks ----------
export function recordCheck(n, id, result) {
  const r = dayRec(n);
  r.checks[id] = { ...result, at: new Date().toISOString() };
  touch('check');
  save();
}
export function setManual(n, id, done) {
  if (done && !knownDay(n).mission?.checks?.some((c) => c.id === id)) refuse(400, 'no such check');
  const r = dayRec(n);
  if (done) r.manual[id] = new Date().toISOString(); else delete r.manual[id];
  touch('manual');
  save();
  return evaluate(n);
}
export function setWaiver(n, id, reason) {
  if (!knownDay(n).mission?.checks?.some((c) => c.id === id) && reason) refuse(400, 'no such check');
  const r = dayRec(n);
  if (reason) r.waived[id] = { reason, at: new Date().toISOString() }; else delete r.waived[id];
  save();
  return evaluate(n);
}
export function setMentorVerdict(n, verdict) {
  const r = dayRec(n);
  r.mentor = { ...verdict, at: new Date().toISOString() };
  save();
  return evaluate(n);
}

export function checkStatus(n, c) {
  const r = dayRec(n);
  if (r.waived[c.id]) return { ok: true, status: 'waived', summary: `waived: ${r.waived[c.id].reason}` };
  if (c.type === 'manual') return r.manual[c.id] ? { ok: true, status: 'done', summary: 'confirmed by you' } : { ok: false, status: 'todo', summary: 'confirm when done' };
  if (c.type === 'mentor') {
    if (!r.mentor) return { ok: false, status: 'todo', summary: 'request a mentor review when your code is pushed' };
    if (r.mentor.pending) return { ok: false, status: 'running', summary: 'mentor is reviewing...' };
    return r.mentor.verdict === 'pass'
      ? { ok: true, status: 'pass', summary: r.mentor.summary || 'mentor approved' }
      : { ok: false, status: 'fail', summary: r.mentor.summary || 'mentor asked for changes' };
  }
  const res = r.checks[c.id];
  if (!res) return { ok: false, status: 'todo', summary: 'not run yet' };
  if (res.waiting) return { ok: false, status: 'todo', summary: res.summary, at: res.at };
  return { ok: !!res.ok, status: res.ok ? 'pass' : 'fail', summary: res.summary, at: res.at, tests: res.tests, output: res.output };
}

// ---------- assessment state ----------
export function roundRec(n, level) {
  const r = dayRec(n);
  return (r.rounds[level] ||= { passed: false, passedAt: null, best: 0, attempts: [], pending: null, cooldownUntil: null });
}

/** Answers the Mentor has accepted in a second look: {qid: {of, list}}. `of` marks the wording of the question, so a rewritten one starts anew. */
export function accept(qid, of, answer) {
  const all = load().accepted; const a = all[qid]?.of === of ? all[qid] : (all[qid] = { of, list: [] });
  if (!a.list.includes(answer)) a.list.push(answer);
}
export const isAccepted = (qid, of, answer) => { const a = load().accepted[qid]; return a?.of === of && a.list.includes(answer); };

// ---------- completion ----------
export function evaluate(n) {
  const day = getDay(n);
  if (!day) return null;
  const r = dayRec(n);
  const baseLessons = day.lessons.filter((l) => !l.optional);
  const learnDone = baseLessons.filter((l) => r.lessons[l.id]).length;
  const learn = { done: learnDone, total: baseLessons.length, ok: learnDone >= baseLessons.length };

  const checks = (day.mission?.checks || []).map((c) => ({ id: c.id, type: c.type, label: c.label, required: c.required, ...checkStatus(n, c) }));
  const req = checks.filter((c) => c.required);
  const build = { checks, passed: req.filter((c) => c.ok).length, total: req.length, ok: req.every((c) => c.ok) };

  const levels = ['easy', 'medium', 'hard'];
  const rounds = day.assessment ? levels.map((lvl) => {
    const rr = roundRec(n, lvl);
    return { level: lvl, passed: rr.passed, best: rr.best, attempts: rr.attempts.length };
  }) : [];
  const assess = { rounds, passed: rounds.filter((x) => x.passed).length, total: rounds.length, ok: rounds.every((x) => x.passed), available: !!day.assessment };

  const complete = learn.ok && build.ok && assess.ok;
  if (complete && !r.completedAt && n <= currentDay()) {
    r.completedAt = new Date().toISOString();
    save();
    events.emit('day_completed', { day: n, title: day.title });
  }
  return { day: n, learn, build, assess, complete: !!r.completedAt || complete, completedAt: r.completedAt, openedAt: r.openedAt };
}

// ---------- focus timer ----------
/** at: the moment it really stopped, when that is only noticed later (power cut, sleep). */
export function timer(action, at = Date.now()) {
  const p = load();
  const now = action === 'stop' && p.timer.running ? Math.max(p.timer.since, Math.min(at, Date.now())) : Date.now();
  if (action === 'start' && !p.timer.running) { p.timer = { running: true, since: now }; touch('timer'); }
  if (action === 'stop' && p.timer.running) {
    const date = programDate(new Date(p.timer.since));
    p.focus[date] = (p.focus[date] || 0) + (now - p.timer.since);
    p.timer = { running: false, since: null };
  }
  save();
  return timerInfo();
}
export function timerInfo() {
  const p = load();
  const today = programDate();
  const running = p.timer.running ? Date.now() - p.timer.since : 0;
  return { running: p.timer.running, since: p.timer.since, todayMs: (p.focus[today] || 0) + running };
}

// ---------- spaced repetition (missed questions come back 1, 3, 7, 14 days later) ----------
const BOX_DAYS = [1, 1, 3, 7, 14];
export function srsMissed(qid, day, level) {
  const p = load();
  const due = addDays(programDate(), 1);
  const ex = p.srs.find((s) => s.qid === qid);
  if (ex) { ex.box = 1; ex.due = due; } else p.srs.push({ qid, day, level, box: 1, due });
}
/** The question was not missed after all (the Mentor's second look): take it off the list again. */
export function srsForgive(qid) { const p = load(); p.srs = p.srs.filter((s) => s.qid !== qid); }
export function srsAnswered(qid, correct) {
  const p = load();
  const ex = p.srs.find((s) => s.qid === qid);
  if (!ex || ex.due > programDate()) return; // one step per review: answering again after the explanation proves nothing
  if (correct) {
    ex.box += 1;
    if (ex.box >= BOX_DAYS.length) p.srs = p.srs.filter((s) => s !== ex);
    else ex.due = addDays(programDate(), BOX_DAYS[ex.box]);
  } else { ex.box = 1; ex.due = addDays(programDate(), 1); }
  save();
}
export function srsDue(limit = 3) {
  const today = programDate();
  return load().srs.filter((s) => s.due <= today).sort((a, b) => a.due.localeCompare(b.due)).slice(0, limit);
}

export function activityOn(date) {
  return load().activity[date] || null;
}

export function snapshot() {
  return load();
}

/** Admin: reset a day (keeps history of attempts unless full). */
export function resetDay(n, full = false) {
  const p = load();
  if (full) delete p.days[String(n)];
  else { const r = dayRec(n); r.completedAt = null; }
  save();
}

export const cfg = () => loadConfig();
