// Writes missing day packs ahead of the learner with headless Claude Code runs (one day per run),
// separate from the mentor chat. Guarded so it never pushes the Claude plan into paid overage.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, curriculumDir, statePath, loadConfig } from './config.js';
import { hasDayFile, roadmap, roadmapDay, validateDayFile, totalDays } from './curriculum.js';
import { mentor } from './ai/mentor.js';
import * as ai from './ai/index.js';
import * as P from './progress.js';
import { appendJSONL, readJSONL } from './store.js';
import { log } from './log.js';

const LOG = statePath('logs', 'contentgen.jsonl');
let running = null;
let lastUsage = null;

export const status = () => ({ running, lastUsage, recent: readJSONL(LOG, 20).reverse() });

/** True if the plan has headroom: below the configured 5-hour utilisation and not on overage. */
export function usageOk() {
  const cfg = loadConfig().contentgen;
  if (ai.provider() === 'anthropic-api') return spentToday() < (cfg.maxDailyCostUsd ?? 6);
  const u = lastUsage || mentor.usage;
  if (!u) return true;
  const w = u.unifiedWindows || {};
  const fiveH = w.five_hour;
  const fresh = fiveH?.resetsAt && fiveH.resetsAt * 1000 > Date.now();
  if (u.isUsingOverage && fresh) return false;
  if (fresh && (fiveH.utilization || 0) >= cfg.maxFiveHourUtilization) return false;
  if ((w.seven_day?.utilization || 0) >= cfg.maxSevenDayUtilization) return false;
  return true;
}

function missingAhead() {
  const cfg = loadConfig().contentgen;
  const cur = P.currentDay();
  const out = [];
  for (let n = cur; n <= Math.min(totalDays(), cur + cfg.lookahead) && out.length < cfg.maxPerRun; n++) {
    if (!hasDayFile(n)) out.push(n);
  }
  return out;
}

function promptFor(n) {
  const rm = roadmapDay(n);
  const nn = String(n).padStart(2, '0');
  const pd = (loadConfig().programDir || 'curriculum').replace(/\\/g, '/'); // active programme folder (relative)
  const name = roadmap()?.program?.name || 'Forge';
  const suite = path.join(curriculumDir(), 'checkpoints', `day-${nn}`);
  const files = fs.existsSync(suite) ? fs.readdirSync(suite) : [];
  const hasPy = files.some((f) => /^test_.*\.py$/.test(f));
  const hasTs = files.some((f) => /\.test\.tsx?$/.test(f));
  const neighbours = [n - 2, n - 1, n + 1].filter((k) => k >= 1 && k <= totalDays() && hasDayFile(k)).map((k) => `${pd}/days/day-${String(k).padStart(2, '0')}.json`);
  return [
    `Write the ${name} day pack for day ${n} ("${rm.title}"). The active programme lives in ${pd}/.`,
    'Read state/profile.md (the learner) and curriculum/AUTHORING.md first and follow it exactly (format, quality bar, modern stack, validation).',
    `Then read ${pd}/roadmap.json (day ${n} and the days around it), curriculum/src/day_01.py (the gold-standard example, from the bundled sample programme), server/schema.js and curriculum/video_bank.json.`,
    neighbours.length ? `For continuity, skim these existing neighbouring days: ${neighbours.join(', ')}.` : '',
    hasPy || hasTs ? `Forge checkpoint tests already exist in ${pd}/checkpoints/day-${nn}/ (${files.join(', ')}). Read them: the mission contract must match them exactly, and the mission checks must include ${[hasPy && `{"type":"pytest","suite":"day-${nn}"}`, hasTs && `{"type":"vitest","suite":"day-${nn}"}`].filter(Boolean).join(' and ')}.` : 'There are no Forge checkpoint tests for this day: use files/command/grep/git/mentor/manual checks as AUTHORING.md describes.',
    `Create ${pd}/src/day_${nn}.py (it imports ${pd}/src/_build.py), run it with python, then run: node tools/validate.mjs --days ${n}-${n} and node tools/verify_links.mjs --days ${n}-${n} --fix. Fix every ERROR and rerun until clean.`,
    'Only write files for this day. Do not edit roadmap.json, server/, tools/, public/ or other days. Do not spawn subagents.',
    'Finish with one line: DONE day N or FAILED day N: <reason>.',
  ].filter(Boolean).join('\n');
}

async function runOne(n) {
  try {
    const r = await ai.runTask({ prompt: promptFor(n), timeoutMinutes: loadConfig().contentgen.timeoutMinutes });
    if (ai.planUsage()) lastUsage = ai.planUsage();
    return { ok: true, cost: r.cost, text: String(r.text || '').slice(-300) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

/** API spend by this job today (only relevant for the API-key engine). */
function spentToday() {
  const today = new Date().toISOString().slice(0, 10);
  return readJSONL(LOG, 200).filter((e) => e.at?.startsWith(today)).reduce((a, e) => a + (e.cost || 0), 0);
}

/** Generate up to contentgen.maxPerRun missing days within the lookahead window. */
/** Write and validate one day pack (used by the nightly job and by onboarding). */
export async function writeDay(n, reason = 'manual') {
  running = { day: n, startedAt: new Date().toISOString(), reason };
  log('contentgen', `writing day ${n} (${reason})`);
  try {
    const r = await runOne(n);
    const v = hasDayFile(n) ? validateDayFile(n) : { errors: ['no day file written'] };
    const entry = { at: new Date().toISOString(), day: n, ok: r.ok && v.errors.length === 0, errors: v.errors.slice(0, 5), cost: r.cost, note: r.text || r.error };
    const file = path.join(curriculumDir(), 'days', `day-${String(n).padStart(2, '0')}.json`);
    if (!entry.ok && fs.existsSync(file)) {
      // never serve a broken pack: move it aside, the roadmap outline is used until a retry succeeds
      const nn = String(n).padStart(2, '0');
      const rej = path.join(curriculumDir(), 'days', '_rejected');
      fs.mkdirSync(rej, { recursive: true });
      fs.renameSync(file, path.join(rej, `day-${nn}-${Date.now()}.json`));
    }
    appendJSONL(LOG, entry);
    log('contentgen', `day ${n}: ${entry.ok ? 'ok' : 'FAILED'} ${entry.errors.join('; ')}`);
    return entry;
  } finally {
    running = null;
  }
}

export async function prepareAhead(reason = 'nightly') {
  const cfg = loadConfig();
  if (!cfg.contentgen.enabled || process.env.FORGE_NO_CONTENTGEN) return { skipped: 'disabled' };
  if (running) return { skipped: `already running (day ${running.day})` };
  const todo = missingAhead();
  if (!todo.length) return { skipped: 'nothing missing ahead' };
  const done = [];
  for (const n of todo) {
    if (!usageOk()) {
      log('contentgen', `stopping before day ${n}: Claude plan usage is high or on overage`);
      done.push({ day: n, skipped: 'usage guard' });
      break;
    }
    const entry = await writeDay(n, reason);
    done.push(entry);
    if (!entry.ok) break;
  }
  return { done };
}
