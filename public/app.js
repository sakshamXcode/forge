// Shared front-end helpers for every Forge page.
import { marked } from '/vendor/marked.js';
import { mountEarth } from '/earth.js';
import { cityOf } from '/journey-data.js';
import { api, go, scopeOf, outdated, appear } from '/router.js';

mountEarth(); // the planet behind every page

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc, api, go };

// Markdown: our own content + Claude output. Raw HTML is escaped and only safe link schemes are allowed.
marked.use({
  gfm: true,
  renderer: {
    html(token) { return esc(typeof token === 'string' ? token : token.text); },
    link(token) {
      const href = String(token.href || '');
      const text = this.parser.parseInline(token.tokens);
      if (!/^(https?:|mailto:|\/|#)/i.test(href)) return text;
      const ext = /^https?:/i.test(href);
      return `<a href="${esc(href)}"${ext ? ' target="_blank" rel="noopener noreferrer"' : ''}>${text}</a>`;
    },
    image(token) { return `<a href="${esc(token.href)}" target="_blank" rel="noopener">[image: ${esc(token.text || token.href)}]</a>`; },
  },
});

export function md(text) {
  return marked.parse(String(text ?? ''));
}
export function highlight(root = document) {
  if (!window.hljs) return;
  root.querySelectorAll('pre code:not(.hljs)').forEach((el) => {
    try { window.hljs.highlightElement(el); } catch { /* ignore */ }
    const pre = el.parentElement;
    if (pre && !pre.querySelector('.copy')) {
      const b = document.createElement('button');
      b.className = 'btn sm copy';
      b.textContent = 'Copy';
      b.onclick = () => { navigator.clipboard.writeText(el.innerText); b.textContent = 'Copied'; setTimeout(() => { b.textContent = 'Copy'; }, 1200); };
      pre.appendChild(b);
    }
  });
}
export function setMd(el, text) {
  el.innerHTML = md(text);
  highlight(el);
}

// ---------------- UI bits ----------------
export function toast(msg, kind = '') {
  let box = document.getElementById('toasts');
  if (!box) { box = document.createElement('div'); box.id = 'toasts'; document.body.appendChild(box); }
  const t = document.createElement('div');
  t.className = `tst ${kind}`;
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.remove(), kind === 'err' ? 7000 : 4000);
}

export const fmtMs = (ms) => { const m = Math.floor(ms / 60000); return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}m`; };
export const fmtDate = (s) => new Date(`${s}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short' });
export const fmtTime = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
export const qs = (k) => new URLSearchParams(location.search).get(k);

export function statusPill(t) {
  if (!t) return '';
  const map = {
    not_started: ['', 'Starts soon'],
    on_track: ['ok', 'On track'],
    done_today: ['ok', "Today is done"],
    ahead: ['ok', `${t.ahead} day${t.ahead > 1 ? 's' : ''} ahead`],
    behind: ['bad', `${t.behind} day${t.behind > 1 ? 's' : ''} behind`],
    graduated: ['ok', 'Graduated'],
  };
  const [cls, label] = map[t.state] || ['', t.state];
  return `<span class="pill ${cls}">${label}${t.paused ? ', paused' : ''}</span>`;
}

export const TRACK_LABEL = { python: 'PYTHON', react: 'REACT / TS', stack: 'STACK', career: 'CAREER' }; // overridden by programme track_labels

// ---------------- icons (Lucide-style, inline) ----------------
const I = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
export const ICONS = {
  today: I('<path d="M3 12h4l3-8 4 16 3-8h4"/>'),
  learn: I('<path d="M2 4h6a4 4 0 0 1 4 4v12a3 3 0 0 0-3-3H2z"/><path d="M22 4h-6a4 4 0 0 0-4 4v12a3 3 0 0 1 3-3h7z"/>'),
  build: I('<path d="m14.7 6.3 3 3"/><path d="M5 19 16.5 7.5a2.1 2.1 0 0 0-3-3L2 16v3z"/><path d="M14 20h8"/>'),
  assess: I('<path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/>'),
  plan: I('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  code: I('<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="6" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8 7.5 11 16M16 7.5 13 16M8.5 6h7"/>'),
  mentor: I('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>'),
  search: I('<circle cx="11" cy="11" r="7"/><path d="m21 21-4.3-4.3"/>'),
  cal: I('<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>'),
  clock: I('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  flame: I('<path d="M12 2s5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 1-3.5S9 11 11 11c0-4 1-9 1-9z"/>'),
  sun: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>',
  monitor: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
  logo: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4 4 14l6 6 10-10"/><path d="m14 4 6 6"/><path d="M3 21l4-4"/></svg>',
  arrow: I('<path d="M5 12h14M13 6l6 6-6 6"/>'),
  help: I('<circle cx="12" cy="12" r="9"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3M12 17h.01"/>'),
  chart: I('<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>'),
  gear: I('<circle cx="12" cy="12" r="3.2"/><path d="M12 2.5v3M12 18.5v3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M2.5 12h3M18.5 12h3M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>'),
  eye: I('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  play: I('<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>'),
  timer: I('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>'),
};

const NAV = [
  [['/', 'Today', 'today'], ['/fuel', 'Fuel', 'flame'], ['/learn', 'Learn', 'learn'], ['/build', 'Build', 'build'], ['/assess', 'Assess', 'assess']],
  [['/plan', 'Plan', 'plan'], ['/progress', 'Progress', 'chart'], ['/codemap', 'Code Map', 'code']],
  [['/settings', 'Settings', 'gear'], ['/howto', 'How to', 'help']],
];

let shellState = null;
const CACHE = 'forge.state';
/** The last known state, so menu, portrait and Mentor bar are there before the page's first paint. */
export function cachedState() { try { return JSON.parse(sessionStorage.getItem(CACHE) || 'null'); } catch { return null; } }
/** Menu, top bar and layout. Runs from /shell.js before the first paint; renderNav() then brings fresh data. */
export function buildShell(active) {
  if (document.querySelector('.sidebar')) return;
  document.body.classList.add('has-shell');
  const side = document.createElement('aside');
  side.className = 'sidebar';
  side.innerHTML = `<a class="idcard" href="/" aria-label="Forge, go to Today"><span class="ph"><i></i></span><b id="meName">Forge</b><span id="meDay">&nbsp;</span></a>
    <nav class="nav" aria-label="Pages"><span class="nav-pill"></span>${NAV.map((items) => items.map(([h, l, ic]) => `<a class="nav-item" href="${h}" title="${l}">${ICONS[ic]}<span>${l}</span></a>`).join('')).join('<hr>')}</nav>
    <div class="side-card" id="sideCard"></div>
    <div class="side-foot"><button class="theme-btn" id="themeBtn" title="Switch theme"></button></div>`;
  const head = document.createElement('div');
  head.className = 'pagehead';
  head.innerHTML = '<div class="crumbs"></div><div class="topstat" id="topstat"></div>';
  document.body.prepend(side, head);
  const tb = side.querySelector('#themeBtn');
  const paintTheme = () => { const p = window.forgeTheme?.get() || 'light'; tb.innerHTML = `${ICONS[p === 'system' ? 'monitor' : p === 'light' ? 'sun' : 'moon']}<span>${p === 'system' ? 'System theme' : p === 'light' ? 'Light theme' : 'Dark theme'}</span>`; };
  tb.onclick = () => { window.forgeTheme?.cycle(); paintTheme(); };
  document.addEventListener('forge-theme', paintTheme);
  paintTheme();
  const pill = side.querySelector('.nav-pill');
  const mark = (path) => {
    const at = path === '/admin' ? '/settings' : path;
    side.querySelectorAll('.nav-item').forEach((a) => {
      const on = a.getAttribute('href') === at;
      a.classList.toggle('active', on);
      if (on) { a.setAttribute('aria-current', 'page'); pill.style.transform = `translateY(${a.offsetTop}px)`; } else a.removeAttribute('aria-current');
    });
    head.querySelector('.crumbs').textContent = NAV.flat().find(([h]) => h === at)?.[1] || '';
  };
  pill.style.transition = 'none'; mark(active); void pill.offsetWidth; pill.style.transition = '';
  document.addEventListener('forge-page', (e) => mark(e.detail));
  const known = cachedState();
  if (known) paintTop(known);
}

// ---------------- the page header ----------------
const DASH = 2.7; // each day is one ray on a circle that is 10 units per day long
/** The programme as a halo: one ray per day, gold for the days done, a long dark one for today. */
export function halo(done, today, total, extra = '') {
  const ray = (cls, dashes) => `<circle class="ray ${cls}" cx="170" cy="170" r="140" pathLength="${total * 10}" stroke-dasharray="${dashes}" transform="rotate(-90 170 170)"`;
  return `<svg class="halo" viewBox="0 0 340 340" role="img" aria-label="Day ${today} of ${total}, ${done} done">${extra || '<circle class="disc" cx="170" cy="170" r="104"/>'}
    ${ray('', `${DASH} ${10 - DASH}`)}/>${done ? `${ray('done', `${`${DASH} ${10 - DASH} `.repeat(done - 1)}${DASH} ${total * 10 - done * 10 + 10 - DASH}`)}/>` : ''}${today && done < total ? `${ray('now', `${DASH + 0.6} ${total * 10}`)} stroke-dashoffset="${-(today - 1) * 10 + 0.3}"/>` : ''}</svg>`;
}
/** One of the learner's cut-out portraits, placed by its head: head = pixels from hair to chin, x and y = where the middle of the face and the top of the hair go. */
export function bust(cut, { head, x, y }) {
  const k = head / 300;
  return cut ? `<img src="${cut.src}" alt="" decoding="async" style="width:${(cut.w * k).toFixed(1)}px;left:calc(${x} - ${(cut.x * k).toFixed(1)}px);top:${(y - cut.y * k).toFixed(1)}px">` : '';
}
/** The same header on every page: where you are, the title, one line, the controls at the bottom left, and the learner in front of their 84 days. */
export function pageHead({ eyebrow = '', title, line = '', ctl = '', name = '' }) {
  const s = shellState; const cut = s?.photos?.[location.pathname.slice(1).replace('admin', 'settings')]?.cut;
  const bar = document.querySelector('.crumbs'); if (bar) bar.textContent = name || title;
  return `<header class="phero"><div class="eyebrow">${esc(eyebrow)}</div><h1 class="${title.length > 40 ? 'two' : ''}" style="--n:${Math.max(title.length, 16)}">${esc(title)}</h1>
    <p class="line" title="${esc(line)}">${esc(line)}</p><div class="ctl">${ctl}</div>
    ${s ? `<div class="who">${halo(s.completed, s.currentDay, s.total)}${bust(cut, { head: 140, x: 'var(--face)', y: 42 })}</div>` : ''}</header>`;
}
/** "1 day", "3 days" */
export const count = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** What a page script starts with: const { api, renderNav, every, ... } = page(); All of it stops when the learner leaves the page (see router.js). */
export function page(id) {
  const p = scopeOf(id);
  return { api: p.api, renderNav: (active) => p.hold(renderNav(active, p)), hold: p.hold, wait: p.wait, every: p.every, onPage: p.onPage, onLeave: p.onLeave };
}
async function renderNav(active, p) {
  buildShell(active);
  try {
    const s = await p.hold(p.state || api.get('/api/state')); // the router asked for it at the click
    outdated(s);
    if (!s.setupComplete && location.pathname !== '/setup') { location.href = '/setup'; return new Promise(() => {}); }
    if (s.program?.trackLabels) Object.assign(TRACK_LABEL, Object.fromEntries(Object.entries(s.program.trackLabels).map(([k, v]) => [k, String(v).toUpperCase()])));
    shellState = s;
    try { sessionStorage.setItem(CACHE, JSON.stringify(s)); } catch { /* storage full or private */ }
    paintTop(s);
    import('/mentor.js').then((m) => { m.mountMentor(s); m.pageShown(p.query.get('ask')); });
    import('/focus.js').then((m) => m.initFocus(s));
    if (['/', '/plan'].includes(active)) import('/journey.js').then((m) => m.startJourney(s));
    tourOnLoad(active, p);
    fuelOnLoad(s, active, p);
    bootActions(p);
    return s;
  } catch (e) {
    document.getElementById('topstat').innerHTML = `<span class="pill bad">server offline</span>`;
    throw e;
  }
}

export function paintTop(s) {
  shellState = s;
  const nm = document.getElementById('meName');
  if (nm) nm.textContent = String(s.user?.name || 'Forge').split(' ')[0];
  const dy = document.getElementById('meDay');
  if (dy) dy.textContent = `Day ${s.currentDay} of ${s.total}`;
  const ph = document.querySelector('.idcard .ph');
  if (ph && s.photos?.avatar && !ph.querySelector('img')) ph.innerHTML = `<img src="${s.photos.avatar.src}" alt="" style="object-position:${s.photos.avatar.pos || '50% 30%'}">`;
  const card = document.getElementById('sideCard');
  if (card) {
    card.innerHTML = `<div class="bar" title="${s.completed} of ${s.total} days done"><i style="--v:${s.total ? s.completed / s.total : 0}"></i></div><div class="row between tiny muted" style="margin-top:8px"><span>${s.streak ? `${count(s.streak, 'day')} in a row` : `${s.completed} done`}</span>${s.today.projectedFinish ? `<span title="At today's pace">to ${new Date(`${s.today.projectedFinish}T12:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</span>` : ''}</div>`;
  }
  const el = document.getElementById('topstat');
  if (!el) return;
  el.innerHTML = `${statusPill(s.today)}<button class="btn" id="timerBtn" title="Focus mode: a timed session with no distractions">${ICONS.timer}<span id="timerVal">Focus</span></button>`;
  document.getElementById('timerBtn').onclick = () => import('/focus.js').then((m) => m.openFocus());
}

// ---------------- custom date & time pickers (replace native inputs automatically) ----------------
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
function closePops(except) { document.querySelectorAll('.picker.open').forEach((p) => { if (p !== except) { p.classList.remove('open'); p.querySelector('.pop')?.remove(); } }); }
document.addEventListener('mousedown', (e) => { if (!e.target.closest('.picker')) closePops(); });

function enhanceDate(input) {
  const wrap = document.createElement('span');
  wrap.className = 'picker';
  input.parentNode.insertBefore(wrap, input);
  input.type = 'hidden';
  wrap.appendChild(input);
  const trig = document.createElement('button');
  trig.type = 'button';
  trig.className = 'trigger';
  wrap.prepend(trig);
  const label = () => {
    trig.innerHTML = `${ICONS.cal}${input.value ? `<span>${new Date(`${input.value}T12:00:00`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</span>` : '<span class="ph">Pick a date</span>'}`;
  };
  label();
  let view = input.value ? new Date(`${input.value}T12:00:00`) : new Date();
  trig.onclick = () => {
    if (wrap.classList.contains('open')) { closePops(); return; }
    closePops(wrap);
    wrap.classList.add('open');
    view = input.value ? new Date(`${input.value}T12:00:00`) : new Date();
    const pop = document.createElement('div');
    pop.className = 'pop cal';
    wrap.appendChild(pop);
    const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const draw = () => {
      const y = view.getFullYear();
      const m = view.getMonth();
      const first = new Date(y, m, 1);
      const start = new Date(y, m, 1 - ((first.getDay() + 6) % 7));
      const todayIso = iso(new Date());
      let cells = '';
      for (let i = 0; i < 42; i++) {
        const d = new Date(start.getFullYear(), start.getMonth(), start.getDate() + i);
        const v = iso(d);
        cells += `<button type="button" data-v="${v}" class="${d.getMonth() !== m ? 'out' : ''} ${v === todayIso ? 'today' : ''} ${v === input.value ? 'sel' : ''}">${d.getDate()}</button>`;
      }
      pop.innerHTML = `<div class="cal-head"><button type="button" data-nav="-1">‹</button><span>${MONTHS[m]} ${y}</span><button type="button" data-nav="1">›</button></div>
        <div class="cal-grid">${['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => `<span class="dow">${d}</span>`).join('')}${cells}</div>
        <div class="cal-foot"><button type="button" class="btn sm ghost" data-clear>Clear</button><button type="button" class="btn sm" data-today>Today</button></div>`;
      pop.querySelectorAll('[data-nav]').forEach((b) => { b.onclick = () => { view = new Date(y, m + Number(b.dataset.nav), 1); draw(); }; });
      pop.querySelectorAll('[data-v]').forEach((b) => { b.onclick = () => set(b.dataset.v); });
      pop.querySelector('[data-today]').onclick = () => set(iso(new Date()));
      pop.querySelector('[data-clear]').onclick = () => set('');
    };
    const set = (v) => { input.value = v; label(); closePops(); input.dispatchEvent(new Event('change', { bubbles: true })); };
    draw();
  };
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', { get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); label(); }, configurable: true });
}

function enhanceTime(input) {
  const wrap = document.createElement('span');
  wrap.className = 'picker';
  wrap.style.minWidth = '130px';
  input.parentNode.insertBefore(wrap, input);
  input.type = 'hidden';
  wrap.appendChild(input);
  const trig = document.createElement('button');
  trig.type = 'button';
  trig.className = 'trigger';
  wrap.prepend(trig);
  const fmt12 = (v) => { if (!v) return ''; const [h, m] = v.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const label = () => { trig.innerHTML = `${ICONS.clock}${input.value ? `<span class="mono">${fmt12(input.value)}</span>` : '<span class="ph">--:--</span>'}`; };
  label();
  trig.onclick = () => {
    if (wrap.classList.contains('open')) { closePops(); return; }
    closePops(wrap);
    wrap.classList.add('open');
    const [h0, m0] = (input.value || '09:00').split(':').map(Number);
    let h = h0;
    let m = m0;
    const pop = document.createElement('div');
    pop.className = 'pop';
    wrap.appendChild(pop);
    const draw = () => {
      pop.innerHTML = `<div class="time-pop"><div class="time-col"><div class="lbl">HOUR</div>${Array.from({ length: 24 }, (_, i) => `<button type="button" data-h="${i}" class="${i === h ? 'sel' : ''}">${String(i).padStart(2, '0')}</button>`).join('')}</div>
        <div class="time-col"><div class="lbl">MIN</div>${Array.from({ length: 12 }, (_, i) => i * 5).concat(m % 5 ? [m] : []).sort((a, b) => a - b).map((i) => `<button type="button" data-m="${i}" class="${i === m ? 'sel' : ''}">${String(i).padStart(2, '0')}</button>`).join('')}</div></div>
        <div class="cal-foot"><span class="tiny faint" style="align-self:center">${fmt12(`${h}:${m}`)}</span><button type="button" class="btn sm primary" data-ok>Set</button></div>`;
      pop.querySelectorAll('[data-h]').forEach((b) => { b.onclick = () => { h = Number(b.dataset.h); draw(); }; });
      pop.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { m = Number(b.dataset.m); draw(); }; });
      pop.querySelector('[data-ok]').onclick = () => { input.value = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`; label(); closePops(); input.dispatchEvent(new Event('change', { bubbles: true })); };
      pop.querySelector('.time-col .sel')?.scrollIntoView({ block: 'center' });
    };
    draw();
  };
  const desc = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');
  Object.defineProperty(input, 'value', { get() { return desc.get.call(this); }, set(v) { desc.set.call(this, v); label(); }, configurable: true });
}

function enhance(root = document) {
  root.querySelectorAll?.('input[type=date]:not([data-native])').forEach(enhanceDate);
  root.querySelectorAll?.('input[type=time]:not([data-native])').forEach(enhanceTime);
}
new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) enhance(n); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => enhance());

export function ytThumb(url) {
  const m = String(url).match(/[?&]v=([\w-]{11})/) || String(url).match(/youtu\.be\/([\w-]{11})/);
  return m ? `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg` : null;
}

export function ring(pct, size = 64, color = 'var(--accent)') {
  const r = (size - 7) / 2;
  const c = 2 * Math.PI * r;
  const p = Math.max(0, Math.min(1, pct));
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke-width="5" style="stroke:rgba(var(--fg-rgb),.08)"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="5" stroke-linecap="round"
      class="ring-p" data-off="${c * (1 - p)}" stroke-dasharray="${c}" stroke-dashoffset="${c}" transform="rotate(-90 ${size / 2} ${size / 2})" style="transition:stroke-dashoffset 1.1s cubic-bezier(.6,0,.2,1)"/>
    <text x="50%" y="55%" text-anchor="middle" style="fill:var(--text)" font-size="${size / 4.6}" font-weight="700" font-family="Inter, sans-serif">${Math.round(p * 100)}%</text></svg>`;
}

/** Day complete: the short celebration clip, full screen. */
export function celebrate(day) {
  const v = shellState?.scenes?.cheers;
  const o = document.createElement('div');
  o.className = 'cheer';
  const total = shellState?.total || 84; const next = day < total ? cityOf(day + 1, total).name : null;
  o.innerHTML = `${v ? `<video autoplay muted loop playsinline src="${v.src}" poster="${v.poster}"></video>` : ''}<div><h1>You earned this.</h1><p>${next ? `Day ${day} is done. Next stop: ${next}.` : 'You went all the way around the world.'}</p><div class="row">${next ? `<a class="btn primary" href="/?arrive=${day + 1}">Fly to ${next}</a>` : ''}<button class="btn" data-x>${next ? 'Stay here' : 'Close'}</button></div></div>`;
  document.body.appendChild(o);
  const close = () => { o.classList.add('out'); setTimeout(() => o.remove(), 400); document.removeEventListener('keydown', esc1, true); document.removeEventListener('forge-page', close); };
  const esc1 = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
  document.addEventListener('keydown', esc1, true);
  document.addEventListener('forge-page', close); // "Fly to ..." is a link
  o.querySelector('[data-x]').onclick = close;
}

export function daySelector(current, n, onPick) {
  const total = shellState?.total || 84;
  const last = Math.min(total, current + 2);
  const wrap = document.createElement('div');
  wrap.className = 'daysel';
  wrap.innerHTML = `<button class="btn icon" id="dPrev" aria-label="The day before" ${n <= 1 ? 'disabled' : ''}>\u2039</button>
    <select id="dSel" aria-label="Which day">${Array.from({ length: Math.max(last, n) }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === n ? 'selected' : ''}>Day ${d}${d === current ? ', today' : d > current ? ', preview' : ''}</option>`).join('')}</select>
    <button class="btn icon" id="dNext" aria-label="The day after" ${n >= last ? 'disabled' : ''}>\u203a</button>`;
  wrap.querySelector('#dPrev').onclick = () => onPick(n - 1);
  wrap.querySelector('#dNext').onclick = () => onPick(n + 1);
  wrap.querySelector('#dSel').onchange = (e) => onPick(Number(e.target.value));
  return wrap;
}

// ---------------- motion: odometer digits, tile transitions, text scramble, grid cell, card spotlight ----------------
const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

let digits = null; // how wide each digit of the clock's typeface is, in em
const measure = () => { const c = document.createElement('canvas').getContext('2d'); c.font = `600 100px ${getComputedStyle(document.documentElement).getPropertyValue('--display')}`; return [...'0123456789'].map((d) => c.measureText(d).width / 100); };
document.fonts?.ready.then(() => { digits = null; });

// Rolling digits (like a split-flap / odometer). With opts.fit every digit takes its own width. odometer(el, '09') - call again with a new value to roll.
export function odometer(el, value, opts = {}) {
  const str = String(value);
  if (!el.classList.contains('odo')) el.classList.add('odo');
  if (opts.peek) el.classList.add('peek');
  if (el.dataset.len !== String(str.length)) {
    el.dataset.len = String(str.length);
    el.innerHTML = [...str].map((ch) => (/\d/.test(ch)
      ? `<span class="od"><span>${'0123456789'.split('').map((d) => `<i>${d}</i>`).join('')}</span></span>`
      : `<span class="os">${esc(ch)}</span>`)).join('');
    el.setAttribute('aria-label', str);
    if (opts.from !== undefined || !STILL) {
      // start from zero so the first paint rolls up to the value
      el.querySelectorAll('.od > span').forEach((s) => { s.style.transition = 'none'; s.style.transform = 'translateY(0)'; });
      void el.offsetWidth;
      el.querySelectorAll('.od > span').forEach((s) => { s.style.transition = ''; });
    }
  }
  el.setAttribute('aria-label', str);
  const strips = el.querySelectorAll('.od > span');
  if (opts.fit) { digits ||= measure(); el.classList.add('fit'); let j = 0; for (const ch of str) if (/\d/.test(ch)) strips[j].parentNode.style.width = `${digits[ch] + 0.015}em`, j += 1; }
  let k = 0;
  const go = () => [...str].forEach((ch) => { if (/\d/.test(ch)) { strips[k].style.transform = `translateY(-${Number(ch)}em)`; k += 1; } });
  if (opts.delay) setTimeout(go, opts.delay); else requestAnimationFrame(() => requestAnimationFrame(go));
}

// Headline "decode": characters shuffle and settle left to right.
const GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789#%&';
export function scramble(el, ms = 650) {
  if (STILL || el.dataset.scr || el.children.length) return;
  const final = el.textContent;
  if (!final.trim() || final.length > 90) return;
  el.dataset.scr = '1';
  const t0 = performance.now();
  const tick = (now) => {
    const p = Math.min(1, (now - t0) / ms);
    const settled = Math.floor(p * final.length);
    el.textContent = final.slice(0, settled) + [...final.slice(settled)].map((c) => (c === ' ' ? ' ' : GLYPHS[(Math.random() * GLYPHS.length) | 0])).join('');
    if (p < 1) requestAnimationFrame(tick); else el.textContent = final;
  };
  requestAnimationFrame(tick);
}

// ?run=1 on Build and ?start=1 on Assess come from the Mentor bar ("run the checks", "start the next round")
function bootActions(p) {
  const target = p.query.get('run') && location.pathname === '/build' ? '#runAll' : p.query.get('start') && location.pathname === '/assess' ? '[data-start]' : null;
  if (!target) return;
  let n = 0;
  const t = p.every(() => { const b = document.querySelector(target); if (b && !b.disabled) { clearInterval(t); b.click(); } else if (++n > 40) clearInterval(t); }, 150);
}

function animateBits(root) {
  if (!root.querySelectorAll) return;
  const rings = root.matches?.('.ring-p[data-off]') ? [root] : [...root.querySelectorAll('.ring-p[data-off]')];
  if (rings.length) requestAnimationFrame(() => requestAnimationFrame(() => rings.forEach((r) => { r.setAttribute('stroke-dashoffset', r.dataset.off); r.removeAttribute('data-off'); })));
  root.querySelectorAll('[data-odo]').forEach((el) => { const v = el.dataset.odo; el.removeAttribute('data-odo'); odometer(el, v); });
}
new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) animateBits(n); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => animateBits(document));

// ---------------- guided tour (first launch + "Take the guided tour" on How to / Ctrl+K) ----------------
const TOUR_KEY = 'forge.tour';
const TOUR_SEEN = 'forge.tour.seen';
const TOUR = [
  { page: '/', sel: null, title: 'Welcome to Forge', text: 'Every day has three parts: <b>Learn</b> the ideas, <b>Build</b> them into your project, then <b>Assess</b> yourself to unlock the next day. This short tour shows where everything is - you can replay it any time from <b>How to</b>.' },
  { page: '/', sel: '.mb-bar', title: 'Your Mentor runs everything', text: 'This bar is on every page. Tell it what to do (<b>open the plan</b>, <b>take tomorrow off</b>, <b>focus for 25 minutes</b>) or ask it anything. Press <b>Ctrl K</b> from anywhere, or select any text and ask about it.' },
  { page: '/', sel: '.stage .clock', title: 'The day clock', text: 'Time left before today\'s work is judged. The strip at the bottom is today\'s rhythm, and gold marks what comes next. These reminders also reach your phone.' },
  { page: '/', sel: '#flow', title: "Today's flow", text: 'Your mentor walks you through the day. The marble shows where you are; click Learn, Build or Assess to jump there.' },
  { page: '/', sel: '.nav-item[href="/fuel"]', title: 'Fuel', text: 'Verses, dialogues and stories from the Gita, the epics and Greek myth, as a quick slideshow. It plays the first time you open Forge each day, and any time from here.' },
  { page: '/', sel: '#topstat', title: 'Status and focus', text: 'Whether you are on track, and Focus mode: a full-screen timed session with everything else gone.' },
  { page: '/learn', sel: ['#lessons', 'main .card'], title: 'Learn', text: 'About three lessons a day: why it matters, the explanation, videos, reading and a short practice. Tick <b>Done</b> on each one. The day selector (top right) lets you revisit or peek ahead.' },
  { page: '/build', sel: ['#runAll', '#checks'], card: true, title: 'Build', text: 'Today\'s mission for your project, step by step. Write the code, then press <b>Run checks</b> - Forge tests it and checks you committed and pushed.' },
  { page: '/build', sel: '#gitCard', title: 'Git & GitHub', text: 'Your branch and commits. <b>Request review</b> on a check asks the mentor to read your code and judge it.' },
  { page: '/assess', sel: ['main .card', 'main'], title: 'Assess', text: 'Three rounds - Easy, Medium, Hard. Pass each to unlock the next; pass all three (and the build checks) to qualify for tomorrow. Missed questions come back later as warm-ups.' },
  { page: '/plan', sel: ['.voyage .txt', 'main'], title: 'Around the world', text: 'Every day you finish takes you to the next city. Drag the Earth to spin it, point at a stop to see that day.' },
  { page: '/codemap', sel: ['main .card', 'main'], title: 'Code Map', text: 'A live map of your project: files, what they import and their functions. Today\'s mission files are highlighted.' },
  { page: '/progress', sel: ['main .card', 'main'], title: 'Progress', text: 'Your focused time, what you are strong and weak at from your real answers, what is coming back for review, and every note you wrote.' },
  { page: '/settings', sel: ['#pane', 'main'], title: 'Settings', text: 'Pace, pauses, phone alerts, the AI engine, GitHub and start-up. You rarely need this page: just tell the Mentor.' },
  { page: '/howto', sel: '.nav-item[href="/howto"]', title: 'Help lives here', text: 'The tutorial video, the full guide and an AI helper that answers how-to questions. The tour starts from here too. Enjoy!' },
];
export function startTour(i = 0) {
  try { localStorage.setItem(TOUR_SEEN, '1'); sessionStorage.setItem(TOUR_KEY, String(i)); } catch { /* ignore */ }
  tourGo(i);
}
function endTour() {
  try { sessionStorage.removeItem(TOUR_KEY); localStorage.setItem(TOUR_SEEN, '1'); } catch { /* ignore */ }
  document.querySelectorAll('.tour-hole, .tour-pop, .tour-block').forEach((e) => e.remove());
  document.removeEventListener('keydown', tourKeys);
  window.removeEventListener('resize', tourPlace);
  window.removeEventListener('scroll', tourPlace, true);
}
function tourOnLoad(active, p) {
  let pending = null;
  try { pending = sessionStorage.getItem(TOUR_KEY); } catch { /* ignore */ }
  if (pending != null) { if (TOUR[pending]?.page === active) p.wait(150).then(() => showStep(Number(pending))); else endTour(); return; } // went somewhere else on their own: the tour is over
  let seen = '1';
  try { seen = localStorage.getItem(TOUR_SEEN); } catch { /* ignore */ }
  if (!seen && active === '/') p.wait(1200).then(() => startTour(0));
}
let tourIdx = 0;
let tourTarget = null;
function tourKeys(e) {
  if (e.key === 'Escape') endTour();
  else if (e.key === 'ArrowRight' || e.key === 'Enter') { e.preventDefault(); tourGo(tourIdx + 1); }
  else if (e.key === 'ArrowLeft') tourGo(tourIdx - 1);
}
function tourGo(i) {
  if (i < 0) return;
  if (i >= TOUR.length) { endTour(); toast('Tour finished - replay it any time from How to'); return; }
  try { sessionStorage.setItem(TOUR_KEY, String(i)); } catch { /* ignore */ }
  if (TOUR[i].page !== location.pathname) { document.querySelector('.tour-hole')?.classList.add('none'); go(TOUR[i].page); return; } // tourOnLoad carries on there
  showStep(i);
}
async function findTarget(step) {
  if (!step.sel) return null;
  const sels = Array.isArray(step.sel) ? step.sel : [step.sel];
  const el = await appear(() => sels.map((q) => document.querySelector(q)).find((x) => x?.getBoundingClientRect().width));
  return step.card ? (el?.closest('.card') || el) : el;
}
async function showStep(i) {
  const step = TOUR[i];
  if (!step) { endTour(); return; }
  tourIdx = i;
  if (!document.querySelector('.tour-block')) {
    const block = document.createElement('div'); block.className = 'tour-block';
    const hole = document.createElement('div'); hole.className = 'tour-hole none';
    const pop = document.createElement('div'); pop.className = 'tour-pop';
    document.body.append(block, hole, pop);
    document.addEventListener('keydown', tourKeys);
    window.addEventListener('resize', tourPlace);
    window.addEventListener('scroll', tourPlace, true);
  }
  tourTarget = await findTarget(step);
  const pop = document.querySelector('.tour-pop');
  if (!pop || tourIdx !== i || step.page !== location.pathname) return; // moved on while looking
  if (tourTarget && !tourTarget.closest('.sidebar')) tourTarget.scrollIntoView({ behavior: STILL ? 'auto' : 'smooth', block: 'center' });
  const name = shellState?.user?.name?.split(' ')[0];
  pop.innerHTML = `<div class="stepn">STEP ${i + 1} OF ${TOUR.length}</div><h3>${i === 0 && name ? `Welcome to Forge, ${esc(name)}` : step.title}</h3><p>${step.text}</p>
    <div class="dots">${TOUR.map((_, k) => `<i class="${k < i ? 'done' : k === i ? 'on' : ''}"></i>`).join('')}</div>
    <div class="row"><button class="btn ghost sm" data-x>Skip tour</button><span class="row" style="gap:6px">${i ? '<button class="btn sm" data-b>Back</button>' : ''}<button class="btn primary sm" data-n>${i === TOUR.length - 1 ? 'Finish' : 'Next'}</button></span></div>`;
  pop.querySelector('[data-x]').onclick = endTour;
  pop.querySelector('[data-b]')?.addEventListener('click', () => tourGo(i - 1));
  pop.querySelector('[data-n]').onclick = () => tourGo(i + 1);
  pop.style.animation = 'none'; void pop.offsetWidth; pop.style.animation = '';
  setTimeout(tourPlace, tourTarget ? 380 : 0);
  tourPlace();
  pop.querySelector('[data-n]').focus();
}
function tourPlace() {
  const hole = document.querySelector('.tour-hole');
  const pop = document.querySelector('.tour-pop');
  if (!hole || !pop || tourTarget?.isConnected === false) return; // between two pages
  const pw = pop.offsetWidth; const ph = pop.offsetHeight;
  if (!tourTarget) {
    hole.classList.add('none');
    pop.style.left = `${(innerWidth - pw) / 2}px`; pop.style.top = `${(innerHeight - ph) / 2}px`;
    return;
  }
  hole.classList.remove('none');
  const r = tourTarget.getBoundingClientRect();
  const pad = 6;
  const top = Math.max(4, r.top - pad); const bottom = Math.min(innerHeight - 4, r.bottom + pad);
  Object.assign(hole.style, { left: `${r.left - pad}px`, top: `${top}px`, width: `${r.width + pad * 2}px`, height: `${Math.max(0, bottom - top)}px` });
  let x; let y;
  if (r.right + 16 + pw < innerWidth) { x = r.right + 16; y = r.top; }
  else if (r.left - 16 - pw > 0) { x = r.left - 16 - pw; y = r.top; }
  else if (bottom + 14 + ph < innerHeight) { x = r.left; y = bottom + 14; }
  else { x = r.left; y = top - 14 - ph; }
  pop.style.left = `${Math.min(Math.max(12, x), innerWidth - pw - 12)}px`;
  pop.style.top = `${Math.min(Math.max(12, y), innerHeight - ph - 12)}px`;
}

// ---------------- Fuel: play the story deck the first time Forge opens each (programme) day ----------------
function fuelOnLoad(s, active, p) {
  if (active === '/fuel' || !s.fuel?.due || s.focus?.active) return;
  try { if (!localStorage.getItem(TOUR_SEEN) || sessionStorage.getItem(TOUR_KEY) != null) return; } catch { return; } // the tour comes first
  p.wait(700).then(() => import('/fuel.js')).then((m) => m.playToday(s));
}
