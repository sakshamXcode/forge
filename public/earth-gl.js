// Draws the planet on a canvas. It runs in a worker (earth-worker.js), because waking the graphics card can take seconds after a
// cold start and would freeze the page; browsers without canvas workers run it on the page itself.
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

const picture = async (u) => createImageBitmap(await (await fetch(u)).blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });

/** Resolves to draw(u), u = { w, h, cam: [x, y, r], rot: [tilt, turn], t, dark, calm }. Rejects when there is no usable graphics card. */
export async function makeRenderer(canvas) {
  const pictures = Promise.all([picture('/img/earth.webp'), picture('/img/ripples.webp')]);
  pictures.catch(() => {}); // reported below, once the card is known to work
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, powerPreference: 'low-power' });
  if (!gl) throw new Error('no WebGL');
  const NAMES = ['res', 'cam', 'rot', 't', 'dark', 'calm', 'map', 'nz'];
  let U = null;
  async function build() {
    const par = gl.getExtension('KHR_parallel_shader_compile');
    const sh = (type, src) => { const x = gl.createShader(type); gl.shaderSource(x, src); gl.compileShader(x); return x; };
    const pr = gl.createProgram();
    const fs = sh(gl.FRAGMENT_SHADER, FRAG);
    gl.attachShader(pr, sh(gl.VERTEX_SHADER, VERT)); gl.attachShader(pr, fs); gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr);
    while (par && !gl.isContextLost() && !gl.getProgramParameter(pr, par.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 12)); // asking for the result early would block
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(pr) || 'link failed');
    const [img, ripples] = await pictures;
    gl.useProgram(pr);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    [[img, gl.CLAMP_TO_EDGE], [ripples, gl.REPEAT]].forEach(([pic, wrap], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pic);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    });
    const at = Object.fromEntries(NAMES.map((k) => [k, gl.getUniformLocation(pr, k)]));
    gl.uniform1i(at.map, 0); gl.uniform1i(at.nz, 1);
    U = at;
  }
  // the driver can drop everything when the laptop sleeps or the graphics driver restarts: build it again
  canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); U = null; });
  canvas.addEventListener('webglcontextrestored', () => { build().catch((e) => console.error('earth:', e.message)); });
  await build();
  return (u) => {
    if (!U) return false;
    if (canvas.width !== u.w || canvas.height !== u.h) { canvas.width = u.w; canvas.height = u.h; }
    gl.viewport(0, 0, u.w, u.h);
    gl.uniform2f(U.res, u.w, u.h); gl.uniform3f(U.cam, ...u.cam); gl.uniform2f(U.rot, ...u.rot);
    gl.uniform1f(U.t, u.t); gl.uniform1f(U.dark, u.dark); gl.uniform1f(U.calm, u.calm);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return true;
  };
}
