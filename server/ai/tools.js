// Tools the API-key engine gives Claude (Claude Code brings its own). Every path is confined to the Forge
// folder or the learner's project repo; commands are allow-listed; secrets are never readable.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { ROOT, STATE, loadConfig } from '../config.js';

const MAX_READ = 200_000;
const BLOCKED = [/[\\/]\.git[\\/]/i, /secrets\.json$/i, /[\\/]node_modules[\\/]/i, /whatsapp-auth/i, /\.env(\.|$)/i];

function roots() {
  const cfg = loadConfig();
  return [ROOT, cfg.repo].filter((r) => r && fs.existsSync(r)).map((r) => path.resolve(r));
}

/** Resolve a model-supplied path; throw if it escapes the allowed roots or touches a blocked file. */
export function safePath(p, { base = ROOT } = {}) {
  if (typeof p !== 'string' || !p.trim()) throw new Error('path is required');
  const target = path.resolve(base, p);
  const ok = roots().some((r) => {
    const rel = path.relative(r, target);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  });
  if (!ok) throw new Error(`path is outside Forge and the project repo: ${p}`);
  if (BLOCKED.some((re) => re.test(target))) throw new Error(`access to this path is not allowed: ${p}`);
  return target;
}

const COMMANDS = [
  /^node tools\/[\w./-]+\.mjs( [\w .:/-]*)?$/,
  /^python (-I )?[\w./\\-]+\.py( [\w .:/-]*)?$/,
  /^python -m pytest( [\w .:/=-]*)?$/,
  /^git (status|log|diff|show|add|commit|init|branch|tag|remote)( [\w .:/@'"=,%-]*)?$/,
  /^npm (test|run (validate|links))$/,
  /^npx vitest run( [\w ./-]*)?$/,
];

function runCommand(command, cwd) {
  return new Promise((resolve) => {
    if (/[&|;><`$]/.test(command.replace(/"[^"]*"|'[^']*'/g, ''))) { resolve('refused: shell operators are not allowed'); return; }
    if (!COMMANDS.some((re) => re.test(command))) { resolve(`refused: command not on the allow-list (${COMMANDS.length} patterns: node tools/*.mjs, python *.py, python -m pytest, git status/log/diff/show/add/commit/init/branch/tag/remote, npm test, npx vitest run)`); return; }
    const child = spawn(command, { cwd, shell: true, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8', CI: '1' } });
    let out = '';
    const timer = setTimeout(() => { try { spawn('taskkill', ['/pid', String(child.pid), '/T', '/F']); } catch { /* ignore */ } }, 300000);
    child.stdout.on('data', (d) => { out += d; });
    child.stderr.on('data', (d) => { out += d; });
    child.on('close', (code) => { clearTimeout(timer); resolve(`exit code ${code}\n${out.slice(-12000)}`); });
  });
}

export const TOOL_DEFS = [
  { name: 'read_file', description: 'Read a UTF-8 text file. Paths are relative to the Forge folder unless absolute (the project repo path is allowed too).',
    input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } },
  { name: 'list_dir', description: 'List the entries of a folder (relative to the Forge folder unless absolute).',
    input_schema: { type: 'object', properties: { path: { type: 'string' } }, required: ['path'], additionalProperties: false } },
  { name: 'write_file', description: 'Create or overwrite a text file with the given contents. Creates parent folders.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { path: { type: 'string' }, contents: { type: 'string' } }, required: ['path', 'contents'], additionalProperties: false } },
  { name: 'edit_file', description: 'Replace one exact, unique occurrence of old_text with new_text in a file.',
    eager_input_streaming: true,
    input_schema: { type: 'object', properties: { path: { type: 'string' }, old_text: { type: 'string' }, new_text: { type: 'string' } }, required: ['path', 'old_text', 'new_text'], additionalProperties: false } },
  { name: 'run_command', description: 'Run an allow-listed command (node tools/*.mjs, python <script>.py, python -m pytest, read-only and commit git commands, npm test, npx vitest run). cwd: "forge" (default) or "repo".',
    input_schema: { type: 'object', properties: { command: { type: 'string' }, cwd: { type: 'string', enum: ['forge', 'repo'] } }, required: ['command'], additionalProperties: false } },
  { name: 'forge_api', description: 'Call the local Forge API (e.g. GET /api/state, POST /api/config with a JSON body, POST /api/schedule/pause). See CLAUDE.md for endpoints.',
    input_schema: { type: 'object', properties: { method: { type: 'string', enum: ['GET', 'POST'] }, path: { type: 'string' }, body: { type: 'object' } }, required: ['method', 'path'], additionalProperties: false } },
];

const need = (input, ...keys) => {
  for (const k of keys) if (typeof input?.[k] !== 'string') throw new Error(`invalid input: "${k}" must be a string`);
};

/** Execute one tool call. Returns a string (thrown errors become is_error results). */
export async function executeTool(name, input) {
  const cfg = loadConfig();
  if (name === 'read_file') {
    need(input, 'path');
    const p = safePath(input.path);
    const s = fs.readFileSync(p, 'utf8');
    return s.length > MAX_READ ? `${s.slice(0, MAX_READ)}\n... [truncated, ${s.length} chars total]` : s;
  }
  if (name === 'list_dir') {
    need(input, 'path');
    const p = safePath(input.path);
    return fs.readdirSync(p, { withFileTypes: true }).map((e) => (e.isDirectory() ? `${e.name}/` : e.name)).join('\n') || '(empty)';
  }
  if (name === 'write_file') {
    need(input, 'path', 'contents');
    const p = safePath(input.path);
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, input.contents);
    return `wrote ${input.contents.length} chars to ${path.relative(ROOT, p) || p}`;
  }
  if (name === 'edit_file') {
    need(input, 'path', 'old_text', 'new_text');
    const p = safePath(input.path);
    const s = fs.readFileSync(p, 'utf8');
    const i = s.indexOf(input.old_text);
    if (i < 0) throw new Error('old_text not found');
    if (s.indexOf(input.old_text, i + 1) >= 0) throw new Error('old_text occurs more than once - include more context');
    fs.writeFileSync(p, s.slice(0, i) + input.new_text + s.slice(i + input.old_text.length));
    return 'edited';
  }
  if (name === 'run_command') {
    need(input, 'command');
    return runCommand(input.command.trim(), input.cwd === 'repo' ? cfg.repo : ROOT);
  }
  if (name === 'forge_api') {
    need(input, 'method', 'path');
    if (!input.path.startsWith('/api/')) throw new Error('path must start with /api/');
    if (/\/api\/(admin\/restart|telegram)/.test(input.path)) throw new Error('that endpoint is not available to the AI');
    const r = await fetch(`http://127.0.0.1:${cfg.port}${input.path}`, {
      method: input.method,
      headers: input.method === 'POST' ? { 'x-forge': '1', 'content-type': 'application/json' } : {},
      body: input.method === 'POST' ? JSON.stringify(input.body || {}) : undefined,
    });
    return `HTTP ${r.status}\n${(await r.text()).slice(0, 20000)}`;
  }
  throw new Error(`unknown tool ${name}`);
}

export const STATE_DIR = STATE;
