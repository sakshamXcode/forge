// Forge theme: runs before first paint (classic script in <head>) so there is no dark/light flash.
// Choice is 'light' (default) | 'dark' | 'system' in localStorage; 'system' follows the OS setting live.
// Also sets data-enter so the page starts covered by the tile grid that app.js then dissolves (no flash).
(function () {
  var KEY = 'forge.theme';
  var mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: light)') : null;
  function pref() { try { return localStorage.getItem(KEY) || 'light'; } catch (e) { return 'light'; } }
  function resolved(p) { return p === 'light' || p === 'dark' ? p : (mq && mq.matches ? 'light' : 'dark'); }
  function apply() {
    var t = resolved(pref());
    document.documentElement.setAttribute('data-theme', t);
    var links = document.querySelectorAll('link[data-hljs], link[href="/vendor/hljs.css"], link[href="/vendor/hljs-light.css"]');
    for (var i = 0; i < links.length; i++) {
      links[i].setAttribute('data-hljs', '1');
      links[i].setAttribute('href', '/vendor/hljs.css'); // code blocks are black ink blocks in both themes
    }
    return t;
  }
  window.forgeTheme = {
    get: pref,
    current: function () { return resolved(pref()); },
    set: function (p) { try { localStorage.setItem(KEY, p); } catch (e) {} var t = apply(); document.dispatchEvent(new CustomEvent('forge-theme', { detail: t })); return t; },
    cycle: function () { var order = ['light', 'dark', 'system']; return this.set(order[(order.indexOf(pref()) + 1) % 3]); },
  };
  if (mq && mq.addEventListener) mq.addEventListener('change', function () { if (pref() === 'system') { apply(); document.dispatchEvent(new CustomEvent('forge-theme')); } });
  window.addEventListener('storage', function (e) { if (e.key === KEY) apply(); });
  apply();
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var quiet = false;
  try { quiet = !!sessionStorage.getItem('forge.quiet'); sessionStorage.removeItem('forge.quiet'); } catch (e) {} // a refresh after a change: no curtain
  if (!still && !quiet) document.documentElement.setAttribute('data-enter', '');
})();
