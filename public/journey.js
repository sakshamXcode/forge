// The learner's journey on the planet: a golden route through one city per study day, with their portrait at today's stop.
import { planet } from '/earth.js';
import { route, kmTo, kmBetween } from '/journey-data.js';

const R = Math.PI / 180;
const vec = (p) => [Math.cos(p.lat * R) * Math.sin(p.lon * R), Math.sin(p.lat * R), Math.cos(p.lat * R) * Math.cos(p.lon * R)];
/** Great-circle points between two stops, lifted a little off the ground like a flight path. */
function arc(a, b) {
  const A = vec(a); const B = vec(b);
  const w = Math.acos(Math.min(1, Math.max(-1, A[0] * B[0] + A[1] * B[1] + A[2] * B[2])));
  const n = Math.max(6, Math.ceil(w / 0.035)); const lift = Math.min(0.10, w * 0.11); const out = [];
  for (let i = 0; i <= n; i++) { const t = i / n; const s0 = w < 1e-4 ? 1 - t : Math.sin((1 - t) * w) / Math.sin(w); const s1 = w < 1e-4 ? t : Math.sin(t * w) / Math.sin(w); const h = 1 + lift * Math.sin(Math.PI * t); out.push([(A[0] * s0 + B[0] * s1) * h, (A[1] * s0 + B[1] * s1) * h, (A[2] * s0 + B[2] * s1) * h]); }
  return out;
}

let S = null; let stops = []; let legs = []; let spots = []; let at = 0; let cv = null; let pin = null; let tag = null; let hover = -1; let grow = 1; let growFrom = 0; let onHover = null;
export const place = (day) => stops[Math.min(Math.max(1, day), stops.length) - 1];
export const facts = () => { const d = S.currentDay; const n = stops.length; return { here: place(d), next: d < n ? place(d + 1) : null, leg: d < n ? kmBetween(place(d), place(d + 1)) : 0, done: kmTo(d, n), total: kmTo(n, n) }; };

/** Put the route on the planet and look at today's stop. Safe to call twice (cached state first, fresh state after). */
export function startJourney(state, view = {}) {
  const first = !S;
  let seen = first ? null : at;
  S = state;
  stops = route(state.total); at = Math.min(state.currentDay, stops.length) - 1;
  if (first) {
    legs = stops.slice(1).map((s, i) => arc(stops[i], s)); spots = stops.map(vec);
    const world = document.querySelector('.world');
    cv = document.createElement('canvas'); cv.className = 'route';
    pin = document.createElement('div'); pin.className = 'pin';
    tag = document.createElement('div'); tag.className = 'citytag';
    world.append(cv, tag, pin);
    planet.frame.add(paint);
  }
  const p = state.photos?.avatar;
  if (p && !pin.firstChild) pin.innerHTML = `<img src="${p.src}" alt="" style="object-position:${p.pos || '50% 30%'}">`;
  // arrived somewhere new since the last look? start at the old stop and travel
  try { if (first) seen = Number(localStorage.getItem('forge.stop') ?? at); localStorage.setItem('forge.stop', String(at)); } catch { seen ??= at; }
  const look = (i, ms) => planet.aim?.({ ...view, at: stops[i].lon + (view.dx || 0), lat: Math.max(-48, Math.min(52, stops[i].lat + (view.dy || 0))) }, ms);
  if (!first && seen === at) return;
  if (seen < at) { look(seen, first ? 0 : 400); grow = 0; setTimeout(() => { growFrom = performance.now(); look(at, 3200); }, 1300); } else look(at, 1700);
}

const line = (g, pts, project) => { g.beginPath(); let pen = false; for (const q of pts) { const p = project(q); if (!p.front) { pen = false; continue; } if (pen) g.lineTo(p.x, p.y); else g.moveTo(p.x, p.y); pen = true; } };
function paint(time, project) {
  const d = Math.min(devicePixelRatio || 1, 1.5); const w = innerWidth; const h = innerHeight;
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  const g = cv.getContext('2d');
  g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = 'round'; g.lineJoin = 'round';
  if (growFrom) { grow = Math.min(1, (time - growFrom) / 3000); if (grow >= 1) growFrom = 0; }
  // the way ahead: fine dots
  g.setLineDash([0.1, 8]); g.lineWidth = 3.4; g.strokeStyle = 'rgba(255,255,255,.95)';
  for (let i = at; i < legs.length; i++) { line(g, legs[i], project); g.stroke(); }
  g.lineWidth = 2; g.strokeStyle = 'rgba(74,52,10,.9)';
  for (let i = at; i < legs.length; i++) { line(g, legs[i], project); g.stroke(); }
  g.setLineDash([]);
  // the way behind: a solid line, drawn on as you arrive
  for (let i = 0; i < at; i++) {
    const pts = i === at - 1 && grow < 1 ? legs[i].slice(0, Math.max(2, Math.ceil(legs[i].length * grow))) : legs[i];
    line(g, pts, project); g.lineWidth = 6; g.strokeStyle = 'rgba(255,253,244,.9)'; g.stroke(); g.lineWidth = 3; g.strokeStyle = '#1a160d'; g.stroke();
  }
  stops.forEach((s, i) => { const p = project(spots[i]); s.sx = p.x; s.sy = p.y; s.front = p.z > 0.02; if (!s.front || i === at) return; const r = i === hover ? 6.5 : 3.6; g.beginPath(); g.arc(p.x, p.y, r, 0, 7); g.fillStyle = i < at ? '#1a160d' : i === hover ? '#dfb955' : '#fff'; g.fill(); g.lineWidth = 1.6; g.strokeStyle = i < at ? '#fffdf4' : '#4a340a'; g.stroke(); });
  const head = grow < 1 && at > 0 ? project(legs[at - 1][Math.min(legs[at - 1].length - 1, Math.floor(legs[at - 1].length * grow))]) : { x: stops[at].sx, y: stops[at].sy, front: stops[at].front };
  pin.style.transform = `translate(${head.x}px, ${head.y}px)`; pin.classList.toggle('off', !head.front);
  const show = hover >= 0 ? hover : at;
  const s = stops[show];
  tag.classList.toggle('off', !s.front || grow < 1); tag.classList.toggle('small', hover >= 0 && hover !== at);
  tag.style.transform = `translate(${s.sx}px, ${s.sy}px)`;
  if (tag.dataset.i !== String(show)) { tag.dataset.i = String(show); tag.innerHTML = ''; tag.append(Object.assign(document.createElement('b'), { textContent: s.name }), Object.assign(document.createElement('span'), { textContent: show === at && location.pathname === '/plan' ? `Day ${show + 1}, you are here` : `Day ${show + 1}` })); }
}

/** Plan page: turn the planet by dragging, point at a stop to see its day, click to open it. */
export function interactive(area, { hoverDay, pickDay }) {
  onHover = hoverDay;
  let drag = null; let vx = 0; let vy = 0; let glide = 0;
  const near = (e) => { let best = -1; let d = 16; stops.forEach((s, i) => { if (!s.front) return; const k = Math.hypot(s.sx - e.clientX, s.sy - e.clientY); if (k < d) { d = k; best = i; } }); return best; };
  const spin = (dx, dy) => { planet.spin.lon -= dx * 0.16; planet.spin.lat = Math.max(-70, Math.min(70, planet.spin.lat + dy * 0.14)); };
  area.addEventListener('pointerdown', (e) => { if (e.target.closest('a, button, input')) return; drag = { x: e.clientX, y: e.clientY, far: 0 }; planet.dragging = true; cancelAnimationFrame(glide); area.setPointerCapture(e.pointerId); area.classList.add('grab'); });
  area.addEventListener('pointermove', (e) => {
    if (drag) { vx = e.clientX - drag.x; vy = e.clientY - drag.y; drag.far += Math.abs(vx) + Math.abs(vy); drag.x = e.clientX; drag.y = e.clientY; spin(vx, vy); return; }
    const i = e.target.closest('a, button') ? -1 : near(e); if (i !== hover) { hover = i; area.style.cursor = i >= 0 ? 'pointer' : ''; onHover?.(i >= 0 ? i + 1 : null); }
  });
  const up = (e) => {
    if (!drag) return; const click = drag.far < 5; drag = null; area.classList.remove('grab');
    if (click) { planet.dragging = false; const i = near(e); if (i >= 0) pickDay?.(i + 1); return; }
    const go = () => { vx *= 0.95; vy *= 0.95; spin(vx, vy); if (Math.abs(vx) + Math.abs(vy) > 0.15) glide = requestAnimationFrame(go); else planet.dragging = false; }; go();
  };
  area.addEventListener('pointerup', up); area.addEventListener('pointercancel', () => { drag = null; planet.dragging = false; area.classList.remove('grab'); });
}
export const lookAt = (day) => { const s = place(day); planet.spin.lon = 0; planet.spin.lat = 0; hover = day - 1 === at ? -1 : day - 1; planet.aim({ at: s.lon, lat: Math.max(-48, Math.min(52, s.lat)) }, 1500); };
