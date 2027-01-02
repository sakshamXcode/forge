// Select any text: keep it as a note, or ask the Mentor about it. What was kept stays underlined in gold where it stood; a click on it
// opens what the Mentor wrote: how it works and why it was saved. Lives as long as the window, like the Mentor bar.
// The text itself is never touched (the underline is a CSS highlight), so lessons, code boxes and questions keep working as they are.
import { api, go } from '/router.js';
import { esc, md, highlight, toast, ICONS, cachedState } from '/app.js';

const AREAS = 'main, .mb-feed, .door-q'; // everything there is to read: the pages, the Mentor's answers, the explanations at the door
const LANG = { py: 'python', python: 'python', js: 'javascript', javascript: 'javascript', ts: 'typescript', typescript: 'typescript', tsx: 'tsx', jsx: 'jsx', sh: 'bash', shell: 'bash', bash: 'bash', powershell: 'bash', sql: 'sql', json: 'json', html: 'html', css: 'css' };
const elOf = (n) => (n?.nodeType === 1 ? n : n?.parentElement);
const line1 = (t) => md(t).replace(/^<p>|<\/p>\s*$/g, '');
const clip = (t, n) => (t.length > n ? `${t.slice(0, n).replace(/\s+\S*$/, '')}\u2026` : t);
const dayShown = () => Number(new URLSearchParams(location.search).get('day')) || cachedState()?.currentDay || 1;
const atDoor = () => document.documentElement.classList.contains('door-open');

// ---------------- what is selected, and where it stands ----------------
function place(el) {
  const lesson = el.closest('.lesson[id^="lesson-"]'); const card = el.closest('.card, article, section');
  const title = (lesson?.closest('.lw')?.querySelector('header b') || lesson?.querySelector('h2') || card?.querySelector('h1, h2, h3') || document.querySelector('main h1'))?.textContent || document.title;
  return { page: lesson ? `/learn?day=${dayShown()}` : location.pathname + location.search, day: dayShown(), lesson: lesson?.id.slice(7).replace(/-window$/, '') || null, title: title.trim().slice(0, 160), chat: !!el.closest('.mb-feed') };
}
/** { text, rect, range, data } of the current selection, or null. data is what the server keeps. */
export function picked() {
  const box = document.activeElement;
  if (box?.matches?.('main textarea') && box.selectionEnd > box.selectionStart) { // their own code in a round
    const [a, z] = [box.selectionStart, box.selectionEnd]; const text = box.value.slice(a, z).trim(); if (text.length < 2) return null;
    return { text, rect: null, range: null, data: { ...place(box), quote: text, before: box.value.slice(0, a).slice(-300), after: box.value.slice(z).slice(0, 300), code: box.matches('.code-ed') ? 'text' : null } };
  }
  const g = getSelection(); const text = String(g || '').trim();
  if (text.length < 2 || !g.rangeCount || g.isCollapsed) return null;
  const range = g.getRangeAt(0); const el = elOf(range.commonAncestorContainer); const area = el?.closest(AREAS); if (!area) return null;
  const x = letters(area); const from = x.nodes.findIndex((n, i) => range.comparePoint(n, x.offs[i]) === 0); const size = strip(text).length; // with its surroundings, to find the same spot again
  const around = from < 0 ? ['', ''] : [words(x, Math.max(0, from - 240), from), words(x, from + size, Math.min(x.text.length, from + size + 240))];
  const code = el.closest('pre')?.querySelector('code')?.className.match(/language-([\w-]+)/)?.[1];
  return { text, rect: range.getBoundingClientRect(), edge: area.getBoundingClientRect().left, range: range.cloneRange(), data: { ...place(el), quote: text, before: around[0], after: around[1], code: el.closest('pre') ? LANG[code] || 'text' : null } };
}

// The page as one line of letters without any spaces (they differ between what is shown and what is selected), with the place of each letter.
const NOT_TEXT = '.wc, button, input, textarea, select, script, style, svg, .run-bar, .run-out, .notes, .marked, .phero, [aria-hidden="true"]';
const strip = (t) => String(t || '').replace(/\u2026$/, '').replace(/\s+/g, '');
function letters(root) {
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, (n) => (n.nodeType === 3 ? NodeFilter.FILTER_ACCEPT : n.matches(NOT_TEXT) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_SKIP));
  let text = ''; const nodes = []; const offs = [];
  for (let n = walk.nextNode(); n; n = walk.nextNode()) { const t = n.data; for (let i = 0; i < t.length; i++) if (!/\s/.test(t[i])) { text += t[i]; nodes.push(n); offs.push(i); } }
  return { text, nodes, offs };
}
/** The same stretch again with its spaces. */
function words(x, a, z) {
  if (z <= a || !x.nodes[a]) return '';
  const r = document.createRange(); r.setStart(x.nodes[a], x.offs[a]); r.setEnd(x.nodes[z - 1], x.offs[z - 1] + 1); return r.toString();
}
/** Where a kept passage stands on this page. The text before and after it decides when the same words appear twice. */
function find(x, p) {
  const q = strip(p.quote); if (!q) return null;
  const before = strip(p.before); const after = strip(p.after); let best = -1; let most = -1;
  for (let i = x.text.indexOf(q); i >= 0; i = x.text.indexOf(q, i + 1)) {
    let s = 0; while (s < before.length && x.text[i - 1 - s] === before[before.length - 1 - s]) s++;
    let e = 0; while (e < after.length && x.text[i + q.length + e] === after[e]) e++;
    if (s + e > most) { most = s + e; best = i; }
  }
  if (best < 0 || (q.length < 12 && before.length + after.length > 20 && most < 8)) return null; // a short word somewhere else is not the one that was kept
  const r = document.createRange(); r.setStart(x.nodes[best], x.offs[best]); const z = best + q.length - 1; r.setEnd(x.nodes[z], x.offs[z] + 1);
  return r;
}

// ---------------- saving ----------------
const fresh = new Set(); // saved in this window: their explanation is announced when it is there
export async function keep(pick, mine = '') {
  if (!pick) { toast('Select the text you want to keep first.'); return null; }
  for (let i = 0; ; i++) {
    try {
      const r = await api.post('/api/pointers', { ...pick.data, mine: String(mine).trim() });
      fresh.add(r.id); const open = atDoor() || location.pathname === '/notes' ? null : { label: 'Open', f: () => go(`/notes#n-${r.id}`) };
      toast(!r.twin ? 'In your notes. The explanation follows.' : mine ? 'It was in your notes already. Your words are added.' : 'This is in your notes already.', 'ok', open);
      if (!atDoor()) load();
      return r;
    } catch (e) {
      if (e.status || i >= 3) { toast(e.status ? e.message : 'Forge does not answer, so this is not saved. Select it again in a moment.', 'err'); return null; }
      await new Promise((ok) => setTimeout(ok, 1500)); // Forge is starting again
    }
  }
}
let held = null; // the selection the Mentor bar works with: a click into the bar clears the real one
export const hold = (p) => { held = p || held; return p; };
export const holding = () => !!held;
export const letGo = () => { held = null; };
export const keepHeld = (mine) => { const p = held; held = null; return keep(p, mine); };

// ---------------- the small menu next to a selection ----------------
let mentor = null; let menu = null; let offerBox = () => {};
export const offer = (p) => offerBox(p);
/** m: { actions: [[label, run(text, note)]], ask(text, note) }. Without the Mentor (at the door) only saving is offered. */
export function withMentor(m) { mentor = m; mountNotes(); }
export function mountNotes() {
  if (menu) return;
  const box = menu = document.createElement('div');
  box.className = 'mb-sel'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-label', 'Keep or ask about the selected text');
  box.innerHTML = '<form><input autocomplete="off" maxlength="2000"><button class="btn primary sm" disabled>Ask</button></form><div></div>';
  document.body.appendChild(box);
  const note = box.querySelector('input'); const ask = box.querySelector('form button'); const row = box.lastElementChild;
  let pick = null; const marks = globalThis.CSS?.highlights;
  const hide = () => { box.classList.remove('on'); note.value = ''; ask.disabled = true; marks?.delete('mentor'); };
  const using = () => document.activeElement === note || !!note.value; // you are writing in it: it must not vanish
  const fire = (f) => { const p = pick; const n = note.value.trim(); hide(); getSelection()?.removeAllRanges(); f(p, n); };
  const button = (label, f, cls = '') => { const b = document.createElement('button'); b.type = 'button'; b.className = cls; b.innerHTML = label; b.onclick = () => fire(f); row.append(b); };
  document.addEventListener('mouseup', (e) => {
    const t = e.target.closest ? e.target : document.body;
    if (t.closest('.mb-sel, .nk, textarea, input, select') || (t.closest('.mb') && !t.closest('.mb-feed'))) return;
    setTimeout(() => {
      const p = picked();
      if (!p?.rect) { if (!note.value) hide(); return; }
      pick = p; const ready = mentor && !atDoor(); closeCard();
      marks?.set('mentor', new Highlight(p.range)); // keeps the text marked while you write
      note.placeholder = ready ? 'Ask about it, or say why you keep it' : 'Say why you keep it, if you like'; note.setAttribute('aria-label', note.placeholder); ask.hidden = !ready;
      row.replaceChildren(); button(`${ICONS.notes}Add to notes`, keep, 'keep');
      if (ready) for (const [label, run] of mentor.actions) button(esc(label), (x, n) => run(x.text, n));
      beside(box, p.rect, p.edge); box.classList.add('on');
    }, 10);
  });
  /** The same menu for text the browser cannot select: code in the editor. */
  offerBox = (p) => {
    if (atDoor() || using()) return; pick = { range: null, ...p, data: { page: `/build?day=${dayShown()}`, day: dayShown(), lesson: null, chat: false, ...p.data } }; closeCard();
    note.placeholder = 'Ask about this code'; note.setAttribute('aria-label', note.placeholder); ask.hidden = false; row.replaceChildren(); button(`${ICONS.notes}Add to notes`, keep, 'keep');
    for (const [label, run] of mentor?.actions || []) button(esc(label), (x, n) => run(x.text, n));
    beside(box, p.rect, p.edge); box.classList.add('on');
  };
  note.oninput = () => { ask.disabled = !note.value.trim(); };
  box.querySelector('form').onsubmit = (e) => { e.preventDefault(); if (ask.hidden) fire(keep); else if (note.value.trim()) fire((x, n) => mentor.ask(x.text, n)); };
  // Escape closes what lies on top: first this menu, wherever the focus is, then a note, then the Mentor bar
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && box.classList.contains('on')) { e.stopImmediatePropagation(); e.preventDefault(); hide(); } }, true);
  box.addEventListener('mousedown', (e) => { if (e.target !== note) e.preventDefault(); });
  document.addEventListener('scroll', (e) => { if (e.target !== note && !using()) hide(); }, true);
  document.addEventListener('keydown', (e) => { if (!using() && (e.target.isContentEditable || e.target.closest?.('.monaco-editor'))) hide(); }, true); // typing in a code box or in the editor
  document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.mb') && !e.target.closest('.mb-feed')) hide(); }, true); // on to the Mentor bar
  document.addEventListener('forge-page', hide);
  watch();
}
/** Above the text when there is room, otherwise below; never over the menu on the left. */
function beside(box, r, edge = 16) {
  const h = box.offsetHeight; const w = box.offsetWidth; const up = r.top - h - 12;
  box.style.left = `${Math.min(innerWidth - w - 16, Math.max(16, edge, r.left + r.width / 2 - w / 2))}px`;
  box.style.top = `${up > 64 ? up : Math.min(innerHeight - h - 16, r.bottom + 12)}px`;
}
/** A note opens next to the column you read, so that the passage stays in view; on a small window above or below it, where there is more room. */
function aside(box, r, column) {
  box.style.maxHeight = ''; const w = box.offsetWidth; const right = (column || r.right) + 20;
  if (right + w <= innerWidth - 12) { box.style.left = `${right}px`; box.style.top = `${Math.max(76, Math.min(innerHeight - box.offsetHeight - 16, r.top - 60))}px`; return; }
  const below = innerHeight - r.bottom - 28; const above = r.top - 88; const down = below >= Math.min(box.offsetHeight, above);
  box.style.maxHeight = `${Math.max(220, down ? below : above)}px`;
  box.style.left = `${Math.min(innerWidth - w - 16, Math.max(16, r.left + r.width / 2 - w / 2))}px`; box.style.top = `${Math.max(12, down ? r.bottom + 12 : r.top - box.offsetHeight - 12)}px`;
}

// ---------------- the gold line under what was kept ----------------
const READING = ['/learn', '/build', '/assess', '/resume', '/interview', '/commits', '/howto'];
let list = []; let marks = []; let shown = ''; let timer = 0; let seen = null;
const key = () => (READING.includes(location.pathname) ? `${location.pathname.replace('/build', '/learn')}?${dayShown()}` : ''); // Learn and Build are one page
async function load() {
  const k = shown = key(); list = k ? list : [];
  if (k) { const r = await api.get(`/api/pointers?path=${location.pathname}&day=${dayShown()}`).catch(() => null); if (shown !== k) return; if (r) list = r.pointers; }
  paint();
}
function paint() {
  const main = document.querySelector('main'); const hl = globalThis.CSS?.highlights;
  const x = list.length && main && hl ? letters(main) : null;
  marks = x ? list.map((p) => ({ p, range: find(x, p) })).filter((m) => m.range) : [];
  if (marks.length) hl.set('kept', new Highlight(...marks.map((m) => m.range))); else hl?.delete('kept');
  for (const box of main?.querySelectorAll('[data-marked]') || []) { // under a lesson: everything kept from it, also for the keyboard
    const mine = list.filter((p) => p.lesson === box.dataset.marked); const now = mine.map((p) => p.id + p.status).join();
    if (box.dataset.now === now) continue;
    box.dataset.now = now; box.hidden = !mine.length;
    box.innerHTML = mine.length ? `<h3>You marked this</h3><div>${mine.map((p) => `<button type="button" data-p="${p.id}">${ICONS.notes}<span>${p.explain ? line1(p.explain.title) : esc(clip(p.quote, 70))}</span></button>`).join('')}</div>` : '';
    box.querySelectorAll('[data-p]').forEach((b) => { b.onclick = (e) => { e.stopPropagation(); openCard(list.find((p) => p.id === b.dataset.p), b.getBoundingClientRect(), b); }; });
  }
}
/** A page draws itself in pieces and Learn changes its day without a new page: look again a moment after every change. */
export function pageReady() {
  seen?.disconnect(); const main = document.querySelector('main'); if (!main) return;
  seen = new MutationObserver((all) => { if (all.every((m) => m.target.closest?.('.wc'))) return; /* the editor and the terminal draw all the time */ clearTimeout(timer); timer = setTimeout(() => { if (key() !== shown) load(); else if (list.length) paint(); }, 250); });
  seen.observe(main, { childList: true, subtree: true }); load();
}
const near = (r, x, y) => x >= r.left - 1 && x <= r.right + 1 && y >= r.top - 2 && y <= r.bottom + 4;
function under(e) {
  if (!marks.length || !e.target.closest?.('main') || e.target.closest('a, button, input, textarea, select, label, summary')) return null;
  return marks.find((m) => near(m.range.getBoundingClientRect(), e.clientX, e.clientY) && [...m.range.getClientRects()].some((r) => near(r, e.clientX, e.clientY)));
}
function watch() {
  let frame = 0;
  document.addEventListener('mousemove', (e) => { if (!marks.length || frame) return; frame = requestAnimationFrame(() => { frame = 0; document.documentElement.classList.toggle('on-kept', !!under(e)); }); }, { passive: true });
  document.addEventListener('click', (e) => {
    if (e.target.closest?.('.nk')) return;
    const m = getSelection().isCollapsed && under(e); if (!m) { closeCard(); return; }
    const r = [...m.range.getClientRects()].find((x) => near(x, e.clientX, e.clientY)); openCard(m.p, r, e.target);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeCard(); else if (card && e.target.isContentEditable) closeCard(); });
  document.addEventListener('scroll', (e) => { if (card && !card.contains(e.target)) closeCard(); }, { capture: true, passive: true });
  document.addEventListener('forge-page', () => { closeCard(); shown = ''; list = []; marks = []; globalThis.CSS?.highlights?.delete('kept'); document.documentElement.classList.remove('on-kept'); });
  document.addEventListener('forge-pointer', async ({ detail: d }) => {
    if (list.some((p) => p.id === d.id) || fresh.has(d.id)) await load();
    if (card?.dataset.id === d.id) { const p = list.find((x) => x.id === d.id); if (p) fill(p); else closeCard(); }
    if (d.status !== 'ready' || !fresh.delete(d.id) || card?.dataset.id === d.id || location.pathname === '/notes') return;
    const p = await api.get(`/api/pointers/${d.id}`).catch(() => null); if (!p?.explain) return;
    toast(`Explained: ${p.explain.title.replace(/`/g, '')}`, 'ok', { label: 'Read', f: () => go(`/notes#n-${p.id}`) });
  });
}

// ---------------- a note ----------------
/** What the Mentor wrote: the one sentence to remember, underlined; how it works; a small example; why it was saved. */
export function explained(p) {
  const x = p.explain;
  if (!x) return p.status === 'waiting' ? `<p class="nk-wait">${esc(p.trouble || 'The explanation is not there yet.')}</p><button type="button" class="btn sm" data-try>Try now</button>` : '<p class="nk-wait on">The Mentor is writing how it works</p>';
  return `<p class="nk-key"><u>${line1(x.key)}</u></p><h4>How it works</h4><div class="md">${md(x.works)}</div>
    ${x.example ? `<pre><code class="language-${esc(x.lang)}">${esc(x.example)}</code></pre>` : ''}<h4>Why you saved it</h4><div class="md">${md(x.why)}</div>
    ${p.status === 'writing' ? '<p class="nk-wait on">The Mentor is writing it again</p>' : p.trouble ? `<p class="nk-wait">${esc(p.trouble)}</p>` : p.open ? '<p class="nk-wait">You saved this during a round, so it does not give the answer away. Let it be explained again when you have handed in.</p>' : ''}`;
}
/** The passage as it stood there: code stays code. */
export const passage = (p, n = 1200) => (p.code ? `<pre class="nk-q"><code class="language-${esc(p.code)}">${esc(p.quote.slice(0, n))}</code></pre>` : `<blockquote class="nk-q">${esc(clip(p.quote, n))}</blockquote>`);
export async function removeNote(p) {
  await api.post(`/api/pointers/${p.id}`, { gone: true });
  toast('Note removed', '', { label: 'Undo', f: () => api.post(`/api/pointers/${p.id}`, { gone: false }).catch((e) => toast(e.message, 'err')) });
}

let card = null;
const closeCard = () => { const c = card; card = null; if (c) { c.classList.remove('on'); setTimeout(() => c.remove(), 160); } };
function openCard(p, rect, from) {
  if (!p) return; closeCard(); document.getElementById('toasts')?.replaceChildren(); // the messages would lie on top of the note
  card = document.createElement('div'); card.className = 'nk'; card.dataset.id = p.id; card.tabIndex = -1; card.setAttribute('role', 'dialog'); card.setAttribute('aria-label', 'Your note'); card.at = [rect, from.closest('.card')?.getBoundingClientRect().right];
  document.body.append(card); fill(p); void card.offsetWidth; card.classList.add('on'); card.focus({ preventScroll: true });
}
function fill(p) {
  const c = card;
  c.innerHTML = `${p.explain ? `<h3>${line1(p.explain.title)}</h3>` : ''}<div class="nk-in">${explained(p)}${p.mine ? `<h4>Your words</h4><p class="nk-mine">${esc(p.mine)}</p>` : ''}</div>
    <div class="row"><button type="button" class="btn sm" data-open>Open in Notes</button><button type="button" class="btn sm" data-ask>Ask about it</button><button type="button" class="btn sm ghost" data-del>Remove</button></div>`;
  highlight(c);
  c.querySelector('[data-open]').onclick = () => { closeCard(); go(`/notes#n-${p.id}`); };
  c.querySelector('[data-ask]').onclick = () => { closeCard(); mentor?.about(p.quote); };
  c.querySelector('[data-del]').onclick = () => { closeCard(); removeNote(p).catch((e) => toast(e.message, 'err')); };
  c.querySelector('[data-try]')?.addEventListener('click', () => api.post(`/api/pointers/${p.id}/explain`).catch((e) => toast(e.message, 'err')));
  aside(c, ...c.at);
}
