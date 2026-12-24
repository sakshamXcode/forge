// Draws the planet on a canvas. It runs in a worker (earth-worker.js), because waking the graphics card can take seconds after a
// cold start and would freeze the page; browsers without canvas workers run it on the page itself.
import { spot, flight } from '/journey-data.js';

const VERT = 'attribute vec2 p; void main(){ gl_Position = vec4(p, 0., 1.); }';
const FRAG = `precision highp float;
uniform vec2 res; uniform vec3 cam; uniform vec2 rot; uniform float t, dark, calm; uniform sampler2D map, nz;
const float PI = 3.14159265;
// Patterns come from a small baked tile wrapped on from three sides. (Computing noise here made some graphics drivers spend
// many seconds compiling.)
vec3 tile(vec3 q, vec2 o){ vec3 w = q * q; w *= w; w /= w.x + w.y + w.z; return texture2D(nz, q.yz + o).rgb * w.x + texture2D(nz, q.zx + o).rgb * w.y + texture2D(nz, q.xy + o).rgb * w.z; }
vec2 uvOf(vec3 q){ return vec2(atan(q.x, q.z) / (2. * PI) + .5, .5 - asin(clamp(q.y, -1., 1.)) / PI); }
vec3 metal(float k){ // one gold, from shadow to light
  vec3 c = mix(vec3(.36,.24,.05), vec3(.78,.56,.13), clamp(k / .3, 0., 1.));
  c = mix(c, vec3(.95,.76,.30), clamp((k - .3) / .28, 0., 1.)); c = mix(c, vec3(1.,.93,.70), clamp((k - .58) / .24, 0., 1.));
  return mix(c, vec3(1.,.995,.95), clamp((k - .82) / .18, 0., 1.)); }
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
  float ft = t * .0035;
  vec3 a1 = tile(q * vec3(.62, 1.75, .62), vec2(ft, -ft * .6)), a2 = tile(q * vec3(2.3, 3.6, 2.3), vec2(-ft * 2.4, ft * 1.7)), a3 = tile(q * 5.5, vec2(ft * 5., ft * 3.));
  float w1 = a1.r, w2 = a2.g, w3 = a3.b;                                                  // long swells along the latitudes, ripples, glitter
  vec3 wn = normalize(n + T * (w2 - .5) * .42 + B * (w1 - .5) * .62 + B * (w2 - .5) * .30 + T * (a2.b - .5) * .10);
  float fres = pow(1. - max(dot(n, V), 0.), 3.);
  float refl = .5 + .5 * dot(reflect(-V, wn), normalize(vec3(-.35, .80, .35)));
  float band = .5 + .5 * sin(refl * 13. + w1 * 5.);
  vec3 water = metal(clamp(.30 + refl * .44 + band * .15 + fres * .12, 0., 1.));
  float shore = smoothstep(.20, .5, s);
  water = mix(water, metal(.86), shore * shore * .50);                                    // shallows glow
  water += vec3(1.,.94,.74) * pow(max(dot(wn, Hv), 0.), 60.) * .70;                       // sun on the metal
  water += vec3(1.,.97,.86) * smoothstep(.80, .97, w3) * pow(max(dot(n, Hv), 0.), 6.) * .7; // glitter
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
  marble *= 1. - .05 * smoothstep(.50, .78, a2.r);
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

// The journey over it: a line for the way behind, dots for the way ahead, a ring for every stop. `head` is how far the learner has come
// (12.5 = halfway between stop 12 and stop 13, counted from 0). Sizes are in window pixels, `px` is canvas pixels per window pixel.
const ON_PLANET = `precision highp float;
uniform vec2 res, rot; uniform vec3 cam; uniform float px;
vec3 turned(vec3 q){ float cl = cos(rot.x), sl = sin(rot.x), co = cos(rot.y), so = sin(rot.y); // FRAG's turn and tilt, the other way round
  q = vec3(q.x * co - q.z * so, q.y, q.z * co + q.x * so); return vec3(q.x, q.y * cl - q.z * sl, q.z * cl + q.y * sl); }
vec2 onScreen(vec3 p){ return cam.xy * res + vec2(p.x, -p.y) * cam.z * max(res.x, res.y); }
vec4 clip(vec2 s){ return vec4(s.x / res.x * 2. - 1., 1. - s.y / res.y * 2., 0., 1.); }
bool behind(vec3 p){ return p.z < 0. && dot(p.xy, p.xy) < 1.; }`;
const LINE_VERT = `${ON_PLANET}
attribute vec3 a, b, c; attribute vec2 s; // the points before, here and after; which side of the line, how far along the route
uniform float wide; varying float side, along; varying vec3 at;
void main(){ at = turned(b); along = s.y; side = s.x * (wide * px * .5 + 1.);
  vec2 d = onScreen(turned(c)) - onScreen(turned(a)); d /= max(length(d), 1e-3);
  gl_Position = clip(onScreen(at) + vec2(-d.y, d.x) * side); }`;
const LINE_FRAG = `precision highp float;
uniform float wide, px, head, show; uniform vec3 ink; varying float side, along; varying vec3 at;
void main(){ if (along > head || (at.z < 0. && dot(at.xy, at.xy) < 1.)) discard;
  float k = clamp(wide * px * .5 + .5 - abs(side), 0., 1.) * show; gl_FragColor = vec4(ink * k, k); }`;
const DOT_VERT = `${ON_PLANET}
attribute vec3 b; attribute vec2 s; // where; how far along the route, and 1 for a stop
uniform float head, here, hot, glow; varying vec2 r; varying float reach; varying vec3 fill, ring;
void main(){ vec3 p = turned(b); bool stop = s.y > .5, done = s.x < head;
  float big = stop ? 3.6 + (abs(s.x - hot) < .5 ? 2.9 * glow : 0.) : 1.35;
  r = stop ? vec2(big - .8, big + .8) : vec2(1., 1.7); reach = r.y + 1.;
  vec3 dark = vec3(.102,.086,.051), brown = vec3(.29,.204,.039);
  fill = !stop ? brown : done ? dark : mix(vec3(1.), vec3(.875,.725,.333), abs(s.x - hot) < .5 ? glow : 0.); ring = stop && !done ? brown : vec3(1.,.992,.957);
  bool off = stop ? p.z < .02 || abs(s.x - here) < .5 : done || behind(p); // today's stop has the learner's portrait on it
  gl_PointSize = reach * 2. * px; gl_Position = off ? vec4(2., 2., 2., 1.) : clip(onScreen(p)); }`;
const DOT_FRAG = `precision highp float;
uniform float px, show; varying vec2 r; varying float reach; varying vec3 fill, ring;
void main(){ float d = length(gl_PointCoord - .5) * 2. * reach * px;
  float k = clamp(r.y * px + .5 - d, 0., 1.) * show; gl_FragColor = vec4(mix(ring, fill, clamp(r.x * px + .5 - d, 0., 1.)) * k, k); }`;

/** Points for the route through `stops`: a ribbon (two vertices a point, so the card can widen it) and dots, then the stops themselves. */
function shapes(stops) {
  const ribbon = []; const order = []; const dots = [];
  for (let i = 0; i < stops.length - 1; i++) {
    const way = flight(stops[i], stops[i + 1]); const n = Math.max(6, Math.ceil(way.angle / 0.025)); const p = Array.from({ length: n + 1 }, (_, j) => way(j / n));
    p.forEach((b, j) => {
      const k = ribbon.length / 11;
      for (const side of [-1, 1]) ribbon.push(...(p[j - 1] || b), ...b, ...(p[j + 1] || b), side, i + j / n);
      if (j) order.push(k - 2, k - 1, k, k, k - 1, k + 1);
    });
    const m = Math.round(way.angle / 0.014);
    for (let j = 0; j < m; j++) dots.push(...way((j + 0.5) / m), i + (j + 0.5) / m, 0);
  }
  const small = dots.length / 5;
  stops.forEach((s, i) => dots.push(...spot(s), i, 1));
  return { ribbon: new Float32Array(ribbon), order: new Uint16Array(order), dots: new Float32Array(dots), small, all: dots.length / 5 };
}

const picture = async (u) => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

/** Resolves to { draw(u), chart(stops) }: u = { w, h, cam: [x, y, r], rot: [tilt, turn], t, dark, calm, px, trip: [show, head, here, hot, glow] or null };
 *  chart() hands over the stops of the journey once. Rejects when there is no usable graphics card. */
export async function makeRenderer(canvas) {
  const pictures = Promise.all([picture('/img/earth.webp'), picture('/img/ripples.webp')]);
  pictures.catch(() => {}); // reported below, once the card is known to work
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('no WebGL');
  let earth = null; let line = null; let dot = null; let full = null; let route = null; let stops = null;
  const buffer = (data, kind = gl.ARRAY_BUFFER) => { const b = gl.createBuffer(); gl.bindBuffer(kind, b); gl.bufferData(kind, data, gl.STATIC_DRAW); return b; };
  /** Compiles a program without blocking; the result holds its uniform places by name, its inputs are numbered in the order given. */
  async function program(vert, frag, inputs) {
    const par = gl.getExtension('KHR_parallel_shader_compile');
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    const pr = gl.createProgram(); const fs = sh(gl.FRAGMENT_SHADER, frag); const vs = sh(gl.VERTEX_SHADER, vert);
    gl.attachShader(pr, vs); gl.attachShader(pr, fs); inputs.forEach((n, i) => gl.bindAttribLocation(pr, i, n)); gl.linkProgram(pr);
    while (par && !gl.isContextLost() && !gl.getProgramParameter(pr, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 12)); // asking for the result early would block
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(vs) || gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(pr) || 'link failed');
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS); i++) { const { name } = gl.getActiveUniform(pr, i); at[name] = gl.getUniformLocation(pr, name); }
    return { pr, at };
  }
  async function build() {
    const made = await Promise.all([program(VERT, FRAG, ['p']), program(LINE_VERT, LINE_FRAG, ['a', 'b', 'c', 's']), program(DOT_VERT, DOT_FRAG, ['b', 's'])]);
    const [img, ripples] = await pictures;
    gl.useProgram(made[0].pr);
    full = buffer(new Float32Array([-1, -1, 3, -1, -1, 3]));
    [[img, gl.CLAMP_TO_EDGE], [ripples, gl.REPEAT]].forEach(([pic, wrap], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    });
    gl.uniform1i(made[0].at.map, 0); gl.uniform1i(made[0].at.nz, 1);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    [earth, line, dot] = made;
    if (stops) chart(stops);
  }
  function chart(list) {
    stops = list; // kept for when everything has to be built again
    if (!earth) return;
    const s = shapes(stops);
    route = { ribbon: buffer(s.ribbon), order: buffer(s.order, gl.ELEMENT_ARRAY_BUFFER), length: s.order.length, dots: buffer(s.dots), small: s.small, all: s.all };
  }
  // the driver can drop everything when the laptop sleeps or the graphics driver restarts: build it again
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); earth = route = null; });
  canvas.addEventListener('webglcontextrestored', () => { build().catch((e) => console.error('earth:', e.message)); });
  await build();

  /** Switch to a program and feed it from a buffer of `width` numbers a vertex: sizes[i] of them go to input i. */
  function use(p, u, buf, width, sizes) {
    gl.useProgram(p.pr); gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    let from = 0; sizes.forEach((n, i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, width * 4, from * 4); from += n; });
    gl.uniform2f(p.at.res, u.w, u.h); gl.uniform3f(p.at.cam, ...u.cam); gl.uniform2f(p.at.rot, ...u.rot);
  }
  function journey(u) {
    const [show, head, here, hot, glow] = u.trip;
    gl.enable(gl.BLEND);
    use(dot, u, route.dots, 5, [3, 2]);
    gl.uniform1f(dot.at.px, u.px); gl.uniform1f(dot.at.show, show); gl.uniform1f(dot.at.head, head); gl.uniform1f(dot.at.here, here); gl.uniform1f(dot.at.hot, hot); gl.uniform1f(dot.at.glow, glow);
    gl.drawArrays(gl.POINTS, 0, route.small);
    use(line, u, route.ribbon, 11, [3, 3, 3, 2]); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, route.order);
    gl.uniform1f(line.at.px, u.px); gl.uniform1f(line.at.show, show); gl.uniform1f(line.at.head, head);
    for (const [wide, ink] of [[6, [1, 0.992, 0.957]], [3, [0.102, 0.086, 0.051]]]) { gl.uniform1f(line.at.wide, wide); gl.uniform3f(line.at.ink, ...ink); gl.drawElements(gl.TRIANGLES, route.length, gl.UNSIGNED_SHORT, 0); }
    use(dot, u, route.dots, 5, [3, 2]);
    gl.drawArrays(gl.POINTS, route.small, route.all - route.small);
    gl.disable(gl.BLEND);
  }
  function draw(u) {
    if (!earth) return false;
    if (canvas.width !== u.w || canvas.height !== u.h) { canvas.width = u.w; canvas.height = u.h; }
    gl.viewport(0, 0, u.w, u.h);
    use(earth, u, full, 2, [2]);
    gl.uniform1f(earth.at.t, u.t); gl.uniform1f(earth.at.dark, u.dark); gl.uniform1f(earth.at.calm, u.calm);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    if (u.trip && route) journey(u);
    return true;
  }
  return { draw, chart };
}
