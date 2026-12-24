// Focus mode: a full-screen timed session over the lake scene. The session lives on the server, so it survives page
// changes; minimised, it becomes the countdown in the top bar.
import { api, esc, odometer, toast, go } from '/app.js';

let F = null; let S = null; let ov = null; let tick = 0; let ended = false; let title = '';
const pad = (n) => String(n).padStart(2, '0');
const left = () => (F?.active ? Math.max(0, F.active.paused ? F.active.remainingMs : F.active.remainingMs - (Date.now() - F.at)) : 0);
const set = (f) => { F = f ? { ...f, at: Date.now() } : null; paintPill(); if (ov) draw(); };

document.addEventListener('forge-page', closeFocus); // another page: the session goes on in the top bar
export function initFocus(state) { S = state; set(state.focus); clearInterval(tick); tick = setInterval(beat, 500); }
export function onFocus(f, done) { ended = !!done; set(f); if (done) { chime(); if (!ov) openFocus(); else draw(); } }
export async function startFocus(minutes = 25, label = '') { ended = false; set(await api.post('/api/focus/start', { minutes, label: label || defaultLabel() })); openFocus(); }
export function closeFocus() { if (!ov) return; ov.classList.add('out'); document.documentElement.classList.remove('fo-open'); document.removeEventListener('keydown', keys, true); const o = ov; ov = null; document.title = title; setTimeout(() => o.remove(), 350); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }

function defaultLabel() {
  const e = S?.day?.eval;
  if (!e) return '';
  return !e.learn.ok ? `Day ${S.currentDay} lessons` : !e.build.ok ? `Day ${S.currentDay} mission` : `Day ${S.currentDay} rounds`;
}
function chime() {
  try {
    const c = new AudioContext();
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => { const o = c.createOscillator(); const g = c.createGain(); o.type = 'sine'; o.frequency.value = f; const t = c.currentTime + i * 0.16; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0008, t + 1.6); o.connect(g).connect(c.destination); o.start(t); o.stop(t + 1.7); });
  } catch { /* no audio */ }
}
function paintPill() {
  const v = document.getElementById('timerVal'); const b = document.getElementById('timerBtn');
  if (!v || !b) return;
  const on = !!F?.active;
  b.classList.toggle('primary', on);
  if (on) { const s = Math.ceil(left() / 1000); v.textContent = `${pad(Math.floor(s / 60))}:${pad(s % 60)}${F.active.paused ? ' paused' : ''}`; }
}
function beat() {
  if (!F?.active) return;
  paintPill();
  if (ov && !ended) time();
}
function time() {
  const s = Math.ceil(left() / 1000);
  const mm = ov.querySelector('#foM'); const ss = ov.querySelector('#foS');
  if (!mm) return;
  odometer(mm, pad(Math.floor(s / 60))); odometer(ss, pad(s % 60));
  const total = F.active.minutes * 60;
  ov.querySelector('.fo-line i').style.transform = `scaleX(${Math.min(1, 1 - s / total)})`;
  document.title = `${pad(Math.floor(s / 60))}:${pad(s % 60)} \u00b7 Focus`;
}

export function openFocus() {
  if (ov) return;
  const lake = S?.scenes?.lake;
  title = document.title;
  ov = document.createElement('div');
  ov.className = `fo${lake ? '' : ' plain'}`;
  ov.innerHTML = `${lake ? `<video class="fo-bg" autoplay muted loop playsinline poster="${lake.poster}" src="${lake.src}"></video>` : ''}<div class="fo-veil"></div><div class="fo-in"></div>`;
  document.body.appendChild(ov);
  document.documentElement.classList.add('fo-open');
  document.addEventListener('keydown', keys, true);
  draw();
}
function keys(e) {
  if (e.target.closest?.('.mb, input, textarea')) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closeFocus(); } else if (e.key === ' ' && F?.active) { e.preventDefault(); toggle(); }
}
const toggle = async () => set(await api.post(`/api/focus/${F.active.paused ? 'resume' : 'pause'}`));
const today = () => (F?.today?.minutes ? `${F.today.minutes} focused minutes today` : 'First session today');

function draw() {
  const box = ov.querySelector('.fo-in');
  if (ended) {
    box.innerHTML = `<div class="fo-mid"><h1>Done.</h1><p>${esc(today())}. Stand up, drink some water, look at something far away.</p>
      <div class="fo-row"><button class="btn primary" data-again="25">Another 25</button><button class="btn" data-again="5" data-l="Break">Take 5</button><button class="btn ghost" data-next>Back to work \u2192</button></div></div>`;
  } else if (F?.active) {
    if (!ov.querySelector('#foM')) {
      box.innerHTML = `<div class="fo-top"><input class="fo-label" value="${esc(F.active.label)}" aria-label="What are you working on" readonly><span>${esc(today())}</span></div>
        <div class="fo-time" role="timer"><span id="foM"></span><b>:</b><span id="foS"></span></div><div class="fo-line"><i></i></div>
        <div class="fo-row"><button class="btn primary" data-toggle></button><button class="btn" data-more>+5 minutes</button><button class="btn" data-end>End session</button><button class="btn ghost" data-min>Minimise</button><button class="btn ghost" data-full>Full screen</button></div>`;
    }
    ov.classList.toggle('paused', F.active.paused);
    ov.querySelector('[data-toggle]').textContent = F.active.paused ? 'Resume' : 'Pause';
    time();
  } else {
    box.innerHTML = `<div class="fo-mid"><h1>One thing.<br>No phone.</h1><input class="fo-label" id="foL" maxlength="120" value="${esc(defaultLabel())}" placeholder="What are you working on?" aria-label="What are you working on">
      <div class="fo-picks">${[15, 25, 50, 90].map((m) => `<button data-again="${m}"><b>${m}</b><span>minutes</span></button>`).join('')}</div><button class="btn ghost" data-min>Not now</button></div>`;
  }
  const on = (q, f) => box.querySelectorAll(q).forEach((b) => { b.onclick = () => f(b); });
  on('[data-again]', (b) => startFocus(Number(b.dataset.again), b.dataset.l || box.querySelector('#foL')?.value).then(() => { if (ov && !ov.querySelector('#foM')) draw(); }));
  on('[data-toggle]', toggle);
  on('[data-more]', async () => { set(await api.post('/api/focus/extend', { minutes: 5 })); toast('Five more minutes'); });
  on('[data-end]', async () => { set(await api.post('/api/focus/stop')); closeFocus(); toast(today()); });
  on('[data-min]', closeFocus);
  on('[data-next]', () => { closeFocus(); const e = S?.day?.eval; go(!e || !e.learn.ok ? '/learn' : !e.build.ok ? '/build' : '/assess'); });
  on('[data-full]', () => (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}));
}
