// Fuel: an Instagram-stories style player for the verses, dialogues and stories in fuel-data.js.
import { FUEL, TRADITIONS } from '/fuel-data.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
// likes and what was already shown live on the server, so every browser window agrees
let ST = { likes: [], seen: {} };
const post = (b) => fetch('/api/fuel', { method: 'POST', headers: { 'x-forge': '1', 'content-type': 'application/json' }, body: JSON.stringify(b) }).then((r) => r.json()).then((x) => { ST = x; return x; }).catch(() => ST);
export const loadFuel = () => fetch('/api/fuel').then((r) => r.json()).then((x) => { ST = x; return x; }).catch(() => ST);
export const likes = () => new Set(ST.likes);
export const setAuto = (auto) => post({ auto });

// big line art for each slide (drawn on a 100x100 grid)
const P = {
  chakra: '<circle cx="50" cy="50" r="40"/><circle cx="50" cy="50" r="10"/>' + Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<path d="M${50 + 10 * Math.cos(a)} ${50 + 10 * Math.sin(a)}L${50 + 40 * Math.cos(a)} ${50 + 40 * Math.sin(a)}"/>`; }).join(''),
  bow: '<path d="M30 8c30 14 30 70 0 84"/><path d="M30 8v84"/><path d="M14 50h76"/><path d="m80 42 10 8-10 8"/><path d="M14 50l-6-6M14 50l-6 6"/>',
  sun: '<circle cx="50" cy="50" r="18"/>' + Array.from({ length: 12 }, (_, i) => { const a = (i * Math.PI) / 6; return `<path d="M${50 + 26 * Math.cos(a)} ${50 + 26 * Math.sin(a)}L${50 + 40 * Math.cos(a)} ${50 + 40 * Math.sin(a)}"/>`; }).join(''),
  wave: '<path d="M6 40c11-10 22-10 33 0s22 10 33 0 22-10 22-10"/><path d="M6 58c11-10 22-10 33 0s22 10 33 0 22-10 22-10"/><path d="M6 76c11-10 22-10 33 0s22 10 33 0 22-10 22-10"/>',
  ship: '<path d="M14 66h72l-10 18H24z"/><path d="M50 12v54"/><path d="M50 16 78 56H50"/><path d="M50 24 26 56h24"/>',
  laurel: '<path d="M50 90C26 78 16 56 22 22"/><path d="M50 90c24-12 34-34 28-68"/>' + [28, 40, 52, 64].map((y) => `<path d="M${23 + (y - 22) * 0.08} ${y}c-10-2-14-8-14-14 8 0 13 6 14 14z"/><path d="M${77 - (y - 22) * 0.08} ${y}c10-2 14-8 14-14-8 0-13 6-14 14z"/>`).join(''),
  flame: '<path d="M50 92c-18 0-30-12-30-30 0-20 18-28 20-50 14 10 20 22 18 34 6-4 8-10 8-16 10 10 14 20 14 32 0 18-12 30-30 30z"/><path d="M50 92c-8 0-13-6-13-14 0-9 8-13 13-22 5 9 13 13 13 22 0 8-5 14-13 14z"/>',
  boulder: '<path d="M8 90 92 30"/><circle cx="60" cy="34" r="16"/><path d="M40 62l8-8 10 6"/><path d="M36 70l-6 12M44 66l4 14"/>',
  thread: '<path d="M50 50m-6 0a6 6 0 1 0 12 0a12 12 0 1 0-24 0a18 18 0 1 0 36 0a24 24 0 1 0-48 0a30 30 0 1 0 60 0a36 36 0 1 0-72 0"/>',
  wings: '<path d="M50 40C40 20 18 14 6 18c6 10 8 20 18 26-6 2-10 6-12 12 12 2 24-2 30-10"/><path d="M50 40c10-20 32-26 44-22-6 10-8 20-18 26 6 2 10 6 12 12-12 2-24-2-30-10"/><path d="M50 40v46"/>',
  lotus: '<path d="M50 80C36 66 36 44 50 22c14 22 14 44 0 58z"/><path d="M50 80C30 78 18 62 18 44c14 4 26 16 32 36z"/><path d="M50 80c20-2 32-18 32-36-14 4-26 16-32 36z"/><path d="M14 82h72"/>',
  star: '<path d="M50 8l11 30 32 1-25 20 9 31-27-18-27 18 9-31L7 39l32-1z"/><circle cx="50" cy="50" r="46" stroke-dasharray="3 7"/>',
  shield: '<path d="M50 8 86 20v28c0 22-16 38-36 44C30 86 14 70 14 48V20z"/><path d="M50 22v56M28 40h44"/>',
  scroll: '<path d="M24 14h48a8 8 0 0 1 0 16H24z"/><path d="M24 30v50a8 8 0 0 0 8 8h48"/><path d="M80 30v50a8 8 0 0 1-16 0V30"/><path d="M34 44h22M34 54h22M34 64h16"/>',
};
const art = (k, cls = '') => `<svg class="fuel-art ${cls}" viewBox="0 0 100 100" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round">${P[k] || P.flame}</svg>`;
const LOGO = '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4 4 14l6 6 10-10"/><path d="m14 4 6 6"/><path d="M3 21l4-4"/></svg>';
const TONES = ['flame', 'paper', 'sunrise', 'ember'];

// ---------------- today's deck ----------------
function rng(seed) { let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
export function deckFor(dateKey, state) {
  const r = rng(String(dateKey));
  // least recently shown first, shuffled within the same age, so nothing repeats until the whole library has been seen
  const age = (f) => (ST.seen[f.id] && ST.seen[f.id] !== String(dateKey) ? ST.seen[f.id] : '');
  const pick = (kind, n, avoid) => FUEL.filter((f) => f.kind === kind && !avoid.has(f.id)).map((f) => [age(f), r(), f]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]).slice(0, n).map((x) => x[2]);
  const used = new Set();
  const take = (k, n) => { const out = pick(k, n, used); out.forEach((f) => used.add(f.id)); return out; };
  const [v1, v2] = take('verse', 2);
  const [s1, s2] = take('story', 2);
  const [d1, d2] = take('dialogue', 2);
  return [{ kind: 'intro', state }, v1, d1, s1, v2, d2, s2, { kind: 'outro', state }].filter(Boolean);
}
export async function playToday(state, opts = {}) {
  await loadFuel();
  const deck = deckFor(state?.today?.today || new Date().toISOString().slice(0, 10), state);
  post({ played: true, seen: deck.map((d) => d.id).filter(Boolean) });
  return play(deck, opts);
}
export function playList(list, opts = {}) { return play(list, opts); }
/** deck: 'today', 'shuffle', 'Hindu' or a tradition name (used by the Mentor bar) */
export async function playDeck(state, deck = 'today') {
  if (/^today$/i.test(deck)) return playToday(state);
  await loadFuel();
  const list = /shuffle|all/i.test(deck) ? [...FUEL].sort(() => Math.random() - 0.5) : FUEL.filter((f) => (/hindu/i.test(deck) ? f.from !== 'Greek' : f.from.toLowerCase().includes(deck.toLowerCase()) || (/upanishad/i.test(deck) && f.from === 'Puranas')));
  return list.length ? play([...list, { kind: 'outro', state }]) : playToday(state);
}

// ---------------- slide rendering ----------------
const words = (t, base = 0.35, step = 0.045) => String(t).split(/(\s+)/).map((w, i) => (/\s+/.test(w) ? w : `<span class="w" style="--d:${(base + i * step / 2).toFixed(2)}s">${esc(w)}</span>`)).join('');
const fx = (d, cls = '') => `class="fx ${cls}" style="--d:${d}s"`;
function slideHtml(s, i) {
  const tone = s.kind === 'intro' ? 'flame' : s.kind === 'outro' ? 'sunrise' : TONES[i % TONES.length];
  if (s.kind === 'intro') {
    const st = s.state || {};
    const h = new Date().getHours();
    const greet = h < 5 ? 'Late night fuel' : h < 12 ? 'Morning fuel' : h < 17 ? 'Afternoon fuel' : 'Evening fuel';
    const film = st.scenes?.stand;
    return { tone: film ? 'film' : tone, html: `${film ? `<video class="fuel-film" autoplay muted loop playsinline poster="${film.poster}" src="${film.src}"></video>` : art('flame', 'big spin-slow')}
      <div class="fuel-in ${film ? 'low' : 'center'}">
        <div ${fx(0.1)}><span class="fuel-chip">${esc(greet)}</span></div>
        <h1 ${fx(0.25, 'fuel-mega')}>Fuel<br>up.</h1>
        <p ${fx(0.45, 'fuel-lead')}>Six short pieces from the Gita, the epics and the Greeks. Then you work.</p>
        ${st.currentDay ? `<div ${fx(0.6, 'fuel-stats')}><b>Day ${st.currentDay}</b><span>of ${st.total}</span>${st.streak ? `<b>${st.streak}</b><span>day streak</span>` : ''}</div>` : ''}
        <div ${fx(0.8, 'fuel-hint')}>Tap \u2192 next \u00b7 hold to pause</div>
      </div>` };
  }
  if (s.kind === 'outro') {
    const st = s.state || {};
    const e = st.day?.eval;
    const stage = !e ? ['/', 'Today'] : !e.learn?.ok ? ['/learn', 'Start learning'] : !e.build?.ok ? ['/build', 'Open the mission'] : !e.complete ? ['/assess', 'Take the next round'] : ['/plan', 'See the plan'];
    const film = st.scenes?.walk;
    return { tone: film ? 'film' : tone, html: `${film ? `<video class="fuel-film" autoplay muted playsinline poster="${film.poster}" src="${film.src}"></video>` : art('sun', 'big spin-slow')}
      <div class="fuel-in center ${film ? 'late' : ''}">
        <div ${fx(0.1)}><span class="fuel-chip dark">Your turn</span></div>
        <h1 ${fx(0.25, 'fuel-mega')}>Now go<br>build.</h1>
        ${st.day ? `<p ${fx(0.45, 'fuel-lead')}>Day ${st.currentDay}: <b>${esc(st.day.title)}</b></p>` : ''}
        <div ${fx(0.65, 'fuel-cta')}><a class="fuel-btn" href="${stage[0]}" data-go>${esc(stage[1])} \u2192</a><button class="fuel-btn ghost" data-replay>Replay</button></div>
      </div>` };
  }
  const head = `<div ${fx(0.05, 'fuel-from')}>${esc(s.from)}</div><h2 ${fx(0.15, 'fuel-title')}>${esc(s.title)}</h2>`;
  const foot = `<div class="fuel-foot"><div ${fx(1.1, 'fuel-src')}>\u2014 ${esc(s.source)}</div>${s.push ? `<div ${fx(1.3, 'fuel-push')}><b>TODAY</b><span>${esc(s.push)}</span></div>` : ''}</div>`;
  if (s.kind === 'verse') {
    const len = s.text.length;
    return { tone, html: `${art(s.icon, 'big')}<div class="fuel-in">${head}
      <blockquote class="fuel-verse ${len < 60 ? 'xl' : len < 140 ? 'lg' : 'md'}">${STILL ? esc(s.text) : words(s.text)}</blockquote>
      ${s.original ? `<div ${fx(0.9, 'fuel-orig')}>${esc(s.original)}</div>` : ''}${foot}</div>` };
  }
  if (s.kind === 'story') {
    return { tone, html: `${art(s.icon, 'big')}<div class="fuel-in">${head}
      <p ${fx(0.35, 'fuel-story')}>${esc(s.text)}</p>${foot}</div>` };
  }
  // dialogue: bubbles pop in one after another
  const speakers = [...new Set(s.lines.map((l) => l[0]))];
  return { tone, html: `${art(s.icon, 'big')}<div class="fuel-in">${head}
    <div class="fuel-dlg">${s.lines.map(([who, line], k) => `<div class="fuel-bub ${speakers.indexOf(who) % 2 ? 'r' : 'l'}" data-at="${(0.9 + k * 1.9).toFixed(2)}"><span class="who">${esc(who)}</span>${esc(line)}</div>`).join('')}</div>${foot}</div>` };
}
function durationOf(s) {
  if (s.kind === 'intro') return 5;
  if (s.kind === 'outro') return 0; // waits for the user
  if (s.kind === 'dialogue') return 4.5 + s.lines.length * 1.9 + (s.push ? 1.5 : 0);
  const n = (s.text.split(/\s+/).length) + (s.push ? s.push.split(/\s+/).length : 0);
  return Math.min(24, 4.5 + n * 0.26);
}

// ---------------- the player ----------------
let open = null;
export function play(slides, { startAt = 0, onClose } = {}) {
  if (open) open.close();
  const ov = document.createElement('div');
  ov.className = 'fuel-ov';
  ov.innerHTML = `<div class="fuel-back"></div>
    <button class="fuel-nav prev" aria-label="Previous">\u2039</button>
    <div class="fuel-card" role="dialog" aria-label="Forge Fuel stories">
      <div class="fuel-bars">${slides.map(() => '<i><b></b></i>').join('')}</div>
      <div class="fuel-top"><span class="fuel-av">${LOGO}</span><b>Forge Fuel</b><span class="fuel-tag"></span><span style="flex:1"></span>
        <button class="fuel-ic" data-like title="Save to favourites">\u2661</button><button class="fuel-ic" data-pause title="Pause (space)">\u275a\u275a</button><button class="fuel-ic" data-close title="Close (Esc)">\u2715</button></div>
      <div class="fuel-slide"></div>
    </div>
    <button class="fuel-nav next" aria-label="Next">\u203a</button>`;
  document.body.appendChild(ov);
  document.documentElement.classList.add('fuel-open');
  const card = ov.querySelector('.fuel-card');
  const stage = ov.querySelector('.fuel-slide');
  const bars = [...ov.querySelectorAll('.fuel-bars b')];
  const tag = ov.querySelector('.fuel-tag');
  const likeBtn = ov.querySelector('[data-like]');
  const pauseBtn = ov.querySelector('[data-pause]');
  let i = -1; let elapsed = 0; let dur = 5; let paused = false; let last = performance.now(); let raf = 0;
  const liked = likes();

  function show(k) {
    if (k < 0) k = 0;
    if (k >= slides.length) { close(); return; }
    i = k; elapsed = 0;
    const s = slides[i];
    dur = durationOf(s);
    const { tone, html } = slideHtml(s, i);
    card.className = `fuel-card tone-${tone}`;
    stage.innerHTML = `<div class="fuel-s k${i % 3}">${html}</div>`;
    tag.textContent = s.from ? `\u00b7 ${s.from}` : '';
    const late = stage.querySelector('.late'); const film = stage.querySelector('.fuel-film');
    if (late) { const go = () => late.classList.add('go'); film.addEventListener('ended', go, { once: true }); film.addEventListener('error', go, { once: true }); setTimeout(go, 5200); if (STILL) go(); }
    likeBtn.style.visibility = s.id ? 'visible' : 'hidden';
    likeBtn.textContent = s.id && liked.has(s.id) ? '\u2665' : '\u2661';
    likeBtn.classList.toggle('on', !!(s.id && liked.has(s.id)));
    bars.forEach((b, n) => { b.style.width = n < i ? '100%' : '0%'; });
    stage.querySelector('[data-replay]')?.addEventListener('click', (e) => { e.stopPropagation(); show(0); });
    stage.querySelector('[data-go]')?.addEventListener('click', () => close());
  }
  function tick(now) {
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (!paused && dur) {
      elapsed += dt;
      bars[i].style.width = `${Math.min(100, (100 * elapsed) / dur)}%`;
      if (elapsed >= dur) show(i + 1);
    } else if (!dur) bars[i].style.width = '100%';
    stage.querySelectorAll('.fuel-bub:not(.in)').forEach((b) => { if (elapsed >= Number(b.dataset.at) || STILL) b.classList.add('in'); });
    raf = requestAnimationFrame(tick);
  }
  function setPaused(p) { paused = p; card.classList.toggle('paused', p); pauseBtn.textContent = p ? '\u25b6' : '\u275a\u275a'; }
  function close() {
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', keys, true);
    ov.classList.add('out');
    document.documentElement.classList.remove('fuel-open');
    setTimeout(() => ov.remove(), 260);
    open = null;
    onClose?.();
  }
  function keys(e) {
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); show(i + 1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); show(i - 1); }
    else if (e.key === ' ') { e.preventDefault(); setPaused(!paused); }
  }
  // tap left / right, hold to pause
  let downAt = 0; let holdTimer = 0;
  card.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button, a')) return;
    downAt = performance.now();
    holdTimer = setTimeout(() => setPaused(true), 220);
  });
  card.addEventListener('pointerup', (e) => {
    if (e.target.closest('button, a')) return;
    clearTimeout(holdTimer);
    const held = performance.now() - downAt > 220;
    if (held) { setPaused(false); return; }
    const r = card.getBoundingClientRect();
    if (e.clientX - r.left < r.width * 0.3) show(i - 1); else show(i + 1);
  });
  ov.querySelector('.fuel-back').onclick = close;
  ov.querySelector('.fuel-nav.prev').onclick = () => show(i - 1);
  ov.querySelector('.fuel-nav.next').onclick = () => show(i + 1);
  ov.querySelector('[data-close]').onclick = close;
  pauseBtn.onclick = () => setPaused(!paused);
  likeBtn.onclick = () => {
    const s = slides[i]; if (!s.id) return;
    if (liked.has(s.id)) { liked.delete(s.id); post({ unlike: s.id }); } else { liked.add(s.id); post({ like: s.id }); }
    likeBtn.textContent = liked.has(s.id) ? '\u2665' : '\u2661';
    likeBtn.classList.toggle('on', liked.has(s.id));
    if (liked.has(s.id)) { likeBtn.classList.remove('pop'); void likeBtn.offsetWidth; likeBtn.classList.add('pop'); }
  };
  document.addEventListener('keydown', keys, true);
  show(startAt);
  raf = requestAnimationFrame((t) => { last = t; tick(t); });
  open = { close };
  return open;
}

export { FUEL, TRADITIONS, art };
