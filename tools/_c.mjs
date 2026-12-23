import puppeteer from 'puppeteer-core';
for (const run of ['cold', 'warm']) {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true, userDataDir: 'C:/Users/you/AppData/Local/Temp/claude/s/003267325845/scratchpad/prof-earth', args: ['--enable-gpu', '--use-angle=d3d11'], defaultViewport: { width: 1440, height: 900 } });
  const p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => m.type() === 'error' && console.log('console', m.text()));
  await p.evaluateOnNewDocument(() => { localStorage.setItem('forge.tour.seen', '1'); sessionStorage.setItem('forge.tour', '99'); });
  await p.goto('http://127.0.0.1:8770/', { waitUntil: 'domcontentloaded' });
  const ms = await p.evaluate(() => new Promise((res) => { const t = setInterval(() => { if (document.querySelector('.earth.on')) { clearInterval(t); res(Math.round(performance.now())); } else if (performance.now() > 25000) { clearInterval(t); res('never: ' + document.querySelector('.world')?.className + ' ' + !!document.querySelector('.earth')); } }, 30); }));
  console.log(run, 'planet visible after', ms, 'ms;', await p.evaluate(() => { const c = document.createElement('canvas').getContext('webgl'); const e = c.getExtension('WEBGL_debug_renderer_info'); return c.getParameter(e.UNMASKED_RENDERER_WEBGL); }));
  if (run === 'warm') { await new Promise((r) => setTimeout(r, 1800)); await p.screenshot({ path: 'C:/Users/you/AppData/Local/Temp/claude/s/003267325845/scratchpad/ui/j1.png' }); }
  await b.close();
}
