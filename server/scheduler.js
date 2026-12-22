// Ticks every 30 s; runs each daily job once per program date, catching up after sleep/shutdown.
import { loadConfig } from './config.js';
import * as S from './schedule.js';
import * as J from './jobs.js';
import { writeJSON } from './store.js';
import { statePath } from './config.js';
import { log } from './log.js';
import { prepareAhead } from './contentgen.js';

const SCHED = statePath('scheduler.json');
let timer = null;
let ticking = false;
export let lastTick = null;

const ORDER = ['review', 'prepare', 'morning', 'evening', 'finalCall', 'sync'];

/** Jobs may run late (after sleep) but only inside their useful window. */
function windowOk(job, now, today, cfg) {
  const t = cfg.schedule.times;
  const closeAt = S.dayStart(S.addDays(today, 1));
  if (job === 'morning') return now < S.instantFor(today, t.evening);
  if (job === 'evening') return now < S.instantFor(today, t.finalCall);
  if (job === 'finalCall') return now < closeAt;
  return true; // sync and review always catch up
}

export async function tick(now = new Date()) {
  if (ticking) return;
  ticking = true;
  try {
    const cfg = loadConfig();
    const today = S.programDate(now);
    lastTick = now.toISOString();
    // 1. close every past program date that has not been closed (last 21 days max)
    const s = J.schedState();
    const first = [cfg.schedule.startDate, S.addDays(today, -21)].sort()[1];
    for (let d = first; d < today; d = S.addDays(d, 1)) {
      if (!s.closed[d]) J.closeDay(d);
    }
    // 2. today's jobs
    const st = J.schedState();
    st.done[today] ||= {};
    for (const job of ORDER) {
      if (st.done[today][job]) continue;
      const at = S.instantFor(today, cfg.schedule.times[job]);
      if (now < at) continue;
      st.done[today][job] = new Date().toISOString();
      writeJSON(SCHED, st); // mark first: never double-send
      if (!windowOk(job, now, today, cfg)) { log('sched', `skipped ${job} for ${today} (window passed)`); continue; }
      if (today < cfg.schedule.startDate && job !== 'sync') continue;
      log('sched', `running ${job} for ${today}`);
      try {
        if (job === 'morning') await J.jobMorning();
        else if (job === 'evening') await J.jobEvening();
        else if (job === 'finalCall') await J.jobFinalCall();
        else if (job === 'sync') await J.jobSync('nightly');
        else if (job === 'review') J.jobReview(S.addDays(today, -1)); // async, may take minutes
        else if (job === 'prepare') prepareAhead('nightly').then((r) => log('sched', `prepare: ${JSON.stringify(r).slice(0, 300)}`));
      } catch (e) {
        log('sched', `${job} failed: ${e.message}`);
      }
    }
    // 3. housekeeping
    const keep = S.addDays(today, -45);
    for (const d of Object.keys(st.done)) if (d < keep) delete st.done[d];
    writeJSON(SCHED, st);
  } catch (e) {
    log('sched', `tick error: ${e.stack || e.message}`);
  } finally {
    ticking = false;
  }
}

export function startScheduler() {
  if (timer) return;
  setTimeout(() => tick(), 5000);
  timer = setInterval(() => tick(), 30000);
}

export function stopScheduler() {
  clearInterval(timer);
  timer = null;
}
