// The code side of Learn and Build: the project's files, the editor of VS Code, a real terminal, and a place for the checks and Git.
// The files on disk are the truth. What you type is saved a moment later; what VS Code, the Mentor or a command changes shows up here.
import { toast, esc, ICONS, md, count } from '/app.js';
import { api as always } from '/router.js';
import { offer } from '/notes.js';
import { ask, regard } from '/mentor.js';

const LANG = { py: 'python', pyi: 'python', js: 'javascript', mjs: 'javascript', cjs: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript', json: 'json', md: 'markdown', css: 'css', html: 'html', svg: 'xml', xml: 'xml', yml: 'yaml', yaml: 'yaml', sql: 'sql', sh: 'shell', ps1: 'powershell', toml: 'ini', ini: 'ini', cfg: 'ini', env: 'ini', dockerfile: 'dockerfile' };
const extOf = (p) => (/(^|\/)dockerfile$/i.test(p) ? 'dockerfile' : /(^|\/)\.env/.test(p) ? 'env' : p.split('.').pop().toLowerCase());
const nameOf = (p) => p.split('/').pop();
const dirOf = (p) => p.split('/').slice(0, -1).join('/');
const store = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* full or private */ } return null; };
const remember = (k, d) => { try { return JSON.parse(store(k)) ?? d; } catch { return d; } };
const token = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const later = (fn, ms) => { let t = 0; const f = (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; f.stop = () => clearTimeout(t); return f; };

// ---------------- the editor of VS Code, loaded once per window ----------------
let M = null; let loading = null;
function editorLib() {
  loading ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = '/vendor/vs/loader.js';
    s.onerror = () => no(new Error('The editor is not installed. Run "npm install" in the Forge folder once.'));
    s.onload = () => { const req = window.require; req.config({ paths: { vs: '/vendor/vs' } }); req(['vs/editor/editor.main'], (m) => { M = m?.editor ? m : window.monaco; prepare(); ok(M); }, (e) => no(new Error(e?.message || 'The editor could not be loaded.'))); };
    document.head.append(s);
  });
  loading.catch(() => { loading = null; });
  return loading;
}
function paintTheme() {
  const dark = document.documentElement.dataset.theme === 'dark'; const hex = (n) => token(n).replace('#', '').slice(0, 6);
  const rule = (t, n, fontStyle) => ({ token: t, foreground: hex(n), ...(fontStyle ? { fontStyle } : {}) });
  M.editor.defineTheme('forge', {
    base: dark ? 'vs-dark' : 'vs', inherit: true,
    rules: [rule('', '--ink'), rule('comment', '--c-comment', 'italic'), rule('keyword', '--c-key'), rule('string', '--c-str'), rule('number', '--c-num'), rule('type', '--c-type'), rule('tag', '--c-key'), rule('attribute.name', '--c-fn'), rule('delimiter', '--ink-2')],
    colors: { 'editor.background': token('--card'), 'editor.foreground': token('--ink'), 'editor.lineHighlightBackground': dark ? '#ffffff0a' : '#dfb9551f', 'editor.lineHighlightBorder': '#00000000', 'editor.selectionBackground': '#dfb95566', 'editor.inactiveSelectionBackground': '#dfb95540', 'editorCursor.foreground': '#a87c22', 'editorLineNumber.foreground': token('--ink-3'), 'editorLineNumber.activeForeground': token('--gold-ink'), 'editorWidget.background': token('--card'), 'editorWidget.border': token('--line'), 'editorSuggestWidget.selectedBackground': '#dfb95552', 'editorSuggestWidget.selectedForeground': token('--ink'), 'editorSuggestWidget.highlightForeground': token('--gold-ink'), 'editorHoverWidget.background': token('--card'), 'editorIndentGuide.background1': token('--line'), 'editorBracketHighlight.foreground1': token('--gold-ink'), 'editorBracketHighlight.foreground2': token('--c-type'), 'editorBracketHighlight.foreground3': token('--c-built'), focusBorder: '#b8892b88' },
  });
  M.editor.setTheme('forge');
}
const KINDS = ['', 'Text', 'Method', 'Function', 'Constructor', 'Field', 'Variable', 'Class', 'Interface', 'Module', 'Property', 'Unit', 'Value', 'Enum', 'Keyword', 'Snippet', 'Color', 'File', 'Reference', 'Folder', 'EnumMember', 'Constant', 'Struct', 'Event', 'Operator', 'TypeParameter'];
const pathOf = (uri) => decodeURIComponent(uri.path).replace(/^\/+/, '');
const uriOf = (p) => M.Uri.from({ scheme: 'file', path: `/${p}` });
let now = null; // the workspace on screen, for what belongs to the editor as a whole
function prepare() {
  paintTheme(); document.addEventListener('forge-theme', () => setTimeout(paintTheme, 30));
  const ts = M.languages.typescript || M.typescript; // no packages are read here, so only mistakes in the writing itself are shown
  for (const d of [ts?.typescriptDefaults, ts?.javascriptDefaults]) d?.setDiagnosticsOptions({ noSemanticValidation: true, noSyntaxValidation: false });
  ts?.typescriptDefaults?.setCompilerOptions({ jsx: 4, target: 99, module: 99, moduleResolution: 2, allowNonTsExtensions: true, allowJs: true, esModuleInterop: true });
  M.editor.addKeybindingRules?.([{ keybinding: M.KeyMod.CtrlCmd | M.KeyCode.KeyK, command: null }, { keybinding: M.KeyMod.CtrlCmd | M.KeyCode.KeyJ, command: null }]); // Ctrl K is the Mentor, here too
  const q = (what, model, pos) => always.post(`/api/lang/${what}`, { path: pathOf(model.uri), text: model.getValue(), line: pos.lineNumber, col: pos.column }).catch(() => null);
  const range = (r) => new M.Range(r.line, r.col, r.toLine, r.toCol); const file = { language: 'python', scheme: 'file' };
  M.languages.registerCompletionItemProvider(file, {
    triggerCharacters: ['.', '[', '"', '\''],
    async provideCompletionItems(model, pos) {
      const r = await q('complete', model, pos); const w = model.getWordUntilPosition(pos); const at = new M.Range(pos.lineNumber, w.startColumn, pos.lineNumber, w.endColumn);
      return { incomplete: !!r?.more, suggestions: (r?.items || []).map((x) => ({ label: x.label, kind: M.languages.CompletionItemKind[KINDS[x.kind]] ?? 18, detail: x.detail, insertText: x.insert, sortText: x.sort, range: at, raw: x.raw })) };
    },
    async resolveCompletionItem(item) {
      const r = item.raw && await always.post('/api/lang/detail', { raw: item.raw }).catch(() => null); if (!r) return item;
      return { ...item, detail: r.detail || item.detail, documentation: r.text ? { value: r.text } : undefined, additionalTextEdits: (r.edits || []).map((e) => ({ range: range(e), text: e.text })) };
    },
  });
  M.languages.registerHoverProvider(file, { async provideHover(model, pos) { const r = await q('hover', model, pos); return r?.text ? { contents: [{ value: r.text }], range: r.range ? range(r.range) : undefined } : null; } });
  M.languages.registerSignatureHelpProvider(file, {
    signatureHelpTriggerCharacters: ['(', ','],
    async provideSignatureHelp(model, pos) { const r = await q('signature', model, pos); return r?.list?.length ? { value: { activeSignature: r.active, activeParameter: r.param, signatures: r.list.map((x) => ({ label: x.label, documentation: { value: x.text }, activeParameter: x.param, parameters: x.params.map((p) => ({ label: p.label, documentation: { value: p.text } })) })) }, dispose() {} } : null; },
  });
  M.languages.registerDefinitionProvider(file, {
    async provideDefinition(model, pos) {
      const r = await q('definition', model, pos); const out = [];
      for (const x of r?.places || []) if (x.path && await now?.load(x.path)) out.push({ uri: uriOf(x.path), range: range(x) });
      return out;
    },
  });
  M.editor.registerEditorOpener({ openCodeEditor(_, uri, at) { now?.file(pathOf(uri), { line: at?.startLineNumber || at?.lineNumber }); return true; } });
}

// ---------------- the workspace ----------------
/** root: an empty element. say(what): told when something changed (the file, the cursor, a save). Returns what the page and the Mentor can do here. */
export function workspace({ root, api, every, onLeave, say, lineUp }) {
  root.innerHTML = `
    <div class="wc-tabs"><button type="button" class="wc-ic" data-tree title="Files of your project" aria-label="Files of your project">${ICONS.files}</button><div class="wc-list" role="tablist" aria-label="Open files"></div><span class="wc-say" aria-live="polite"></span><button type="button" class="btn sm" data-runfile hidden>Run this file</button></div>
    <div class="wc-main"><aside class="wc-tree"><input type="search" class="wc-find" placeholder="Find a file or a word" aria-label="Find a file or a word" autocomplete="off"><div class="wc-nodes"></div><div class="wc-new"><button type="button" class="btn sm" data-new="file">New file</button><button type="button" class="btn sm" data-new="folder">New folder</button></div></aside>
      <div class="wc-ed"><div class="wc-bar" hidden></div><div class="wc-host"></div><div class="wc-host two" hidden></div><div class="wc-empty"></div></div></div>
    <div class="wc-note" hidden></div>
    <div class="wc-grip" role="separator" aria-orientation="horizontal" aria-label="Height of the terminal" title="Drag to change the height"></div>
    <div class="wc-panel"><div class="wc-ptabs"><button type="button" data-tab="terminal">Terminal</button><button type="button" data-tab="checks">Checks</button><button type="button" data-tab="git">Git</button><span class="wc-terms"></span><button type="button" class="wc-ic" data-fold title="Hide this part" aria-label="Hide or show this part">${ICONS.down}</button></div>
      <div class="wc-body"><div data-p="terminal" class="wc-term"></div><div data-p="checks" class="wc-scroll"></div><div data-p="git" class="wc-scroll"></div></div></div>`;
  const $ = (q) => root.querySelector(q); const KEEP = 'forge.ws';
  const ui = { tabs: [], active: null, tab: 'terminal', fold: false, tree: innerWidth > 1380, open: {}, views: {}, ...remember(KEEP, {}) };
  const keep = () => store(KEEP, JSON.stringify({ tabs: ui.tabs, active: ui.active, tab: ui.tab, fold: ui.fold, tree: ui.tree, open: ui.open, views: ui.views }));
  // project.reading: the list has not arrived yet. opened: the first file stands there, or there is none to open
  let gone = false; let project = { files: [], other: [], changed: {}, name: '', reading: true }; let opened = false; let editor = null; let diff = null; let diffing = null;
  const docs = new Map(); // path -> { path, model, version, dirty, saving, problems, why }

  // ---------------- files ----------------
  const knows = (p) => { const x = String(p).replace(/^\.?\//, ''); return project.files.some((f) => f === x || f.endsWith(`/${x}`)) || project.other.includes(x) || (x.includes('/') && project.files.some((f) => f.startsWith(`${x.split('/')[0]}/`))); };
  const resolve = (p) => { const x = String(p).replace(/\\/g, '/').replace(/^\.?\//, ''); if (docs.has(x) || project.files.includes(x) || project.other.includes(x)) return x; const hits = project.files.filter((f) => f.endsWith(`/${x}`)); return hits.find((f) => ui.tabs.includes(f)) || hits.sort((a, b) => a.length - b.length)[0] || x; };
  /** The file as the editor sees it, from the disk when it is not open yet. null: it is not there. */
  async function load(p) {
    if (docs.has(p)) return docs.get(p);
    await editorLib(); let r; try { r = await api.get(`/api/repo/file?path=${encodeURIComponent(p)}`); } catch (e) { if (e.status !== 404) toast(e.message, 'err'); return null; }
    if (docs.has(p)) return docs.get(p); // asked for twice
    const d = { path: p, model: null, version: r.version, dirty: false, saving: null, problems: [], why: r.why || '' }; docs.set(p, d);
    if (r.binary) return d;
    M.editor.getModel(uriOf(p))?.dispose(); d.model = M.editor.createModel(r.text, LANG[extOf(p)] || 'plaintext', uriOf(p)); if (!r.text) d.model.setEOL(0);
    d.model.updateOptions({ tabSize: /^(python)$/.test(d.model.getLanguageId()) ? 4 : 2, insertSpaces: true }); d.model.detectIndentation(true, d.model.getLanguageId() === 'python' ? 4 : 2);
    d.save = later(() => save(d), 800); d.look = later(() => look(d), 350);
    d.model.onDidChangeContent(() => { if (d.quiet) return; d.dirty = true; draft(d); d.save(); d.look(); paintTabs(); });
    const kept = store(`forge.draft:${p}`); if (kept != null && kept !== d.model.getValue()) { d.model.setValue(kept); toast(`${nameOf(p)} has what you typed before the window closed`); } else if (kept != null) store(`forge.draft:${p}`, null);
    look(d);
    return d;
  }
  const draft = (d) => store(`forge.draft:${d.path}`, d.model.getValue()); // until the server has it, this computer keeps it
  const look = (d) => { if (d.model?.getLanguageId() === 'python') always.post('/api/lang/look', { path: d.path, text: d.model.getValue() }).catch((e) => { if (e.status === 501 && !look.told) { look.told = true; toast(e.message); } }); };
  function save(d, { force = false } = {}) {
    d.save.stop(); if (!d.model || (!d.dirty && !force)) return d.saving || Promise.resolve(true);
    d.saving = (d.saving || Promise.resolve()).then(async () => {
      if (!d.dirty && !force) return true;
      const text = d.model.getValue(); const mark = d.model.getAlternativeVersionId(); status('Saving'); d.busy = true;
      try {
        const r = await always.post('/api/repo/save', { path: d.path, text, version: d.version, keep: force }); d.version = r.version; d.clash = false;
        if (d.model.getAlternativeVersionId() === mark) { d.dirty = false; store(`forge.draft:${d.path}`, null); } else d.save();
        status('Saved'); paintTabs(); paintBar(); refreshSoon(); return true;
      } catch (e) {
        if (e.status === 409) { d.clash = true; paintBar(); status('Not saved'); } else { status('Kept on this computer. It is saved when Forge answers.'); setTimeout(() => { if (d.dirty && !d.clash) save(d); }, 4000); }
        return false;
      } finally { d.busy = false; d.wrote = Date.now(); }
    });
    return d.saving;
  }
  const saved = () => Promise.all([...docs.values()].filter((d) => d.dirty && !d.clash).map((d) => save(d)));
  let sayTimer = 0;
  const status = (t) => { const x = $('.wc-say'); if (!x) return; x.textContent = t; clearTimeout(sayTimer); if (t === 'Saved') sayTimer = setTimeout(() => { x.textContent = ''; }, 2500); };
  /** Something else wrote the file: show it, keep the undo history, and mark what is new. */
  async function reload(d, asked = false) {
    const r = await api.get(`/api/repo/file?path=${encodeURIComponent(d.path)}`).catch(() => null); if (!r || r.version === d.version || d.dirty) return;
    const before = d.model.getLinesContent(); d.quiet = true;
    d.model.pushStackElement(); d.model.pushEditOperations([], [{ range: d.model.getFullModelRange(), text: r.text }], () => null); d.model.pushStackElement(); d.quiet = false;
    d.version = r.version; d.dirty = false; d.clash = false; store(`forge.draft:${d.path}`, null); paintTabs(); paintBar(); look(d);
    const after = d.model.getLinesContent(); let a = 0; while (a < after.length && after[a] === before[a]) a++; let z = 0; while (z < after.length - a && z < before.length - a && after[after.length - 1 - z] === before[before.length - 1 - z]) z++;
    if (editor?.getModel() === d.model && after.length - z > a) { const m = editor.createDecorationsCollection([{ range: new M.Range(a + 1, 1, after.length - z, 1), options: { isWholeLine: true, className: 'wc-new-lines' } }]); setTimeout(() => m.clear(), 6000); }
    status(''); toast(asked ? `This is the other version of ${nameOf(d.path)}. Ctrl Z brings yours back.` : `${nameOf(d.path)} was changed outside the editor. You see the new version; Ctrl Z brings yours back.`);
  }
  every(async () => {
    const open = [...docs.values()].filter((d) => d.model); if (!open.length) return;
    const asked = Date.now(); const on = await api.get(`/api/repo/stamps?paths=${encodeURIComponent(open.map((d) => d.path).join('|'))}`).catch(() => null); if (!on) return;
    for (const d of open) { const v = on[d.path]; if (v === undefined || v === d.version || d.busy || d.wrote > asked) continue; // our own save is no news
       if (v === null) { if (!d.lost) { d.lost = true; paintTabs(); } } else { d.lost = false; if (d.dirty) { if (!d.clash) save(d); } else await reload(d); } }
  }, 2500);

  /** Open a file. line: go there. make: create it when it does not exist yet. */
  async function file(p, { line = 0, make = false, still = false } = {}) {
    try { await editorLib(); } catch (e) { $('.wc-empty').hidden = false; $('.wc-empty').innerHTML = `<p>${esc(e.message)}</p>`; return null; }
    const path = resolve(p); let d = await load(path); if (gone) return null;
    if (!d && !project.files.includes(path)) {
      if (!make) { toast(`${path} does not exist yet.`, '', { label: 'Create it', f: () => file(path, { make: true }) }); return null; }
      try { await api.post('/api/repo/new', { path }); } catch (e) { toast(e.message, 'err'); return null; }
      toast(`${nameOf(path)} is new and empty`, 'ok'); await refresh(); d = await load(path);
    }
    if (!d) { toast(`${path} is not there any more.`, 'err'); closeTab(path); return null; }
    if (!ui.tabs.includes(path)) ui.tabs.push(path);
    show(d); if (line) reveal(line); else if (!still) editor?.focus();
    return d;
  }
  function show(d) {
    if (editor?.getModel() && ui.active) ui.views[ui.active] = editor.saveViewState();
    endDiff(); ui.active = d.path; build(); clearMark();
    $('.wc-empty').hidden = !!d.model; $('.wc-empty').innerHTML = d.model ? '' : `<p>${esc(d.why)}</p>`; $('.wc-host').hidden = !d.model;
    if (d.model) { editor.setModel(d.model); const v = ui.views[d.path]; if (v) editor.restoreViewState(v); }
    for (let f = dirOf(d.path); f; f = dirOf(f)) ui.open[f] = true;
    paintTabs(); paintTree(); paintBar(); paintNote(); runnable(d); keep(); say();
  }
  const reveal = (line) => { const n = Math.min(editor.getModel()?.getLineCount() || 1, Math.max(1, line)); editor.setPosition({ lineNumber: n, column: editor.getModel().getLineFirstNonWhitespaceColumn(n) || 1 }); editor.revealLineInCenter(n); editor.focus(); };
  async function runnable(d) {
    const b = $('[data-runfile]'); b.hidden = true; if (!d.model || !/\.(py|m?js|ts|tsx)$/.test(d.path)) return;
    const r = await api.get(`/api/repo/run?path=${encodeURIComponent(d.path)}`).catch(() => null); if (ui.active !== d.path || !r?.cmd) return;
    b.hidden = false; b.title = `${r.cmd}${r.cwd ? `   (in ${r.cwd}/)` : ''}`; b.onclick = async () => { await saved(); run(r.cmd, { folder: r.cwd }); };
  }
  function build() {
    if (editor) return;
    editor = M.editor.create($('.wc-host'), { theme: 'forge', model: null, automaticLayout: true, fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 15, lineHeight: 24, minimap: { enabled: false }, scrollBeyondLastLine: false, fixedOverflowWidgets: true, editContext: false, padding: { top: 14, bottom: 14 }, renderLineHighlight: 'all', smoothScrolling: true, wordBasedSuggestions: 'currentDocument', guides: { indentation: true }, lineNumbersMinChars: 3, folding: true, glyphMargin: false, overviewRulerBorder: false, scrollbar: { verticalScrollbarSize: 10, horizontalScrollbarSize: 10 }, ariaLabel: 'Code editor', unicodeHighlight: { ambiguousCharacters: false } });
    document.fonts?.ready.then(() => M.editor.remeasureFonts());
    editor.addCommand(M.KeyMod.CtrlCmd | M.KeyCode.KeyS, () => { const d = docs.get(ui.active); if (d) save(d).then((ok) => ok && status('Saved')); });
    editor.onDidChangeCursorPosition(later(() => { paintNote(); say(); }, 120));
    const chosen = later(() => {
      const s = editor?.getSelection(); const text = s && editor.getModel()?.getValueInRange(s) || ''; regard(text.trim().length > 1 ? text : ''); say();
      if (!byMouse || text.trim().length < 2) return; byMouse = false;
      const at = editor.getScrolledVisiblePosition(s.getStartPosition()); const end = editor.getScrolledVisiblePosition(s.getEndPosition()); const host = editor.getDomNode().getBoundingClientRect(); const model = editor.getModel();
      const top = host.top + Math.max(0, at?.top ?? 0); const bottom = host.top + Math.min(host.height, (end?.top ?? 0) + 24);
      offer({ text, rect: new DOMRect(host.left + Math.min(at?.left ?? 60, end?.left ?? 60), top, 60, Math.max(24, bottom - top)), edge: host.left, range: null, data: { quote: text, before: model.getValueInRange(new M.Range(Math.max(1, s.startLineNumber - 6), 1, s.startLineNumber, s.startColumn)), after: model.getValueInRange(new M.Range(s.endLineNumber, s.endColumn, Math.min(model.getLineCount(), s.endLineNumber + 6), 200)), title: ui.active, code: { python: 'python', typescript: 'typescript', javascript: 'javascript', json: 'json', css: 'css', html: 'html', sql: 'sql', shell: 'bash' }[model.getLanguageId()] || 'text' } });
    }, 260);
    let byMouse = false; editor.onMouseUp(() => { byMouse = true; chosen(); }); editor.onDidChangeCursorSelection(chosen);
  }

  // ---------------- tabs and the tree ----------------
  function paintTabs() {
    const box = $('.wc-list'); const twice = new Set(ui.tabs.map(nameOf).filter((x, i, a) => a.indexOf(x) !== i));
    box.innerHTML = ui.tabs.map((p) => { const d = docs.get(p); return `<span class="wc-tab ${p === ui.active ? 'on' : ''} ${d?.lost ? 'lost' : ''}"><button type="button" role="tab" aria-selected="${p === ui.active}" data-o="${esc(p)}" title="${esc(p)}">${esc(nameOf(p))}${twice.has(nameOf(p)) ? `<small>${esc(nameOf(dirOf(p)))}</small>` : ''}</button><button type="button" class="x ${d?.dirty ? 'dirty' : ''}" data-c="${esc(p)}" aria-label="Close ${esc(nameOf(p))}">${d?.dirty ? '\u25cf' : '\u2715'}</button></span>`; }).join('');
    box.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => file(b.dataset.o); b.onauxclick = (e) => { if (e.button === 1) closeTab(b.dataset.o); }; });
    box.querySelectorAll('[data-c]').forEach((b) => { b.onclick = () => closeTab(b.dataset.c); });
    const on = box.querySelector('.on'); if (on) { const l = on.offsetLeft - box.offsetLeft; if (l < box.scrollLeft || l + on.offsetWidth > box.scrollLeft + box.clientWidth) box.scrollLeft = l - 20; }
  }
  async function closeTab(p) {
    const d = docs.get(p); if (d?.dirty && !(await save(d)) && !d.lost) { toast(`${nameOf(p)} is not saved yet, so it stays open.`, 'err'); return; }
    const i = ui.tabs.indexOf(p); ui.tabs = ui.tabs.filter((x) => x !== p); delete ui.views[p];
    if (ui.active === p) { ui.active = null; editor?.setModel(null); const next = ui.tabs[Math.min(i, ui.tabs.length - 1)]; if (next) await file(next, { still: true }); else empty(); }
    if (d) { d.model?.dispose(); docs.delete(p); always.post('/api/lang/forget', { path: p }).catch(() => {}); }
    paintTabs(); paintTree(); keep(); say();
  }
  function empty() {
    $('.wc-host').hidden = true; $('.wc-bar').hidden = true; $('.wc-note').hidden = true; $('[data-runfile]').hidden = true; const e = $('.wc-empty'); e.hidden = false;
    e.innerHTML = project.missing ? `<h3>There is no project folder yet</h3><p>${esc(project.missing)}</p>` : !opened ? '<h3>Opening your project</h3>' : '<h3>Open a file to start</h3><p>Choose one on the left, or press the file button in a step. What you type is saved by itself, in the same folder VS Code uses.</p>';
  }
  function paintTree() {
    root.classList.toggle('no-tree', !ui.tree); $('[data-tree]').classList.toggle('on', ui.tree); const box = $('.wc-nodes'); const q = $('.wc-find').value.trim().toLowerCase();
    const row = (p, name, deep, where = '') => `<div class="wc-n ${p === ui.active ? 'on' : ''} ${project.changed[p] ? `st-${project.changed[p] === '!' ? 'x' : project.changed[p]}` : ''} ${project.other.includes(p) ? 'dim' : ''}" style="--d:${deep}"><button type="button" data-o="${esc(p)}" title="${esc(p)}">${esc(name)}${where ? `<small>${esc(where)}</small>` : ''}</button><span><button type="button" data-ren="${esc(p)}" title="Rename or move" aria-label="Rename ${esc(name)}">${ICONS.build}</button><button type="button" data-del="${esc(p)}" title="Remove" aria-label="Remove ${esc(name)}">\u2715</button></span></div>`;
    if (q) { const hits = [...project.files, ...project.other.filter((f) => !f.endsWith('/'))].filter((f) => f.toLowerCase().includes(q)).sort((a, b) => nameOf(a).toLowerCase().indexOf(q) - nameOf(b).toLowerCase().indexOf(q) || a.length - b.length).slice(0, 40); box.innerHTML = `${hits.map((p) => row(p, nameOf(p), 0, dirOf(p))).join('') || '<p class="tiny muted">No file has that name.</p>'}<div class="wc-hits"></div>`; } else {
      const top = { dirs: new Map(), files: [] };
      for (const f of [...project.files, ...project.other.filter((x) => !x.endsWith('/'))]) { const parts = f.split('/'); let at = top; for (const d of parts.slice(0, -1)) { if (!at.dirs.has(d)) at.dirs.set(d, { dirs: new Map(), files: [] }); at = at.dirs.get(d); } at.files.push(f); }
      const draw = (x, path, deep) => [...[...x.dirs].sort(([a], [b]) => a.localeCompare(b)).map(([name, y]) => { const p = path ? `${path}/${name}` : name; const on = ui.open[p] ?? deep === 0; const ch = Object.keys(project.changed).some((c) => c.startsWith(`${p}/`)); return `<div class="wc-n dir ${on ? 'open' : ''} ${ch ? 'st-M' : ''}" style="--d:${deep}"><button type="button" data-dir="${esc(p)}" aria-expanded="${on}">${esc(name)}</button></div>${on ? draw(y, p, deep + 1) : ''}`; }), ...x.files.sort((a, b) => nameOf(a).localeCompare(nameOf(b))).map((f) => row(f, nameOf(f), deep))].join('');
      box.innerHTML = draw(top, '', 0) || `<p class="tiny muted">${project.reading ? 'Reading your project.' : 'The project is empty.'}</p>`;
    }
    box.querySelectorAll('[data-o]').forEach((b) => { b.onclick = () => { file(b.dataset.o); if (innerWidth < 1100) { ui.tree = false; paintTree(); } }; });
    box.querySelectorAll('[data-dir]').forEach((b) => { b.onclick = () => { const p = b.dataset.dir; ui.open[p] = b.getAttribute('aria-expanded') !== 'true'; paintTree(); keep(); }; });
    box.querySelectorAll('[data-ren]').forEach((b) => { b.onclick = () => name(b.closest('.wc-n'), b.dataset.ren, async (to) => { if (to === b.dataset.ren) return; await saved(); const r = await api.post('/api/repo/move', { from: b.dataset.ren, to }); const was = ui.tabs.includes(r.from); if (was) { ui.tabs = ui.tabs.map((x) => (x === r.from ? r.path : x)); const d = docs.get(r.from); d?.model?.dispose(); docs.delete(r.from); } await refresh(); if (ui.active === r.from) { ui.active = null; await file(r.path); } else paintTabs(); }); });
    box.querySelectorAll('[data-del]').forEach((b) => { b.onclick = async () => { const p = b.dataset.del; try { await saved(); const r = await api.post('/api/repo/remove', { path: p }); store(`forge.draft:${p}`, null); const d = docs.get(p); if (d) d.dirty = false; if (ui.tabs.includes(p)) await closeTab(p); await refresh(); toast(`${nameOf(p)} is removed`, '', undo(r.undo, p)); } catch (e) { toast(e.message, 'err'); } }; });
  }
  const undo = (id, p) => ({ label: 'Undo', f: async () => { try { await api.post('/api/repo/restore', { undo: id }); await refresh(); const d = docs.get(p); if (d && !d.dirty) await reload(d); else file(p); } catch (e) { toast(e.message, 'err'); } } });
  /** A small field in the tree for a path. */
  function name(before, value, done) {
    const f = document.createElement('form'); f.className = 'wc-name'; f.innerHTML = `<input value="${esc(value)}" aria-label="Path in the project" autocomplete="off" spellcheck="false">`;
    if (before) before.replaceWith(f); else $('.wc-nodes').prepend(f); const i = f.firstChild; i.focus(); const dot = value.lastIndexOf('.'); i.setSelectionRange(value.lastIndexOf('/') + 1, dot > value.lastIndexOf('/') ? dot : value.length);
    let over = false; const end = () => { if (!over) { over = true; paintTree(); } };
    f.onsubmit = async (e) => { e.preventDefault(); const v = i.value.trim(); if (!v || v.endsWith('/')) { end(); return; } over = true; try { await done(v); } catch (x) { toast(x.message, 'err'); } paintTree(); };
    i.onkeydown = (e) => { if (e.key === 'Escape') { e.stopPropagation(); end(); } }; i.onblur = () => setTimeout(end, 120);
  }
  root.querySelectorAll('[data-new]').forEach((b) => { b.onclick = () => { const at = ui.active ? dirOf(ui.active) : ''; $('.wc-find').value = ''; name(null, at ? `${at}/` : '', async (p) => { if (b.dataset.new === 'file') { await file(p, { make: true }); return; } await api.post('/api/repo/new', { path: p, folder: true }); toast(`The folder ${p} is there. It shows up here with its first file.`, 'ok'); }); }; });
  const words = later(async () => {
    const q = $('.wc-find').value.trim(); if (q.length < 2) return; const r = await api.get(`/api/repo/search?q=${encodeURIComponent(q)}`).catch(() => ({ hits: [] })); const box = $('.wc-hits'); if (!box || $('.wc-find').value.trim() !== q || !r.hits.length) return;
    box.innerHTML = `<b>In the files</b>${r.hits.slice(0, 60).map((h, i) => `<button type="button" data-i="${i}"><code>${esc(h.text)}</code><small>${esc(nameOf(h.file))}, line ${h.line}</small></button>`).join('')}`;
    box.querySelectorAll('button').forEach((b) => { b.onclick = () => { const h = r.hits[b.dataset.i]; file(h.file, { line: h.line }); }; });
  }, 300);
  $('.wc-find').oninput = () => { paintTree(); words(); };
  $('.wc-find').onkeydown = (e) => { if (e.key === 'Enter') { e.preventDefault(); const first = $('.wc-nodes [data-o]')?.dataset.o; if (first) { e.target.value = ''; file(first); } } if (e.key === 'Escape') { e.stopPropagation(); e.target.value = ''; paintTree(); editor?.focus(); } };
  $('[data-tree]').onclick = () => { ui.tree = !ui.tree; paintTree(); keep(); };
  async function refresh() {
    try { const x = await api.get('/api/repo'); const key = JSON.stringify(x); if (key === refresh.was) return; refresh.was = key; project = { missing: '', ...x }; } catch (e) { if (e.status !== 404) return; project = { files: [], other: [], changed: {}, name: '', missing: e.message }; }
    if (!root.querySelector('.wc-name')) paintTree(); const k = Object.keys(project.changed).length; $('[data-tab="git"]').innerHTML = `Git${k ? ` <i>${k}</i>` : ''}`; if (!ui.active) empty(); lineUp?.();
  }
  const refreshSoon = later(refresh, 700); every(refresh, 8000);

  // ---------------- what stands above and below the code ----------------
  function paintBar() {
    const b = $('.wc-bar'); const d = docs.get(ui.active);
    if (diffing) { b.hidden = false; b.innerHTML = `<span>What changed in <b>${esc(nameOf(diffing))}</b> since the last commit</span><button type="button" class="btn sm" data-a>Back to the file</button>`; b.querySelector('[data-a]').onclick = () => { const p = diffing; endDiff(); file(p); }; return; }
    b.hidden = !d?.clash; if (b.hidden) return;
    b.innerHTML = `<span><b>${esc(nameOf(d.path))}</b> was changed somewhere else while you were typing here.</span><button type="button" class="btn sm" data-a>Keep mine</button><button type="button" class="btn sm" data-b>Take the other one</button>`;
    b.querySelector('[data-a]').onclick = () => save(d, { force: true }); b.querySelector('[data-b]').onclick = () => { d.dirty = false; d.clash = false; reload(d, true); };
  }
  const worst = (d) => [...(d?.problems || [])].filter((p) => p.level !== 'hint').sort((a, b) => (a.level === 'error' ? 0 : 1) - (b.level === 'error' ? 0 : 1) || a.line - b.line);
  function paintNote() {
    const d = docs.get(ui.active); const all = worst(d); const box = $('.wc-note'); box.hidden = !all.length; if (!all.length) return;
    const line = editor?.getPosition()?.lineNumber; const p = all.find((x) => line >= x.line && line <= x.toLine) || all[0]; const text = p.text.split('\n')[0];
    box.className = `wc-note ${p.level}`; box.innerHTML = `<button type="button" class="at" title="Go there">Line ${p.line}</button><span title="${esc(p.text)}">${esc(text)}</span>${all.length > 1 ? `<small>${count(all.length, 'place')} in this file</small>` : ''}<button type="button" class="btn sm" data-x>Explain it</button>`;
    box.querySelector('.at').onclick = () => reveal(p.line);
    box.querySelector('[data-x]').onclick = () => ask(`The editor underlines line ${p.line} of ${ui.active}: "${p.text.slice(0, 500)}". Explain in simple words what it means and why it happens here. Then give me a hint how to fix it, not the finished line.`, 'Explain this mistake');
  }
  const onProblems = ({ detail: e }) => {
    const d = docs.get(e.path); if (!d?.model) return; d.problems = e.problems;
    M.editor.setModelMarkers(d.model, 'python', e.problems.map((p) => ({ startLineNumber: p.line, startColumn: p.col, endLineNumber: p.toLine, endColumn: p.toCol, message: p.text, severity: { error: 8, warning: 4, info: 2, hint: 1 }[p.level] || 8, tags: p.level === 'hint' ? [1] : [] })));
    if (d.path === ui.active) { paintNote(); say(); }
  };
  document.addEventListener('forge-problems', onProblems);

  let marks = null; let bubble = null; let room = null;
  function clearMark() { marks?.clear(); marks = null; if (bubble) { editor.removeContentWidget(bubble); bubble = null; } if (room) { const id = room; room = null; editor.changeViewZones((z) => z.removeZone(id)); } }
  /** The Mentor points at lines: they are marked, with a sentence under them. */
  async function point({ file: p, line, to = line, text = '' }) {
    const d = await file(p, { line: line || 0, still: true }); if (!d?.model || !line) return;
    clearMark(); const last = Math.min(d.model.getLineCount(), to || line);
    marks = editor.createDecorationsCollection([{ range: new M.Range(line, 1, last, 1), options: { isWholeLine: true, className: 'wc-mark', linesDecorationsClassName: 'wc-mark-l' } }]);
    if (!text) { setTimeout(clearMark, 9000); return; }
    const el = document.createElement('div'); el.className = 'wc-says'; el.innerHTML = `<div><div class="md">${md(text)}</div><button type="button" aria-label="Close">\u2715</button></div>`; el.querySelector('button').onclick = clearMark;
    bubble = { getId: () => 'forge.mentor', getDomNode: () => el, getPosition: () => ({ position: { lineNumber: last, column: 1 }, preference: [M.editor.ContentWidgetPositionPreference.BELOW, M.editor.ContentWidgetPositionPreference.ABOVE] }) };
    editor.addContentWidget(bubble); requestAnimationFrame(() => { if (bubble?.getDomNode() === el) editor.changeViewZones((z) => { room = z.addZone({ afterLineNumber: last, heightInPx: el.offsetHeight + 12, domNode: document.createElement('div') }); }); }); // the lines below make room, so nothing is covered
  }
  function insert(text) {
    const d = docs.get(ui.active); if (!d?.model || !editor) { toast('Open a file first. The code goes below the line you are on.'); return; }
    // always whole lines: in place of an empty line, otherwise below the line of the cursor. Nothing you wrote is cut or replaced.
    endDiff(); const n = editor.getSelection().getEndPosition().lineNumber; const line = d.model.getLineContent(n); const empty = !line.trim(); const unit = d.model.getOptions().indentSize;
    let lead = line.match(/^\s*/)[0]; if (!empty && /:\s*(#.*)?$/.test(line) && d.model.getLanguageId() === 'python') lead += ' '.repeat(unit);
    const rows = text.replace(/\s+$/, '').split('\n'); const cut = Math.min(...rows.filter((l) => l.trim()).map((l) => l.match(/^\s*/)[0].length), 99); const body = rows.map((l) => (l.trim() ? lead + l.slice(cut) : '')).join('\n'); const from = empty ? n : n + 1; const end = d.model.getLineMaxColumn(n);
    editor.pushUndoStop(); editor.executeEdits('forge', [{ range: new M.Range(n, empty ? 1 : end, n, end), text: empty ? body : `\n${body}`, forceMoveMarkers: true }]); editor.pushUndoStop(); editor.revealLineInCenterIfOutsideViewport(from); editor.focus();
    const m = editor.createDecorationsCollection([{ range: new M.Range(from, 1, from + body.split('\n').length - 1, 1), options: { isWholeLine: true, className: 'wc-new-lines' } }]); setTimeout(() => m.clear(), 3500);
    toast(`Put into ${nameOf(d.path)}. Ctrl Z takes it out again.`, 'ok');
  }
  async function showDiff(p) {
    const d = await file(p, { still: true }); if (!d?.model) return; const r = await api.get(`/api/repo/file?head=1&path=${encodeURIComponent(d.path)}`).catch((e) => { toast(e.message, 'err'); return null; }); if (!r) return;
    diffing = d.path; $('.wc-host').hidden = true; const host = $('.wc-host.two'); host.hidden = false;
    diff ||= M.editor.createDiffEditor(host, { theme: 'forge', automaticLayout: true, fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 14, lineHeight: 22, minimap: { enabled: false }, scrollBeyondLastLine: false, renderSideBySide: host.clientWidth > 860, editContext: false, originalEditable: false, renderOverviewRuler: false });
    diff.getModel()?.original.dispose(); diff.setModel({ original: M.editor.createModel(r.text, d.model.getLanguageId()), modified: d.model }); paintBar();
  }
  function endDiff() { if (!diffing) return; diffing = null; const o = diff.getModel()?.original; diff.setModel(null); o?.dispose(); $('.wc-host.two').hidden = true; $('.wc-host').hidden = false; paintBar(); }
  async function discard(p) { await saved(); try { const r = await api.post('/api/repo/discard', { path: p }); const d = docs.get(p); await refresh(); if (d) { if (project.files.includes(p)) await reload(d); else await closeTab(p); } toast(`${nameOf(p)} is as in the last commit`, '', r.undo ? undo(r.undo, p) : null); } catch (e) { toast(e.message, 'err'); } }

  // ---------------- the terminal ----------------
  let lib = null; const terms = []; let shells = []; let term = null; // { id, name, shell, x, fit, el, es }
  const xterm = async () => {
    if (lib) return lib;
    if (!document.querySelector('link[href="/vendor/xterm.css"]')) { const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = '/vendor/xterm.css'; document.head.append(l); }
    const [a, b] = await Promise.all([import('/vendor/xterm.js'), import('/vendor/xterm-fit.js')]); lib = { Terminal: a.Terminal, FitAddon: b.FitAddon }; return lib;
  };
  const colours = () => { const dark = document.documentElement.dataset.theme === 'dark'; return { background: token('--marble'), foreground: token('--ink'), cursor: '#a87c22', cursorAccent: token('--card'), selectionBackground: '#dfb95580', black: dark ? '#4a4435' : '#1a160d', red: dark ? '#e58a66' : '#a33a14', green: dark ? '#8fce9f' : '#2f6246', yellow: dark ? '#e3c069' : '#7f5b0f', blue: dark ? '#8fb7e8' : '#1f4f8a', magenta: dark ? '#cf9cc4' : '#7a3b6a', cyan: dark ? '#86c9d2' : '#1f5a63', white: dark ? '#d8d0bd' : '#62594a', brightBlack: dark ? '#9a917d' : '#6f6551', brightRed: dark ? '#f0a184' : '#b5451c', brightGreen: dark ? '#a8debb' : '#2c7048', brightYellow: dark ? '#f0d48a' : '#8a5f05', brightBlue: dark ? '#abcaf0' : '#235ea3', brightMagenta: dark ? '#deb4d5' : '#8a4478', brightCyan: dark ? '#a1dbe3' : '#25707b', brightWhite: dark ? '#f6efdf' : '#3d3627' }; };
  const size = () => ({ cols: term?.x.cols, rows: term?.x.rows });
  const post = (t, b) => { t.line = (t.line || Promise.resolve()).then(() => always.post(`/api/terminal/${t.id}`, b)).catch((e) => { if (e.status === 404 || e.status === 410) ended(t); }); return t.line; };
  function ended(t) { if (t.over) return; t.over = true; t.es?.close(); t.x.write('\r\n\x1b[2mThis terminal has ended.\x1b[0m\r\n'); paintTerms(); }
  async function attach(x) {
    const { Terminal, FitAddon } = await xterm(); const t = { ...x, el: document.createElement('div'), x: new Terminal({ fontFamily: '"JetBrains Mono", Consolas, monospace', fontSize: 14, lineHeight: 1.25, cursorBlink: true, scrollback: 5000, theme: colours(), minimumContrastRatio: 4.5, windowsPty: /Windows/.test(navigator.userAgent) ? { backend: 'conpty', buildNumber: 22621 } : undefined }), fit: new FitAddon() };
    t.el.className = 'wc-t'; $('.wc-term').append(t.el); t.x.loadAddon(t.fit); t.x.open(t.el); terms.push(t);
    t.x.onData((d) => { if (!t.replay && !t.over) post(t, { data: d }); }); t.x.onResize((s) => { if (!t.over) post(t, s); });
    t.x.attachCustomKeyEventHandler((e) => {
      const c = (e.ctrlKey || e.metaKey) && !e.altKey ? e.key.toLowerCase() : '';
      if (c === 'c' && t.x.hasSelection()) { if (e.type === 'keydown') { navigator.clipboard.writeText(t.x.getSelection()); t.x.clearSelection(); } return false; }
      return !['v', 'k', 'j', '`'].includes(c); // paste is the browser's, Ctrl K the Mentor's
    });
    return t;
  }
  function listen(t) {
    for (const o of terms) if (o !== t) { o.es?.close(); o.es = null; } if (t.es || t.over) return; // only the one on screen listens: a browser has six lines to Forge
    const es = t.es = new EventSource(`/api/terminal/${t.id}/stream`);
    es.onmessage = (m) => { const e = JSON.parse(m.data); if (e.all !== undefined) { t.replay = true; t.x.reset(); t.x.write(e.all, () => { t.replay = false; }); } else if (e.d) t.x.write(e.d); else if (e.over !== undefined) ended(t); };
    es.onerror = () => { if (es.readyState === EventSource.CLOSED) ended(t); };
  }
  function pick(t) { term = t; for (const o of terms) o.el.hidden = o !== t; paintTerms(); listen(t); fit(); }
  const fit = () => { if (term && !term.el.hidden && term.el.clientWidth > 40 && term.el.clientHeight > 30) try { term.fit.fit(); } catch { /* not drawn yet */ } };
  function paintTerms() {
    const box = $('.wc-terms'); if (!box) return; const many = terms.length > 1;
    box.innerHTML = ui.tab !== 'terminal' ? '' : `${terms.map((t, i) => `<span class="${t === term ? 'on' : ''}"><button type="button" data-t="${i}">${esc(t.name)}${many ? ` ${i + 1}` : ''}</button><button type="button" class="x" data-k="${i}" aria-label="End terminal ${i + 1}" title="End this terminal">\u2715</button></span>`).join('')}${shells.map((s) => `<button type="button" class="plus" data-s="${s.id}" title="New terminal: ${esc(s.name)}">+ ${esc(s.name)}</button>`).join('')}`;
    box.querySelectorAll('[data-t]').forEach((b) => { b.onclick = () => { pick(terms[b.dataset.t]); term.x.focus(); }; });
    box.querySelectorAll('[data-k]').forEach((b) => { b.onclick = async () => { const t = terms[b.dataset.k]; t.es?.close(); terms.splice(b.dataset.k, 1); t.x.dispose(); t.el.remove(); await always.post(`/api/terminal/${t.id}`, { close: true }).catch(() => {}); if (term === t) { term = null; if (terms.length) pick(terms[0]); else paintTerms(); } else paintTerms(); }; });
    box.querySelectorAll('[data-s]').forEach((b) => { b.onclick = () => start(b.dataset.s).then((t) => t?.x.focus()); });
  }
  async function start(shell) {
    try { const box = $('.wc-term'); const t = await attach(await always.post('/api/terminal', { shell, cols: Math.max(40, Math.floor((box.clientWidth - 20) / 8.4)), rows: Math.max(6, Math.floor((box.clientHeight - 12) / 17.5)) })); pick(t); return t; } catch (e) { $('.wc-term').dataset.why = e.message; toast(e.message, 'err'); return null; }
  }
  let begun = null;
  /** The terminals that are still running from before, or a new one. */
  const begin = () => { begun ||= (async () => { const x = await always.get('/api/terminal').catch(() => null); if (gone || !x) { begun = null; return; } shells = x.shells; for (const t of x.terminals.filter((y) => !y.over)) await attach(t); if (terms.length) pick(terms[0]); else await start(); })(); return begun; };
  async function run(command, { folder = '', shell = '' } = {}) {
    panel('terminal'); await begin(); await saved();
    const want = shell && shells.some((s) => s.id === shell) ? shell : ''; let t = term && !term.over && (!want || term.shell === want) ? term : terms.find((x) => !x.over && (!want || x.shell === want));
    if (!t) t = await start(want); if (!t) return; if (t !== term) pick(t);
    try { await always.post(`/api/terminal/${t.id}`, { run: command, cwd: folder }); t.x.focus(); t.x.scrollToBottom(); } catch (e) { toast(e.message, 'err'); }
  }
  const tail = (k = 24) => { if (!term || ui.fold) return ''; const b = term.x.buffer.active; const out = []; for (let i = b.baseY + b.cursorY; i >= 0 && out.length < k; i--) out.unshift(b.getLine(i)?.translateToString(true) || ''); return out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(-1200); };

  // ---------------- the lower part ----------------
  function panel(tab, { fold = false } = {}) {
    ui.tab = tab; ui.fold = fold; root.classList.toggle('fold', fold);
    root.querySelectorAll('[data-tab]').forEach((b) => { b.classList.toggle('on', !fold && b.dataset.tab === tab); b.setAttribute('aria-pressed', String(!fold && b.dataset.tab === tab)); }); root.querySelectorAll('[data-p]').forEach((x) => { x.hidden = x.dataset.p !== tab; });
    if (tab === 'terminal' && !fold) begin().then(fit); paintTerms(); keep();
  }
  root.querySelectorAll('[data-tab]').forEach((b) => { b.onclick = () => { panel(b.dataset.tab); if (b.dataset.tab === 'terminal') term?.x.focus(); if (b.dataset.tab === 'git') document.dispatchEvent(new CustomEvent('forge-git')); }; });
  $('[data-fold]').onclick = () => panel(ui.tab, { fold: !ui.fold });
  const grip = $('.wc-grip'); const high = (h) => root.style.setProperty('--ph', `${Math.round(Math.max(96, Math.min(root.clientHeight - 200, h)))}px`);
  if (store('forge.ws.h')) requestAnimationFrame(() => high(Number(store('forge.ws.h'))));
  grip.onpointerdown = (e) => { e.preventDefault(); grip.setPointerCapture(e.pointerId); if (ui.fold) panel(ui.tab); const b = root.getBoundingClientRect().bottom; grip.onpointermove = (m) => high(b - m.clientY); grip.onpointerup = () => { grip.onpointermove = grip.onpointerup = null; store('forge.ws.h', String($('.wc-panel').offsetHeight)); fit(); }; };
  const ro = new ResizeObserver(later(fit, 80)); ro.observe($('.wc-body'));
  const theme = () => setTimeout(() => terms.forEach((t) => { t.x.options.theme = colours(); }), 40); document.addEventListener('forge-theme', theme);
  const keys = (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || root.closest('[hidden]')) return; const k = e.key.toLowerCase();
    if (k === 's' && !e.shiftKey) { e.preventDefault(); saved().then(() => status('Saved')); } else if (k === 'p' && !e.shiftKey) { e.preventDefault(); ui.tree = true; paintTree(); $('.wc-find').focus(); $('.wc-find').select(); } else if (k === 'f' && e.shiftKey) { e.preventDefault(); ui.tree = true; paintTree(); $('.wc-find').focus(); } else if (k === '`') { e.preventDefault(); if (!ui.fold && ui.tab === 'terminal' && $('.wc-term').contains(document.activeElement)) { panel('terminal', { fold: true }); editor?.focus(); } else { panel('terminal'); begin().then(() => term?.x.focus()); } }
  };
  document.addEventListener('keydown', keys, true);
  const leave = () => { for (const d of docs.values()) if (d.dirty) draft(d); }; addEventListener('pagehide', leave);
  onLeave(() => {
    gone = true; if (editor?.getModel() && ui.active) ui.views[ui.active] = editor.saveViewState(); keep(); ro.disconnect(); if (now === me) now = null;
    for (const [t, f] of [['forge-problems', onProblems], ['forge-theme', theme]]) document.removeEventListener(t, f); document.removeEventListener('keydown', keys, true); removeEventListener('pagehide', leave);
    for (const t of terms) { t.es?.close(); t.x.dispose(); } const all = [...docs.values()];
    Promise.all(all.map((d) => (d.dirty && !d.clash ? save(d) : null))).finally(() => { diff?.dispose(); editor?.dispose(); all.forEach((d) => d.model?.dispose()); });
  });

  paintTree(); empty();
  /** Starts when the code is really shown: the editor and the terminal are only loaded then. */
  let started = null;
  const begins = (first) => { started ||= (async () => {
    await refresh(); panel(ui.tab, { fold: ui.fold }); ui.tabs = ui.tabs.filter((p) => project.files.includes(p) || project.other.includes(p)); paintTabs();
    const want = first && resolve(first); const open = want && project.files.includes(want) && !ui.active ? want : ui.active && ui.tabs.includes(ui.active) ? ui.active : want && project.files.includes(want) ? want : ui.tabs[0];
    ui.active = null; if (open) await file(open, { still: true }).catch((e) => toast(e.message, 'err')); opened = true; if (!ui.active) empty();
  })(); return started; };
  const me = now = {
    file, load, insert, run, saved, panel, point, diff: showDiff, discard, knows, refresh, begin: begins, resolve,
    slot: (name2) => root.querySelector(`[data-p="${name2}"]`), fit, active: () => ui.active,
    focus: () => editor?.focus(),
    /** What the Mentor is told about the editor. Never the content of a file: it reads that from the project itself. */
    context() { const d = docs.get(ui.active); const at = editor?.getPosition()?.lineNumber || 0; return { file: ui.active || '', line: d?.model ? at : 0, at: d?.model && !/(^|\/)\.env/.test(ui.active) ? d.model.getLineContent(Math.min(at || 1, d.model.getLineCount())).trim().slice(0, 160) : '', problems: worst(d).slice(0, 5).map((p) => ({ line: p.line, text: p.text.slice(0, 240) })), terminal: tail() }; },
  };
  return me;
}
