// Claude Code backend: runs the local `claude` CLI headless (uses the learner's Claude subscription).
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { ROOT, loadConfig } from '../config.js';
import { findClaude } from '../claude.js';
import { track, killTree, whenGone } from '../proc.js';

let lastUsage = null;
export const usage = () => lastUsage;

/** Run `claude -p` with the prompt on stdin; resolves with the final result event (or throws). */
function runCli({ prompt, args = [], timeoutMs = 30 * 60000, onEvent }) {
  return new Promise((resolve, reject) => {
    const exe = findClaude();
    if (!exe) { reject(new Error('Claude Code CLI not found. Install Claude Code (or the VS Code extension) and sign in, or switch to an API key.')); return; }
    const cfg = loadConfig();
    const base = ['-p', '--output-format', 'stream-json', '--verbose', '--no-session-persistence',
      '--permission-mode', 'auto', '--permission-prompts', 'none'];
    if (cfg.mentor.model) base.push('--model', cfg.mentor.model);
    if (cfg.repo && fs.existsSync(cfg.repo)) base.push('--add-dir', cfg.repo);
    const child = track(spawn(exe, [...base, ...args], { cwd: ROOT, windowsHide: true, env: { ...process.env, FORGE: '1' } }));
    let buf = '';
    let result = null;
    let err = '';
    let late = false;
    const timer = setTimeout(() => { late = true; killTree(child); }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => {
      buf += d;
      let i;
      while ((i = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, i);
        buf = buf.slice(i + 1);
        let ev;
        try { ev = JSON.parse(line); } catch { continue; }
        if (ev.type === 'rate_limit_event') lastUsage = ev.rate_limit_info;
        if (ev.type === 'result') result = ev;
        if (onEvent && ev.type === 'assistant' && !ev.parent_tool_use_id) {
          for (const b of ev.message?.content || []) {
            if (b.type === 'text' && b.text?.trim()) onEvent({ kind: 'text', text: b.text });
            if (b.type === 'tool_use') onEvent({ kind: 'tool_use', id: b.id, name: b.name, input: b.input?.command || b.input?.file_path || b.input?.description || '' });
          }
        }
      }
    });
    child.stderr.on('data', (d) => { err = (err + d).slice(-2000); });
    child.stdin.on('error', () => { /* it exits early when it is not signed in */ });
    whenGone(child, (code, e) => {
      clearTimeout(timer);
      if (e) { reject(e); return; }
      if (late && !result) { reject(new Error(`stopped after ${Math.round(timeoutMs / 60000)} minutes without an answer`)); return; }
      if (!result) { reject(new Error(`Claude Code exited (${code}) without a result. ${err.trim().split('\n').slice(-2).join(' ')}`)); return; }
      if (result.is_error) { reject(new Error(`Claude Code error: ${String(result.result || result.subtype).slice(0, 400)}`)); return; }
      resolve(result);
    });
    child.stdin.end(prompt);
  });
}

export async function test() {
  const exe = findClaude();
  if (!exe) return { ok: false, detail: 'Claude Code CLI not found on this PC.' };
  try {
    const r = await runCli({ prompt: 'Reply with exactly: ready', args: ['--model', 'haiku', '--tools', ''], timeoutMs: 120000 });
    return { ok: true, model: 'Claude Code', detail: `Claude Code answered "${String(r.result).trim().slice(0, 40)}" (${exe.split(/[\\/]/).slice(-4, -2).join('/')})` };
  } catch (e) {
    return { ok: false, detail: e.message };
  }
}

/** Structured output via --json-schema. Files (e.g. an uploaded PDF) are passed as paths Claude can Read. */
export async function generateJSON({ system, prompt, schema, filePaths = [] }) {
  const full = [system ? `${system}\n\n` : '', filePaths.length ? `Read these files first: ${filePaths.join(', ')}\n\n` : '', prompt].join('');
  const args = ['--json-schema', JSON.stringify(schema)];
  if (!filePaths.length) args.push('--tools', '');
  const r = await runCli({ prompt: full, args, timeoutMs: 15 * 60000 });
  if (r.structured_output == null) throw new Error('Claude Code returned no structured output');
  return { data: r.structured_output, cost: r.total_cost_usd || 0 };
}

/** A file-editing task inside Forge / the project repo (Claude Code's own tools). */
export async function runTask({ prompt, onEvent, timeoutMinutes = 30 }) {
  const r = await runCli({ prompt, onEvent, timeoutMs: timeoutMinutes * 60000 });
  return { text: String(r.result || ''), cost: r.total_cost_usd || 0 };
}
