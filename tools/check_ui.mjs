// node tools/check_ui.mjs <output folder> [scenario ...] - opens a throwaway copy of Forge in headless Edge/Chrome, walks the UI,
// saves screenshots and fails on any script error. Never touches the real state. Scenarios: pages today tour plan bar focus fuel learn dark
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'forge-ui'));
const want = process.argv.slice(3);
const PORT = 8781 + Math.floor(Math.random() * 8);
const BASE = `http://127.0.0.1:${PORT}`;
const EXE = process.env.BROWSER_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = fs.mkdtempSync(path.join(os.tmpdir(), 'forge-ui-state-'));
const SKIP = new Set(['secrets.json', 'mentor.json', 'chat', 'logs', 'launcher.pid', 'STOP', 'backups', 'fuel.json', 'focus.json']);
for (const f of fs.readdirSync(path.join(ROOT, 'state'))) if (!SKIP.has(f)) fs.cpSync(path.join(ROOT, 'state', f), path.join(state, f), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
if (want.includes('progress')) { // same sample history the tutorial uses
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'tutorial', 'make.mjs'), 'utf8').match(/export function demoHistory\(dir\) \{[\s\S]*?\n\}/)[0].replace('export ', '');
  new Function('fs', 'path', 'ROOT', `${src}; return demoHistory;`)(fs, path, ROOT)(state);
}

const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' } });
const errors = [];
const browser = await puppeteer.launch({ executablePath: EXE, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--use-angle=d3d11'], defaultViewport: { width: 1440, height: 900 } });
async function tab({ theme = 'light', fuel = false } = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${new URL(p.url()).pathname}: ${e.message}`));
  p.on('response', (r) => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
  await p.evaluateOnNewDocument((t) => { localStorage.setItem('forge.theme', t); localStorage.setItem('forge.tour.seen', '1'); }, theme);
  if (!fuel) await fetch(`${BASE}/api/fuel`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"auto":false}' });
  return p;
}
const shot = (p, n) => p.screenshot({ path: path.join(OUT, `${n}.png`) });
const open = async (p, u, ms = 1900) => { const from = p.url().replace(BASE, ''); await p.goto(BASE + u, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch((e) => { throw new Error(`${from} -> ${u}: ${e.message}`); }); await sleep(ms); };
const say = async (p, t, ms = 900) => { await p.click('.mb-in'); await p.keyboard.type(t); await p.keyboard.press('Enter'); await sleep(ms); };

const S = {
  async pages() { const p = await tab(); for (const u of ['/', '/learn', '/build', '/assess', '/plan', '/codemap', '/progress', '/settings', '/howto', '/fuel']) { await open(p, u, 1700); await p.waitForNetworkIdle({ idleTime: 400, timeout: 4000 }).catch(() => {}); if (!(await p.waitForSelector('.earth.on', { timeout: 5000 }).catch(() => null))) errors.push(`${u}: the planet did not appear`); await shot(p, `page${u.replace(/\W/g, '-')}`); } },
  async dark() { const p = await tab({ theme: 'dark' }); for (const u of ['/', '/learn', '/settings']) { await open(p, u, 1700); await shot(p, `dark${u.replace(/\W/g, '-')}`); } },
  async today() {
    const p = await tab(); await open(p, '/', 2600); await shot(p, 'today-1');
    await p.evaluate(() => scrollTo(0, innerHeight - 60)); await sleep(4000); await shot(p, 'today-2');
    await p.evaluate(() => { scrollTo(0, 0); import('/app.js').then((m) => m.celebrate(1)); }); await sleep(1500); await shot(p, 'today-3-celebrate');
    if (!(await p.$('.cheer'))) errors.push('celebrate: nothing shown');
  },
  async tour() { // every step of the guided tour must point at something that is really on its page
    const src = fs.readFileSync(path.join(ROOT, 'public', 'app.js'), 'utf8').match(/const TOUR = (\[[\s\S]*?\n\]);/)[1];
    const steps = new Function(`return ${src}`)(); const p = await tab(); let at = '';
    for (const s of steps) {
      if (s.page !== at) { at = s.page; await open(p, at, 1500); }
      const found = !s.sel || await p.evaluate((q) => [].concat(q).some((x) => { const r = document.querySelector(x)?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0; }), s.sel);
      if (!found) errors.push(`tour: "${s.title}" points at nothing (${s.sel}) on ${s.page}`);
    }
  },
  async plan() { // spin the globe, choose a day from the list, see its card and the planet turning there
    const p = await tab(); await open(p, '/plan', 1200); await p.waitForSelector('.earth.on', { timeout: 15000 }).catch(() => errors.push('plan: the planet did not appear'));
    await sleep(2200); await shot(p, 'plan-1');
    const where = () => p.$eval('.pin', (e) => e.style.transform);
    const a = await where(); await p.mouse.move(950, 450); await p.mouse.down(); await p.mouse.move(760, 430, { steps: 8 }); await p.mouse.up(); await sleep(700);
    if ((await where()) === a) errors.push('plan: dragging did not turn the planet');
    await p.$eval('.tile[data-day="41"]', (e) => e.click()); await sleep(2400); await shot(p, 'plan-2-day41');
    const t = await p.$eval('#card', (e) => e.innerText); if (!/Day 41/.test(t)) errors.push(`plan: the card shows ${t.slice(0, 60)}`);
  },
  async progress() { // sample answers, notes and focus time in the throwaway copy
    const p = await tab();
    for (const [l, t] of [['py', 'venv = one private toolbox per project.\nActivate it before pip install, every time.'], ['react', 'const by default. let only when it really changes. Never var.'], ['stack', 'git add chooses, git commit saves, git push shares.']]) await fetch(`${BASE}/api/notes/1`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: JSON.stringify({ lesson: l, text: t }) });
    await open(p, '/progress', 2200); await p.hover('.cols button:nth-of-type(10)'); await sleep(300);
    await p.screenshot({ path: path.join(OUT, 'progress-full.png'), fullPage: true });
  },
  async bar() {
    const p = await tab(); await open(p, '/learn');
    await p.keyboard.down('Control'); await p.keyboard.press('k'); await p.keyboard.up('Control'); await sleep(700); await shot(p, 'bar-1-open');
    await p.keyboard.type('set'); await sleep(200); await shot(p, 'bar-2-suggest');
    for (let i = 0; i < 3; i++) await p.keyboard.press('Backspace');
    await say(p, 'am i on track?'); await say(p, 'take tomorrow off', 700); await shot(p, 'bar-3-instant');
    await sleep(1500); await say(p, 'open the plan', 2600); await shot(p, 'bar-4-navigated');
    const at = new URL(p.url()).pathname; if (at !== '/plan') errors.push(`bar: "open the plan" went to ${at}`);
    await fetch(`${BASE}/api/ui`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: JSON.stringify({ action: 'highlight', target: '.tile.current', text: 'You are here' }) });
    await sleep(1300); await shot(p, 'bar-5-controlled');
  },
  async focus() {
    const p = await tab(); await open(p, '/'); await p.click('#timerBtn'); await sleep(1100); await shot(p, 'focus-1-pick');
    await p.click('[data-again="25"]'); await sleep(2200); await shot(p, 'focus-2-running');
    await p.click('[data-min]'); await sleep(700); await open(p, '/build', 2200); await shot(p, 'focus-3-pill');
    const v = await p.$eval('#timerVal', (e) => e.textContent); if (!/^2[45]:/.test(v)) errors.push(`focus: countdown not in the top bar after navigation (${v})`);
  },
  async fuel() {
    const p = await tab({ fuel: true }); await fetch(`${BASE}/api/focus/stop`, { method: 'POST', headers: { 'x-forge': '1' } }); await fetch(`${BASE}/api/fuel`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"auto":true}' });
    await open(p, '/', 1500); await p.waitForSelector('.fuel-ov', { timeout: 6000 }).catch(() => {}); await sleep(2600); if (!(await p.$('.fuel-ov'))) errors.push('fuel: did not play on the first visit of the day'); await shot(p, 'fuel-0');
    for (let i = 1; i <= 8; i++) { await p.keyboard.press('ArrowRight'); await sleep([3].includes(i) ? 5200 : 2300); await shot(p, `fuel-${i}`); }
    await p.keyboard.press('Escape'); await open(p, '/', 2600); if (await p.$('.fuel-ov')) errors.push('fuel: played twice on the same day');
  },
  // Uses Claude (a little plan usage), so it only runs when asked for by name.
  async mentor() {
    const p = await tab(); await open(p, '/build', 2200);
    const t0 = Date.now();
    await say(p, 'Where can I see my commits? Show me on this page, in one sentence.', 0);
    await p.waitForSelector('.mb-spot', { timeout: 100000 }).catch(() => errors.push('mentor: Claude did not highlight anything'));
    await sleep(700); await shot(p, 'mentor-1-spot');
    await p.waitForFunction(() => !document.querySelector('.mb').classList.contains('busy') && document.querySelectorAll('.mb-m.bot').length > 0, { timeout: 100000 }).catch(() => errors.push('mentor: no answer'));
    await sleep(500); await shot(p, 'mentor-2-answer');
    console.log(`mentor answered in ${Math.round((Date.now() - t0) / 1000)}s:`, await p.$$eval('.mb-m.bot', (b) => b.at(-1)?.innerText));
  },
  async learn() {
    const p = await tab(); await open(p, '/learn', 2200);
    const run = await p.$('.runbox [data-run]');
    if (!run) errors.push('learn: no runnable code block'); else { await run.evaluate((b) => b.scrollIntoView({ block: 'center' })); await sleep(400); await run.click(); await sleep(2600); await shot(p, 'learn-run'); const out = await p.$eval('.runbox .run-out', (e) => e.textContent); if (!out.trim()) errors.push('learn: run printed nothing'); }
  },
};
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await sleep(250); }
  for (const f of ['/api/state', '/api/plan', '/app.css', '/img/marble.webp']) await fetch(BASE + f).then((r) => r.arrayBuffer()).catch(() => {}); // warm up before timing anything
  const names = want.length ? want : Object.keys(S).filter((n) => !['mentor', 'progress'].includes(n));
  const serial = names.filter((n) => n === 'fuel'); // fuel flips the shared auto-play setting, so it runs alone
  await Promise.all(names.filter((n) => n !== 'fuel').map((n) => S[n]().catch((e) => errors.push(`${n}: ${e.message.split('\n')[0]}`))));
  for (const n of serial) await S[n]().catch((e) => errors.push(`${n}: ${e.message.split('\n')[0]}`));
} finally { await browser.close(); server.kill(); await sleep(300); fs.rmSync(state, { recursive: true, force: true }); }
console.log(errors.length ? `PROBLEMS\n${[...new Set(errors)].join('\n')}` : 'no errors', `\nscreenshots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
