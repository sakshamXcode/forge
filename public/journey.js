// The learner's journey: one city per study day. The route is drawn with the planet (earth-gl.js); this moves their portrait and the city's
// name along with it, and answers the pointer on Plan.
import { planet } from '/earth.js';
import { route, kmTo, kmBetween, spot, flight } from '/journey-data.js';

const STILL = matchMedia('(prefers-reduced-motion: reduce)').matches;
let S = null; let stops = []; let spots = []; let at = 0; let pin = null; let tag = null; let hover = -1; let grow = 1; let growFrom = 0; let onHover = null; let glide = 0; let shown = false; let fade = 0; let hot = -1; let glow = 0; let last = 0; // hot, glow: the stop lighting up under the pointer, and how far
const onJourney = (path) => path === '/' || path === '/plan';
export const place = (day) => stops[Math.min(Math.max(1, day), stops.length) - 1];
export const facts = () => { const d = S.currentDay; const n = stops.length; return { here: place(d), next: d < n ? place(d + 1) : null, leg: d < n ? kmBetween(place(d), place(d + 1)) : 0, done: kmTo(d, n), total: kmTo(n, n) }; };

/** Look at a stop. On Today the learner stands in front of the planet, so today's stop is turned to their left, where it can be seen. */
let page = location.pathname;
const look = (i, ms) => planet.aim({ at: stops[i].lon + (page === '/' ? (innerWidth > 1700 ? 31 : 37) : 0), lat: Math.max(-48, Math.min(52, stops[i].lat)) }, ms, true);
/** Another page: the route shows on Today and Plan, and what the learner did on Plan (spinning, pointing) ends with it. */
function pageChanged(path) {
  page = path; shown = onJourney(path); hover = -1; onHover = null; cancelAnimationFrame(glide); tag.dataset.i = '';
  if (shown) look(at, 1700); else { pin.classList.add('off'); tag.classList.add('off'); planet.redraw(); }
}
/** Put the route on the planet and look at today's stop. Safe to call again (cached state first, fresh state after, and on every visit). */
export function startJourney(state) {
  const first = !S;
  let seen = first ? null : at;
  S = state;
  stops = route(state.total); at = Math.min(state.currentDay, stops.length) - 1;
  if (first) {
    spots = stops.map(spot);
    pin = document.createElement('div'); pin.className = 'pin off';
    tag = document.createElement('div'); tag.className = 'citytag off';
    document.querySelector('.world').append(tag, pin);
    planet.chart(stops); planet.frame.add(paint);
    shown = onJourney(location.pathname);
    document.addEventListener('forge-page', (e) => pageChanged(e.detail));
  }
  const p = state.photos?.avatar;
  if (p && !pin.firstChild) pin.innerHTML = `<img src="${p.src}" alt="" style="object-position:${p.pos || '50% 30%'}">`;
  // arrived somewhere new since the last look? start at the old stop and travel
  try { if (first) seen = Number(localStorage.getItem('forge.stop') ?? at); localStorage.setItem('forge.stop', String(at)); } catch { seen ??= at; }
  if (!shown || (!first && seen === at)) return;
  if (seen < at && !STILL) { look(seen, first ? 0 : 400); grow = 0; setTimeout(() => { growFrom = performance.now(); if (shown) look(at, 3200); }, 1300); } else look(at, 1700);
}

const step = (v, to, by) => (STILL ? to : v < to ? Math.min(to, v + by) : Math.max(to, v - by));
function paint(time, project) {
  const dt = Math.min(100, time - last); last = time;
  fade = step(fade, shown ? 1 : 0, dt / 350);
  if (hover >= 0 && hover !== hot) { hot = hover; glow = 0; }
  glow = step(glow, hover >= 0 ? 1 : 0, dt / 120);
  if (growFrom) { grow = Math.min(1, (time - growFrom) / 3000); if (grow >= 1) growFrom = 0; }
  const head = grow < 1 && at > 0 ? at - 1 + grow : at;
  planet.trip = fade ? [fade, head, at, hot, glow] : null;
  if (!fade) return;
  const p = project(head < at ? flight(stops[at - 1], stops[at])(grow) : spots[at]);
  pin.style.transform = `translate(${p.x}px, ${p.y}px)`; pin.classList.toggle('off', !shown || !p.front);
  const show = hover >= 0 ? hover : at; const q = project(spots[show]);
  tag.classList.toggle('off', !shown || q.z < 0.02 || grow < 1); tag.classList.toggle('small', hover >= 0 && hover !== at);
  tag.style.transform = `translate(${q.x}px, ${q.y}px)`;
  if (tag.dataset.i !== String(show)) { tag.dataset.i = String(show); tag.innerHTML = ''; tag.append(Object.assign(document.createElement('b'), { textContent: stops[show].name }), Object.assign(document.createElement('span'), { textContent: show === at ? `Day ${show + 1}, you are here` : `Day ${show + 1}` })); }
}

/** Plan page: turn the planet by dragging, point at a stop to see its day, click to open it. */
export function interactive(area, { hoverDay, pickDay }) {
  onHover = hoverDay;
  let drag = null; let vx = 0; let vy = 0;
  const near = (e) => { let best = -1; let d = 16; if (planet.project) spots.forEach((s, i) => { const p = planet.project(s); const k = Math.hypot(p.x - e.clientX, p.y - e.clientY); if (p.z > 0.02 && k < d) { d = k; best = i; } }); return best; };
  const spin = (dx, dy) => { planet.spin.lon -= dx * 0.16; planet.spin.lat = Math.max(-70, Math.min(70, planet.spin.lat + dy * 0.14)); planet.redraw(); };
  area.addEventListener('pointerdown', (e) => { if (e.target.closest('a, button, input')) return; drag = { x: e.clientX, y: e.clientY, far: 0 }; planet.dragging = true; cancelAnimationFrame(glide); area.setPointerCapture(e.pointerId); area.classList.add('grab'); });
  area.addEventListener('pointermove', (e) => {
    if (drag) { vx = e.clientX - drag.x; vy = e.clientY - drag.y; drag.far += Math.abs(vx) + Math.abs(vy); drag.x = e.clientX; drag.y = e.clientY; spin(vx, vy); return; }
    const i = e.target.closest('a, button') ? -1 : near(e); if (i !== hover) { hover = i; area.style.cursor = i >= 0 ? 'pointer' : ''; onHover?.(i >= 0 ? i + 1 : null); planet.redraw(); }
  });
  const up = (e) => {
    if (!drag) return; const click = drag.far < 5; drag = null; area.classList.remove('grab');
    if (click) { planet.dragging = false; const i = near(e); if (i >= 0) pickDay?.(i + 1); return; }
    const go = () => { vx *= 0.95; vy *= 0.95; spin(vx, vy); if (Math.abs(vx) + Math.abs(vy) > 0.15) glide = requestAnimationFrame(go); else planet.dragging = false; }; go();
  };
  area.addEventListener('pointerup', up); area.addEventListener('pointercancel', () => { drag = null; planet.dragging = false; area.classList.remove('grab'); });
}
export const lookAt = (day) => { const s = place(day); hover = day - 1 === at ? -1 : day - 1; planet.aim({ at: s.lon, lat: Math.max(-48, Math.min(52, s.lat)) }, 1500); };
