// Forge code runner (JavaScript).
// Reads {"code": str, "tests": [{"name", "code"}]} on stdin; runs code in a vm context,
// then each test (wrapped in an async function so `await` works); prints __FORGE_RESULT__{json}.
import vm from 'node:vm';
import assert from 'node:assert';

let input = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (d) => { input += d; });
process.stdin.on('end', async () => {
  const payload = JSON.parse(input || '{}');
  const logs = [];
  const fmt = (a) => (typeof a === 'string' ? a : (() => { try { return JSON.stringify(a); } catch { return String(a); } })());
  const fakeConsole = {
    log: (...a) => logs.push(a.map(fmt).join(' ')),
    error: (...a) => logs.push(a.map(fmt).join(' ')),
    warn: (...a) => logs.push(a.map(fmt).join(' ')),
    info: (...a) => logs.push(a.map(fmt).join(' ')),
  };
  const ctx = vm.createContext({
    console: fakeConsole, assert, setTimeout, clearTimeout, setInterval, clearInterval,
    structuredClone, URL, URLSearchParams, TextEncoder, TextDecoder, queueMicrotask,
  });
  const res = { compile_error: null, tests: [], stdout: '' };
  try {
    vm.runInContext(payload.code || '', ctx, { filename: 'your-code.js', timeout: 4000 });
  } catch (e) {
    res.compile_error = `${e && e.name ? e.name : 'Error'}: ${e && e.message ? e.message : String(e)}`.slice(0, 1500);
  }
  if (!res.compile_error) {
    for (const t of payload.tests || []) {
      const name = t.name || 'test';
      try {
        const wrapped = `(async () => {\n${t.code}\n})()`;
        const p = vm.runInContext(wrapped, ctx, { filename: `test ${name}`, timeout: 4000 });
        await Promise.race([
          p,
          new Promise((_, rej) => setTimeout(() => rej(new Error('Test timed out after 4s')), 4000)),
        ]);
        res.tests.push({ name, ok: true });
      } catch (e) {
        let msg = e && e.message ? e.message : String(e);
        if (e && e.code === 'ERR_ASSERTION') msg = `AssertionError: ${msg}`;
        else if (e && e.name) msg = `${e.name}: ${msg}`;
        res.tests.push({ name, ok: false, error: msg.slice(0, 600) });
      }
    }
  }
  res.stdout = logs.join('\n').slice(-4000);
  process.stdout.write('\n__FORGE_RESULT__' + JSON.stringify(res));
  process.exit(0);
});
