#!/usr/bin/env node
// Makes the How-to tutorial video from your own Forge, fully offline:
//   1. starts a throwaway demo copy of Forge (port 8779, copied state without secrets / chat / mentor session),
//   2. drives it in headless Edge/Chrome with a visible cursor, zooms and highlight rings, recording each chapter,
//   3. narrates every step with an offline neural voice (Piper; falls back to the Windows voice),
//   4. edits it with FFmpeg: title cards, fades, narration, captions (VTT) and chapter markers.
// Output: media/tutorial.mp4, tutorial.vtt, tutorial.chapters.json, tutorial.jpg  (media/ is not committed).
// Usage: node tools/tutorial/make.mjs [--keep]      Needs: ffmpeg, Edge or Chrome, python + piper-tts (optional).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const MEDIA = path.join(ROOT, 'media');
const WORK = path.join(os.tmpdir(), `forge-tutorial-${process.pid}`); // fresh folder per run
const PORT = 8779;
const BASE = `http://127.0.0.1:${PORT}`;
const W = 1440; const H = 810; const DSF = 4 / 3; // records at 1920x1080 device pixels
const CARD = 3.2; // seconds per title card
const KEEP = process.argv.includes('--keep');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (...a) => console.log('[tutorial]', ...a);

// ---------------- tools ----------------
function findExe(names, extra = []) {
  for (const n of names) {
    const r = spawnSync(process.platform === 'win32' ? 'where' : 'which', [n], { encoding: 'utf8' });
    if (r.status === 0 && r.stdout.trim()) return r.stdout.trim().split(/\r?\n/)[0];
  }
  return extra.find((p) => p && fs.existsSync(p)) || null;
}
function wingetFfmpeg() {
  const base = path.join(process.env.LOCALAPPDATA || '', 'Microsoft', 'WinGet', 'Packages');
  try {
    for (const d of fs.readdirSync(base).filter((x) => x.startsWith('Gyan.FFmpeg'))) {
      for (const sub of fs.readdirSync(path.join(base, d))) {
        const p = path.join(base, d, sub, 'bin', 'ffmpeg.exe');
        if (fs.existsSync(p)) return p;
      }
    }
  } catch { /* none */ }
  return null;
}
const FFMPEG = process.env.FFMPEG || findExe(['ffmpeg'], [wingetFfmpeg()]);
const FFPROBE = FFMPEG && (fs.existsSync(FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1')) ? FFMPEG.replace(/ffmpeg(\.exe)?$/i, 'ffprobe$1') : findExe(['ffprobe']));
const BROWSER = process.env.BROWSER_PATH || findExe([], [
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/microsoft-edge']);
const PY = findExe(['python', 'python3']);
if (!FFMPEG || !FFPROBE) throw new Error('ffmpeg/ffprobe not found (set FFMPEG=path/to/ffmpeg)');
if (!BROWSER) throw new Error('Edge or Chrome not found (set BROWSER_PATH)');

function run(exe, args, opts = {}) {
  const r = spawnSync(exe, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, ...opts });
  if (r.status !== 0) throw new Error(`${path.basename(exe)} failed: ${(r.stderr || '').split('\n').slice(-6).join('\n')}`);
  return r.stdout;
}
const ff = (args) => run(FFMPEG, ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const duration = (f) => Number(run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).trim());

// ---------------- narration (offline TTS) ----------------
const VOICES = path.join(HERE, 'voices');
const VOICE = 'en_US-lessac-high';
let piperOk = null;
function tts(text, out) {
  if (piperOk !== false && PY) {
    if (!fs.existsSync(path.join(VOICES, `${VOICE}.onnx`))) {
      fs.mkdirSync(VOICES, { recursive: true });
      spawnSync(PY, ['-m', 'piper.download_voices', VOICE], { cwd: VOICES, encoding: 'utf8' });
    }
    const r = spawnSync(PY, ['-m', 'piper', '-m', VOICE, '--data-dir', VOICES, '--sentence-silence', '0.2', '-f', out], { input: text, encoding: 'utf8' });
    piperOk = r.status === 0 && fs.existsSync(out);
    if (piperOk) return;
    log('piper unavailable, using the system voice');
  }
  if (process.platform !== 'win32') throw new Error('no TTS: pip install piper-tts');
  const ps = `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.Rate = 0; $s.SetOutputToWaveFile('${out.replace(/'/g, "''")}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose()`;
  run('powershell', ['-NoProfile', '-Command', ps], { input: text });
}

// ---------------- the script ----------------
// Each chapter: a title, where it starts, and beats. A beat is narration + what happens on screen meanwhile.
const CHAPTERS = [
  { title: 'Welcome', sub: 'One day at a time', start: '/', beats: [
    { say: 'This is Forge. It runs on your own computer, and it has one job: to get you to build something real, a little every day.', act: async (t) => { await t.move('.dayclock'); } },
    { say: 'Each day has three parts. Learn the ideas. Build them into your project. Then assess yourself, to unlock the next day.', act: async (t) => { for (const h of ['/learn', '/build', '/assess']) { await t.ring(`.nav-item[href="${h}"]`, h.slice(1)); await sleep(1500); } await t.clear(); } },
    { say: 'The clock counts down to four in the morning, when the day closes. Late night study still counts.', act: async (t) => { await t.zoom('.dayclock', 1.14); await sleep(3000); await t.unzoom(); } },
  ] },
  { title: 'The Mentor bar', sub: 'It runs the whole app', start: '/', beats: [
    { say: 'This bar is on every page, and it controls everything. Press Control K, and just say what you want.', act: async (t) => { await t.ring('.mb-bar', 'ctrl + k'); await sleep(1900); await t.clear(); await t.keys('k'); } },
    { say: 'Ask how you are doing, and the answer is instant.', act: async (t) => { await t.type('.mb-in', 'am I on track?'); await t.press('Enter'); await sleep(900); } },
    { say: 'Tell it to take a day off. The plan moves, and you can undo it with one click.', act: async (t) => { await t.type('.mb-in', 'take tomorrow off'); await t.press('Enter'); await sleep(2600); } },
    { say: 'Say, open the plan, and you are there. Anything it does not know by heart goes to Claude, who can see the page you are on.', act: async (t) => { await sleep(1200); await t.type('.mb-in', 'open the plan'); await t.press('Enter'); await sleep(2600); } },
  ] },
  { title: 'Fuel', sub: 'Two minutes before you start', start: '/fuel', beats: [
    { say: 'The first time you open Forge each day, Fuel plays. Verses from the Gita, stories from the epics, and the Greeks.', act: async (t) => { await t.click('#playToday'); await sleep(4200); await t.press('ArrowRight'); } },
    { say: 'Every piece ends with one line about today\u2019s work. Tap for the next one, hold to pause, and save the ones that stay with you.', act: async (t) => { await sleep(1500); await t.press('ArrowRight'); await sleep(3600); await t.press('ArrowRight'); await sleep(1500); } },
    { say: 'Then, you build.', act: async (t) => { for (let k = 0; k < 4; k++) { await t.press('ArrowRight'); await sleep(60); } await sleep(6600); await t.press('Escape'); } },
  ] },
  { title: 'Learn', sub: 'Read it, run it, write it down', start: '/learn', beats: [
    { say: 'Learn has about three short lessons a day. Each one starts with why it matters.', act: async (t) => { await t.ring('.lesson .why', 'why it matters'); await sleep(2600); await t.clear(); } },
    { say: 'The examples are alive. Press Run. Change the code, and run it again.', act: async (t) => { await t.scrollTo('.runbox'); await t.click('.runbox [data-run]'); await sleep(2200); } },
    { say: 'Select anything you do not understand, and ask about exactly that.', act: async (t) => { await t.select('.lesson .body p:nth-of-type(2)'); await sleep(2600); } },
    { say: 'Keep notes in your own words. They save as you type. Then tick the lesson done.', act: async (t) => { await t.deselect(); await t.scrollTo('.lesson .notes'); await t.click('.lesson .notes summary'); await t.type('.lesson .notes textarea', 'venv = one private toolbox per project'); await sleep(500); await t.scrollTo('.lesson .check'); await t.click('.lesson .check'); } },
  ] },
  { title: 'Focus', sub: 'One thing, no phone', start: '/learn', beats: [
    { say: 'When you sit down to work, press Focus. Pick a time, and everything else disappears.', act: async (t) => { await t.click('#timerBtn'); await sleep(1900); await t.click('[data-again="25"]'); } },
    { say: 'Minimise it, and the countdown stays in the corner while you study.', act: async (t) => { await sleep(1500); await t.click('[data-min]'); await sleep(700); await t.ring('#timerBtn', 'still running'); } },
  ] },
  { title: 'Build', sub: 'A real feature, every day', start: '/learn', beats: [
    { say: 'Build is today\u2019s mission for your real project, with clear steps, and the exact names the checks expect.', act: async (t) => { await t.nav('/build'); await sleep(700); await t.scroll(380); } },
    { say: 'Write the code, then press Run checks. Forge tests it, and makes sure you committed and pushed.', act: async (t) => { await t.scrollTo('main', 'start'); await t.ring('#runAll', 'run the checks'); } },
  ] },
  { title: 'Assess', sub: 'Three rounds to unlock tomorrow', start: '/build', beats: [
    { say: 'Assess has three rounds: easy, medium, and hard. Pass all three, and the next day opens.', act: async (t) => { await t.clear(); await t.nav('/assess'); await sleep(600); await t.ring('.stepper', 'easy, medium, hard'); } },
    { say: 'Questions you miss come back days later, until you own them.', act: async (t) => { await t.clear(); await t.click('[data-start="easy"]'); await sleep(1400); await t.click('.opt'); } },
  ] },
  { title: 'Progress', sub: 'What your own answers say', start: '/assess', beats: [
    { say: 'Progress shows your focused time, and which topics need work, straight from your real answers.', act: async (t) => { await t.nav('/progress'); await sleep(600); await t.ring('#topics', 'weakest first'); } },
    { say: 'And every note you ever wrote, in one place you can search.', act: async (t) => { await t.clear(); await t.scrollTo('#notes'); await t.type('#nq', 'venv'); } },
  ] },
  { title: 'Settings', sub: 'Your pace, your alerts, your limits', start: '/progress', beats: [
    { say: 'You can change your pace, rest days and reminders in Settings. Or just tell the bar.', act: async (t) => { await t.nav('/settings'); await sleep(600); await t.move('#pane'); } },
    { say: 'Forge also watches your Claude usage, and stops before you would ever pay extra.', act: async (t) => { await t.click('#tabs [data-t="ai"]'); await sleep(700); await t.scrollTo('#lim'); await t.ring('#lim', 'your limit'); } },
  ] },
];

// ---------------- in-page helpers: cursor, rings, zoom ----------------
const PAGE_HELPERS = `(() => {
  try { localStorage.setItem('forge.tour.seen', '1'); } catch {}
  const add = () => {
    if (document.getElementById('__cur')) return;
    const st = document.createElement('style');
    st.textContent = \`#__cur{position:fixed;left:0;top:0;width:26px;height:26px;z-index:2147483647;pointer-events:none;transform:translate(-4px,-3px);transition:opacity .2s}
      #__cur svg{width:26px;height:26px;filter:drop-shadow(0 3px 5px rgba(0,0,0,.35))}
      .__rip{position:fixed;z-index:2147483646;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:3px solid #ea580c;pointer-events:none;animation:__rip .6s ease-out forwards}
      @keyframes __rip{to{transform:scale(3.4);opacity:0}}
      .__ring{position:fixed;z-index:2147483640;border:3px solid #ff6414;border-radius:12px;pointer-events:none;box-shadow:0 0 0 3px #0c0c0d,0 0 0 9px rgba(255,100,20,.28);animation:__in .45s cubic-bezier(.34,1.56,.64,1) both}
      .__lbl{position:absolute;left:-3px;top:-36px;background:#0c0c0d;color:#fff;font:800 13px Inter,sans-serif;padding:6px 11px;border-radius:7px;border-left:5px solid #ff6414;white-space:nowrap;text-transform:none}
      @keyframes __in{from{opacity:0;transform:scale(1.08)}to{opacity:1;transform:none}}\`;
    document.documentElement.appendChild(st);
    const c = document.createElement('div'); c.id = '__cur';
    c.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4 2l15 11-6.5 1.2L16 21l-3 1.3-3.4-6.8L4 20z" fill="#0c0c0d" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></svg>';
    document.documentElement.appendChild(c);
    const p = JSON.parse(sessionStorage.getItem('__cur') || '[720,420]');
    c.style.left = p[0] + 'px'; c.style.top = p[1] + 'px';
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; sessionStorage.setItem('__cur', JSON.stringify([e.clientX, e.clientY])); }, true);
    addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = '__rip'; r.style.left = e.clientX + 'px'; r.style.top = e.clientY + 'px'; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 700); }, true);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', add); else add();
  window.__tutor = {
    ring(sel, label) {
      this.clear();
      const el = document.querySelector(sel); if (!el) return false;
      const r = el.getBoundingClientRect(); const pad = 8;
      const d = document.createElement('div'); d.className = '__ring';
      Object.assign(d.style, { left: (r.left - pad) + 'px', top: Math.max(4, r.top - pad) + 'px', width: (r.width + pad * 2) + 'px', height: Math.min(innerHeight - 8, r.height + pad * 2) + 'px' });
      if (label) { const l = document.createElement('div'); l.className = '__lbl'; l.textContent = label; if (r.top < 50) l.style.top = (Math.min(innerHeight - 30, r.height + pad * 2) + 8) + 'px'; d.appendChild(l); }
      document.documentElement.appendChild(d); return true;
    },
    clear() { document.querySelectorAll('.__ring').forEach((x) => x.remove()); },
    zoom(sel, s) {
      const el = document.querySelector(sel); if (!el) return;
      const r = el.getBoundingClientRect();
      const b = document.body; b.style.transition = 'transform .9s cubic-bezier(.6,0,.2,1)';
      b.style.transformOrigin = (r.left + r.width / 2 + scrollX) + 'px ' + (r.top + r.height / 2 + scrollY) + 'px';
      b.style.transform = 'scale(' + s + ')';
    },
    unzoom() { document.body.style.transform = ''; },
  };
})();`;

function tutor(page) {
  const center = async (sel) => {
    const el = await page.waitForSelector(sel, { visible: true, timeout: 15000 });
    const b = await el.boundingBox();
    return { x: b.x + Math.min(b.width / 2, 260), y: b.y + Math.min(b.height / 2, 120) };
  };
  const t = {
    async move(sel) { const p = await center(sel); await page.mouse.move(p.x, p.y, { steps: 28 }); },
    async click(sel) { const p = await center(sel); await page.mouse.move(p.x, p.y, { steps: 26 }); await sleep(180); await page.mouse.down(); await sleep(70); await page.mouse.up(); await sleep(250); },
    async ring(sel, label) { await page.waitForSelector(sel, { visible: true, timeout: 15000 }).catch(() => null); const p = await center(sel).catch(() => null); if (p) await page.mouse.move(p.x, p.y, { steps: 24 }); await page.evaluate((s, l) => window.__tutor.ring(s, l), sel, label); },
    async clear() { await page.evaluate(() => window.__tutor?.clear()); },
    async zoom(sel, s) { await page.evaluate((a, b) => window.__tutor.zoom(a, b), sel, s); await sleep(950); },
    async unzoom() { await page.evaluate(() => window.__tutor.unzoom()); await sleep(950); },
    async scroll(dy) { for (let i = 0; i < 12; i++) { await page.mouse.wheel({ deltaY: dy / 12 }); await sleep(28); } await sleep(350); },
    async scrollTo(sel, block = 'center') { await page.evaluate((s, b) => document.querySelector(s)?.scrollIntoView({ behavior: 'smooth', block: b }), sel, block); await sleep(900); },
    async nav(href) { await t.clear(); const p = await center(`.nav-item[href="${href}"]`); await page.mouse.move(p.x, p.y, { steps: 26 }); await sleep(150); await Promise.all([page.waitForNavigation({ waitUntil: 'domcontentloaded' }), (async () => { await page.mouse.down(); await sleep(60); await page.mouse.up(); })()]); await page.waitForSelector('main .card', { timeout: 15000 }).catch(() => null); await sleep(900); },
    async type(sel, text) { await t.click(sel); await page.keyboard.type(text, { delay: 55 }); },
    async press(k) { await page.keyboard.press(k); await sleep(200); },
    async keys(k) { await page.keyboard.down('Control'); await page.keyboard.press(k); await page.keyboard.up('Control'); },
    async select(sel) { await page.evaluate((q) => { const e = document.querySelector(q); e.scrollIntoView({ block: 'center' }); }, sel); await sleep(300); const b = await (await page.$(sel)).boundingBox(); await page.mouse.move(b.x + 4, b.y + 12, { steps: 22 }); await page.mouse.down(); await page.mouse.move(b.x + Math.min(b.width - 8, 430), b.y + 12, { steps: 26 }); await page.mouse.up(); await sleep(250); await page.mouse.move(b.x + 200, b.y - 30, { steps: 12 }); },
    async deselect() { await page.evaluate(() => { getSelection().removeAllRanges(); document.querySelector('.mb-sel')?.classList.remove('on'); }); },
    async waitAnswer() { await page.waitForFunction(() => document.querySelectorAll('#hchat .bub.bot .md').length > 0, { timeout: 120000 }).catch(() => null); await sleep(600); await page.evaluate(() => { const c = document.getElementById('hchat'); c.scrollTop = c.scrollHeight; }); },
  };
  return t;
}

// ---------------- title cards ----------------
// fonts are embedded so the cards never depend on loading anything
const LAKE = fs.existsSync(path.join(MEDIA, 'lake.mp4')) ? path.join(MEDIA, 'lake.mp4') : null; // your footage behind the first and last card
const FONT = {
  orbitron: fs.readFileSync(path.join(ROOT, 'node_modules', '@fontsource-variable', 'orbitron', 'files', 'orbitron-latin-wght-normal.woff2')).toString('base64'),
  inter: fs.readFileSync(path.join(ROOT, 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-wght-normal.woff2')).toString('base64'),
};
function cardHtml({ n, total, title, sub, kind }) {
  const film = kind !== 'chapter' && LAKE;
  const tone = film ? 'film' : n % 2 ? 'flame' : 'paper';
  const C = {
    film: { bg: 'transparent', fg: '#ffffff', mute: 'rgba(255,255,255,.92)', grid: 'transparent', acc: '#ffffff', logoBg: '#ffffff', logoFg: '#ff5a00', dot: 'rgba(255,255,255,.3)', done: '#fff' },
    flame: { bg: 'linear-gradient(118deg,#ff3d00 0%,#ff6a00 38%,#ff9500 72%,#ffb800 100%)', fg: '#0c0c0d', mute: 'rgba(12,12,13,.8)', grid: 'rgba(12,12,13,.08)', acc: '#ffffff', logoBg: '#0c0c0d', logoFg: '#ff8a00', dot: 'rgba(12,12,13,.2)', done: '#0c0c0d' },
    paper: { bg: '#ffffff', fg: '#0c0c0d', mute: '#5a5a5e', grid: 'rgba(255,106,0,.1)', acc: '#ff6a00', logoBg: '#ff6a00', logoFg: '#0c0c0d', dot: 'rgba(12,12,13,.13)', done: '#0c0c0d' },
  }[tone];
  const dots = Array.from({ length: total || 0 }, (_, i) => `<i style="background:${i + 1 < n ? C.done : i + 1 === n ? C.acc : C.dot}"></i>`).join('');
  return `<!DOCTYPE html><html><head><style>
  @font-face{font-family:Orbitron;src:url(data:font/woff2;base64,${FONT.orbitron});font-weight:400 900}@font-face{font-family:Inter;src:url(data:font/woff2;base64,${FONT.inter});font-weight:100 900}
  html,body{margin:0;width:1920px;height:1080px;overflow:hidden;font-family:Inter,sans-serif;color:${C.fg}${tone === 'film' ? ';text-shadow:0 6px 50px rgba(120,20,0,.55)' : ''}}
  html{background:${C.bg}}
  body{background:linear-gradient(${C.grid} 1px,transparent 1px) 0 0/96px 96px,linear-gradient(90deg,${C.grid} 1px,transparent 1px) 0 0/96px 96px}
  .top{position:absolute;left:120px;top:96px;display:flex;align-items:center;gap:18px;font:800 22px Orbitron;letter-spacing:.12em}
  .logo{width:56px;height:56px;border-radius:14px;background:${C.logoBg};display:grid;place-items:center}
  .num{position:absolute;left:108px;top:232px;font:900 320px/1 Orbitron;letter-spacing:-.02em;color:${C.fg}}
  .num span{color:${C.acc}}
  h1{position:absolute;left:120px;top:${kind === 'chapter' ? 610 : 350}px;margin:0;font-size:${kind === 'chapter' ? 112 : 150}px;letter-spacing:-.04em;font-weight:900;line-height:1;max-width:1650px}
  p{position:absolute;left:124px;top:${kind === 'chapter' ? 752 : 540}px;margin:0;font-size:42px;color:${C.mute};font-weight:600}
  .blk{position:absolute;right:0;top:0;width:34%;height:100%;background:${tone === 'ink' ? '#ff6414' : '#0c0c0d'};clip-path:polygon(38% 0,100% 0,100% 100%,0 100%)}
  .blk2{position:absolute;right:0;bottom:0;width:22%;height:42%;background:${tone === 'ink' ? '#ffffff' : '#ffffff'};clip-path:polygon(60% 0,100% 0,100% 100%,0 100%)}
  .bar{position:absolute;left:120px;bottom:120px;width:260px;height:12px;background:${C.acc};border-radius:12px}
  .dots{position:absolute;left:420px;bottom:122px;display:flex;gap:12px}.dots i{width:46px;height:8px;border-radius:8px}
  .kb{position:absolute;left:124px;top:660px;font:700 32px Inter;color:${C.fg}}.kb b{display:inline-block;border:3px solid ${C.fg};border-bottom-width:6px;border-radius:10px;padding:4px 14px;margin:0 4px;font:800 28px Inter}
  </style></head><body>
  <div class="top"><span class="logo"><svg viewBox="0 0 24 24" width="32" height="32" fill="none" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4 4 14l6 6 10-10" stroke="${C.logoFg}"/><path d="m14 4 6 6" stroke="${C.logoFg}"/><path d="M3 21l4-4" stroke="${C.logoFg}"/></svg></span>FORGE · HOW TO</div>
  ${kind === 'chapter' ? `<div class="num">${String(n).padStart(2, '0')}<span>.</span></div>` : ''}
  <h1>${title}</h1><p>${sub}</p>
  ${kind === 'outro' ? '<div class="kb">Open Forge any time: <b>Ctrl</b>+<b>Alt</b>+<b>F</b> &nbsp; Search: <b>Ctrl</b>+<b>K</b></div>' : ''}
  <div class="bar"></div>${kind === 'chapter' ? `<div class="dots">${dots}</div>` : ''}</body></html>`;
}

/** Sample answers and focus time, written only into the throwaway copy, so the Progress chapter is not empty. */
export function demoHistory(dir) {
  const f = path.join(dir, 'progress.json');
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  const day = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum', 'days', 'day-01.json'), 'utf8'));
  const right = { python: 0.9, react: 0.55, stack: 0.72, career: 0.8 };
  p.focus = {};
  [22, 45, 0, 50, 75, 30, 25, 0, 60, 95, 40, 55, 80].forEach((m, i) => { const d = new Date(Date.now() - 4 * 3600e3 - (13 - i) * 864e5); p.focus[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`] = m * 60000; });
  const results = day.assessment.rounds.flatMap((r) => r.questions).map((q, i) => { const ok = ((i * 37) % 100) / 100 < (right[q.topic] ?? 0.7); return { qid: q.id, correct: ok, score: ok ? 1 : 0 }; });
  p.days['999'] = { lessons: {}, rounds: { easy: { attempts: [{ submittedAt: new Date().toISOString(), passed: true, score: 0.8, results }] } } };
  fs.writeFileSync(f, JSON.stringify(p));
}

// ---------------- main ----------------
async function main() {
  fs.rmSync(WORK, { recursive: true, force: true });
  fs.mkdirSync(path.join(WORK, 'state'), { recursive: true });
  fs.mkdirSync(MEDIA, { recursive: true });

  // 1. demo copy of the state - never the real one, never secrets, chat or the mentor session
  const SKIP = new Set(['secrets.json', 'mentor.json', 'chat', 'logs', 'launcher.pid', 'STOP', 'backups', 'fuel.json', 'focus.json', 'notes.json']);
  fs.cpSync(path.join(ROOT, 'state'), path.join(WORK, 'state'), { recursive: true, filter: (src) => !SKIP.has(path.basename(src)) || path.dirname(src) !== path.join(ROOT, 'state') });
  log('demo state copied (no secrets, chat or mentor session)');

  demoHistory(path.join(WORK, 'state'));

  // 2. narration first, so we know how long each beat needs
  let k = 0;
  for (const ch of CHAPTERS) {
    for (const b of ch.beats) {
      b.wav = path.join(WORK, `say-${String(k++).padStart(2, '0')}.wav`);
      tts(b.say, b.wav);
      b.dur = duration(b.wav);
    }
  }
  log(`narration: ${k} lines, ${Math.round(CHAPTERS.flatMap((c) => c.beats).reduce((a, b) => a + b.dur, 0))}s (${piperOk ? 'Piper neural voice' : 'system voice'})`);

  // 3. demo server
  const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, FORGE_STATE_DIR: path.join(WORK, 'state'), FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' },
  });
  let browser;
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await sleep(500); }

    await fetch(`${BASE}/api/fuel`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"auto":false}' }); // Fuel plays only where the script says
    browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, defaultViewport: { width: W, height: H, deviceScaleFactor: DSF }, args: ['--no-first-run', '--hide-scrollbars', '--force-color-profile=srgb'] });
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(PAGE_HELPERS);
    const t = tutor(page);

    // 4. title cards
    const cardPage = await browser.newPage();
    await cardPage.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
    const shot = async (opts, file) => { await cardPage.setContent(cardHtml(opts), { waitUntil: 'load' }); await cardPage.evaluate(async () => { await document.fonts.load('900 80px Orbitron'); await document.fonts.load('800 80px Inter'); await document.fonts.ready; }); if (!(await cardPage.evaluate(() => document.fonts.check('900 80px Orbitron')))) log('warning: card font did not load'); await sleep(150); await cardPage.screenshot({ path: file, omitBackground: opts.kind !== 'chapter' && !!LAKE }); };
    await shot({ kind: 'intro', title: 'How Forge works', sub: 'A few minutes, then you build.' }, path.join(WORK, 'card-intro.png'));
    await shot({ kind: 'outro', title: 'Now go build.', sub: 'Open Today and start your first lesson.' }, path.join(WORK, 'card-outro.png'));
    for (const [i, ch] of CHAPTERS.entries()) await shot({ kind: 'chapter', n: i + 1, total: CHAPTERS.length, title: ch.title, sub: ch.sub }, path.join(WORK, `card-${i}.png`));
    await cardPage.close();

    // 5. record each chapter
    for (const [i, ch] of CHAPTERS.entries()) {
      await page.goto(`${BASE}${ch.start}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main .card', { timeout: 20000 }).catch(() => null);
      await sleep(1600); // let the page settle (tiles, odometers)
      ch.file = path.join(WORK, `ch-${i}.webm`);
      const rec = await page.screencast({ path: ch.file, ffmpegPath: FFMPEG });
      const t0 = Date.now();
      await sleep(500);
      for (const b of ch.beats) {
        b.at = (Date.now() - t0) / 1000;
        const until = Date.now() + b.dur * 1000 + 450;
        try { await b.act(t); } catch (e) { log(`  chapter ${i + 1}: ${e.message.split('\n')[0]}`); }
        const left = until - Date.now();
        if (left > 0) await sleep(left);
      }
      await sleep(700);
      ch.len = (Date.now() - t0) / 1000;
      await rec.stop();
      await t.clear().catch(() => {});
      await page.evaluate(() => window.__tutor?.unzoom()).catch(() => {});
      log(`recorded ${i + 1}/${CHAPTERS.length}: ${ch.title} (${ch.len.toFixed(1)}s)`);
    }
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
  }

  // 6. edit: cards + clips -> one video, narration on a timeline
  const segs = [];
  const enc = ['-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p', '-r', '30', '-an'];
  const filmSeg = (png, out, dur, from) => { // title over the lake, easing in a moment after the picture
    if (!LAKE) { cardSeg(png, out, dur); return; }
    ff(['-ss', String(from), '-t', String(dur), '-i', LAKE, '-loop', '1', '-framerate', '30', '-t', String(dur), '-i', png, '-filter_complex',
      `[0:v]fps=30,scale=-2:1080,crop=1920:1080,setsar=1[bg];[1:v]format=rgba,fade=t=in:st=0.7:d=0.7:alpha=1[t];[bg][t]overlay=0:'max(0,26-26*(t-0.7)/0.7)':shortest=1,fade=t=in:st=0:d=0.5:color=0xff6a00,fade=t=out:st=${dur - 0.4}:d=0.4:color=0xff6a00`, ...enc, out]);
    segs.push({ file: out, dur: duration(out) });
  };
  const cardSeg = (png, out, dur = CARD) => {
    ff(['-framerate', '30', '-loop', '1', '-t', String(dur), '-i', png, '-vf', `zoompan=z='1+0.025*on/${Math.round(dur * 30)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,fade=t=in:st=0:d=0.35:color=0xff6a00,fade=t=out:st=${dur - 0.35}:d=0.35:color=0xff6a00`, ...enc, out]);
    segs.push({ file: out, dur });
  };
  filmSeg(path.join(WORK, 'card-intro.png'), path.join(WORK, 'seg-intro.mp4'), 5, 2);
  const timeline = [];
  for (const [i, ch] of CHAPTERS.entries()) {
    const chapterStart = segs.reduce((a, s) => a + s.dur, 0);
    ch.at = chapterStart;
    cardSeg(path.join(WORK, `card-${i}.png`), path.join(WORK, `seg-card-${i}.mp4`));
    const clipStart = chapterStart + CARD;
    const out = path.join(WORK, `seg-ch-${i}.mp4`);
    ff(['-i', ch.file, '-vf', `fps=30,scale=1920:1080:flags=lanczos,setsar=1,trim=0:${ch.len.toFixed(2)},setpts=PTS-STARTPTS,fade=t=in:st=0:d=0.3:color=0xff6a00,fade=t=out:st=${(ch.len - 0.35).toFixed(2)}:d=0.35:color=0xff6a00`, ...enc, out]);
    const d = duration(out);
    segs.push({ file: out, dur: d });
    for (const b of ch.beats) timeline.push({ wav: b.wav, at: clipStart + b.at, dur: b.dur, text: b.say });
  }
  filmSeg(path.join(WORK, 'card-outro.png'), path.join(WORK, 'seg-outro.mp4'), 6, 12);
  const total = segs.reduce((a, s) => a + s.dur, 0);

  fs.writeFileSync(path.join(WORK, 'list.txt'), segs.map((s) => `file '${s.file.replace(/\\/g, '/')}'`).join('\n'));
  ff(['-f', 'concat', '-safe', '0', '-i', path.join(WORK, 'list.txt'), '-c', 'copy', path.join(WORK, 'video.mp4')]);

  const inputs = timeline.flatMap((x) => ['-i', x.wav]);
  const fc = timeline.map((x, i) => `[${i}:a]aresample=48000,adelay=${Math.round(x.at * 1000)}:all=1[a${i}]`).join(';')
    + `;${timeline.map((_, i) => `[a${i}]`).join('')}amix=inputs=${timeline.length}:normalize=0:dropout_transition=0,apad,atrim=0:${total.toFixed(2)},loudnorm=I=-16:TP=-1.5:LRA=11[out]`;
  ff([...inputs, '-filter_complex', fc, '-map', '[out]', '-ar', '48000', '-ac', '2', path.join(WORK, 'voice.wav')]);
  ff(['-i', path.join(WORK, 'video.mp4'), '-i', path.join(WORK, 'voice.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', '-movflags', '+faststart', path.join(MEDIA, 'tutorial.mp4')]);
  ff(['-ss', '2.6', '-i', path.join(WORK, 'seg-intro.mp4'), '-frames:v', '1', '-q:v', '3', path.join(MEDIA, 'tutorial.jpg')]);

  // 7. captions + chapters
  const ts = (s) => { const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const sec = (s % 60).toFixed(3).padStart(6, '0'); return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${sec}`; };
  let vtt = 'WEBVTT\n\n';
  let n = 1;
  for (const x of timeline) {
    const parts = x.text.match(/[^.!?]+[.!?]*/g).map((p) => p.trim()).filter(Boolean);
    const totalLen = parts.reduce((a, p) => a + p.length, 0);
    let at = x.at;
    for (const p of parts) {
      const d = (x.dur * p.length) / totalLen;
      vtt += `${n++}\n${ts(at)} --> ${ts(at + d)}\n${p}\n\n`;
      at += d;
    }
  }
  fs.writeFileSync(path.join(MEDIA, 'tutorial.vtt'), vtt);
  fs.writeFileSync(path.join(MEDIA, 'tutorial.chapters.json'), JSON.stringify(CHAPTERS.map((c) => ({ title: c.title, start: Math.round(c.at * 10) / 10 })), null, 2));
  log(`done: media/tutorial.mp4 (${Math.floor(total / 60)}:${String(Math.round(total % 60)).padStart(2, '0')}), captions and ${CHAPTERS.length} chapters`);
  if (!KEEP) fs.rmSync(WORK, { recursive: true, force: true });
}

async function cardsOnly() {
  // node tools/tutorial/make.mjs --cards  -> renders just the title cards into the temp folder, for a quick look
  fs.mkdirSync(WORK, { recursive: true });
  const browser = await puppeteer.launch({ executablePath: BROWSER, headless: true });
  const pg = await browser.newPage();
  await pg.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
  const all = [{ kind: 'intro', title: 'How Forge works', sub: 'A few minutes, then you build.' },
    ...CHAPTERS.map((c, i) => ({ kind: 'chapter', n: i + 1, total: CHAPTERS.length, title: c.title, sub: c.sub })),
    { kind: 'outro', title: 'Now go build.', sub: 'Open Today and start your first lesson.' }];
  for (const [i, c] of all.entries()) {
    await pg.setContent(cardHtml(c), { waitUntil: 'load' });
    await pg.evaluate(() => document.fonts.ready);
    await pg.screenshot({ path: path.join(WORK, `cardtest-${i}.png`), omitBackground: c.kind !== 'chapter' && !!LAKE });
  }
  await browser.close();
  log(`cards written to ${WORK}`);
}

(process.argv.includes('--cards') ? cardsOnly() : main()).catch((e) => { console.error('[tutorial] failed:', e.message); process.exit(1); });
