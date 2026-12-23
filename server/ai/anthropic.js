// Anthropic API backend (API key, or an `ant auth login` profile / ANTHROPIC_API_KEY in the environment).
import Anthropic from '@anthropic-ai/sdk';
import { jsonSchemaOutputFormat } from '@anthropic-ai/sdk/helpers/json-schema';
import { loadConfig, readSecrets } from '../config.js';
import { TOOL_DEFS, executeTool } from './tools.js';

// $ per million tokens (input, output) - used only to show an estimate in the UI.
const PRICES = { 'claude-opus-5-5': [4, 20], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-5-5': [0.1, 0.5], 'claude-fable-5-2': [8, 40] };

export function client(override = {}) {
  const key = override.apiKey ?? readSecrets().anthropicApiKey;
  // With no stored key the SDK resolves ANTHROPIC_API_KEY / ANTHROPIC_AUTH_TOKEN / an `ant auth login` profile.
  return key ? new Anthropic({ apiKey: key, maxRetries: 3 }) : new Anthropic({ maxRetries: 3 });
}

export const model = (override = {}) => override.model || loadConfig().ai.apiModel || 'claude-opus-5-5';

export function costOf(usage, m) {
  const [pi, po] = PRICES[m] || PRICES['claude-opus-5-5'];
  if (!usage) return 0;
  const inTok = (usage.input_tokens || 0) + (usage.cache_creation_input_tokens || 0) * 1.25 + (usage.cache_read_input_tokens || 0) * 0.1;
  return (inTok * pi + (usage.output_tokens || 0) * po) / 1e6;
}

export function describeError(e) {
  if (e instanceof Anthropic.AuthenticationError) return 'The API key was rejected (401). Check it in Settings → AI and limits.';
  if (e instanceof Anthropic.PermissionDeniedError) return 'This key has no access to the model (403).';
  if (e instanceof Anthropic.NotFoundError) return 'Model not found (404) - check the model name.';
  if (e instanceof Anthropic.RateLimitError) return 'Rate limited (429) - try again in a minute.';
  if (e instanceof Anthropic.APIError) return `Anthropic API error ${e.status}: ${e.message}`;
  if (e instanceof Anthropic.APIConnectionError) return 'Could not reach the Anthropic API (network).';
  return e?.message || String(e);
}

export async function test(override = {}) {
  const m = model(override);
  try {
    const r = await client(override).messages.create({
      model: m, max_tokens: 1024, output_config: { effort: 'low' },
      messages: [{ role: 'user', content: 'Reply with exactly: ready' }],
    });
    const text = r.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
    return { ok: true, model: r.model, detail: `${r.model} answered "${text.slice(0, 40)}"` };
  } catch (e) {
    return { ok: false, model: m, detail: describeError(e) };
  }
}

/** One structured call. `files` may contain {name, mediaType: 'application/pdf', base64}. */
export async function generateJSON({ system, prompt, schema, files = [], effort }) {
  const m = model();
  const content = [
    ...files.map((f) => ({ type: 'document', source: { type: 'base64', media_type: f.mediaType, data: f.base64 }, title: f.name })),
    { type: 'text', text: prompt },
  ];
  const r = await client().messages.parse({
    model: m,
    max_tokens: 16000,
    system,
    output_config: { format: jsonSchemaOutputFormat(schema), effort: effort || loadConfig().ai.effort || 'high' },
    messages: [{ role: 'user', content }],
  });
  if (r.stop_reason === 'refusal') throw new Error('Claude declined this request');
  if (r.parsed_output == null) throw new Error('Claude returned output that did not match the schema');
  return { data: r.parsed_output, cost: costOf(r.usage, m) };
}

/**
 * Streaming tool loop over Forge's tools. messages is mutated (full assistant content is appended).
 * onEvent receives: {kind:'delta'|'text'|'tool_use'|'tool_result'|'usage', ...}
 */
export async function agentLoop({ system, messages, onEvent = () => {}, maxIterations = 40, signal, compaction = false }) {
  const m = model();
  const c = client();
  let cost = 0;
  let finalText = '';
  let jsonRetries = 0;
  for (let i = 0; i < maxIterations; i++) {
    if (signal?.aborted) throw new Error('stopped by you');
    const stream = c.beta.messages.stream({
      model: m,
      max_tokens: 64000,
      system,
      thinking: { type: 'adaptive' },
      output_config: { effort: loadConfig().ai.effort || 'high' },
      betas: compaction ? ['server-side-fallback-2026-07-01', 'compact-2026-01-12'] : ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // if a safety classifier declines, the API retries on a fallback model
      ...(compaction ? { context_management: { edits: [{ type: 'compact_20260112' }] } } : {}),
      tools: TOOL_DEFS,
      cache_control: { type: 'ephemeral' },
      messages,
    }, { signal });
    stream.on('text', (d) => onEvent({ kind: 'delta', text: d }));
    let msg;
    try {
      msg = await stream.finalMessage();
      jsonRetries = 0;
    } catch (e) {
      if (e instanceof Anthropic.APIError || signal?.aborted || jsonRetries++ >= 2) throw e;
      continue; // unparseable streamed tool input or dropped connection: re-issue the turn
    }
    cost += costOf(msg.usage, msg.model || m);
    onEvent({ kind: 'usage', cost });
    for (const b of msg.content) {
      if (b.type === 'text' && b.text.trim()) { finalText = b.text; onEvent({ kind: 'text', text: b.text }); }
    }
    if (msg.stop_reason === 'refusal') throw new Error('Claude declined this request');
    if (msg.stop_reason === 'pause_turn') { messages.push({ role: 'assistant', content: msg.content }); continue; }
    const calls = msg.content.filter((b) => b.type === 'tool_use');
    messages.push({ role: 'assistant', content: msg.content });
    if (!calls.length || msg.stop_reason === 'end_turn') return { text: finalText, cost };
    if (msg.stop_reason === 'max_tokens') throw new Error('reply cut off at max_tokens');
    const results = [];
    for (const call of calls) {
      onEvent({ kind: 'tool_use', id: call.id, name: call.name, input: summarize(call.input) });
      try {
        const out = await executeTool(call.name, call.input);
        results.push({ type: 'tool_result', tool_use_id: call.id, content: out });
        onEvent({ kind: 'tool_result', id: call.id, is_error: false, text: out.slice(0, 2500) });
      } catch (e) {
        results.push({ type: 'tool_result', tool_use_id: call.id, content: e.message, is_error: true });
        onEvent({ kind: 'tool_result', id: call.id, is_error: true, text: e.message });
      }
    }
    messages.push({ role: 'user', content: results });
  }
  throw new Error(`stopped after ${maxIterations} tool rounds`);
}

function summarize(input) {
  if (!input) return '';
  if (input.command) return input.command;
  if (input.path && input.contents !== undefined) return `${input.path} (write, ${input.contents.length} chars)`;
  if (input.path && input.old_text !== undefined) return `${input.path} (edit)`;
  if (input.method) return `${input.method} ${input.path}`;
  return input.path || JSON.stringify(input).slice(0, 200);
}
