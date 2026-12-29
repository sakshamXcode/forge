// The Mentor at the door: once a study day, before Forge opens, a few questions from the last lectures. A question that was
// answered wrong comes back until it is right, so there is always a way in. Works without Claude: a used-up limit must not lock anybody out.
import crypto from 'node:crypto';
import { loadConfig, statePath } from './config.js';
import { readJSON, writeJSON } from './store.js';
import { getDay } from './curriculum.js';
import { publicQuestion } from './schema.js';
import { programDate, addDays } from './schedule.js';
import { log } from './log.js';
import * as P from './progress.js';
import * as A from './assess.js';
import * as F from './focus.js';

const FILE = statePath('revision.json');
const QUIET = 60 * 60_000; // whoever did something within the last hour is inside already: the door never falls shut on a working learner
const read = () => readJSON(FILE, () => ({ today: null, asked: {}, days: {} }));
const save = (s) => writeJSON(FILE, s);
const shuffle = (list) => { const a = [...list]; for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const quick = (f) => !!f && f.q.type !== 'code' && f.q.match !== 'regex'; // writing code takes too long for a door, and a pattern cannot be shown as the right answer

/** Every round passed on an earlier study day: [{day, level, date}], latest day first. Rounds still ahead are never given away here. */
function passed(today) {
  return Object.entries(P.snapshot().days).flatMap(([n, d]) => Object.entries(d.rounds || {})
    .filter(([, r]) => r.passed && r.passedAt).map(([level, r]) => ({ day: Number(n), level, date: programDate(new Date(r.passedAt)) })))
    .filter((r) => r.date < today).sort((a, b) => b.day - a.day);
}
/** Questions of the last few of those days, as {day, level, q}. */
function pool(rounds, lastDays) {
  const days = [...new Set(rounds.map((r) => r.day))].slice(0, lastDays);
  return rounds.filter((r) => days.includes(r.day)).flatMap((r) => (getDay(r.day)?.assessment?.rounds.find((x) => x.level === r.level)?.questions || []).map((q) => ({ day: r.day, level: r.level, q }))).filter(quick);
}
/** What to ask: missed questions whose time has come, but always one from the lectures themselves; then what was not asked for longest, day by day. */
function choose(rounds, cfg, asked) {
  const all = pool(rounds, cfg.lastDays);
  const near = new Set(all.map((x) => x.day));
  const due = A.dueNow().map((x) => x.f).filter(quick).sort((a, b) => near.has(b.day) - near.has(a.day));
  const fresh = shuffle(all.filter((x) => !due.some((d) => d.q.id === x.q.id))).sort((a, b) => (asked[a.q.id] || '').localeCompare(asked[b.q.id] || ''));
  const out = due.slice(0, Math.max(cfg.questions - 1, cfg.questions - fresh.length, 1));
  for (let turn = 0; out.length < cfg.questions && fresh.length; turn++) {
    const i = fresh.findIndex((x) => x.day === [...near][turn % near.size]);
    if (i >= 0) out.push(...fresh.splice(i, 1));
  }
  return out.map((x) => x.q.id);
}
const deal = (qid) => { const q = A.findQuestion(qid)?.q; return { qid, perm: q?.options ? shuffle(q.options.map((_, i) => i)) : null }; };
const intact = ({ qid, perm }) => { const f = A.findQuestion(qid); return quick(f) && (perm?.length ?? 0) === (f.q.options?.length ?? 0); };

function working(today) {
  if (F.status().active) return true;
  const last = P.activityOn(today)?.lastAt || P.activityOn(addDays(today, -1))?.lastAt;
  return !!last && Date.now() - new Date(last).getTime() < QUIET;
}
/** Is the door shut right now? */
export function locked() {
  try {
    const cfg = loadConfig().revision;
    if (!cfg.everyDays) return false;
    const today = programDate(); const s = read();
    if (s.today?.date === today) return !s.today.passedAt;
    const last = Object.keys(s.days).sort().at(-1);
    if (last && addDays(last, cfg.everyDays) > today) return false;
    const rounds = passed(today);
    if (!rounds.length || addDays(rounds.map((r) => r.date).sort()[0], cfg.startAfterDays) > today) return false; // the first days are for settling in
    return !working(today) && (pool(rounds, cfg.lastDays).length > 0);
  } catch (e) { log('revision', `left open: ${e.stack || e.message}`); return false; }
}

function close(s, t) {
  t.passedAt = new Date().toISOString();
  s.days[t.date] = { asked: t.tried.length, missed: t.missed, passedAt: t.passedAt };
  for (const d of Object.keys(s.days).sort().slice(0, -90)) delete s.days[d];
}
/** The question to answer now, or {locked: false}. The first look of the day chooses the questions; a reload shows the same ones. */
export function view() {
  if (!locked()) return { locked: false };
  const s = read(); const date = programDate(); const cfg = loadConfig().revision;
  if (s.today?.date !== date) s.today = { date, startedAt: new Date().toISOString(), queue: choose(passed(date), cfg, s.asked).map(deal), tried: [], missed: [], right: 0 };
  const t = s.today;
  t.queue = t.queue.filter((x) => quick(A.findQuestion(x.qid))).map((x) => (intact(x) ? x : deal(x.qid))); // a lesson pack may have been rewritten meanwhile
  if (!t.queue.length) close(s, t);
  save(s);
  if (t.passedAt) return { locked: false };
  const { qid, perm } = t.queue[0]; const { q, day } = A.findQuestion(qid);
  return {
    locked: true, right: t.right, total: t.right + t.queue.length,
    question: { ...publicQuestion(q), ...(perm ? { options: perm.map((i) => q.options[i]) } : {}), fromDay: day, dayTitle: getDay(day).title, again: t.missed.includes(qid), missedBefore: P.snapshot().srs.some((x) => x.qid === qid) },
  };
}
export async function answer(qid, value) {
  const f = A.findQuestion(String(qid || ''));
  const mine = () => { const s = read(); return s.today?.date === programDate() && !s.today.passedAt && s.today.queue[0]?.qid === qid ? s : null; };
  if (!f || !mine()) throw A.httpErr(409, 'That question was answered already.');
  if (value == null || (typeof value === 'string' && !value.trim()) || (Array.isArray(value) && !value.length)) throw A.httpErr(400, 'Answer it first. Guessing is fine.');
  const res = await A.grade(f.q, value, mine().today.queue[0].perm);
  const s = mine();
  if (!s) throw A.httpErr(409, 'That question was answered already.');
  const t = s.today; const first = !t.tried.includes(qid);
  if (first) { // later tries come after the explanation and prove nothing
    t.tried.push(qid); s.asked[qid] = t.date;
    if (res.correct) P.srsAnswered(qid, true); else { t.missed.push(qid); P.srsMissed(qid, f.day, f.level); P.save(); }
  }
  t.queue.shift();
  if (res.correct) t.right += 1; else t.queue.push(deal(qid));
  if (!t.queue.length) { close(s, t); log('revision', `the door is open: ${t.tried.length - t.missed.length} of ${t.tried.length} right at the first try`); }
  save(s);
  return { correct: res.correct, correctAnswer: res.correctAnswer, explain_md: res.explain_md, done: !t.queue.length, right: t.right, total: t.right + t.queue.length, missed: t.missed.length };
}
/** The last answers at the door, for the Progress page and the Mentor's nightly review. */
export const recent = (n = 7) => Object.entries(read().days).sort(([a], [b]) => b.localeCompare(a)).slice(0, n).map(([date, d]) => ({ date, ...d }));
