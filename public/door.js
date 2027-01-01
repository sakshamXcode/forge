// The Mentor at the door: the first time Forge opens on a study day, a few questions from the lectures so far come before everything else.
// The server decides (server/revision.js) and answers nothing else until they are right; this file only shows it.
import { api } from '/router.js';
import { cachedState, esc, setMd, highlight, halo, bust, count, TRACK_LABEL } from '/app.js';
import { qInput, inlineMd, valueOf, isEmpty, gapHtml } from '/question.js';
import { mountNotes } from '/notes.js';

const STILL = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const NUMBER = ['', 'One question', 'Two questions', 'Three questions', 'Four questions', 'Five questions'];
let here = null;
/** Resolves when the learner is in. Whoever asks while it is on screen waits for the same one. */
export const door = (state) => { here ||= show(state || cachedState()).finally(() => { here = null; }); return here; };

async function show(s) {
  let v = await api.get('/api/revision');
  if (!v.locked) return;
  if (!window.hljs) await new Promise((ok) => { const x = document.createElement('script'); x.src = '/vendor/hljs.js'; x.onload = x.onerror = ok; document.head.append(x); });
  const you = s?.photos?.today?.cut || s?.photos?.assess?.cut;
  const name = String(s?.user?.name || '').split(' ')[0];
  const el = document.createElement('div');
  el.className = 'door'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true'); el.setAttribute('aria-labelledby', 'doorT'); el.tabIndex = -1;
  el.innerHTML = `<i class="leaf l"></i><i class="leaf r"></i><div class="door-in">
      <div class="door-you" aria-hidden="true">${s ? halo(s.completed, s.currentDay, s.total) : ''}${bust(you, { head: 215, x: '50%', y: 92 })}</div>
      <section class="door-tx"><div class="door-top"><span class="mb-orb" aria-hidden="true"><i></i><i></i><i></i></span><b>Your Mentor asks</b><span class="door-n" role="img"></span></div>
        <h1 id="doorT">Before you come in</h1><p class="lead"></p><div class="door-q"></div></section></div>`;
  await Promise.race([Promise.all([...el.querySelectorAll('img')].map((x) => x.decode().catch(() => {}))), new Promise((ok) => setTimeout(ok, 700))]); // the picture comes with the page, not after it
  mountNotes(); // what you read here can be kept as well
  const others = [...document.body.children].filter((x) => !x.inert && !x.matches('.mb-sel'));
  others.forEach((x) => { x.inert = true; });
  document.body.append(el);
  document.documentElement.classList.add('door-open');
  const box = el.querySelector('.door-q'); const lead = el.querySelector('.lead');
  let next = () => {}; let finish;
  const inside = new Promise((ok) => { finish = ok; });
  const marks = () => {
    const n = el.querySelector('.door-n');
    n.innerHTML = Array.from({ length: v.total }, (_, i) => `<i class="${i < v.right ? 'on' : ''}"></i>`).join('');
    n.setAttribute('aria-label', `${v.right} of ${v.total} right`);
  };
  const fresh = () => { box.animate?.([{ opacity: 0, transform: 'translateY(14px)' }, { opacity: 1, transform: 'none' }], { duration: STILL ? 0 : 380, easing: 'cubic-bezier(.22,1,.36,1)' }); el.scrollTop = 0; };
  const load = async () => {
    try { v = await api.get('/api/revision'); } catch (e) { box.innerHTML = `<p class="door-err">${esc(e.message)}</p><button class="btn primary" data-go>Try again</button>`; next = load; box.querySelector('[data-go]').onclick = load; return; }
    if (v.locked) ask(); else finish();
  };

  function ask() {
    const q = v.question;
    lead.textContent = q.again ? 'Once more. You have just read why.' : v.right ? (v.total - v.right === 1 ? 'The last one, and Forge opens.' : `${v.total - v.right} more, and Forge opens.`) : `${NUMBER[v.total] || count(v.total, 'question')} from the lectures you have finished. Get ${v.total === 1 ? 'it' : 'them'} right and Forge opens.`;
    marks();
    box.innerHTML = `<div class="card q"><div class="row between"><b>Day ${q.fromDay}. ${esc(q.dayTitle)}</b><span class="track">${esc(TRACK_LABEL[q.topic] || q.topic)}</span></div>
      <div class="md prompt"></div>${qInput(q)}
      <div class="row"><button class="btn primary lg" data-go disabled>Answer</button><span class="small muted">${q.missedBefore && !q.again ? 'You missed this one before.' : q.options ? `Keys 1 to ${q.options.length} choose, Enter answers.` : q.type === 'output' ? 'Ctrl + Enter answers.' : 'Enter answers.'}</span></div><div class="door-v" role="status"></div></div>`;
    setMd(box.querySelector('.prompt'), q.prompt_md); inlineMd(box); highlight(box);
    const go = box.querySelector('[data-go]');
    box.oninput = () => { go.disabled = isEmpty(q, valueOf(box, q)); };
    go.onclick = () => next();
    next = async () => {
      if (go.disabled) return;
      const answer = valueOf(box, q);
      go.disabled = true; go.classList.add('busy'); box.oninput = null;
      let r;
      try { r = await api.post('/api/revision', { qid: q.id, answer }); } catch (e) {
        if (e.status === 409) { load(); return; } // answered in another window
        box.querySelector('.door-v').innerHTML = `<p class="door-err">${esc(e.message)}</p>`; go.disabled = false; go.classList.remove('busy'); return;
      }
      v.right = r.right; v.total = r.total; marks();
      box.querySelectorAll('input, textarea').forEach((x) => { x.disabled = true; });
      const out = box.querySelector('.door-v');
      out.innerHTML = `<div class="verdict ${r.correct ? 'right' : 'wrong'}"><b>${r.correct ? 'Right.' : 'Not quite.'}</b> ${r.correct ? '' : `${r.gap ? gapHtml(r.gap) : `The answer is <b class="md inl">${esc([r.correctAnswer].flat().join(', '))}</b>.`} I will ask it again before you go in, and in the next days.`}<div class="md expl"></div></div>`;
      inlineMd(out); setMd(out.querySelector('.expl'), r.explain_md || ''); highlight(out);
      go.closest('.row').innerHTML = `<button class="btn primary lg" data-go>${r.done ? 'Go on' : 'Next question'}</button>`;
      const on = box.querySelector('[data-go]');
      next = r.done ? () => welcome(r) : load; on.onclick = () => next(); on.focus({ preventScroll: true });
      out.scrollIntoView({ block: 'nearest', behavior: STILL ? 'auto' : 'smooth' });
    };
    fresh();
    (box.querySelector('textarea, input:not([type])') || el).focus({ preventScroll: true });
  }

  function welcome(r) {
    el.querySelector('h1').textContent = name ? `Come in, ${name}` : 'Come in';
    lead.textContent = r.missed ? `You have them now. ${r.missed === 1 ? 'The one' : `The ${r.missed}`} you missed will come back in the next days until ${r.missed === 1 ? 'it stays' : 'they stay'}.` : 'All right at the first try. It stays with you.';
    box.innerHTML = '<button class="btn primary lg" data-go>Open Forge</button><p class="small muted">How often I ask, and how many, is up to you: Settings, Schedule.</p>';
    next = () => { next = () => {}; finish(); };
    box.querySelector('[data-go]').onclick = () => next();
    fresh(); box.querySelector('[data-go]').focus();
  }

  const keys = (e) => {
    const menu = e.target.closest?.('.mb-sel'); if (e.key === 'Escape' && document.querySelector('.mb-sel.on')) return; // it closes the small menu
    e.stopPropagation(); // no shortcut of the page or the Mentor bar works from out here
    if (menu) return;
    const ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && e.key.toLowerCase() === 'k') { e.preventDefault(); return; }
    if (e.altKey || (ctrl && e.key !== 'Enter')) return;
    const typing = e.target.closest?.('textarea, input:not([type=radio]):not([type=checkbox])');
    if (/^[1-9]$/.test(e.key) && !typing) { const o = box.querySelectorAll('.opt input')[Number(e.key) - 1]; if (o && !o.disabled) { o.click(); o.focus({ preventScroll: true }); } }
    if (e.key === 'Enter' && !e.isComposing && e.target.localName !== 'button' && (ctrl || e.target.localName !== 'textarea')) { e.preventDefault(); next(); }
  };
  const again = () => { if (!document.hidden) api.get('/api/revision').then((x) => { if (!x.locked) finish(); }).catch(() => {}); }; // answered in another window
  window.addEventListener('keydown', keys, true); document.addEventListener('visibilitychange', again);
  marks(); ask();
  await inside;

  window.removeEventListener('keydown', keys, true); document.removeEventListener('visibilitychange', again);
  others.forEach((x) => { x.inert = false; });
  el.classList.add('open'); document.documentElement.classList.remove('door-open');
  setTimeout(() => el.remove(), STILL ? 200 : 1300); // the doors slide away while the page behind them loads
}
