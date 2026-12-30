// What Resume, Interview and Commits share: how ready something is, the marks of an answer, and "say it aloud".
import { api, esc, md, halo, bust, toast, count, cachedState } from '/app.js';

export const LEVEL = { warm: 'Warm-up', explain: 'Explain it', deep: 'In depth', attack: 'Under pressure' };
export const MARK = { got: ['Got it', 'ok', '\u2713'], partly: ['Partly', 'part', '\u00bd'], again: ['Not yet', 'bad', '\u2715'] };
export const markDot = (m) => (m ? `<span class="mk ${MARK[m][1]}" title="${MARK[m][0]}" aria-label="${MARK[m][0]}">${MARK[m][2]}</span>` : '<span class="mk none" title="Not tried yet" aria-label="Not tried yet"></span>');
/** A small ring that fills with gold as the questions of a story are answered well; a full gold coin when the story is ready. */
export const ring = (r) => (r.state === 'ready' ? '<span class="rdy full" title="Ready">\u2713</span>' : `<span class="rdy" style="--v:${r.part.toFixed(3)}" title="${Math.round(r.part * 100)}% of the questions"></span>`);
/** "4 of 32 answered well, said aloud twice" */
export const readyLine = (r) => `${r.seen ? `${r.got} of ${r.total} answered well` : `${count(r.total, 'question')} to try`}${r.said ? `, said aloud ${r.said === 1 ? 'once' : r.said === 2 ? 'twice' : `${r.said} times`}` : ''}${r.due ? `, ${r.due} due` : ''}`;
export const day = (iso) => new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

// ---------------- say it aloud: sixty seconds, one ray each ----------------
let ov = null; let stop = null;
document.addEventListener('forge-page', () => stop?.());
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
/** list: [{ story, title, line, cues: [{ cue, full }] }], one after another. onSaved gets what the server says about each. */
export function sayAloud(list, onSaved) {
  if (ov || !list.length) return;
  const cut = cachedState()?.photos?.interview?.cut || cachedState()?.photos?.avatar?.cut;
  let k = 0; let phase = 'ready'; let t0 = 0; let secs = 0; let timer = 0; let hidden = false; let done = 0; const before = document.activeElement;
  const tall = 0.78 * innerHeight; const size = cut ? Math.min(0.28 * innerHeight, (300 * tall) / (cut.h - cut.y)) : 0; // from hair to chin; the learner stands on the lower edge, the ring behind the head
  ov = document.createElement('div'); ov.className = 'sa'; if (cut) ov.style.setProperty('--hy', `${Math.round(Math.max(0.37 * innerHeight, innerHeight - ((cut.h - cut.y) * size) / 300 + size * 0.55))}px`); ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-label', 'Say it aloud');
  ov.innerHTML = `<div class="sa-l"></div><div class="sa-r"><div class="sa-ring"></div>${bust(cut, { head: size, x: '50%', y: 0 })}</div><button class="btn sa-x" aria-label="Close">Close</button>`;
  document.body.append(ov); document.documentElement.classList.add('fo-open');
  const left = ov.querySelector('.sa-l'); const rays = ov.querySelector('.sa-ring');
  const on = (q, f) => left.querySelectorAll(q).forEach((b) => { b.onclick = () => f(b); });
  const paintRays = () => { rays.innerHTML = halo(Math.min(60, secs), Math.min(60, secs + 1), 60).replace(/aria-label="[^"]*"/, 'aria-hidden="true"'); };
  const keys = (e) => {
    if (e.target.closest?.('.mb')) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } else if (e.key === ' ' && !e.target.closest?.('button, input')) { e.preventDefault(); if (phase === 'ready') start(); else if (phase === 'run') finish(); }
  };
  function close() { clearInterval(timer); document.removeEventListener('keydown', keys, true); document.documentElement.classList.remove('fo-open'); const o = ov; ov = null; stop = null; o.classList.add('out'); setTimeout(() => o.remove(), 300); before?.focus?.({ preventScroll: true }); }
  stop = close; document.addEventListener('keydown', keys, true); ov.querySelector('.sa-x').onclick = close;
  const head = () => `<div class="eyebrow">${list.length > 1 ? `Line ${k + 1} of ${list.length}. ` : ''}${esc(list[k].story)}</div><h2>${esc(list[k].title)}</h2>`;
  function ready() {
    phase = 'ready'; secs = 0; paintRays(); const x = list[k];
    left.innerHTML = `${head()}<p class="sa-line">${esc(x.line || '')}</p>
      <ol class="sa-cues">${x.cues.map((c) => `<li>${esc(c.cue)}</li>`).join('')}</ol>
      <div class="row"><button class="btn primary lg" data-go>Start speaking</button><label class="check"><input type="checkbox" ${hidden ? 'checked' : ''} data-hide> Hide the first words</label>${list.length > 1 ? '<button class="btn ghost" data-skip>Skip this one</button>' : ''}</div>
      <p class="small muted">Speak aloud as if somebody sat across the table. Nothing is recorded. The space bar starts and stops.</p>`;
    on('[data-go]', start); on('[data-skip]', next); left.querySelector('[data-hide]').onchange = (e) => { hidden = e.target.checked; ov.classList.toggle('blind', hidden); }; ov.classList.toggle('blind', hidden); left.querySelector('[data-go]').focus();
  }
  function start() {
    phase = 'run'; t0 = Date.now(); const x = list[k];
    left.innerHTML = `${head()}<div class="sa-time" role="timer">0:00</div><ol class="sa-cues">${x.cues.map((c) => `<li>${esc(c.cue)}</li>`).join('')}</ol><div class="row"><button class="btn primary lg" data-end>I am done</button></div>`;
    on('[data-end]', finish); document.activeElement?.blur?.();
    const cues = [...left.querySelectorAll('li')]; const face = left.querySelector('.sa-time');
    const beat = () => { const s = Math.floor((Date.now() - t0) / 1000); if (s === secs && s) return; secs = s; face.textContent = clock(s); face.classList.toggle('over', s > 75); paintRays(); const at = Math.min(cues.length - 1, Math.floor((s / 60) * cues.length)); cues.forEach((c, i) => c.classList.toggle('now', i === at)); };
    beat(); clearInterval(timer); timer = setInterval(beat, 250);
  }
  function finish() {
    clearInterval(timer); phase = 'check'; secs = Math.max(1, Math.round((Date.now() - t0) / 1000)); const x = list[k];
    const pace = secs < 25 ? 'Very short. What did you leave out?' : secs <= 75 ? 'A good length.' : 'Too long for a first answer. Which sentence can go?';
    left.innerHTML = `${head()}<p class="sa-sum"><b>${clock(secs)}</b> ${pace} Which of these did you say?</p>
      <div class="sa-ticks">${x.cues.map((c, i) => `<label class="check"><input type="checkbox" value="${i}"><span>${esc(c.full)}</span></label>`).join('')}</div>
      <div class="row"><button class="btn primary lg" data-save>${k + 1 < list.length ? 'Save, next line' : 'Save'}</button><button class="btn" data-again>Say it again</button></div>`;
    on('[data-again]', ready);
    on('[data-save]', async (b) => {
      b.disabled = true; const got = left.querySelectorAll('.sa-ticks input:checked').length;
      try { const r = await api.post('/api/resume/said', { id: x.story, seconds: secs, got, of: x.cues.length }); done += 1; onSaved?.(x.story, r); if (list.length === 1) { toast(`Saved: ${got} of ${x.cues.length} points in ${clock(secs)}`, 'ok'); close(); } else next(); } catch (e) { toast(e.message, 'err'); b.disabled = false; }
    });
    left.querySelector('.sa-ticks input')?.focus();
  }
  function next() {
    k += 1; if (k < list.length) { ready(); return; }
    phase = 'end'; secs = 60; paintRays();
    left.innerHTML = `<div class="eyebrow">Every line</div><h2>${done === list.length ? 'You said all of them.' : `You said ${done} of ${list.length}.`}</h2><p class="sa-line">${done ? 'Do it again in a few days. What felt slow today will come by itself.' : 'Come back when you can speak aloud.'}</p><div class="row"><button class="btn primary lg" data-x>Close</button></div>`;
    on('[data-x]', close);
  }
  ready();
}

// ---------------- one question with its answer ----------------
/** The three marks. pick(mark) is called at a click, or with the keys 1, 2 and 3 where the page listens for them. */
export const markRow = (now) => `<div class="marks" role="group" aria-label="How did it go">${Object.entries(MARK).map(([m, [name, cls, sign]], i) => `<button data-mark="${m}" class="${now === m ? 'on' : ''}"><span class="mk ${cls}">${sign}</span>${name}<kbd>${i + 1}</kbd></button>`).join('')}</div>`;
export const scoreLine = (n) => `<span class="score" style="--v:${n / 5}"><i></i></span><b>${n} of 5</b>`;

// ---------------- today's lesson and the resume ----------------
const line1 = (text) => md(text).replace(/^<p>|<\/p>\s*$/g, '');
const and = (list) => (list.length > 1 ? `${list.slice(0, -1).join(', ')} and ${list.at(-1)}` : list[0] || '');
/** Where the learner used what a lesson teaches, and up to three questions somebody could ask about it. x: one answer of /api/resume/day/:n */
export function askBlock(x) {
  const used = x.stories.map((s) => `<a href="/resume?line=${s.id}">${esc(s.title)}</a>`); const ids = encodeURIComponent(x.questions.map((q) => q.id).join(','));
  return `<p style="margin:0 0 6px">${x.direct ? `This lesson is about your own work: ${and(used)}.` : `${and(x.skills.map((k) => `<b>${esc(k)}</b>`))} ${x.skills.length > 1 ? 'are' : 'is'} on your resume${used.length ? `. You used ${x.skills.length > 1 ? 'them' : 'it'} in ${and(used)}` : ''}.`} Could you answer ${x.questions.length === 1 ? 'this' : 'these'}?</p>
    <div class="qtoc">${x.questions.map((q) => `<a href="/interview?mode=pick&amp;ids=${encodeURIComponent(q.id)}">${markDot(q.last?.mark)}<span>${line1(q.q)}</span></a>`).join('')}</div><a class="btn" style="margin-top:12px" href="/interview?mode=pick&amp;ids=${ids}">Answer ${x.questions.length === 1 ? 'it' : 'them'} now</a>`;
}
