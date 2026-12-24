// Ticks every 30 s; runs each daily job once per program date, catching up after sleep, a power cut or a restart.
// scheduler.json: done[date][job] = when it was started (written first, so nothing is sent twice); open[job] = a job that has not
// finished yet. An entry in `open` made by an earlier run of Forge is a job that was cut off: it is checked and run again.
import fs from 'node:fs';
import { loadConfig, statePath } from './config.js';
import * as S from './schedule.js';
import * as J from './jobs.js';
import { writeJSON } from './store.js';
import { log } from './log.js';
import { prepareAhead } from './contentgen.js';
import { history } from './notify/index.js';

const SCHED = statePath('scheduler.json');
const RUN_ID = `${process.pid}-${Date.now()}`;
const MAX_TRIES = 3;
const MAX_WAIT = 10 * 60_000; // no job may hold up the ticks longer than this
const RETRY = 15 * 60_000; // a review or push that failed (no network yet after a power cut) is tried again after this
const inFlight = new Map(); // review and prepare take minutes and run beside the ticks: job -> started (ms)
let timer = null;
let first = null;
let ticking = false;
export let lastTick = null;

const ORDER = ['review', 'prepare', 'morning', 'evening', 'finalCall', 'sync'];
const BESIDE = new Set(['review', 'prepare']);

/** Jobs may run late (after sleep) but only inside their useful window. */
function windowOk(job, now, today, cfg) {
  if (job === 'morning') return now < S.jobInstant('evening', today, cfg);
  if (job === 'evening') return now < S.jobInstant('finalCall', today, cfg);
  if (job === 'finalCall') return now < S.dayStart(S.addDays(today, 1), cfg);
  return true; // sync and review always catch up
}

/** Change scheduler.json from what is on disk now (a job may have taken minutes since it was last read). */
function update(fn) {
  const s = J.schedState();
  s.done ||= {};
  s.open ||= {};
  fn(s);
  writeJSON(SCHED, s);
}

const start = (job, today, closeInstant, last) => ({
  morning: () => J.jobMorning(),
  evening: () => J.jobEvening(),
  finalCall: () => J.jobFinalCall(),
  sync: () => J.jobSync('nightly', { date: closeInstant || undefined, quiet: !last }),
  review: () => J.jobReview(S.addDays(today, -1)),
  prepare: () => prepareAhead('nightly'),
}[job])();

/** Waiting for its next try? */
const resting = (job, date, now) => { const o = J.schedState().open?.[job]; return o?.date === date && o.after > now.getTime(); };

async function runJob(job, date, today, now, closeInstant = null) {
  let tries = 1;
  let again = false;
  update((s) => {
    tries = s.open[job]?.date === date ? (s.open[job].tries || 1) + 1 : 1;
    const at = new Date().toISOString();
    (s.done[date] ||= {})[job] = at; // mark first: never double-send
    s.open[job] = { date, at, tries, run: RUN_ID };
  });
  log('sched', `running ${job} for ${date}`);
  const work = Promise.resolve().then(() => start(job, today, closeInstant, tries >= MAX_TRIES))
    .then((r) => { again = r?.ok === false && tries < MAX_TRIES; if (BESIDE.has(job) || again) log('sched', `${job}${again ? ' did not work, next try in 15 min' : ''}: ${JSON.stringify(r ?? null).slice(0, 300)}`); })
    .catch((e) => log('sched', `${job} failed: ${e.message}`))
    .finally(() => {
      inFlight.delete(job);
      update((s) => {
        if (s.open[job]?.run !== RUN_ID || s.open[job].date !== date) return;
        if (again) { delete s.done[date]?.[job]; s.open[job].after = now.getTime() + RETRY; } else delete s.open[job];
      });
    });
  if (BESIDE.has(job)) { inFlight.set(job, Date.now()); await new Promise((r) => setTimeout(r, 20)); return; }
  let limit;
  await Promise.race([work, new Promise((r) => { limit = setTimeout(() => { log('sched', `${job} is taking long; going on without it`); r(); }, MAX_WAIT); })]);
  clearTimeout(limit);
}

/** Did a job that was cut off do its work all the same? Messages leave a line in the history, a review leaves its file. */
function reallyDone(job, o) {
  if (['morning', 'evening', 'finalCall'].includes(job)) return history(50).some((n) => n.job === job && n.at >= o.at);
  if (job === 'review') { try { const f = statePath('mentor', `review-${S.addDays(o.date, -1)}.md`); return fs.statSync(f).mtime >= new Date(o.at) && /^SUMMARY:/m.test(fs.readFileSync(f, 'utf8')); } catch { return false; } }
  return false; // sync and prepare can safely run again
}

/** Jobs that an earlier run of Forge started and never finished: allow them to run again (at most MAX_TRIES times). */
function resumeCutOff(today) {
  const s = J.schedState();
  const cut = Object.entries(s.open || {}).filter(([, o]) => o.run !== RUN_ID);
  if (!cut.length) return;
  update((st) => {
    for (const [job, o] of cut) {
      const useful = o.date === today || (job === 'sync' && o.date === S.addDays(today, -1));
      const again = useful && !reallyDone(job, o) && (o.tries || 1) < MAX_TRIES;
      if (again) { delete st.done[o.date]?.[job]; st.open[job].run = RUN_ID; } else delete st.open[job];
      log('sched', `${job} of ${o.date} was cut off: ${again ? 'running it again' : 'it had finished, is no longer useful or was tried often enough'}`);
    }
  });
}

export async function tick(now = new Date()) {
  if (ticking) return;
  ticking = true;
  try {
    const cfg = loadConfig();
    const today = S.programDate(now, cfg);
    lastTick = now.toISOString();
    resumeCutOff(today);
    // 1. close every past program date that has not been closed (last 21 days max); one message, however many there were
    const s = J.schedState();
    const from = [cfg.schedule.startDate, S.addDays(today, -21)].sort()[1];
    const missed = [];
    for (let d = from; d < today; d = S.addDays(d, 1)) {
      if (!s.closed[d]) { const c = J.closeDay(d, { quiet: true }); if (c.active && c.hit === false) missed.push(c); }
    }
    if (missed.length) J.missedToast(missed);
    // 2. the autosave belongs to the day it closes: if Forge was off at that hour, do it now, before the review looks at the commits
    const y = S.addDays(today, -1);
    if (y >= cfg.schedule.startDate && !J.schedState().done[y]?.sync && !resting('sync', y, now)) await runJob('sync', y, today, now, new Date(S.dayStart(today, cfg).getTime() - 60_000));
    // 3. today's jobs
    for (const job of ORDER) {
      if (J.schedState().done[today]?.[job]) continue;
      if (now < S.jobInstant(job, today, cfg) || resting(job, today, now)) continue;
      // after a late start the review of yesterday runs first; the brief quotes it, so give it a few minutes
      if (job === 'morning' && inFlight.has('review') && Date.now() - inFlight.get('review') < 5 * 60_000) continue;
      const late = !windowOk(job, now, today, cfg);
      if (late || (today < cfg.schedule.startDate && job !== 'sync')) {
        update((st) => { (st.done[today] ||= {})[job] = new Date().toISOString(); delete st.open[job]; });
        if (late) log('sched', `skipped ${job} for ${today} (window passed)`);
        continue;
      }
      await runJob(job, today, today, now);
    }
    // 4. housekeeping
    const keep = S.addDays(today, -45);
    const old = Object.keys(J.schedState().done).filter((d) => d < keep);
    if (old.length) update((st) => { for (const d of old) delete st.done[d]; });
  } catch (e) {
    log('sched', `tick error: ${e.stack || e.message}`);
  } finally {
    ticking = false;
  }
}

export function startScheduler() {
  if (timer) return;
  first = setTimeout(() => tick(), 5000);
  timer = setInterval(() => tick(), 30000);
}

export function stopScheduler() {
  clearTimeout(first);
  clearInterval(timer);
  timer = null;
}
