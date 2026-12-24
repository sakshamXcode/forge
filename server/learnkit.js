// Small learner tools: lesson notes, runnable lesson code, Fuel state and the background scenes in media/.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, statePath } from './config.js';
import { readJSON, writeJSON } from './store.js';
import { programDate } from './schedule.js';
import { runCode } from './runner.js';
import { touch, save } from './progress.js';

const NOTES = statePath('notes.json');
const FUEL = statePath('fuel.json');
const bad = (m) => Object.assign(new Error(m), { status: 400 });

export const notesFor = (day) => readJSON(NOTES, () => ({}))[String(day)] || {};
export function saveNote(day, lesson, text) {
  const id = String(lesson || '').slice(0, 80);
  if (!/^[\w.-]+$/.test(id)) throw bad('unknown lesson');
  const all = readJSON(NOTES, () => ({}));
  const d = (all[String(day)] ||= {});
  const t = String(text || '').slice(0, 20000);
  if (t.trim()) d[id] = { text: t, at: new Date().toISOString() }; else delete d[id];
  writeJSON(NOTES, all);
  return { saved: true, at: d[id]?.at || null };
}

/** Run a lesson snippet the learner may have edited (same sandbox and limits as the assessment code questions). */
export async function runSnippet({ lang, code }) {
  const l = { py: 'python', python: 'python', js: 'javascript', javascript: 'javascript' }[String(lang || '').toLowerCase()];
  if (!l) throw bad('only Python and JavaScript can run here');
  if (!String(code || '').trim()) throw bad('nothing to run');
  if (code.length > 20000) throw bad('that is too long to run here');
  const t0 = Date.now();
  const r = await runCode({ lang: l, code: String(code), tests: [], timeoutMs: 8000 });
  touch('practice'); save();
  return { ok: !r.compile_error && !r.error, stdout: String(r.stdout || '').slice(0, 12000), error: r.compile_error || r.error || null, ms: Date.now() - t0 };
}

export function fuelState() {
  const f = readJSON(FUEL, () => ({ auto: true, last: null, likes: [], seen: {} }));
  return { auto: f.auto !== false, likes: f.likes || [], seen: f.seen || {}, last: f.last || null, due: f.auto !== false && f.last !== programDate() };
}
export function setFuel({ auto, played, like, unlike, seen }) {
  const f = fuelState();
  const id = (x) => (typeof x === 'string' && /^[\w-]{1,60}$/.test(x) ? x : null);
  if (typeof auto === 'boolean') f.auto = auto;
  if (played) f.last = programDate();
  if (id(like) && !f.likes.includes(like)) f.likes.push(like);
  if (id(unlike)) f.likes = f.likes.filter((x) => x !== unlike);
  for (const s of (Array.isArray(seen) ? seen : []).slice(0, 60)) if (id(s)) f.seen[s] = programDate();
  writeJSON(FUEL, { auto: f.auto, last: f.last, likes: f.likes, seen: f.seen });
  return fuelState();
}

/** The media folder changes when a tool rebuilds it, not between two requests: look every 10 s at most. */
function everyFew(look, ms = 10_000) {
  let at = 0;
  let last;
  return () => { if (Date.now() - at > ms) { last = look(); at = Date.now(); } return last; };
}

/** The learner's own photos (media/photos.json + media/p, made by tools/media/portraits.py). Every entry whose file is missing is dropped. */
export const photos = everyFew(() => {
  let cfg = {};
  try { cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'media', 'photos.json'), 'utf8')); } catch { return {}; }
  const url = (p) => { const f = path.join(ROOT, 'media', 'p', path.basename(String(p?.file || ''))); return p?.file && fs.existsSync(f) ? { ...p, file: undefined, src: `/media/p/${path.basename(p.file)}?v=${Math.round(fs.statSync(f).mtimeMs)}` } : null; };
  const out = {};
  for (const [k, v] of Object.entries(cfg)) {
    if (Array.isArray(v)) out[k] = v.map(url).filter(Boolean);
    else if (v?.file) { const u = url(v); if (u) out[k] = u; } else out[k] = v;
  }
  return out;
});

/** Background scenes made by tools/media/scenes.py. Missing files simply mean the page uses its gradient. */
export const scenes = everyFew(() => {
  const out = {};
  for (const k of ['lake', 'stand', 'walk', 'cheers']) {
    const at = (ext) => { try { return Math.round(fs.statSync(path.join(ROOT, 'media', `${k}.${ext}`)).mtimeMs); } catch { return 0; } }; // each file has its own version: both are cached for good
    const v = at('mp4');
    if (v) out[k] = { src: `/media/${k}.mp4?v=${v}`, poster: `/media/${k}.jpg?v=${at('jpg')}` };
  }
  return out;
});
