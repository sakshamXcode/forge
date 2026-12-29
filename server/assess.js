// Assessment engine: gated rounds (easy -> medium -> hard), attempts, grading, cooldowns, warm-up review.
import crypto from 'node:crypto';
import { getDay } from './curriculum.js';
import { publicQuestion } from './schema.js';
import { runCode } from './runner.js';
import * as P from './progress.js';
import { loadConfig } from './config.js';

const LEVELS = ['easy', 'medium', 'hard'];

export function findQuestion(qid) {
  const n = Number(qid.slice(1, 3));
  const day = getDay(n);
  for (const r of day?.assessment?.rounds || []) {
    const q = r.questions.find((x) => x.id === qid);
    if (q) return { q, day: n, level: r.level };
  }
  return null;
}

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Status of all rounds for a day (what the Assess page shows). */
export function status(n) {
  const day = getDay(n);
  if (!day?.assessment) return { available: false, rounds: [] };
  const now = Date.now();
  let prevPassed = true;
  const rounds = day.assessment.rounds.map((r) => {
    const rr = P.roundRec(n, r.level);
    const unlocked = prevPassed && P.isUnlocked(n);
    const cooldownMs = rr.cooldownUntil ? Math.max(0, new Date(rr.cooldownUntil).getTime() - now) : 0;
    prevPassed = rr.passed;
    return {
      level: r.level, ask: r.ask, pass: r.pass, pool: r.questions.length,
      unlocked, passed: rr.passed, best: rr.best, attempts: rr.attempts.length,
      inProgress: !!rr.pending, cooldownMs, opensAt: cooldownMs ? rr.cooldownUntil : null,
      history: rr.attempts.slice(-5).map((a) => ({ at: a.submittedAt, score: a.score, passed: a.passed })),
    };
  });
  return { available: true, rounds };
}

/** Start (or resume) an attempt for a round. Re-opening returns the same pending questions.
 *  After a round that was not passed a short break is suggested; `now` is the learner's own choice to skip it. */
export function start(n, level, { now = false } = {}) {
  const day = getDay(n);
  if (!day?.assessment) throw httpErr(404, 'No assessment for this day yet');
  if (!P.isUnlocked(n)) throw httpErr(403, `Day ${n} is locked - finish day ${P.currentDay()} first`);
  const idx = LEVELS.indexOf(level);
  if (idx < 0) throw httpErr(400, 'bad level');
  for (let i = 0; i < idx; i++) if (!P.roundRec(n, LEVELS[i]).passed) throw httpErr(403, `Pass the ${LEVELS[i]} round first`);
  const round = day.assessment.rounds[idx];
  const rr = P.roundRec(n, level);
  if (rr.pending && !intact(round, rr.pending)) rr.pending = null; // the lesson pack was rewritten: this attempt cannot be shown or graded any more
  if (rr.pending) return present(round, rr.pending, rr);
  if (!now && rr.cooldownUntil && new Date(rr.cooldownUntil) > new Date()) {
    const mins = Math.ceil((new Date(rr.cooldownUntil) - new Date()) / 60000);
    throw httpErr(429, `A break of ${mins} min is suggested. "Take it again now" skips it.`);
  }
  rr.cooldownUntil = null;
  // new questions first, so a retry does not ask what was just explained; then the ones that were missed; then the rest
  const seen = new Map();
  for (const a of rr.attempts) for (const res of a.results || []) {
    const s = seen.get(res.qid) || { seen: 0, correct: 0 };
    s.seen++;
    if (res.correct) s.correct++;
    seen.set(res.qid, s);
  }
  const ranked = shuffle(round.questions).sort((a, b) => rank(seen.get(a.id)) - rank(seen.get(b.id)));
  const picked = ranked.slice(0, round.ask);
  const attempt = {
    id: crypto.randomUUID(),
    level,
    startedAt: new Date().toISOString(),
    questions: picked.map((q) => ({ qid: q.id, perm: (q.type === 'mcq' || q.type === 'multi') ? shuffle(q.options.map((_, i) => i)) : null })),
  };
  rr.pending = attempt;
  P.dayRec(n).openedAt ||= new Date().toISOString();
  P.touch('assess');
  P.save();
  return present(round, attempt, rr);
}
/** Are all questions of a started attempt still in the pack, with the same number of options? */
const intact = (round, attempt) => attempt.questions.every(({ qid, perm }) => { const q = round.questions.find((x) => x.id === qid); return q && (!perm || perm.length === q.options?.length); });
const rank = (s) => (!s ? 0 : s.correct === 0 ? 1 : 2 + s.correct);

/** Answers typed so far, kept with the open attempt: a reload or a power cut must not cost a round. */
export function draft(n, level, attemptId, answers) {
  const rr = P.roundRec(n, level);
  if (!rr.pending || rr.pending.id !== attemptId || JSON.stringify(answers || {}).length > 200_000) return { ok: false };
  rr.pending.draft = answers || {};
  P.save();
  return { ok: true };
}
/** The last attempt of a round with its explanations, to read again before the next try. */
export function review(n, level) {
  const round = getDay(n)?.assessment?.rounds[LEVELS.indexOf(level)]; const last = round && P.roundRec(n, level).attempts.at(-1);
  if (!last) throw httpErr(404, 'You have not taken this round yet');
  return { level, score: last.score, passed: last.passed, results: (last.results || []).map((r) => ({ ...r, q: round.questions.find((q) => q.id === r.qid) })).filter((r) => r.q).map(({ qid, correct, score, q }) => ({ qid, correct, score, type: q.type, lang: q.lang, topic: q.topic, prompt_md: q.prompt_md, explain_md: q.explain_md, solution: q.solution, correctAnswer: q.type === 'mcq' ? q.options[q.answer] : q.type === 'multi' ? q.answers.map((i) => q.options[i]) : q.answers?.[0] })) };
}

function present(round, attempt, rr) {
  return {
    attemptId: attempt.id,
    level: round.level,
    pass: round.pass,
    attemptNo: rr.attempts.length + 1,
    answers: attempt.draft || null,
    questions: attempt.questions.map(({ qid, perm }) => {
      const q = round.questions.find((x) => x.id === qid);
      const pub = publicQuestion(q);
      if (perm) pub.options = perm.map((i) => q.options[i]);
      return pub;
    }),
  };
}

const grading = new Map(); // attempts being graded: running code takes seconds, and a second click must not count as a second attempt
export function submit(n, level, attemptId, answers) {
  const key = `${n}/${level}/${attemptId}`;
  if (!grading.has(key)) grading.set(key, submitNow(n, level, attemptId, answers).finally(() => grading.delete(key)));
  return grading.get(key);
}
async function submitNow(n, level, attemptId, answers) {
  const day = getDay(n);
  const idx = LEVELS.indexOf(level);
  const round = day?.assessment?.rounds[idx];
  if (!round) throw httpErr(404, 'round not found');
  const rr = P.roundRec(n, level);
  if (!rr.pending || rr.pending.id !== attemptId) throw httpErr(409, 'This attempt is no longer active - reload the page');
  if (!intact(round, rr.pending)) { rr.pending = null; P.save(); throw httpErr(409, 'The questions of this round were changed meanwhile - reload the page for a new set'); }
  const results = [];
  for (const { qid, perm } of rr.pending.questions) {
    const q = round.questions.find((x) => x.id === qid);
    results.push(await grade(q, answers?.[qid], perm));
  }
  const score = results.reduce((s, r) => s + r.score, 0) / results.length;
  const passed = score + 1e-9 >= round.pass;
  delete rr.pending.draft;
  const attempt = { ...rr.pending, submittedAt: new Date().toISOString(), score: round2(score), passed, results: results.map((r) => ({ qid: r.qid, correct: r.correct, score: r.score })) };
  rr.attempts.push(attempt);
  rr.pending = null;
  rr.best = Math.max(rr.best, round2(score));
  if (passed) { rr.passed = true; rr.passedAt ||= attempt.submittedAt; rr.cooldownUntil = null; } else {
    rr.cooldownUntil = new Date(Date.now() + loadConfig().assess.cooldownMinutes * 60000).toISOString();
  }
  for (const r of results) if (!r.correct && r.type !== 'code') P.srsMissed(r.qid, n, level);
  P.touch('assess');
  P.save();
  const evalRes = P.evaluate(n);
  return {
    score: round2(score), passed, pass: round.pass, level,
    nextLevel: passed && idx < 2 ? LEVELS[idx + 1] : null,
    cooldownUntil: rr.cooldownUntil,
    results,
    day: evalRes,
  };
}

const round2 = (x) => Math.round(x * 100) / 100;

const normOut = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();

export async function grade(q, answer, perm) {
  const base = { qid: q.id, type: q.type, explain_md: q.explain_md };
  if (q.type === 'mcq') {
    const chosen = answer === undefined || answer === null || answer === '' ? null : Number(answer);
    const original = chosen === null ? null : (perm ? perm[chosen] : chosen);
    const correct = original === q.answer;
    return { ...base, correct, score: correct ? 1 : 0, yourAnswer: original === null ? null : q.options[original], correctAnswer: q.options[q.answer] };
  }
  if (q.type === 'multi') {
    const chosen = Array.isArray(answer) ? answer.map(Number) : [];
    const original = new Set(chosen.map((c) => (perm ? perm[c] : c)));
    const want = new Set(q.answers);
    const correct = original.size === want.size && [...want].every((x) => original.has(x));
    return { ...base, correct, score: correct ? 1 : 0, yourAnswer: [...original].map((i) => q.options[i]), correctAnswer: q.answers.map((i) => q.options[i]) };
  }
  if (q.type === 'output') {
    const got = normOut(answer);
    const correct = q.answers.some((a) => normOut(a) === got);
    return { ...base, correct, score: correct ? 1 : 0, yourAnswer: answer ?? '', correctAnswer: q.answers[0] };
  }
  if (q.type === 'fill') {
    const got = String(answer ?? '').trim();
    const mode = q.match || 'ci';
    const correct = q.answers.some((a) => (mode === 'exact' ? a.trim() === got : mode === 'regex' ? new RegExp(a).test(got) : a.trim().toLowerCase() === got.toLowerCase()));
    return { ...base, correct, score: correct ? 1 : 0, yourAnswer: got, correctAnswer: q.answers[0] };
  }
  if (q.type === 'code') {
    const code = typeof answer === 'string' ? answer : '';
    const run = await runCode({ lang: q.lang, code, tests: q.tests });
    const score = run.total ? run.passed / run.total : 0;
    return {
      ...base, correct: run.allPassed, score: round2(score),
      run: { passed: run.passed, total: run.total, compile_error: run.compile_error, tests: run.tests, stdout: run.stdout },
      solution: q.solution,
    };
  }
  return { ...base, correct: false, score: 0 };
}

/** Run code against a question's tests without submitting (the "Run tests" button). */
export async function tryCode(qid, code) {
  const f = findQuestion(qid);
  if (!f || f.q.type !== 'code') throw httpErr(404, 'code question not found');
  if (!P.isUnlocked(f.day)) throw httpErr(403, 'locked');
  const run = await runCode({ lang: f.q.lang, code, tests: f.q.tests });
  return { passed: run.passed, total: run.total, compile_error: run.compile_error, tests: run.tests, stdout: run.stdout };
}

// ---------- warm-up (spaced repetition, not gated) ----------
/** Reviews that are due and whose question still exists. */
export const dueNow = () => P.srsDue(Infinity).map((s) => ({ s, f: findQuestion(s.qid) })).filter((x) => x.f);
export const warmupDue = () => dueNow().length;
export function warmup() {
  return dueNow().slice(0, loadConfig().assess.warmupSize).map(({ s, f }) => ({ ...publicQuestion(f.q), fromDay: s.day, box: s.box }));
}

export async function warmupAnswer(qid, answer) {
  const f = findQuestion(qid);
  if (!f) throw httpErr(404, 'question not found');
  if (answer == null || answer === '' || (Array.isArray(answer) && !answer.length)) throw httpErr(400, 'Answer it first. Guessing is fine.');
  const res = await grade(f.q, answer, null);
  P.srsAnswered(qid, res.correct);
  P.touch('warmup');
  P.save();
  const again = P.snapshot().srs.find((s) => s.qid === qid);
  return { ...res, returns: again?.due || null }; // null: answered often enough, it is yours
}

export function httpErr(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}
