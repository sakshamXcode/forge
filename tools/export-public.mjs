#!/usr/bin/env node
// Build a clean, shareable copy of Forge (no personal data) in another folder.
//   node tools/export-public.mjs [destFolder] [--with-reference]
// - copies only files git tracks (state/, node_modules etc. are never included)
// - replaces local paths and the learner's name with placeholders
// - leaves out day packs built from the learner's resume, or linking to their own stories (they are regenerated from state/profile.md)
// - leaves out every lesson that is not part of the sample programme (tools/public-files.mjs): new lessons stay on this computer
// - leaves out curriculum/overrides (follow-ups written from the learner's own mistakes)
// - leaves out curriculum/reference (solutions) unless --with-reference
// - swaps the learner's own facts for neutral examples ("subs") and leaves out a lesson that still has one afterwards ("facts")
// - fails if any personal marker survives
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { staysHere } from './public-files.mjs';

const FORGE = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const srcIdx = args.indexOf('--src');
// --src <dir>: export from another checkout (e.g. a git worktree of an older commit); markers always come from this Forge
const ROOT = srcIdx >= 0 ? path.resolve(args[srcIdx + 1]) : FORGE;
if (srcIdx >= 0) args.splice(srcIdx, 2);
const DEST = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(FORGE, '..', 'forge-public'));
const WITH_REF = args.includes('--with-reference');

// Personal markers live in state/export-markers.json (local only) so this tool contains nothing personal.
const MK = JSON.parse(fs.readFileSync(path.join(FORGE, 'state', 'export-markers.json'), 'utf8'));
const esc = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const PERSONAL_DAY = new RegExp(`${MK.personalDay}|\\]\\(/(?:resume|interview)\\?`, 'i'); // a lesson that links to the learner's own story is about their own work
const SUBS = MK.subs.map(([from, to]) => [new RegExp(esc(from), 'g'), to]);
const neutral = (s) => SUBS.reduce((t, [re, rep]) => t.replace(re, () => rep), s);
const FACTS = MK.facts ? new RegExp(MK.facts, 'i') : null;
const GATE = new RegExp(MK.facts ? `${MK.gate}|${MK.facts}` : MK.gate, 'i');
const GATE_EXEMPT = new Set(['LICENSE', 'README.md']);
const TEXT = /\.(js|mjs|json|md|py|pyw|ps1|html|css|txt|tsx?|toml|cfg|ini|gitignore)$|^\.gitignore$/i;

const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' })
  .split('\n').filter(Boolean).map((f) => f.replace(/\\/g, '/'));

const skipped = [];
const personalDays = new Set();
for (const f of files) {
  const m = f.match(/^curriculum\/(?:days\/day-|src\/day_)(\d{2,3})\.(json|py)$/);
  if (!m || staysHere(f)) continue;
  const s = fs.readFileSync(path.join(ROOT, f), 'utf8');
  if (PERSONAL_DAY.test(s) || FACTS?.test(neutral(s))) personalDays.add(m[1]);
}

// clear the destination but keep its git history and installed packages
fs.mkdirSync(DEST, { recursive: true });
for (const e of fs.readdirSync(DEST)) if (e !== '.git' && e !== 'node_modules') fs.rmSync(path.join(DEST, e), { recursive: true, force: true });
let copied = 0;
for (const f of files) {
  if (f === 'README.md' || f === 'README.public.md') continue;
  if (staysHere(f, { withReference: WITH_REF })) { skipped.push(f); continue; }
  const day = f.match(/^curriculum\/(?:days\/day-|src\/day_)(\d{2,3})\./);
  if (day && personalDays.has(day[1])) { skipped.push(f); continue; }
  const src = path.join(ROOT, f);
  if (!fs.existsSync(src)) continue;
  const out = path.join(DEST, f);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  if (TEXT.test(path.basename(f))) {
    fs.writeFileSync(out, neutral(fs.readFileSync(src, 'utf8')));
  } else {
    fs.copyFileSync(src, out);
  }
  copied++;
}
if (fs.existsSync(path.join(ROOT, 'README.public.md'))) fs.copyFileSync(path.join(ROOT, 'README.public.md'), path.join(DEST, 'README.md'));

// gate: no personal markers anywhere except the author credit in README/LICENSE
const hits = [];
const walk = (d) => {
  for (const e of fs.readdirSync(d, { withFileTypes: true })) {
    const p = path.join(d, e.name);
    if (e.isDirectory()) { if (e.name !== '.git' && e.name !== 'node_modules') walk(p); continue; }
    const rel = path.relative(DEST, p).replace(/\\/g, '/');
    if (GATE_EXEMPT.has(rel) || !TEXT.test(e.name)) continue;
    const s = fs.readFileSync(p, 'utf8');
    const m = s.match(GATE);
    if (m) hits.push(`${rel}: "${s.slice(Math.max(0, m.index - 40), m.index + 40).replace(/\s+/g, ' ')}"`);
  }
};
walk(DEST);
if (hits.length) {
  console.error(`PERSONAL DATA FOUND - export is NOT safe to publish:\n  ${hits.slice(0, 20).join('\n  ')}`);
  process.exit(1);
}
console.log(`Exported ${copied + 1} files to ${DEST}`);
const own = [...new Set(skipped.map((f) => f.match(/^curriculum\/days\/day-(\d+)\./)?.[1]).filter((d) => d && !personalDays.has(d)))].sort();
console.log(`Left out ${skipped.length} files: ${own.length ? `lessons that are not in the sample: days ${own.join(', ')}; ` : ''}${personalDays.size ? `resume-based days ${[...personalDays].join(', ')}; ` : ''}${WITH_REF ? '' : 'reference solutions'}`);
console.log('Personal-data check: clean');
