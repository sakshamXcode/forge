// AI engine facade: everything in Forge that needs Claude goes through here.
// provider 'claude-code'   -> local Claude Code CLI (Claude subscription)
// provider 'anthropic-api' -> Anthropic API (stored key, env var or `ant auth login` profile)
import fs from 'node:fs';
import { loadConfig, readSecrets } from '../config.js';
import * as cc from './claudecode.js';
import * as api from './anthropic.js';
import { findClaude } from '../claude.js';

export const provider = () => loadConfig().ai.provider || 'claude-code';

export function info() {
  const p = provider();
  const secrets = readSecrets();
  return {
    provider: p,
    claudeCode: { found: !!findClaude(), path: findClaude() },
    api: { keyStored: !!secrets.anthropicApiKey, keyHint: secrets.anthropicApiKey ? `…${secrets.anthropicApiKey.slice(-4)}` : null, envKey: !!process.env.ANTHROPIC_API_KEY, model: api.model() },
  };
}

export async function test(p = provider(), override = {}) {
  return p === 'anthropic-api' ? api.test(override) : cc.test();
}

/**
 * Structured JSON from Claude. files: [{path, name, mediaType}] - PDFs are sent as documents (API) or read by
 * Claude Code from disk; text files are inlined.
 */
export async function generateJSON({ system, prompt, schema, files = [], effort }) {
  const inline = files.filter((f) => f.mediaType !== 'application/pdf');
  const pdfs = files.filter((f) => f.mediaType === 'application/pdf');
  const text = inline.map((f) => `<file name="${f.name}">\n${fs.readFileSync(f.path, 'utf8')}\n</file>`).join('\n\n');
  const fullPrompt = text ? `${text}\n\n${prompt}` : prompt;
  if (provider() === 'anthropic-api') {
    return api.generateJSON({ system, prompt: fullPrompt, schema, effort,
      files: pdfs.map((f) => ({ name: f.name, mediaType: f.mediaType, base64: fs.readFileSync(f.path).toString('base64') })) });
  }
  return cc.generateJSON({ system, prompt: fullPrompt, schema, filePaths: pdfs.map((f) => f.path) });
}

/** A multi-step task that reads/writes files in Forge and the project repo (lesson packs, roadmaps, scaffolds). */
export async function runTask({ prompt, onEvent, timeoutMinutes = 30 }) {
  if (provider() === 'anthropic-api') {
    const messages = [{ role: 'user', content: prompt }];
    const signal = AbortSignal.timeout(timeoutMinutes * 60000);
    return api.agentLoop({ system: 'You are Forge\'s builder. Work only through your tools, verify what you write by running the validators you are told about, and finish with one line: DONE ... or FAILED ...: <reason>.', messages, onEvent, signal, maxIterations: 60 });
  }
  return cc.runTask({ prompt, onEvent, timeoutMinutes });
}

/** Latest Claude plan usage (Claude Code only; the API has no plan window). */
export const planUsage = () => (provider() === 'claude-code' ? cc.usage() : null);
