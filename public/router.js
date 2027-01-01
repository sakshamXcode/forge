// One window for every page. Moving to another page fetches its HTML and swaps only <main>, the page's own <style> and its script;
// the menu, the Mentor bar and the planet are never rebuilt. It uses the browser's Navigation API, so links, go(), back and
// forward all arrive in one place. A browser without it, or anything that goes wrong here, loads the page the normal way.
const PAGES = new Set(['/', '/fuel', '/learn', '/build', '/assess', '/resume', '/interview', '/commits', '/notes', '/memory', '/plan', '/progress', '/codemap', '/settings', '/admin', '/howto']);

// ---------------- API ----------------
async function call(method, url, body, signal) {
  const r = await fetch(url, {
    method, signal,
    headers: method === 'GET' ? {} : { 'x-forge': '1', 'content-type': 'application/json' },
    body: method === 'GET' ? undefined : JSON.stringify(body || {}),
  });
  let data = null;
  try { data = await r.json(); } catch { data = null; }
  if (r.status === 423) { await (await import('/door.js')).door(); return call(method, url, body, signal); } // the day changed while this window was open: the Mentor asks first, then it goes on
  if (!r.ok) {
    const e = new Error(data?.error || `HTTP ${r.status}`);
    e.status = r.status;
    throw e;
  }
  return data;
}
/** For what lives as long as the window (Mentor, focus, fuel). Page scripts use the api from page(), which stops with the page. */
export const api = { get: (u, signal) => call('GET', u, undefined, signal), post: (u, b) => call('POST', u, b) };

// ---------------- a page and everything it started ----------------
function scope(id, url) {
  const end = new AbortController();
  const left = end.signal;
  /** Waits like the promise itself, but only while this page is on screen: once it is left, the code waiting here never continues. */
  const hold = (p) => new Promise((ok, no) => { p.then((v) => left.aborted || ok(v), (e) => left.aborted || no(e)); });
  const onLeave = (fn) => { if (left.aborted) fn(); else left.addEventListener('abort', fn, { once: true }); };
  return {
    id, query: url.searchParams, hold, onLeave,
    leave: () => end.abort(),
    api: { get: (u) => hold(api.get(u, left)), post: (u, b) => hold(api.post(u, b)) }, // a save still goes out after leaving; only its answer is dropped
    wait: (ms) => hold(new Promise((r) => setTimeout(r, ms))),
    /** setInterval that rests while the window is hidden and ends with the page. */
    every(fn, ms) { const t = setInterval(() => { if (!document.hidden) fn(); }, ms); onLeave(() => clearInterval(t)); return t; },
    /** addEventListener for window and document; listeners on the page's own elements need nothing special. */
    onPage: (target, type, fn, opts) => target.addEventListener(type, fn, { ...opts, signal: left }),
  };
}
let now = scope(0, new URL(location.href));
const GONE = scope(-1, new URL(location.href)); GONE.leave();
/** The page whose script asks. Scripts write page(); the router fills in the visit's number, so a script that starts late cannot take over the next page. */
export const scopeOf = (id = 0) => (id === now.id ? now : GONE);

// Forge can stay open for days: when its files changed since this window opened, the next page change is a full load.
let build = null;
export function outdated(state) { build ??= state?.build ?? null; return !!state?.build && state.build !== build; }

// ---------------- fetching a page ----------------
const shelf = new Map(); // HTML fetched when a link was pointed at, before the click
function fetched(path) {
  const hit = shelf.get(path);
  if (hit && performance.now() - hit.at < 20000) return hit.doc;
  const doc = (async () => {
    const r = await fetch(path);
    const d = new DOMParser().parseFromString(await r.text(), 'text/html');
    if (!r.ok || !d.querySelector('main')) throw new Error(`no page at ${path}`);
    await Promise.all([...d.head.querySelectorAll('script[src]:not([type]), link[rel=stylesheet]')].map(asset));
    return d;
  })();
  doc.catch(() => shelf.delete(path));
  shelf.set(path, { at: performance.now(), doc });
  return doc;
}
/** Shared files a page asks for that no page before it needed, such as highlight.js. */
function asset(x) {
  const key = x.localName === 'link' ? 'href' : 'src';
  if (document.head.querySelector(`${x.localName}[${key}="${x.getAttribute(key)}"]`)) return null;
  const el = document.createElement(x.localName);
  for (const a of x.attributes) el.setAttribute(a.name, a.value);
  return new Promise((ok, no) => { el.onload = ok; el.onerror = () => { el.remove(); no(new Error(`could not load ${x.getAttribute(key)}`)); }; document.head.append(el); });
}
for (const type of ['pointerover', 'focusin']) {
  document.addEventListener(type, (e) => {
    const a = e.target.closest?.('.has-shell a[href]:not([target])');
    if (a && a.origin === location.origin && PAGES.has(a.pathname)) fetched(a.pathname).catch(() => {});
  }, { passive: true });
}

// ---------------- showing it ----------------
let styles = [...document.head.querySelectorAll('style')];
const AsyncFunction = (async () => {}).constructor;
function swap(doc, id) {
  const old = document.querySelector('main');
  const main = document.importNode(doc.querySelector('main'), true);
  const fresh = [...doc.head.querySelectorAll('style')].map((x) => document.importNode(x, true));
  document.head.append(...fresh); styles.forEach((x) => x.remove()); styles = fresh;
  document.body.className = `${doc.body.className} has-shell`;
  document.title = doc.title;
  old.replaceWith(main);
  old.querySelectorAll('video, audio').forEach((m) => { m.pause(); m.removeAttribute('src'); m.replaceChildren(); m.load(); }); // or it keeps one of the browser's six connections
  // The browser keeps every module script, and through it the page's elements, for as long as the window lives. So the script runs as a
  // function, which can be forgotten: its imports become the same thing written as code.
  const code = doc.querySelector('body script[type=module]:not([src])').textContent
    .replace(/^\s*import\s*(\{[^}]*\})\s*from\s*('[^']+'|"[^"]+");?/gm, (_, names, from) => `const ${names.replace(/ as /g, ': ')} = await import(${from});`)
    .replace('page()', `page(${id})`);
  new AsyncFunction(code)().catch((e) => { if (now.id === id) reportError(e); }); // seen in the console like any other error
}
/** Content arrives in pieces: hold on to a place until everything around it is there, or the learner scrolls. */
function settle(scroll) {
  const done = new AbortController();
  const ro = new ResizeObserver(scroll);
  ro.observe(document.querySelector('main'));
  const stop = () => { ro.disconnect(); done.abort(); };
  for (const t of ['wheel', 'touchstart', 'pointerdown', 'keydown']) addEventListener(t, stop, { signal: done.signal, passive: true });
  setTimeout(stop, 2500); now.onLeave(stop);
}
const toHash = () => document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView({ behavior: 'instant' });
if (location.hash && document.querySelector('main')) settle(toHash);

async function visit(url, y) {
  now.leave();
  const id = now.id + 1; const me = now = scope(id, url);
  me.state = api.get('/api/state'); me.state.catch(() => {}); // renderNav reports it
  document.dispatchEvent(new CustomEvent('forge-page', { detail: url.pathname })); // the menu and the planet react to the click, not to the network
  try {
    const [doc, state] = await Promise.all([fetched(url.pathname), me.state.catch(() => null)]);
    if (now !== me) return; // clicked on before this one arrived
    if (outdated(state)) throw new Error('Forge changed on disk');
    swap(doc, id);
    scrollTo({ top: y || 0, behavior: 'instant' });
    if (y) settle(() => scrollTo({ top: y, behavior: 'instant' })); else if (url.hash && y == null) settle(toHash);
  } catch { if (now === me) location.reload(); }
}
const places = new Map(); // where each entry of the history was scrolled to
window.navigation?.addEventListener('navigate', (e) => {
  const url = new URL(e.destination.url); const back = e.navigationType === 'traverse';
  if (!e.canIntercept || e.hashChange || e.downloadRequest || e.formData || e.navigationType === 'reload') return;
  if (e.destination.sameDocument && !back) return; // a page tidying its own address with replaceState
  if (!PAGES.has(url.pathname) || !document.body.classList.contains('has-shell')) return;
  places.set(navigation.currentEntry.key, scrollY);
  const y = back ? places.get(e.destination.key) : e.info?.y;
  e.intercept({ scroll: 'manual', focusReset: 'manual', handler: () => visit(url, y) });
});

/** Go to another Forge page (hash-only moves stay on the page). Resolves once the new page has replaced the old one. */
export async function go(to) {
  const url = new URL(to, location.href);
  if (url.pathname === location.pathname && url.search === location.search) { if (url.hash !== location.hash) location.hash = url.hash; return; }
  if (window.navigation) await navigation.navigate(url.href).finished.catch(() => {}); else location.href = url.href;
}
/** Show the current page again with fresh data, at the same place. */
export async function again() {
  if (window.navigation) await navigation.navigate(location.href, { history: 'replace', info: { y: scrollY } }).finished.catch(() => {}); else location.reload();
}
/** Resolves to what find() returns as soon as it returns something, or null after a while. */
export async function appear(find, ms = 3600) {
  for (const end = performance.now() + ms; ;) {
    const x = find();
    if (x || performance.now() > end) return x || null;
    await new Promise((r) => setTimeout(r, 60));
  }
}
