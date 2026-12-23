// Focus sessions: a timed block of study that survives page changes and restarts. Drives the study timer and keeps a log.
import { statePath } from './config.js';
import { readJSON, writeJSON } from './store.js';
import { programDate } from './schedule.js';
import * as P from './progress.js';

const FILE = statePath('focus.json');
const read = () => readJSON(FILE, () => ({ active: null, sessions: [] }));
let bell = null;
let onDone = () => {};
export const setOnDone = (fn) => { onDone = fn; };

const elapsedMs = (a, now = Date.now()) => (a.pausedAt || now) - a.startedAt - a.pausedMs;
export function status() {
  const s = read();
  const today = s.sessions.filter((x) => x.date === programDate());
  const a = s.active;
  return {
    active: a ? { ...a, elapsedMs: elapsedMs(a), remainingMs: Math.max(0, a.minutes * 60000 - elapsedMs(a)), paused: !!a.pausedAt } : null,
    today: { sessions: today.length, minutes: today.reduce((t, x) => t + x.minutes, 0) },
    recent: s.sessions.slice(-30).reverse(),
  };
}
function arm() {
  clearTimeout(bell);
  const a = read().active;
  if (a && !a.pausedAt) bell = setTimeout(() => finish(true), Math.max(500, a.minutes * 60000 - elapsedMs(a)));
}
export function start({ minutes = 25, label = '' } = {}) {
  const m = Math.min(180, Math.max(1, Math.round(Number(minutes) || 25)));
  if (read().active) finish(false);
  const s = read();
  s.active = { startedAt: Date.now(), minutes: m, label: String(label || '').slice(0, 120), day: P.currentDay(), pausedAt: null, pausedMs: 0 };
  writeJSON(FILE, s);
  P.timer('start');
  arm();
  return status();
}
export function pause() {
  const s = read();
  if (s.active && !s.active.pausedAt) { s.active.pausedAt = Date.now(); writeJSON(FILE, s); P.timer('stop'); clearTimeout(bell); }
  return status();
}
export function resume() {
  const s = read();
  if (s.active?.pausedAt) { s.active.pausedMs += Date.now() - s.active.pausedAt; s.active.pausedAt = null; writeJSON(FILE, s); P.timer('start'); arm(); }
  return status();
}
export function extend(minutes = 5) {
  const s = read();
  if (s.active) { s.active.minutes = Math.min(180, s.active.minutes + Math.max(1, Number(minutes) || 5)); writeJSON(FILE, s); arm(); }
  return status();
}
/** End the block. Under a minute is treated as a misclick and not logged. */
export function finish(completed = false) {
  clearTimeout(bell);
  const s = read();
  const a = s.active;
  if (!a) return status();
  const minutes = Math.round(Math.min(elapsedMs(a), a.minutes * 60000) / 60000);
  s.active = null;
  if (minutes >= 1) s.sessions.push({ date: programDate(), startedAt: new Date(a.startedAt).toISOString(), minutes, planned: a.minutes, completed: !!completed, label: a.label, day: a.day });
  writeJSON(FILE, s);
  P.timer('stop');
  if (completed) onDone({ minutes, label: a.label });
  return status();
}
/** After a restart: close a block that ran out while Forge was down, or re-arm the bell. */
export function restore() {
  const a = read().active;
  if (!a) return;
  if (!a.pausedAt && elapsedMs(a) >= a.minutes * 60000) finish(true); else arm();
}
