// A question and its answer fields, the same in a round, in the review and at the door (door.js).
import { esc, md } from '/app.js';

export function qInput(q) {
  const name = `q_${q.id}`;
  const options = (type) => q.options.map((o, k) => `<label class="opt"><input type="${type}" name="${name}" value="${k}"><span class="md inl">${esc(o)}</span></label>`).join('');
  if (q.type === 'mcq') return options('radio');
  if (q.type === 'multi') return `<div class="small muted">Choose ${q.select}</div>${options('checkbox')}`;
  if (q.type === 'output') return `<textarea class="mono" name="${name}" rows="3" placeholder="Type the exact output"></textarea>`;
  if (q.type === 'fill') return `<input name="${name}" placeholder="Your answer" autocomplete="off">`;
  if (q.type === 'code') return `<div class="small muted" style="margin:6px 0">${q.lang === 'python' ? 'Python' : 'JavaScript'}. It is tested for: ${q.tests.map((t) => esc(t.name)).join(', ')}</div>
    <textarea class="code-ed" name="${name}" spellcheck="false">${esc(q.starter || '')}</textarea>
    <details style="margin-top:6px"><summary class="arr small">See the tests</summary><pre class="out">${esc(q.tests.map((t) => `# ${t.name}\n${t.code}`).join('\n\n'))}</pre></details>
    <div class="row" style="margin-top:8px"><button class="btn" type="button" data-run="${q.id}">Run the tests</button><span class="small" id="run_${q.id}"></span></div>`;
  return '';
}
/** The options are written as Markdown: one line, no paragraph around it. */
export const inlineMd = (root) => root.querySelectorAll('.md.inl').forEach((x) => { x.innerHTML = md(x.textContent).replace(/^<p>|<\/p>\s*$/g, ''); });
export function valueOf(root, q) {
  const all = [...root.querySelectorAll(`[name="q_${q.id}"]`)];
  if (q.type === 'mcq') { const c = all.find((x) => x.checked); return c ? Number(c.value) : null; }
  if (q.type === 'multi') return all.filter((x) => x.checked).map((x) => Number(x.value));
  return all[0].value;
}
export const isEmpty = (q, v) => v == null || (Array.isArray(v) ? !v.length : v === '' || (typeof v === 'string' && !v.trim())) || (q.type === 'code' && v === (q.starter || ''));
