// Code Map: scans the learner's project repo and returns files, symbols and the import graph, so the UI can show
// how the code fits together (and which files today's mission touches).
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { loadConfig } from './config.js';
import { getDay } from './curriculum.js';
import * as P from './progress.js';
import { venvDirs } from './venv.js';

const EXT = /\.(py|ts|tsx|js|jsx|mjs)$/;
const SKIP = /(^|\/)(node_modules|\.venv|venv|dist|build|\.next|__pycache__|coverage|src\/__forge__)\//;
const MAX_FILES = 700;
const MAX_BYTES = 400_000;

function listFiles(repo) {
  const r = spawnSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: repo, encoding: 'utf8', windowsHide: true, timeout: 20000 });
  if (r.status === 0) return r.stdout.split('\n').filter(Boolean).map((f) => f.replace(/\\/g, '/'));
  const out = [];
  const walk = (d, rel = '') => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = rel ? `${rel}/${e.name}` : e.name; if (e.isDirectory()) { if (!SKIP.test(`${p}/`) && !e.name.startsWith('.')) walk(path.join(d, e.name), p); } else out.push(p); } };
  walk(repo);
  return out;
}

function symbolsOf(src, kind) {
  const out = [];
  const add = (type, name, line) => { if (out.length < 60) out.push({ type, name, line }); };
  src.split('\n').forEach((l, i) => {
    let m;
    if (kind === 'py') {
      if ((m = l.match(/^(async\s+)?def\s+(\w+)\s*\(/))) add('function', m[2], i + 1);
      else if ((m = l.match(/^class\s+(\w+)/))) add('class', m[1], i + 1);
      else if ((m = l.match(/^\s+(async\s+)?def\s+(\w+)\s*\(/)) && !m[2].startsWith('__')) add('method', m[2], i + 1);
      else if ((m = l.match(/^@(app|router)\.(get|post|put|patch|delete)\(\s*["']([^"']+)/))) add('route', `${m[2].toUpperCase()} ${m[3]}`, i + 1);
    } else {
      if ((m = l.match(/^export\s+(default\s+)?(async\s+)?function\s*\*?\s*(\w+)?/))) add(m[1] ? 'default' : 'function', m[3] || 'default', i + 1);
      else if ((m = l.match(/^export\s+(const|let)\s+(\w+)/))) add('const', m[2], i + 1);
      else if ((m = l.match(/^export\s+(default\s+)?class\s+(\w+)/))) add('class', m[2], i + 1);
      else if ((m = l.match(/^export\s+(type|interface)\s+(\w+)/))) add('type', m[2], i + 1);
      else if ((m = l.match(/^(async\s+)?function\s+(\w+)/))) add('function', m[2], i + 1);
    }
  });
  return out;
}

export function scan() {
  const repo = loadConfig().repo;
  if (!repo || !fs.existsSync(repo)) return { repo, nodes: [], missing: true };
  const venvs = venvDirs(repo).map((d) => `${d}/`);
  const files = listFiles(repo).filter((f) => EXT.test(f) && !SKIP.test(f) && !venvs.some((v) => f.startsWith(v))).slice(0, MAX_FILES);
  const set = new Set(files);
  // python module index: every dotted suffix of a .py path ("backend.stackscout.text", "stackscout.text", ...)
  const pyIndex = new Map();
  for (const f of files.filter((x) => x.endsWith('.py'))) {
    const parts = f.replace(/\.py$/, '').replace(/\/__init__$/, '').split('/');
    for (let i = 0; i < parts.length; i++) { const k = parts.slice(i).join('.'); if (!pyIndex.has(k)) pyIndex.set(k, f); }
  }
  const resolveJs = (from, spec) => {
    if (!spec.startsWith('.')) return null;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(from), spec));
    for (const c of [base, ...['.ts', '.tsx', '.js', '.jsx', '.mjs'].map((e) => base + e), ...['ts', 'tsx', 'js', 'jsx'].map((e) => `${base}/index.${e}`)]) if (set.has(c)) return c;
    return null;
  };
  const resolvePy = (from, mod, names) => {
    if (mod.startsWith('.')) {
      const dots = mod.match(/^\.+/)[0].length;
      let dir = path.posix.dirname(from);
      for (let i = 1; i < dots; i++) dir = path.posix.dirname(dir);
      const rest = mod.slice(dots);
      const targets = rest ? [rest] : names;
      return targets.map((t) => { const p = `${dir}/${t.replace(/\./g, '/')}`; return set.has(`${p}.py`) ? `${p}.py` : set.has(`${p}/__init__.py`) ? `${p}/__init__.py` : null; });
    }
    const hits = [pyIndex.get(mod)];
    for (const n of names) hits.push(pyIndex.get(`${mod}.${n}`));
    return hits;
  };
  const mission = new Set();
  try {
    const d = getDay(P.currentDay());
    const text = `${d?.mission?.contracts_md || ''}\n${(d?.mission?.checks || []).flatMap((c) => c.paths || []).join('\n')}`;
    for (const m of text.matchAll(/[\w./-]+\.(?:py|tsx?|jsx?|mjs)/g)) for (const f of files) if (f.endsWith(m[0].replace(/^\.?\//, ''))) mission.add(f);
  } catch { /* no day */ }
  const nodes = files.map((f) => {
    let src = '';
    try { const st = fs.statSync(path.join(repo, f)); if (st.size <= MAX_BYTES) src = fs.readFileSync(path.join(repo, f), 'utf8'); } catch { /* unreadable */ }
    const kind = f.endsWith('.py') ? 'py' : 'ts';
    const imports = new Set();
    if (kind === 'py') {
      for (const m of src.matchAll(/^from\s+([.\w]+)\s+import\s+([^\n#]+)/gm)) {
        const names = m[2].replace(/[()]/g, '').split(',').map((x) => x.trim().split(/\s+as\s+/)[0]).filter(Boolean);
        for (const t of resolvePy(f, m[1], names)) if (t && t !== f) imports.add(t);
      }
      for (const m of src.matchAll(/^import\s+([\w.]+)/gm)) { const t = pyIndex.get(m[1]); if (t && t !== f) imports.add(t); }
    } else {
      for (const m of src.matchAll(/(?:import|export)\s[^'"]*?from\s*['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)|require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
        const t = resolveJs(f, m[1] || m[2] || m[3]);
        if (t && t !== f) imports.add(t);
      }
    }
    return {
      id: f, dir: path.posix.dirname(f), name: path.posix.basename(f), kind,
      test: /(^|\/)(tests?|__tests__)\/|(^|\/)test_|\.test\.|\.spec\./.test(f),
      lines: src ? src.split('\n').length : 0, symbols: symbolsOf(src, kind), imports: [...imports], mission: mission.has(f),
    };
  });
  const byId = new Map(nodes.map((n) => [n.id, n]));
  for (const n of nodes) n.importedBy = [];
  for (const n of nodes) for (const t of n.imports) byId.get(t)?.importedBy.push(n.id);
  return { repo, nodes, day: P.currentDay(), stats: { files: nodes.length, edges: nodes.reduce((a, n) => a + n.imports.length, 0), lines: nodes.reduce((a, n) => a + n.lines, 0) } };
}

export function fileContent(rel) {
  const repo = loadConfig().repo;
  const files = new Set(listFiles(repo));
  if (!files.has(rel)) throw Object.assign(new Error('not a file in the project repo'), { status: 404 });
  const s = fs.readFileSync(path.join(repo, rel), 'utf8');
  return { path: rel, content: s.length > 120_000 ? `${s.slice(0, 120_000)}\n… (truncated)` : s };
}
