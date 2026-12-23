// The planet behind every page: white marble land, liquid gold oceans, drawn live on the graphics card.
// It keeps turning across page changes (its angle comes from when Forge was opened) and the camera flies from page to page.
const VIEWS = { // where the planet sits: x, y = centre as a share of the window, r = radius as a share of its larger side, lat = tilt, lon = turn from home
  '/': { x: 0.66, y: 0.60, r: 0.40, lat: 18, lon: 0 },
  '/fuel': { x: 0.52, y: 0.56, r: 0.62, lat: 30, lon: 30 },
  '/learn': { x: 0.56, y: 0.62, r: 0.70, lat: 22, lon: -20 },
  '/build': { x: 0.50, y: 0.55, r: 0.70, lat: 38, lon: 55 },
  '/assess': { x: 0.58, y: 0.58, r: 0.66, lat: -8, lon: 20 },
  '/plan': { x: 0.52, y: 0.60, r: 0.74, lat: 24, lon: 140 },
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

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
const FRAG = `precision highp float;
uniform vec2 res; uniform vec3 cam; uniform vec2 rot; uniform float t, dark, calm; uniform sampler2D map;
const float PI = 3.14159265;
float hash(vec3 p){ p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(vec3 x){ vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
             mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
float fbm(vec3 p){ return .5 * noise(p) + .25 * noise(p * 2.03) + .125 * noise(p * 4.1) + .0625 * noise(p * 8.3); }
vec2 uvOf(vec3 q){ return vec2(atan(q.x, q.z) / (2. * PI) + .5, .5 - asin(clamp(q.y, -1., 1.)) / PI); }
vec3 metal(float k){ // one gold, from shadow to light
  vec3 a = vec3(.36,.24,.05), b = vec3(.78,.56,.13), c = vec3(.95,.76,.30), d = vec3(1.,.93,.70), e = vec3(1.,.995,.95);
  return k < .3 ? mix(a, b, k / .3) : k < .58 ? mix(b, c, (k - .3) / .28) : k < .82 ? mix(c, d, (k - .58) / .24) : mix(d, e, min(1., (k - .82) / .18)); }
void main(){
  float big = max(res.x, res.y);
  vec2 px = gl_FragCoord.xy; px.y = res.y - px.y;
  vec2 c = (px - cam.xy * res) / (cam.z * big); // planet space: the sphere has radius 1
  float d2 = dot(c, c), aa = 1.5 / (cam.z * big);
  float d = sqrt(d2);
  // sky: white with a warm breath of light around the planet
  vec3 sky = mix(vec3(1.), vec3(.992,.972,.918), smoothstep(-.2, 1.1, px.y / res.y) * .7);
  sky = mix(sky, vec3(1.,.93,.72), .62 * exp(-max(d - 1., 0.) * 7.) );
  vec3 nightSky = mix(vec3(.045,.038,.022), vec3(.62,.45,.14), .75 * exp(-max(d - 1., 0.) * 9.));
  sky = mix(sky, nightSky, dark);
  if (d > 1. + aa) { gl_FragColor = vec4(sky, 1.); return; }
  vec3 n = vec3(c.x, -c.y, sqrt(max(0., 1. - d2)));
  vec3 q = n; float cl = cos(rot.x), sl = sin(rot.x); q = vec3(q.x, q.y * cl + q.z * sl, q.z * cl - q.y * sl); // tilt
  float co = cos(rot.y), so = sin(rot.y); q = vec3(q.x * co + q.z * so, q.y, q.z * co - q.x * so);              // turn
  vec2 uv = uvOf(q);
  vec3 L = normalize(vec3(-.52, .62, .60)), V = vec3(0., 0., 1.), Hv = normalize(L + V);
  float s = texture2D(map, uv).r;
  float w = clamp(.9 / (cam.z * big) * 30., .004, .03);
  float land = smoothstep(.502 - w, .502 + w, s);
  // tangent frame, for mountains and waves
  vec3 T = normalize(vec3(n.z, 0., -n.x) + 1e-4), B = cross(n, T);

  // ---- water: liquid gold ----
  float ft = t * .055;
  vec3 wq = q * vec3(7., 21., 7.);                                                      // long swells along the latitudes
  float w1 = fbm(wq + vec3(ft, ft * .6, -ft)), w2 = fbm(q * 34. + vec3(-ft * 2., 4., ft * 1.6)), w3 = noise(q * 90. + vec3(t * .30, 0., -t * .24));
  vec3 wn = normalize(n + T * (w2 - .47) * .50 + B * (w1 - .47) * .92 + B * (w2 - .47) * .35 + (T + B) * (w3 - .5) * .07);
  float fres = pow(1. - max(dot(n, V), 0.), 3.);
  float refl = .5 + .5 * dot(reflect(-V, wn), normalize(vec3(-.35, .80, .35)));
  float band = .5 + .5 * sin(refl * 13. + w1 * 5.);
  vec3 water = metal(clamp(.30 + refl * .44 + band * .15 + fres * .12, 0., 1.));
  float shore = smoothstep(.20, .5, s);
  water = mix(water, metal(.86), shore * shore * .50);                                    // shallows glow
  water += vec3(1.,.94,.74) * pow(max(dot(wn, Hv), 0.), 60.) * .70;                       // sun on the metal
  water += vec3(1.,.97,.86) * smoothstep(.93, 1., w3) * pow(max(dot(n, Hv), 0.), 6.) * .7; // glitter
  float shade = texture2D(map, uv + vec2(-.0014, -.0020)).r;                              // land casts a soft edge on the water
  water *= 1. - .46 * smoothstep(.47, .56, shade) * (1. - land);

  // ---- land: white marble with real mountains ----
  vec2 e = vec2(1.5 / 4096., 1.5 / 2048.);
  float h0 = texture2D(map, uv).g;
  float hx = texture2D(map, uv + vec2(e.x, 0.)).g - texture2D(map, uv - vec2(e.x, 0.)).g, hy = texture2D(map, uv + vec2(0., e.y)).g - texture2D(map, uv - vec2(0., e.y)).g;
  vec2 e2 = e * 5.;                                                                       // ranges as well as ridges
  float gx = texture2D(map, uv + vec2(e2.x, 0.)).g - texture2D(map, uv - vec2(e2.x, 0.)).g, gy = texture2D(map, uv + vec2(0., e2.y)).g - texture2D(map, uv - vec2(0., e2.y)).g;
  vec3 ln = normalize(n + (-T * hx + B * hy) * 5.5 + (-T * gx + B * gy) * 2.6);
  float flatLight = dot(n, L), dif = dot(ln, L) - flatLight;                              // only the relief, so plains stay clean white
  vec3 marble = vec3(.985,.978,.960) * (1. + clamp(dif, -.62, .10) * 1.05);
  marble = mix(marble, max(marble, vec3(.40,.31,.15)) * vec3(1.05,.95,.74), smoothstep(-.02, -.42, dif) * .92);       // shadows lean to gold
  float grain = fbm(q * vec3(16., 9., 16.) + fbm(q * 7.) * 3.); marble *= 1. - .055 * smoothstep(.40, .62, grain);
  marble *= mix(1., .88, smoothstep(.56, .502, s));                                       // a carved bevel at the coast
  vec3 col = mix(water, marble, land);
  float rim = smoothstep(.022 + w, .0, abs(s - .502)); col = mix(col, metal(.30), rim * .62); // gold inlay line along every shore

  // ---- light and air ----
  float day = smoothstep(-.35, .75, dot(n, L));
  col *= mix(vec3(.76,.70,.58), vec3(1.), day);
  col = mix(col, vec3(1.,.965,.85), pow(1. - n.z, 4.) * .80);
  col = mix(col, col * vec3(.56,.52,.44), dark * .72);
  col = mix(col, mix(vec3(1.,.992,.965), vec3(.07,.06,.036), dark), calm);                  // working pages: softer, so text always wins
  gl_FragColor = vec4(mix(col, sky, smoothstep(1. - aa, 1. + aa, d)), 1.);
}`;

export function mountEarth() {
  let world = document.querySelector('.world');
  if (!world) { world = document.createElement('div'); world.className = 'world'; document.body.prepend(world); }
  const cv = document.createElement('canvas');
  cv.className = 'earth';
  world.prepend(cv);
  const gl = cv.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) { world.classList.add('flat'); return; } // no graphics card: a still picture instead
  // compile without waiting for the result: asking for it early would freeze the page while the graphics card works
  const par = gl.getExtension('KHR_parallel_shader_compile');
  const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
  const pr = gl.createProgram();
  const vs = sh(gl.VERTEX_SHADER, VERT); const fs = sh(gl.FRAGMENT_SHADER, FRAG);
  gl.attachShader(pr, vs); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
  const compiled = new Promise((done, fail) => { const poll = () => { if (par && !gl.getProgramParameter(pr, par.COMPLETION_STATUS_KHR)) { setTimeout(poll, 12); return; } if (gl.getProgramParameter(pr, gl.LINK_STATUS)) done(); else fail(new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(pr) || 'link failed')); }; setTimeout(poll, par ? 12 : 0); });
  const picture = fetch('/img/earth.webp').then((r) => r.blob()).then((x) => createImageBitmap(x, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' })); // decoded off the main thread
  let U = {};

  // the camera remembers where it was on the last page and flies on from there
  const key = location.pathname.replace('/admin', '/settings');
  const view = { ...(VIEWS[key] || VIEWS['/learn']), calm: key === '/' || key === '/plan' ? 0 : key === '/fuel' ? 0.10 : 0.30 };
  let start = 0; // home faces the learner when Forge opens, and the turn carries on from page to page
  try { start = Number(sessionStorage.getItem('forge.earth')) || Date.now(); sessionStorage.setItem('forge.earth', String(start)); } catch { start = Date.now(); }
  const turned = () => (STILL ? 0 : (((Date.now() - start) / 1000) % TURN) / TURN * 360);
  let goal = view; // {x, y, r, lat, calm} plus either lon (turning with the planet) or at (a fixed longitude to look at)
  const goalLon = (time) => (goal.at == null ? HOME + goal.lon - turned() : goal.at + (STILL ? 0 : Math.sin(time / 9000) * 2.2));
  let from = null;
  try { const p = JSON.parse(sessionStorage.getItem('forge.cam') || 'null'); if (p && [p.x, p.y, p.r, p.lat, p.deg].every(Number.isFinite)) from = p; } catch { /* first page */ }
  let born = performance.now(); let FLY = STILL || !from ? 0 : 1700;
  const ease = (x) => 1 - (1 - x) ** 4;
  const now = {};
  /** Fly somewhere: planet.aim({x, y, r, lat, at}, milliseconds) */
  planet.aim = (v, ms = 1700) => { const first = !Number.isFinite(now.r); goal = { ...goal, ...v }; if (first) return; from = { ...now }; born = performance.now(); FLY = STILL ? 0 : ms; };
  let scale = Math.min(devicePixelRatio || 1, 1.25); let slow = 0; let mx = 0; let my = 0; let px = 0; let py = 0; let last = 0; let raf = 0; let ready = false; let moved = 0;

  function size() { const w = Math.round(innerWidth * scale); const h = Math.round(innerHeight * scale); if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; gl.viewport(0, 0, w, h); } }
  function draw(time) {
    size();
    const k = FLY ? ease(Math.min(1, (time - born) / FLY)) : 1;
    const g = goalLon(time);
    for (const f of ['x', 'y', 'r', 'lat', 'calm']) now[f] = from && k < 1 ? from[f] + (goal[f] - from[f]) * k : goal[f];
    now.deg = from && k < 1 ? g - (((g - from.deg) % 360 + 540) % 360 - 180) * (1 - k) : g; // the short way round
    px += (mx - px) * 0.05; py += (my - py) * 0.05; // the planet leans a little toward the pointer
    const zoom = innerWidth < 1000 ? 1.25 : 1;
    const c = { x: now.x + px * 0.012, y: now.y + py * 0.012, r: now.r * zoom };
    const tilt = (now.lat + planet.spin.lat + py * 3) * Math.PI / 180; const turn = (now.deg + planet.spin.lon + px * 5) * Math.PI / 180;
    gl.uniform2f(U.res, cv.width, cv.height);
    gl.uniform3f(U.cam, c.x, c.y, c.r);
    gl.uniform2f(U.rot, tilt, turn);
    gl.uniform1f(U.t, STILL ? 10 : (time / 1000) % 3600);
    gl.uniform1f(U.dark, document.documentElement.dataset.theme === 'dark' ? 1 : 0);
    gl.uniform1f(U.calm, now.calm);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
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
    if (!ready || dt < gap) return;
    if (last && dt > gap + 45 && dt < 400) slow += 1; else if (slow > 0) slow -= 0.5;
    if (slow > 10 && scale > 0.5) { scale *= 0.8; slow = 0; } // a busy or older computer: draw fewer pixels, never stutter
    last = time;
    draw(time);
  }
  Promise.all([picture, compiled]).then(([img]) => {
    gl.useProgram(pr);
    U = Object.fromEntries(['res', 'cam', 'rot', 't', 'dark', 'calm', 'map'].map((k) => [k, gl.getUniformLocation(pr, k)]));
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, img);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.uniform1i(U.map, 0);
    ready = true; planet.ready = true; born = performance.now(); // the flight starts when the planet is there to be seen
    draw(born);
    cv.classList.add('on');
    if (!STILL) { cancelAnimationFrame(raf); raf = requestAnimationFrame(loop); }
  }).catch((e) => { console.error('earth:', e.message); world.classList.add('flat'); cv.remove(); });
  addEventListener('pointermove', (e) => { moved = performance.now(); mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
  addEventListener('resize', () => { if (ready) draw(performance.now()); });
  document.addEventListener('forge-theme', () => { if (ready) draw(performance.now()); });
  document.addEventListener('visibilitychange', () => { cancelAnimationFrame(raf); if (!document.hidden && !STILL) { last = 0; raf = requestAnimationFrame(loop); } });
  addEventListener('pagehide', () => { if (!Number.isFinite(now.r)) return; try { sessionStorage.setItem('forge.cam', JSON.stringify({ x: now.x, y: now.y, r: now.r, lat: now.lat + planet.spin.lat, deg: now.deg + planet.spin.lon, calm: now.calm })); } catch { /* private mode */ } });
}
