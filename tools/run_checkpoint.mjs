#!/usr/bin/env node
// Run a checkpoint suite against a repo exactly the way Forge's Build page does.
//   node tools/run_checkpoint.mjs day-06 [repoPath] [--pytest|--vitest]
// Default repo: curriculum/reference (the reference solution).
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { runPytestSuite, runVitestSuite, checkpointsDir } from '../server/checks.js';
import { curriculumDir } from '../server/config.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const flags = process.argv.slice(2).filter((a) => a.startsWith('--'));
const suite = args[0];
if (!suite) { console.error('usage: node tools/run_checkpoint.mjs day-NN [repoPath] [--pytest|--vitest]'); process.exit(2); }
const repo = path.resolve(args[1] || path.join(curriculumDir(), 'reference'));
const dir = path.join(checkpointsDir(), suite);
const files = fs.existsSync(dir) ? fs.readdirSync(dir) : [];
const wantPy = !flags.includes('--vitest') && files.some((f) => /^test_.*\.py$/.test(f));
const wantJs = !flags.includes('--pytest') && files.some((f) => /\.test\.(t|j)sx?$/.test(f));
let failed = false;
if (wantPy) {
  const r = await runPytestSuite(suite, repo);
  console.log(`pytest ${suite}: ${r.ok ? 'PASS' : 'FAIL'} - ${r.summary}`);
  for (const t of r.tests.filter((x) => !x.ok)) console.log(`  x ${t.name}: ${t.message || ''}`);
  if (!r.ok && !r.tests.length) console.log(r.output);
  failed ||= !r.ok;
}
if (wantJs) {
  const r = await runVitestSuite(suite, repo);
  console.log(`vitest ${suite}: ${r.ok ? 'PASS' : 'FAIL'} - ${r.summary}`);
  for (const t of r.tests.filter((x) => !x.ok)) console.log(`  x ${t.name}: ${t.message || ''}`);
  if (!r.ok && !r.tests.length) console.log(r.output);
  failed ||= !r.ok;
}
if (!wantPy && !wantJs) { console.log(`no tests found in ${dir}`); failed = true; }
process.exit(failed ? 1 : 0);
