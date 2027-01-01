// State on disk. Rules: a save is written to a temporary file, forced onto the disk and swapped in with one rename, the previous
// version stays as .bak, and one copy a day goes to state/backups. A damaged file is never read as "empty": the newest good copy
// comes back and the event is reported (onIncident), because this PC loses power without warning.
import fs from 'node:fs';
import path from 'node:path';

const pause = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const missing = (e) => e.code === 'ENOENT' || e.code === 'ENOTDIR';
const known = new Map(); // file -> "mtime:size" of our own last save, so the next save can trust it without reading it back

/** The text of a file, or null when it does not exist. A file that exists but cannot be read right now throws: "locked" is not "empty". */
function readText(file) {
  for (let i = 0; ; i++) {
    try { return fs.readFileSync(file, 'utf8'); } catch (e) {
      if (missing(e)) return null;
      if (i >= 5 || !['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw e;
      pause(30 * (i + 1)); // virus scanner or indexer
    }
  }
}
/** Parsed JSON, or undefined for anything a power cut leaves behind (empty, cut short, zero bytes). */
function parse(text) {
  if (!text) return undefined;
  try { return JSON.parse(text) ?? undefined; } catch { return undefined; }
}

export const incidents = []; // damaged files found since Forge started: {file, at, from} (from: which copy came back, null = none)
let tell = () => {};
/** Also told about what was found before this call (the settings are read first). */
export const onIncident = (fn) => { tell = fn; incidents.forEach(fn); };
function report(file, from) {
  const x = { file: path.basename(file), at: new Date().toISOString(), from };
  incidents.push(x);
  console.error(`[store] ${x.file} was damaged; ${from ? `restored ${from}` : 'no good copy was found, starting fresh (the damaged file is kept)'}`);
  try { tell(x); } catch { /* reporting must never break reading */ }
}

/** Every copy we could fall back to, best first: the previous save, then the daily backups, newest first. */
function* copies(file) {
  yield [`${file}.bak`, 'the previous save'];
  const root = path.join(path.dirname(file), 'backups');
  let days = [];
  try { days = fs.readdirSync(root).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse(); } catch { /* no backups here */ }
  for (const d of days) yield [path.join(root, d, path.basename(file)), `the backup of ${d}`];
}

const seen = new Map(); // file -> {key, data}: small files are read once per change, not once per request
export function readJSON(file, fallback) {
  const empty = () => (typeof fallback === 'function' ? fallback() : structuredClone(fallback));
  let key = '';
  try { const st = fs.statSync(file); key = `${st.mtimeMs}:${st.size}`; } catch { /* readText decides */ }
  if (key && seen.get(file)?.key === key) return structuredClone(seen.get(file).data);
  const text = readText(file);
  if (text === null) return empty(); // no file: a fresh start is right
  let data = parse(text);
  if (data !== undefined) {
    if (key && text.length < 300_000) seen.set(file, { key, data: structuredClone(data) }); else seen.delete(file);
    return data;
  }
  pause(60); // someone may be saving it in place this very moment
  data = parse(readText(file));
  if (data !== undefined) return data;
  for (const [copy, name] of copies(file)) {
    let good;
    try { good = parse(readText(copy)); } catch { continue; }
    if (good === undefined) continue;
    try { fs.copyFileSync(file, `${file}.damaged`); } catch { /* only for curiosity */ }
    writeFileAtomic(file, `${JSON.stringify(good, null, 2)}\n`);
    report(file, name);
    return good;
  }
  try { fs.renameSync(file, `${file}.damaged-${Date.now()}`); } catch { /* keep going */ }
  report(file, null);
  return empty();
}

/** Put `text` in `file` so that after a power cut the file holds either the old or the new version, never a mix. */
export function writeFileAtomic(file, text, { mode } = {}) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w', mode);
  try { fs.writeFileSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  for (let i = 0; i < 8; i++) {
    try { fs.renameSync(tmp, file); return; } catch { pause(25 * (i + 1)); } // Windows may hold the file for a moment
  }
  // last resort: another program holds the file open. Write into it, after making sure .bak is not the same data on disk.
  try { fs.copyFileSync(`${file}.bak`, `${file}.bak.tmp`); fs.renameSync(`${file}.bak.tmp`, `${file}.bak`); } catch { /* no .bak */ }
  fs.writeFileSync(file, text, { flush: true });
  fs.rmSync(tmp, { force: true });
}

/** Turn the current file into .bak: a second name for data that is already safely on the disk. A damaged file never replaces a good .bak. */
function keepPrevious(file) {
  let st;
  try { st = fs.statSync(file); } catch { return; } // first save
  if (known.get(file) !== `${st.mtimeMs}:${st.size}` && parse(readText(file)) === undefined) return;
  const next = `${file}.bak.tmp`;
  try {
    fs.rmSync(next, { force: true });
    try { fs.linkSync(file, next); } catch { fs.writeFileSync(next, fs.readFileSync(file), { flush: true }); } // no hard links on FAT/exFAT
    fs.renameSync(next, `${file}.bak`);
  } catch { /* the save itself matters more */ }
}

export function writeJSON(file, data) {
  const text = `${JSON.stringify(data, null, 2)}\n`; // first: an error here must not touch the disk
  keepPrevious(file);
  writeFileAtomic(file, text);
  seen.delete(file); // Windows stamps files in steps of 15 ms: two quick saves of the same size would look like one, and the older one would be read
  try { const st = fs.statSync(file); known.set(file, `${st.mtimeMs}:${st.size}`); } catch { known.delete(file); }
}

/** Remove temporary files of saves that a power cut interrupted. Only call it while no other Forge uses this folder. */
export function sweepTemp(dir) {
  for (const d of ['.', 'chat', 'daily', 'reviews']) {
    let names = [];
    try { names = fs.readdirSync(path.join(dir, d)); } catch { continue; }
    for (const f of names) if (/\.(\d+|bak)\.tmp$/.test(f)) fs.rmSync(path.join(dir, d, f), { force: true });
  }
}

/**
 * One copy of the learner's records per day in state/backups (keys and tokens are never copied), the last 14 days.
 * Called every hour: it fills in whatever is missing or damaged in today's copy. refresh: copy everything again (end of the day).
 */
export function backupState(dir, stamp, { refresh = false } = {}) {
  const to = path.join(dir, 'backups', stamp);
  const good = (f, text) => (f.endsWith('.json') ? parse(text) !== undefined : !!text && !text.includes('\0'));
  let copied = false;
  for (const f of fs.readdirSync(dir)) {
    if (f === 'secrets.json' || !(f.endsWith('.json') || f === 'profile.md')) continue;
    try {
      if (!refresh && good(f, readText(path.join(to, f)))) continue;
      const text = readText(path.join(dir, f));
      if (!good(f, text)) continue; // never back up a damaged file
      writeFileAtomic(path.join(to, f), text);
      copied = true;
    } catch { /* the other files still get their copy */ }
  }
  const root = path.join(dir, 'backups');
  if (copied) for (const d of fs.readdirSync(root).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)).sort().slice(0, -14)) fs.rmSync(path.join(root, d), { recursive: true, force: true });
  return copied;
}

const whole = new Set(); // logs whose last line is known to be complete
/** Add one line, on the disk before returning. If a power cut left half a line at the end, the new entry starts on its own line. */
export function appendJSONL(file, obj) {
  let line = `${JSON.stringify(obj)}\n`;
  if (!whole.has(file)) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    try {
      const fd = fs.openSync(file, 'r');
      try { const { size } = fs.fstatSync(fd); const b = Buffer.alloc(1); if (size && fs.readSync(fd, b, 0, 1, size - 1) && b[0] !== 10) line = `\n${line}`; } finally { fs.closeSync(fd); }
    } catch { /* new log */ }
  }
  fs.appendFileSync(file, line, { flush: true });
  whole.add(file);
}

/** The last `limit` entries, reading only the end of the file (the chat log grows for months). Broken lines are skipped. */
export function readJSONL(file, limit = 500) {
  let fd;
  try { fd = fs.openSync(file, 'r'); } catch { return []; }
  try {
    let pos = fs.fstatSync(fd).size;
    let lines = 0;
    const parts = [];
    while (pos > 0 && lines <= limit) {
      const b = Buffer.alloc(Math.min(262144, pos));
      pos -= b.length;
      fs.readSync(fd, b, 0, b.length, pos);
      for (const x of b) if (x === 10) lines++;
      parts.unshift(b);
    }
    const rows = Buffer.concat(parts).toString('utf8').split('\n');
    if (pos > 0) rows.shift(); // the first line is probably cut
    return rows.filter(Boolean).slice(-limit).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch { return []; } finally { fs.closeSync(fd); }
}

export function deepMerge(base, patch) {
  if (Array.isArray(base) || Array.isArray(patch) || typeof base !== 'object' || typeof patch !== 'object' || !base || !patch) {
    return patch === undefined ? base : patch;
  }
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = k in base ? deepMerge(base[k], v) : v;
  return out;
}
