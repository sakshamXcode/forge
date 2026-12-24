// API-key engine tests against a local fake of the Messages API (no network, no key, no cost).
import { test, before, after } from 'node:test';
import { tmpDir } from './tmp.mjs';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const tmp = tmpDir('forge-ai-');
const repo = path.join(tmp, 'repo');
fs.mkdirSync(repo);
process.env.FORGE_STATE_DIR = path.join(tmp, 'state');
process.env.FORGE_NO_NOTIFY = '1';
process.env.FORGE_NO_CONTENTGEN = '1';

const requests = [];
let server;
let turn = 0;

function sse(res, events) {
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  for (const e of events) res.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`);
  res.end();
}
const start = (id) => ({ type: 'message_start', message: { id, type: 'message', role: 'assistant', model: 'claude-opus-5-5', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 100, output_tokens: 0 } } });
const stop = (reason) => [{ type: 'message_delta', delta: { stop_reason: reason, stop_sequence: null }, usage: { output_tokens: 50 } }, { type: 'message_stop' }];

before(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => { body += d; });
    req.on('end', () => {
      const j = JSON.parse(body || '{}');
      requests.push({ headers: req.headers, body: j });
      if (req.headers['x-api-key'] !== 'sk-test' && req.headers.authorization !== 'Bearer sk-test') { res.writeHead(401, { 'content-type': 'application/json' }); res.end(JSON.stringify({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } })); return; }
      if (!j.stream) {
        const isJson = j.output_config?.format;
        res.writeHead(200, { 'content-type': 'application/json' });
        res.end(JSON.stringify({ id: 'msg_0', type: 'message', role: 'assistant', model: j.model, stop_reason: 'end_turn', stop_sequence: null,
          content: [{ type: 'text', text: isJson ? JSON.stringify({ ideas: ['a', 'b'] }) : 'ready' }], usage: { input_tokens: 10, output_tokens: 5 } }));
        return;
      }
      turn++;
      if (turn === 1) {
        const input = JSON.stringify({ path: path.join(repo, 'hello.txt'), contents: 'written by the fake model' });
        sse(res, [start('msg_1'),
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'Writing the file.' } },
          { type: 'content_block_stop', index: 0 },
          { type: 'content_block_start', index: 1, content_block: { type: 'tool_use', id: 'toolu_1', name: 'write_file', input: {} } },
          { type: 'content_block_delta', index: 1, delta: { type: 'input_json_delta', partial_json: input } },
          { type: 'content_block_stop', index: 1 }, ...stop('tool_use')]);
      } else {
        sse(res, [start('msg_2'),
          { type: 'content_block_start', index: 0, content_block: { type: 'text', text: '' } },
          { type: 'content_block_delta', index: 0, delta: { type: 'text_delta', text: 'DONE test' } },
          { type: 'content_block_stop', index: 0 }, ...stop('end_turn')]);
      }
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  process.env.ANTHROPIC_BASE_URL = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('connection test reports a bad key clearly and a good key as ready', async () => {
  const api = await import('../server/ai/anthropic.js');
  const bad = await api.test({ apiKey: 'sk-wrong' });
  assert.equal(bad.ok, false);
  assert.match(bad.detail, /rejected/);
  const good = await api.test({ apiKey: 'sk-test' });
  assert.equal(good.ok, true);
});

test('structured JSON call returns parsed output', async () => {
  const C = await import('../server/config.js');
  C.writeSecrets({ anthropicApiKey: 'sk-test' });
  C.patchConfig({ ai: { provider: 'anthropic-api' }, repo });
  const ai = await import('../server/ai/index.js');
  const r = await ai.generateJSON({ prompt: 'x', schema: { type: 'object', properties: { ideas: { type: 'array', items: { type: 'string' } } }, required: ['ideas'], additionalProperties: false } });
  assert.deepEqual(r.data, { ideas: ['a', 'b'] });
  const last = requests.at(-1).body;
  assert.equal(last.model, 'claude-opus-5-5');
  assert.ok(last.output_config.format, 'schema sent as output_config.format');
});

test('agent loop runs a tool, feeds the result back and finishes', async () => {
  const ai = await import('../server/ai/index.js');
  const events = [];
  const r = await ai.runTask({ prompt: 'write a file', onEvent: (e) => events.push(e) });
  assert.equal(fs.readFileSync(path.join(repo, 'hello.txt'), 'utf8'), 'written by the fake model');
  assert.match(r.text, /DONE/);
  assert.ok(events.some((e) => e.kind === 'tool_use' && e.name === 'write_file'));
  const second = requests.at(-1).body;
  const toolResult = second.messages.at(-1).content[0];
  assert.equal(toolResult.type, 'tool_result');
  assert.equal(toolResult.tool_use_id, 'toolu_1');
  assert.ok(requests.at(-1).headers['anthropic-beta'].includes('server-side-fallback'));
});

test('tools refuse paths outside Forge and the repo, and secrets', async () => {
  const { executeTool } = await import('../server/ai/tools.js');
  await assert.rejects(executeTool('read_file', { path: 'C:/Windows/win.ini' }), /outside/);
  await assert.rejects(executeTool('read_file', { path: path.join(process.env.FORGE_STATE_DIR, '..', 'state', 'secrets.json') }), /outside|not allowed/);
  assert.match(await executeTool('run_command', { command: 'echo not-allowed' }), /refused/);
  assert.match(await executeTool('run_command', { command: 'node tools/validate.mjs && echo chained' }), /refused/);
});
