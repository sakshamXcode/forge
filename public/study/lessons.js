// The lessons of a day: reading, running the code, notes, marking them as done. The Learn and Build page shows them wide to read and narrow
// next to the editor; it is the same text in both places.
import { setMd, esc, toast, ytThumb, TRACK_LABEL, count, api as always } from '/app.js';
import { runnable } from '/runnable.js';
import { askBlock } from '/prep.js';

const post = always.post; // a note is saved even when you have already left the page

/** Notes save as you type. The day is fixed when the box is made, and a copy stays on this computer until the server has it. */
function notesBox(day, lesson, text) {
  const KEEP = `forge.note:${day}:${lesson}`; const store = (v) => { try { if (v == null) localStorage.removeItem(KEEP); else localStorage.setItem(KEEP, v); } catch { /* storage full or private */ } };
  let kept = null; try { kept = localStorage.getItem(KEEP); } catch { /* private mode */ }
  const d = document.createElement('details');
  d.className = 'notes'; d.open = !!(kept ?? text);
  d.innerHTML = '<summary class="arr">My notes<span aria-live="polite"></span></summary><textarea aria-label="My notes" placeholder="Write it in your own words. It saves as you type."></textarea>';
  const t = d.querySelector('textarea'); const say = d.querySelector('span'); let timer = 0;
  const save = async () => {
    clearTimeout(timer); timer = 0; const v = t.value;
    try { await post(`/api/notes/${day}`, { lesson, text: v }); if (t.value === v) { store(null); say.textContent = 'Saved'; } } catch { say.textContent = 'Kept on this computer. It saves again when Forge answers.'; timer = setTimeout(save, 5000); }
  };
  t.value = kept ?? text;
  t.oninput = () => { store(t.value); say.textContent = 'Saving'; clearTimeout(timer); timer = setTimeout(save, 600); };
  t.onblur = () => { if (timer) save(); };
  if (kept != null && kept !== text) save();
  return d;
}

/**
 * Builds the lessons of day n into `list`. r: what /api/day/:n says; notes: what /api/notes/:n says.
 * onDone(done): a lesson was ticked; onEnd(): the last one is read, on to the mission.
 */
export function lessons(list, { api, n, r, notes, onLeave, onDone, onEnd, onSeen }) {
  const d = r.day; const done = r.progress.lessons || {};
  list.innerHTML = `
    ${r.peek ? `<div class="card note"><b>Preview.</b> This day opens when you finish day ${r.current}. You can read ahead; ticks are saved once it is open.</div>` : ''}
    ${d._generated ? '<div class="card warn"><b>This day is still being written.</b> You see the outline for now. If you need it today, ask the Mentor to write it.</div>' : ''}
    ${d.mentor_notes_md || d.remedial_md ? '<div class="card note"><h3>From your Mentor</h3><div class="md" id="mnotes"></div></div>' : ''}
    ${d.summary_md ? '<div class="card"><h3>In short</h3><div class="md" id="summary"></div></div>' : ''}`;
  if (d.summary_md) setMd(list.querySelector('#summary'), d.summary_md);
  const mn = list.querySelector('#mnotes');
  if (mn) setMd(mn, [d.mentor_notes_md, d.remedial_md && `**Extra practice**\n\n${d.remedial_md}`].filter(Boolean).join('\n\n'));

  // the lesson on screen is marked in the list
  const seen = new IntersectionObserver((all) => all.forEach((x) => { if (x.isIntersecting) onSeen?.(x.target.id); }), { rootMargin: '-20% 0px -70%' });
  onLeave(() => seen.disconnect());
  for (const l of d.lessons) {
    const c = document.createElement('section');
    c.className = 'card lesson';
    c.id = `lesson-${l.id}`;
    c.innerHTML = `
      <div class="row between"><div class="row"><span class="track">${esc(TRACK_LABEL[l.track] || l.track)}</span><span class="muted">${l.minutes} min${l.optional ? ', optional' : ''}</span></div>
        <label class="check"><input type="checkbox" ${done[l.id] ? 'checked' : ''} ${r.locked ? 'disabled' : ''}><span>${done[l.id] ? 'Done' : 'Mark as done'}</span></label></div>
      <h2>${esc(l.title)}</h2>
      ${l.why_md ? '<div class="why md"></div>' : ''}
      <div class="md body"></div>
      ${l.key_points?.length ? `<h3>Remember this</h3><ul class="keypoints md">${l.key_points.map(() => '<li class="kp"></li>').join('')}</ul>` : ''}
      ${l.videos?.length ? `<h3>Watch <em>${l.videos.length > 1 ? 'the first one; the rest if you want more' : ''}</em></h3><div class="videos">${l.videos.map((v) => {
        const th = ytThumb(v.url);
        return `<a class="video" href="${esc(v.url)}" target="_blank" rel="noopener noreferrer">
          ${th ? `<img loading="lazy" src="${th}" alt="">` : '<div class="ph"><i class="ic ic-search"></i></div>'}
          <div class="t">${esc(v.title)}</div><div class="c">${esc(v.channel)}${v.minutes ? `, ${v.minutes} min` : ''}${v.watch ? `<br>Watch ${esc(v.watch)}` : ''}</div></a>`;
      }).join('')}</div>` : ''}
      ${l.resources?.length ? `<h3>Read</h3><ul class="reslist">${l.resources.map((x) => `<li><span class="pill plain">${esc(x.kind)}</span><a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${esc(x.title)}</a></li>`).join('')}</ul>` : ''}
      ${l.practice_md ? '<h3>Practise <em>5 to 10 minutes</em></h3><div class="md practice keypoints"></div>' : ''}`;
    if (l.why_md) setMd(c.querySelector('.why'), `**Why it matters.** ${l.why_md}`);
    setMd(c.querySelector('.body'), l.body_md || '');
    c.querySelectorAll('.kp').forEach((li, i) => { setMd(li, l.key_points[i]); li.innerHTML = li.innerHTML.replace(/^<p>|<\/p>\s*$/g, ''); });
    const pr = c.querySelector('.practice');
    if (pr) setMd(pr, l.practice_md);
    c.querySelector('input[type=checkbox]').onchange = async (ev) => {
      try {
        await api.post(`/api/day/${n}/lesson`, { id: l.id, done: ev.target.checked });
        if (ev.target.checked) done[l.id] = true; else delete done[l.id];
        const eb = c.querySelector('.lesson-end .btn'); if (eb) eb.textContent = eb.textContent.replace(/^Mark as done\. /, '');
        ev.target.nextElementSibling.textContent = ev.target.checked ? 'Done' : 'Mark as done';
        onDone?.(done);
        toast(!ev.target.checked ? 'Marked as not done' : d.lessons.every((x) => x.optional || done[x.id]) ? 'All lessons done. The mission is next.' : `Done: ${l.title}`, 'ok');
      } catch (e) { toast(e.message, 'err'); ev.target.checked = !ev.target.checked; }
    };
    c.insertAdjacentHTML('beforeend', `<div class="marked" data-marked="${esc(l.id)}" hidden></div>`); // filled by notes.js
    c.appendChild(notesBox(n, l.id, notes[l.id]?.text || ''));
    if (!r.locked) {
      const nx = d.lessons[d.lessons.indexOf(l) + 1];
      const end = document.createElement('div'); end.className = 'row lesson-end';
      end.innerHTML = `<button class="btn primary">${done[l.id] ? '' : 'Mark as done. '}${nx ? 'Next lesson' : 'Build it now'}</button><span class="muted">${esc(nx ? nx.title : d.mission?.title || '')}</span>`;
      end.querySelector('button').onclick = async () => {
        const box = c.querySelector('input[type=checkbox]');
        if (!box.checked) { box.checked = true; await box.onchange({ target: box }); if (!box.checked) return; }
        if (nx) document.getElementById(`lesson-${nx.id}`).scrollIntoView({ behavior: 'smooth' }); else onEnd?.();
      };
      c.appendChild(end);
    }
    c.querySelectorAll('.body pre, .practice pre').forEach((x) => runnable(x, api));
    list.appendChild(c); seen.observe(c);
  }
  api.get(`/api/resume/day/${n}`).then((mine) => { // where this lesson stands on the resume, and what they would ask
    for (const l of d.lessons) { const x = mine[l.id]; const c = list.querySelector(`[id="lesson-${l.id}"]`); if (!x?.questions.length || !c) continue; const box = document.createElement('div'); box.className = 'onres'; box.innerHTML = `<h3>On your resume</h3>${askBlock(x)}`; c.insertBefore(box, c.querySelector('.notes')); }
  }).catch(() => {});
  return { done, count: () => { const base = d.lessons.filter((l) => !l.optional); return { passed: base.filter((l) => done[l.id]).length, total: base.length, text: count(d.lessons.length, 'lesson') }; } };
}

// ---------------- the small window: one place in a lesson, next to the code ----------------
const plain = (t) => String(t || '').replace(/[\s*`_]+/g, '').toLowerCase();
/** Where `quote` stands in the text of `root`, whatever the spaces and the Markdown signs. */
function locate(root, quote) {
  const want = plain(quote); if (want.length < 4) return null;
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let text = ''; const at = [];
  for (let x = walk.nextNode(); x; x = walk.nextNode()) for (let i = 0; i < x.data.length; i++) { const c = plain(x.data[i]); if (c) { text += c; for (let k = 0; k < c.length; k++) at.push([x, i]); } }
  let i = text.indexOf(want); let size = want.length;
  if (i < 0) { size = Math.min(40, want.length); i = text.indexOf(want.slice(0, size)); } // it runs over the end of a paragraph that is drawn differently
  if (i < 0) return null;
  const r = document.createRange(); r.setStart(...at[i]); const [node, off] = at[i + size - 1]; r.setEnd(node, off + 1);
  return r;
}
let win = null;
export const closeLesson = () => { const w = win; win = null; globalThis.CSS?.highlights?.delete('shown'); if (w) { w.classList.remove('on'); setTimeout(() => w.remove(), 160); } };
/** Opens the small window at the passage. day: from /api/day; id: the lesson; whole(id): called for "Open the whole lesson". */
export function openLesson({ day, id, quote = '', need = '', whole, host, api }) {
  const l = day.lessons.find((x) => x.id === id); if (!l) return;
  let spot = {}; try { spot = JSON.parse(localStorage.getItem('forge.lesson.window') || '{}'); } catch { /* private */ }
  const keep = () => { try { localStorage.setItem('forge.lesson.window', JSON.stringify(spot)); } catch { /* private */ } };
  win?.remove();
  const w = win = document.createElement('section'); w.className = 'lw'; w.setAttribute('role', 'dialog'); w.setAttribute('aria-label', `From the lesson: ${l.title}`); w.dataset.lesson = id;
  w.innerHTML = `<header><div><span>From the lesson</span><b>${esc(l.title)}</b></div><button class="btn sm" data-whole>Open the whole lesson</button><button class="x" aria-label="Close the lesson window">\u2715</button></header>
    ${need ? `<p class="lw-need">${esc(need)}</p>` : ''}<div class="lw-in lesson" id="lesson-${esc(l.id)}-window"><div class="md body"></div>${l.key_points?.length ? `<h3>Remember this</h3><ul class="keypoints md">${l.key_points.map(() => '<li class="kp"></li>').join('')}</ul>` : ''}</div>`;
  const text = w.querySelector('.body'); setMd(text, l.body_md || ''); w.querySelectorAll('.kp').forEach((li, i) => setMd(li, l.key_points[i]));
  host.append(w);
  text.querySelectorAll('pre').forEach((x) => runnable(x, api));
  const place = () => {
    const r = host.getBoundingClientRect(); const wide = innerWidth > 900;
    const width = Math.min(innerWidth - 24, Math.max(360, spot.w || 620)); const height = Math.min(innerHeight - 90, Math.max(240, spot.h || 460));
    w.style.width = `${width}px`; w.style.height = `${height}px`;
    w.style.left = `${Math.min(innerWidth - width - 12, Math.max(12, wide ? spot.x ?? r.left + 24 : 12))}px`; w.style.top = `${Math.min(innerHeight - height - 12, Math.max(66, wide ? spot.y ?? innerHeight - height - 24 : 66))}px`;
  };
  place();
  const box = w.querySelector('.lw-in');
  const show = () => {
    const range = quote && locate(box, quote);
    if (!range) { box.scrollTop = 0; return; }
    globalThis.CSS?.highlights?.set('shown', new Highlight(range));
    const a = range.getBoundingClientRect(); const b = box.getBoundingClientRect(); box.scrollTop += a.top - b.top - Math.max(20, b.height * 0.25);
  };
  show(); requestAnimationFrame(show); w.classList.add('on');
  w.querySelector('.x').onclick = closeLesson;
  w.querySelector('[data-whole]').onclick = () => { closeLesson(); whole(id, quote); };
  const head = w.querySelector('header');
  head.onpointerdown = (e) => {
    if (e.target.closest('button')) return; e.preventDefault(); head.setPointerCapture(e.pointerId);
    const b = w.getBoundingClientRect(); const [dx, dy] = [e.clientX - b.left, e.clientY - b.top];
    head.onpointermove = (m) => { spot.x = m.clientX - dx; spot.y = m.clientY - dy; place(); };
    head.onpointerup = () => { head.onpointermove = head.onpointerup = null; keep(); };
  };
  new ResizeObserver(() => { if (!w.isConnected || win !== w) return; if (Math.abs(w.offsetWidth - (spot.w || 620)) > 2 || Math.abs(w.offsetHeight - (spot.h || 460)) > 2) { spot.w = w.offsetWidth; spot.h = w.offsetHeight; keep(); } }).observe(w);
}
/** Scrolls the full lesson to the passage and marks it for a moment. */
export function showPassage(root, quote) {
  const range = locate(root, quote); if (!range) { root.scrollIntoView({ block: 'start' }); return; }
  globalThis.CSS?.highlights?.set('shown', new Highlight(range)); setTimeout(() => globalThis.CSS?.highlights?.delete('shown'), 6000);
  range.startContainer.parentElement.scrollIntoView({ block: 'center' });
}
