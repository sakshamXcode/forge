// Runs assessment code (Python or JavaScript) against tests in an isolated subprocess.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from './proc.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PY_HARNESS = path.join(HERE, 'harness', 'py_runner.py');
const JS_HARNESS = path.join(HERE, 'harness', 'js_runner.mjs');

export const PYTHON = process.env.FORGE_PYTHON || 'python';

/**
 * @param {{lang: 'python'|'javascript', code: string, tests: {name: string, code: string}[], timeoutMs?: number}} opts
 * @returns {Promise<{passed: number, total: number, allPassed: boolean, compile_error: string|null,
 *   tests: {name: string, ok: boolean, error?: string}[], stdout: string, timedOut: boolean, stderr: string}>}
 */
export async function runCode({ lang, code, tests, timeoutMs = 12000 }) {
  const isPy = lang === 'python';
  const cmd = isPy ? PYTHON : process.execPath;
  const args = isPy ? ['-I', PY_HARNESS] : [JS_HARNESS];
  const { out, err, timedOut, error } = await run(cmd, args, { input: JSON.stringify({ code, tests }), timeoutMs, keep: 4_000_000, stopAt: 2_000_000 });
  if (error) return fail(tests, `Could not start ${cmd}: ${error}`);
  if (timedOut) return { ...fail(tests, `Timed out after ${Math.round(timeoutMs / 1000)}s (infinite loop?)`), timedOut: true };
  const marker = out.lastIndexOf('__FORGE_RESULT__');
  if (marker === -1) return fail(tests, (err || out || 'No result from runner').slice(-1500));
  let parsed;
  try { parsed = JSON.parse(out.slice(marker + '__FORGE_RESULT__'.length)); } catch (e) { return fail(tests, `Bad runner output: ${e.message}`); }
  const t = parsed.tests || [];
  const passed = t.filter((x) => x.ok).length;
  const total = parsed.compile_error ? (tests || []).length : t.length;
  return {
    passed: parsed.compile_error ? 0 : passed,
    total,
    allPassed: !parsed.compile_error && total > 0 && passed === total,
    compile_error: parsed.compile_error || null,
    tests: parsed.compile_error ? (tests || []).map((x) => ({ name: x.name, ok: false, error: 'not run (your code failed to load)' })) : t,
    stdout: parsed.stdout || '',
    timedOut: false,
    stderr: err.slice(-2000),
  };
}

function fail(tests, message) {
  return {
    passed: 0,
    total: (tests || []).length,
    allPassed: false,
    compile_error: message,
    tests: (tests || []).map((x) => ({ name: x.name, ok: false, error: 'not run' })),
    stdout: '',
    timedOut: false,
    stderr: '',
  };
}
