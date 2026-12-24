// Syntax-check the inline <script type="module"> blocks of every page (node --check).
import fs from 'node:fs';
import { tmpDir } from '../tests/tmp.mjs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const dir = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1')), '..', 'public');
const tmp = tmpDir('forge-pages-');
let bad = 0;
for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.html'))) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  const code = [...src.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
  const out = path.join(tmp, f.replace('.html', '.mjs'));
  fs.writeFileSync(out, code);
  try { execFileSync(process.execPath, ['--check', out], { stdio: 'pipe' }); console.log(`ok   ${f}`); } catch (e) { bad++; console.log(`FAIL ${f}\n${e.stderr.toString().split('\n').slice(0, 6).join('\n')}`); }
}
try { execFileSync(process.execPath, ['--check', path.join(dir, 'app.js')], { stdio: 'pipe' }); console.log('ok   app.js'); } catch (e) { bad++; console.log(`FAIL app.js ${e.stderr}`); }
process.exit(bad ? 1 : 0);
