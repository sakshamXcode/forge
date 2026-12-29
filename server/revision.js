// The Mentor at the door: once a study day, before Forge opens, a few questions from the lectures so far. A question that was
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
/** The questions of those rounds as {day, level, date, q}: of every finished day, or only of the last few. */
function pool(rounds, lastDays) {
  const days = [...new Set(rounds.map((r) => r.day))].slice(0, lastDays || undefined);
  return rounds.filter((r) => days.includes(r.day)).flatMap((r) => (getDay(r.day)?.assessment?.rounds.find((x) => x.level === r.level)?.questions || []).map((q) => ({ ...r, q }))).filter(quick);
}
const lecture = (x) => `${x.day} ${x.q.topic}`; // a day teaches several: Python, React, the stack
/**
 * What to ask: first missed questions whose time has come, at most half of all. The rest goes through every lecture so far, one question each:
 * in turn the lecture that was not seen for longest and the newest one that was never asked, so old days keep coming back and new ones need not wait.
 */
function choose(rounds, cfg, asked) {
  const due = A.dueNow().map((x) => x.f).filter(quick);
  const out = due.splice(0, Math.max(1, Math.floor(cfg.questions / 2)));
  const all = new Map();
  for (const x of shuffle(pool(rounds, cfg.lastDays).filter((x) => ![...out, ...due].some((d) => d.q.id === x.q.id)))) {
    const l = all.get(lecture(x)) || { key: lecture(x), day: x.day, seen: '', asked: false, items: [] }; all.set(l.key, l);
    const at = asked[x.q.id]; l.items.push(x);
    if (at) { l.seen = l.asked && l.seen > at ? l.seen : at; l.asked = true; } else if (!l.asked && x.date > l.seen) l.seen = x.date;
  }
  const lectures = [...all.values()].sort((a, b) => a.seen.localeCompare(b.seen) || a.day - b.day);
  for (const l of lectures) l.items.sort((a, b) => (asked[a.q.id] || '').localeCompare(asked[b.q.id] || ''));
  let used = new Set(out.map(lecture));
  for (let turn = 0; out.length < cfg.questions; turn++) {
    let open = lectures.filter((l) => l.items.length && !used.has(l.key));
    if (!open.length) { used = new Set(); open = lectures.filter((l) => l.items.length); } // fewer lectures than questions: once more round
    if (!open.length) break;
    const l = (turn % 2 && open.filter((x) => !x.asked).at(-1)) || open[0];
    used.add(l.key); out.push(l.items.shift());
  }
  return [...out, ...due].slice(0, cfg.questions).map((x) => x.q.id);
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
  return { correct: res.correct, correctAnswer: res.correctAnswer, gap: res.gap, explain_md: res.explain_md, done: !t.queue.length, right: t.right, total: t.right + t.queue.length, missed: t.missed.length };
}
/** The last answers at the door, for the Progress page and the Mentor's nightly review. */
export const recent = (n = 7) => Object.entries(read().days).sort(([a], [b]) => b.localeCompare(a)).slice(0, n).map(([date, d]) => ({ date, ...d }));
