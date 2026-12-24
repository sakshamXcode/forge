// The Mentor bar: sits on top of every page and controls the whole app.
// Direct commands run instantly on the server (no AI); anything else goes to Claude with what is on screen, and Claude can
// drive the app back through POST /api/ui (arrives here as "ui" events).
import { api, md, setMd, highlight, esc, toast, ICONS, paintTop, celebrate, startTour, go, fmtTime } from '/app.js';
import { again, appear } from '/router.js';

const store = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* private mode */ } return null; };
const CID = store('forge.cid') || (() => { const id = Math.random().toString(36).slice(2, 10); store('forge.cid', id); return id; })();
const OPEN = 'forge.mentor.open';
const PEEK = 'forge.mentor.peek';
const EXAMPLES = ['Take tomorrow off', 'Start a 25 minute focus session', 'Explain venv like I\u2019m five', 'Am I on track?', 'Play the Greek stories', 'Review my code', 'Set the pace to 0.75'];
const TOOL_TEXT = { Read: 'Reading', Edit: 'Editing', Write: 'Writing', Bash: 'Running', PowerShell: 'Running', Grep: 'Searching', Glob: 'Looking for', read_file: 'Reading', edit_file: 'Editing', write_file: 'Writing', run_command: 'Running', list_dir: 'Looking in', forge_api: 'Changing', WebSearch: 'Searching the web for', WebFetch: 'Reading' };

let S = null; // app state
let el = null;
let input; let feed; let sug; let chips; let ctxRow; let peekBox;
let busy = false; let live = null; let steps = null; let loaded = false; let sel = -1; let lastText = '';
let selection = '';

// ---------------- app control ----------------
export async function runUI(commands = []) {
  for (const c of commands) {
    if (c.action === 'open') { if (el.classList.contains('open') && innerWidth < 900) close(); await go(c.to); }
    if (c.action === 'theme') window.forgeTheme?.set(c.value);
    else if (c.action === 'fuel') { close(); (await import('/fuel.js')).playDeck(S, c.deck); }
    else if (c.action === 'focus') { close(); (await import('/focus.js')).startFocus(c.minutes, c.label); }
    else if (c.action === 'focus-stop') (await import('/focus.js')).closeFocus();
    else if (c.action === 'tour') { close(); startTour(0); }
    else if (c.action === 'search') open();
    else if (c.action === 'toast') toast(c.text);
    else if (c.action === 'highlight') { close(); spotlight(c.target, c.text); } // step aside so the thing pointed at is visible; the answer peeks in after
    else if (c.action === 'refresh') await refresh();
  }
}
async function refresh() {
  if (['/', '/plan', '/settings', '/admin'].includes(location.pathname)) { await again(); return; } // these pages show schedule data throughout
  S = await api.get('/api/state').catch(() => S);
  paintTop(S);
}
async function spotlight(target, text) {
  let t = null;
  try { t = await appear(() => document.querySelector(target)); } catch { /* bad selector */ } // the page may have been opened a moment ago
  if (!t) { if (text) toast(text); return; }
  t.scrollIntoView({ behavior: 'smooth', block: 'center' });
  setTimeout(() => {
    const r = t.getBoundingClientRect();
    const h = document.createElement('div');
    h.className = 'mb-spot';
    Object.assign(h.style, { left: `${r.left - 8}px`, top: `${r.top - 8}px`, width: `${r.width + 16}px`, height: `${r.height + 16}px` });
    if (text) h.innerHTML = `<span>${esc(text)}</span>`;
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 5200);
  }, 450);
}

// ---------------- what is on screen ----------------
function screen() {
  let lesson = '';
  for (const c of document.querySelectorAll('.lesson')) { const r = c.getBoundingClientRect(); if (r.top < innerHeight * 0.55 && r.bottom > 120) lesson = c.querySelector('h2')?.textContent || ''; }
  return { page: location.pathname + location.search, title: document.querySelector('main h1')?.textContent?.trim() || document.title, lesson, selection };
}
function paintContext() {
  const s = screen();
  ctxRow.innerHTML = `<span class="mb-ctx">${ICONS.eye || ICONS.search}<span>${esc((s.lesson || s.title || 'This page').slice(0, 60))}</span></span>${selection ? `<span class="mb-ctx sel"><span>\u201c${esc(selection.slice(0, 70))}${selection.length > 70 ? '\u2026' : ''}\u201d</span><button title="Forget the selection" data-unsel>\u2715</button></span>` : ''}`;
  ctxRow.querySelector('[data-unsel]')?.addEventListener('click', () => { selection = ''; paintContext(); });
}

// ---------------- conversation ----------------
const scroll = () => { feed.scrollTop = feed.scrollHeight; };
function bubble(who, html, cls = '') {
  const b = document.createElement('div');
  b.className = `mb-m ${who} ${cls}`;
  b.innerHTML = html;
  feed.appendChild(b);
  return b;
}
const userSays = (t) => { bubble('me', esc(t).replace(/\n/g, '<br>')); steps = null; scroll(); };
function mentorSays(text, { links, undo, instant } = {}) {
  const b = bubble('bot', '<div class="md"></div>', instant ? 'fast' : '');
  setMd(b.querySelector('.md'), text);
  if (links?.length || undo) {
    const r = document.createElement('div');
    r.className = 'mb-links';
    for (const l of links || []) { const a = document.createElement('button'); a.className = 'btn sm'; a.textContent = `${l.label} \u2192`; a.onclick = () => go(l.to); r.appendChild(a); }
    if (undo) { const u = document.createElement('button'); u.className = 'btn sm ghost'; u.textContent = undo.label; u.onclick = () => { u.disabled = true; send(undo.text); }; r.appendChild(u); }
    b.appendChild(r);
  }
  scroll();
  return b;
}
// what a tool call means to the learner, not the command line
function describe(e) {
  const c = String(e.input || '');
  const rules = [[/api\/ui/, 'Showing you'], [/api\/schedule|"schedule"/, 'Changing your schedule'], [/api\/config/, 'Changing a setting'], [/api\/(state|plan|day|assess|git|focus|notes)/, 'Checking your progress'], [/pytest|vitest|npm (?:run )?test|node --test/, 'Running tests'],
    [/\bgit (?:log|diff|show|status|-C)/, 'Looking at your commits'], [/check_ui|node --check/, 'Checking the change works'], [/curriculum/, 'Working on your lessons'], [/state[\\/]notes/, 'Reading your notes'], [/api\/admin\/restart/, 'Restarting Forge']];
  const hit = rules.find(([re]) => re.test(c));
  if (hit) return hit[1];
  const verb = TOOL_TEXT[e.name] || 'Working on';
  return /^(Bash|PowerShell|run_command)$/.test(e.name) ? 'Running a command' : `${verb} ${c.split(/[\\/]/).pop().slice(0, 50)}`.trim();
}
function step(e) {
  if (!steps) { steps = document.createElement('details'); steps.className = 'mb-steps'; steps.innerHTML = '<summary><i></i><span></span></summary><div></div>'; feed.appendChild(steps); }
  const what = describe(e);
  steps.querySelector('span').textContent = what;
  const row = document.createElement('div');
  row.id = `st-${e.id}`;
  row.innerHTML = `<b>${esc(e.name)}</b> ${esc(String(e.input || '').slice(0, 220))}`;
  steps.lastElementChild.appendChild(row);
  status(what);
  scroll();
}
function endSteps() { if (steps) { const n = steps.lastElementChild.children.length; steps.classList.add('done'); steps.querySelector('span').textContent = `${n} step${n === 1 ? '' : 's'}`; } }
async function loadHistory(all = false) {
  loaded = true;
  const h = await api.get('/api/chat/history').catch(() => ({ entries: [], status: {} }));
  const shown = h.entries.filter((e) => ['user', 'assistant', 'error', 'tool'].includes(e.role));
  const list = all ? shown : shown.slice(-24);
  feed.innerHTML = '';
  if (list.length < shown.length) { const b = bubble('sys', '<button class="btn sm ghost">Show earlier messages</button>'); b.firstChild.onclick = () => loadHistory(true); }
  if (!shown.length) hello();
  for (const e of list) {
    if (e.role === 'user' && e.source === 'job') bubble('sys', `<details><summary>${esc(e.title || 'Scheduled job')} \u00b7 ${e.at ? fmtTime(e.at) : ''}</summary><pre>${esc(e.text.slice(0, 3000))}</pre></details>`);
    else if (e.role === 'user') userSays(e.text);
    else if (e.role === 'assistant') { endSteps(); steps = null; mentorSays(e.text, { links: e.links, instant: e.instant }); }
    else if (e.role === 'tool') step(e);
    else if (e.role === 'error') bubble('bot', `<div class="md">${esc(e.text)}</div>`, 'err');
  }
  endSteps(); if (!busy) { steps = null; status(''); }
  scroll();
}
function hello() {
  bubble('hello', `<h2>I run Forge for you.</h2><p>Ask me anything, or tell me what to do. I can open pages, change your plan, start a focus session, explain what you\u2019re reading, check your code, write new practice, even change how Forge itself works.</p>`);
}

// ---------------- status, usage ----------------
function status(t) {
  el.classList.toggle('busy', busy);
  const line = el.querySelector('.mb-live');
  line.textContent = busy ? (t || line.textContent || 'Thinking') : '';
  input.placeholder = busy && !el.classList.contains('open') ? '' : placeholder;
}
let placeholder = 'Ask, or tell me what to do';
function paintUsage(u) {
  const w = u?.unifiedWindows?.five_hour;
  const p = w ? w.utilization : S?.guard?.utilization;
  const box = el.querySelector('.mb-use');
  if (p == null) { box.hidden = true; return; }
  box.hidden = false;
  box.style.setProperty('--p', `${Math.round(p * 100)}%`);
  box.classList.toggle('hot', p >= (S?.guard?.limit || 0.85));
  const reset = w?.resetsAt || S?.guard?.resetsAt;
  box.title = `Claude session ${Math.round(p * 100)}% used${reset ? `, resets ${new Date(reset * 1000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}. Forge stops AI work at ${Math.round((S?.guard?.limit || 0.85) * 100)}% so you never go into paid credits.`;
  box.querySelector('span').textContent = `${Math.round(p * 100)}%`;
}

// ---------------- suggestions while typing (and page-aware chips) ----------------
function places() {
  const list = [['Today', '/'], ['Fuel', '/fuel'], ['Learn', '/learn'], ['Build', '/build'], ['Assess', '/assess'], ['Plan', '/plan'], ['Code Map', '/codemap'], ['Progress', '/progress'], ['My notes', '/progress#notes'], ['Settings', '/settings'], ['How to', '/howto'],
    ['Settings: schedule and pauses', '/settings#schedule'], ['Settings: AI engine', '/settings#ai'], ['Settings: alerts', '/settings#notify'], ['Settings: GitHub', '/settings#github'], ['Settings: publish changes', '/settings#changes'], ['Settings: start-up and logs', '/settings#system']];
  const days = S ? Array.from({ length: Math.min(S.total, S.currentDay + 2) }, (_, i) => S.currentDay + 2 - i).filter((d) => d > 0 && d <= S.total).map((d) => [`Day ${d}`, `/learn?day=${d}`]) : [];
  return [...list, ...days].map(([l, to]) => ({ l, k: 'Open', f: () => go(to) }));
}
const ACTIONS = ['Start a 25 minute focus session', 'Play today\u2019s fuel', 'Run the checks', 'Start the next round', 'Take tomorrow off', 'How am I doing', 'What\u2019s next', 'Commit and push', 'Dark mode', 'Light mode', 'Take the tour'].map((l) => ({ l, k: 'Do', f: () => send(l) }));
function paintSuggestions() {
  const q = input.value.trim().toLowerCase();
  sel = -1;
  const hits = q.length < 1 ? [] : [...places(), ...ACTIONS].filter((x) => x.l.toLowerCase().includes(q)).sort((a, b) => a.l.toLowerCase().indexOf(q) - b.l.toLowerCase().indexOf(q)).slice(0, 5);
  sug.innerHTML = hits.map((h, i) => `<button data-i="${i}"><b>${h.k}</b><span>${esc(h.l)}</span></button>`).join('');
  sug.hidden = !hits.length;
  sug.querySelectorAll('button').forEach((b, i) => { b.onmousedown = (e) => { e.preventDefault(); pick(hits[i]); }; });
  sug.hits = hits;
}
function pick(h) { input.value = ''; paintSuggestions(); if (h.k === 'Open') close(); h.f(); }
function pageChips() {
  const p = location.pathname;
  const L = {
    '/': ['What\u2019s next', 'How am I doing', 'Plan my evening', 'Take tomorrow off'],
    '/learn': ['Explain this simpler', 'Give me a real example', 'Quiz me on this', 'What do I need for the mission'],
    '/build': ['I\u2019m stuck, give me a hint', 'Review my code', 'Why is my check failing', 'Run the checks'],
    '/assess': ['Explain my last mistake', 'More practice on my weak spot', 'Start the next round'],
    '/plan': ['Make a realistic plan with me', 'Slow down', 'Speed up', 'When do I finish'],
    '/codemap': ['How does data flow here', 'What should I refactor'],
    '/progress': ['What should I revise first', 'Quiz me on my weakest topic', 'Summarise my notes'],
    '/fuel': ['Play today\u2019s fuel', 'Play the Gita', 'Play the Greek stories'],
  }[p] || ['What can you do', 'How am I doing', 'What\u2019s next'];
  chips.innerHTML = L.map((x) => `<button class="chip">${esc(x)}</button>`).join('');
  chips.querySelectorAll('.chip').forEach((c) => { c.onclick = () => send(c.textContent); });
}

// ---------------- sending ----------------
export async function send(text, { ai = false, force = false } = {}) {
  text = String(text ?? '').trim();
  if (!text) return;
  lastText = text;
  input.value = ''; paintSuggestions();
  if (!el.classList.contains('open')) open(false);
  if (!loaded) await loadHistory();
  feed.querySelector('.hello')?.remove();
  if (!force) userSays(text);
  try {
    const r = await api.post('/api/command', { text, ai, force, cid: CID, screen: screen() });
    if (r.instant) {
      const leaving = r.ui.some((c) => c.action === 'open'); const moves = leaving || r.ui.some((c) => c.action === 'refresh');
      if (moves) store(PEEK, JSON.stringify({ reply: r.reply, links: r.links, undo: r.undo })); // read by the next window if this turns into a full load
      mentorSays(r.reply, { ...r, instant: true });
      if (leaving) close();
      await runUI(r.ui);
      if (moves) { store(PEEK, null); if (!el.classList.contains('open')) peek(r); }
      return;
    }
    if (r.blocked) {
      const g = r.guard;
      const b = mentorSays(`Your Claude session is **${Math.round(g.utilization * 100)}% used**, so I stopped before it could spill into paid credits.${g.resetsAt ? ` It resets at **${new Date(g.resetsAt * 1000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}**.` : ''} Direct commands (open, focus, pace, pause, fuel) still work.`);
      const x = document.createElement('button'); x.className = 'btn sm ghost'; x.textContent = 'Send it anyway'; x.onclick = () => { x.disabled = true; send(text, { ai: true, force: true }); };
      b.appendChild(x);
      return;
    }
    selection = ''; paintContext();
    busy = true; status('Thinking');
  } catch (e) { bubble('bot', `<div class="md">${esc(e.message)}</div>`, 'err'); scroll(); }
}
function onEvent(e) {
  if (e.kind === 'hello') { busy = !!e.status?.busy; paintUsage(e.status?.usage); status(busy ? 'Working' : ''); return; }
  if (e.kind === 'ui') { runUI(e.commands); return; }
  if (e.kind === 'focus') { import('/focus.js').then((m) => m.onFocus(e.focus, e.done)); return; }
  if (e.kind === 'day_completed') { celebrate(e.day); return; }
  if (e.kind === 'usage') { paintUsage(e.usage); return; }
  if (e.kind === 'instant') { if (e.cid !== CID && loaded) { userSays(e.text); mentorSays(e.reply, { links: e.links, instant: true }); } return; }
  if (e.kind === 'queued') { if (e.text !== lastText && loaded) { if (e.source === 'job') bubble('sys', `<span>${esc(e.title || 'Scheduled job')}</span>`); else userSays(e.text); } lastText = ''; return; }
  if (e.kind === 'turn_start') { busy = true; status('Thinking'); return; }
  if (e.kind === 'delta') {
    if (!live) { endSteps(); steps = null; live = bubble('bot', '<div class="md" style="white-space:pre-wrap"></div>', 'live'); }
    live.firstChild.textContent += e.text; status('Answering'); scroll(); return;
  }
  if (e.kind === 'text') { live?.remove(); live = null; endSteps(); steps = null; mentorSays(e.text); lastReply = e.text; return; }
  if (e.kind === 'tool_use') { live?.remove(); live = null; step(e); return; }
  if (e.kind === 'tool_result') { if (e.is_error) document.getElementById(`st-${e.id}`)?.classList.add('err'); return; }
  if (e.kind === 'turn_end') { live?.remove(); live = null; endSteps(); steps = null; busy = false; status(''); if (!el.classList.contains('open') && lastReply) peek({ reply: lastReply, more: true }); lastReply = ''; api.get('/api/state').then((s) => { S = s; paintTop(s); }).catch(() => {}); return; }
  if (e.kind === 'error') { busy = false; status(''); bubble('bot', `<div class="md">${esc(e.text)}</div>`, 'err'); if (!el.classList.contains('open')) peek({ reply: e.text }); scroll(); }
}
let lastReply = '';

// ---------------- peek: a short answer under the bar while you keep working ----------------
let peekTimer = 0;
function peek({ reply, links, undo, more }) {
  clearTimeout(peekTimer);
  const short = reply.length > 340 ? `${reply.slice(0, 340).replace(/\s+\S*$/, '')}\u2026` : reply;
  peekBox.innerHTML = `<div class="md">${md(short)}</div><div class="mb-links"></div><button class="x" aria-label="Dismiss">\u2715</button>`;
  const row = peekBox.querySelector('.mb-links');
  const add = (label, fn, cls = '') => { const b = document.createElement('button'); b.className = `btn sm ${cls}`; b.textContent = label; b.onclick = fn; row.appendChild(b); };
  for (const l of links || []) if (new URL(l.to, location.href).pathname !== location.pathname) add(`${l.label} \u2192`, () => go(l.to));
  if (undo) add(undo.label, () => { hidePeek(); send(undo.text); });
  if (more || short !== reply) add('Open', () => { hidePeek(); open(); }, 'primary');
  peekBox.querySelector('.x').onclick = hidePeek;
  peekBox.classList.add('on');
  peekTimer = setTimeout(hidePeek, more ? 14000 : 6500);
}
const hidePeek = () => peekBox.classList.remove('on');

// ---------------- open / close ----------------
export async function open(focusInput = true) {
  hidePeek();
  el.classList.add('open'); store(OPEN, '1');
  paintContext(); pageChips(); status();
  if (focusInput) input.focus();
  if (!loaded) await loadHistory(); else scroll();
}
export function close() { el.classList.remove('open'); store(OPEN, null); input.blur(); sug.hidden = true; status(); }
export async function ask(text, sel2 = '') { if (sel2) selection = sel2; await open(); if (text) send(text, { ai: true }); }

// ---------------- "ask about this" on selected text ----------------
function selectionPill() {
  const pill = document.createElement('div');
  pill.className = 'mb-sel';
  pill.innerHTML = '<button data-q="Explain this in simple words, with a tiny example.">Explain</button><button data-q="Give me a realistic example of this from StackScout.">Example</button><button data-q="Ask me one short question to check I understood this. Wait for my answer.">Quiz me</button><button data-q="">Ask\u2026</button>';
  document.body.appendChild(pill);
  let text = '';
  document.addEventListener('mouseup', (e) => {
    if (e.target.closest('.mb, .mb-sel, textarea, input, .code-ed')) return;
    setTimeout(() => {
      const s = getSelection();
      text = String(s || '').trim();
      if (text.length < 6 || !s.rangeCount || !s.anchorNode?.parentElement?.closest('main')) { pill.classList.remove('on'); return; }
      const r = s.getRangeAt(0).getBoundingClientRect();
      pill.style.left = `${Math.min(innerWidth - 300, Math.max(10, r.left + r.width / 2 - 140))}px`;
      pill.style.top = `${Math.max(70, r.top - 50)}px`;
      pill.classList.add('on');
    }, 10);
  });
  document.addEventListener('scroll', () => pill.classList.remove('on'), true);
  pill.addEventListener('mousedown', (e) => e.preventDefault());
  pill.querySelectorAll('button').forEach((b) => { b.onclick = () => { pill.classList.remove('on'); getSelection()?.removeAllRanges(); ask(b.dataset.q, text.slice(0, 900)); }; });
}

// ---------------- mount ----------------
/** A page has just been opened: what is on screen, and so the chips, changed. `question` comes from links like /admin?ask=... */
export function pageShown(question) {
  selection = '';
  if (el.classList.contains('open')) { pageChips(); paintContext(); setTimeout(paintContext, 600); } // the title is known once the page has drawn itself
  if (question) { history.replaceState(history.state, '', location.pathname); ask(question); } // asked once, not again after F5
}
export function mountMentor(state) {
  if (el) { S = state; return; }
  S = state;
  el = document.createElement('div');
  el.className = 'mb';
  el.setAttribute('role', 'search');
  el.innerHTML = `<div class="mb-shade"></div><div class="mb-panel">
      <div class="mb-bar"><span class="mb-orb" aria-hidden="true"><i></i><i></i><i></i></span>
        <input class="mb-in" aria-label="Ask or tell the Mentor" autocomplete="off" maxlength="6000" spellcheck="false"><span class="mb-live"></span>
        <button class="mb-stop" title="Stop">Stop</button>
        <button class="mb-use" hidden><i></i><span></span></button><kbd>Ctrl K</kbd><button class="mb-x" aria-label="Close">\u2715</button></div>
      <div class="mb-body"><div class="mb-sug" hidden></div><div class="mb-feed"></div><div class="mb-foot"><div class="mb-row"></div><div class="mb-chips"></div></div></div>
    </div><div class="mb-peek"></div>`;
  document.body.appendChild(el);
  input = el.querySelector('.mb-in'); feed = el.querySelector('.mb-feed'); sug = el.querySelector('.mb-sug'); chips = el.querySelector('.mb-chips'); ctxRow = el.querySelector('.mb-row'); peekBox = el.querySelector('.mb-peek');
  input.placeholder = placeholder;

  input.addEventListener('focus', () => { if (!el.classList.contains('open')) open(false); });
  input.addEventListener('input', paintSuggestions);
  input.addEventListener('keydown', (e) => {
    const n = sug.hits?.length || 0;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown' && n && !sug.hidden) { e.preventDefault(); sel = (sel + 1) % n; mark(); }
    else if (e.key === 'ArrowUp' && n && !sug.hidden) { e.preventDefault(); sel = (sel - 1 + n) % n; mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); if (sel >= 0) pick(sug.hits[sel]); else send(input.value); }
  });
  const mark = () => sug.querySelectorAll('button').forEach((b, i) => b.classList.toggle('on', i === sel));
  el.querySelector('.mb-shade').onclick = close;
  el.querySelector('.mb-x').onclick = close;
  el.querySelector('.mb-orb').onclick = () => (el.classList.contains('open') ? close() : open());
  el.querySelector('.mb-live').onclick = () => open();
  el.querySelector('.mb-use').onclick = () => toast(el.querySelector('.mb-use').title);
  el.querySelector('.mb-stop').onclick = async () => { await api.post('/api/chat/interrupt'); toast('Stopping'); };
  document.addEventListener('keydown', (e) => {
    const k = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && (k === 'k' || k === 'j')) { e.preventDefault(); if (el.classList.contains('open')) close(); else open(); return; }
    if (k === '/' && !e.target.closest('input, textarea, select, [contenteditable]') && !document.querySelector('.fuel-ov')) { e.preventDefault(); open(); }
    if (k === 'escape' && el.classList.contains('open') && !document.querySelector('.fuel-ov')) close();
  });
  // links written before the bar existed: /admin?ask=... now opens the bar
  document.addEventListener('click', (e) => {
    const a = e.target.closest('a[href*="ask="], [data-ask]');
    if (!a) return;
    e.preventDefault(); e.stopPropagation();
    ask(a.dataset.ask || new URL(a.href, location.href).searchParams.get('ask'));
  }, true);
  let ex = 0;
  setInterval(() => { if (busy || el.classList.contains('open') || document.hidden) return; placeholder = EXAMPLES[ex++ % EXAMPLES.length]; input.classList.add('swap'); setTimeout(() => { input.placeholder = placeholder; input.classList.remove('swap'); }, 220); }, 4200);

  selectionPill();
  paintUsage(state.mentor?.usage);
  // One live stream for as long as the window is visible, whatever page it shows. Browsers allow only 6 connections per site,
  // so a window that is closed, cached for "back" or hidden for a minute must let go of its stream.
  let es = null; let sleepTimer = 0;
  const listen = () => { if (es) return; es = new EventSource(`/api/chat/stream?cid=${CID}`); es.onmessage = (m) => { try { onEvent(JSON.parse(m.data)); } catch { /* ignore a bad frame */ } }; };
  const drop = () => { es?.close(); es = null; };
  listen();
  addEventListener('pagehide', drop);
  addEventListener('pageshow', (e) => { if (e.persisted) listen(); });
  document.addEventListener('forge-page', () => document.querySelectorAll('.mb-spot').forEach((x) => x.remove()));
  document.addEventListener('visibilitychange', () => { clearTimeout(sleepTimer); if (document.hidden) sleepTimer = setTimeout(drop, 60000); else { if (!es && loaded) loadHistory(); listen(); } });

  const p = store(PEEK);
  if (store(OPEN)) open(false);
  else if (p) setTimeout(() => peek(JSON.parse(p)), 700);
  store(PEEK, null);
}
export { highlight };
