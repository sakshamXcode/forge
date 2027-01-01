// The planet behind every page: white marble land, liquid gold oceans, drawn live on the graphics card.
// It is made once per window. Every page has its own view, and the camera flies there when the page changes (router.js).
// where the planet sits: [x, y] = its centre as a share of the window, r = radius as a share of the window's larger side, for wide windows, laptops and small windows
const SIDE = [[1.00, 0.60, 0.26], [1.00, 0.60, 0.25], [0.98, 0.22, 0.24]]; // beside the content of the work pages
const PLACES = {
  '/': [[0.785, 0.56, 0.27], [0.80, 0.56, 0.25], [0.80, 0.54, 0.30]],
  '/plan': [[0.64, 0.53, 0.245], [0.72, 0.53, 0.235], [0.72, 0.56, 0.28]],
  '/codemap': [[0.95, 0.18, 0.13], [0.97, 0.16, 0.13], [1.4, 0.2, 0.1]],
  '/setup': [[0.94, 0.72, 0.30], [0.96, 0.72, 0.30], [1.0, 0.8, 0.34]],
};
const TILT = { '/': [18, 0], '/fuel': [30, 30], '/learn': [22, -20], '/build': [38, 55], '/assess': [-8, 20], '/resume': [34, 25], '/interview': [10, -75], '/commits': [48, 100], '/notes': [28, -100], '/memory': [34, -40], '/plan': [18, 0], '/progress': [6, -55], '/codemap': [45, -90], '/settings': [-24, 45], '/howto': [28, -110], '/setup': [15, 0] }; // lat, and the turn from home
const size = () => (innerWidth > 1700 ? 0 : innerWidth > 1240 ? 1 : 2);
const placeOf = (key) => { const [x, y, r] = (PLACES[key] || SIDE)[size()]; const [lat, lon] = TILT[key] || TILT['/learn']; return { x, y, r, lat, lon }; };
const TURN = 900; // seconds for one full turn
const HOME = -new Date().getTimezoneOffset() / 4; // the longitude of the learner's time zone faces them first
/** The planet as other modules see it: aim the camera, project a place onto the screen, be called on every frame. chart() hands it the stops of
 *  the journey; trip is how the route looks right now (see earth-gl.js), or null. With reduced motion
 *  nothing moves by itself: call redraw() after a change. */
export const planet = { view: null, aim: null, chart: null, trip: null, project: null, redraw: null, frame: new Set(), spin: { lon: 0, lat: 0 }, ready: false };
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const R = Math.PI / 180;

export function mountEarth() {
  let world = document.querySelector('.world');
  if (!world) { world = document.createElement('div'); world.className = 'world'; document.body.prepend(world); }
  const cv = document.createElement('canvas');
  cv.className = 'earth';
  world.prepend(cv);
  let key = ''; // the page whose view this is
  const viewOf = (path) => { key = path.replace('/admin', '/settings'); return { at: null, calm: key === '/' || key === '/plan' ? 0 : 0.12, ...placeOf(key) }; };
  let start = 0; // home faces the learner when Forge opens, and the turn carries on from page to page (0 = not turning yet)
  try { start = Number(sessionStorage.getItem('forge.earth')) || 0; } catch { /* private mode */ }
  const turned = () => (STILL || !start ? 0 : (((Date.now() - start) / 1000) % TURN) / TURN * 360);
  let epoch = 0; // when the live planet appeared; the slow sway counts from here
  let goal = viewOf(location.pathname); // {x, y, r, lat, calm} plus either lon (turning with the planet) or at (a fixed longitude to look at)
  const goalLon = (time) => (goal.at == null ? HOME + goal.lon - turned() : goal.at + (STILL || !epoch ? 0 : Math.sin((time - epoch) / 9000) * 2.2));
  let from = null; // after a full load the camera flies on from where it was
  try { const p = JSON.parse(sessionStorage.getItem('forge.cam') || 'null'); if (p && [p.x, p.y, p.r, p.lat, p.deg].every(Number.isFinite)) from = p; } catch { /* first page */ }
  let born = performance.now(); let FLY = STILL || !from ? 0 : 1700;
  const ease = (x) => 1 - (1 - x) ** 4;
  const now = {};
  let kept = false; // whether the opening still of this page is up to date
  /** Fly somewhere: planet.aim({x, y, r, lat, at}, milliseconds). What the learner turned by hand becomes part of the starting point.
   *  opening: this is how the page looks when it is opened, so the still should show it. */
  planet.aim = (v, ms = 1700, opening = false) => {
    goal = { ...goal, ...v }; kept = !opening;
    if (!Number.isFinite(now.r)) return; // nothing drawn yet: open there
    from = { ...now, lat: now.lat + planet.spin.lat, deg: now.deg + planet.spin.lon }; planet.spin.lat = planet.spin.lon = 0;
    born = performance.now(); FLY = STILL ? 0 : ms; redraw();
  };
  /** Fly to the view of a page. */
  planet.view = (path) => { planet.dragging = false; planet.aim(viewOf(path), 1700, true); };
  document.addEventListener('forge-page', (e) => planet.view(e.detail));
  const FULL = Math.min(devicePixelRatio || 1, 1.25); let scale = FULL; let slow = 0; let smooth = 0; let climbs = 0; let mx = 0; let my = 0; let px = 0; let py = 0; let last = 0; let raf = 0; let ready = false; let moved = 0;

  planet.redraw = () => { if (STILL) redraw(); };
  const isDark = () => document.documentElement.dataset.theme === 'dark';
  const pack = (cam, tilt, turn, calm, t, trip, sharp = scale) => ({ w: Math.round(innerWidth * sharp), h: Math.round(innerHeight * sharp), px: sharp, cam, rot: [tilt, turn], t, dark: isDark() ? 1 : 0, calm, trip });
  function draw(time) {
    const k = FLY ? ease(Math.min(1, (time - born) / FLY)) : 1;
    const g = goalLon(time);
    for (const f of ['x', 'y', 'r', 'lat', 'calm']) now[f] = from && k < 1 ? from[f] + (goal[f] - from[f]) * k : goal[f];
    now.deg = from && k < 1 ? g - (((g - from.deg) % 360 + 540) % 360 - 180) * (1 - k) : g; // the short way round
    px += (mx - px) * 0.05; py += (my - py) * 0.05; // the planet leans a little toward the pointer
    const c = { x: now.x + px * 0.012, y: now.y + py * 0.012, r: now.r };
    const tilt = (now.lat + planet.spin.lat + py * 3) * R; const turn = (now.deg + planet.spin.lon + px * 5) * R;
    const big = Math.max(innerWidth, innerHeight) * c.r; const cx = c.x * innerWidth; const cy = c.y * innerHeight;
    const cl = Math.cos(tilt); const sl = Math.sin(tilt); const co = Math.cos(turn); const so = Math.sin(turn);
    /** Planet point [x, y, z] (radius 1 = ground) to window pixels; front says whether it faces us. */
    planet.project = (q) => { const x = q[0] * co - q[2] * so; const z1 = q[2] * co + q[0] * so; const y = q[1] * cl - z1 * sl; const z = z1 * cl + q[1] * sl; return { x: cx + x * big, y: cy - y * big, front: z > 0 || x * x + y * y > 1, z }; };
    for (const f of planet.frame) f(time, planet.project, big);
    if (!ready) return;
    const msg = { frame: pack([c.x, c.y, c.r], tilt, turn, now.calm, STILL ? 10 : (time / 1000) % 3600, planet.trip) };
    if (!kept && k >= 1 && time - Math.max(epoch, born) > 2500 && !planet.dragging) { // the view has come to rest
      kept = true;
      const sign = [innerWidth, innerHeight, goal.x, goal.y, goal.r, goal.lat, goal.at ?? 'home', goal.calm, planet.trip?.[2]].join();
      if (stored()?.sign !== sign) Object.assign(msg, { sign, name: stillKey(), still: pack([goal.x, goal.y, goal.r], goal.lat * R, (goal.at ?? HOME + goal.lon) * R, goal.calm, 0, planet.trip && [1, planet.trip[2], planet.trip[2], -1, 0], FULL) });
    }
    send(msg);
  }
  let timer = 0;
  /** The next frame, now or in a while. Sleeping between frames lets the processor rest; asking the browser 60 times a second would not. */
  const next = (gap = 0) => {
    clearTimeout(timer); cancelAnimationFrame(raf);
    if (STILL || document.hidden) return;
    if (gap > 20) timer = setTimeout(() => { raf = requestAnimationFrame(loop); }, gap - 8); else raf = requestAnimationFrame(loop);
  };
  /** Something changed that must be seen at once. */
  const redraw = () => { if (STILL) { if (ready || still) draw(performance.now()); } else { last = 0; next(); } };
  function loop(time) {
    const dt = time - last;
    const flying = time - born < FLY + 100;
    // easy on the graphics chip: smooth while something moves, calmer when you read, barely ticking when the window is in the background or Focus covers it
    const gap = flying || planet.dragging ? 0 : !document.hasFocus() || document.documentElement.classList.contains('fo-open') ? 240 : time - moved < 4000 ? 31 : 62;
    next(gap);
    if (!(ready || still) || waiting > 1) return; // waiting: the graphics card has not finished the last frames yet
    // a busy or older computer: draw fewer pixels, never stutter; sharpen again once it runs smoothly (twice at most, so it cannot flicker)
    if (ready && last && time - epoch > 3000) {
      if (dt > gap + 45 && dt < 400) { slow += 1; smooth = 0; } else { slow = Math.max(0, slow - 0.5); smooth += dt; }
      if (slow > 10 && scale > FULL * 0.7) { scale *= 0.85; slow = 0; } else if (smooth > 12000 && scale < FULL && climbs < 2) { scale = FULL; climbs += 1; smooth = 0; }
    }
    last = time;
    draw(time);
  }
  // the opening view as it looked last time, so the first page has its planet at once while the graphics card wakes up
  const stillKey = () => `forge.still:${key}:${isDark() ? 'dark' : 'light'}`;
  const stored = () => { try { return JSON.parse(localStorage.getItem(stillKey()) || 'null'); } catch { return null; } };
  let still = null; let waiting = 0; let send = () => {}; let tell = () => {}; let stops = null;
  planet.chart = (list) => { stops = list; if (ready) tell(stops); };
  try {
    const p = stored();
    if (p && !from && !start && p.sign.startsWith(`${innerWidth},${innerHeight},`)) { still = new Image(); still.className = 'still'; still.alt = ''; still.decoding = 'sync'; still.src = p.src; world.prepend(still); }
  } catch { /* an old still */ }
  const keep = ({ name, sign, still: src }) => { try { localStorage.setItem(name, JSON.stringify({ sign, src })); } catch { /* storage full or private */ } };
  function live() {
    ready = true; planet.ready = true; if (stops) tell(stops); born = epoch = performance.now(); // the flight starts when the planet is there to be seen
    if (!start) { start = Date.now(); try { sessionStorage.setItem('forge.earth', String(start)); } catch { /* private mode */ } }
    draw(born);
    cv.classList.add('on');
    if (still) setTimeout(() => { still?.remove(); still = null; }, 900);
  }
  const fail = (why) => { // no usable graphics card: the still, or plain marble once another page needs another view
    const flat = () => { still?.remove(); still = null; world.classList.add('flat'); };
    console.error('earth:', why); cv.remove(); if (still) document.addEventListener('forge-page', flat, { once: true }); else flat();
  };
  if (cv.transferControlToOffscreen && window.Worker) {
    const worker = new Worker('/earth-worker.js', { type: 'module' });
    send = (msg) => { waiting += 1; worker.postMessage(msg); };
    tell = (list) => worker.postMessage({ stops: list });
    worker.onmessage = ({ data }) => { if (data.drawn) waiting -= 1; else if (data.still) keep(data); else if (data.ready) live(); else fail(data.error); };
    worker.onerror = (e) => fail(e.message || 'worker failed');
    const off = cv.transferControlToOffscreen();
    worker.postMessage({ canvas: off }, [off]);
  } else {
    import('/earth-gl.js').then((m) => m.makeRenderer(cv)).then((earth) => { send = (msg) => earth.draw(msg.frame); tell = earth.chart; live(); }).catch((e) => fail(e.message));
  }
  requestAnimationFrame(redraw);
  addEventListener('pointermove', (e) => { moved = performance.now(); mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  let wide = size();
  addEventListener('resize', () => { kept = false; if (wide !== size()) { wide = size(); const { x, y, r } = placeOf(key); planet.aim({ x, y, r }, 600, true); } redraw(); }); // once a frame at most, however often the window reports it
  document.addEventListener('forge-theme', () => { still?.remove(); kept = false; redraw(); });
  document.addEventListener('visibilitychange', redraw); // hidden: next() stops the loop
  // working in another window with Forge in view: the decoration rests too (see .away in app.css)
  const away = () => { document.documentElement.classList.toggle('away', !document.hasFocus()); if (document.hasFocus()) redraw(); };
  addEventListener('blur', away); addEventListener('focus', away);
  addEventListener('pagehide', () => { if (!Number.isFinite(now.r)) return; try { sessionStorage.setItem('forge.cam', JSON.stringify({ x: now.x, y: now.y, r: now.r, lat: now.lat + planet.spin.lat, deg: now.deg + planet.spin.lon, calm: now.calm })); } catch { /* private mode */ } });
}
