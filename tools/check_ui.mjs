// node tools/check_ui.mjs <output folder> [scenario ...] - opens a throwaway copy of Forge in headless Edge/Chrome, walks the UI,
// saves screenshots and fails on any script error. Never touches the real state. Scenarios: pages today tour plan bar focus fuel learn resume dark router door
import fs from 'node:fs';
import { tmpDir } from '../tests/tmp.mjs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(os.tmpdir(), 'forge-ui'));
const want = process.argv.slice(3);
const PORT = 8600 + Math.floor(Math.random() * 150); // several parts may run side by side
const BASE = `http://127.0.0.1:${PORT}`;
const EXE = process.env.BROWSER_PATH || ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/usr/bin/google-chrome', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find((p) => fs.existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = tmpDir('forge-ui-state-');
const SKIP = new Set(['secrets.json', 'mentor.json', 'chat', 'logs', 'launcher.pid', 'STOP', 'backups', 'fuel.json', 'focus.json', 'revision.json']);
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
  fs.writeFileSync(at('config.json'), JSON.stringify({ ...cfg, revision: { everyDays: 0 } }));
  if (door) {
    const old = new Date(Date.now() - 5 * 86400000).toISOString(); const p = read('progress.json');
    const day = (p.days[1] ||= { lessons: {}, steps: {}, checks: {}, manual: {}, waived: {}, mentor: null, rounds: {} });
    for (const l of ['easy', 'medium', 'hard']) day.rounds[l] = { attempts: [], best: 1, ...day.rounds[l], passed: true, passedAt: old };
    fs.writeFileSync(at('progress.json'), JSON.stringify({ ...p, activity: {}, srs: [{ qid: 'd01-e1', day: 1, level: 'easy', box: 1, due: old.slice(0, 10) }] }));
  }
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
  async pages() { await Promise.all([['/', '/learn', '/build', '/assess', '/resume', '/interview', '/commits'], ['/plan', '/codemap', '/progress', '/settings', '/howto', '/fuel']].map(async (list) => { const p = await tab(); for (const u of list) { await open(p, u, 1700); await p.waitForNetworkIdle({ idleTime: 400, timeout: 4000 }).catch(() => {}); if (!(await p.waitForSelector('.earth.on', { timeout: 5000 }).catch(() => null))) errors.push(`${u}: the planet did not appear`); await shot(p, `page${u.replace(/\W/g, '-')}`); } })); },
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
      for (const k of ['Worker', 'EventSource']) { const Real = window[k]; window[k] = class extends Real { constructor(...a) { super(...a); C[k] += 1; } }; }
      const { setInterval: on, clearInterval: off, fetch: get } = window;
      window.setInterval = (f, ms) => { const t = on(f, ms); C.timers.add(t); return t; }; window.clearInterval = (t) => { C.timers.delete(t); off(t); };
      window.fetch = async (u, o) => { const r = await get(u, o); if (window.slow && /api\/(day|plan|insights)/.test(u)) await new Promise((ok) => setTimeout(ok, 700)); return r; };
    });
    // something only that page has: the address changes at the click, while the page before is still there
    const HAS = { '/': '.stage .clock', '/fuel': '#grid .fuel-tile', '/learn': '.lesson', '/build': '#checks .chk', '/assess': '.stepper', '/resume': '#paper, .dropz', '/interview': '#mock, .empty', '/commits': '#list', '/plan': '#card h2', '/progress': '.pg', '/codemap': '.cmap, main .empty-map', '/settings': '#pane .stack', '/howto': '#guide .gsec' };
    const nav = (u) => p.click(`.nav-item[href="${u}"]`);
    const is = async (u, how) => { // the right page is there, whole, in the same window
      await p.waitForFunction((path, sel) => location.pathname === path && document.querySelector(`main ${sel}`), { timeout: 6000 }, u, HAS[u]).catch(() => {});
      const s = await p.evaluate((sel) => ({ at: location.pathname, on: document.querySelector('.nav-item.active')?.getAttribute('href'), has: !!document.querySelector(`main ${sel}`), whole: window.whole === 1, shells: ['.sidebar', '.mb', 'main', '.world canvas'].map((x) => document.querySelectorAll(x).length).join(), title: document.title }), HAS[u]);
      if (s.at !== u || s.on !== u || !s.has || s.shells !== '1,1,1,1' || !s.title.startsWith('Forge')) bad(`${how}: expected ${u}, got ${JSON.stringify(s)}`); else if (!s.whole) bad(`${how}: ${u} was a full page load`);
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
    await p.evaluate(() => ['/learn', '/plan', '/fuel'].forEach((u) => document.querySelector(`.nav-item[href="${u}"]`).click())); await is('/fuel', 'quick clicks');
    await p.evaluate(() => { window.slow = true; }); for (const u of ['/learn', '/plan', '/progress', '/build', '/settings']) { await nav(u); await sleep(120); }
    await is('/settings', 'leaving early'); await sleep(1300); const rest = await p.evaluate(() => ({ at: location.pathname, left: document.querySelectorAll('.lesson, .voyage, .pg, #checks').length })); if (rest.left || rest.at !== '/settings') bad(`a page that was left came back: ${JSON.stringify(rest)}`);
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
    const pack = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum', 'days', 'day-01.json'), 'utf8')).assessment.rounds.flatMap((r) => r.questions);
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
      wrong = true; await p.keyboard.press('Enter'); await sleep(600);
    }
    await shot(p, 'door-4-in'); await p.keyboard.press('Enter'); await sleep(620); await shot(p, 'door-5-opens'); await sleep(1700); await shot(p, 'door-6-inside');
    if (await p.$('.door')) bad('it did not open'); if (!(await p.$('main .lesson'))) bad('the lesson did not appear');
    if (await p.evaluate(() => [...document.body.children].some((x) => x.inert))) bad('the page is still blocked');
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
  const ALONE = ['fuel', 'door']; const serial = names.filter((n) => ALONE.includes(n)); // they change a setting every window sees
  await Promise.all(names.filter((n) => !ALONE.includes(n)).map((n) => S[n]().catch((e) => errors.push(`${n}: ${e.message.split('\n')[0]}`))));
  for (const n of serial) await S[n]().catch((e) => errors.push(`${n}: ${e.message.split('\n')[0]}`));
} finally { await browser.close(); server.kill(); await sleep(300); fs.rmSync(state, { recursive: true, force: true }); }
console.log(errors.length ? `PROBLEMS\n${[...new Set(errors)].join('\n')}` : 'no errors', `\nscreenshots in ${OUT}`);
process.exit(errors.length ? 1 : 0);
