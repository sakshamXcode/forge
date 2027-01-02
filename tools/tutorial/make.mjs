#!/usr/bin/env node
// Makes the How-to tutorial video from your own Forge, fully offline:
//   1. starts a throwaway demo copy of Forge (port 8779, copied state without secrets / chat / mentor session),
//   2. drives it in headless Edge/Chrome with a visible cursor, zooms and highlight rings, recording each chapter,
//   3. narrates every step with an offline neural voice (Piper; falls back to the Windows voice),
//   4. edits it with FFmpeg: title cards, fades, narration, captions (VTT) and chapter markers.
// Output: media/tutorial.mp4, tutorial.vtt, tutorial.chapters.json, tutorial.jpg  (media/ is not committed).
// Usage: node tools/tutorial/make.mjs                 record every chapter and edit the video (about 8 minutes)
//        node tools/tutorial/make.mjs --only=plan,learn record just these again; the rest comes from media/.tutorial. The video is
//                                                       edited once every chapter is there, so it can be made in short slices.
//        node tools/tutorial/make.mjs --only=           only edit again       --cards  only the title cards       --keep  keep temp files
// Needs: ffmpeg, Edge or Chrome, python + piper-tts (optional).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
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
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',').filter(Boolean) ?? null; // null = everything
const CACHE = path.join(MEDIA, '.tutorial'); // narration, recordings and finished clips from earlier runs (media/ is not committed)
const hash = (...x) => createHash('sha1').update(x.join('\n')).digest('hex').slice(0, 12);
const slug = (title) => title.toLowerCase().replace(/^the /, '').replace(/\W+/g, '-');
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
const ENC = ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '19', '-threads', '4', '-pix_fmt', 'yuv420p', '-r', '30', '-an']; // four threads: the computer stays usable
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
    { say: 'This is Forge. It runs on your own computer, and it has one job: to get you to build something real, a little every day.', act: async (t) => { await t.move('.stage .clock'); } },
    { say: 'Each day has three parts. Learn the ideas. Build them into your project, on the same page. Then assess yourself, to unlock the next day.', act: async (t) => { for (const [h, l] of [['/learn', 'learn and build'], ['/assess', 'assess']]) { await t.ring(`.nav-item[data-page="${h}"]`, l); await sleep(2200); } await t.clear(); } },
    { say: 'The clock counts down to four in the morning, when the day closes. And the gold button always leads to the next thing to do.', act: async (t) => { await t.zoom('.stage .clock', 1.08); await sleep(3000); await t.unzoom(); await sleep(500); await t.ring('.stage .go .btn.primary', 'start here'); await sleep(1800); await t.clear(); } },
  ] },
  { title: 'The Mentor bar', sub: 'It runs the whole app', start: '/', beats: [
    { say: 'This bar is on every page, and it controls everything. Press Control K, and just say what you want.', act: async (t) => { await t.ring('.mb-bar', 'ctrl + k'); await sleep(1900); await t.clear(); await t.keys('k'); } },
    { say: 'Write anything in the box, in your own words. Under it are ready made actions. Click one to run it as it is, or press plus, and add your own instructions first.', act: async (t) => { await sleep(2600); await t.click('[data-add="2"]'); await sleep(900); await t.type('.mb-in', 'I only have one hour tonight'); await sleep(1900); await t.click('.mb-task button'); await t.keys('a'); await t.press('Backspace'); } },
    { say: 'Ask how you are doing, and the answer is instant.', act: async (t) => { await t.type('.mb-in', 'am I on track?'); await t.press('Enter'); await sleep(900); } },
    { say: 'Tell it to take a day off. The plan moves, and you can undo it with one click.', act: async (t) => { await t.type('.mb-in', 'take tomorrow off'); await t.press('Enter'); await sleep(2600); } },
    { say: 'Say, open the plan, and you are there. Anything it does not know by heart goes to Claude, who can see the page you are on.', act: async (t) => { await sleep(1200); await t.type('.mb-in', 'open the plan'); await t.press('Enter'); await sleep(2600); } },
  ] },
  { title: 'Fuel', sub: 'Two minutes before you start', start: '/fuel', beats: [
    { say: 'The first time you open Forge each day, Fuel plays. It is your own photos, with a line written for each one.', act: async (t) => { await t.click('#playToday'); await sleep(4300); await t.press('ArrowRight'); } },
    { say: 'Between them, verses from the Gita, and stories from the epics and the Greeks. Each one ends with something to do today.', act: async (t) => { await sleep(1600); await t.press('ArrowRight'); await sleep(3500); await t.press('ArrowRight'); await sleep(2200); } },
    { say: 'Then, you build.', act: async (t) => { for (let k = 0; k < 5; k++) { await t.press('ArrowRight'); await sleep(90); } await sleep(2600); await t.press('Escape'); } },
  ] },
  { title: 'Learn', sub: 'Read it, run it, write it down', start: '/learn', beats: [
    { say: 'Learn has about three short lessons a day. Each one starts with why it matters.', act: async (t) => { await t.ring('.lesson .why', 'why it matters'); await sleep(2600); await t.clear(); } },
    { say: 'The examples are alive. Press Run. Change the code, and run it again.', act: async (t) => { await t.scrollTo('.runbox'); await t.click('.runbox [data-run]'); await sleep(2200); } },
    { say: 'Select anything you do not understand, and write your question about exactly that.', act: async (t) => { await t.select('.lesson .body p:nth-of-type(2)'); await sleep(700); await t.type('.mb-sel input', 'Why does this matter?'); await sleep(1500); await t.press('Escape'); } },
    { say: 'Keep notes in your own words. They save as you type. Then one button marks the lesson done, and takes you to the next.', act: async (t) => { await t.deselect(); await t.scrollTo('.lesson .notes'); await t.click('.lesson .notes summary'); await t.type('.lesson .notes textarea', 'venv = one private toolbox per project'); await sleep(500); await t.scrollTo('.lesson-end'); await t.click('.lesson-end .btn'); } },
  ] },
  { title: 'Focus', sub: 'One thing, no phone', start: '/learn', beats: [
    { say: 'When you sit down to work, press Focus. Pick a time, and everything else disappears.', act: async (t) => { await t.click('#timerBtn'); await sleep(1900); await t.click('[data-again="25"]'); } },
    { say: 'Keep it in the corner, and the countdown runs on while you study.', act: async (t) => { await sleep(1500); await t.click('[data-min]'); await sleep(700); await t.ring('#timerBtn', 'still running'); } },
  ] },
  { title: 'Build', sub: 'A real feature, every day', start: '/learn', beats: [
    { say: 'Build is today\u2019s mission for your real project. Every step is explained, and it opens the exact place in the lesson.', act: async (t) => { await t.scrollTo('#mission'); await t.click('.ms-open'); await sleep(3200); await t.ring('.sx-guide', 'what to do'); } },
    { say: 'You write the code right here, in the editor of VS Code, with a real terminal below. The Mentor sits beside it, and sees what you see.', act: async (t) => { await t.ring('.wc-main', 'your real files'); await sleep(2600); await t.ring('.mb-panel', 'sees your code'); } },
    { say: 'Then run the checks. Forge tests your code, and makes sure you committed and pushed.', act: async (t) => { await t.ring('.sx-top [data-run]', 'run the checks'); } },
  ] },
  { title: 'Assess', sub: 'Three rounds to unlock tomorrow', start: '/build', beats: [
    { say: 'Assess has three rounds: easy, medium, and hard. Pass all three, and the next day opens.', act: async (t) => { await t.clear(); await t.nav('/assess'); await sleep(600); await t.ring('.stepper', 'easy, medium, hard'); } },
    { say: 'Your answers are kept as you go. And questions you miss come back days later, until you own them.', act: async (t) => { await t.clear(); await t.click('[data-start="easy"]'); await sleep(1400); await t.click('.opt'); } },
  ] },
  { title: 'Progress', sub: 'What your own answers say', start: '/assess', beats: [
    { say: 'Progress shows your focused time, and which topics need work, straight from your real answers.', act: async (t) => { await t.nav('/progress'); await sleep(600); await t.ring('#topics', 'weakest first'); } },
    { say: 'And every note you ever wrote, in one place you can search.', act: async (t) => { await t.clear(); await t.scrollTo('#notes'); await t.type('#nq', 'venv'); } },
  ] },
  { title: 'Plan', sub: 'Around the world in 84 days', start: '/progress', beats: [
    { say: 'Plan is your trip around the world. Every study day is a city, and each day you finish takes you to the next one.', act: async (t) => { await t.nav('/plan'); } },
    { say: 'Drag the Earth to spin it. Click any stop, and you see exactly what that day holds.', act: async (t) => { await t.drag(1010, 420, 800, 400); await sleep(1300); await t.pickDay(41); } },
  ] },
  { title: 'Settings', sub: 'Your pace, your alerts, your limits', start: '/plan', beats: [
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
      .__rip{position:fixed;z-index:2147483646;width:14px;height:14px;margin:-7px 0 0 -7px;border-radius:50%;border:3px solid #b8892b;pointer-events:none;animation:__rip .6s ease-out forwards}
      @keyframes __rip{to{transform:scale(3.4);opacity:0}}
      .__ring{position:fixed;z-index:2147483640;border:3px solid #c79a35;border-radius:12px;pointer-events:none;box-shadow:0 0 0 3px #0c0c0d,0 0 0 9px rgba(223,185,85,.45);animation:__in .45s cubic-bezier(.34,1.56,.64,1) both}
      .__lbl{position:absolute;left:-3px;top:-36px;background:#0c0c0d;color:#fff;font:800 13px Inter,sans-serif;padding:6px 11px;border-radius:7px;border-left:5px solid #c79a35;white-space:nowrap;text-transform:none}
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
    async drag(x1, y1, x2, y2) { await page.mouse.move(x1, y1, { steps: 22 }); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 34 }); await page.mouse.up(); },
    async pickDay(n) { await page.evaluate((d) => import('/journey.js').then((m) => m.lookAt(d)), n); await sleep(1700); const p = await page.evaluate((d) => Promise.all([import('/journey.js'), import('/journey-data.js'), import('/earth.js')]).then(([m, g, e]) => { const c = e.planet.project(g.spot(m.place(d))); return { x: c.x, y: c.y }; }), n); await page.mouse.move(p.x, p.y, { steps: 24 }); await sleep(250); await page.mouse.down(); await sleep(60); await page.mouse.up(); },
    async deselect() { await page.evaluate(() => { getSelection().removeAllRanges(); document.querySelector('.mb-sel')?.classList.remove('on'); }); },
    async waitAnswer() { await page.waitForFunction(() => document.querySelectorAll('#hchat .bub.bot .md').length > 0, { timeout: 120000 }).catch(() => null); await sleep(600); await page.evaluate(() => { const c = document.getElementById('hchat'); c.scrollTop = c.scrollHeight; }); },
  };
  return t;
}

// ---------------- title cards ----------------
// fonts are embedded so the cards never depend on loading anything
const LAKE = fs.existsSync(path.join(MEDIA, 'lake.mp4')) ? path.join(MEDIA, 'lake.mp4') : null; // your footage behind the first and last card
const b64 = (f) => fs.readFileSync(f).toString('base64');
const FONT = {
  cinzel: b64(path.join(ROOT, 'node_modules', '@fontsource-variable', 'cinzel', 'files', 'cinzel-latin-wght-normal.woff2')),
  inter: b64(path.join(ROOT, 'node_modules', '@fontsource-variable', 'inter', 'files', 'inter-latin-wght-normal.woff2')),
};
const MARBLE = b64(path.join(ROOT, 'public', 'img', 'marble.webp'));
// the learner's own cut-outs stand on the title cards, the same ones the pages use
const PICS = (() => { try { return JSON.parse(fs.readFileSync(path.join(MEDIA, 'photos.json'), 'utf8')); } catch { return {}; } })();
const CUTS = (() => { try { return JSON.parse(fs.readFileSync(path.join(MEDIA, 'p', 'cuts.json'), 'utf8')); } catch { return {}; } })(); // size of each cut-out and where its head is
const pic = (key) => { const f = PICS[key]?.file && path.join(MEDIA, 'p', PICS[key].file); return f && fs.existsSync(f) ? `data:image/webp;base64,${b64(f)}` : ''; };
const CARD_PIC = { Welcome: 'fuel', 'The Mentor bar': 'build', Fuel: 'assess', Learn: 'learn', Focus: 'plan', Build: 'build', Assess: 'assess', Progress: 'progress', Plan: 'today', Settings: 'plan' };
function cardHtml({ n, total, title, sub, kind }) {
  const filmed = kind !== 'chapter' && LAKE;
  const p = pic(kind === 'chapter' ? CARD_PIC[title] || '' : 'today');
  // the head stands in the middle of the halo; a half-length photo stays smaller, so it is never cropped at its sides
  const cut = CUTS[(kind === 'chapter' ? PICS[CARD_PIC[title]] : PICS.today)?.file?.replace(/-cut\.\w+$/, '')];
  const tall = !cut || cut.h / cut.w > 1.15 ? 930 : 800;
  const place = filmed ? 'right:110px;height:960px;' : cut ? `height:${tall}px;left:${Math.round(1350 - (cut.x * tall) / cut.h)}px;` : `height:${tall}px;right:570px;transform:translateX(50%);`;
  const dots = Array.from({ length: total || 0 }, (_, i) => `<i style="background:${i + 1 === n ? '#a1761b' : i + 1 < n ? '#1a160d' : 'rgba(26,22,13,.16)'}"></i>`).join('');
  return `<!DOCTYPE html><html><head><style>
  @font-face{font-family:Cinzel;src:url(data:font/woff2;base64,${FONT.cinzel});font-weight:400 900}@font-face{font-family:Inter;src:url(data:font/woff2;base64,${FONT.inter});font-weight:100 900}
  html,body{margin:0;width:1920px;height:1080px;overflow:hidden;font-family:Inter,sans-serif;color:#1a160d;background:${filmed ? 'transparent' : `url(data:image/webp;base64,${MARBLE}) center/cover #fff`}}
  .light{position:absolute;inset:0;background:${filmed ? 'linear-gradient(92deg,rgba(255,255,255,.94),rgba(255,255,255,.7) 40%,rgba(255,255,255,0) 76%)' : 'none'}}
  .halo{position:absolute;right:190px;top:140px;width:760px;height:760px;border-radius:50%;background:radial-gradient(circle,#fdf6e0 0,#f3e0aa 38%,rgba(223,185,85,.28) 38.4% 47%,transparent 47.3%)}
  .halo::before{content:'';position:absolute;inset:-90px;border-radius:50%;background:repeating-conic-gradient(rgba(168,124,34,.8) 0 .45deg,transparent .45deg 5deg);-webkit-mask:radial-gradient(circle,transparent 45%,#000 45.3% 66%,transparent 69%)}
  .fig{position:absolute;bottom:0;${place}filter:drop-shadow(0 34px 50px rgba(60,42,6,.45))}
  .t{position:absolute;left:120px;top:${kind === 'chapter' ? 200 : 330}px;max-width:940px}.num{font:700 250px/1 Cinzel;background:linear-gradient(102deg,#a87c22,#dfb955 30%,#f6e6b0 46%,#c39a35 64%,#8a6412);-webkit-background-clip:text;color:transparent}
  h1{margin:${kind === 'chapter' ? 34 : 0}px 0 0;font:700 ${kind === 'chapter' ? 104 : 142}px/1.04 Cinzel;letter-spacing:-.02em;max-width:940px}
  p{margin:26px 0 0 4px;font-size:42px;color:#4a4232;font-weight:550}
  .dots{position:absolute;left:124px;bottom:110px;display:flex;gap:12px}.dots i{width:46px;height:7px;border-radius:8px}
  .kb{margin:44px 0 0 4px;font:600 32px Inter}.kb b{display:inline-block;border:2.5px solid #1a160d;border-bottom-width:5px;border-radius:10px;padding:3px 14px;margin:0 4px;font:700 28px Inter;background:rgba(255,255,255,.7)}
  </style></head><body><div class="light"></div>
  ${!filmed && p ? '<div class="halo"></div>' : ''}${p ? `<img class="fig" src="${p}">` : ''}
  <div class="t">${kind === 'chapter' ? `<div class="num">${n}</div>` : ''}<h1>${title}</h1><p>${sub}</p>
  ${kind === 'outro' ? '<div class="kb">Open Forge: <b>Ctrl</b><b>Alt</b><b>F</b> &nbsp; Tell it anything: <b>Ctrl</b><b>K</b></div>' : ''}</div>
  ${kind === 'chapter' ? `<div class="dots">${dots}</div>` : ''}</body></html>`;
}

/** Sample answers and focus time, written only into the throwaway copy, so the Progress chapter is not empty. */
export function demoHistory(dir) {
  const f = path.join(dir, 'progress.json');
  const p = JSON.parse(fs.readFileSync(f, 'utf8'));
  const day = JSON.parse(fs.readFileSync(path.join(ROOT, 'curriculum', 'days', 'day-01.json'), 'utf8'));
  const right = { python: 0.9, react: 0.55, stack: 0.72, career: 0.8 };
  for (const d of Object.values(p.days)) d.lessons = {}; // the video ticks a lesson, so none may be ticked already
  p.focus = {};
  [22, 45, 0, 50, 75, 30, 25, 0, 60, 95, 40, 55, 80].forEach((m, i) => { const d = new Date(Date.now() - 4 * 3600e3 - (13 - i) * 864e5); p.focus[`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`] = m * 60000; });
  const results = day.assessment.rounds.flatMap((r) => r.questions).map((q, i) => { const ok = ((i * 37) % 100) / 100 < (right[q.topic] ?? 0.7); return { qid: q.id, correct: ok, score: ok ? 1 : 0 }; });
  p.days['999'] = { lessons: {}, rounds: { easy: { attempts: [{ submittedAt: new Date().toISOString(), passed: true, score: 0.8, results }] } } };
  fs.writeFileSync(f, JSON.stringify(p));
  const at = new Date().toISOString(); const [, js, git] = day.lessons; // notes to search for; the first lesson's are typed in the video
  fs.writeFileSync(path.join(dir, 'notes.json'), JSON.stringify({ 1: { [js.id]: { text: 'const by default. Objects are like Python dicts, but the keys are strings.', at }, [git.id]: { text: 'One commit is one idea I can go back to. Never commit .venv.', at } } }));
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
  fs.mkdirSync(CACHE, { recursive: true });
  let k = 0;
  for (const ch of CHAPTERS) {
    ch.id = slug(ch.title);
    ch.key = hash(ch.start, PAGE_HELPERS, ...ch.beats.flatMap((b) => [b.say, String(b.act)]));
    for (const b of ch.beats) {
      b.wav = path.join(CACHE, `say-${hash(VOICE, b.say)}.wav`); k += 1;
      if (!fs.existsSync(b.wav)) { const tmp = path.join(WORK, 'say.wav'); tts(b.say, tmp); fs.copyFileSync(tmp, b.wav); }
      b.dur = duration(b.wav);
    }
  }
  log(`narration: ${k} lines, ${Math.round(CHAPTERS.flatMap((c) => c.beats).reduce((a, b) => a + b.dur, 0))}s (${piperOk === false ? 'system voice' : 'Piper neural voice'})`);
  const info = (ch) => { try { const r = JSON.parse(fs.readFileSync(path.join(CACHE, `${ch.id}.json`), 'utf8')); return r.key === ch.key && fs.existsSync(path.join(CACHE, `${ch.id}.mp4`)) ? r : null; } catch { return null; } };
  const todo = CHAPTERS.filter((ch) => !ONLY || ONLY.includes(ch.id));
  if (ONLY) for (const x of ONLY) if (!CHAPTERS.some((c) => c.id === x)) throw new Error(`no chapter "${x}"; there are: ${CHAPTERS.map((c) => c.id).join(', ')}`);

  // 3. demo server
  const server = spawn(process.execPath, [path.join(ROOT, 'server', 'index.js')], {
    cwd: ROOT, windowsHide: true, stdio: 'ignore',
    env: { ...process.env, FORGE_STATE_DIR: path.join(WORK, 'state'), FORGE_PORT: String(PORT), FORGE_NO_SCHEDULER: '1', FORGE_NO_CONTENTGEN: '1', FORGE_SUPERVISED: '' },
  });
  let browser; const problems = [];
  try {
    for (let i = 0; i < 60; i++) { try { if ((await fetch(`${BASE}/api/health`)).ok) break; } catch { /* starting */ } await sleep(500); }

    await fetch(`${BASE}/api/fuel`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"auto":false}' }); // Fuel plays only where the script says
    await fetch(`${BASE}/api/config`, { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: '{"revision":{"everyDays":0}}' }); // no questions at the door of the demo
    browser = await puppeteer.launch({ executablePath: BROWSER, headless: true, defaultViewport: { width: W, height: H, deviceScaleFactor: DSF }, args: ['--no-first-run', '--enable-gpu', '--use-angle=d3d11', '--hide-scrollbars', '--force-color-profile=srgb'] });
    const page = await browser.newPage();
    await page.evaluateOnNewDocument(PAGE_HELPERS);
    const t = tutor(page);

    // 4. title cards
    const cardPage = await browser.newPage();
    await cardPage.setViewport({ width: 1920, height: 1080, deviceScaleFactor: 1 });
    const shot = async (opts, file) => { await cardPage.setContent(cardHtml(opts), { waitUntil: 'load' }); await cardPage.evaluate(async () => { await document.fonts.load('700 80px Cinzel'); await document.fonts.load('800 80px Inter'); await document.fonts.ready; }); if (!(await cardPage.evaluate(() => document.fonts.check('700 80px Cinzel')))) log('warning: card font did not load'); await sleep(150); await cardPage.screenshot({ path: file, omitBackground: opts.kind !== 'chapter' && !!LAKE }); };
    await shot({ kind: 'intro', title: 'How Forge works', sub: 'A few minutes, then you build.' }, path.join(WORK, 'card-intro.png'));
    await shot({ kind: 'outro', title: 'Now go build.', sub: 'Open Today and start your first lesson.' }, path.join(WORK, 'card-outro.png'));
    for (const [i, ch] of CHAPTERS.entries()) await shot({ kind: 'chapter', n: i + 1, total: CHAPTERS.length, title: ch.title, sub: ch.sub }, path.join(WORK, `card-${i}.png`));
    await cardPage.close();

    // 5. record the chapters asked for, and turn each into its finished clip straight away
    for (const [i, ch] of todo.entries()) {
      await page.goto(`${BASE}${ch.start}`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('main .card', { timeout: 20000 }).catch(() => null);
      await sleep(1600); // let the page settle (tiles, odometers)
      const raw = path.join(WORK, `ch-${ch.id}.webm`);
      const rec = await page.screencast({ path: raw, ffmpegPath: FFMPEG });
      const t0 = Date.now();
      await sleep(500);
      for (const b of ch.beats) {
        b.at = (Date.now() - t0) / 1000;
        const until = Date.now() + b.dur * 1000 + 450;
        try { await b.act(t); } catch (e) { problems.push(`${ch.title}: ${e.message.split('\n')[0]}`); log(`  ${problems.at(-1)}`); }
        const left = until - Date.now();
        if (left > 0) await sleep(left);
      }
      await sleep(700);
      const len = (Date.now() - t0) / 1000;
      await rec.stop();
      await t.clear().catch(() => {});
      await page.evaluate(() => window.__tutor?.unzoom()).catch(() => {});
      const clip = path.join(CACHE, `${ch.id}.mp4`);
      ff(['-i', raw, '-vf', `fps=30,scale=1920:1080:flags=lanczos,setsar=1,trim=0:${len.toFixed(2)},setpts=PTS-STARTPTS,fade=t=in:st=0:d=0.3:color=0xfffdf6,fade=t=out:st=${(len - 0.35).toFixed(2)}:d=0.35:color=0xfffdf6`, ...ENC, clip]);
      fs.writeFileSync(path.join(CACHE, `${ch.id}.json`), JSON.stringify({ key: ch.key, dur: duration(clip), at: ch.beats.map((b) => b.at) }));
      log(`recorded ${i + 1}/${todo.length}: ${ch.title} (${len.toFixed(1)}s)`);
    }
  } finally {
    await browser?.close().catch(() => {});
    server.kill();
  }

  if (problems.length) throw new Error(`these steps did not work, so the video was not made:\n  ${problems.join('\n  ')}`);
  const missing = CHAPTERS.filter((ch) => !info(ch));
  if (missing.length) { log(`still to record: ${missing.map((c) => c.id).join(',')}`); if (!KEEP) fs.rmSync(WORK, { recursive: true, force: true }); return; }

  // 6. edit: cards + clips -> one video, narration on a timeline
  const segs = [];
  const filmSeg = (png, out, dur, from) => { // title over the lake, easing in a moment after the picture
    if (!LAKE) { cardSeg(png, out, dur); return; }
    ff(['-ss', String(from), '-t', String(dur), '-i', LAKE, '-loop', '1', '-framerate', '30', '-t', String(dur), '-i', png, '-filter_complex',
      `[0:v]fps=30,scale=-2:1080,crop=1920:1080,setsar=1[bg];[1:v]format=rgba,fade=t=in:st=0.7:d=0.7:alpha=1[t];[bg][t]overlay=0:'max(0,26-26*(t-0.7)/0.7)':shortest=1,fade=t=in:st=0:d=0.5:color=0xfffdf6,fade=t=out:st=${dur - 0.4}:d=0.4:color=0xfffdf6`, ...ENC, out]);
    segs.push({ file: out, dur: duration(out) });
  };
  const cardSeg = (png, out, dur = CARD) => {
    ff(['-framerate', '30', '-loop', '1', '-t', String(dur), '-i', png, '-vf', `zoompan=z='1+0.025*on/${Math.round(dur * 30)}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=1920x1080:fps=30,fade=t=in:st=0:d=0.35:color=0xfffdf6,fade=t=out:st=${dur - 0.35}:d=0.35:color=0xfffdf6`, ...ENC, out]);
    segs.push({ file: out, dur });
  };
  filmSeg(path.join(WORK, 'card-intro.png'), path.join(WORK, 'seg-intro.mp4'), 5, 2);
  const timeline = [];
  for (const [i, ch] of CHAPTERS.entries()) {
    const chapterStart = segs.reduce((a, s) => a + s.dur, 0);
    ch.at = chapterStart;
    cardSeg(path.join(WORK, `card-${i}.png`), path.join(WORK, `seg-card-${i}.mp4`));
    const clipStart = chapterStart + CARD;
    const r = info(ch);
    segs.push({ file: path.join(CACHE, `${ch.id}.mp4`), dur: r.dur });
    ch.beats.forEach((b, n) => { b.at = r.at[n]; });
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
