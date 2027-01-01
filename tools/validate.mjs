#!/usr/bin/env node
// Validate curriculum day files.
//   node tools/validate.mjs                 -> all day files present
//   node tools/validate.mjs --days 2-14     -> a range
//   node tools/validate.mjs --no-run        -> skip executing code questions
// Exit code 1 when any error is found.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateDay } from '../server/schema.js';
import { runCode } from '../server/runner.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
import { curriculumDir } from '../server/config.js';
const CUR = process.env.FORGE_PROGRAM_DIR ? path.resolve(process.env.FORGE_PROGRAM_DIR) : curriculumDir();
const args = process.argv.slice(2);
const noRun = args.includes('--no-run');
let range = null;
const di = args.indexOf('--days');
if (di !== -1 && args[di + 1]) {
  const [a, b] = args[di + 1].split('-').map(Number);
  range = [a, b || a];
}

const roadmap = JSON.parse(fs.readFileSync(path.join(CUR, 'roadmap.json'), 'utf8'));
const byDay = new Map(roadmap.days.map((d) => [d.day, d]));
const dayOf = (f) => Number(f.match(/\d+/)[0]);
const files = fs.readdirSync(path.join(CUR, 'days')).filter((f) => /^day-\d{2,3}\.json$/.test(f)).sort((a, b) => dayOf(a) - dayOf(b));

let errCount = 0;
let warnCount = 0;
const seenIds = new Map();
const missing = [];

for (let n = 1; n <= roadmap.days.length; n++) {
  if (range && (n < range[0] || n > range[1])) continue;
  if (!files.includes(`day-${String(n).padStart(2, '0')}.json`)) missing.push(n);
}

for (const f of files) {
  const n = dayOf(f);
  if (range && (n < range[0] || n > range[1])) continue;
  const fp = path.join(CUR, 'days', f);
  let d;
  try {
    d = JSON.parse(fs.readFileSync(fp, 'utf8'));
  } catch (e) {
    console.log(`\n${f}\n  ERROR invalid JSON: ${e.message}`);
    errCount++;
    continue;
  }
  const rm = byDay.get(n);
  const { errors, warnings } = validateDay(d, rm);

  // global unique question ids
  for (const r of d.assessment?.rounds || []) {
    for (const q of r.questions || []) {
      if (!q.id) continue;
      if (seenIds.has(q.id)) errors.push(`question id "${q.id}" also used in ${seenIds.get(q.id)}`);
      else seenIds.set(q.id, f);
      if (!q.id.startsWith(`d${String(n).padStart(2, '0')}-`)) warnings.push(`question id "${q.id}" should start with d${String(n).padStart(2, '0')}-`);
    }
  }
  // checkpoint suites referenced must exist
  for (const c of d.mission?.checks || []) {
    if ((c.type === 'pytest' || c.type === 'vitest') && c.suite) {
      const dir = path.join(CUR, 'checkpoints', c.suite);
      if (!fs.existsSync(dir) || fs.readdirSync(dir).length === 0) errors.push(`checkpoint suite ${c.suite} referenced by ${c.id} not found in curriculum/checkpoints/`);
    }
  }
  // lessons should line up with the roadmap tracks (soft)
  if (rm && Array.isArray(d.lessons)) {
    const want = Object.values(rm.tracks).map((t) => t.title.toLowerCase());
    for (const l of d.lessons) {
      if (l.title && !want.some((w) => similar(w, l.title.toLowerCase()))) warnings.push(`lesson "${l.title}" does not resemble any roadmap track title`);
    }
  }
  // execute code questions
  if (!noRun) {
    for (const r of d.assessment?.rounds || []) {
      for (const q of r.questions || []) {
        if (q.type !== 'code' || !q.solution || !Array.isArray(q.tests)) continue;
        const sol = await runCode({ lang: q.lang, code: q.solution, tests: q.tests });
        if (!sol.allPassed) {
          const bad = sol.compile_error || sol.tests.filter((t) => !t.ok).map((t) => `${t.name}: ${t.error}`).join('; ');
          errors.push(`code question ${q.id}: reference solution fails -> ${bad}`);
        }
        const st = await runCode({ lang: q.lang, code: q.starter || '', tests: q.tests });
        if (st.allPassed) errors.push(`code question ${q.id}: the starter code already passes all tests`);
      }
    }
  }
  if (errors.length || warnings.length) {
    console.log(`\n${f}`);
    for (const e of errors) console.log(`  ERROR ${e}`);
    for (const w of warnings) console.log(`  warn  ${w}`);
  }
  errCount += errors.length;
  warnCount += warnings.length;
}

console.log(`\nChecked ${files.filter((f) => !range || (dayOf(f) >= range[0] && dayOf(f) <= range[1])).length} day file(s): ${errCount} error(s), ${warnCount} warning(s).`);
if (missing.length) console.log(`Missing day files: ${compress(missing)}`);
process.exit(errCount ? 1 : 0);

function similar(a, b) {
  const words = (s) => new Set(s.replace(/[^a-z0-9+#. ]/g, ' ').split(/\s+/).filter((w) => w.length > 2));
  const A = words(a);
  const B = words(b);
  let hit = 0;
  for (const w of A) if (B.has(w)) hit++;
  return hit >= Math.min(2, A.size) || a.includes(b) || b.includes(a);
}
function compress(nums) {
  const out = [];
  let s = nums[0];
  let p = nums[0];
  for (let i = 1; i <= nums.length; i++) {
    if (nums[i] === p + 1) { p = nums[i]; continue; }
    out.push(s === p ? `${s}` : `${s}-${p}`);
    s = nums[i];
    p = nums[i];
  }
  return out.join(', ');
}
