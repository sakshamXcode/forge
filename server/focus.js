// Focus sessions: a timed block of study that survives page changes and restarts. Drives the study timer and keeps a log.
import fs from 'node:fs';
import { statePath } from './config.js';
import { readJSON, writeJSON } from './store.js';
import { programDate } from './schedule.js';
import * as P from './progress.js';

const FILE = statePath('focus.json');
const read = () => readJSON(FILE, () => ({ active: null, sessions: [] }));
const ALIVE = statePath('alive'); // written every 30 s while a clock runs: how long Forge was really there
const BEAT = 30_000;
const GAP = 150_000; // a silence longer than this was a power cut, a shutdown or sleep, not a restart
let bell = null;
let pulse = null;
let lastBeat = 0;
let onDone = () => {};
let onCut = () => {};
export const setOnDone = (fn) => { onDone = fn; };
export const setOnCut = (fn) => { onCut = fn; };

const running = () => P.timerInfo().running || (read().active && !read().active.pausedAt);
function beat() {
  lastBeat = Date.now();
  try { fs.writeFileSync(ALIVE, String(lastBeat), { flush: true }); } catch { /* next time */ }
}
/** Keep the pulse going while a clock runs (called whenever one may have started). */
export function watch() {
  if (!running()) return;
  beat();
  if (pulse) return;
  pulse = setInterval(() => {
    if (!running()) { clearInterval(pulse); pulse = null; return; }
    if (Date.now() - lastBeat > GAP) cutOff(lastBeat); // the laptop was asleep
    beat();
  }, BEAT);
  pulse.unref();
}
/** Nobody was studying after `seen`: stop the study clock there, and hold a block that still had time left (the learner resumes or ends it). */
function cutOff(seen) {
  const s = read();
  const a = s.active;
  if (a && !a.pausedAt && elapsedMs(a, Math.max(seen, a.startedAt)) < a.minutes * 60000) {
    a.pausedAt = Math.max(seen, a.startedAt);
    writeJSON(FILE, s);
    clearTimeout(bell);
  }
  P.timer('stop', seen);
  onCut();
}

const isBreak = (a) => /^break$/i.test(a?.label || ''); // a break rings like a session, but nobody studied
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
  if (a && !a.pausedAt) bell = setTimeout(ring, Math.max(500, a.minutes * 60000 - elapsedMs(a)));
  watch();
}
function ring() {
  if (lastBeat && Date.now() - lastBeat > GAP) { cutOff(lastBeat); beat(); } // the time ran out while the laptop slept
  const a = read().active;
  if (a && !a.pausedAt) finish(true);
}
export function start({ minutes = 25, label = '' } = {}) {
  const m = Math.min(180, Math.max(1, Math.round(Number(minutes) || 25)));
  if (read().active) finish(false);
  const s = read();
  s.active = { startedAt: Date.now(), minutes: m, label: String(label || '').slice(0, 120), day: P.currentDay(), pausedAt: null, pausedMs: 0 };
  writeJSON(FILE, s);
  if (!isBreak(s.active)) P.timer('start');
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
  if (s.active?.pausedAt) { s.active.pausedMs += Date.now() - s.active.pausedAt; s.active.pausedAt = null; writeJSON(FILE, s); if (!isBreak(s.active)) P.timer('start'); arm(); }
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
  if (minutes >= 1 && !isBreak(a)) s.sessions.push({ date: programDate(new Date(a.startedAt)), startedAt: new Date(a.startedAt).toISOString(), minutes, planned: a.minutes, completed: !!completed, label: a.label, day: a.day });
  writeJSON(FILE, s);
  P.timer('stop');
  if (completed) onDone({ minutes, label: a.label });
  return status();
}
/** After a start: a block that ran out while Forge was restarting is closed, one that still has time goes on; after a long silence nothing is counted beyond the last sign of life. */
export function restore() {
  let seen = 0;
  try { seen = Number(fs.readFileSync(ALIVE, 'utf8')) || fs.statSync(ALIVE).mtimeMs; } catch { /* first start with this file */ }
  if (seen && running() && Date.now() - seen > GAP) cutOff(seen);
  const a = read().active;
  if (a && !a.pausedAt && elapsedMs(a) >= a.minutes * 60000) finish(true); else arm();
}
