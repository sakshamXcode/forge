// Daily jobs: morning brief, evening nudge, final call, auto-sync, day close (verdict), mentor review.
import { count } from './words.js';
import { usageGuard } from './guard.js';
import { cityOf } from '../public/journey-data.js';
import fs from 'node:fs';
import { STATE, loadConfig, statePath } from './config.js';
import { readJSON, writeJSON, backupState } from './store.js';
import { getDay, roadmap, totalDays } from './curriculum.js';
import * as P from './progress.js';
import * as S from './schedule.js';
import * as git from './git.js';
import { notify } from './notify/index.js';
import { mentor } from './ai/mentor.js';
import { log } from './log.js';
import { brief as resumeBrief } from './resume/index.js';

const SCHED = statePath('scheduler.json');
export const schedState = () => readJSON(SCHED, { done: {}, closed: {} });
const saveSched = (s) => writeJSON(SCHED, s);

const fmtMin = (ms) => { const m = Math.round(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
const url = () => `http://127.0.0.1:${loadConfig().port}`;

/** Completed-day count as it stood at a given instant (uses completion timestamps). */
function completedAt(instant) {
  const p = P.snapshot();
  let n = 0;
  while (n < totalDays()) {
    const c = p.days[String(n + 1)]?.completedAt;
    if (!c || new Date(c) > instant) break;
    n++;
  }
  return n;
}

export function streak(s = schedState()) {
  const dates = Object.keys(s.closed).sort().reverse();
  let n = 0;
  for (const d of dates) {
    const c = s.closed[d];
    if (!c.active) continue;
    if (c.hit) n++; else break;
  }
  // today counts once the target is already hit
  const st = S.scheduleStatus(P.completedCount());
  if (st.active && (st.state === 'done_today' || st.state === 'ahead')) n++;
  return n;
}

/** What is still missing for the current day (for nudges). */
export function missingFor(n) {
  const e = P.evaluate(n);
  const day = getDay(n);
  if (!e || !day) return [];
  const out = [];
  if (!e.learn.ok) out.push(`Learn ${e.learn.done}/${e.learn.total} lessons`);
  if (!e.build.ok) {
    const bad = e.build.checks.filter((c) => c.required && !c.ok).map((c) => c.label);
    out.push(`Build: ${bad.slice(0, 3).join(', ')}${bad.length > 3 ? '...' : ''}`);
  }
  if (e.assess.available && !e.assess.ok) {
    const next = e.assess.rounds.find((r) => !r.passed);
    out.push(`Assess: ${e.assess.passed}/3 rounds (next: ${next?.level})`);
  }
  return out;
}

// ---------- day close ----------
export function closeDay(date, { quiet = false } = {}) {
  const s = schedState();
  if (s.closed[date]) return s.closed[date];
  const closeInstant = S.dayStart(S.addDays(date, 1));
  const active = S.isActive(date);
  const target = S.expectedBy(date);
  const completed = completedAt(closeInstant);
  const startOfDay = S.dayStart(date);
  const finishedThatDay = Object.entries(P.snapshot().days)
    .filter(([, r]) => r.completedAt && new Date(r.completedAt) >= startOfDay && new Date(r.completedAt) < closeInstant)
    .map(([k]) => Number(k));
  const activity = P.activityOn(date);
  const rec = {
    date, active, paused: !!S.isPaused(date), target, completed, hit: active ? completed >= target : null,
    finished: finishedThatDay, worked: !!activity, activity, focusMs: P.snapshot().focus[date] || 0,
    closedAt: new Date().toISOString(),
  };
  s.closed[date] = rec;
  saveSched(s);
  writeJSON(statePath('daily', `${date}.json`), { ...rec, missing: active && !rec.hit ? missingFor(completed + 1) : [] });
  log('day', `closed ${date}: target ${target}, completed ${completed}, hit=${rec.hit}`);
  if (!quiet && active && rec.hit === false) missedToast([rec]);
  return rec;
}

/** After the pauses changed: a day off entered afterwards ("I had a fever yesterday") takes back a miss; removing the pause restores it. */
export function reviseVerdicts() {
  const s = schedState();
  let changed = 0;
  for (const c of Object.values(s.closed)) {
    const paused = !!S.isPaused(c.date);
    if (paused && c.active && c.hit === false) { Object.assign(c, { active: false, paused: true, hit: null, excused: true }); changed++; } else if (!paused && c.excused) { Object.assign(c, { active: true, paused: false, hit: false }); delete c.excused; changed++; }
  }
  if (changed) saveSched(s);
  return changed;
}

/** One toast for the days that were just closed without reaching their target (oldest first). */
export function missedToast(recs) {
  if (!loadConfig().notify.toast.enabled) return;
  const last = recs.at(-1);
  const when = recs.length > 1 ? `between ${S.fmtDate(recs[0].date)} and ${S.fmtDate(last.date)}` : `on ${S.fmtDate(last.date)}`;
  notify({ title: 'Forge: target missed', text: `Day ${last.completed + 1} was not finished ${when}. You are now ${count(last.target - last.completed, 'day')} behind.`, level: 'alert', phone: false }).catch((e) => log('notify', e.message));
}

// ---------- messages ----------
export function morningBrief() {
  const cfg = loadConfig();
  const done = P.completedCount();
  const st = S.scheduleStatus(done);
  const n = P.currentDay();
  const day = getDay(n);
  const s = schedState();
  const y = S.addDays(st.today, -1);
  const yc = s.closed[y];
  const lines = [];
  if (P.graduated()) {
    return { title: 'Forge: you graduated', text: `All ${totalDays()} days complete. Open Forge for your next-90-days plan.\n${url()}` };
  }
  if (yc && yc.active) {
    lines.push(yc.hit ? `Yesterday: target hit (${yc.finished.length ? `finished day ${yc.finished.join(', ')}` : 'on track'}).` : `Yesterday: TARGET MISSED - day ${yc.completed + 1} was not finished.`);
  }
  if (!st.started) {
    lines.push(`${roadmap()?.program?.name || 'Forge'} starts ${S.fmtDate(cfg.schedule.startDate)} at ${String(cfg.schedule.dayStartHour).padStart(2, '0')}:00 with day 1: ${day.title}. You can begin early.`);
  } else if (!st.active) {
    lines.push(st.paused ? `Today is paused (${st.paused.reason || 'rest'}). Enjoy it.` : 'Rest day. Optional: warm-up review on the Assess page.');
  } else {
    const stateLine = st.state === 'behind' ? `You are ${count(st.behind, 'day')} behind. Finish day ${n} tonight.`
      : st.state === 'ahead' ? `You are ${count(st.ahead, 'day')} ahead.` : `You are on track. Tonight: day ${st.targetTonight}.`;
    lines.push(stateLine);
    lines.push('');
    lines.push(`Day ${n}/${totalDays()} - ${day.title}`);
    if (n < totalDays()) lines.push(`You are in ${cityOf(n, totalDays()).name}. Finish today to reach ${cityOf(n + 1, totalDays()).name}.`);
    lines.push(`Learn: ${day.lessons.filter((l) => !l.optional).map((l) => l.title).join(' | ')}`);
    lines.push(`Build: ${day.mission.title}`);
    lines.push(`Assess: 3 rounds, easy -> hard (~${day.minutes?.assess || 20} min)`);
    const r = resumeBrief();
    if (r.ready) lines.push(`Interview: ${r.due ? `${count(r.due, 'question')} due, ` : ''}${count(r.perDay, 'question')} a day keep your resume ready (${r.done} of ${r.stories} lines are)`);
    lines.push(`Time: ~${(day.minutes?.learn || 60) + (day.minutes?.build || 75) + (day.minutes?.assess || 20)} min`);
  }
  const k = streak();
  if (k > 1) lines.push(`Streak: ${k} days`);
  const notes = readMentorSummary(y);
  if (notes) lines.push('', `Mentor: ${notes}`);
  if (S.weekday(st.today) === cfg.schedule.weeklyReportWeekday) lines.push('', weeklyReport());
  lines.push('', url());
  return { title: `Forge - Day ${n}: ${day.title}`, text: lines.join('\n') };
}

export function weeklyReport() {
  const s = schedState();
  const today = S.programDate();
  const dates = Array.from({ length: 7 }, (_, i) => S.addDays(today, -7 + i));
  const closed = dates.map((d) => s.closed[d]).filter(Boolean).filter((c) => c.active);
  const hits = closed.filter((c) => c.hit).length;
  const finished = closed.reduce((a, c) => a + c.finished.length, 0);
  const focus = closed.reduce((a, c) => a + (c.focusMs || 0), 0);
  return `Week in review: ${hits}/${closed.length} targets hit, ${count(finished, 'day')} finished, ${fmtMin(focus)} focused (timer).`;
}

function readMentorSummary(date) {
  try {
    const t = fs.readFileSync(statePath('mentor', `review-${date}.md`), 'utf8');
    const m = t.match(/^SUMMARY:\s*(.+)$/m);
    return m ? m[1].trim().slice(0, 300) : null;
  } catch { return null; }
}

// ---------- jobs ----------
export async function jobMorning() {
  const b = morningBrief();
  return notify({ title: b.title, text: b.text, level: 'info', job: 'morning' });
}

export async function jobEvening() {
  const st = S.scheduleStatus(P.completedCount());
  if (!st.active || st.remainingToday === 0) return null;
  const n = P.currentDay();
  const act = P.activityOn(st.today);
  const missing = missingFor(n);
  const text = !act
    ? `It's evening and you have not started day ${n} yet. ${st.remainingToday > 1 ? `You need ${st.remainingToday} days done tonight to stay on plan. ` : ''}Start with the first lesson now (20 min).\nStill to do: ${missing.join('; ')}\n${url()}`
    : `Good progress on day ${n}. Still to do: ${missing.join('; ')}.\nThe day closes at ${String(loadConfig().schedule.dayStartHour).padStart(2, '0')}:00.\n${url()}`;
  return notify({ title: !act ? 'Forge: you have not started today' : 'Forge: keep going', text, level: !act ? 'warn' : 'info', job: 'evening' });
}

export async function jobFinalCall() {
  const st = S.scheduleStatus(P.completedCount());
  if (!st.active || st.remainingToday === 0) return null;
  const n = P.currentDay();
  const missing = missingFor(n);
  return notify({
    title: 'Forge: final call - target not hit yet',
    text: `Today's target is day ${st.targetTonight} and you are on day ${n}.\nMissing: ${missing.join('; ') || 'finish the day'}\nIf you stop now you will be ${count(st.targetTonight - st.completed, 'day')} behind tomorrow. Ask the mentor to re-plan if life happened.\n${url()}`,
    level: 'alert', job: 'finalCall',
  });
}

/** Local-only safety nets: snapshot Forge's own code/curriculum in its local git repo and back up state files. */
export async function forgeSnapshot() {
  const out = {};
  try {
    out.backup = backupState(STATE, S.programDate(), { refresh: true }); // today's copy again, now with today's work
  } catch (e) { out.backupError = e.message; }
  try {
    const root = statePath('..');
    if (git.isRepo(root)) {
      await git.inTurn(root, async () => {
        git.clearStaleLocks(root);
        await git.git(root, ['add', '-A']);
        const c = await git.git(root, ['commit', '-q', '-m', `forge snapshot ${S.programDate()}`]);
        out.snapshot = c.code === 0 ? 'committed' : 'nothing new';
      });
    }
  } catch (e) { out.snapshotError = e.message; }
  return out;
}

/** date: the moment the work belongs to, when the autosave runs late (so it does not count as a commit of the new day). quiet: a failure will be tried again, no alert yet. */
export async function jobSync(reason = 'nightly', { date, quiet = false } = {}) {
  const cfg = loadConfig();
  if (reason === 'nightly') forgeSnapshot().then((r) => log('sync', `forge snapshot: ${JSON.stringify(r)}`));
  if ((reason === 'nightly' && !cfg.github.autoSync) || !fs.existsSync(cfg.repo) || !git.isRepo(cfg.repo)) return { skipped: true };
  const s = await git.syncStatus(cfg.repo);
  // a branch that was never pushed has no "ahead" count: its commits still have to go out
  const unpushed = s.ahead > 0 || (s.noUpstream && !s.noRemote && await git.commitCount(cfg.repo) > 0);
  if (!s.dirty && !unpushed) return { ok: true, nothing: true };
  const n = P.currentDay();
  const r = await git.commitAndPush(cfg.repo, reason === 'nightly' ? `chore(forge): nightly autosave - day ${n} (${S.programDate(date)})` : `Day ${n}: work in progress`, { date });
  log('sync', `${reason}: ${r.ok ? 'ok' : 'FAILED'} ${r.log.join(' | ')}`);
  if (!r.ok && !quiet) notify({ title: 'Forge: GitHub sync failed', text: `${r.error || 'push failed'}\nOpen the Build page to fix it.`, level: 'warn' });
  return r;
}

/** Ask the mentor (Claude) to review a closed day and prepare tomorrow. */
export async function jobReview(date) {
  const cfg = loadConfig();
  if (!cfg.mentor.enabled || !cfg.mentor.autoReview) return { skipped: 'mentor review disabled' };
  if (usageGuard().limited) return { skipped: 'Claude session limit nearly reached' };
  const rec = schedState().closed[date];
  if (!rec || !rec.active) return { skipped: 'no active closed day' };
  const n = P.currentDay();
  const out = statePath('mentor', `review-${date}.md`);
  const prompt = [
    `Nightly review for ${date} (program day closed). Read CLAUDE.md "Nightly review" and follow it.`,
    `Facts: daily record state/daily/${date}.json; progress state/progress.json; learner is now on day ${n} (${getDay(n)?.title}).`,
    `Target that day: ${rec.target} day(s) complete; actually complete: ${rec.completed}; hit: ${rec.hit}.`,
    `Write your review to ${out} (markdown, max ~250 words) and make its LAST line "SUMMARY: <one sentence, max 200 chars, for Telegram>".`,
    `If the learner failed questions on topics, add remedial notes for day ${n} in curriculum/overrides/day-${String(n).padStart(2, '0')}.json (field remedial_md) - keep existing fields.`,
    'Be brief in your chat reply: 2-4 lines.',
  ].join('\n');
  try {
    const r = await mentor.send(prompt, { source: 'job', title: `Nightly review ${date}` });
    return { ok: true, cost: r.cost };
  } catch (e) {
    log('review', `failed: ${e.message}`);
    return { ok: false, error: e.message };
  }
}

/** On-demand mentor review of a day's mission (Build page "mentor" check). */
const verdictFile = (n) => statePath('reviews', `day-${String(n).padStart(2, '0')}.json`);
const readVerdict = (n) => { const v = readJSON(verdictFile(n), null); return v && ['pass', 'needs_work'].includes(v.verdict) ? { verdict: v.verdict, summary: v.summary, criteria: v.criteria, findings: v.findings } : null; };

/** Reviews that were running when Forge stopped: use the verdict if it was already written, otherwise let the learner ask again. */
export function recoverReviews() {
  for (const [n, rec] of Object.entries(P.snapshot().days)) {
    if (!rec.mentor?.pending) continue;
    P.setMentorVerdict(Number(n), readVerdict(n) || { verdict: 'error', summary: 'the review was cut off (Forge or this PC was switched off) - ask again' });
    log('review', `day ${n}: a review was cut off, now ${rec.mentor.verdict}`);
  }
}

export async function jobMissionReview(n) {
  const day = getDay(n);
  if (P.dayRec(n).mentor?.pending) return { ok: false, already: true }; // two windows, one review
  const check = day.mission.checks.find((c) => c.type === 'mentor');
  const file = verdictFile(n);
  try { fs.unlinkSync(file); } catch { /* none */ }
  P.setMentorVerdict(n, { pending: true, summary: 'mentor is reviewing...' });
  const prompt = [
    `Mission review for day ${n}: "${day.mission.title}". Follow CLAUDE.md "Mission review".`,
    `Repo: ${loadConfig().repo}. Contract:\n${day.mission.contracts_md}`,
    `Criteria to judge (all must hold for a pass):\n${(check?.criteria || ['The mission contract is implemented and tested']).map((c, i) => `${i + 1}. ${c}`).join('\n')}`,
    `Write the verdict JSON to ${file} exactly as CLAUDE.md describes, then reply with 2-4 lines.`,
  ].join('\n\n');
  try {
    await mentor.send(prompt, { source: 'job', title: `Mission review day ${n}` });
  } catch (e) {
    P.setMentorVerdict(n, { verdict: 'error', summary: `review failed: ${e.message}` });
    return { ok: false, error: e.message };
  }
  const v = readVerdict(n);
  if (!v) {
    P.setMentorVerdict(n, { verdict: 'error', summary: 'mentor did not write a verdict file - ask again' });
    return { ok: false };
  }
  P.setMentorVerdict(n, v);
  return { ok: true, verdict: v.verdict };
}

export function dayCompletedMessage({ day: n, title }) {
  const st = S.scheduleStatus(P.completedCount());
  const next = getDay(Math.min(totalDays(), n + 1));
  const extra = st.state === 'ahead' ? ` You are ${count(st.ahead, 'day')} ahead.` : st.state === 'behind' ? ` Still ${count(st.behind, 'day')} behind. Keep going.` : '';
  return {
    title: `Forge: day ${n} complete`,
    text: n >= totalDays() ? `You finished all ${totalDays()} days and went all the way around the world.` : `"${title}" is done.${extra}\nYou reached ${cityOf(n + 1, totalDays()).name}. Day ${n + 1}: ${next?.title}.`,
  };
}
