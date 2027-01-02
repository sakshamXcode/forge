// The mission of a day: what it is for, every step explained by the Mentor, the checks, and Git. Everything a step mentions is connected:
// a file opens in the editor, a command runs in the terminal, a passage opens in the small lesson window.
import { setMd, md, esc, toast, fmtTime, count, highlight, ICONS } from '/app.js';

const ICON = { pass: ['pass', '\u2713'], done: ['pass', '\u2713'], waived: ['pass', '~'], fail: ['fail', '\u2715'], todo: ['', ''], running: ['run', ''] };
const TYPE = { files: 'Looks for files', pytest: 'Runs Python tests', vitest: 'Runs interface tests', command: 'Runs a command', git: 'Looks at your commits', grep: 'Reads the code', mentor: 'The Mentor reads your work', manual: 'You confirm it' };
const SHELL = { powershell: 'powershell', ps1: 'powershell', pwsh: 'powershell', bash: 'bash', sh: 'bash', shell: '', console: '', cmd: 'powershell' };
const inline = (t) => md(t).replace(/^<p>|<\/p>\s*$/g, '');

/**
 * root: where the steps go; checksBox and gitBox: cards that the page puts where they fit. r: what /api/day/:n says.
 * to: { file(path, {make}), insert(text), run(command, {folder, shell}), lesson(id, quote, need), ask(prompt, label), checks(), code() }
 */
export function mission({ root, checksBox, gitBox, api, every, wait, onLeave, n, r, s, to, onChange }) {
  const m = r.day.mission; let data = r; let guide = { status: 'none', steps: [] }; let poll = null; let gone = false; onLeave(() => { gone = true; });
  const KEY = `forge.moves:${n}`; let moves = {}; try { moves = JSON.parse(localStorage.getItem(KEY) || '{}'); } catch { /* private */ }
  const keepMoves = () => { try { localStorage.setItem(KEY, JSON.stringify(moves)); } catch { /* private */ } };

  root.innerHTML = `
    <div class="card ms-goal"><div class="eyebrow">The mission</div><h2>${esc(m.title)}</h2><div class="md" id="goal"></div><button class="btn primary ms-open" type="button">Open the editor</button></div>
    <div class="card"><div class="row between"><h3>Steps</h3><span class="small muted" id="scount"></span></div><p class="gd-state" id="gstate" hidden></p><div id="steps" class="steps"></div></div>
    ${m.contracts_md ? '<details class="card ms-more" id="ctr"><summary class="arr"><b>The contract</b><span>names, paths and behaviour the checks test</span></summary><div class="md" id="contract"></div></details>' : ''}
    ${m.demo_md ? '<details class="card ms-more"><summary class="arr"><b>See it working</b><span>what you should see at the end</span></summary><div class="md" id="demo"></div></details>' : ''}
    ${m.stretch?.length ? `<details class="card ms-more"><summary class="arr"><b>If you want more</b><span>optional</span></summary><ul class="md">${m.stretch.map(() => '<li class="st"></li>').join('')}</ul></details>` : ''}`;
  const put = (sel, text) => { const el = root.querySelector(sel); if (el) { setMd(el, text); connect(el, text); } };
  put('#goal', m.goal_md || ''); put('#contract', m.contracts_md); put('#demo', m.demo_md);
  root.querySelectorAll('.st').forEach((li, i) => { li.innerHTML = inline(m.stretch[i]); });
  root.querySelector('.ms-open').onclick = () => to.code();

  // ---------------- what a text mentions becomes a button ----------------
  function connect(el, source = '', folder = null) {
    for (const c of el.querySelectorAll(':not(pre) > code')) {
      const t = c.textContent.trim(); if (!/^[\w@()[\]-][\w./@()[\]-]*\.(py|tsx?|jsx?|mjs|json|md|css|html|toml|txt|sql|ya?ml|env|ini|cfg)$/.test(t) || !to.knows(t)) continue;
      const b = document.createElement('button'); b.type = 'button'; b.className = 'fref'; b.textContent = t; b.title = 'Open it in the editor'; b.onclick = () => to.file(t); c.replaceWith(b);
    }
    const from = folder ?? (/\bfrom `?([\w-]+)\/`?/i.exec(source)?.[1] || ''); // "From `backend/` with the venv active"
    for (const pre of el.querySelectorAll('pre')) {
      const code = pre.querySelector('code'); const lang = /language-([\w-]+)/.exec(code?.className || '')?.[1]; if (!lang || pre.querySelector('.put') || pre.matches('.gd-shows')) continue; // data to look at is not code to put in
      const shell = SHELL[lang]; const b = document.createElement('button'); b.type = 'button'; b.className = 'btn sm put';
      if (shell !== undefined) { b.textContent = 'Run it'; b.title = 'Runs it in the terminal below'; b.onclick = () => to.run(code.textContent, { folder: from, shell }); } else if (/^(python|py|tsx?|typescript|jsx?|javascript|json|css|html|sql|toml|ya?ml)$/.test(lang)) { b.textContent = 'Put it in'; b.title = 'Puts it into the open file, below the line you are on'; b.onclick = () => to.insert(code.textContent); } else continue;
      pre.append(b);
    }
  }

  // ---------------- the steps ----------------
  const steps = root.querySelector('#steps'); const ticked = { ...(r.progress?.steps || {}) };
  const first = () => { const i = m.steps.findIndex((_, k) => !ticked[k]); return i < 0 ? m.steps.length - 1 : i; };
  const paintCount = () => { root.querySelector('#scount').textContent = `${m.steps.filter((_, i) => ticked[i]).length} of ${m.steps.length} done`; };
  const rows = m.steps.map((st, i) => {
    const el = document.createElement('div'); el.className = `step ${ticked[i] ? 'done' : ''}`; el.id = `step-${i + 1}`;
    el.innerHTML = `<input type="checkbox" aria-label="Step ${i + 1} done" ${ticked[i] ? 'checked' : ''} ${r.locked ? 'disabled' : ''}><details name="step" ${i === first() ? 'open' : ''}><summary>${i + 1}. ${inline(st.title)}<small></small></summary><div class="gd"></div></details>`;
    el.querySelector('input').onchange = (e) => tick(i, e.target.checked);
    el.querySelector('details').ontoggle = (e) => { if (e.target.open) onChange?.(); };
    steps.append(el); return el;
  });
  async function tick(i, on) {
    const box = rows[i].querySelector('input'); box.checked = on;
    try { await api.post(`/api/day/${n}/step`, { idx: i, done: on }); } catch (x) { toast(x.message, 'err'); box.checked = !on; return; }
    if (on) ticked[i] = true; else delete ticked[i];
    rows[i].classList.toggle('done', on); paintCount();
    if (on) { const next = m.steps.findIndex((_, k) => !ticked[k]); if (next >= 0) step(next); else { rows[i].querySelector('details').open = false; toast('Every step is done. Run the checks.', 'ok'); } }
    onChange?.();
  }
  /** Opens one step and brings it into view. */
  function step(i, still = false) {
    const el = rows[Math.min(rows.length - 1, Math.max(0, i))]; if (!el) return;
    for (const x of rows) if (x !== el) x.querySelector('details').open = false;
    el.querySelector('details').open = true;
    if (!still) requestAnimationFrame(() => el.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    onChange?.();
  }
  const current = () => { const i = rows.findIndex((x) => x.querySelector('details').open); return i < 0 ? first() : i; };

  function fill(i) {
    const st = m.steps[i]; const g = guide.steps[i]; const box = rows[i].querySelector('.gd'); const writing = guide.again?.includes(i);
    rows[i].querySelector('small').textContent = g?.minutes && !ticked[i] ? `about ${g.minutes} min` : '';
    if (!g) { box.innerHTML = '<div class="md gd-task"></div>'; setMd(box.firstChild, st.detail_md); connect(box.firstChild, st.detail_md); return; }
    const mine = (moves[i] ||= {});
    box.innerHTML = `<div class="md gd-what"></div>${g.file ? `<button type="button" class="btn sm gd-file">${ICONS.files}<span>Open ${esc(g.file.split('/').pop())}</span></button>` : ''}
      ${g.shows ? `<h4>What goes in, what comes out</h4><pre class="gd-shows"><code class="language-${/^\s*[>$#]/.test(g.shows) ? 'text' : 'python'}">${esc(g.shows)}</code></pre>` : ''}
      <h4>Do this</h4><ol class="gd-moves">${g.moves.map((x, k) => `<li class="${mine[k] ? 'on' : ''}"><label><input type="checkbox" data-k="${k}" ${mine[k] ? 'checked' : ''}><span class="md">${inline(x.do)}</span></label>${x.look ? `<p class="md">${inline(x.look)}</p>` : ''}</li>`).join('')}</ol>
      ${g.lesson.length ? `<h4>You need this from the lesson</h4><div class="gd-les">${g.lesson.map((l, k) => `<button type="button" data-l="${k}">${ICONS.learn}<span><b>${inline(l.need || 'Open the lesson')}</b>${l.quote ? `<q>${esc(l.quote.replace(/\*\*|`/g, '').replace(/\s+/g, ' ').slice(0, 130))}</q>` : ''}</span></button>`).join('')}</div>` : ''}
      <details class="gd-fold" open><summary class="arr">The task, word for word</summary><div class="md gd-task"></div></details>
      ${g.example ? `<details class="gd-fold"><summary class="arr">A similar example: ${inline(g.example.about)}</summary><pre><code class="language-${esc(g.example.lang)}">${esc(g.example.code)}</code></pre></details>` : ''}
      ${g.traps.length ? `<details class="gd-fold"><summary class="arr">Easy to get wrong</summary><ul class="md">${g.traps.map((t) => `<li>${inline(t)}</li>`).join('')}</ul></details>` : ''}
      <div class="gd-stuck"><h4>Stuck?</h4><div class="row">${g.hints.map((_, k) => `<button type="button" class="btn sm" data-h="${k}" ${k ? 'disabled' : ''}>Hint ${k + 1}</button>`).join('')}<button type="button" class="btn sm" data-see>Look at my code</button></div><ol></ol></div>
      <div class="gd-done"><p class="md"><b>Finished when</b> ${inline(g.done)}</p>${g.run ? '<button type="button" class="btn sm" data-run>Run it and see</button>' : ''}<button type="button" class="btn sm ${ticked[i] ? 'ghost' : ''}" data-tick>${ticked[i] ? 'Not done after all' : 'This step is done'}</button></div>
      <form class="ask-row gd-again"><input autocomplete="off" maxlength="1000" placeholder="What is still unclear? Or leave it empty" aria-label="What is still unclear in step ${i + 1}"><button class="btn sm" ${writing ? 'disabled' : ''}>${writing ? 'Writing it again' : 'Explain it again'}</button></form>`;
    setMd(box.querySelector('.gd-what'), [g.what, g.why].filter(Boolean).join('\n\n')); const task = box.querySelector('.gd-task'); setMd(task, st.detail_md);
    highlight(box); connect(box, st.detail_md);
    box.querySelector('.gd-file')?.addEventListener('click', () => to.file(g.file, { make: true }));
    box.querySelectorAll('[data-k]').forEach((x) => { x.onchange = () => { mine[x.dataset.k] = x.checked || undefined; x.closest('li').classList.toggle('on', x.checked); keepMoves(); }; });
    box.querySelectorAll('[data-l]').forEach((x) => { x.onclick = () => { const l = g.lesson[x.dataset.l]; to.lesson(l.id, l.quote, l.need); }; });
    const hints = box.querySelector('.gd-stuck ol');
    box.querySelectorAll('[data-h]').forEach((x) => { x.onclick = () => { const k = Number(x.dataset.h); x.disabled = true; hints.insertAdjacentHTML('beforeend', `<li class="md">${inline(g.hints[k])}</li>`); const nx = box.querySelector(`[data-h="${k + 1}"]`); if (nx) nx.disabled = false; connect(hints.lastChild); }; });
    box.querySelector('[data-see]').onclick = () => to.ask(`I am on step ${i + 1} of today's mission, "${st.title}". Look at my code as it is now. Tell me what is right, and the one next thing to do or to fix. Not the solution.`, 'Look at my code');
    box.querySelector('[data-run]')?.addEventListener('click', () => to.run(g.run.command, { folder: g.run.folder, shell: 'powershell' }));
    box.querySelector('[data-tick]').onclick = () => tick(i, !ticked[i]).then(() => fill(i));
    box.querySelector('form').onsubmit = async (e) => {
      e.preventDefault(); const f = e.target; const note = f.querySelector('input').value.trim(); f.querySelector('button').disabled = true;
      try { guide = await api.post(`/api/guide/${n}`, { idx: i, note }); toast('The Mentor writes this step again. It takes about half a minute.'); paintState(); f.querySelector('button').textContent = 'Writing it again'; } catch (x) { toast(x.message, 'err'); f.querySelector('button').disabled = false; }
    };
  }
  function paintState() {
    const p = root.querySelector('#gstate'); const st = guide.status;
    p.hidden = st === 'ready' || r.locked || (st === 'none' && !guide.trouble); p.classList.toggle('on', st === 'writing');
    p.innerHTML = st === 'writing' ? 'The Mentor is writing a full explanation of every step. It appears here by itself, in about two minutes. You can start already.' : `${esc(guide.trouble || 'The explanations are not written yet.')} <button type="button" class="btn sm">Write them now</button>`;
    p.querySelector('button')?.addEventListener('click', async () => { try { guide = await api.post(`/api/guide/${n}`, {}); paintState(); } catch (x) { toast(x.message, 'err'); } });
  }
  async function loadGuide(only = null) {
    const g = await api.get(`/api/guide/${n}`).catch(() => null); if (!g) return;
    const had = guide.steps.length; guide = g; paintState();
    if (only != null && had) { fill(only); return; }
    if (g.steps.length) rows.forEach((_, i) => fill(i));
  }
  const onGuide = ({ detail: e }) => { if (gone || e.day !== n) return; if (e.status === 'writing' && e.step == null) { guide.status = 'writing'; paintState(); } else if (e.status !== 'writing') loadGuide(e.step ?? null).then(() => { if (e.step != null) toast(`Step ${e.step + 1} is explained again`, 'ok'); }); };
  document.addEventListener('forge-guide', onGuide); onLeave(() => document.removeEventListener('forge-guide', onGuide));
  rows.forEach((_, i) => fill(i)); paintCount();
  const wake = every(() => { if (guide.status === 'writing' || guide.again?.length) loadGuide(); }, 20000); onLeave(() => clearInterval(wake)); // in case the news did not arrive

  // ---------------- the checks ----------------
  checksBox.innerHTML = `<div class="row between"><h3>Checks</h3><span class="small muted" id="ccount"></span></div><div class="bar" style="margin-bottom:6px"><i id="cbar"></i></div>
    <div class="ck-do"><button class="btn primary" id="runAll" ${r.locked ? 'disabled' : ''}>Run the checks</button><a class="btn primary" id="toRound" href="/assess${n === s.currentDay ? '' : `?day=${n}`}" hidden>Take round 1</a><span class="tiny muted" id="runInfo" aria-live="polite"></span></div><div id="checks"></div>`;
  const $ = (q) => checksBox.querySelector(q);
  $('#runAll').onclick = () => runChecks();
  function paintChecks() {
    const box = $('#checks'); const ev = data.eval.build; const byId = Object.fromEntries(ev.checks.map((c) => [c.id, c]));
    $('#ccount').textContent = `${ev.passed} of ${ev.total} pass`; $('#cbar').style.setProperty('--v', ev.total ? ev.passed / ev.total : 0);
    const ready = ev.ok && !data.eval.complete && !r.locked; const up = $('#toRound'); up.hidden = !ready;
    if (ready) up.textContent = data.eval.assess?.passed ? `Take round ${Math.min(3, data.eval.assess.passed + 1)}` : 'Take round 1';
    $('#runAll').classList.toggle('primary', !ready); // one gold button at a time
    box.innerHTML = '';
    for (const c of m.checks) {
      const st = byId[c.id] || { status: 'todo', summary: '' }; const [cls, sym] = ICON[st.status] || ICON.todo; const tests = (st.tests || []).filter((t) => !t.ok);
      const row = document.createElement('div'); row.className = 'chk'; row.dataset.id = c.id;
      row.innerHTML = `<span class="ico ${cls}">${sym}</span>
        <div><b>${esc(c.label)}</b>${c.required ? '' : ' <span class="muted">(optional)</span>'}
          <div class="tiny muted">${esc(st.summary || TYPE[c.type] || c.type)}${st.at ? `, ${fmtTime(st.at)}` : ''}</div>
          ${tests.length ? `<ul class="testlist">${tests.slice(0, 12).map((t) => `<li class="f">${esc(t.name)}${t.message ? `<div class="muted tiny">${esc(t.message)}</div>` : ''}</li>`).join('')}</ul>` : ''}
          ${st.output && st.status === 'fail' ? `<details><summary class="arr small">See the output</summary><div class="out">${esc(st.output)}</div></details>` : ''}
          ${st.status === 'fail' && !r.locked ? `<button class="btn sm" style="margin-top:8px" data-ask="The check &quot;${esc(c.label)}&quot; of day ${n} fails. Look at my code and the check's output. Give me a hint that lets me find it myself, not the solution.">Ask for a hint</button>` : ''}
          ${c.type === 'mentor' && data.progress?.mentor?.criteria ? `<ul class="testlist">${data.progress.mentor.criteria.map((k) => `<li class="${k.ok ? 'p' : 'f'}">${k.ok ? '\u2713' : '\u2715'} ${esc(k.text || '')}${k.note ? `<div class="muted tiny">${esc(k.note)}</div>` : ''}</li>`).join('')}</ul>` : ''}
          ${c.type === 'mentor' && c.criteria ? `<details><summary class="arr small">What the Mentor looks for</summary><ol class="small muted" style="padding-left:20px;margin:6px 0">${c.criteria.map((k) => `<li>${esc(k)}</li>`).join('')}</ol></details>` : ''}
        </div><div class="act"></div>`;
      const act = row.querySelector('.act');
      if (!r.locked) {
        if (c.type === 'manual') {
          act.innerHTML = `<label class="check small"><input type="checkbox" ${st.status === 'done' ? 'checked' : ''}> Done</label>`;
          act.querySelector('input').onchange = async (e) => { data.eval = await api.post(`/api/day/${n}/manual`, { id: c.id, done: e.target.checked }); paintChecks(); };
        } else if (c.type === 'mentor') {
          act.innerHTML = `<button class="btn sm ${st.status === 'running' ? 'busy' : ''}">${st.status === 'running' ? 'Reading' : st.status === 'todo' ? 'Ask for a review' : 'Review again'}</button>`;
          const b = act.querySelector('button'); b.disabled = st.status === 'running';
          b.onclick = async () => { try { await api.post(`/api/day/${n}/mentor-review`); toast('The Mentor is reading your work.', 'ok'); watchMentor(); await wait(1500); data = await api.get(`/api/day/${n}`); paintChecks(); } catch (e) { toast(e.message, 'err'); } };
        } else {
          act.innerHTML = '<button class="btn sm ghost icon" title="Run this check again" aria-label="Run this check again">\u21bb</button>';
          act.querySelector('button').onclick = () => runChecks(c.id);
        }
      }
      box.appendChild(row);
    }
    onChange?.();
  }
  let running = false;
  async function runChecks(id = null) {
    if (running) return; running = true; to.checks(); await to.saved();
    const btn = $('#runAll'); const info = $('#runInfo');
    btn.disabled = true; btn.classList.add('busy'); btn.textContent = 'Running the checks'; info.textContent = 'The tests can take up to a minute.'; onChange?.();
    [...checksBox.querySelectorAll('.chk')].filter((x) => !id || x.dataset.id === id).map((x) => x.querySelector('.ico')).forEach((x) => { x.className = 'ico run'; x.textContent = ''; });
    try {
      const res = await api.post(`/api/day/${n}/checks/run`, { id });
      data.eval = res.day; paintChecks();
      const failed = res.results.filter((x) => !x.ok).length;
      info.textContent = failed ? `${count(failed, 'check')} ${failed === 1 ? 'does' : 'do'} not pass yet. The reason is under each one.` : 'Every automatic check passes.';
      toast(failed ? `${count(failed, 'check')} left to fix` : 'Every automatic check passes', failed ? 'err' : 'ok');
      if (res.day.complete) toast(`Day ${n} is complete. Day ${n + 1} is open.`, 'ok');
      refreshGit();
    } catch (e) { toast(e.message, 'err'); info.textContent = ''; paintChecks(); } finally { running = false; btn.disabled = false; btn.classList.remove('busy'); btn.textContent = 'Run the checks again'; onChange?.(); }
  }
  function watchMentor() {
    clearInterval(poll); let k = 0;
    poll = every(async () => {
      const d = await api.get(`/api/day/${n}`); const pending = d.progress?.mentor?.pending; data = d; paintChecks();
      if (!pending || ++k > 120) { clearInterval(poll); if (!pending) toast(d.progress?.mentor?.verdict === 'pass' ? 'The Mentor accepts your work' : 'The Mentor wants a few changes. See the list under the check.', d.progress?.mentor?.verdict === 'pass' ? 'ok' : 'err'); }
    }, 5000);
  }

  // ---------------- Git ----------------
  let typed = null; // a commit message that was begun stays while the card is drawn again
  async function refreshGit() {
    if (gone) return;
    try {
      const gs = await api.get('/api/git');
      if (!gs.exists) { gitBox.innerHTML = `<h3>Git and GitHub</h3><p class="muted">There is no repository at <code>${esc(gs.repo)}</code> yet. Step 1 creates it.</p>`; return; }
      if (!gs.isRepo) { gitBox.innerHTML = `<h3>Git and GitHub</h3><p class="muted">The folder <code>${esc(gs.repo)}</code> does not use Git yet. Run <code>git init</code> in the terminal, or ask the Mentor to do it. Then your commits show up here.</p>`; return; }
      const web = (gs.remote || '').replace(/\.git$/, ''); const changed = gs.dirty ? (await api.get('/api/repo').catch(() => null))?.changed || {} : {};
      const told = (c) => `/commits?c=${encodeURIComponent(gs.repo.split(/[\\/]/).filter(Boolean).pop())}/${esc(c.hash)}`;
      const row = (k, v) => `<div class="gitrow"><span>${k}</span><span>${v}</span></div>`; const files = Object.entries(changed); const WORD = { M: 'changed', A: 'new', D: 'removed', '!': 'in conflict' };
      const writing = gitBox.contains(document.activeElement) && document.activeElement.id === 'cmsg';
      gitBox.innerHTML = `<h3>Git and GitHub</h3><div class="gt"><div>
        ${row('Branch', esc(gs.branch))}
        ${row('GitHub', gs.noUpstream ? 'not connected yet' : `${gs.ahead ? `${count(gs.ahead, 'commit')} to push` : web ? `<a href="${esc(web)}" target="_blank" rel="noopener">up to date</a>` : 'up to date'}${gs.noRemote ? '' : ' <button type="button" class="btn sm ghost" id="pullBtn" title="Brings in what is on GitHub">Pull</button>'}`)}
        ${row('Today', count(gs.commitsToday, 'commit'))}
        ${gs.recent?.length ? `<details><summary class="arr small" style="padding:8px 0">Recent commits</summary><ul class="testlist" style="margin:0">${gs.recent.slice(0, 5).map((c) => `<li><a href="${told(c)}">${esc(c.subject)}</a></li>`).join('')}</ul></details><a class="btn sm" style="margin-top:8px" href="${told(gs.recent[0])}" title="${esc(gs.recent[0].subject)}">Explain your last commit</a>` : ''}</div>
        <div><div class="gt-files"><b>${files.length ? `${count(files.length, 'file')} not committed` : 'All committed'}</b>${files.slice(0, 40).map(([f, k]) => `<div><button type="button" class="fref" data-diff="${esc(f)}" title="What changed since the last commit">${esc(f)}</button><span>${WORD[k] || ''}</span><button type="button" class="x" data-undo="${esc(f)}" title="Back to the last commit" aria-label="Take ${esc(f)} back to the last commit">\u21ba</button></div>`).join('')}</div>
        <label class="field" style="margin-top:12px">Commit message<input id="cmsg" value="${esc(typed ?? m.commit_message ?? '')}" placeholder="What did you change?"></label>
        <button class="btn" id="pushBtn" style="margin-top:10px" ${r.locked ? 'disabled' : ''}>Commit and push everything</button>
        <p class="tiny muted" style="margin:8px 0 0">Typing the git commands in the terminal is better practice. This is the shortcut.</p></div></div>`;
      const msg = gitBox.querySelector('#cmsg'); msg.oninput = () => { typed = msg.value; }; if (writing) { msg.focus(); msg.setSelectionRange(msg.value.length, msg.value.length); }
      gitBox.querySelectorAll('[data-diff]').forEach((b) => { b.onclick = () => to.diff(b.dataset.diff); });
      gitBox.querySelectorAll('[data-undo]').forEach((b) => { b.onclick = () => to.discard(b.dataset.undo); });
      gitBox.querySelector('#pullBtn')?.addEventListener('click', async (e) => { e.target.disabled = true; const x = await api.post('/api/repo/pull').catch((err) => ({ ok: false, text: err.message })); toast(x.ok ? 'Everything from GitHub is here' : `Pull did not work: ${x.text}`, x.ok ? 'ok' : 'err'); refreshGit(); });
      gitBox.querySelector('#pushBtn').onclick = async () => {
        const b = gitBox.querySelector('#pushBtn'); b.disabled = true; b.textContent = 'Committing'; await to.saved();
        try { const out = await api.post('/api/git/sync', { message: msg.value }); toast(out.ok ? 'Committed and pushed to GitHub' : `Push failed: ${out.error}`, out.ok ? 'ok' : 'err'); if (out.ok) typed = null; } catch (e) { toast(e.message, 'err'); }
        refreshGit(); onChange?.();
      };
    } catch (e) { gitBox.innerHTML = `<h3>Git and GitHub</h3><p class="muted">${esc(e.message)}</p>`; }
  }
  paintChecks(); refreshGit(); if (!r.locked) loadGuide();

  return {
    step, current, runChecks, refreshGit, tick, total: m.steps.length, locked: !!r.locked, running: () => running,
    /** For the bar above the editor and for the Mentor. */
    now: () => { const i = current(); return { i, title: m.steps[i]?.title || '', done: !!ticked[i], passed: data.eval.build.passed, checks: data.eval.build.total, ready: data.eval.build.ok && !data.eval.complete }; },
    names: () => m.steps.map((x, i) => ({ title: x.title, done: !!ticked[i] })),
    reconnect: () => rows.forEach((_, i) => { const b = rows[i].querySelector('.gd'); if (b) connect(b, m.steps[i].detail_md); }),
  };
}
