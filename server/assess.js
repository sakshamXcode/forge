// Assessment engine: gated rounds (easy -> medium -> hard), attempts, grading, cooldowns, warm-up review.
import crypto from 'node:crypto';
import { getDay } from './curriculum.js';
import { publicQuestion } from './schema.js';
import { runCode } from './runner.js';
import { smallGap } from './gap.js';
import * as P from './progress.js';
import { loadConfig } from './config.js';

const LEVELS = ['easy', 'medium', 'hard'];

export function findQuestion(qid) {
  const n = Number(/^d(\d+)-/.exec(qid)?.[1]);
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
  const results = (last.results || []).map((r) => ({ r, q: round.questions.find((q) => q.id === r.qid) })).filter((x) => x.q).map(({ r, q }) => {
    const same = r.given != null && r.of === stamp(q); // what was typed is shown beside the question it was typed for
    return { ...told(r), type: q.type, lang: q.lang, topic: q.topic, prompt_md: q.prompt_md, explain_md: q.explain_md, solution: q.solution, run: r.run, correctAnswer: rightOf(q), ...(same ? { yourAnswer: textOf(q, r.given), gap: gapOf(q, r.given) } : {}) };
  });
  return { level, attemptId: last.id, score: last.score, passed: last.passed, pass: round.pass, results };
}
/** One stored result as the page gets it: with the Mentor's second look, and whether another one can be asked for. */
export const told = (r) => ({ qid: r.qid, correct: r.correct, score: r.score, look: r.look || null, canAsk: !r.correct && r.given != null && (r.look?.times || 0) < LOOKS });
export const LOOKS = 3; // second looks per question: enough to argue, not enough to wear the Mentor down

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
  const rr = P.roundRec(n, level); const open = rr.pending;
  if (!open || open.id !== attemptId) throw httpErr(409, 'This attempt is no longer active - reload the page');
  if (!intact(round, open)) { rr.pending = null; P.save(); throw httpErr(409, 'The questions of this round were changed meanwhile - reload the page for a new set'); }
  const results = []; const kept = [];
  for (const { qid, perm } of open.questions) {
    const q = round.questions.find((x) => x.id === qid);
    const r = await grade(q, answers?.[qid], perm); results.push(r);
    kept.push({ qid, correct: r.correct, score: r.score, ...(r.correct ? {} : { given: givenOf(q, answers?.[qid], perm), of: stamp(q), ...(r.run ? { run: brief(r.run) } : {}) }) }); // a wrong answer is kept: the Mentor may look at it again
  }
  const score = results.reduce((s, r) => s + r.score, 0) / results.length;
  const passed = enough(score, round.pass);
  delete open.draft;
  const attempt = { ...open, submittedAt: new Date().toISOString(), score: round2(score), passed, results: kept };
  rr.attempts.push(attempt);
  if (rr.pending === open) rr.pending = null;
  rr.best = Math.max(rr.best, round2(score));
  if (passed) { rr.passed = true; rr.passedAt ||= attempt.submittedAt; rr.cooldownUntil = null; } else if (!rr.passed) {
    rr.cooldownUntil = new Date(Date.now() + loadConfig().assess.cooldownMinutes * 60000).toISOString();
  }
  const known = new Set(P.snapshot().srs.map((s) => s.qid));
  results.forEach((r, i) => { if (r.correct || r.type === 'code') return; P.srsMissed(r.qid, n, level); if (!known.has(r.qid)) kept[i].newMiss = true; });
  P.touch('assess');
  P.save();
  const evalRes = P.evaluate(n);
  return { ...outcome(n, level, attempt, evalRes), results: results.map((r, i) => ({ ...r, ...told(kept[i]) })) };
}
/** How an attempt stands: the same answer after handing in and after a second look. */
export const outcome = (n, level, attempt, day = P.evaluate(n)) => ({
  attemptId: attempt.id, score: attempt.score, passed: attempt.passed, pass: getDay(n).assessment.rounds[LEVELS.indexOf(level)].pass, level,
  nextLevel: attempt.passed ? LEVELS[LEVELS.indexOf(level) + 1] || null : null,
  cooldownUntil: P.roundRec(n, level).cooldownUntil,
  results: attempt.results.map(told), day,
});
/** A result changed after the round was handed in: count again. A round that is passed now is passed, and stays passed. */
export function recount(n, level, attempt) {
  const rr = P.roundRec(n, level); const { pass } = getDay(n).assessment.rounds[LEVELS.indexOf(level)];
  const score = attempt.results.reduce((s, r) => s + r.score, 0) / attempt.results.length;
  attempt.score = round2(score); attempt.passed ||= enough(score, pass); rr.best = Math.max(rr.best, attempt.score);
  if (attempt.passed && !rr.passed) { rr.passed = true; rr.passedAt = new Date().toISOString(); rr.cooldownUntil = null; rr.pending = null; } // a new try that was started meanwhile is not needed any more
  P.save();
  return outcome(n, level, attempt);
}

const round2 = (x) => Math.round(x * 100) / 100;
/** Two of three is 67%, as the page says, not 66.67%: compared the way it is shown. */
const enough = (score, pass) => round2(score) >= pass;
/** What is kept of a test run: enough to say what failed. */
const brief = (run) => ({ passed: run.passed, total: run.total, compile_error: run.compile_error ? String(run.compile_error).split('\n').slice(-6).join('\n').slice(-900) : null, tests: run.tests.filter((t) => !t.ok).slice(0, 6).map((t) => ({ name: t.name, ok: false, error: String(t.error || '').slice(0, 400) })) });

/** Marks the wording of a question: an answer belongs to the question it was given to. */
export const stamp = (q) => crypto.createHash('sha1').update(JSON.stringify([q.prompt_md, q.options])).digest('hex').slice(0, 10);
/** What the learner gave, whatever order the options were shown in; null when nothing was. */
function givenOf(q, answer, perm) {
  const place = (c) => (perm ? perm[c] : Number(c));
  if (q.type === 'mcq') return answer === undefined || answer === null || answer === '' ? null : place(answer) ?? null;
  if (q.type === 'multi') return Array.isArray(answer) && answer.length ? answer.map(place).sort((a, b) => a - b) : null;
  const t = String(answer ?? '');
  return !t.trim() || (q.type === 'code' && t === q.starter) ? null : t.slice(0, 20_000);
}
export const textOf = (q, given) => (q.type === 'mcq' ? q.options[given] : q.type === 'multi' ? given.map((i) => q.options[i]) : given);
export const rightOf = (q) => (q.type === 'mcq' ? q.options[q.answer] : q.type === 'multi' ? q.answers.map((i) => q.options[i]) : q.answers?.[0]);
export const gapOf = (q, given) => (q.type === 'output' ? smallGap(normOut(given), q.answers.map(normOut), q.prompt_md) : q.type === 'fill' && q.match !== 'regex' ? smallGap(given.trim(), q.answers.map((a) => a.trim()), q.prompt_md) : null);
/** The same answer typed again counts as the same: blanks at the ends do not matter, in a gap to fill neither do capitals. */
const sameAs = (q, given) => (q.type === 'mcq' || q.type === 'multi' ? JSON.stringify(given) : q.type === 'fill' ? (q.match === 'exact' ? given.trim() : given.trim().toLowerCase()) : normOut(given));
export const accept = (q, given) => P.accept(q.id, stamp(q), sameAs(q, given));

const normOut = (s) => String(s ?? '').replace(/\r\n/g, '\n').split('\n').map((l) => l.replace(/\s+$/, '')).join('\n').trim();

/** Right, wrong and by how little: an answer the Mentor accepted once is right from then on, a small slip is named. */
export async function grade(q, answer, perm) {
  const r = await compare(q, answer, perm); const given = r.correct ? null : givenOf(q, answer, perm);
  if (given == null) return r;
  if (P.isAccepted(q.id, stamp(q), sameAs(q, given))) return { ...r, correct: true, score: 1, accepted: true };
  const gap = gapOf(q, given);
  return gap ? { ...r, gap } : r;
}
async function compare(q, answer, perm) {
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
