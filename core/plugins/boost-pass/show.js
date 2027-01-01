"use strict";

/**
 * The pass's own decals on a graphics card (game window): moving on a car that turns, as small pictures for the cards, and
 * as the files the garage and Rocket League need. The shaders are the very ones Rocket League runs (art/lib.js), the car is
 * the player's own (car-presets/body-mesh.js).
 *
 *   RLC.passDecals = {
 *     is(id), fits(body)          is it one of ours? can this car wear them?
 *     make(id)                    draws it for its car when that has not happened yet -> Promise<boolean>
 *     thumb(key)                  it on an Octane, a small picture -> Promise<data URL | null>
 *     stage(host)                 { show(key, body?), turn(dx), stop() }: live, turning
 *   }
 */
module.exports = function activate(ctx) {
  if (typeof document === "undefined" || typeof RLC === "undefined") return;
  const OCTANE = 23;
  const SIDE = 1024;
  const THUMB = [512, 300];
  /** what a standing picture takes for the numbers Rocket League gives: goals (not known), boost, speed, goals in the match (art/ranked) */
  const STILL = [-1, 0.62, 0.35, 2];
  const invoke = (a, p) => ctx.invoke(a, p);

  // ------------------------------------------------------------------ data

  /** ten signs of a decal's number -> the design */
  let pres = {};
  const known = invoke("known").then((r) => (pres = (r && r.pres) || {}), () => null);
  const keyOf = (id) => (/^[0-9a-f]{16}$/.test(String(id)) ? pres[String(id).slice(0, 10)] || null : null);
  const bodyOf = (id) => parseInt(String(id).slice(10), 16);

  const once = (fn) => {
    const had = new Map();
    return (k) => {
      if (!had.has(k)) {
        const p = fn(k);
        had.set(k, p);
        // what did not work is asked again: Rocket League's folder or the item list may come later
        p.then((v) => v || had.delete(k), () => had.delete(k));
      }
      return had.get(k);
    };
  };
  const bytes = (b64) => {
    const s = atob(b64), u = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
    return u;
  };
  const inflate = async (u) => new Uint8Array(await new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).arrayBuffer());
  const design = once((key) => invoke("design", { key }));
  const atlas = once(() => invoke("atlas").then((b) => (b ? inflate(bytes(b)) : null)));
  const part = (x) => x && { position: new Float32Array(bytes(x.position).buffer), normal: new Int8Array(bytes(x.normal).buffer), uv: new Float32Array(bytes(x.uv).buffer), index: new Uint32Array(bytes(x.index).buffer) };
  const loadCar = async (body) => {
    const [mesh, maps] = await Promise.all([RLC.invoke("car-presets", "bodyMesh", { body }), invoke("car", { body })]);
    if (!mesh || !mesh.skin || !maps) return null;
    return { body, skin: part(mesh.skin), rest: part(mesh.rest), wheels: mesh.wheels || [], maps: await Promise.all(maps.maps.map((m) => inflate(bytes(m)))) };
  };
  /** the last three cars stay: their shape and maps are 20 MB each */
  const cars = new Map();
  function carOf(body) {
    let p = cars.get(body);
    if (p) cars.delete(body);
    else {
      p = loadCar(body).catch((e) => (ctx.log.warn("the pass's decals on car " + body + ": " + (e && e.message)), null));
      p.then((c) => c || cars.delete(body));
    }
    cars.set(body, p);
    if (cars.size > 3) cars.delete(cars.keys().next().value);
    return p;
  }

  // ------------------------------------------------------------------ the graphics card

  const VERT = "void main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }";
  // (flip: the height of the floor and whether this is the mirror image in it)
  const CAR_V = "layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec2 u; uniform mat4 m; uniform vec2 flip; out vec3 N, P; out vec2 U; void main() { N = n; P = p; U = u; gl_Position = m * vec4(p.x, flip.y > .5 ? 2. * flip.x - p.y : p.y, p.z, 1.0); }";
  // a dark studio: one wide soft box above, a narrow strip on each side, a floor that takes the light away
  const CAR_F = `precision highp float; in vec3 N, P; in vec2 U; out vec4 c; uniform sampler2D t; uniform vec3 eye; uniform int kind; uniform vec2 flip;
float strip(float x, float a, float b, float soft) { return smoothstep(a - soft, a + soft, x) * (1. - smoothstep(b - soft, b + soft, x)); }
vec3 studio(vec3 d, float soft) {
  float side = sign(eye.z);
  vec3 s = mix(vec3(.012, .013, .016), vec3(.075, .082, .1), smoothstep(-.05, .8, d.y));
  vec2 top = d.xz / max(d.y, .001);
  if (d.y > 0.) s += vec3(1.5, 1.46, 1.4) * strip(top.x, -1.5, 1.3, .1 + soft) * strip(top.y * side, -.35, .55, .08 + soft);
  s += vec3(.75, .84, 1.) * strip(d.y, .1, .24, .04 + soft * .5) * smoothstep(.05, .5, d.z * side);
  return s + vec3(1.1, .98, .86) * strip(d.y, .12, .4, .05 + soft * .5) * smoothstep(.72, .92, -d.x);
}
vec3 film(vec3 x) { return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.); }
void main() {
  vec3 n = normalize(N), v = normalize(eye - P); if (dot(n, v) < 0.) n = -n;
  vec3 r = reflect(-v, n), l = normalize(vec3(.2, .85, .5 * sign(eye.z))); float d = max(dot(n, l), 0.), e = max(dot(n, v), 0.), f = pow(1. - e, 5.), k0 = smoothstep(flip.x - 2., flip.x + 26., P.y); vec3 k;
  float shade = mix(.45, 1., k0) * (.75 + .25 * smoothstep(-.6, .4, n.y));
  if (kind == 0) { vec3 a = pow(texture(t, U).rgb, vec3(2.2)); k = a * (.5 + .72 * d) * shade + studio(r, .05) * (.045 + .6 * f) * shade; }
  else if (kind == 1) k = (vec3(.022, .023, .026) * (.35 + d) + studio(r, .28) * (.10 + .45 * f)) * shade;
  else {
    float q = U.x, a = U.y;
    if (q > .665) { float edge = strip(q, .70, .715, .004) * .5 + strip(q, .93, .94, .004) * .4; k = vec3(.011, .011, .012) * (.4 + d) + studio(r, .45) * (.018 + .12 * f) + edge * .01; if (q > .985) k *= .7 + .5 * step(.5, fract(a * 7.64)); }
    else {
      float w = abs(fract(a * 5. / 6.28318 + .5) - .5) * 6.28318 / 5. * q, bar = 1. - smoothstep(.07, .085, abs(w - .055 - .06 * q)), ring = smoothstep(.585, .6, q), hub = 1. - smoothstep(.15, .165, q);
      float metal = max(max(bar, ring), hub); k = mix(vec3(.004), vec3(.10, .104, .115) * (.35 + d) + studio(r, .16) * (.34 + .5 * f), metal); k *= mix(1., .45, strip(q, .165, .2, .01));
    }
    k *= shade;
  }
  k = pow(film(k * 1.18), vec3(1. / 2.2));
  float o = flip.y > .5 ? .30 * exp(-max(P.y - flip.x, 0.) / 17.) : 1.;
  c = vec4(k * o, o);
}`;
  // the floor: the shadow under the car and a little of the theme's light around it
  const FLOOR_V = "uniform mat4 m; uniform vec4 at; out vec2 q; void main() { q = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; gl_Position = m * vec4(q.x * at.x * 2.2 + at.w, at.z, q.y * at.y * 2.8, 1.); }";
  const FLOOR_F = "precision highp float; in vec2 q; out vec4 c; uniform vec3 tint; void main() { vec2 p = q * vec2(2.2, 2.8); vec2 b = max(abs(p) - vec2(.62, .5), 0.); float s = exp(-dot(b, b) * 9.) * .86, g = pow(max(0., 1. - length(q)), 2.) * .22; c = vec4(tint * g * (1. - s), max(s, g * .35) * (1. - smoothstep(.8, 1., length(q)))); }";
  const EYE = { yaw: 48, pitch: 15, fov: 31 };

  /** a drawing place of its own @param {HTMLCanvasElement} canvas */
  function painter(canvas, alpha) {
    const g = canvas.getContext("webgl2", { alpha, antialias: true, premultipliedAlpha: true, preserveDrawingBuffer: !alpha });
    if (!g) return null;
    const FX = noise();
    if (!FX) return null;
    const an = g.getExtension("EXT_texture_filter_anisotropic"), quiet = g.getExtension("KHR_parallel_shader_compile");
    g.getExtension("OES_texture_float_linear");
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    const texture = (kind, put) => {
      const x = g.createTexture();
      g.activeTexture(g.TEXTURE15);
      g.bindTexture(kind, x);
      put();
      for (const q of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(kind, q, g.LINEAR);
      for (const q of kind === g.TEXTURE_3D ? [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T, g.TEXTURE_WRAP_R] : [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(kind, q, kind === g.TEXTURE_3D ? g.REPEAT : g.CLAMP_TO_EDGE);
      return x;
    };
    const cloud = texture(g.TEXTURE_3D, () => g.texImage3D(g.TEXTURE_3D, 0, g.R16F, 64, 64, 64, 0, g.RED, g.HALF_FLOAT, FX));
    /** links without holding up the page where the browser can */
    async function program(vert, frag) {
      const p = g.createProgram(), list = [[g.VERTEX_SHADER, vert], [g.FRAGMENT_SHADER, frag]].map(([kind, text]) => {
        const s = g.createShader(kind);
        g.shaderSource(s, "#version 300 es\n" + text);
        g.compileShader(s);
        g.attachShader(p, s);
        return s;
      });
      g.linkProgram(p);
      for (let i = 0; quiet && i < 400 && !g.getProgramParameter(p, quiet.COMPLETION_STATUS_KHR); i++) await new Promise((r) => setTimeout(r, 15));
      if (!g.getProgramParameter(p, g.LINK_STATUS)) {
        const why = list.map((s) => g.getShaderInfoLog(s)).join(" ").trim() || g.getProgramInfoLog(p);
        throw new Error("shader: " + String(why).slice(0, 300));
      }
      list.forEach((s) => g.deleteShader(s));
      return p;
    }
    const u = (p, n) => g.getUniformLocation(p, n);
    const frame = g.createFramebuffer();
    /** @type {any} */ let look = null, held = null, sheet = null, sheetSide = 0;
    const carProgram = program(CAR_V, CAR_F), floorProgram = program(FLOOR_V, FLOOR_F), nothing = g.createVertexArray();
    const buffers = (P, N, U, I) => {
      const va = g.createVertexArray();
      g.bindVertexArray(va);
      const made = [[P, 3, P instanceof Float32Array ? g.FLOAT : 0], [N, 3, N instanceof Int8Array ? g.BYTE : g.FLOAT], [U, 2, g.FLOAT]].map(([a, n, type], i) => {
        const b = g.createBuffer();
        g.bindBuffer(g.ARRAY_BUFFER, b);
        g.bufferData(g.ARRAY_BUFFER, a, g.STATIC_DRAW);
        g.enableVertexAttribArray(i);
        g.vertexAttribPointer(i, n, type || g.FLOAT, type === g.BYTE, 0, 0);
        return b;
      });
      const e = g.createBuffer();
      g.bindBuffer(g.ELEMENT_ARRAY_BUFFER, e);
      g.bufferData(g.ELEMENT_ARRAY_BUFFER, I, g.STATIC_DRAW);
      g.bindVertexArray(null);
      return { va, n: I.length, drop: () => (g.deleteVertexArray(va), [...made, e].forEach((b) => g.deleteBuffer(b))) };
    };
    /** a wheel turned from its outline: [how far out, how deep], the rim lies behind the tyre's wall */
    const OUTLINE = [[0, -0.3], [0.16, -0.24], [0.2, -0.36], [0.58, -0.3], [0.6, -0.1], [0.66, -0.08], [0.67, -0.08], [0.74, 0], [0.9, -0.01], [0.965, -0.09], [0.99, -0.24], [1, -0.5], [1, -1]];
    function wheels(list) {
      const P = [], N = [], U = [], I = [], ring = 56, n = OUTLINE.length;
      for (const q of list) for (const s of [-1, 1]) {
        const b = P.length / 3, half = q.w / 2;
        const nor = OUTLINE.map((_, i) => { const [a, c] = [OUTLINE[Math.max(0, i - 1)], OUTLINE[Math.min(n - 1, i + 1)]], dr = (c[0] - a[0]) * q.r, dz = (c[1] - a[1]) * half, l = Math.hypot(dr, dz) || 1; return [-dz / l, dr / l]; });
        for (let i = 0; i <= ring; i++) {
          const a = (i / ring) * 6.28318, [x, y] = [Math.cos(a), Math.sin(a)];
          OUTLINE.forEach(([r, z], j) => {
            P.push(q.at[0] + x * r * q.r, q.at[1] + y * r * q.r, q.at[2] + s * half * (1 + z)); N.push(x * nor[j][0], y * nor[j][0], s * nor[j][1]); U.push(r, a);
            if (i < ring && j < n - 1) { const k = b + i * n + j; I.push(k, k + 1, k + n, k + 1, k + n, k + n + 1); }
          });
        }
      }
      return I.length ? buffers(new Float32Array(P), new Float32Array(N), new Float32Array(U), new Uint32Array(I)) : null;
    }
    async function setCar(car) {
      if (held && held.car === car) return;
      const pics = await atlas(0);
      if (!pics) throw new Error("no atlas");
      if (held) held.parts.forEach(([b]) => b.drop()), held.maps.forEach((x) => g.deleteTexture(x));
      const wide = new Uint16Array(car.maps[3].buffer), place = Float32Array.from(wide, (v) => v / 65535);
      const maps = [car.maps[0], car.maps[1], car.maps[2], null, pics].map((m, i) => texture(g.TEXTURE_2D, () => (i === 3 ? g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, 512, 512, 0, g.RGBA, g.FLOAT, place) : g.texImage2D(g.TEXTURE_2D, 0, g.RGBA8, SIDE, SIDE, 0, g.RGBA, g.UNSIGNED_BYTE, m))));
      const P = car.skin.position;
      const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
      for (let i = 0; i < P.length; i++) (lo[i % 3] = Math.min(lo[i % 3], P[i])), (hi[i % 3] = Math.max(hi[i % 3], P[i]));
      const w = wheels(car.wheels);
      const floor = car.wheels.length ? Math.min(...car.wheels.map((q) => q.at[1] - q.r)) : lo[1];
      held = { car, maps, floor, half: [(hi[0] - lo[0]) / 2, (hi[2] - lo[2]) / 2, (lo[0] + hi[0]) / 2], mid: [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2 - 4, 0], long: hi[0] - lo[0], parts: [[buffers(P, car.skin.normal, car.skin.uv, car.skin.index), 0], ...(car.rest ? [[buffers(car.rest.position, car.rest.normal, car.rest.uv, car.rest.index), 1]] : []), ...(w ? [[w, 2]] : [])] };
    }
    async function setDesign(key) {
      if (look && look.key === key) return;
      const d = await design(key);
      if (!d) throw new Error("no such design");
      const names = [0, 1, 2, 3, 4].map((i) => `uniform sampler2D i${i}; vec4 fxMap${i}(vec2 uv) { return textureLod(i${i}, uv, 0.0); } vec4 fxPoint${i}(vec2 uv) { return texelFetch(i${i}, ivec2(uv * vec2(textureSize(i${i}, 0))), 0); }\n`).join("");
      const p = await program(VERT, `precision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D; out vec4 c; uniform float now, side; uniform vec4 live; uniform sampler3D dfNoise;\nfloat fxGoals() { return live.x; } float fxBoost() { return live.y; } float fxSpeed() { return live.z; } float fxScored() { return live.w; } float fxNoise(vec3 cell) { return texture(dfNoise, cell / 8.0).r; } float fxAngle(float y, float x) { return atan(y, x); }\n${names}${d.text}\nvoid main() { c = vec4(clamp(design(gl_FragCoord.xy / side, now, 1.0), 0.0, 1.0), 1.0); }`);
      if (look) g.deleteProgram(look.p);
      look = { key, d, p };
    }
    /** the picture for a moment (0..1 of the loop), side x side; live: goals, boost, speed, goals in the match (art/ranked) */
    function paint(at, side, live = STILL) {
      if (!sheet || sheetSide !== side) {
        if (sheet) g.deleteTexture(sheet);
        sheet = g.createTexture();
        sheetSide = side;
        g.activeTexture(g.TEXTURE15);
        g.bindTexture(g.TEXTURE_2D, sheet);
        g.texStorage2D(g.TEXTURE_2D, Math.log2(side) + 1, g.RGBA8, side, side);
        g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.LINEAR_MIPMAP_LINEAR);
        if (an) g.texParameterf(g.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
        g.bindFramebuffer(g.FRAMEBUFFER, frame);
        g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, sheet, 0);
      }
      const { p } = look;
      g.bindFramebuffer(g.FRAMEBUFFER, frame);
      g.viewport(0, 0, side, side);
      g.disable(g.DEPTH_TEST);
      g.disable(g.BLEND);
      g.useProgram(p);
      g.activeTexture(g.TEXTURE0);
      g.bindTexture(g.TEXTURE_3D, cloud);
      g.uniform1i(u(p, "dfNoise"), 0);
      held.maps.forEach((x, i) => (g.activeTexture(g.TEXTURE1 + i), g.bindTexture(g.TEXTURE_2D, x), g.uniform1i(u(p, "i" + i), i + 1)));
      g.uniform1f(u(p, "now"), at);
      g.uniform1f(u(p, "side"), side);
      g.uniform4fv(u(p, "live"), live);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
    }
    /** the car as big as the canvas, seen from yaw */
    async function show(yaw, eye = EYE, tint = null) {
      const [p, fp] = await Promise.all([carProgram, floorProgram]);
      if (!held || !sheet) return;
      const [w, h] = [canvas.width, canvas.height], y = yaw / 57.2958, a = eye.pitch / 57.2958, D = 330, c = held.mid;
      const e = [c[0] + D * Math.cos(a) * Math.cos(y), c[1] + D * Math.sin(a), c[2] + D * Math.cos(a) * Math.sin(y)];
      const unit = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); }, cross = (m, n) => [m[1] * n[2] - m[2] * n[1], m[2] * n[0] - m[0] * n[2], m[0] * n[1] - m[1] * n[0]], dot = (m, n) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
      const F = unit(c.map((v, i) => v - e[i])), R = unit(cross(F, [0, 1, 0])), U = cross(R, F);
      const V = [R[0], U[0], -F[0], 0, R[1], U[1], -F[1], 0, R[2], U[2], -F[2], 0, -dot(R, e), -dot(U, e), dot(F, e), 1];
      const q = Math.min(1 / Math.tan((eye.fov * 0.62) / 2 / 57.2958), ((w / h) * 330 * 2) / (held.long * 1.14)), P = [q / (w / h), 0, 0, 0, 0, q, 0, 0, 0, 0, 750 / -650, -1, 0, 0, (2 * 700 * 50) / -650, 0], M = [];
      for (let col = 0; col < 4; col++) for (let row = 0; row < 4; row++) M.push([0, 1, 2, 3].reduce((s, k) => s + P[k * 4 + row] * V[col * 4 + k], 0));
      g.activeTexture(g.TEXTURE15);
      g.bindTexture(g.TEXTURE_2D, sheet);
      g.generateMipmap(g.TEXTURE_2D);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      g.viewport(0, 0, w, h);
      g.clearColor(0, 0, 0, 0);
      g.clear(g.COLOR_BUFFER_BIT | g.DEPTH_BUFFER_BIT);
      const body = (/** @type {boolean} */ mirror) => {
        g.useProgram(p);
        g.uniformMatrix4fv(u(p, "m"), false, M);
        g.uniform2f(u(p, "flip"), held.floor, mirror ? 1 : 0);
        g.uniform3f(u(p, "eye"), e[0], mirror ? 2 * held.floor - e[1] : e[1], e[2]);
        g.uniform1i(u(p, "t"), 15);
        for (const [b, kind] of held.parts) {
          g.uniform1i(u(p, "kind"), kind);
          g.bindVertexArray(b.va);
          g.drawElements(g.TRIANGLES, b.n, g.UNSIGNED_INT, 0);
        }
      };
      g.enable(g.DEPTH_TEST);
      if (tint) {
        body(true);
        g.disable(g.DEPTH_TEST);
        g.enable(g.BLEND);
        g.blendFunc(g.ONE, g.ONE_MINUS_SRC_ALPHA);
        g.useProgram(fp);
        g.uniformMatrix4fv(u(fp, "m"), false, M);
        g.uniform4f(u(fp, "at"), held.half[0], held.half[1], held.floor, held.half[2]);
        g.uniform3fv(u(fp, "tint"), tint);
        g.bindVertexArray(nothing);
        g.drawArrays(g.TRIANGLE_STRIP, 0, 4);
        g.disable(g.BLEND);
        g.enable(g.DEPTH_TEST);
        g.clear(g.DEPTH_BUFFER_BIT);
      }
      body(false);
      g.bindVertexArray(null);
    }
    /** the picture as a canvas, top row first */
    function sheetCanvas(side) {
      const px = new Uint8Array(side * side * 4);
      g.bindFramebuffer(g.FRAMEBUFFER, frame);
      g.readPixels(0, 0, side, side, g.RGBA, g.UNSIGNED_BYTE, px);
      g.bindFramebuffer(g.FRAMEBUFFER, null);
      const c = document.createElement("canvas");
      c.width = c.height = side;
      c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(px.buffer), side, side), 0, 0);
      return c;
    }
    return { setCar, setDesign, paint, show, sheetCanvas, design: () => look && look.d, lost: () => g.isContextLost(), stop: () => { const x = g.getExtension("WEBGL_lose_context"); if (x) x.loseContext(); } };
  }
  /** the noise of the moving decals (car-presets/decal-fx.js), the same as in Rocket League */
  let box = null;
  const noise = () => box || (RLC.decalNoise ? (box = RLC.decalNoise()) : null);

  // ------------------------------------------------------------------ pictures and files, one after the other

  let line = Promise.resolve();
  /** @type {any} */ let desk = null;
  const queue = (fn) => {
    const p = line.then(fn);
    line = p.then(() => new Promise((r) => setTimeout(r, 8)), () => null);
    return p;
  };
  function bench() {
    if (desk && !desk.p.lost()) return desk;
    const canvas = document.createElement("canvas");
    [canvas.width, canvas.height] = THUMB;
    const p = painter(canvas, true);
    if (!p) throw new Error("no WebGL 2");
    return (desk = { canvas, p });
  }
  const urlOf = (canvas, type, q) => canvas.toDataURL(type || "image/png", q);
  /** when a moving one looks best standing still */
  const moment = (d) => (typeof d.at === "number" ? d.at : 0.12);

  const thumb = once((key) => queue(async () => {
    const had = await invoke("thumb", { key });
    if (had) return had;
    const car = await carOf(OCTANE);
    if (!car) return null;
    const { canvas, p } = bench();
    await p.setCar(car);
    await p.setDesign(key);
    p.paint(moment(p.design()), SIDE);
    await p.show(EYE.yaw);
    // (what the canvas shows is gone after this turn)
    const small = document.createElement("canvas");
    [small.width, small.height] = THUMB;
    small.getContext("2d").drawImage(canvas, 0, 0);
    const url = urlOf(small);
    invoke("keep", { key, thumb: url }).catch(() => null);
    return url;
  }));
  const make = once((id) => known.then(() => queue(async () => {
    const [key, body] = [keyOf(id), bodyOf(id)];
    if (!key) return false;
    if (await invoke("made", { key, body })) return true;
    const car = await carOf(body);
    if (!car) return false;
    const { p } = bench();
    await p.setCar(car);
    await p.setDesign(key);
    const d = p.design();
    // one that stands still is drawn as sharp as Rocket League takes it, one that moves only needs a picture for weak PCs
    const side = d.anim ? SIDE : 2048;
    p.paint(moment(d), side);
    const sheet = p.sheetCanvas(side);
    const full = document.createElement("canvas"), small = document.createElement("canvas");
    full.width = full.height = 2048;
    small.width = small.height = SIDE;
    full.getContext("2d").drawImage(sheet, 0, 0, 2048, 2048);
    small.getContext("2d").drawImage(sheet, 0, 0, SIDE, SIDE);
    const r = await invoke("keep", { key, body, picture: urlOf(full), share: urlOf(small, "image/webp", 0.82) });
    return !!(r && r.ok);
  })));

  // ------------------------------------------------------------------ the car that turns

  const lite = () => document.documentElement.classList.contains("rlc-lite") || !!document.querySelector("#ig.lite");
  /** @param {HTMLElement} host */
  function stage(host) {
    const canvas = document.createElement("canvas");
    canvas.className = "bpa-3d";
    host.replaceChildren(canvas);
    const p = painter(canvas, true);
    let live = STILL, yaw = EYE.yaw, push = 0, tint = [0.2, 0.24, 0.3], gone = 0, on = !!p, ready = false, asked = 0, last = 0, clock = 0, busy = false;
    const size = () => {
      const k = Math.min(window.devicePixelRatio || 1, 1.5), w = Math.max(2, Math.round(host.clientWidth * k)), h = Math.max(2, Math.round(host.clientHeight * k));
      if (canvas.width !== w || canvas.height !== h) (canvas.width = w), (canvas.height = h);
    };
    async function draw(now) {
      if (!on) return;
      // (a page that is drawn again takes it out and puts it back)
      if (host.isConnected) gone = 0;
      else if (last && !gone) gone = now;
      else if (gone && now - gone > 3000) return stop();
      const dt = Math.min(0.1, last ? (now - last) / 1000 : 0);
      last = now;
      if (ready && !busy && !document.hidden) {
        busy = true;
        const d = p.design(), still = lite();
        clock += still ? 0 : dt;
        yaw += still ? 0 : dt * 9 + push;
        push *= 0.9;
        try {
          size();
          p.paint(d.anim ? (clock / d.loop + moment(d)) % 1 : moment(d), SIDE, live);
          await p.show(yaw, EYE, tint);
        } catch (e) {
          on = false;
        }
        busy = false;
        if (still) ready = false; // drawn once, until something changes
      }
      requestAnimationFrame(draw);
    }
    async function show(key, body = OCTANE) {
      const mine = ++asked;
      if (!p) return false;
      const car = await carOf(body);
      if (!car || mine !== asked || !on) return false;
      await p.setCar(car);
      await p.setDesign(key);
      if (mine !== asked) return false;
      ready = true;
      host.classList.add("there");
      return true;
    }
    function stop() {
      if (!on) return;
      on = false;
      p.stop();
      canvas.remove();
    }
    if (p) requestAnimationFrame(draw);
    return { ok: !!p, on: () => on, live: (/** @type {number[]} */ v) => void (live = v), tint: (hex) => void (tint = [1, 3, 5].map((i) => Math.pow(parseInt(String(hex).slice(i, i + 2), 16) / 255 || 0, 1.6))), show: (k, b) => show(k, b).catch((e) => (ctx.log.warn("the car of the pass: " + (e && e.message)), false)), turn: (dx) => void (push = dx * 0.6), stop };
  }

  // ------------------------------------------------------------------ for the garage and the page

  const locked = new Map();
  /** can this car wear them? yes until Rocket League's files say no */
  function fits(body) {
    if (!locked.has(body)) {
      locked.set(body, true);
      invoke("fits", { body }).then((ok) => ok === false && locked.set(body, false), () => locked.delete(body));
    }
    return locked.get(body);
  }
  /** @type {any} */ (RLC).passDecals = { is: (id) => !!keyOf(id), fits, make: (id) => make(id), thumb: (key) => thumb(key), stage, OCTANE };
  // somebody wears one that was never drawn for this car: a preset from another PC, a friend
  ctx.on("draw", (x) => x && x.id && make(x.id));
};
