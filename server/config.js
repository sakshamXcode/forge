// Paths and user-editable configuration (state/config.json), merged over defaults.
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { readJSON, writeJSON, writeFileAtomic, deepMerge } from './store.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(HERE, '..');
export const STATE = process.env.FORGE_STATE_DIR ? path.resolve(process.env.FORGE_STATE_DIR) : path.join(ROOT, 'state');
export const CURRICULUM = path.join(ROOT, 'curriculum'); // bundled sample programme + shared AUTHORING.md / tools
export const PUBLIC = path.join(ROOT, 'public');
export const CONFIG_FILE = path.join(STATE, 'config.json');

export const DEFAULTS = {
  port: 8770,
  repo: path.join(os.homedir(), 'StackScout'),
  github: { owner: '', name: 'stackscout', autoSync: true },
  user: { name: 'there' }, // shown as "Good morning, <name>"
  schedule: {
    startDate: '2026-12-22',
    pace: 1, // plan days per active calendar day
    dayStartHour: 4, // a program day runs 04:00 -> 03:59 next morning
    restWeekdays: [], // 0 = Sunday ... 6 = Saturday
    pauses: [], // [{from:'2026-12-25', to:'2026-12-25', reason:'Christmas'}]
    times: {
      morning: '09:00', // brief: today's plan + yesterday's verdict
      evening: '20:30', // nudge if today's work has not started
      finalCall: '23:30', // warning if today's target is still open
      sync: '03:30', // auto commit + push StackScout before the day closes
      review: '04:20', // mentor (Claude) reviews the day that just closed (runs at the start of the next day)
      prepare: '05:00', // write missing lesson packs a few days ahead (usage-guarded)
    },
    // The day itself closes at dayStartHour of the next calendar day; the verdict is computed then.
    weeklyReportWeekday: 0, // Sunday, sent with the morning brief
  },
  notify: {
    quietHours: ['00:30', '08:00'], // Telegram messages arrive silently in this window
    toast: { enabled: true },
    telegram: { enabled: false, chatId: '', bot: '' }, // official Bot API; the token lives in state/secrets.json
  },
  assess: { cooldownMinutes: 10, warmupSize: 3 },
  contentgen: {
    enabled: true,
    lookahead: 8, // keep the next 8 days ready
    maxPerRun: 3, // at most 3 new days per run
    maxFiveHourUtilization: 0.6, // stop when the 5-hour window is 60% used
    maxSevenDayUtilization: 0.85,
    timeoutMinutes: 30,
    maxDailyCostUsd: 6, // API-key engine only: stop writing lessons after this much spend per day
    model: '',
  },
  programDir: 'curriculum', // active programme folder (generated programmes live in programs/<slug>)
  ai: {
    provider: 'claude-code', // 'claude-code' (uses your Claude subscription via the CLI) or 'anthropic-api' (API key)
    apiModel: 'claude-opus-5-5',
    effort: 'high',
  },
  mentor: {
    enabled: true,
    autoReview: true, // nightly review of the closed day
    autoPrepare: true, // generate missing content/tests ahead of time
    permissionMode: 'auto',
    maxFiveHourUtilization: 0.85, // stop starting AI turns here, before the plan spills into paid credits
    model: '', // '' = Claude Code default
    idleMinutes: 10,
    turnTimeoutMinutes: 25,
  },
};

let cache = null;
let cacheMtime = 0;

export function loadConfig() {
  let mtime = 0;
  try { mtime = fs.statSync(CONFIG_FILE).mtimeMs; } catch (e) { if (e.code !== 'ENOENT') { if (cache) return cache; throw e; } }
  if (cache && mtime === cacheMtime) return cache;
  const stored = readJSON(CONFIG_FILE, {});
  cache = deepMerge(DEFAULTS, stored);
  cacheMtime = mtime;
  if (!mtime) saveConfig(cache);
  return cache;
}

export function saveConfig(cfg) {
  writeJSON(CONFIG_FILE, cfg);
  cache = cfg;
  try { cacheMtime = fs.statSync(CONFIG_FILE).mtimeMs; } catch { cacheMtime = 0; }
}

/** Move secrets that older versions kept in config.json into state/secrets.json. */
export function migrateSecrets() {
  const cfg = loadConfig();
  const tok = cfg.notify?.telegram?.token;
  if (tok) {
    writeSecrets({ telegramToken: tok });
    delete cfg.notify.telegram.token;
    saveConfig(cfg);
    return true;
  }
  return false;
}

/** Config as the browser / AI may see it: never any secret. */
export function publicConfig() {
  const cfg = structuredClone(loadConfig());
  if (cfg.notify?.telegram) { delete cfg.notify.telegram.token; cfg.notify.telegram.tokenSaved = !!readSecrets().telegramToken; }
  return cfg;
}

export function patchConfig(patch) {
  const next = deepMerge(loadConfig(), patch);
  saveConfig(next);
  return next;
}

export const statePath = (...p) => path.join(STATE, ...p);

/** Folder of the active programme (roadmap, days, checkpoints, overrides). */
export function curriculumDir() {
  return path.resolve(ROOT, loadConfig().programDir || 'curriculum');
}

/** Local secrets (API keys, tokens) - state/secrets.json, never committed, never copied (no .bak, not in the daily backups). */
export function readSecrets() {
  try { return JSON.parse(fs.readFileSync(statePath('secrets.json'), 'utf8')) || {}; } catch { return {}; }
}
export function writeSecrets(patch) {
  const next = { ...readSecrets(), ...patch };
  for (const k of Object.keys(next)) if (next[k] === null || next[k] === '') delete next[k];
  writeFileAtomic(statePath('secrets.json'), `${JSON.stringify(next, null, 2)}\n`, { mode: 0o600 });
  return next;
}
