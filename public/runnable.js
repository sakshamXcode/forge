// Python and JavaScript snippets become editable and runnable in the same sandbox the assessments use.
/** api: the page's own api, so that a run ends with the page. */
export function runnable(pre, api) {
  const code = pre.querySelector('code');
  const lang = (code?.className.match(/language-(python|py|javascript|js)\b/) || [])[1];
  if (!lang) return;
  const original = code.textContent;
  const box = document.createElement('div');
  box.className = 'runbox';
  pre.replaceWith(box);
  box.append(pre);
  box.insertAdjacentHTML('beforeend', `<div class="run-bar"><span>${/^py/.test(lang) ? 'Python' : 'JavaScript'}. Click the code to change it.</span><button class="btn sm ghost" data-reset hidden>Reset</button><button class="btn sm" data-run title="Ctrl + Enter">Run</button></div><div class="run-out" aria-live="polite"></div>`);
  let leaving = false; // Esc, then Tab, moves on from the code
  const out = box.querySelector('.run-out'); const reset = box.querySelector('[data-reset]'); const btn = box.querySelector('[data-run]');
  code.contentEditable = 'plaintext-only'; code.spellcheck = false;
  const paint = () => { delete code.dataset.highlighted; const t = code.textContent; code.textContent = t; window.hljs?.highlightElement(code); };
  code.addEventListener('input', () => { reset.hidden = code.textContent === original; });
  code.addEventListener('blur', paint);
  code.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); run(); } if (e.key === 'Escape') leaving = true; else if (e.key === 'Tab' && !leaving && !e.shiftKey) { e.preventDefault(); document.execCommand('insertText', false, '    '); } else if (e.key !== 'Shift') leaving = false; });
  async function run() {
    btn.disabled = true; btn.textContent = 'Running'; out.className = 'run-out';
    try {
      const x = await api.post('/api/run', { lang, code: code.textContent });
      out.textContent = [x.stdout.trimEnd(), x.error].filter(Boolean).join('\n') || 'It ran without printing anything. Add a print to see a value.';
      out.classList.toggle('err', !!x.error);
    } catch (e) { out.textContent = e.message; out.classList.add('err'); }
    btn.disabled = false; btn.textContent = 'Run';
  }
  btn.onclick = run;
  reset.onclick = () => { code.textContent = original; paint(); reset.hidden = true; out.textContent = ''; };
}
