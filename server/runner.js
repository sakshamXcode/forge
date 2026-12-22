// Runs assessment code (Python or JavaScript) against tests in an isolated subprocess.
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PY_HARNESS = path.join(HERE, 'harness', 'py_runner.py');
const JS_HARNESS = path.join(HERE, 'harness', 'js_runner.mjs');

export const PYTHON = process.env.FORGE_PYTHON || 'python';

/**
 * @param {{lang: 'python'|'javascript', code: string, tests: {name: string, code: string}[], timeoutMs?: number}} opts
 * @returns {Promise<{passed: number, total: number, allPassed: boolean, compile_error: string|null,
 *   tests: {name: string, ok: boolean, error?: string}[], stdout: string, timedOut: boolean, stderr: string}>}
 */
export function runCode({ lang, code, tests, timeoutMs = 12000 }) {
  return new Promise((resolve) => {
    const isPy = lang === 'python';
    const cmd = isPy ? PYTHON : process.execPath;
    const args = isPy ? ['-I', PY_HARNESS] : [JS_HARNESS];
    let child;
    try {
      child = spawn(cmd, args, { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch (e) {
      resolve(fail(tests, `Could not start ${cmd}: ${e.message}`));
      return;
    }
    let out = '';
    let err = '';
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { child.kill(); } catch { /* ignore */ } }, timeoutMs);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', (d) => { out += d; if (out.length > 2_000_000) { try { child.kill(); } catch { /* */ } } });
    child.stderr.on('data', (d) => { err += d; });
    child.on('error', (e) => { clearTimeout(timer); resolve(fail(tests, `Runner error: ${e.message}`)); });
    child.on('close', () => {
      clearTimeout(timer);
      const marker = out.lastIndexOf('__FORGE_RESULT__');
      if (timedOut) {
        const r = fail(tests, `Timed out after ${Math.round(timeoutMs / 1000)}s (infinite loop?)`);
        r.timedOut = true;
        resolve(r);
        return;
      }
      if (marker === -1) {
        resolve(fail(tests, (err || out || 'No result from runner').slice(-1500)));
        return;
      }
      let parsed;
      try { parsed = JSON.parse(out.slice(marker + '__FORGE_RESULT__'.length)); } catch (e) {
        resolve(fail(tests, `Bad runner output: ${e.message}`));
        return;
      }
      const t = parsed.tests || [];
      const passed = t.filter((x) => x.ok).length;
      const total = parsed.compile_error ? (tests || []).length : t.length;
      resolve({
        passed: parsed.compile_error ? 0 : passed,
        total,
        allPassed: !parsed.compile_error && total > 0 && passed === total,
        compile_error: parsed.compile_error || null,
        tests: parsed.compile_error ? (tests || []).map((x) => ({ name: x.name, ok: false, error: 'not run (your code failed to load)' })) : t,
        stdout: parsed.stdout || '',
        timedOut: false,
        stderr: err.slice(-2000),
      });
    });
    child.stdin.on('error', () => { /* child may exit early */ });
    child.stdin.end(JSON.stringify({ code, tests }));
  });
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
