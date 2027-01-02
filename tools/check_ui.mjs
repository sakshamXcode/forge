// node tools/check_ui.mjs <output folder> [scenario ...] - opens a throwaway copy of Forge in headless Edge/Chrome, walks the UI,
// saves screenshots and fails on any script error. Never touches the real state. Scenarios: pages today tour plan bar focus fuel learn study notes memory resume dark router door
import fs from 'node:fs';
import { tmpDir } from '../tests/tmp.mjs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { execFileSync, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'forge-ui'));
const want = process.argv.slice(3);
const PORT = 8600 + Math.floor(Math.random() * 150); // several parts may run side by side
const BASE = `http://127.0.0.1:${PORT}`;
const EXE = process.env.BROWSER_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = tmpDir('forge-ui-state-'); const project = tmpDir('forge-ui-repo-');
const SKIP = new Set(['secrets.json', 'mentor.json', 'chat', 'logs', 'launcher.pid', 'STOP', 'backups', 'fuel.json', 'focus.json', 'revision.json', 'pointers.json', 'pointers.json.bak', 'memory.json', 'memory.json.bak']);
for (const f of fs.readdirSync(path.join(ROOT, 'state'))) if (!SKIP.has(f)) fs.cpSync(path.join(ROOT, 'state', f), path.join(state, f), { recursive: true });
fs.mkdirSync(OUT, { recursive: true });
if (want.includes('progress')) { // same sample history the tutorial uses
  const src = fs.readFileSync(path.join(ROOT, 'tools', 'tutorial', 'make.mjs'), 'utf8').match(/export function demoHistory\(dir\) \{[\s\S]*?\n\}/)[0].replace('export ', '');
  new Function('fs', 'path', 'ROOT', `${src}; return demoHistory;`)(fs, path, ROOT)(state);
}

if (want.includes('resume') && !fs.existsSync(path.join(state, 'resume', 'bank.md'))) { // no notes on this computer: the example from the documentation
  fs.mkdirSync(path.join(state, 'resume'), { recursive: true });
  fs.writeFileSync(path.join(state, 'resume', 'bank.md'), /^````markdown\r?\n([\s\S]*?)^````/m.exec(fs.readFileSync(path.join(ROOT, 'docs', 'RESUME_BANK.md'), 'utf8'))[1]);
}
const door = !want.length || want.includes('door'); // the Mentor's questions before Forge opens: only that scenario switches them on
{
  const at = (f) => path.join(state, f); const read = (f) => JSON.parse(fs.readFileSync(at(f), 'utf8')); const cfg = read('config.json');
  // their project is only looked at in a copy, without the packages: the editor and its terminal work in there
  const mine = path.join(project, path.basename(cfg.repo || 'product') || 'product'); const HEAVY = /(^|[\\/])(node_modules|\.?my?env|\.venv|venv|dist|\.next|__pycache__)$/;
  if (cfg.repo && fs.existsSync(path.join(cfg.repo, '.git'))) { const from = fs.realpathSync(cfg.repo); fs.cpSync(from, mine, { recursive: true, filter: (f) => !HEAVY.test(path.relative(from, f)) }); } else { fs.mkdirSync(mine, { recursive: true }); execFileSync('git', ['init', '-q', '-b', 'main', mine]); }
  try { execFileSync('git', ['-C', mine, 'remote', 'remove', 'origin'], { stdio: 'ignore' }); } catch { /* it has none */ }
  fs.mkdirSync(path.join(mine, 'walk'), { recursive: true }); fs.writeFileSync(path.join(mine, 'walk', 'cakes.py'), 'import json\n\n\ndef read_cakes(path: int) -> list[dict]:\n    cakes = json.loads(path)\n    return cakes\n'); cfg.repo = mine;
  fs.writeFileSync(at('config.json'), JSON.stringify({ ...cfg, revision: { everyDays: 0 } }));
  if (door) {
    const old = new Date(Date.now() - 5 * 86400000).toISOString(); const p = read('progress.json');
    const day = (p.days[1] ||= { lessons: {}, steps: {}, checks: {}, manual: {}, waived: {}, mentor: null, rounds: {} });
    for (const l of ['easy', 'medium', 'hard']) day.rounds[l] = { attempts: [], best: 1, ...day.rounds[l], passed: true, passedAt: old };
    fs.writeFileSync(at('progress.json'), JSON.stringify({ ...p, activity: {}, srs: [{ qid: 'd01-e1', day: 1, level: 'easy', box: 1, due: old.slice(0, 10) }] }));
  }
}
// Notes and Memory ask Claude for an explanation. Here a stand-in writes it, so that a walk never uses the plan.
let claude = null; const told = [];
if (!want.length || want.includes('notes') || want.includes('memory') || door) {
  claude = http.createServer((req, res) => { let body = ''; req.on('data', (d) => { body += d; }); req.on('end', () => setTimeout(() => {
    // Memory: one card that is solved, one that is open, one message without a doubt. Writing one card again: the solved one.
    const card = (settled) => ({ title: settled ? '`Set` or object' : 'Clean every word', asked: 'You asked why it does not work.', unclear: 'That a `Set` has no keys.', solved: 'An object puts a list under a name.', settled, remember: 'A `Set` holds values, an object maps names to values.', hook: 'A bag, or a cupboard with labels.', example: 'const o = {};\no.python = ["a"];\nconsole.log(o);', lang: 'javascript' });
    const memory = body.includes('"cards"') ? { cards: [{ same_as: '', messages: [1], ...card(true) }, { same_as: '', messages: [2], ...card(false) }], other: [3], pattern: 'You reach for the container you know first. Ask what has to hang under a name.' } : body.includes('"settled"') ? card(true) : null;
    told.push(body); const text = JSON.stringify(memory || { title: '`Set` or object: which holds lists', key: 'A `Set` only remembers which values it has seen; an object puts something under a name.', works: 'A `Set` is a bag: you can add a value and ask whether it is there, but nothing can hang under it. An object has keys, and every key points to a value of its own, for example a list. That is why `{}` can hold `python: ["a", "b"]` and a `Set` cannot.', example: 'const o = {};\no["python"] ??= [];      // no list yet, so make one\no["python"].push("a");\nconsole.log(o);           // { python: ["a"] }', lang: 'javascript', why: 'You meet this every time something has to be grouped: jobs by skill, orders by customer. Ask yourself whether you need "is it there" or "what belongs to it".' });
    res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id: 'm', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', stop_sequence: null, content: [{ type: 'text', text }], usage: { input_tokens: 1, output_tokens: 1 } })); }, 900)); });
  await new Promise((r) => claude.listen(0, '127.0.0.1', r)); const f = path.join(state, 'config.json'); const cfg = JSON.parse(fs.readFileSync(f, 'utf8'));
  fs.writeFileSync(f, JSON.stringify({ ...cfg, ai: { ...cfg.ai, provider: 'anthropic-api' } })); fs.writeFileSync(path.join(state, 'secrets.json'), '{"anthropicApiKey":"sk-test"}');
}
const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], { cwd: ROOT, windowsHide: true, stdio: 'ignore', env: { ...process.env, FORGE_STATE_DIR: state, FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '', ...(claude ? { ANTHROPIC_BASE_URL: `http://127.0.0.1:${claude.address().port}` } : {}) } });
const errors = [];
const browser = await puppeteer.launch({ executablePath: EXE, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--enable-gpu', '--use-angle=d3d11'], defaultViewport: { width: 1440, height: 900 } });
async function tab({ theme = 'light', fuel = false } = {}) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push(`${new URL(p.url()).pathname}: ${e.message}`));
  p.on('response', (r) => { if (r.status() >= 400 && !(r.status() === 409 && errors.allow409 && r.url().endsWith('/api/repo/save'))) errors.push(`${r.status()} ${r.url().replace(BASE, '')}`); });
  await p.evaluateOnNewDocument((t) => { localStorage.setItem('forge.theme', t); localStorage.setItem('forge.tour.seen', '1'); }, theme);
  if (!fuel) await fetch(`${BASE}/api/fuel`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"auto":false}' });
  return p;
}
const shot = (p, n) => p.screenshot({ path: path.join(OUT, `${n}.png`) });
const open = async (p, u, ms = 1900) => { const from = p.url().replace(BASE, ''); await p.goto(BASE + u, { waitUntil: 'domcontentloaded', timeout: 12000 }).catch((e) => { throw new Error(`${from} -> ${u}: ${e.message}`); }); await sleep(ms); };
const say = async (p, t, ms = 900) => { await p.click('.mb-in'); await p.keyboard.type(t); await p.keyboard.press('Enter'); await sleep(ms); };

const S = {
  async pages() { await Promise.all([['/', '/learn', '/build', '/assess', '/resume', '/interview', '/commits'], ['/plan', '/notes', '/memory', '/codemap', '/progress', '/settings', '/howto', '/fuel']].map(async (list) => { const p = await tab(); for (const u of list) { await open(p, u, 1700); await p.waitForNetworkIdle({ idleTime: 400, timeout: 4000 }).catch(() => {}); if (!(await p.waitForSelector('.earth.on', { timeout: 5000 }).catch(() => null))) errors.push(`${u}: the planet did not appear`); await shot(p, `page${u.replace(/\W/g, '-')}`); } })); },
  async dark() { const p = await tab({ theme: 'dark' }); for (const u of ['/', '/learn', '/resume', '/settings']) { await open(p, u, 1700); await shot(p, `dark${u.replace(/\W/g, '-')}`); } },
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
      const found = !s.sel || await p.waitForFunction((q) => [].concat(q).some((x) => { const r = document.querySelector(x)?.getBoundingClientRect(); return r && r.width > 0 && r.height > 0; }), { timeout: 4000 }, s.sel).catch(() => null); // the tour waits for it too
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
    await open(p, '/progress', 2200); await p.waitForSelector('.cols button', { timeout: 6000 }).catch(() => shot(p, 'progress-empty')); await p.hover('.cols button:nth-of-type(10)'); await sleep(300);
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
  async router() { // one window for all pages: nothing is rebuilt, nothing left behind acts on the page that follows
    const p = await tab(); const bad = (m) => errors.push(`router: ${m}`);
    await p.evaluateOnNewDocument(() => { // count what must stay constant, and let some answers come late when asked to
      const C = window.count = { Worker: 0, EventSource: 0, timers: new Set() };
      for (const k of ['Worker', 'EventSource']) { const Real = window[k]; window[k] = class extends Real { constructor(...a) { super(...a); if (/earth|chat\/stream/.test(String(a[0]))) C[k] += 1; } }; } // the planet and the news; the editor and a terminal have their own
      const { setInterval: on, clearInterval: off, fetch: get } = window;
      window.setInterval = (f, ms) => { const t = on(f, ms); if (!new Error().stack.includes('/vendor/')) C.timers.add(t); return t; }; window.clearInterval = (t) => { C.timers.delete(t); off(t); };
      window.fetch = async (u, o) => { const r = await get(u, o); if (window.slow && /api\/(day|plan|insights)/.test(u)) await new Promise((ok) => setTimeout(ok, 700)); return r; };
    });
    // something only that page has: the address changes at the click, while the page before is still there
    const HAS = { '/': '.stage .clock', '/fuel': '#grid .fuel-tile', '/learn': '.sr .lesson', '/build': ':is(html.coding .wc-tabs)', '/assess': '.stepper, .q', '/resume': '#paper, .dropz', '/interview': '#mock, .empty', '/commits': '#list', '/notes': '#list .card', '/memory': '#list .card', '/plan': '#card h2', '/progress': '.pg', '/codemap': '.cmap, main .empty-map', '/settings': '#pane .stack', '/howto': '#guide .gsec' };
    const nav = (u) => (['/learn', '/build'].includes(u) ? p.evaluate((to) => { import('/router.js').then((m) => m.go(to)); }, u) : p.click(`.nav-item[href="${u}"]`)); // one menu entry for both, it opens where the evening goes on
    const is = async (u, how) => { // the right page is there, whole, in the same window
      await p.waitForFunction((path, sel) => location.pathname === path && document.querySelector(`main ${sel}`), { timeout: 12000 }, u, HAS[u]).catch(() => {}); // a busy computer may need a while
      const s = await p.evaluate((sel) => ({ at: location.pathname, on: document.querySelector('.nav-item.active')?.dataset.page, has: !!document.querySelector(`main ${sel}`), whole: window.whole === 1, shells: ['.sidebar', '.mb', 'main', '.world canvas'].map((x) => document.querySelectorAll(x).length).join(), title: document.title }), HAS[u]);
      if (s.at !== u || s.on !== (u === '/build' ? '/learn' : u) || !s.has || s.shells !== '1,1,1,1' || !s.title.startsWith('Forge')) bad(`${how}: expected ${u}, got ${JSON.stringify(s)}`); else if (!s.whole) bad(`${how}: ${u} was a full page load`);
    };
    const timers = () => p.evaluate(() => window.count.timers.size);
    await open(p, '/', 2500); await p.evaluate(() => { window.whole = 1; }); const before = await timers();
    for (const u of [...Object.keys(HAS).slice(1), '/']) { await nav(u); await is(u, 'menu'); }
    await sleep(600); if (await timers() !== before) bad(`timers grew from ${before} to ${await timers()} after a walk round all pages`);
    // back and forward, at the place where the page was left
    await nav('/learn'); await is('/learn', 'menu'); await p.evaluate(() => scrollTo(0, 1400)); await sleep(200); await nav('/build'); await is('/build', 'menu');
    if (await p.evaluate(() => scrollY)) bad('a new page did not start at the top');
    await p.goBack(); await is('/learn', 'back'); await sleep(500); const y = await p.evaluate(() => scrollY); if (Math.abs(y - 1400) > 3) bad(`back returned to ${y}px instead of 1400px`);
    await p.goForward(); await is('/build', 'forward');
    // three clicks in a row: only the last page may show; then pages left while their answers are on the way
    await p.evaluate(() => ['/learn', '/plan', '/fuel'].forEach((u) => document.querySelector(`.nav-item[data-page="${u}"]`).click())); await is('/fuel', 'quick clicks');
    await p.evaluate(() => { window.slow = true; }); for (const u of ['/learn', '/plan', '/progress', '/build', '/settings']) { await nav(u); await sleep(120); }
    await is('/settings', 'leaving early'); await sleep(1300); const rest = await p.evaluate(() => ({ at: location.pathname, left: document.querySelectorAll('.lesson, .voyage, .pg, #checks, .monaco-editor').length + (document.documentElement.classList.contains('coding') ? 1 : 0) })); if (rest.left || rest.at !== '/settings') bad(`a page that was left came back: ${JSON.stringify(rest)}`);
    await p.evaluate(() => { window.slow = false; }); await shot(p, 'router-1-settings');
    // places inside a page that appear late
    const go = (u) => p.evaluate((to) => import('/router.js').then((m) => m.go(to)), u);
    await go('/progress#notes'); await is('/progress', 'late hash'); await sleep(400); if (!(await p.$eval('#notes', (e) => { const r = e.getBoundingClientRect(); return r.top < innerHeight - 80; }))) bad('#notes is not in view');
    await go('/settings#ai'); await is('/settings', 'late hash'); if (!(await p.$('#tabs [data-t="ai"].on'))) bad('/settings#ai did not open that tab');
    await say(p, 'open the plan', 1200); await is('/plan', 'Mentor'); if (!(await p.$('.mb-peek.on'))) bad('the Mentor said nothing after opening the plan');
    // the tour, all the way
    await p.evaluate(() => import('/app.js').then((m) => m.startTour(0))); let steps = 0; let of = 0;
    for (let i = 1; i <= 30; i++) {
      const n = await p.waitForFunction((k) => { const m = document.querySelector('.tour-pop .stepn')?.textContent.match(/STEP (\d+) OF (\d+)/); return m && Number(m[1]) === k ? Number(m[2]) : 0; }, { timeout: 7000 }, i).then((h) => h.jsonValue()).catch(() => 0);
      if (!n) { bad(`the tour stopped before step ${i}`); break; }
      steps = i; of = n; if (i === 9) await shot(p, 'router-2-tour'); await p.$eval('.tour-pop [data-n]', (b) => b.click()); if (i === n) break;
    }
    if (steps !== of || await p.$('.tour-pop')) bad(`the tour ended at ${steps} of ${of}`); await is('/howto', 'tour');
    const made = await p.evaluate(() => [window.count.Worker, window.count.EventSource].join()); if (made !== '1,1') bad(`planets and streams made: ${made} instead of 1,1`);
    // F5 on a deep link, and the window still works afterwards
    await go('/plan?day=41'); await is('/plan', 'deep link'); await p.reload({ waitUntil: 'domcontentloaded' }); await p.waitForFunction(() => /Day 41/.test(document.querySelector('#card')?.innerText), { timeout: 6000 }).catch(() => bad('F5 on /plan?day=41 lost the day'));
    await p.evaluate(() => { window.whole = 1; }); await nav('/learn'); await is('/learn', 'after F5'); await shot(p, 'router-3-learn');
  },
  // The door: nothing works until the questions are right. Wrong first, to see the explanation; then the answers from the lesson pack.
  async door() {
    const p = await tab({ theme: process.env.THEME || 'light' }); const bad = (m) => errors.push(`door: ${m}`);
    const ask = (everyDays) => fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: JSON.stringify({ revision: { everyDays } }) }); await ask(1);
    const DAYS = path.join(ROOT, 'curriculum', 'days'); // any finished day can be asked
    const pack = fs.readdirSync(DAYS).filter((f) => /^day-\d+\.json$/.test(f)).flatMap((f) => JSON.parse(fs.readFileSync(path.join(DAYS, f), 'utf8')).assessment?.rounds?.flatMap((r) => r.questions) || []);
    await open(p, '/learn', 1500); await shot(p, 'door-1');
    if (!(await p.$('.door'))) { bad('it is not there'); return; }
    if (await p.$('main .lesson')) bad('the lesson is on the page already');
    await p.keyboard.down('Control'); await p.keyboard.press('k'); await p.keyboard.up('Control'); if (await p.$('.mb.open')) bad('Ctrl K opened the Mentor bar');
    const refused = await p.evaluate(() => fetch('/api/day/1').then((r) => r.status)); if (refused !== 423) bad(`the server answered ${refused}`);
    errors.splice(0, errors.length, ...errors.filter((e) => !e.startsWith('423 '))); // asked for above
    let wrong = false;
    for (let i = 0; i < 9 && (await p.$('.door .prompt')); i++) {
      const shown = await p.evaluate(() => ({ name: document.querySelector('.door [name^=q_]').name.slice(2), options: [...document.querySelectorAll('.door .opt span')].map((x) => x.textContent) })); const q = pack.find((x) => x.id === shown.name);
      const plain = (t) => t.replace(/[`*]/g, ''); const rights = q.type === 'mcq' ? [q.options[q.answer]] : q.type === 'multi' ? q.answers.map((k) => q.options[k]) : [];
      const keys = shown.options.map((o, k) => [String(k + 1), rights.some((r) => plain(r).trim() === o.trim())]);
      if (q.options) { const pick = keys.filter(([, r]) => (wrong ? r : !r)); for (const [k] of wrong ? pick : pick.slice(0, 1)) await p.keyboard.press(k); await p.keyboard.press('Enter'); } else {
        await p.type('.door textarea, .door input', wrong ? q.answers[0] : 'no idea'); await p.keyboard.down('Control'); await p.keyboard.press('Enter'); await p.keyboard.up('Control');
      }
      await p.waitForSelector('.door .verdict', { timeout: 5000 }).catch(() => bad(`no answer to ${q.id}`)); await sleep(500);
      if ((await p.$('.door .verdict.right') !== null) !== wrong) bad(`${q.id} was judged the other way round`);
      if (i < 2) await shot(p, `door-${2 + i}-${wrong ? 'right' : 'wrong'}`);
      if (!wrong) { // the explanation at the door can be kept, and nothing else is offered there
        const e = await p.$('.door .expl p, .door .expl'); await e.click({ count: 3 }); await sleep(300); const menu = await p.$eval('.mb-sel', (b) => ({ on: b.classList.contains('on'), text: b.innerText.trim(), ask: !b.querySelector('form button').hidden }));
        if (!menu.on || menu.text !== 'Add to notes' || menu.ask) bad(`the menu on a selection: ${JSON.stringify(menu)}`);
        await p.click('.mb-sel input'); await p.keyboard.type('the rule'); await shot(p, 'door-note'); await p.keyboard.press('Enter'); await sleep(500); if (!(await p.$('.door .verdict'))) bad('Enter in the small menu went on to the next question'); await p.evaluate(() => document.activeElement.blur());
      }
      wrong = true; await p.keyboard.press('Enter'); await sleep(600);
    }
    await shot(p, 'door-4-in'); await p.keyboard.press('Enter'); await sleep(620); await shot(p, 'door-5-opens'); await sleep(1700); await shot(p, 'door-6-inside');
    if (await p.$('.door')) bad('it did not open'); if (!(await p.$('main .lesson'))) bad('the lesson did not appear');
    if (await p.evaluate(() => [...document.body.children].some((x) => x.inert))) bad('the page is still blocked');
    const kept = await (await fetch(`${BASE}/api/pointers`)).json(); if (!kept.pointers.some((x) => x.mine === 'the rule')) bad('the explanation I marked is not in the notes');
    await ask(0);
  },
  // The Mentor bar takes your own words: a question, or instructions for any ready-made action. Nothing reaches Claude here.
  async ask() {
    const p = await tab(); const sent = []; const bad = (m) => errors.push(`ask: ${m}`); const is = (want, what) => { if (sent.at(-1)?.text !== want) bad(`${what}: sent ${JSON.stringify(sent.at(-1)?.text)}`); };
    await p.setRequestInterception(true);
    p.on('request', (r) => { if (!r.url().endsWith('/api/command')) { r.continue(); return; } sent.push(JSON.parse(r.postData())); r.respond({ status: 200, contentType: 'application/json', body: '{"accepted":true}' }); });
    const explain = 'Explain this in simple words, with a tiny example.';
    await open(p, '/learn', 2000); await say(p, 'Why is a list mutable?', 900); is('Why is a list mutable?', 'own question');
    if (!(await p.$eval('.mb-feed', (f) => f.innerText)).includes('Why is a list mutable?')) bad('my question is not in the conversation');
    await p.click('[data-run="0"]'); await sleep(300); is(explain, 'an action as it is');
    await p.click('[data-add="0"]'); await sleep(200); const n = sent.length; await p.keyboard.type('in two lines'); await sleep(100); if (sent.length !== n) bad('+ did not wait for instructions'); await shot(p, 'ask-1-instructions'); await p.keyboard.press('Enter'); await sleep(300); is(`${explain}\nMy instructions: in two lines`, '+ with instructions');
    await p.keyboard.type('about sets'); await p.click('[data-run="0"]'); await sleep(300); is(`${explain}\nMy instructions: about sets`, 'text first, then an action');
    await p.keyboard.press('Escape'); await sleep(400);
    await p.evaluate(() => { const e = document.querySelector('main p'); const r = document.createRange(); r.selectNodeContents(e); getSelection().removeAllRanges(); getSelection().addRange(r); e.dispatchEvent(new MouseEvent('mouseup', { bubbles: true })); }); await sleep(400);
    await p.click('.mb-sel input'); await p.keyboard.type('Is this true?'); await shot(p, 'ask-2-selected'); await p.keyboard.press('Enter'); await sleep(500); is('Is this true?', 'question about selected text'); if (!sent.at(-1).screen.selection) bad('the selected text was not sent');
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
  async resume() { // from a line of the resume to its story, its questions, a mock interview left halfway, and a commit put into words
    const p = await tab(); const text = (q) => p.$eval(q, (e) => e.textContent.trim()).catch(() => ''); const press = async (q, ms = 700) => { const el = await p.waitForSelector(q, { timeout: 5000 }).catch(() => null); if (!el) { errors.push(`resume: ${q} is missing on ${await p.evaluate(() => location.pathname + location.search)}`); return false; } await el.evaluate((e) => { e.scrollIntoView({ block: 'center' }); e.click(); }); await sleep(ms); return true; };
    await open(p, '/resume', 1500); await press('#paper .pl:nth-of-type(1)'); await shot(p, 'resume-1');
    await press('#pick [data-say]', 1200); if (!(await p.$('.sa'))) errors.push('resume: the speaking screen did not open'); await shot(p, 'resume-2-aloud'); await p.keyboard.press('Escape'); await sleep(600); if (await p.$('.sa')) errors.push('resume: Escape does not close the speaking screen');
    await press('#pick .btn.primary', 1500); if (!(await p.$('#sLine'))) errors.push('resume: the story did not open'); await shot(p, 'resume-3-story');
    await open(p, '/interview?mode=today', 1300); await p.type('.ask-a', 'My own words.'); await press('[data-show]'); if (!(await text('#ans'))) errors.push('interview: no answer is shown'); await shot(p, 'interview-1');
    const q = await text('.ask-q'); await press('[data-mark="got"]', 1300); if (q === await text('.ask-q')) errors.push('interview: it does not go on after a mark');
    await open(p, '/interview?mode=mock&minutes=15', 1300); await p.type('.ask-a', 'First answer.'); await press('[data-next]'); const second = await text('.ask-q'); await p.type('.ask-a', 'Half an answer');
    await press('.ctl a[href="/interview"]', 1500); await press('a[href*="go=1"]', 1500); if (second !== await text('.ask-q') || await p.$eval('.ask-a', (e) => e.value) !== 'Half an answer') errors.push('interview: a mock interview left halfway does not go on where it stopped');
    await press('#stop', 1200); if (!(await p.$('#all details'))) errors.push('interview: no review at the end'); await shot(p, 'interview-2-review');
    await open(p, '/commits', 800); if (await p.waitForSelector('#list a, #list .empty', { timeout: 15000 }).then((e) => e.evaluate((x) => x.tagName === 'A')).catch(() => errors.push('commits: the list did not load'))) { await press('#list a', 1800); for (const f of ['problem', 'change', 'reason']) await p.type(`[data-f="${f}"]`, `This is the ${f} in my own words.`); await sleep(1500); if (!/Told/.test(await text('#ok'))) errors.push('commits: the story is not saved'); await shot(p, 'commits-1'); }
  },
  // Mark something, keep it, find it underlined with its explanation, and everything a note can do on its page.
  async notes() {
    const p = await tab({ theme: process.env.THEME || 'light' }); const bad = (m) => errors.push(`notes: ${m}`); const lines = () => p.evaluate(() => [...(CSS.highlights.get('kept') || [])].map((r) => r.toString()));
    /** Drags over `text` inside the first element that has it, like a hand would. */
    const drag = async (sel, text) => {
      const at = await p.evaluate((q, t) => { for (const e of document.querySelectorAll(q)) { const w = document.createTreeWalker(e, 4); for (let n = w.nextNode(); n; n = w.nextNode()) { const i = n.data.indexOf(t); if (i < 0) continue; n.parentElement.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + t.length); const b = [...r.getClientRects()]; return [b[0].left + 0.5, b[0].top + b[0].height / 2, b.at(-1).right - 0.5, b.at(-1).top + b.at(-1).height / 2]; } } return null; }, sel, text);
      if (!at) { bad(`"${text}" is not in ${sel}`); return; } await sleep(150); await p.mouse.move(at[0], at[1]); await p.mouse.down(); await p.mouse.move(at[2], at[3], { steps: 6 }); await p.mouse.up(); await sleep(250);
    };
    const add = async (what) => { if (!(await p.$('.mb-sel.on .keep'))) { bad(`no menu for ${what}`); return; } await p.click('.mb-sel .keep'); await sleep(500); };
    await open(p, '/notes', 1600); await shot(p, 'notes-0-empty'); await drag('.nt-try', 'only fixes which object'); await add('the sentence to try'); await sleep(1500); if (!(await p.$('.nt .nk-key u'))) bad('the first note did not appear with its explanation'); await shot(p, 'notes-1-first');
    await open(p, '/learn?day=2', 2200);
    const phrase = await p.$$eval('#lesson-react .body p', (x) => x.flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.data.split('\\n')[0].trim())).find((t) => t.length > 16).slice(0, 50).trim());
    await drag('#lesson-react .body p', phrase); await shot(p, 'notes-2-menu'); await p.click('.mb-sel input'); await p.keyboard.type('I mix this up with a Set'); await add('a phrase in a lesson');
    if (JSON.stringify(await lines()) !== JSON.stringify([phrase])) bad(`underlined: ${JSON.stringify(await lines())} instead of "${phrase}"`);
    await shot(p, 'notes-3-saved'); await p.waitForFunction(() => /Explained/.test(document.querySelector('#toasts')?.innerText), { timeout: 6000 }).catch(() => bad('nobody told me that the explanation is there')); if (!told.at(-1).includes('I mix this up with a Set')) bad('my own words did not reach the Mentor');
    const click = async () => { const r = await p.evaluate(() => { const r = [...CSS.highlights.get('kept')][0]; elementFrom(r).scrollIntoView({ block: 'center', behavior: 'instant' }); const b = r.getClientRects()[0]; return [b.left + 12, b.top + b.height / 2]; function elementFrom(x) { return x.startContainer.parentElement; } }); await sleep(250); await p.mouse.click(...r); await sleep(350); };
    await click(); const card = await p.$eval('.nk.on', (e) => e.innerText).catch(() => ''); for (const t of ['which holds lists', 'How it works', 'Why you saved it', 'I mix this up with a Set']) if (!card.includes(t)) bad(`the card does not show "${t}"`); await shot(p, 'notes-4-card');
    await p.keyboard.press('Escape'); await sleep(250); if (await p.$('.nk')) bad('Escape does not close the card'); if (!(await p.$('#lesson-react .marked button'))) bad('the lesson does not list what was marked in it');
    // code: mark it, change and run it, and the line is still there
    const code = await p.$eval('#lesson-react .runbox code', (e) => e.textContent.split('\n').find((t) => t.trim().length > 12).trim()); const bit = (await p.$$eval('#lesson-react .runbox code', (x) => { const w = document.createTreeWalker(x[0], 4); for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.trim().length > 5) return n.data.trim().slice(0, 24); return ''; })) || code;
    await drag('#lesson-react .runbox code', bit); await add('code'); await p.click('main h1'); await sleep(600); if ((await lines()).length !== 2) bad(`after marking code there are ${(await lines()).length} lines`);
    await p.reload({ waitUntil: 'domcontentloaded' }); await sleep(2400); if ((await lines()).length !== 2) bad(`after F5 there are ${(await lines()).length} lines`);
    await p.click('#dPrev'); await sleep(1500); if ((await lines()).length) bad('the lines of day 2 are on day 1'); await p.click('#dNext'); await sleep(1500); if ((await lines()).length !== 2) bad('the lines did not come back with the day');
    // an answer of the Mentor, and the Mentor bar with something selected
    await say(p, 'am i on track?'); await drag('.mb-m.bot .md', 'Day'); await shot(p, 'notes-5-chat'); await add('an answer of the Mentor'); await p.keyboard.press('Escape'); await sleep(300);
    await drag('#lesson-py .body p', (await p.$eval('#lesson-py .body p', (e) => e.firstChild.data || e.innerText)).trim().slice(0, 30)); await p.keyboard.press('Escape'); await sleep(150); if (await p.$('.mb-sel.on')) bad('Escape does not close the menu'); await p.click('.mb-in'); await sleep(500); await p.keyboard.type('add this to my notes'); await p.keyboard.press('Enter'); await sleep(900);
    const n = (await (await fetch(`${BASE}/api/pointers`)).json()).pointers.length; if (n !== 5) bad(`there are ${n} notes instead of 5`);
    // the page
    await p.evaluate(() => document.activeElement?.blur()); await p.keyboard.press('Escape'); await sleep(500); if (await p.$('.mb.open')) bad('Escape does not close the Mentor bar');
    await open(p, '/notes', 1800); await sleep(900); await shot(p, 'notes-6-page'); await p.screenshot({ path: path.join(OUT, 'notes-7-full.png'), fullPage: true });
    if ((await p.$$('.nt')).length !== 5) bad('not every note is on the page'); const id = await p.$eval('.nt', (e) => e.id); const press = (q) => p.$eval(`#${id} ${q}`, (e) => { e.scrollIntoView({ block: 'center' }); e.click(); });
    await p.type(`#${id} textarea`, 'my own rule'); await sleep(900); await press('[data-more]'); await p.keyboard.type('What about Map?'); await shot(p, 'notes-8-again'); await p.keyboard.press('Enter'); await sleep(1600); if (!told.at(-1).includes('What about Map?')) bad('"explain again" did not pass on my question');
    if (await p.$eval(`#${id} textarea`, (e) => e.value) !== 'my own rule') bad('my words went away when it was explained again');
    await press('[data-del]'); await sleep(500); if (await p.$(`#${id}`)) bad('a removed note is still there'); await p.$$eval('.tst button', (b) => b.find((x) => x.textContent === 'Undo').click()); await sleep(600); if (!(await p.$(`#${id}`))) bad('undo did not bring it back');
    await press('[data-know]'); await sleep(600); if (await p.$(`#${id}`)) bad('a note I know is still in the list'); await p.click('#seg [data-v="known"]'); await sleep(200); if (!(await p.$(`#${id}`))) bad('it is not under "I know these"');
    await p.click('#seg [data-v="all"]'); await p.type('#nq', 'zzz'); await sleep(200); if ((await p.$$('.nt')).length) bad('the search finds what is not there');
    await p.evaluate(() => { document.querySelector('#nq').value = ''; document.querySelector('#nq').dispatchEvent(new Event('input')); }); await p.$eval('.nt-from a[href*="/learn"]', (a) => a.click()); await sleep(1800); if (!(await lines()).length) bad('the way back to the lesson shows no line');
  },
  // Two conversations with the Mentor: find both in Memory, and everything a card can do there.
  async memory() {
    const chat = path.join(state, 'chat'); fs.mkdirSync(chat, { recursive: true }); const at = (m) => new Date(Date.now() - m * 60000).toISOString(); // as the Mentor bar keeps them
    const q = (id, m, text, seen, reply) => [{ at: at(m), role: 'user', source: 'user', text, seen, id }, { at: at(m - 0.5), role: 'assistant', text: reply, turn: id }, { at: at(m - 0.6), role: 'result', turn: id }];
    fs.writeFileSync(path.join(chat, 'log.jsonl'), [...q('a', 3000, 'why can I not use a Set here', { page: '/learn', day: 1, title: 'x', lesson: 'JavaScript essentials I' }, 'A **Set** has no keys.'), ...q('b', 60, 'my test still fails', { page: '/learn', day: 1, title: 'x' }, 'Look at `strip`.'), ...q('c', 50, 'thanks', null, 'You are welcome.')].map((x) => `${JSON.stringify(x)}\n`).join(''));
    const p = await tab({ theme: process.env.THEME || 'light' }); const bad = (m) => errors.push(`memory: ${m}`); const ask = async (u) => (await fetch(`${BASE}${u}`)).json();
    await open(p, '/memory', 0); await p.waitForFunction(() => /reading 3 questions/.test(document.querySelector('#read')?.innerText), { timeout: 6000, polling: 50 }).catch(() => bad('it does not say that it is reading')); await shot(p, 'memory-0-reading');
    await p.waitForFunction(() => document.querySelectorAll('.mm').length === 2, { timeout: 9000 }).catch(() => bad('the two cards did not appear by themselves')); await sleep(400); await shot(p, 'memory-1-page'); await p.screenshot({ path: path.join(OUT, 'memory-2-full.png'), fullPage: true });
    const all = await p.$eval('main', (e) => e.innerText); for (const t of ['Day 1, Learn, JavaScript essentials I', 'What you asked', 'What was unclear', 'How it was solved', 'How far you came', 'Still open', 'So that it stays', 'What keeps coming back', 'Everything else you said']) if (!all.includes(t)) bad(`"${t}" is not on the page`);
    const { id } = (await ask('/api/memory')).topics.find((t) => t.card.settled); const press = (s) => p.$eval(`#m-${id} ${s}`, (e) => { e.scrollIntoView({ block: 'center' }); e.click(); }); const there = async () => !!(await p.$(`#m-${id}`));
    await press('.mm-talk summary'); await sleep(500); if (!/A Set has no keys/.test(await p.$eval(`#m-${id} .mm-said`, (e) => e.innerText))) bad('the conversation does not show the answer'); await shot(p, 'memory-3-talk');
    await p.type(`#m-${id} textarea`, 'a bag, no labels'); await sleep(900); await press('[data-more]'); await p.keyboard.type('What about Map?'); await p.keyboard.press('Enter'); await sleep(1700); if (!told.at(-1).includes('What about Map?')) bad('"explain again" did not pass on my question');
    if (await p.$eval(`#m-${id} textarea`, (e) => e.value) !== 'a bag, no labels' || (await ask(`/api/memory/${id}`)).mine !== 'a bag, no labels') bad('my words are gone'); if (!(await p.$eval(`#m-${id} .mm-talk`, (e) => e.open))) bad('the open conversation was closed');
    await press('[data-del]'); await sleep(600); if (await there()) bad('a card I took out is still there'); await p.$$eval('.tst button', (b) => b.find((x) => x.textContent === 'Undo').click()); await sleep(600); if (!(await there())) bad('undo did not bring it back');
    await press('[data-know]'); await sleep(600); if (await there()) bad('a card I know is still in the list'); await p.click('#seg [data-v="known"]'); await sleep(200); if (!(await there())) bad('it is not under "I know these"'); await p.click('#seg [data-v="open"]'); await sleep(200); if ((await p.$$('.mm')).length !== 1) bad('"still open" does not show the one that is open');
    await p.click('#seg [data-v="all"]'); await p.type('#mq', 'zzz'); await sleep(200); if ((await p.$$('.mm')).length) bad('the search finds what is not there'); await p.evaluate(() => { const i = document.querySelector('#mq'); i.value = ''; i.dispatchEvent(new Event('input')); });
    await p.type('#ask input', 'start with Python'); await p.click('#quiz'); await sleep(1600); const last = fs.readFileSync(path.join(chat, 'log.jsonl'), 'utf8').split('\n').filter((l) => l.includes('"role":"user"')).at(-1); if (!/Quiz me on what I asked/.test(last) || !/My instructions: start with Python/.test(last) || !/"seen":\{"page":"\/memory"/.test(last)) bad(`the quiz did not reach the Mentor with my words: ${last.slice(0, 200)}`); await shot(p, 'memory-4-quiz');
    await p.keyboard.press('Escape'); await sleep(400); await p.$eval('.nt-from a[href*="/learn"]', (a) => a.click()); await sleep(1500); if (!p.url().includes('/learn?day=1')) bad('the way back to the lesson does not work'); await say(p, 'open my memory', 1500); if (!p.url().includes('/memory')) bad('"open my memory" does not open it');
  },
  async learn() {
    const p = await tab(); await open(p, '/learn', 2200);
    const run = await p.$('.runbox [data-run]');
    if (!run) errors.push('learn: no runnable code block'); else { await run.evaluate((b) => b.scrollIntoView({ block: 'center' })); await sleep(400); await run.click(); await sleep(2600); await shot(p, 'learn-run'); const out = await p.$eval('.runbox .run-out', (e) => e.textContent); if (!out.trim()) errors.push('learn: run printed nothing'); }
  },
  async study() { // the two views of Learn and Build: the steps, the editor on the real files, the terminal, the lesson window, the Mentor beside the code
    const day = (await (await fetch(`${BASE}/api/state`)).json()).currentDay; const { day: d } = await (await fetch(`${BASE}/api/day/${day}`)).json(); const repo = JSON.parse(fs.readFileSync(path.join(state, 'config.json'), 'utf8')).repo; const file = path.join(repo, 'walk', 'cakes.py'); const was = fs.readFileSync(file, 'utf8');
    const bad = (m) => errors.push(`study: ${m}`); const quote = d.lessons[0].body_md.split('\n').find((l) => l.length > 40 && !/^[#|`>-]/.test(l)).slice(0, 60);
    const guide = d.mission.steps.map((x, i) => ({ what: `You write \`read_cakes\` in \`walk/cakes.py\`. This is part ${i + 1}.`, why: 'Everything after this uses it.', shows: 'in  -> "cakes.json"\nout -> [{"name": "Sacher"}]', moves: [{ do: 'Open `walk/cakes.py`.', look: 'It is there already.' }, { do: 'Read the text of the file first.', look: '' }], lesson: [{ id: d.lessons[0].id, quote, need: 'How it starts' }], example: { about: 'Birds instead of cakes', code: 'print("owl")', lang: 'python' }, hints: ['What does `loads` want?', 'A text.', 'Read the text before.'], traps: ['A path is not a text.'], done: 'It prints a list.', run: { folder: 'walk', command: 'python --version' }, file: 'walk/cakes.py', minutes: 10 }));
    fs.mkdirSync(path.join(state, 'guides'), { recursive: true }); fs.writeFileSync(path.join(state, 'guides', `day-${String(day).padStart(2, '0')}.json`), JSON.stringify({ status: 'ready', tries: 0, steps: guide, of: d.mission.steps.map((x) => `${x.title}|${x.detail_md.length}`).join(';') }));
    const p = await tab(); await p.setViewport({ width: 1720, height: 940 }); const E = (f, ...a) => p.evaluate(f, ...a); const ok = async (m, f, ms = 6000) => { if (!(await p.waitForFunction(f, { timeout: ms }).catch(() => null))) bad(m); }; const disk = async (m, f) => { for (let i = 0; i < 50; i++) { if (f(fs.readFileSync(file, 'utf8'))) return; await sleep(100); } bad(m); };
    const ui = (c) => fetch(`${BASE}/api/ui`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: JSON.stringify(c) });
    await open(p, '/learn', 1800); await shot(p, 'study-1-read'); await E(() => { window.top1 = document.querySelector('.sx-top'); document.querySelector('#openCode').click(); });
    await ok('the code view did not open', () => location.pathname === '/build' && document.documentElement.classList.contains('coding') && window.top1.isConnected); await ok('no explained step', () => document.querySelector('.step details[open] .gd-moves li'));
    await E(() => document.querySelector('.step details[open] .gd-file').click()); await ok('the step did not open its file', () => document.querySelector('.wc-tab.on')?.textContent.includes('cakes.py') && document.querySelector('.monaco-editor .view-line'), 15000); await ok('no terminal', () => document.querySelector('.wc-t .xterm-rows')?.textContent.trim(), 12000);
    await ok('the mistake is not underlined', () => !document.querySelector('.wc-note').hidden, 20000); await shot(p, 'study-2-code');
    await p.click('.wc-host .view-lines'); await p.keyboard.down('Control'); await p.keyboard.press('End'); await p.keyboard.up('Control'); await p.keyboard.type('# typed / here'); await disk('what was typed is not on the disk', (t) => t.includes('# typed / here')); if (await E(() => document.activeElement?.className.includes?.('mb-in'))) bad('typing "/" left the editor');
    fs.writeFileSync(file, was.replace('return cakes', 'return cakes  # changed by another program')); await ok('a change from outside does not show', () => window.monaco.editor.getModels().some((m) => m.getValue().includes('another program')), 9000);
    await E(() => { const m = window.monaco.editor.getModels().find((x) => x.uri.path.endsWith('cakes.py')); m.applyEdits([{ range: new window.monaco.Range(1, 1, 1, 1), text: '# mine\n' }]); }); fs.writeFileSync(file, `# theirs\n${was}`); errors.allow409 = true; await ok('two changes at once are not asked about', () => !document.querySelector('.wc-bar').hidden); await shot(p, 'study-3-clash'); if (!fs.readFileSync(file, 'utf8').startsWith('# theirs')) bad('the other change was overwritten'); await p.click('.wc-bar [data-b]'); await ok('the other version was not taken', () => window.monaco.editor.getModels().some((m) => m.getValue().startsWith('# theirs')));
    await E(() => document.querySelector('.step details[open] [data-l]').click()); await ok('the lesson window has no marked passage', () => document.querySelector('.lw.on') && CSS.highlights.has('shown')); await sleep(300); await shot(p, 'study-4-lesson'); await p.keyboard.press('Escape'); await ok('Escape does not close the lesson window', () => !document.querySelector('.lw'));
    await E(() => document.querySelector('.step details[open] .gd-done [data-run]').click()); await ok('the command of the step did not run', () => /Python \d/.test(document.querySelector('.wc-t:not([hidden]) .xterm-rows')?.textContent || ''), 9000);
    await ui({ action: 'code', file: 'cakes.py', line: 5, text: 'Look at **this** line.' }); await ok('the Mentor cannot mark a line', () => document.querySelector('.wc-says')); await sleep(300); await shot(p, 'study-5-mentor'); await ui({ action: 'step', n: 3 }); await ok('the Mentor cannot open a step', () => document.querySelector('#step-3 details').open);
    await E(() => document.dispatchEvent(new CustomEvent('forge-insert', { detail: '    x = 1\n    y = 2' }))); await disk('code of the Mentor is not put in as whole lines', (t) => /\n {4}x = 1\r?\n {4}y = 2\r?\n/.test(t));
    await p.click('.wc-host .view-lines'); await p.keyboard.down('Control'); await p.keyboard.press('k'); await p.keyboard.up('Control'); await ok('Ctrl K does not go to the Mentor', () => document.activeElement?.classList.contains('mb-in')); await say(p, 'open cakes.py', 700); await p.click('[data-tab="git"]'); await ok('the changed file is not in the Git part', () => [...document.querySelectorAll('.gt-files .fref')].some((x) => x.textContent.includes('cakes.py'))); await E(() => [...document.querySelectorAll('[data-diff]')].find((x) => x.textContent.includes('cakes.py')).click()); await sleep(1200); await shot(p, 'study-6-diff');
    await p.click('.sx-top [data-v="read"]'); await ok('back to reading', () => location.pathname === '/learn' && !document.documentElement.classList.contains('coding') && !document.querySelector('.mb').classList.contains('docked') && document.querySelector('.sr #mission')); await E(() => document.querySelector('.nav-item[data-page="/notes"]').click()); await ok('the page after it is not clean', () => location.pathname === '/notes' && !document.querySelector('.monaco-editor'));
    for (const t of (await (await fetch(`${BASE}/api/terminal`)).json()).terminals) await fetch(`${BASE}/api/terminal/${t.id}`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"close":true}' });
    const m = await tab({ theme: 'dark' }); await m.setViewport({ width: 390, height: 844 }); await open(m, '/build', 2600); await shot(m, 'study-7-phone'); await m.click('[data-t="code"]'); await sleep(900); await shot(m, 'study-8-phone-code'); await m.click('[data-t="mentor"]'); await sleep(700); await shot(m, 'study-9-phone-mentor'); if (await m.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) bad('the phone view is wider than the screen');
  },
};
try {
  for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await sleep(250); }
  for (const f of ['/api/state', '/api/plan', '/app.css', '/img/marble.webp']) await fetch(BASE + f).then((r) => r.arrayBuffer()).catch(() => {}); // warm up before timing anything
  const names = want.length ? want : Object.keys(S).filter((n) => !['mentor', 'progress'].includes(n));
  const ALONE = ['fuel', 'memory', 'study', 'door']; const serial = names.filter((n) => ALONE.includes(n)); // they change a setting or the chat that every window sees
  const broke = (n) => (e) => errors.push(`${n}: ${e.message.split('\n')[0]}${/check_ui\.mjs:\d+:\d+/.test(e.stack) ? ` (${e.stack.match(/check_ui\.mjs:\d+:\d+/g).join(' < ')})` : ''}`);
  await Promise.all(names.filter((n) => !ALONE.includes(n)).map((n) => S[n]().catch(broke(n))));
  for (const n of serial) await S[n]().catch(broke(n));
} finally { await browser.close(); server.kill(); claude?.close(); await sleep(300); fs.rmSync(state, { recursive: true, force: true }); }
console.log(errors.length ? `PROBLEMS\n${[...new Set(errors)].join('\n')}` : 'no errors', `\nscreenshots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
