// Mentor chat on the Anthropic API: one continuous conversation stored locally (state/chat/api-messages.json),
// same event stream and chat log as the Claude Code mentor so the Admin page works unchanged.
import { EventEmitter } from 'node:events';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, statePath, loadConfig } from '../config.js';
import { readJSON, writeJSON, appendJSONL, readJSONL } from '../store.js';
import { log } from '../log.js';
import * as api from './anthropic.js';

const CONVO = statePath('chat', 'api-messages.json');
const CHAT_LOG = statePath('chat', 'log.jsonl');

function systemPrompt() {
  const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return ''; } };
  return [
    read(path.join(ROOT, 'CLAUDE.md')),
    '# Learner profile (state/profile.md)',
    read(statePath('profile.md')) || '(no profile yet)',
    '# How you run',
    'You are running through the Anthropic API, not Claude Code. Your tools: read_file, list_dir, write_file, edit_file, run_command (allow-listed) and forge_api (use it instead of curl for the Forge API). Paths are relative to the Forge folder; the project repo path is in state/config.json ("repo").',
  ].join('\n\n');
}

class ApiMentor extends EventEmitter {
  constructor() {
    super();
    this.queue = [];
    this.current = null;
    this.abort = null;
    this.totalCost = 0;
    this.lastResult = null;
  }

  get usage() { return null; }

  status() {
    return {
      state: this.current ? 'busy' : 'idle', busy: !!this.current, queued: this.queue.length,
      sessionId: 'api', sessionName: 'Forge Mentor (API)', started: fs.existsSync(CONVO),
      claude: null, model: api.model(), usage: null, lastResult: this.lastResult,
      current: this.current ? { source: this.current.source, title: this.current.title, startedAt: this.current.startedAt } : null,
      resumeCommand: 'API mode: the conversation is stored in state/chat/api-messages.json',
      enabled: loadConfig().mentor.enabled, provider: 'anthropic-api', costTotal: this.totalCost,
    };
  }

  history(n = 300) { return readJSONL(CHAT_LOG, n); }
  record(e) { appendJSONL(CHAT_LOG, { at: new Date().toISOString(), ...e }); }

  send(text, { source = 'user', title = null, context = '', about, seen } = {}) {
    if (!loadConfig().mentor.enabled) return Promise.reject(new Error('Mentor is disabled in settings'));
    return new Promise((resolve, reject) => {
      const item = { id: crypto.randomUUID(), text, source, title, context, resolve, reject };
      this.queue.push(item);
      this.record({ role: 'user', source, title, text, about, seen, id: item.id });
      this.emit('event', { kind: 'queued', id: item.id, source, title, text, about });
      this.pump();
    });
  }

  async pump() {
    if (this.current || !this.queue.length) return;
    const item = this.queue.shift();
    this.current = { ...item, startedAt: new Date().toISOString() };
    this.abort = new AbortController();
    this.emit('event', { kind: 'turn_start', id: item.id, source: item.source, title: item.title });
    const messages = readJSON(CONVO, []);
    const header = item.source === 'job' ? `[Forge scheduled job${item.title ? `: ${item.title}` : ''} - ${new Date().toLocaleString('en-IN')}]\n` : (item.context ? `${item.context}\n` : '');
    messages.push({ role: 'user', content: header + item.text });
    let res;
    try {
      res = await api.agentLoop({
        system: systemPrompt(),
        messages,
        compaction: true,
        signal: this.abort.signal,
        onEvent: (e) => {
          if (e.kind === 'text') this.record({ role: 'assistant', text: e.text, turn: item.id });
          if (e.kind === 'tool_use') this.record({ role: 'tool', id: e.id, name: e.name, input: e.input });
          if (e.kind === 'tool_result') this.record({ role: 'tool_result', id: e.id, is_error: e.is_error, text: e.text });
          if (e.kind !== 'usage') this.emit('event', e);
        },
      });
      writeJSON(CONVO, messages);
      this.totalCost += res.cost;
      this.lastResult = { at: new Date().toISOString(), cost: res.cost, isError: false };
      this.record({ role: 'result', cost: res.cost, turn: item.id });
      item.resolve({ text: res.text, cost: res.cost });
      this.emit('event', { kind: 'turn_end', id: item.id, cost: res.cost });
    } catch (e) {
      // keep the conversation consistent: drop the unanswered user turn and anything after it
      const msg = api.describeError(e);
      log('mentor', `api turn failed: ${msg}`);
      this.lastResult = { at: new Date().toISOString(), isError: true };
      this.record({ role: 'error', text: msg, turn: item.id });
      this.emit('event', { kind: 'error', text: msg });
      item.reject(new Error(msg));
      this.emit('event', { kind: 'turn_end', id: item.id, error: msg });
    } finally {
      this.current = null;
      this.abort = null;
      setImmediate(() => this.pump());
    }
  }

  interrupt() { if (!this.abort) return false; this.abort.abort(); return true; }
  release() { return false; }
  kill() { this.interrupt(); }
}

export const apiMentor = new ApiMentor();
