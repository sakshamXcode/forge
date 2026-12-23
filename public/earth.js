// The planet behind every page: white marble land, liquid gold oceans, drawn live on the graphics card.
// It keeps turning across page changes (its angle comes from when Forge was opened) and the camera flies from page to page.
const VIEWS = { // where the planet sits: x, y = centre as a share of the window, r = radius as a share of its larger side, lat = tilt, lon = turn from home
  '/': { x: 0.60, y: 0.62, r: 0.40, lat: 18, lon: 0 },
  '/fuel': { x: 0.52, y: 0.56, r: 0.62, lat: 30, lon: 30 },
  '/learn': { x: 0.56, y: 0.62, r: 0.70, lat: 22, lon: -20 },
  '/build': { x: 0.50, y: 0.55, r: 0.70, lat: 38, lon: 55 },
  '/assess': { x: 0.58, y: 0.58, r: 0.66, lat: -8, lon: 20 },
  '/plan': { x: 0.66, y: 0.52, r: 0.30, lat: 18, lon: 0 },
  '/progress': { x: 0.56, y: 0.55, r: 0.68, lat: 6, lon: -55 },
  '/codemap': { x: 0.50, y: 0.60, r: 0.72, lat: 45, lon: -90 },
  '/settings': { x: 0.60, y: 0.60, r: 0.66, lat: -24, lon: 45 },
  '/howto': { x: 0.54, y: 0.58, r: 0.68, lat: 28, lon: -110 },
  '/setup': { x: 0.5, y: 0.75, r: 0.6, lat: 15, lon: 0 },
};
const TURN = 900; // seconds for one full turn
const HOME = -new Date().getTimezoneOffset() / 4; // the longitude of the learner's time zone faces them first
/** The planet as other modules see it: aim the camera, project a place onto the screen, draw on every frame. */
export const planet = { aim: null, project: null, frame: new Set(), spin: { lon: 0, lat: 0 }, ready: false };
const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
const R = Math.PI / 180;

export function mountEarth() {
  let world = document.querySelector('.world');
  if (!world) { world = document.createElement('div'); world.className = 'world'; document.body.prepend(world); }
  const cv = document.createElement('canvas');
  cv.className = 'earth';
  world.prepend(cv);
  // the camera remembers where it was on the last page and flies on from there
  const key = location.pathname.replace('/admin', '/settings');
  const view = { ...(VIEWS[key] || VIEWS['/learn']), calm: key === '/' || key === '/plan' ? 0 : key === '/fuel' ? 0.10 : 0.30 };
  let start = 0; // home faces the learner when Forge opens, and the turn carries on from page to page (0 = not turning yet)
  try { start = Number(sessionStorage.getItem('forge.earth')) || 0; } catch { /* private mode */ }
  const turned = () => (STILL || !start ? 0 : (((Date.now() - start) / 1000) % TURN) / TURN * 360);
  let epoch = 0; // when the live planet appeared; the slow sway counts from here
  let goal = view; // {x, y, r, lat, calm} plus either lon (turning with the planet) or at (a fixed longitude to look at)
  const goalLon = (time) => (goal.at == null ? HOME + goal.lon - turned() : goal.at + (STILL || !epoch ? 0 : Math.sin((time - epoch) / 9000) * 2.2));
  let from = null;
  try { const p = JSON.parse(sessionStorage.getItem('forge.cam') || 'null'); if (p && [p.x, p.y, p.r, p.lat, p.deg].every(Number.isFinite)) from = p; } catch { /* first page */ }
  let born = performance.now(); let FLY = STILL || !from ? 0 : 1700;
  const ease = (x) => 1 - (1 - x) ** 4;
  const now = {};
  /** Fly somewhere: planet.aim({x, y, r, lat, at}, milliseconds) */
  planet.aim = (v, ms = 1700) => { const first = !Number.isFinite(now.r); goal = { ...goal, ...v }; if (first) return; from = { ...now }; born = performance.now(); FLY = STILL ? 0 : ms; };
  const FULL = Math.min(devicePixelRatio || 1, 1.25); let scale = FULL; let slow = 0; let smooth = 0; let climbs = 0; let mx = 0; let my = 0; let px = 0; let py = 0; let last = 0; let raf = 0; let ready = false; let moved = 0;

  const isDark = () => document.documentElement.dataset.theme === 'dark';
  const pack = (cam, tilt, turn, calm, t, sharp = scale) => ({ w: Math.round(innerWidth * sharp), h: Math.round(innerHeight * sharp), cam, rot: [tilt, turn], t, dark: isDark() ? 1 : 0, calm });
  function draw(time) {
    const k = FLY ? ease(Math.min(1, (time - born) / FLY)) : 1;
    const g = goalLon(time);
    for (const f of ['x', 'y', 'r', 'lat', 'calm']) now[f] = from && k < 1 ? from[f] + (goal[f] - from[f]) * k : goal[f];
    now.deg = from && k < 1 ? g - (((g - from.deg) % 360 + 540) % 360 - 180) * (1 - k) : g; // the short way round
    px += (mx - px) * 0.05; py += (my - py) * 0.05; // the planet leans a little toward the pointer
    const zoom = innerWidth < 1000 ? 1.25 : 1;
    const c = { x: now.x + px * 0.012, y: now.y + py * 0.012, r: now.r * zoom };
    const tilt = (now.lat + planet.spin.lat + py * 3) * R; const turn = (now.deg + planet.spin.lon + px * 5) * R;
    if (ready) {
      const msg = { frame: pack([c.x, c.y, c.r], tilt, turn, now.calm, STILL ? 10 : (time / 1000) % 3600) };
      const sign = [innerWidth, innerHeight, goal.x, goal.y, goal.r, goal.lat, goal.at ?? 'home', goal.calm].join();
      if (kept !== sign && time - epoch > 2500 && k >= 1 && !planet.dragging) { kept = sign; msg.sign = sign; msg.still = pack([goal.x, goal.y, goal.r * zoom], goal.lat * R, (goal.at ?? HOME + goal.lon) * R, goal.calm, 0, FULL); }
      send(msg);
    }
    if (!planet.frame.size) return;
    const big = Math.max(innerWidth, innerHeight) * c.r; const cx = c.x * innerWidth; const cy = c.y * innerHeight;
    const cl = Math.cos(tilt); const sl = Math.sin(tilt); const co = Math.cos(turn); const so = Math.sin(turn);
    /** Planet point [x, y, z] (radius 1 = ground) to window pixels; front says whether it faces us. */
    planet.project = (q) => { const x = q[0] * co - q[2] * so; const z1 = q[2] * co + q[0] * so; const y = q[1] * cl - z1 * sl; const z = z1 * cl + q[1] * sl; return { x: cx + x * big, y: cy - y * big, front: z > 0 || x * x + y * y > 1, z }; };
    for (const f of planet.frame) f(time, planet.project, big);
  }
  function loop(time) {
    raf = requestAnimationFrame(loop);
    const dt = time - last;
    const flying = time - born < FLY + 100;
    // easy on the graphics chip: smooth while something moves, calmer when you read, barely ticking when the window is in the background
    const gap = flying || planet.dragging ? 0 : !document.hasFocus() ? 240 : time - moved < 4000 ? 31 : 62;
    if (!(ready || still) || dt < gap || waiting > 1) return; // waiting: the graphics card has not finished the last frames yet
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
  let kept = null; let still = null; let waiting = 0; let send = () => {};
  try {
    const p = JSON.parse(localStorage.getItem(stillKey()) || 'null');
    kept = p?.sign ?? null;
    if (p && !from && !start && p.sign.startsWith(`${innerWidth},${innerHeight},`)) { still = new Image(); still.className = 'still'; still.alt = ''; still.decoding = 'sync'; still.src = p.src; world.prepend(still); }
  } catch { /* private mode */ }
  const keep = (src, sign) => { try { localStorage.setItem(stillKey(), JSON.stringify({ sign, src })); } catch { /* storage full or private */ } };
  function live() {
    ready = true; planet.ready = true; born = epoch = performance.now(); // the flight starts when the planet is there to be seen
    if (!start) { start = Date.now(); try { sessionStorage.setItem('forge.earth', String(start)); } catch { /* private mode */ } }
    draw(born);
    cv.classList.add('on');
    if (still) setTimeout(() => { still?.remove(); still = null; }, 900);
  }
  const fail = (why) => { console.error('earth:', why); if (!still) world.classList.add('flat'); cv.remove(); };
  if (cv.transferControlToOffscreen && window.Worker) {
    const worker = new Worker('/earth-worker.js', { type: 'module' });
    send = (msg) => { waiting += 1; worker.postMessage(msg); };
    worker.onmessage = ({ data }) => { if (data.drawn) waiting -= 1; else if (data.still) keep(data.still, data.sign); else if (data.ready) live(); else fail(data.error); };
    worker.onerror = (e) => fail(e.message || 'worker failed');
    const off = cv.transferControlToOffscreen();
    worker.postMessage({ canvas: off }, [off]);
  } else {
    import('/earth-gl.js').then((m) => m.makeRenderer(cv)).then((paint) => { send = (msg) => paint(msg.frame); live(); }).catch((e) => fail(e.message));
  }
  if (!STILL) raf = requestAnimationFrame(loop); else if (still) requestAnimationFrame(draw);
  addEventListener('pointermove', (e) => { moved = performance.now(); mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener('resize', () => { if (ready) draw(performance.now()); });
  document.addEventListener('forge-theme', () => { still?.remove(); kept = null; if (ready) draw(performance.now()); });
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden && !STILL) { last = 0; raf = requestAnimationFrame(loop); } });
  addEventListener('pagehide', () => { if (!Number.isFinite(now.r)) return; try { sessionStorage.setItem('forge.cam', JSON.stringify({ x: now.x, y: now.y, r: now.r, lat: now.lat + planet.spin.lat, deg: now.deg + planet.spin.lon, calm: now.calm })); } catch { /* private mode */ } });
}
