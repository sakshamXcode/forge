// Calendar maths: program dates (with a late-night day boundary), pacing, targets.
import fs from 'node:fs';
import path from 'node:path';
import { loadConfig, curriculumDir } from './config.js';

// programme length without importing curriculum.js (avoids a cycle); cached by mtime
let lenCache = { file: '', mtime: 0, n: 84 };
export function programLength() {
  const file = path.join(curriculumDir(), 'roadmap.json');
  try {
    const m = fs.statSync(file).mtimeMs;
    if (file !== lenCache.file || m !== lenCache.mtime) lenCache = { file, mtime: m, n: JSON.parse(fs.readFileSync(file, 'utf8')).days.length };
  } catch { /* keep last */ }
  return lenCache.n;
}

const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export function parseYmd(s) {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, m - 1, d);
}
export function addDays(s, n) {
  const d = parseYmd(s);
  d.setDate(d.getDate() + n);
  return ymd(d);
}
export const weekday = (s) => parseYmd(s).getDay();

/** The program date for an instant: before dayStartHour it still belongs to the previous date. */
export function programDate(now = new Date(), cfg = loadConfig()) {
  const shifted = new Date(now.getTime() - cfg.schedule.dayStartHour * 3600_000);
  return ymd(shifted);
}

/** Instant when a program date starts (dayStartHour local). */
export function dayStart(dateStr, cfg = loadConfig()) {
  const d = parseYmd(dateStr);
  d.setHours(cfg.schedule.dayStartHour, 0, 0, 0);
  return d;
}

/** Instant of a clock time ("HH:MM") belonging to a program date (times before dayStartHour fall on the next calendar day). */
export function instantFor(dateStr, hhmm, cfg = loadConfig()) {
  const [h, m] = hhmm.split(':').map(Number);
  const d = parseYmd(dateStr);
  if (h < cfg.schedule.dayStartHour) d.setDate(d.getDate() + 1);
  d.setHours(h, m, 0, 0);
  return d;
}

/**
 * When a daily job is due. The clock times belong to a day that ends at 04:00; with another day-end hour the autosave (just before the
 * close) or the review and the lesson writer (just after it) would land on the wrong side of the line, almost a day late.
 */
export function jobInstant(job, dateStr, cfg = loadConfig()) {
  const at = instantFor(dateStr, cfg.schedule.times[job], cfg);
  const start = dayStart(dateStr, cfg).getTime();
  const end = dayStart(addDays(dateStr, 1), cfg).getTime();
  const H = 3600_000;
  if (job === 'sync' && at.getTime() - start < 4 * H) return new Date(end - H / 2);
  if ((job === 'review' || job === 'prepare') && end - at.getTime() < 4 * H) return new Date(start + (job === 'review' ? H / 3 : H));
  return at;
}

export function isPaused(dateStr, cfg = loadConfig()) {
  return (cfg.schedule.pauses || []).find((p) => dateStr >= p.from && dateStr <= (p.to || p.from)) || null;
}

/** The learner is back on `date`: every pause that covers it ends the day before. */
export function resumeFrom(pauses, date) {
  return (pauses || []).flatMap((p) => {
    if (date < p.from || date > (p.to || p.from)) return [p];
    return p.from === date ? [] : [{ ...p, to: addDays(date, -1) }];
  });
}

export function isActive(dateStr, cfg = loadConfig()) {
  if (dateStr < cfg.schedule.startDate) return false;
  if (isPaused(dateStr, cfg)) return false;
  if ((cfg.schedule.restWeekdays || []).includes(weekday(dateStr))) return false;
  return true;
}

/** Number of active program dates from startDate through dateStr (inclusive). */
export function activeDaysThrough(dateStr, cfg = loadConfig()) {
  let n = 0;
  for (let d = cfg.schedule.startDate; d <= dateStr; d = addDays(d, 1)) if (isActive(d, cfg)) n++;
  return n;
}

/** How many plan days should be complete by the END of dateStr. */
export function expectedBy(dateStr, total = programLength(), cfg = loadConfig()) {
  return Math.min(total, Math.floor(activeDaysThrough(dateStr, cfg) * cfg.schedule.pace + 1e-9));
}

/** Projected calendar date for finishing plan day n at the current pace. */
export function projectedDate(n, cfg = loadConfig()) {
  if (n === undefined) n = programLength();
  let count = 0;
  let d = cfg.schedule.startDate;
  for (let guard = 0; guard < 2000; guard++, d = addDays(d, 1)) {
    if (!isActive(d, cfg)) continue;
    count++;
    if (Math.floor(count * cfg.schedule.pace + 1e-9) >= n) return d;
  }
  return null;
}

/** Schedule status for "now" given how many plan days are completed. */
export function scheduleStatus(completed, now = new Date(), total = programLength(), cfg = loadConfig()) {
  const today = programDate(now, cfg);
  const started = today >= cfg.schedule.startDate;
  const targetTonight = started ? expectedBy(today, total, cfg) : 0;
  const shouldHaveAtStart = started ? expectedBy(addDays(today, -1), total, cfg) : 0;
  const paused = isPaused(today, cfg);
  const active = isActive(today, cfg);
  let state;
  let behind = 0;
  if (!started) state = 'not_started';
  else if (completed >= total) state = 'graduated';
  else if (completed >= targetTonight) state = completed > targetTonight ? 'ahead' : 'done_today';
  else if (completed >= shouldHaveAtStart) state = 'on_track';
  else { state = 'behind'; behind = shouldHaveAtStart - completed; }
  return {
    today, started, active, paused, state, behind,
    ahead: Math.max(0, completed - targetTonight),
    targetTonight, shouldHaveAtStart, completed,
    remainingToday: Math.max(0, targetTonight - completed),
    projectedFinish: projectedDate(total, cfg),
    pace: cfg.schedule.pace,
  };
}

const short = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }); // making one is slow, using it is not
export const fmtDate = (s) => short.format(parseYmd(s));
