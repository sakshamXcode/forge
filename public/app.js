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
  root.querySelectorAll('pre code:not(.hljs)').forEach((el) => { try { window.hljs.highlightElement(el); } catch { /* ignore */ } });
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

let timerTick = null;
export async function renderNav(active) {
  const links = [['/', 'Today'], ['/learn', 'Learn'], ['/build', 'Build'], ['/assess', 'Assess'], ['/plan', 'Plan'], ['/admin', 'Mentor & Admin']];
  const bar = document.createElement('header');
  bar.className = 'topbar';
  bar.innerHTML = `<div class="inner">
    <a class="brand" href="/"><span class="logo">⚒</span>FORGE<span class="faint small" style="font-weight:600" id="brandSub"></span></a>
    <nav class="nav">${links.map(([h, l]) => `<a href="${h}" class="${active === h ? 'active' : ''}">${l}</a>`).join('')}</nav>
    <div class="topstat" id="topstat"><span class="faint">loading…</span></div></div>`;
  document.body.prepend(bar);
  try {
    const s = await api.get('/api/state');
    if (!s.setupComplete && location.pathname !== '/setup') { location.href = '/setup'; return new Promise(() => {}); }
    if (s.program?.trackLabels) Object.assign(TRACK_LABEL, Object.fromEntries(Object.entries(s.program.trackLabels).map(([k, v]) => [k, String(v).toUpperCase()])));
    paintTop(s);
    return s;
  } catch (e) {
    document.getElementById('topstat').innerHTML = `<span class="pill bad">server offline</span>`;
    throw e;
  }
}

export function paintTop(s) {
  const sub = document.getElementById('brandSub');
  if (sub) sub.textContent = s.total || '';
  const el = document.getElementById('topstat');
  if (!el) return;
  el.innerHTML = `
    <span class="pill warn">Day ${s.currentDay}/${s.total}</span>
    ${statusPill(s.today)}
    ${s.streak ? `<span class="pill" title="days in a row you hit the target">🔥 ${s.streak}</span>` : ''}
    <button class="btn sm ${s.timer.running ? 'teal' : 'ghost'}" id="timerBtn" title="Focus timer">⏱ <span id="timerVal">${fmtMs(s.timer.todayMs)}</span></button>`;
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

export function ytThumb(url) {
  const m = String(url).match(/[?&]v=([\w-]{11})/) || String(url).match(/youtu\.be\/([\w-]{11})/);
  return m ? `https://i.ytimg.com/vi/${m[1]}/mqdefault.jpg` : null;
}

export function ring(pct, size = 64, color = 'var(--fire)') {
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="#1f2937" stroke-width="7"/>
    <circle cx="${size / 2}" cy="${size / 2}" r="${r}" fill="none" stroke="${color}" stroke-width="7" stroke-linecap="round"
      stroke-dasharray="${c}" stroke-dashoffset="${c * (1 - Math.max(0, Math.min(1, pct)))}" transform="rotate(-90 ${size / 2} ${size / 2})"/>
    <text x="50%" y="54%" text-anchor="middle" fill="#e6edf7" font-size="${size / 4.4}" font-weight="800" font-family="Segoe UI">${Math.round(pct * 100)}%</text></svg>`;
}

export function daySelector(current, n, onPick) {
  const wrap = document.createElement('div');
  wrap.className = 'row';
  wrap.innerHTML = `<button class="btn sm" id="dPrev" ${n <= 1 ? 'disabled' : ''}>← ${n > 1 ? `Day ${n - 1}` : 'Prev'}</button>
    <select id="dSel">${Array.from({ length: Math.min(84, current + 2) }, (_, i) => i + 1).map((d) => `<option value="${d}" ${d === n ? 'selected' : ''}>Day ${d}${d === current ? ' (current)' : d > current ? ' (preview)' : ''}</option>`).join('')}</select>
    <button class="btn sm" id="dNext" ${n >= Math.min(84, current + 2) ? 'disabled' : ''}>Day ${n + 1} →</button>`;
  wrap.querySelector('#dPrev').onclick = () => onPick(n - 1);
  wrap.querySelector('#dNext').onclick = () => onPick(n + 1);
  wrap.querySelector('#dSel').onchange = (e) => onPick(Number(e.target.value));
  return wrap;
}
