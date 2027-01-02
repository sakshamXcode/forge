// What VS Code knows about Python, in Forge's editor: mistakes underlined while typing, names completed, explanations under the pointer.
// The work is done by Pyright, the free language server behind VS Code's Python support, started on the first Python file and ended when
// nobody has used it for a while. It reads the project with the project's own Python environment and never changes a file.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { repoRoot } from './repo.js';
import { venvPython, venvDirs } from './venv.js';
import { track, killTree, whenGone } from './proc.js';
import { log } from './log.js';

const IDLE = 15 * 60000;
const bad = (m, status = 400) => Object.assign(new Error(m), { status });
let tell = () => {};
/** Called with { path, problems } whenever Pyright has looked at an open file again. */
export const onProblems = (fn) => { tell = fn; };

let server = null; // { child, repo, ready, docs, wait }
let crashes = [];
const program = () => { try { return createRequire(import.meta.url).resolve('pyright/langserver.index.js'); } catch { return null; } };

/** Folders that Python should look in: the one above each package, so that "from stackscout.text import ..." is understood. */
function sources(repo) {
  const skip = new Set(['node_modules', '.git', ...venvDirs(repo).map((d) => d.split('/').pop())]); const out = new Set();
  const look = (dir, rel, depth) => {
    let list = []; try { list = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && !skip.has(e.name) && !e.name.startsWith('.')); } catch { return; }
    for (const e of list) { const d = path.join(dir, e.name); if (fs.existsSync(path.join(d, '__init__.py'))) out.add(rel || '.'); else if (depth > 0) look(d, rel ? `${rel}/${e.name}` : e.name, depth - 1); }
  };
  look(repo, '', 2);
  return [...out];
}
function start() {
  const repo = path.resolve(repoRoot());
  if (server?.repo === repo) return server;
  stop();
  const exe = program();
  if (!exe) throw bad('Python help needs the package pyright. Run "npm install" in the Forge folder once.', 501);
  crashes = crashes.filter((t) => t > Date.now() - 600000);
  if (crashes.length >= 3) throw bad('Python help stopped several times. It tries again in a few minutes.', 503);
  const child = track(spawn(process.execPath, ['--max-old-space-size=1024', exe, '--stdio'], { cwd: repo, windowsHide: true }));
  const s = server = { child, repo, docs: new Map(), wait: new Map(), id: 0, buf: Buffer.alloc(0), used: Date.now() };
  child.stdin.on('error', () => { /* it ended: whenGone */ });
  child.stderr.resume();
  child.stdout.on('data', (d) => receive(s, d));
  whenGone(child, () => { for (const w of [...s.wait.values()]) w(null); if (server === s) { server = null; crashes.push(Date.now()); log('lang', 'pyright ended by itself'); } });
  const v = venvPython(repo); const root = pathToFileURL(repo).href;
  const analysis = {
    extraPaths: sources(repo), typeCheckingMode: 'basic', diagnosticMode: 'openFilesOnly', autoImportCompletions: true, autoSearchPaths: true, useLibraryCodeForTypes: true,
    diagnosticSeverityOverrides: { reportMissingModuleSource: 'none', reportAttributeAccessIssue: 'warning', reportArgumentType: 'warning', reportOptionalMemberAccess: 'warning' },
  };
  s.answers = { python: { ...(v ? { pythonPath: v.python } : {}), analysis }, 'python.analysis': analysis, pyright: {} };
  s.ready = request(s, 'initialize', {
    processId: process.pid, rootUri: root, workspaceFolders: [{ uri: root, name: path.basename(repo) }],
    capabilities: {
      workspace: { configuration: true, workspaceFolders: true },
      textDocument: {
        publishDiagnostics: {}, hover: { contentFormat: ['markdown'] }, signatureHelp: { signatureInformation: { documentationFormat: ['markdown'] } },
        completion: { completionItem: { snippetSupport: false, documentationFormat: ['markdown'], resolveSupport: { properties: ['documentation', 'detail', 'additionalTextEdits'] } } },
      },
    },
  }, 30000).then((r) => { if (!r) throw bad('Python help did not start.', 503); send(s, { method: 'initialized', params: {} }); log('lang', `pyright is reading the project${v ? ` with ${v.dir}` : ''}`); });
  s.ready.catch(() => {});
  return s;
}
export function stop() { const s = server; server = null; if (s) killTree(s.child); }
setInterval(() => { if (server && Date.now() - server.used > IDLE) { log('lang', 'pyright rests'); stop(); } }, 60000).unref();

// ---------------- the protocol: JSON with a length in front ----------------
function send(s, m) { const b = Buffer.from(JSON.stringify({ jsonrpc: '2.0', ...m })); s.child.stdin.write(`Content-Length: ${b.length}\r\n\r\n`); s.child.stdin.write(b); }
function request(s, method, params, ms = 6000) {
  return new Promise((resolve) => {
    const id = ++s.id; const t = setTimeout(() => { s.wait.delete(id); resolve(null); send(s, { method: '$/cancelRequest', params: { id } }); }, ms);
    s.wait.set(id, (r) => { clearTimeout(t); s.wait.delete(id); resolve(r); });
    send(s, { id, method, params });
  });
}
function receive(s, d) {
  s.buf = Buffer.concat([s.buf, d]);
  for (;;) {
    const h = s.buf.indexOf('\r\n\r\n'); if (h < 0) return;
    const n = Number(/content-length: *(\d+)/i.exec(s.buf.toString('latin1', 0, h))?.[1]); if (!n) { s.buf = Buffer.alloc(0); return; }
    if (s.buf.length < h + 4 + n) return;
    let m = null; try { m = JSON.parse(s.buf.toString('utf8', h + 4, h + 4 + n)); } catch { /* skip it */ }
    s.buf = s.buf.subarray(h + 4 + n);
    if (!m) continue;
    if (m.method && m.id !== undefined) send(s, { id: m.id, result: m.method === 'workspace/configuration' ? m.params.items.map((i) => s.answers[i.section] || {}) : null });
    else if (m.method === 'textDocument/publishDiagnostics') {
      const p = relative(s, m.params.uri); const doc = s.docs.get(p);
      if (doc) { doc.problems = m.params.diagnostics.map(problem); tell({ path: p, problems: doc.problems }); }
    } else if (m.id !== undefined) s.wait.get(m.id)?.(m.result ?? null);
  }
}
const relative = (s, uri) => { try { return path.relative(s.repo, fileURLToPath(uri)).replace(/\\/g, '/'); } catch { return ''; } };
const span = (r) => ({ line: r.start.line + 1, col: r.start.character + 1, toLine: r.end.line + 1, toCol: r.end.character + 1 });
const problem = (d) => ({ ...span(d.range), level: ['', 'error', 'warning', 'info', 'hint'][d.severity] || 'error', text: String(d.message).replace(/\u00a0/g, ' ').slice(0, 900), rule: d.code ? String(d.code) : '' });

// ---------------- what the editor asks ----------------
/** Tell Pyright what the file looks like right now, also before it is saved. */
async function sync({ path: rel, text }) {
  const p = String(rel || '').replace(/\\/g, '/');
  if (!/^[^:]+\.pyi?$/.test(p) || p.startsWith('/') || p.split('/').includes('..') || typeof text !== 'string' || text.length > 1_000_000) throw bad('That is not a Python file of the project.');
  const s = start(); s.used = Date.now(); await s.ready;
  const uri = pathToFileURL(path.join(s.repo, p)).href; const doc = s.docs.get(p);
  if (!doc) {
    s.docs.set(p, { version: 1, text, problems: null });
    send(s, { method: 'textDocument/didOpen', params: { textDocument: { uri, languageId: 'python', version: 1, text } } });
  } else if (doc.text !== text) {
    doc.text = text; doc.version += 1;
    send(s, { method: 'textDocument/didChange', params: { textDocument: { uri, version: doc.version }, contentChanges: [{ text }] } });
  } else if (doc.problems) tell({ path: p, problems: doc.problems }); // a window that has just opened it
  return { s, uri };
}
export const look = async (b) => { await sync(b); return { ok: true }; };
export function forget({ path: rel } = {}) {
  const s = server; if (!s?.docs.delete(String(rel))) return { ok: true };
  send(s, { method: 'textDocument/didClose', params: { textDocument: { uri: pathToFileURL(path.join(s.repo, String(rel))).href } } });
  return { ok: true };
}
const md = (c) => (typeof c === 'string' ? c : Array.isArray(c) ? c.map(md).join('\n\n') : c?.value || '');
const ASK = {
  async complete({ s, uri }, position) {
    const r = await request(s, 'textDocument/completion', { textDocument: { uri }, position, context: { triggerKind: 1 } });
    const items = (Array.isArray(r) ? r : r?.items || []).slice(0, 220);
    return {
      more: !!r?.isIncomplete,
      items: items.map((x) => ({ label: x.label, kind: x.kind, detail: x.detail || x.labelDetails?.description || '', insert: x.textEdit?.newText || x.insertText || x.label, sort: x.sortText, raw: x.data ? { label: x.label, kind: x.kind, data: x.data } : null })),
    };
  },
  async hover({ s, uri }, position) { const r = await request(s, 'textDocument/hover', { textDocument: { uri }, position }); return { text: md(r?.contents).slice(0, 6000), range: r?.range ? span(r.range) : null }; },
  async signature({ s, uri }, position) {
    const r = await request(s, 'textDocument/signatureHelp', { textDocument: { uri }, position });
    return {
      active: r?.activeSignature || 0, param: r?.activeParameter ?? 0,
      list: (r?.signatures || []).slice(0, 8).map((x) => ({ label: x.label, text: md(x.documentation).slice(0, 1500), param: x.activeParameter, params: (x.parameters || []).map((p) => ({ label: p.label, text: md(p.documentation).slice(0, 600) })) })),
    };
  },
  async definition({ s, uri }, position) {
    const r = await request(s, 'textDocument/definition', { textDocument: { uri }, position });
    return { places: [r || []].flat().slice(0, 10).map((x) => { const p = relative(s, x.uri || x.targetUri); return { path: !p || p.startsWith('..') || path.isAbsolute(p) ? null : p, ...span(x.range || x.targetSelectionRange) }; }) };
  },
};
export async function ask(what, b = {}) {
  if (what === 'detail') {
    const s = server; if (!s || !b.raw) return {};
    s.used = Date.now(); const r = await request(s, 'completionItem/resolve', b.raw, 3000);
    return { detail: r?.detail || '', text: md(r?.documentation).slice(0, 5000), edits: (r?.additionalTextEdits || []).map((e) => ({ ...span(e.range), text: e.newText })) };
  }
  if (!Object.hasOwn(ASK, what)) throw bad('unknown question', 404);
  return ASK[what](await sync(b), { line: Math.max(0, Number(b.line) - 1 || 0), character: Math.max(0, Number(b.col) - 1 || 0) });
}
