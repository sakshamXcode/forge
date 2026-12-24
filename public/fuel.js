// Fuel: an Instagram-stories style player for the verses, dialogues and stories in fuel-data.js.
import { FUEL, TRADITIONS } from '/fuel-data.js';
import { halo } from '/app.js';
import { planet } from '/earth.js';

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
// ---------------- today's deck ----------------
function rng(seed) { let h = 2166136261; for (const c of seed) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return () => { h ^= h << 13; h ^= h >>> 17; h ^= h << 5; return ((h >>> 0) % 100000) / 100000; }; }
const shuffled = (list, r) => list.map((x) => [r(), x]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
export function deckFor(dateKey, state) {
  const r = rng(String(dateKey));
  const used = new Set();
  const age = (f) => (ST.seen[f.id] && ST.seen[f.id] !== String(dateKey) ? ST.seen[f.id] : ''); // least recently shown first
  const take = (kind, n) => { const out = FUEL.filter((f) => f.kind === kind && !used.has(f.id)).map((f) => [age(f), r(), f]).sort((a, b) => a[0].localeCompare(b[0]) || a[1] - b[1]).slice(0, n).map((x) => x[2]); out.forEach((f) => used.add(f.id)); return out; };
  const you = shuffled(state?.photos?.stories || [], r);
  const [v1, v2] = take('verse', 2); const [d1] = take('dialogue', 1); const [s1] = take('story', 1);
  const mine = you.slice(0, 2).map((y) => ({ kind: 'you', photo: y, line: y.line, text: y.text }));
  const walk = state?.scenes?.walk && state?.photos?.walk ? { kind: 'walk', ...state.photos.walk } : null;
  const h = new Date().getHours(); const short = h >= 23 || h < 5; // late: three slides, then work
  return withPhotos((short ? [{ kind: 'intro' }, h % 2 ? v1 : mine[0], { kind: 'outro' }] : [{ kind: 'intro' }, mine[0], v1, d1, mine[1], s1, v2, walk, { kind: 'outro' }]).filter(Boolean), state, you.slice(2));
}
/** Every slide gets one of the learner's photos; none repeats until all were used. */
function withPhotos(slides, state, pool) {
  const all = pool?.length ? pool : shuffled(state?.photos?.stories || [], rng(String(Math.random())));
  let k = 0;
  return slides.map((x) => (['verse', 'story', 'dialogue'].includes(x.kind) && all.length ? { ...x, photo: all[k++ % all.length] } : x));
}
export async function playToday(state, opts = {}) {
  await loadFuel();
  const deck = deckFor(state?.today?.today || new Date().toISOString().slice(0, 10), state);
  post({ played: true, seen: deck.map((d) => d.id).filter(Boolean) });
  return play(deck, { ...opts, state });
}
export function playList(list, opts = {}) { return play(withPhotos(list, opts.state), opts); }
/** deck: 'today', 'shuffle', 'Hindu' or a tradition name (used by the Mentor bar) */
export async function playDeck(state, deck = 'today') {
  if (/^today$/i.test(deck)) return playToday(state);
  await loadFuel();
  const list = /shuffle|all/i.test(deck) ? shuffled(FUEL, Math.random) : FUEL.filter((f) => (/hindu/i.test(deck) ? f.from !== 'Greek' : f.from.toLowerCase().includes(deck.toLowerCase()) || (/upanishad/i.test(deck) && f.from === 'Puranas')));
  return list.length ? playList([...list, { kind: 'outro' }], { state }) : playToday(state);
}

// ---------------- slides ----------------
const ring = (st) => (st ? halo(st.completed, st.currentDay, st.total) : '');
const words = (t) => (STILL ? esc(t) : String(t).split(' ').map((w, i) => `<span class="w" style="--d:${(0.45 + i * 0.045).toFixed(2)}s">${esc(w)}</span>`).join(' '));
const fx = (d, cls = '') => `class="fx ${cls}" style="--d:${d}s"`;
const img = (p, cls) => (p ? `<div class="${cls}"><img src="${p.src}" alt="" style="object-position:${p.pos || '50% 35%'}"></div>` : '');
const film = (v, cls, loop) => (v ? `<div class="${cls}"><video autoplay muted playsinline ${loop ? 'loop' : ''} src="${v.src}" poster="${v.poster}"></video></div>` : '');
function slide(s, i, st) {
  const side = i % 2 ? 'left' : 'right';
  const push = s.push ? `<p ${fx(1.5, 'push')}><b>Today</b>${esc(s.push)}</p>` : '';
  const src = s.source ? `<div ${fx(1.25, 'src')}>${esc(s.source)}</div>` : '';
  if (s.kind === 'intro') {
    const n = String(st?.user?.name || '').split(' ')[0];
    const h = new Date().getHours();
    return `<div class="fs right">${film(st?.scenes?.stand, 'bleed', true) || img(st?.photos?.stories?.[0], 'bleed')}<div class="tx"><p ${fx(0.2, 'kick')}>${h < 5 ? 'It is late, and you are here' : h < 12 ? 'Before the day takes you' : h < 17 ? 'Halfway through the day' : 'Before you start tonight'}</p><h1 ${fx(0.35, 'mega')}>${n ? `${esc(n)},<br>` : ''}fuel up.</h1><p ${fx(0.6, 'say')}>${st?.currentDay ? `Day ${st.currentDay} of ${st.total}${st.streak > 1 ? `, ${st.streak} days in a row` : ''}. ` : ''}Two minutes. Then you build.</p></div></div>`;
  }
  if (s.kind === 'outro') {
    const t = st?.tonight; const rest = t && t.state !== 'open'; const you = st?.photos?.today?.cut;
    return `<div class="fs final">${film(st?.scenes?.lake, 'full', true)}<div class="lightleak"></div>${you ? `<img class="figure" src="${you.src}" alt="" style="--w:${you.w};--h:${you.h}">` : ''}<div class="tx"><h1 ${fx(0.3, 'mega')}>${rest ? 'Rest<br>well.' : 'Now go<br>build.'}</h1>${st?.day ? `<p ${fx(0.6, 'say')}>${rest ? `Next: ${esc(t.title)}` : `Day ${st.currentDay}: ${esc(st.day.title)}`}</p>` : ''}<div ${fx(0.8, 'cta')}><a class="btn primary" href="${esc(!t ? '/' : rest ? '/plan' : t.next.to)}" data-go>${esc(!t ? 'Go to Today' : rest ? 'See what is next' : t.next.label)}</a><button class="btn" data-focus>Focus for 25 minutes</button><button class="btn" data-replay>Play it again</button></div></div></div>`;
  }
  if (s.kind === 'walk') return `<div class="fs left">${film(st?.scenes?.walk, 'bleed', false)}<div class="tx"><h1 ${fx(0.4, 'mega')}>${esc(s.line)}</h1><p ${fx(0.8, 'say')}>${esc(s.text)}</p></div></div>`;
  if (s.kind === 'you') return `<div class="fs ${side}">${img(s.photo, 'bleed')}<div class="tx"><h1 class="mega">${words(s.line)}</h1><p ${fx(1, 'say')}>${esc(s.text)}</p></div></div>`;
  const frame = `<div class="archwrap">${ring(st)}${img(s.photo, 'arch') || `<div class="arch empty">${art(s.icon)}</div>`}</div>`;
  const kick = `<p ${fx(0.15, 'kick')}>${esc(s.from === 'Greek' ? 'From the Greeks' : `From the ${s.from}`)}</p>`;
  if (s.kind === 'verse') return `<div class="fs ${side}">${frame}<div class="tx">${kick}<blockquote class="${s.text.length < 70 ? 'xl' : s.text.length < 150 ? 'lg' : 'md'}">${words(s.text)}</blockquote>${s.original ? `<div ${fx(1.1, 'orig')}>${esc(s.original)}</div>` : ''}${src}${push}</div></div>`;
  if (s.kind === 'story') return `<div class="fs ${side}">${frame}<div class="tx">${kick}<h2 ${fx(0.3)}>${esc(s.title)}</h2><p ${fx(0.5, 'tale')}>${esc(s.text)}</p>${src}${push}</div></div>`;
  const who = [...new Set(s.lines.map((l) => l[0]))];
  return `<div class="fs ${side}">${frame}<div class="tx">${kick}<h2 ${fx(0.3)}>${esc(s.title)}</h2><div class="talk">${s.lines.map(([w, line], k) => `<div class="say2 ${who.indexOf(w) % 2 ? 'r' : ''}" data-at="${(0.8 + k * 1.9).toFixed(2)}"><b>${esc(w)}</b>${esc(line)}</div>`).join('')}</div>${src}${push}</div></div>`;
}
function seconds(s) {
  if (s.kind === 'outro') return 0; // waits
  if (s.kind === 'intro') return 6;
  if (s.kind === 'walk') return 5.6;
  if (s.kind === 'dialogue') return 5 + s.lines.length * 1.9;
  return Math.min(26, 4.5 + `${s.line || ''} ${s.text || ''} ${s.push || ''}`.split(/\s+/).length * 0.27);
}

// ---------------- player: full screen, tap or arrows to move, hold or space to pause ----------------
let open = null;
document.addEventListener('forge-page', () => open?.close());
export function play(slides, { startAt = 0, onClose, state = null } = {}) {
  open?.close();
  const ov = document.createElement('div');
  ov.className = 'fuel-ov';
  ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Fuel');
  ov.innerHTML = `<div class="fu-stage"></div><div class="fu-sweep"></div><button class="fu-close" data-close>Skip to work</button>
    <div class="fu-ctl"><button data-prev aria-label="Back">\u2039</button><div class="fu-dots ${slides.length > 12 ? 'long' : ''}">${slides.length > 12 ? '<i class="on"><b></b></i><span></span>' : slides.map(() => '<i><b></b></i>').join('')}</div><button data-next aria-label="Next">\u203a</button><button data-pause aria-label="Pause">\u275a\u275a</button><button data-like aria-label="Save this one">\u2661</button></div>`;
  document.body.appendChild(ov);
  document.documentElement.classList.add('fuel-open');
  const stage = ov.querySelector('.fu-stage'); const sweep = ov.querySelector('.fu-sweep');
  const dots = [...ov.querySelectorAll('.fu-dots i')]; const long = ov.querySelector('.fu-dots span'); const fill = () => (long ? dots[0] : dots[i])?.firstChild;
  const likeBtn = ov.querySelector('[data-like]'); const pauseBtn = ov.querySelector('[data-pause]');
  let i = -1; let el = 0; let dur = 5; let paused = false; let last = performance.now(); let raf = 0;
  const liked = likes();
  const paintLike = () => { const id = slides[i].id; likeBtn.style.visibility = id ? 'visible' : 'hidden'; likeBtn.textContent = liked.has(id) ? '\u2665' : '\u2661'; likeBtn.classList.toggle('on', liked.has(id)); };
  function show(k) {
    if (k >= slides.length) { close(); return; }
    k = Math.max(0, k);
    const back = k < i;
    i = k; el = 0; dur = seconds(slides[i]);
    const old = stage.lastElementChild;
    if (old) { old.classList.add('bye'); setTimeout(() => old.remove(), 320); }
    stage.insertAdjacentHTML('beforeend', slide(slides[i], i, state));
    if (old && !STILL) { sweep.className = 'fu-sweep'; void sweep.offsetWidth; sweep.className = `fu-sweep go ${back ? 'back' : ''}`; }
    const now = stage.lastElementChild;
    now.querySelector('[data-replay]')?.addEventListener('click', (e) => { e.stopPropagation(); show(0); });
    now.querySelector('[data-focus]')?.addEventListener('click', (e) => { e.stopPropagation(); close(); import('/focus.js').then((m) => m.startFocus(25)); });
    now.querySelector('[data-go]')?.addEventListener('click', () => close());
    if (long) long.textContent = `${i + 1} of ${slides.length}`; else dots.forEach((x, n) => { x.className = n < i ? 'was' : n === i ? 'on' : ''; });
    ov.querySelector('[data-prev]').disabled = i === 0;
    aim();
    paintLike();
  }
  function tick(t) {
    const dt = Math.min(0.1, (t - last) / 1000); last = t;
    if (!paused && dur) { el += dt; fill().style.transform = `scaleX(${Math.min(1, el / dur)})`; if (el >= dur) show(i + 1); } else if (!dur) fill().style.transform = 'none';
    stage.lastElementChild?.querySelectorAll('.say2:not(.in)').forEach((b) => { if (el >= Number(b.dataset.at) || STILL) b.classList.add('in'); });
    raf = requestAnimationFrame(tick);
  }
  /** The Earth shows behind the photo half of the slide. */
  const aim = () => { const right = stage.lastElementChild?.classList.contains('right'); planet.aim?.({ x: right ? 0.74 : 0.26, y: 0.5, r: 0.25, calm: 0.05 }, 1100); };
  const pause = (p) => { paused = p; ov.classList.toggle('paused', p); pauseBtn.textContent = p ? '\u25b6' : '\u275a\u275a'; ov.querySelectorAll('.fs:not(.bye) video').forEach((v) => (p ? v.pause() : v.play().catch(() => {}))); };
  function close() {
    cancelAnimationFrame(raf); document.removeEventListener('keydown', keys, true);
    ov.classList.add('out'); document.documentElement.classList.remove('fuel-open'); setTimeout(() => ov.remove(), 420);
    open = null; planet.view?.(location.pathname); if (location.pathname === '/' && state) import('/journey.js').then((m) => m.startJourney(state)); onClose?.();
  }
  function keys(e) {
    const f = { Escape: close, ArrowRight: () => show(i + 1), ArrowLeft: () => show(i - 1), ' ': () => pause(!paused) }[e.key];
    if (f) { e.preventDefault(); e.stopPropagation(); f(); }
  }
  let at = 0; let hold = 0;
  ov.addEventListener('pointerdown', (e) => { if (e.target.closest('button, a')) return; at = performance.now(); hold = setTimeout(() => pause(true), 230); });
  ov.addEventListener('pointerup', (e) => { if (e.target.closest('button, a') || !at) return; clearTimeout(hold); const held = performance.now() - at > 230; at = 0; if (held) { pause(false); return; } show(e.clientX < innerWidth * 0.25 ? i - 1 : i + 1); });
  ov.querySelector('[data-close]').onclick = close;
  ov.querySelector('[data-prev]').onclick = () => show(i - 1);
  ov.querySelector('[data-next]').onclick = () => show(i + 1);
  pauseBtn.onclick = () => pause(!paused);
  likeBtn.onclick = () => { const id = slides[i].id; if (!id) return; if (liked.has(id)) { liked.delete(id); post({ unlike: id }); } else { liked.add(id); post({ like: id }); } paintLike(); };
  document.addEventListener('keydown', keys, true);
  show(startAt);
  raf = requestAnimationFrame((t) => { last = t; tick(t); });
  open = { close };
  return open;
}

export { FUEL, TRADITIONS, art };
