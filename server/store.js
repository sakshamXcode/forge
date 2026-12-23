// Tiny JSON persistence helpers with atomic writes (Windows-safe retries).
import fs from 'node:fs';
import path from 'node:path';

/** Read JSON. A damaged file (power cut while saving) is put aside and the previous good copy is used instead of starting empty. */
export function readJSON(file, fallback) {
  const empty = () => (typeof fallback === 'function' ? fallback() : structuredClone(fallback));
  let raw;
  try { raw = fs.readFileSync(file, 'utf8'); } catch { return empty(); } // no file: a fresh start is right
  try { return JSON.parse(raw); } catch { /* damaged: fall through */ }
  try {
    const good = JSON.parse(fs.readFileSync(`${file}.bak`, 'utf8'));
    fs.copyFileSync(file, `${file}.damaged`);
    fs.copyFileSync(`${file}.bak`, file);
    console.error(`[store] ${path.basename(file)} was damaged; restored the previous copy`);
    return good;
  } catch { return empty(); }
}

/** Write to a temporary file, force it onto the disk, keep the old version as .bak, then swap it in. */
export function writeJSON(file, data) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = `${JSON.stringify(data, null, 2)}\n`;
  const tmp = `${file}.${process.pid}.tmp`;
  const fd = fs.openSync(tmp, 'w');
  try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
  try { if (fs.statSync(file).size > 2) fs.copyFileSync(file, `${file}.bak`); } catch { /* first save */ }
  for (let i = 0; i < 8; i++) {
    try {
      fs.renameSync(tmp, file);
      return;
    } catch {
      if (i === 7) { // last resort: direct write
        fs.writeFileSync(file, text);
        try { fs.unlinkSync(tmp); } catch { /* ignore */ }
        return;
      }
      const until = Date.now() + 25 * (i + 1);
      while (Date.now() < until) { /* brief spin: Windows may hold the file */ }
    }
  }
}

/** One copy of the learner's records per day in state/backups (keys and tokens are never copied). Keeps the last 14. */
export function backupState(dir, stamp) {
  const to = path.join(dir, 'backups', stamp);
  if (fs.existsSync(to)) return false;
  fs.mkdirSync(to, { recursive: true });
  for (const f of fs.readdirSync(dir)) if (/\.json$/.test(f) && f !== 'secrets.json') { try { JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); fs.copyFileSync(path.join(dir, f), path.join(to, f)); } catch { /* never back up a damaged file */ } }
  const old = fs.readdirSync(path.join(dir, 'backups')).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().slice(0, -14);
  for (const d of old) fs.rmSync(path.join(dir, 'backups', d), { recursive: true, force: true });
  return true;
}

export function appendJSONL(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.appendFileSync(file, JSON.stringify(obj) + '\n');
}

export function readJSONL(file, limit = 500) {
  try {
    const lines = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    return lines.slice(-limit).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);
  } catch {
    return [];
  }
}

export function deepMerge(base, patch) {
  if (Array.isArray(base) || Array.isArray(patch) || typeof base !== 'object' || typeof patch !== 'object' || !base || !patch) {
    return patch === undefined ? base : patch;
  }
  const out = { ...base };
  for (const [k, v] of Object.entries(patch)) out[k] = k in base ? deepMerge(base[k], v) : v;
  return out;
}
