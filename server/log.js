// Append-only event log (state/logs/forge.log) + in-memory ring buffer for the Admin page.
import fs from 'node:fs';
import { statePath } from './config.js';

const FILE = statePath('logs', 'forge.log');
const ring = [];

/** Keys and tokens never reach a log or an error message, wherever the text came from. */
export const scrub = (s) => String(s)
  .replace(/\bbot\d{6,}:[\w-]{20,}|\b\d{6,}:[\w-]{30,}/g, '[telegram token]')
  .replace(/\bsk-ant-[\w-]{10,}/g, '[api key]')
  .replace(/\b(?:gh[pousr]_\w{20,}|github_pat_\w{20,})/g, '[github token]')
  .replace(/(authorization:\s*(?:basic|bearer|token)\s+)\S+/gi, '$1[hidden]')
  .replace(/(https?:\/\/)[^\s/@]+@/g, '$1');

export function log(area, message) {
  const line = `${new Date().toISOString()} [${area}] ${scrub(message)}`;
  ring.push(line);
  if (ring.length > 400) ring.shift();
  try {
    fs.mkdirSync(statePath('logs'), { recursive: true });
    const st = fs.existsSync(FILE) ? fs.statSync(FILE) : null;
    if (st && st.size > 5_000_000) fs.renameSync(FILE, `${FILE}.1`);
    fs.appendFileSync(FILE, line + '\n');
  } catch { /* logging must never crash the server */ }
  if (process.env.FORGE_DEBUG) console.log(line);
}

export const recent = (n = 200) => ring.slice(-n);
