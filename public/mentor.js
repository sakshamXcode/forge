// The Mentor bar: sits on top of every page and controls the whole app.
// Direct commands run instantly on the server (no AI); anything else goes to Claude with what is on screen, and Claude can
// drive the app back through POST /api/ui (arrives here as "ui" events).
// Every ready-made action can be run as it is, or with instructions of the learner's own (see "actions" below).
import { api, md, setMd, highlight, esc, toast, ICONS, paintTop, celebrate, startTour, go, fmtTime } from '/app.js';
import { again, appear } from '/router.js';

const store = (k, v) => { try { if (v === undefined) return sessionStorage.getItem(k); if (v === null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* private mode */ } return null; };
const CID = store('forge.cid') || (() => { const id = Math.random().toString(36).slice(2, 10); store('forge.cid', id); return id; })();
const OPEN = 'forge.mentor.open';
const PEEK = 'forge.mentor.peek';
const TOOL_TEXT = { Read: 'Reading', Edit: 'Editing', Write: 'Writing', Bash: 'Running', PowerShell: 'Running', Grep: 'Searching', Glob: 'Looking for', read_file: 'Reading', edit_file: 'Editing', write_file: 'Writing', run_command: 'Running', list_dir: 'Looking in', forge_api: 'Changing', WebSearch: 'Searching the web for', WebFetch: 'Reading' };

let S = null; // app state
let el = null;
let input; let feed; let sug; let acts; let ctxRow; let peekBox; let taskBox; let goBtn;
let busy = false; let live = null; let steps = null; let loaded = false; let sel = -1; let lastText = '';
let selection = ''; // the text on the page that the next question is about
let task = null; // {label, prompt}: an action that waits for instructions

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
/** What is selected on the page right now. Reading it before a click into the bar matters: that click clears the selection. */
function selected() {
  const g = getSelection(); const t = String(g || '').trim();
  return t.length > 5 && g.anchorNode?.parentElement?.closest('main') ? t.slice(0, 900) : '';
}
const clip = (t, n) => `${esc(t.slice(0, n))}${t.length > n ? '\u2026' : ''}`;
function paintContext() {
  const s = screen();
  ctxRow.innerHTML = selection ? `<span class="mb-ctx sel"><span>About \u201c${clip(selection, 90)}\u201d</span><button title="Forget the selected text" aria-label="Forget the selected text" data-unsel>\u2715</button></span>`
    : `<span class="mb-ctx">${ICONS.eye || ICONS.search}<span>I can see: ${clip(s.lesson || s.title || 'this page', 70)}</span></span>`;
  ctxRow.querySelector('[data-unsel]')?.addEventListener('click', () => { selection = ''; paintContext(); paintActions(); input.focus(); });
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
const userSays = (t, about) => { bubble('me', `${about ? `<q>${clip(about, 160)}</q>` : ''}${esc(t).replace(/\n/g, '<br>')}`); steps = null; scroll(); };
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
let first = null;
const earlier = () => { first ||= loadHistory(); return first; };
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
    else if (e.role === 'user') userSays(e.text, e.about);
    else if (e.role === 'assistant') { endSteps(); steps = null; mentorSays(e.text, { links: e.links, instant: e.instant }); }
    else if (e.role === 'tool') step(e);
    else if (e.role === 'error') bubble('bot', `<div class="md">${esc(e.text)}</div>`, 'err');
  }
  endSteps(); if (!busy) { steps = null; status(''); }
  scroll();
}
function hello() {
  bubble('hello', `<h2>I run Forge for you.</h2><p>Write anything in the box above, in your own words: a question about the lesson, a problem with your code, or something to change in your plan or in Forge itself.</p>`);
}

// ---------------- status, usage ----------------
function status(t) {
  el.classList.toggle('busy', busy);
  const line = el.querySelector('.mb-live');
  line.textContent = busy ? (t || line.textContent || 'Thinking') : '';
  paintBox();
}
/** The message box says what will happen: a question, or the waiting action with or without instructions. */
function paintBox() {
  const isOpen = el.classList.contains('open'); const has = !!input.value.trim();
  input.placeholder = !isOpen ? (busy ? '' : 'Ask me anything, or tell me what to do') : task ? 'Add your instructions here, or leave it empty to run it as is' : selection ? 'Ask your own question about the selected text' : 'Ask me anything, or tell me what to do';
  goBtn.textContent = !task ? 'Ask' : has ? 'Do it with this' : 'Do it as is';
  goBtn.disabled = !task && !has;
  taskBox.hidden = !task;
  if (task) taskBox.innerHTML = `<b>${esc(task.label)}</b>${task.prompt !== task.label ? `<span>${esc(task.prompt)}</span>` : ''}<button aria-label="Drop this action" title="Drop this action">\u2715</button>`;
  if (task) taskBox.lastElementChild.onclick = () => { stage(null); };
  acts.classList.toggle('typed', has); acts.hidden = !!task;
  acts.querySelector('p').textContent = has ? 'Or use your text as instructions for:' : 'Or pick one. Press + to add your own instructions to it.';
}
function paintUsage(u) {
  const w = u?.unifiedWindows?.five_hour;
  const p = w ? w.utilization : S?.guard?.utilization;
  const box = el.querySelector('.mb-use');
  if (p == null) { box.hidden = true; return; }
  box.hidden = false;
  box.style.setProperty('--v', Math.min(1, p));
  box.classList.toggle('hot', p >= (S?.guard?.limit || 0.85));
  const reset = w?.resetsAt || S?.guard?.resetsAt;
  box.title = `Claude session ${Math.round(p * 100)}% used${reset ? `, resets ${new Date(reset * 1000).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}` : ''}. Forge stops AI work at ${Math.round((S?.guard?.limit || 0.85) * 100)}% so you never go into paid credits.`;
  box.querySelector('span').textContent = `${Math.round(p * 100)}%`;
}

// ---------------- suggestions while typing (and page-aware chips) ----------------
function places() {
  const list = [['Today', '/'], ['Fuel', '/fuel'], ['Learn', '/learn'], ['Build', '/build'], ['Assess', '/assess'], ['Resume', '/resume'], ['Resume: numbers', '/resume?view=numbers'], ['Resume: say it right', '/resume?view=care'], ['Interview', '/interview'], ['Mock interview', '/interview#mock'], ['Commits', '/commits'], ['Plan', '/plan'], ['Code Map', '/codemap'], ['Progress', '/progress'], ['My notes', '/progress#notes'], ['Settings', '/settings'], ['How to', '/howto'],
    ['Settings: schedule and pauses', '/settings#schedule'], ['Settings: AI engine', '/settings#ai'], ['Settings: alerts', '/settings#notify'], ['Settings: GitHub', '/settings#github'], ['Settings: publish changes', '/settings#changes'], ['Settings: start-up and logs', '/settings#system']];
  const days = S ? Array.from({ length: Math.min(S.total, S.currentDay + 2) }, (_, i) => S.currentDay + 2 - i).filter((d) => d > 0 && d <= S.total).map((d) => [`Day ${d}`, `/learn?day=${d}`]) : [];
  return [...list, ...days].map(([l, to]) => ({ l, k: 'Open', f: () => go(to) }));
}
const ACTIONS = ['Start a 25 minute focus session', 'Play today\u2019s fuel', 'Run the checks', 'Start the next round', 'Take tomorrow off', 'How am I doing', 'What\u2019s next', 'Attack my numbers', 'Every line in one minute', 'Commit and push', 'Dark mode', 'Light mode', 'Take the tour'].map((l) => ({ l, k: 'Do', f: () => send(l) }));
function paintSuggestions() {
  const q = input.value.trim().toLowerCase();
  sel = -1;
  const starts = (l) => ` ${l.toLowerCase()}`.indexOf(` ${q}`); // whole words from their beginning, so that a question does not turn up commands by accident
  const hits = q.length < 2 || task ? [] : [...places(), ...ACTIONS].filter((x) => starts(x.l) >= 0).sort((a, b) => starts(a.l) - starts(b.l)).slice(0, 4);
  sug.innerHTML = hits.map((h, i) => `<button data-i="${i}"><b>${h.k}</b><span>${esc(h.l)}</span></button>`).join('');
  sug.hidden = !hits.length;
  sug.querySelectorAll('button').forEach((b, i) => { b.onmousedown = (e) => { e.preventDefault(); pick(hits[i]); }; });
  sug.hits = hits;
  paintBox();
}
function pick(h) { input.value = ''; paintSuggestions(); if (h.k === 'Open') close(); h.f(); }

// ---------------- actions: ready-made requests, as they are or with instructions of your own ----------------
// [what the button says, what the Mentor is told]. One text for both: a plain question or a direct command.
const product = () => S?.program?.product || 'my project';
const DO = {
  explain: () => ['Explain', 'Explain this in simple words, with a tiny example.'],
  example: () => ['Example', `Give me a realistic example of this from ${product()}.`],
  quiz: () => ['Quiz me', 'Ask me one short question to check I understood this. Wait for my answer.'],
};
const same = (t) => [t, t];
function pageActions() {
  if (selection) return [DO.explain(), DO.example(), DO.quiz(), ['Summarise', 'Summarise this in one or two sentences I can remember.']];
  return {
    '/': [same('What\u2019s next'), same('How am I doing'), ['Plan my evening', 'Plan my evening with me: what to do first, how long each part takes, and what to leave out if I run late.'], same('Take tomorrow off')],
    '/learn': [DO.explain(), DO.example(), DO.quiz(), ['What the mission needs', 'What from this lesson do I need for today\u2019s mission?']],
    '/build': [['Give me a hint', 'I\u2019m stuck on the mission. Look at my code and give me a hint that lets me find it myself, not the solution.'], ['Review my code', 'Review my code for today\u2019s mission: what is good, what to fix, and why.'], ['Why does it fail', 'Why is my check failing? Look at my code and the check\u2019s output.'], ['Explain the mission', 'Explain today\u2019s mission in simple words: what I am building and why.'], same('Run the checks')],
    '/assess': [['Explain my mistake', 'Explain my last mistake, and how to spot it next time.'], ['More practice', 'Give me more practice on my weak spot.'], same('Start the next round')],
    '/resume': [['Teach me this line', 'Teach me the resume line I have open, from zero, in small steps. Ask me one question after each step and wait.'], ['Grill me on it', 'Be the interviewer and grill me on the resume line I have open: one question at a time, then say what was missing in my answer.'], ['What must I not say', 'What must I be careful about on this line? Which wording is honest and which is not?'], same('Every line in one minute')],
    '/interview': [['Ask me one', 'Be the interviewer: ask me one question about my resume, wait for my answer, then say what was missing.'], ['Weakest line', 'Which resume line am I weakest at, and what should I do about it today?'], same('Attack my numbers'), same('Mock interview 30 minutes')],
    '/commits': [['Explain this commit', 'Explain the commit I have open in simple words: what was the problem, what changed, and why this way.'], ['Ask me about it', 'Ask me one interview question about the commit I have open. Wait for my answer.'], ['My week', 'Look at my commits of the last seven days and tell me the story of my week in five sentences I could say in an interview.']],
    '/plan': [['Realistic plan', 'Make a realistic plan with me.'], same('Slow down'), same('Speed up'), same('When do I finish')],
    '/codemap': [['Explain the data flow', 'How does data flow through my project?'], ['What to refactor', 'What should I refactor first, and why?']],
    '/progress': [['What to revise', 'What should I revise first?'], ['Quiz my weak topic', 'Quiz me on my weakest topic, one question at a time.'], ['Summarise my notes', 'Summarise my notes.']],
    '/fuel': [same('Play today\u2019s fuel'), same('Play the Gita'), same('Play the Greek stories')],
  }[location.pathname] || [same('What can you do'), same('How am I doing'), same('What\u2019s next')];
}
function paintActions() {
  const list = pageActions();
  acts.innerHTML = `<p></p>${list.map(([l], i) => `<span class="mb-act"><button data-run="${i}">${esc(l)}</button><button data-add="${i}" aria-label="Add instructions to: ${esc(l)}" title="Add your instructions">+</button></span>`).join('')}`;
  acts.querySelectorAll('[data-run]').forEach((x) => { x.onclick = () => run(list[x.dataset.run]); });
  acts.querySelectorAll('[data-add]').forEach((x) => { x.onclick = () => { const [label, prompt] = list[x.dataset.add]; stage({ label, prompt }); }; });
  paintBox();
}
/** An action with the text of the box as its instructions; an empty box means as it is. */
function run([label, prompt], note = input.value) {
  note = String(note).trim(); task = null;
  if (note) send(`${prompt}\nMy instructions: ${note}`, { ai: true });
  else send(prompt, { ai: label !== prompt }); // direct commands are answered here, without Claude
}
/** Put an action into the box and wait: Enter runs it as it is, text before that becomes its instructions. */
export function stage(t) { task = t; sug.hidden = true; paintBox(); input.focus(); }
const submit = () => { if (task) run([task.label, task.prompt]); else send(input.value); };

// ---------------- sending ----------------
export async function send(text, { ai = false, force = false } = {}) {
  text = String(text ?? '').trim();
  if (!text) return;
  lastText = text; task = null;
  input.value = ''; paintSuggestions();
  const seen = screen(); // before anything moves: what the question is about
  if (!el.classList.contains('open')) open(); else input.focus(); // ready for the next question
  await earlier(); // it redraws the conversation, so it has to be done before anything is added
  feed.querySelector('.hello')?.remove();
  if (!force) userSays(text, seen.selection);
  try {
    const r = await api.post('/api/command', { text, ai, force, cid: CID, screen: seen });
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
    selection = ''; paintContext(); paintActions();
    busy = true; status('Thinking');
  } catch (e) { bubble('bot', `<div class="md">${esc(e.message)}</div>`, 'err'); scroll(); if (!input.value) { input.value = text; paintBox(); } } // nothing you wrote is lost
}
function onEvent(e) {
  if (e.kind === 'hello') { busy = !!e.status?.busy; paintUsage(e.status?.usage); status(busy ? 'Working' : ''); return; }
  if (e.kind === 'ui') { runUI(e.commands); return; }
  if (e.kind === 'focus') { import('/focus.js').then((m) => m.onFocus(e.focus, e.done)); return; }
  if (e.kind === 'day_completed') { celebrate(e.day); return; }
  if (e.kind === 'usage') { paintUsage(e.usage); return; }
  if (e.kind === 'instant') { if (e.cid !== CID && loaded) { userSays(e.text); mentorSays(e.reply, { links: e.links, instant: true }); } return; }
  if (e.kind === 'queued') { if (e.text !== lastText && loaded) { if (e.source === 'job') bubble('sys', `<span>${esc(e.title || 'Scheduled job')}</span>`); else userSays(e.text, e.about); } lastText = ''; return; }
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
  if (!selection) selection = selected();
  paintContext(); paintActions(); status();
  if (focusInput) input.focus();
  await earlier(); scroll();
}
export function close() { task = null; el.classList.remove('open'); store(OPEN, null); input.blur(); sug.hidden = true; status(); }
/** A button on a page that asks the Mentor something: shown in the box first, so instructions can be added. */
export async function ask(prompt, label = 'Ask') { await open(); stage({ label, prompt }); }

// ---------------- "ask about this" on selected text ----------------
function selectionMenu() {
  const box = document.createElement('div');
  box.className = 'mb-sel'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Ask the Mentor about the selected text');
  box.innerHTML = '<form><input aria-label="Your question or instructions" placeholder="Ask about this, or add instructions" autocomplete="off" maxlength="2000"><button class="btn primary sm" disabled>Ask</button></form><div></div>';
  document.body.appendChild(box);
  const note = box.querySelector('input'); const go1 = box.querySelector('form button'); const row = box.lastElementChild;
  let text = ''; const marks = globalThis.CSS?.highlights;
  const hide = () => { box.classList.remove('on'); note.value = ''; go1.disabled = true; marks?.delete('mentor'); };
  const using = () => document.activeElement === note || !!note.value; // you are writing in it: it must not vanish
  const fire = (f) => { const t = text; const n = note.value; hide(); getSelection()?.removeAllRanges(); selection = t; f(n); };
  document.addEventListener('mouseup', (e) => {
    if (e.target.closest('.mb, .mb-sel, textarea, input, .code-ed')) return;
    setTimeout(() => {
      const t = selected();
      if (!t) { if (!note.value) hide(); return; }
      text = t;
      const range = getSelection().getRangeAt(0); const r = range.getBoundingClientRect();
      if (marks) marks.set('mentor', new Highlight(range.cloneRange())); // keeps the text marked while you write
      row.innerHTML = [DO.explain(), DO.example(), DO.quiz()].map(([l]) => `<button>${l}</button>`).join('');
      [...row.children].forEach((b, i) => { b.onclick = () => fire((n) => run([DO.explain, DO.example, DO.quiz][i](), n)); });
      const h = box.offsetHeight; const w = box.offsetWidth;
      box.style.left = `${Math.min(innerWidth - w - 16, Math.max(16, r.left + r.width / 2 - w / 2))}px`;
      box.style.top = `${r.top - h - 12 > 64 ? r.top - h - 12 : Math.min(innerHeight - h - 16, r.bottom + 12)}px`;
      box.classList.add('on');
    }, 10);
  });
  note.oninput = () => { go1.disabled = !note.value.trim(); };
  box.querySelector('form').onsubmit = (e) => { e.preventDefault(); if (note.value.trim()) fire((n) => send(n, { ai: true })); };
  box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); hide(); } });
  box.addEventListener('mousedown', (e) => { if (e.target !== note) e.preventDefault(); });
  document.addEventListener('scroll', (e) => { if (e.target !== note && !using()) hide(); }, true);
  document.addEventListener('forge-page', hide);
}

// ---------------- mount ----------------
/** A page has just been opened: what is on screen, and so the chips, changed. `question` comes from links like /admin?ask=... */
export function pageShown(question) {
  selection = '';
  if (el.classList.contains('open')) { paintActions(); paintContext(); setTimeout(paintContext, 600); } // the title is known once the page has drawn itself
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
        <div class="mb-task" hidden></div>
        <textarea class="mb-in" rows="1" aria-label="Ask or tell the Mentor" autocomplete="off" maxlength="6000" spellcheck="false"></textarea>
        <button class="btn primary mb-go">Ask</button>
        <div class="mb-under"><div class="mb-row"></div><span class="mb-live"></span><button class="mb-stop" title="Stop">Stop</button><button class="mb-use" hidden><i></i><span></span></button></div>
        <kbd>Ctrl K</kbd><button class="mb-x" aria-label="Close">\u2715</button></div>
      <div class="mb-body"><div class="mb-sug" hidden></div><div class="mb-acts"><p></p></div><div class="mb-feed"></div></div>
    </div><div class="mb-peek"></div>`;
  document.body.appendChild(el);
  input = el.querySelector('.mb-in'); feed = el.querySelector('.mb-feed'); sug = el.querySelector('.mb-sug'); acts = el.querySelector('.mb-acts'); ctxRow = el.querySelector('.mb-row'); peekBox = el.querySelector('.mb-peek'); taskBox = el.querySelector('.mb-task'); goBtn = el.querySelector('.mb-go');
  paintBox();
  el.addEventListener('pointerdown', () => { if (!el.classList.contains('open')) selection = selected() || selection; }, true);
  goBtn.onclick = submit;

  input.addEventListener('focus', () => { if (!el.classList.contains('open')) open(false); });
  input.addEventListener('input', paintSuggestions);
  input.addEventListener('keydown', (e) => {
    const n = sug.hits?.length || 0;
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    else if (e.key === 'ArrowDown' && n && !sug.hidden) { e.preventDefault(); sel = (sel + 1) % n; mark(); }
    else if (e.key === 'ArrowUp' && n && !sug.hidden) { e.preventDefault(); sel = (sel - 1 + n) % n; mark(); }
    else if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); if (sel >= 0) pick(sug.hits[sel]); else submit(); }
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
    ask(a.dataset.ask || new URL(a.href, location.href).searchParams.get('ask'), a.textContent.replace(/[\u2192\s]+$/, '').trim());
  }, true);

  selectionMenu();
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
