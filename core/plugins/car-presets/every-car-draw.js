"use strict";

/**
 * The standing picture of a moving design on a car it was not made for (every-car.js), drawn on the graphics card by the
 * very shader Rocket League runs: for the garage, for PCs that show no moving decals, and small for friends.
 *
 * draw(rld: Uint8Array, at) -> { full, small: canvases 2048 and 1024 } ; throws when this PC cannot
 */

const SIDE = 2048;
/** where in its loop a design stands still */
const AT = 0.12;
const VERT = "#version 300 es\nvoid main() { gl_Position = vec4(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0, 0.0, 1.0); }";
const KINDS = /** @type {Record<string, number>} */ ({ r8: 1, rg8: 2, rgba8: 4, rgba16: 8 });

/** @param {Uint8Array} rld @param {number} at 0..1 of its loop @param {Uint16Array} noise decal-fx.js halfBox() */
function draw(rld, at, noise) {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIDE;
  const g = canvas.getContext("webgl2", { alpha: false, antialias: false, preserveDrawingBuffer: true });
  if (!g) throw new Error("no WebGL 2");
  try {
    const view = new DataView(rld.buffer, rld.byteOffset, rld.byteLength), text = (/** @type {number} */ o) => new TextDecoder().decode(rld.subarray(o + 4, o + 4 + view.getUint32(o, true)));
    let o = 4;
    const head = JSON.parse(text(o));
    o += 4 + view.getUint32(o, true);
    const shader = text(o);
    o += 4 + view.getUint32(o, true);
    g.getExtension("OES_texture_float_linear");
    g.pixelStorei(g.UNPACK_ALIGNMENT, 1);
    const p = g.createProgram(), names = [0, 1, 2, 3, 4].map((i) => `uniform sampler2D i${i}; vec4 fxMap${i}(vec2 uv) { return textureLod(i${i}, uv, 0.0); } vec4 fxPoint${i}(vec2 uv) { return texelFetch(i${i}, ivec2(uv * vec2(textureSize(i${i}, 0))), 0); } vec4 fxWrap${i}(vec2 uv) { ivec2 n = textureSize(i${i}, 0); vec2 q = uv * vec2(n) - 0.5; ivec2 a = ivec2(floor(q)); vec2 f = q - floor(q); return mix(mix(dfAt(i${i}, a, n), dfAt(i${i}, a + ivec2(1, 0), n), f.x), mix(dfAt(i${i}, a + ivec2(0, 1), n), dfAt(i${i}, a + ivec2(1, 1), n), f.x), f.y); }\n`).join("");
    for (const [kind, src] of [[g.VERTEX_SHADER, VERT], [g.FRAGMENT_SHADER, `#version 300 es\nprecision highp float; precision highp int; precision highp sampler3D; precision highp sampler2D; out vec4 c; uniform float now; uniform sampler3D dfNoise;\nfloat fxNoise(vec3 cell) { return texture(dfNoise, cell / 8.0).r; } float fxGoals() { return -1.0; } float fxBoost() { return 0.62; } float fxSpeed() { return 0.35; } float fxScored() { return 2.0; } float fxAngle(float y, float x) { return atan(y, x); }\nvec4 dfAt(sampler2D s, ivec2 p, ivec2 n) { return texelFetch(s, ((p % n) + n) % n, 0); }\n${names}${shader}\nvoid main() { c = vec4(clamp(design(vec2(gl_FragCoord.x, ${SIDE}.0 - gl_FragCoord.y) / ${SIDE}.0, now, 1.0), 0.0, 1.0), 1.0); }`]]) {
      const s = g.createShader(/** @type {number} */ (kind));
      g.shaderSource(s, /** @type {string} */ (src));
      g.compileShader(s);
      if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error("shader: " + String(g.getShaderInfoLog(s)).slice(0, 300));
      g.attachShader(p, s);
    }
    g.linkProgram(p);
    if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error("shader: " + String(g.getProgramInfoLog(p)).slice(0, 300));
    g.useProgram(p);
    const texture = (/** @type {number} */ unit, /** @type {number} */ kind, /** @type {() => void} */ put, /** @type {number} */ wrap) => {
      g.activeTexture(g.TEXTURE0 + unit);
      g.bindTexture(kind, g.createTexture());
      put();
      for (const q of [g.TEXTURE_MIN_FILTER, g.TEXTURE_MAG_FILTER]) g.texParameteri(kind, q, g.LINEAR);
      for (const q of [g.TEXTURE_WRAP_S, g.TEXTURE_WRAP_T]) g.texParameteri(kind, q, wrap);
    };
    texture(0, g.TEXTURE_3D, () => g.texImage3D(g.TEXTURE_3D, 0, g.R16F, 64, 64, 64, 0, g.RED, g.HALF_FLOAT, noise), g.REPEAT);
    g.texParameteri(g.TEXTURE_3D, g.TEXTURE_WRAP_R, g.REPEAT);
    g.uniform1i(g.getUniformLocation(p, "dfNoise"), 0);
    head.maps.forEach((/** @type {any} */ m, /** @type {number} */ i) => {
      const size = m.side * m.side * KINDS[m.kind], px = rld.slice(o, o + size);
      o += size;
      const [inside, format] = m.kind === "r8" ? [g.R8, g.RED] : m.kind === "rg8" ? [g.RG8, g.RG] : [g.RGBA8, g.RGBA];
      texture(i + 1, g.TEXTURE_2D, () => (m.kind === "rgba16" ? g.texImage2D(g.TEXTURE_2D, 0, g.RGBA32F, m.side, m.side, 0, g.RGBA, g.FLOAT, Float32Array.from(new Uint16Array(px.buffer), (v) => v / 65535)) : g.texImage2D(g.TEXTURE_2D, 0, inside, m.side, m.side, 0, format, g.UNSIGNED_BYTE, px)), g.CLAMP_TO_EDGE);
      g.uniform1i(g.getUniformLocation(p, "i" + i), i + 1);
    });
    g.uniform1f(g.getUniformLocation(p, "now"), at);
    g.viewport(0, 0, SIDE, SIDE);
    g.drawArrays(g.TRIANGLES, 0, 3);
    const copy = (/** @type {number} */ side) => {
      const c = document.createElement("canvas");
      c.width = c.height = side;
      /** @type {any} */ (c.getContext("2d")).drawImage(canvas, 0, 0, side, side);
      return c;
    };
    return { full: copy(SIDE), small: copy(SIDE / 2) };
  } finally {
    const x = g.getExtension("WEBGL_lose_context");
    if (x) x.loseContext();
  }
}

/** game window: the main part asks for one, it goes back the same way */
module.exports = function activate(ctx) {
  let line = Promise.resolve();
  ctx.on("drawDecal", (/** @type {any} */ m) => {
    if (!m || !m.id || typeof document === "undefined") return;
    line = line.then(async () => {
      try {
        const r = await ctx.invoke("drawDecal", { id: m.id });
        if (!r) return; // (another window has it)
        if (r.picture) {
          // painted in the main part already: only the small copy for friends
          const img = new Image();
          img.src = r.picture;
          await img.decode();
          const c = document.createElement("canvas");
          c.width = c.height = SIDE / 2;
          /** @type {any} */ (c.getContext("2d")).drawImage(img, 0, 0, SIDE / 2, SIDE / 2);
          await ctx.invoke("drawnDecal", { id: m.id, share: c.toDataURL("image/webp", 0.82) });
          return;
        }
        const s = atob(r.rld), u = new Uint8Array(s.length);
        for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
        const { full, small } = draw(u, AT, ctx.decalFx.halfBox());
        await ctx.invoke("drawnDecal", { id: m.id, picture: full.toDataURL("image/png"), share: small.toDataURL("image/webp", 0.82) });
      } catch (e) {
        ctx.log.warn("a decal for this car could not be drawn: " + ((e && /** @type {any} */ (e).message) || e));
        await ctx.invoke("drawnDecal", { id: m.id }).catch(() => null);
      }
    });
  });
};
Object.assign(module.exports, { draw });
