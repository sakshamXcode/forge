// The mentor: ONE persistent Claude Code session ("Forge Mentor") driven through the CLI's stream-json mode.
// Every admin message and every scheduled job goes into the same session id, resumed - never forked -
// so the whole conversation can also be opened in Claude Code with:  claude --resume "Forge Mentor"
import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ROOT, statePath, loadConfig } from './config.js';
import { readJSON, writeJSON, appendJSONL, readJSONL } from './store.js';
import { log } from './log.js';
import { track, whenGone, killTree } from './proc.js';

const MENTOR_FILE = statePath('mentor.json');
const CHAT_LOG = statePath('chat', 'log.jsonl');
export const SESSION_NAME = 'Forge Mentor';

let found = { at: 0, path: null };
/** The program last found is used as long as it exists; looking again (every few minutes when missing) is only a few file checks. */
export function findClaude() {
  const age = Date.now() - found.at;
  if (found.path ? age < 6 * 3600_000 && fs.existsSync(found.path) : age < 120000) return found.path;
  found = { at: Date.now(), path: locateClaude() };
  return found.path;
}

function locateClaude() {
  const custom = loadConfig().mentor.claudePath;
  if (custom && fs.existsSync(custom)) return custom;
  const home = os.homedir();
  const cands = [];
  const names = process.platform === 'win32' ? ['claude.exe'] : ['claude'];
  for (const d of (process.env.PATH || process.env.Path || '').split(path.delimiter).filter(Boolean)) for (const n of names) cands.push(path.join(d.replace(/"/g, ''), n));
  cands.push(path.join(home, '.local', 'bin', 'claude.exe'));
  const extRoot = path.join(home, '.vscode', 'extensions');
  try {
    const exts = fs.readdirSync(extRoot).filter((d) => /^anthropic\.claude-code-[\d.]+/.test(d))
      .sort((a, b) => cmpVer(b.match(/([\d.]+)/)[1], a.match(/([\d.]+)/)[1]));
    for (const d of exts) cands.push(path.join(extRoot, d, 'resources', 'native-binary', 'claude.exe'));
  } catch { /* no vscode */ }
  return cands.find((c) => fs.existsSync(c)) || null;
}
function cmpVer(a, b) {
  const x = a.split('.').map(Number);
  const y = b.split('.').map(Number);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
}

class Mentor extends EventEmitter {
  constructor() {
    super();
    this.proc = null;
    this.leaving = null; // a process that was told to stop and is still closing: nothing may be sent to it any more
    this.buf = '';
    this.queue = [];
    this.current = null;
    this.state = 'stopped'; // stopped | starting | idle | busy
    this.idleTimer = null;
    this.turnTimer = null;
    this.usage = null;
    this.lastResult = null;
    this.stderr = '';
    this.model = null;
    this.partial = '';
  }

  meta() {
    const m = readJSON(MENTOR_FILE, null);
    if (m?.sessionId) return m;
    const fresh = { sessionId: crypto.randomUUID(), name: SESSION_NAME, createdAt: new Date().toISOString(), started: false };
    writeJSON(MENTOR_FILE, fresh);
    return fresh;
  }

  status() {
    const m = this.meta();
    return {
      state: this.state, busy: !!this.current, queued: this.queue.length,
      sessionId: m.sessionId, sessionName: SESSION_NAME, started: !!m.started,
      claude: findClaude(), model: this.model, usage: this.usage, lastResult: this.lastResult,
      current: this.current ? { source: this.current.source, title: this.current.title, startedAt: this.current.startedAt } : null,
      resumeCommand: `claude --resume ${m.sessionId}`,
      enabled: loadConfig().mentor.enabled,
    };
  }

  /** Queue a message. Resolves with {text, cost, isError} when the turn finishes. */
  send(text, { source = 'user', title = null, context = '', about, seen } = {}) { // about: the selected text a question is about, shown in the conversation; seen: where it was asked (server/memory.js)
    if (!loadConfig().mentor.enabled) return Promise.reject(new Error('Mentor is disabled in settings'));
    return new Promise((resolve, reject) => {
      const item = { id: crypto.randomUUID(), text, source, title, context, resolve, reject, queuedAt: new Date().toISOString() };
      this.queue.push(item);
      this.record({ role: 'user', source, title, text, about, seen, id: item.id });
      this.emit('event', { kind: 'queued', id: item.id, source, title, text, about, position: this.queue.length });
      this.pump();
    });
  }

  record(entry) {
    appendJSONL(CHAT_LOG, { at: new Date().toISOString(), ...entry });
  }

  history(n = 300) { return readJSONL(CHAT_LOG, n); }

  pump() {
    if (this.current || this.leaving || !this.queue.length) return;
    if (!this.proc) { this.spawnProc(); if (!this.proc) return; } // Claude is not on this computer: spawnProc told everyone
    if (this.state === 'starting') return; // pump again on init
    const item = this.queue.shift();
    this.current = { ...item, startedAt: new Date().toISOString() };
    this.state = 'busy';
    clearTimeout(this.idleTimer);
    this.partial = '';
    const header = item.source === 'job' ? `[Forge scheduled job${item.title ? `: ${item.title}` : ''} - ${new Date().toLocaleString('en-IN')}]\n` : (item.context ? `${item.context}\n` : '');
    const msg = { type: 'user', message: { role: 'user', content: [{ type: 'text', text: header + item.text }] } };
    try {
      this.proc.stdin.write(JSON.stringify(msg) + '\n');
    } catch (e) {
      this.finishTurn({ error: `could not write to Claude: ${e.message}` });
      return;
    }
    this.emit('event', { kind: 'turn_start', id: item.id, source: item.source, title: item.title });
    const mins = loadConfig().mentor.turnTimeoutMinutes;
    this.turnTimer = setTimeout(() => {
      log('mentor', `turn timed out after ${mins} min - stopping`);
      this.kill();
      this.finishTurn({ error: `timed out after ${mins} minutes` });
    }, mins * 60000);
  }

  spawnProc() {
    const exe = findClaude();
    if (!exe) {
      const err = 'Claude could not start on this computer. Lessons, checks and rounds still work. Settings, AI and limits shows what is missing.';
      const q = this.queue.splice(0);
      for (const it of q) it.reject(new Error(err));
      this.emit('event', { kind: 'error', text: err });
      return;
    }
    const cfg = loadConfig();
    const m = this.meta();
    const args = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
      '--permission-mode', cfg.mentor.permissionMode || 'auto', '--permission-prompts', 'none'];
    if (cfg.repo && fs.existsSync(cfg.repo)) args.push('--add-dir', cfg.repo);
    if (cfg.mentor.model) args.push('--model', cfg.mentor.model);
    if (m.started) args.push('--resume', m.sessionId);
    else args.push('--session-id', m.sessionId, '-n', SESSION_NAME);
    log('mentor', `starting claude (${m.started ? 'resume' : 'new'} session ${m.sessionId.slice(0, 8)})`);
    this.state = 'starting';
    this.stderr = '';
    this.buf = '';
    const child = track(this.launch(exe, args));
    this.proc = child;
    child.stdin.on('error', (e) => log('mentor', `could not write to Claude: ${e.message}`)); // it ended a moment ago: the close below handles it
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => this.onData(d));
    child.stderr.on('data', (d) => { this.stderr = (this.stderr + d.toString('utf8')).slice(-4000); });
    whenGone(child, (code, e) => {
      if (e) this.stderr += ` ${e.message}`;
      if (this.leaving === child) {
        this.leaving = null;
        this.emit('event', { kind: 'state', state: this.state });
        this.pump();
        return;
      }
      if (this.proc !== child) return;
      this.proc = null;
      const wasBusy = !!this.current;
      this.state = 'stopped';
      log('mentor', `claude exited (${code})${this.stderr ? ` stderr: ${this.stderr.slice(-300)}` : ''}`);
      if (/No conversation found|not found.*session/i.test(this.stderr) && m.started) {
        // session file vanished: start a fresh one next time
        writeJSON(MENTOR_FILE, { ...m, sessionId: crypto.randomUUID(), started: false, replacedAt: new Date().toISOString() });
      }
      if (wasBusy) this.finishTurn({ error: `Claude exited unexpectedly (code ${code}). ${this.stderr.slice(-300)}` });
      this.emit('event', { kind: 'state', state: 'stopped' });
      if (this.queue.length) setTimeout(() => this.pump(), 1500);
    });
    // stream-json input mode emits init only after the first message, so treat the process as ready now.
    this.state = 'idle';
    this.emit('event', { kind: 'state', state: 'idle' });
    setImmediate(() => this.pump());
  }

  launch(exe, args) {
    return spawn(exe, args, { cwd: ROOT, windowsHide: true, env: { ...process.env, FORGE: '1', FORGE_URL: `http://127.0.0.1:${process.env.FORGE_PORT || loadConfig().port}` } });
  }

  onData(chunk) {
    this.buf += chunk;
    let i;
    while ((i = this.buf.indexOf('\n')) >= 0) {
      const line = this.buf.slice(0, i).trim();
      this.buf = this.buf.slice(i + 1);
      if (!line) continue;
      let ev;
      try { ev = JSON.parse(line); } catch { continue; }
      this.handle(ev);
    }
  }

  handle(ev) {
    if (ev.type === 'system' && ev.subtype === 'init') {
      this.model = ev.model;
      const m = this.meta();
      if (!m.started) writeJSON(MENTOR_FILE, { ...m, started: true, firstInitAt: new Date().toISOString(), cwd: ev.cwd });
      this.emit('event', { kind: 'init', model: ev.model });
      return;
    }
    if (ev.type === 'rate_limit_event') { this.usage = ev.rate_limit_info; this.emit('event', { kind: 'usage', usage: this.usage }); return; }
    if (ev.parent_tool_use_id) return; // subagent internals: keep the main thread readable
    if (ev.type === 'stream_event') {
      const e = ev.event;
      if (e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') {
        this.partial += e.delta.text;
        this.emit('event', { kind: 'delta', text: e.delta.text });
      } else if (e?.type === 'content_block_start' && e.content_block?.type === 'tool_use') {
        this.emit('event', { kind: 'tool_start', name: e.content_block.name });
      }
      return;
    }
    if (ev.type === 'assistant') {
      for (const b of ev.message?.content || []) {
        if (b.type === 'text' && b.text?.trim()) {
          this.record({ role: 'assistant', text: b.text, turn: this.current?.id });
          this.emit('event', { kind: 'text', text: b.text });
        } else if (b.type === 'tool_use') {
          const input = summarizeInput(b.name, b.input);
          this.record({ role: 'tool', id: b.id, name: b.name, input });
          this.emit('event', { kind: 'tool_use', id: b.id, name: b.name, input });
        }
      }
      this.partial = '';
      return;
    }
    if (ev.type === 'user') {
      const content = ev.message?.content;
      for (const b of Array.isArray(content) ? content : []) {
        if (b.type === 'tool_result') {
          const text = flattenContent(b.content).slice(0, 2500);
          this.record({ role: 'tool_result', id: b.tool_use_id, is_error: !!b.is_error, text });
          this.emit('event', { kind: 'tool_result', id: b.tool_use_id, is_error: !!b.is_error, text });
        }
      }
      return;
    }
    if (ev.type === 'result') {
      this.lastResult = { at: new Date().toISOString(), subtype: ev.subtype, cost: ev.total_cost_usd, ms: ev.duration_ms, turns: ev.num_turns, isError: !!ev.is_error };
      this.record({ role: 'result', ...this.lastResult, turn: this.current?.id });
      this.finishTurn({ text: typeof ev.result === 'string' ? ev.result : '', cost: ev.total_cost_usd, isError: !!ev.is_error, subtype: ev.subtype });
    }
  }

  finishTurn(res) {
    clearTimeout(this.turnTimer);
    const cur = this.current;
    this.current = null;
    if (this.proc) this.state = 'idle';
    if (cur) {
      if (res.error) {
        this.record({ role: 'error', text: res.error, turn: cur.id });
        this.emit('event', { kind: 'error', text: res.error });
        cur.reject(new Error(res.error));
      } else {
        cur.resolve(res);
      }
      this.emit('event', { kind: 'turn_end', id: cur.id, ...res });
    }
    if (this.queue.length) setImmediate(() => this.pump());
    else this.armIdle();
  }

  armIdle() {
    clearTimeout(this.idleTimer);
    const mins = loadConfig().mentor.idleMinutes;
    this.idleTimer = setTimeout(() => this.release('idle'), mins * 60000);
  }

  interrupt() {
    if (!this.proc || !this.current) return false;
    const req = { type: 'control_request', request_id: crypto.randomUUID(), request: { subtype: 'interrupt' } };
    try { this.proc.stdin.write(JSON.stringify(req) + '\n'); } catch { /* ignore */ }
    const cur = this.current;
    setTimeout(() => { if (this.current === cur) { this.kill(); this.finishTurn({ error: 'stopped by you' }); } }, 6000);
    return true;
  }

  /** Close the process gracefully (session stays on disk; next message resumes it). */
  release(reason = 'manual') {
    clearTimeout(this.idleTimer);
    if (!this.proc) return false;
    if (this.current) return false;
    log('mentor', `releasing claude process (${reason})`);
    const p = this.letGo();
    try { p.stdin.end(); } catch { /* ignore */ }
    setTimeout(() => killTree(p), 8000).unref();
    return true;
  }

  /** From here on messages wait until the old process is gone; then a new one resumes the session. */
  letGo() {
    const p = this.proc;
    this.proc = null;
    this.leaving = p;
    this.state = 'stopped';
    setTimeout(() => { if (this.leaving === p) { this.leaving = null; this.pump(); } }, 15000).unref(); // it refuses to end: go on without it
    return p;
  }

  kill() {
    if (this.proc) killTree(this.letGo());
  }
}

function flattenContent(c) {
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((x) => (x.type === 'text' ? x.text : x.type === 'image' ? '[image]' : JSON.stringify(x))).join('\n');
  return c ? JSON.stringify(c) : '';
}

function summarizeInput(name, input) {
  if (!input) return '';
  if (input.command) return String(input.command).slice(0, 600);
  if (input.file_path) return `${input.file_path}${input.old_string ? ' (edit)' : input.content ? ' (write)' : ''}`;
  if (input.pattern) return `${input.pattern}${input.path ? ` in ${input.path}` : ''}`;
  if (input.url) return input.url;
  if (input.description) return input.description;
  return JSON.stringify(input).slice(0, 400);
}

export const mentor = new Mentor();
