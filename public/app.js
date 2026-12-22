// Shared front-end helpers for every Forge page.
import { marked } from '/vendor/marked.js';

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export { esc };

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

// ---------------- API ----------------
async function call(method, url, body) {
  const r = await fetch(url, {
    method,
    headers: method === 'GET' ? {} : { 'x-forge': '1', 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  if (!r.ok) {
    const e = new Error(data?.error || `HTTP ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return data;
}
export const api = { get: (u) => call('GET', u), post: (u, b) => call('POST', u, b) };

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
    not_started: ['info', 'Starts soon'],
    on_track: ['ok', 'On track'],
    done_today: ['ok', "Today's target hit"],
    ahead: ['ok', `${t.ahead} day${t.ahead > 1 ? 's' : ''} ahead`],
    behind: ['bad', `${t.behind} day${t.behind > 1 ? 's' : ''} behind`],
    graduated: ['violet', 'Graduated'],
  };
  const [cls, label] = map[t.state] || ['', t.state];
  return `<span class="pill ${cls}">${label}${t.paused ? ' · paused' : ''}</span>`;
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
  play: I('<circle cx="12" cy="12" r="9"/><path d="m10 8 6 4-6 4z"/>'),
  timer: I('<circle cx="12" cy="13" r="8"/><path d="M12 9v4l2 2M9 2h6"/>'),
};

const NAV = [
  ['Practice', [['/', 'Today', 'today'], ['/learn', 'Learn', 'learn'], ['/build', 'Build', 'build'], ['/assess', 'Assess', 'assess']]],
  ['Project', [['/plan', 'Plan', 'plan'], ['/codemap', 'Code Map', 'code']]],
  ['Mentor', [['/admin', 'Mentor & Admin', 'mentor']]],
  ['Help', [['/howto', 'How to', 'help']]],
];

let timerTick = null;
let shellState = null;
export async function renderNav(active) {
  document.body.classList.add('has-shell');
  const side = document.createElement('aside');
  side.className = 'sidebar';
  side.innerHTML = `<a class="brand" href="/"><span class="logo">${ICONS.logo}</span>Forge <small id="brandSub"></small></a>
    <button class="search-btn" id="openCmdk">${ICONS.search}<span>Search or jump…</span><kbd>Ctrl K</kbd></button>
    ${NAV.map(([g, items]) => `<div class="nav-label">${g}</div>${items.map(([h, l, ic]) => `<a class="nav-item ${active === h ? 'active' : ''}" href="${h}">${ICONS[ic]}<span>${l}</span></a>`).join('')}`).join('')}
    <div class="side-card" id="sideCard"><div class="skeleton" style="height:58px"></div></div>
    <div class="side-foot"><button class="theme-btn" id="themeBtn" title="Switch theme"></button><div class="tiny faint" id="sideFoot" style="margin-top:8px">127.0.0.1 · local only</div></div>`;
  const head = document.createElement('div');
  head.className = 'pagehead';
  const title = NAV.flatMap(([, i]) => i).find(([h]) => h === active)?.[1] || '';
  head.innerHTML = `<div class="crumbs"><span id="progName">Forge</span><span>/</span><b>${title}</b></div><div class="topstat" id="topstat"><span class="skeleton" style="width:220px;height:24px;display:inline-block"></span></div>`;
  document.body.prepend(side);
  const tb = side.querySelector('#themeBtn');
  const paintTheme = () => { const p = window.forgeTheme?.get() || 'light'; tb.innerHTML = `${ICONS[p === 'system' ? 'monitor' : p === 'light' ? 'sun' : 'moon']}<span>${p === 'system' ? 'System theme' : p === 'light' ? 'Light theme' : 'Dark theme'}</span>`; };
  tb.onclick = () => { window.forgeTheme?.cycle(); paintTheme(); };
  document.addEventListener('forge-theme', paintTheme);
  paintTheme();
  const main = document.querySelector('main');
  const col = document.createElement('div');
  col.style.minWidth = '0';
  main.parentNode.insertBefore(col, main);
  col.append(head, main);
  side.querySelector('#openCmdk').onclick = () => openPalette();
  try {
    const s = await api.get('/api/state');
    if (!s.setupComplete && location.pathname !== '/setup') { location.href = '/setup'; return new Promise(() => {}); }
    if (s.program?.trackLabels) Object.assign(TRACK_LABEL, Object.fromEntries(Object.entries(s.program.trackLabels).map(([k, v]) => [k, String(v).toUpperCase()])));
    shellState = s;
    paintTop(s);
    revealSoon();
    tourOnLoad(active);
    return s;
  } catch (e) {
    revealSoon();
    document.getElementById('topstat').innerHTML = `<span class="pill bad">server offline</span>`;
    throw e;
  }
}

export function paintTop(s) {
  shellState = s;
  const sub = document.getElementById('brandSub');
  if (sub) sub.textContent = s.total ? `${s.total}` : '';
  const pn = document.getElementById('progName');
  if (pn && s.program?.name) pn.textContent = s.program.name;
  const card = document.getElementById('sideCard');
  if (card) {
    const pct = s.total ? s.completed / s.total : 0;
    card.innerHTML = `<div class="row between"><span class="tiny faint">PROGRESS</span><span class="tiny faint">${Math.round(pct * 100)}%</span></div>
      <div class="row" style="align-items:baseline;gap:6px;margin:4px 0 8px"><span class="big" data-odo="${s.completed}">${s.completed}</span><span class="faint small">/ ${s.total} days</span></div>
      <div class="bar"><i style="width:${pct * 100}%"></i></div>
      <div class="row between tiny" style="margin-top:9px"><span class="muted">${ICONS.flame.replace('<svg', '<svg style="width:13px;height:13px;vertical-align:-2px;color:var(--accent)"')} ${s.streak} day streak</span><span class="faint">${s.today.projectedFinish ? `ends ${fmtDate(s.today.projectedFinish)}` : ''}</span></div>`;
  }
  const el = document.getElementById('topstat');
  if (!el) return;
  el.innerHTML = `<span class="pill warn plain">Day ${s.currentDay} of ${s.total}</span>
    ${statusPill(s.today)}
    <button class="btn sm ${s.timer.running ? 'teal' : ''}" id="timerBtn" title="Focus timer - tracks your study time">${ICONS.timer.replace('<svg', '<svg style="width:14px;height:14px"')}<span id="timerVal">${fmtMs(s.timer.todayMs)}</span></button>`;
  const btn = document.getElementById('timerBtn');
  btn.onclick = async () => {
    const t = await api.post('/api/timer', { action: s.timer.running ? 'stop' : 'start' });
    s.timer = t;
    paintTop(s);
    toast(t.running ? 'Focus timer started' : `Timer stopped · ${fmtMs(t.todayMs)} today`);
  };
  clearInterval(timerTick);
  if (s.timer.running) {
    const base = s.timer.todayMs;
    const t0 = Date.now();
    timerTick = setInterval(() => { const v = document.getElementById('timerVal'); if (v) v.textContent = fmtMs(base + Date.now() - t0); }, 15000);
  }
}

// ---------------- command palette (Ctrl/Cmd + K) ----------------
function openPalette() {
  if (document.querySelector('.cmdk-back')) return;
  const s = shellState;
  const items = [
    ...NAV.flatMap(([g, list]) => list.map(([h, l, ic]) => ({ group: 'Go to', label: l, icon: ic, run: () => { location.href = h; } }))),
    ...(s ? Array.from({ length: Math.min(s.total, s.currentDay + 2) }, (_, i) => i + 1).reverse().map((d) => ({ group: 'Days', label: `Day ${d}${d === s.currentDay ? ' · current' : d > s.currentDay ? ' · preview' : ''}`, icon: 'learn', hint: 'lessons', run: () => { location.href = `/learn?day=${d}`; } })) : []),
    { group: 'Actions', label: 'Run build checks', icon: 'build', run: () => { location.href = '/build'; } },
    { group: 'Actions', label: 'Start the next assessment round', icon: 'assess', run: () => { location.href = '/assess'; } },
    { group: 'Actions', label: 'Ask the mentor…', icon: 'mentor', run: () => { location.href = '/admin'; } },
    { group: 'Help', label: 'Take the guided tour', icon: 'play', run: () => startTour(0) },
    { group: 'Help', label: 'How to use Forge (video, guide, helper)', icon: 'help', run: () => { location.href = '/howto'; } },
    { group: 'Help', label: 'Ask the helper…', icon: 'mentor', run: () => { location.href = '/howto#ask'; } },
    { group: 'Theme', label: 'Light theme', icon: 'sun', run: () => window.forgeTheme?.set('light') },
    { group: 'Theme', label: 'Dark theme', icon: 'moon', run: () => window.forgeTheme?.set('dark') },
    { group: 'Theme', label: 'Match system theme', icon: 'monitor', run: () => window.forgeTheme?.set('system') },
    { group: 'Actions', label: 'Toggle focus timer', icon: 'clock', run: () => document.getElementById('timerBtn')?.click() },
  ];
  const back = document.createElement('div');
  back.className = 'cmdk-back';
  back.innerHTML = `<div class="cmdk"><input placeholder="Search pages, days and actions…" autofocus><div class="list"></div></div>`;
  document.body.appendChild(back);
  const input = back.querySelector('input');
  const list = back.querySelector('.list');
  let sel = 0;
  let shown = items;
  const paint = () => {
    const q = input.value.trim().toLowerCase();
    shown = items.filter((x) => !q || x.label.toLowerCase().includes(q) || x.group.toLowerCase().includes(q)).slice(0, 40);
    sel = Math.min(sel, Math.max(0, shown.length - 1));
    let g = '';
    list.innerHTML = shown.map((x, i) => `${x.group !== g ? `<div class="grp">${(g = x.group)}</div>` : ''}<div class="it ${i === sel ? 'on' : ''}" data-i="${i}">${ICONS[x.icon] || ''}<span>${esc(x.label)}</span>${x.hint ? `<span class="hint">${x.hint}</span>` : ''}</div>`).join('') || '<div class="it faint">No matches</div>';
    list.querySelectorAll('.it[data-i]').forEach((el) => { el.onclick = () => { close(); shown[Number(el.dataset.i)].run(); }; });
  };
  const close = () => back.remove();
  back.onclick = (e) => { if (e.target === back) close(); };
  input.onkeydown = (e) => {
    if (e.key === 'Escape') close();
    else if (e.key === 'ArrowDown') { sel = Math.min(shown.length - 1, sel + 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); paint(); e.preventDefault(); }
    else if (e.key === 'Enter' && shown[sel]) { close(); shown[sel].run(); }
  };
  input.oninput = () => { sel = 0; paint(); };
  paint();
  input.focus();
}
document.addEventListener('keydown', (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); } });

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

export function daySelector(current, n, onPick) {
  const total = shellState?.total || 84;
  const last = Math.min(total, current + 2);
  const wrap = document.createElement('div');
  wrap.className = 'row';
  wrap.style.gap = '6px';
  wrap.innerHTML = `<button class="btn sm" id="dPrev" ${n <= 1 ? 'disabled' : ''}>‹</button>
    <select id="dSel" style="height:28px;font-size:.8rem">${Array.from({ length: last }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === n ? 'selected' : ''}>Day ${d}${d === current ? ' · current' : d > current ? ' · preview' : ''}</option>`).join('')}</select>
    <button class="btn sm" id="dNext" ${n >= last ? 'disabled' : ''}>›</button>`;
  wrap.querySelector('#dPrev').onclick = () => onPick(n - 1);
  wrap.querySelector('#dNext').onclick = () => onPick(n + 1);
  wrap.querySelector('#dSel').onchange = (e) => onPick(Number(e.target.value));
  return wrap;
}

// ---------------- motion: odometer digits, tile transitions, text scramble, grid cell, card spotlight ----------------
const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// Rolling digits (like a split-flap / odometer). odometer(el, '09') - call again with a new value to roll.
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

// Tile grid that dissolves in random order (page enter) or fills in (page leave).
function tileLayer() {
  const cell = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell')) || 72;
  const cols = Math.ceil(innerWidth / cell);
  const rows = Math.ceil(innerHeight / cell);
  const layer = document.createElement('div');
  layer.className = 'tiles';
  layer.style.setProperty('--cols', cols);
  layer.innerHTML = '<i></i>'.repeat(cols * rows);
  // random order, slightly biased top-left -> bottom-right so it reads as a sweep
  const TILE = ['#0c0c0d', '#0c0c0d', '#0c0c0d', '#0c0c0d', '#0c0c0d', '#ff6414', '#ff6414', '#ff6414', '#ffffff', '#ffffff'];
  [...layer.children].forEach((t, i) => { t.style.background = TILE[(Math.random() * TILE.length) | 0]; const x = i % cols; const y = Math.floor(i / cols); t.style.transitionDelay = `${Math.round(((x / cols + y / rows) * 0.5 + Math.random() * 0.75) * 300)}ms`; });
  document.body.appendChild(layer);
  return layer;
}
let revealed = false;
function reveal() {
  if (revealed) return;
  revealed = true;
  const root = document.documentElement;
  if (STILL || !root.hasAttribute('data-enter')) { root.removeAttribute('data-enter'); stagger(); return; }
  const layer = tileLayer();
  layer.classList.add('cover');
  root.removeAttribute('data-enter');
  stagger();
  requestAnimationFrame(() => requestAnimationFrame(() => { layer.classList.remove('cover'); layer.classList.add('clear'); }));
  setTimeout(() => layer.remove(), 900);
}
function revealSoon() { requestAnimationFrame(() => requestAnimationFrame(reveal)); }
// pages without the shell (setup) reveal on load; the shell pages reveal as soon as their data is painted
window.addEventListener('DOMContentLoaded', () => setTimeout(() => { if (!document.body.classList.contains('has-shell')) reveal(); }, 30));
setTimeout(reveal, 1400);
window.addEventListener('pageshow', (e) => { if (e.persisted) { document.querySelectorAll('.tiles').forEach((t) => t.remove()); document.documentElement.removeAttribute('data-enter'); } });

let leaving = false;
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || STILL || leaving || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
  if (a.target === '_blank' || a.hasAttribute('download')) return;
  const url = new URL(a.href, location.href);
  if (url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (url.pathname === location.pathname && url.search === location.search) return; // same page / hash links
  e.preventDefault();
  leaving = true;
  const layer = tileLayer();
  layer.classList.add('clear');
  requestAnimationFrame(() => requestAnimationFrame(() => { layer.classList.remove('clear'); layer.classList.add('cover'); }));
  setTimeout(() => { location.href = url.href; }, 430);
});

// Cards rise in sequence; headings decode; rings and numbers roll.
function stagger() {
  [...document.querySelectorAll('main .card')].slice(0, 14).forEach((c, i) => { c.style.setProperty('--i', i); c.classList.add('in'); });
  document.querySelectorAll('main h1, main .eyebrow').forEach((h) => scramble(h));
}
function animateBits(root) {
  if (!root.querySelectorAll) return;
  const rings = root.matches?.('.ring-p[data-off]') ? [root] : [...root.querySelectorAll('.ring-p[data-off]')];
  if (rings.length) requestAnimationFrame(() => requestAnimationFrame(() => rings.forEach((r) => { r.setAttribute('stroke-dashoffset', r.dataset.off); r.removeAttribute('data-off'); })));
  root.querySelectorAll('[data-odo]').forEach((el) => { const v = el.dataset.odo; el.removeAttribute('data-odo'); odometer(el, v); });
}
new MutationObserver((muts) => { for (const m of muts) for (const n of m.addedNodes) if (n.nodeType === 1) animateBits(n); }).observe(document.documentElement, { childList: true, subtree: true });
document.addEventListener('DOMContentLoaded', () => animateBits(document));

// Grid cell under the pointer (light theme) + spotlight inside the hovered card.
if (!STILL && window.matchMedia('(pointer: fine)').matches) {
  const cellEl = document.createElement('div');
  cellEl.className = 'gridcell';
  let raf = 0;
  document.addEventListener('pointermove', (e) => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      if (!cellEl.isConnected) document.body.appendChild(cellEl);
      const cell = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--cell')) || 72;
      cellEl.style.transform = `translate(${Math.floor(e.clientX / cell) * cell}px, ${Math.floor(e.clientY / cell) * cell}px)`;
      cellEl.classList.add('on');
      const card = e.target.closest?.('.card');
      if (card) { const r = card.getBoundingClientRect(); card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`); }
    });
  }, { passive: true });
  document.addEventListener('pointerleave', () => cellEl.classList.remove('on'));
}

// ---------------- guided tour (first launch + "Take the guided tour" on How to / Ctrl+K) ----------------
const TOUR_KEY = 'forge.tour';
const TOUR_SEEN = 'forge.tour.seen';
const TOUR = [
  { page: '/', sel: null, title: 'Welcome to Forge', text: 'Every day has three parts: <b>Learn</b> the ideas, <b>Build</b> them into your project, then <b>Assess</b> yourself to unlock the next day. This short tour shows where everything is - you can replay it any time from <b>How to</b>.' },
  { page: '/', sel: '.dayclock', title: 'The day clock', text: 'Time left before today\'s work is judged. The row underneath is today\'s rhythm - the orange dot is what comes next. These reminders also reach your phone.' },
  { page: '/', sel: '#flow', title: "Today's flow", text: 'Your mentor walks you through the day. The marble shows where you are; click Learn, Build or Assess to jump there.' },
  { page: '/', sel: '#topstat', title: 'Status and focus timer', text: 'Which day you are on, whether you are on track, and a focus timer - start it when you sit down to study.' },
  { page: '/learn', sel: ['#lessons', 'main .card'], title: 'Learn', text: 'About three lessons a day: why it matters, the explanation, videos, reading and a short practice. Tick <b>Done</b> on each one. The day selector (top right) lets you revisit or peek ahead.' },
  { page: '/build', sel: ['#runAll', '#checks'], card: true, title: 'Build', text: 'Today\'s mission for your project, step by step. Write the code, then press <b>Run checks</b> - Forge tests it and checks you committed and pushed.' },
  { page: '/build', sel: '#gitCard', title: 'Git & GitHub', text: 'Your branch and commits. <b>Request review</b> on a check asks the mentor to read your code and judge it.' },
  { page: '/assess', sel: ['main .card', 'main'], title: 'Assess', text: 'Three rounds - Easy, Medium, Hard. Pass each to unlock the next; pass all three (and the build checks) to qualify for tomorrow. Missed questions come back later as warm-ups.' },
  { page: '/plan', sel: ['main .card', 'main'], title: 'Plan', text: 'The whole programme day by day, and your projected finish date at the current pace.' },
  { page: '/codemap', sel: ['main .card', 'main'], title: 'Code Map', text: 'A live map of your project: files, what they import and their functions. Today\'s mission files are highlighted.' },
  { page: '/admin', sel: ['#tabs', 'main'], title: 'Mentor & Admin', text: 'Chat with your mentor (Claude) - it can explain, review and change the plan. The tabs set your pace and pauses, AI engine, Telegram alerts, GitHub, publishing and start-up.' },
  { page: '/admin', sel: '#openCmdk', title: 'Search: Ctrl + K', text: 'Jump to any page or day, start the next round, ask the mentor, switch theme or replay this tour.' },
  { page: '/admin', sel: '#themeBtn', title: 'Theme', text: 'Light, dark, or follow your system.' },
  { page: '/howto', sel: '.nav-item[href="/howto"]', title: 'Help lives here', text: 'The tutorial video, the full guide and an AI helper that answers how-to questions. The tour starts from here too. Enjoy!' },
];
export function startTour(i = 0) {
  try { localStorage.setItem(TOUR_SEEN, '1'); sessionStorage.setItem(TOUR_KEY, String(i)); } catch { /* ignore */ }
  const step = TOUR[i];
  if (step && step.page !== location.pathname) { location.href = step.page; return; }
  showStep(i);
}
function endTour() {
  try { sessionStorage.removeItem(TOUR_KEY); localStorage.setItem(TOUR_SEEN, '1'); } catch { /* ignore */ }
  document.querySelectorAll('.tour-hole, .tour-pop, .tour-block').forEach((e) => e.remove());
  document.removeEventListener('keydown', tourKeys);
  window.removeEventListener('resize', tourPlace);
  window.removeEventListener('scroll', tourPlace, true);
}
function tourOnLoad(active) {
  let pending = null;
  try { pending = sessionStorage.getItem(TOUR_KEY); } catch { /* ignore */ }
  if (pending != null) { setTimeout(() => showStep(Number(pending)), 650); return; }
  let seen = '1';
  try { seen = localStorage.getItem(TOUR_SEEN); } catch { /* ignore */ }
  if (!seen && active === '/') setTimeout(() => startTour(0), 1200);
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
  if (TOUR[i].page !== location.pathname) { location.href = TOUR[i].page; return; }
  showStep(i);
}
async function findTarget(step) {
  if (!step.sel) return null;
  const sels = Array.isArray(step.sel) ? step.sel : [step.sel];
  for (let t = 0; t < 30; t++) {
    for (const q of sels) {
      const el = document.querySelector(q);
      if (el && el.getBoundingClientRect().width) return step.card ? (el.closest('.card') || el) : el;
    }
    await new Promise((r) => setTimeout(r, 120));
  }
  return null;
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
  if (tourTarget && !tourTarget.closest('.sidebar')) tourTarget.scrollIntoView({ behavior: STILL ? 'auto' : 'smooth', block: 'center' });
  const pop = document.querySelector('.tour-pop');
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
  if (!hole || !pop) return;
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
