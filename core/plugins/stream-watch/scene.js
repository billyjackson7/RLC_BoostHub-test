"use strict";

/**
 * The match in 3D (game window): the arena with its ramps, corners and glass, both goals, the pads, the stadium, the
 * cars with their boost, the ball, explosions, and the four cameras. It draws what sim.js says and decides nothing.
 *
 * three.js and the Octane come with the game (renderer/vendor, renderer/models), as for the car in the presets; nothing
 * is loaded from anywhere else. Without the model there is a plain car, without WebGL there is no picture (player.js
 * goes on with the score and the chat).
 *
 * sim.js counts x across, y along, z up; three.js has y up: at(x, y, z) = (x, z, -y).
 *
 * ctx.streamScene = { available(), create(o) }
 */
module.exports = function activate(ctx) {
  const SIM = ctx.streamSim || (typeof require === "function" ? require("./sim") : null);
  const F = SIM.F;
  const TEAM = [0x1a6cff, 0xff6a08];
  const BODY = [0x1560f0, 0xf04a00];
  const HOT = [0x7db8ff, 0xffc27a];

  // ------------------------------------------------------------------ three.js and the car

  function webgl() {
    try {
      const c = document.createElement("canvas");
      return !!(window.WebGLRenderingContext && (c.getContext("webgl2") || c.getContext("webgl")));
    } catch (e) {
      return false;
    }
  }
  const have = () => !!window.THREE;
  const script = (src) => new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src;
    s.onload = resolve;
    s.onerror = () => reject(new Error("could not load " + src));
    document.head.appendChild(s);
  });
  let loading = null;
  /** three.js and the model, once: the game's own files, unless they are there already */
  function available() {
    if (loading) return loading;
    if (!webgl()) return (loading = Promise.resolve(false));
    loading = (async () => {
      try {
        if (!have()) await script("vendor/three.min.js");
      } catch (e) {
        ctx.log.warn(e.message);
      }
      try {
        if (!window.OCTANE_MODEL) await script("models/octane-model.js");
      } catch (e) {
        ctx.log.warn(e.message + ": the cars of a stream are plain ones");
      }
      if (!have()) loading = null; // (another try the next time)
      return have();
    })();
    return loading;
  }

  const bytes = (b64) => {
    const s = atob(b64);
    const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out.buffer;
  };
  function part(T, p, scale) {
    const raw = new Int16Array(bytes(p.position));
    const pos = new Float32Array(raw.length);
    for (let i = 0; i < raw.length; i++) pos[i] = (raw[i] / 32767) * scale[i % 3];
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.BufferAttribute(pos, 3));
    g.setAttribute("normal", new T.BufferAttribute(new Int8Array(bytes(p.normal)), 3, true));
    g.setAttribute("uv", new T.BufferAttribute(new Float32Array(bytes(p.uv)), 2));
    g.setIndex(new T.BufferAttribute(p.index32 ? new Uint32Array(bytes(p.index)) : new Uint16Array(bytes(p.index)), 1));
    return g;
  }

  // ------------------------------------------------------------------ drawn pictures

  function canvas(w, h, draw) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    draw(c.getContext("2d"), w, h);
    return c;
  }
  /** the pitch from above, 92 x 126 m: grass in stripes, the lines, the halves in their team's colour */
  function pitch(k) {
    const W = 92, H = 126;
    return canvas(W * k, H * k, (g) => {
      g.scale(k, k);
      g.fillStyle = "#2c5a2e";
      g.fillRect(0, 0, W, H);
      for (let i = 0; i < 18; i++) (g.fillStyle = i % 2 ? "rgba(255,255,255,.035)" : "rgba(0,0,0,.10)"), g.fillRect(0, i * 7, W, 7);
      g.translate(W / 2, H / 2); // (up is the orange end)
      for (const [s, c] of [[1, "30,105,255"], [-1, "255,122,20"]]) {
        const l = g.createLinearGradient(0, 0, 0, s * 62);
        l.addColorStop(0, `rgba(${c},0)`);
        l.addColorStop(1, `rgba(${c},.2)`);
        g.fillStyle = l;
        g.fillRect(-W / 2, s > 0 ? 0 : -63, W, 63);
      }
      // short grass: many small strokes
      let a = 7;
      const r = () => ((a = (a * 16807) % 2147483647), a / 2147483647);
      g.lineWidth = 0.06;
      for (let i = 0; i < 5200; i++) {
        const x = (r() - 0.5) * W, y = (r() - 0.5) * H;
        g.strokeStyle = r() < 0.5 ? "rgba(150,220,140,.10)" : "rgba(0,0,0,.13)";
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 0.3, y - 0.5); g.stroke();
      }
      g.lineWidth = 0.34;
      g.strokeStyle = "rgba(235,245,255,.78)";
      const line = (...p) => (g.beginPath(), g.moveTo(p[0], p[1]), g.lineTo(p[2], p[3]), g.stroke());
      line(-F.X + 2.9, 0, F.X - 2.9, 0);
      g.beginPath(); g.arc(0, 0, 9.6, 0, 7); g.stroke();
      g.beginPath(); g.arc(0, 0, 1.3, 0, 7); g.stroke();
      for (const s of [1, -1]) {
        g.strokeStyle = s > 0 ? "rgba(120,180,255,.95)" : "rgba(255,180,110,.95)";
        g.strokeRect(-15.5, s > 0 ? F.Y - 13 : -F.Y, 31, 13);
        g.strokeRect(-F.GX, s > 0 ? F.Y - 5.2 : -F.Y, F.GX * 2, 5.2);
        g.lineWidth = 0.6;
        line(-F.GX, s * F.Y, F.GX, s * F.Y);
        g.lineWidth = 0.34;
        g.beginPath(); g.arc(0, s * (F.Y - 13), 6, s > 0 ? Math.PI : 0, s > 0 ? 0 : Math.PI); g.stroke();
      }
      // a small bed under every pad
      for (const p of SIM.PADS) {
        g.fillStyle = "rgba(8,12,18,.55)";
        g.strokeStyle = "rgba(255,190,70,.5)";
        g.lineWidth = 0.14;
        g.beginPath(); g.arc(p.x, -p.y, p.big ? 2.1 : 1, 0, 7); g.fill(); g.stroke();
      }
    });
  }
  const glass = () => canvas(256, 256, (g) => {
    g.clearRect(0, 0, 256, 256);
    g.strokeStyle = "rgba(255,255,255,.5)";
    g.lineWidth = 2;
    const s = 32, hgt = s * Math.sqrt(3) / 2;
    for (let y = -1; y < 6; y++) for (let x = -1; x < 6; x++) {
      const cx = x * s * 1.5 * (256 / 288) + 16, cy = (y + (x & 1 ? 0.5 : 0)) * hgt * 2 * (256 / 277) + 16;
      g.beginPath();
      for (let i = 0; i < 6; i++) g.lineTo(cx + s * 0.88 * Math.cos((i * Math.PI) / 3), cy + s * 0.88 * Math.sin((i * Math.PI) / 3));
      g.closePath(); g.stroke();
    }
  });
  const net = () => canvas(128, 128, (g) => {
    g.strokeStyle = "rgba(255,255,255,.75)";
    g.lineWidth = 3;
    for (let i = 0; i <= 128; i += 16) g.beginPath(), g.moveTo(i, 0), g.lineTo(i, 128), g.moveTo(0, i), g.lineTo(128, i), g.stroke();
  });
  const leather = () => canvas(1024, 512, (g, w, h) => {
    g.fillStyle = "#c8cfd9";
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < 6; y++) {
      const v = (y + 0.5) / 6;
      const n = Math.max(3, Math.round(12 * Math.sin(v * Math.PI)));
      for (let x = 0; x < n; x++) {
        const cx = ((x + (y % 2) * 0.5) / n) * w, cy = v * h, rx = (w / n) * 0.41, ry = (h / 6) * 0.43;
        for (const o of [-w, 0, w]) {
          g.beginPath();
          for (let i = 0; i < 6; i++) g.lineTo(cx + o + rx * Math.cos((i * Math.PI) / 3), cy + ry * Math.sin((i * Math.PI) / 3));
          g.closePath();
          g.fillStyle = (x + y) % 3 ? "#8f98a6" : "#3d4654";
          g.fill();
          g.lineWidth = 5;
          g.strokeStyle = "#eef3f9";
          g.stroke();
        }
      }
    }
  });
  const dot = () => canvas(64, 64, (g) => {
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, "rgba(255,255,255,1)");
    r.addColorStop(0.35, "rgba(255,255,255,.55)");
    r.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
  });
  const shade = () => canvas(128, 128, (g) => {
    const r = g.createRadialGradient(64, 64, 4, 64, 64, 64);
    r.addColorStop(0, "rgba(0,0,0,.62)");
    r.addColorStop(0.55, "rgba(0,0,0,.3)");
    r.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
  });
  const sky = () => canvas(16, 256, (g) => {
    const l = g.createLinearGradient(0, 0, 0, 256);
    for (const [p, c] of [[0, "#050a18"], [0.35, "#0c1b3a"], [0.49, "#2b3a68"], [0.52, "#0a0f1c"], [1, "#04060b"]]) l.addColorStop(p, c);
    g.fillStyle = l;
    g.fillRect(0, 0, 16, 256);
  });
  const plate = (name, team) => canvas(512, 96, (g) => {
    g.font = "700 46px 'Segoe UI', Arial, sans-serif";
    let s = String(name);
    while (g.measureText(s).width > 430 && s.length > 4) s = s.slice(0, -2) + "…";
    const w = g.measureText(s).width + 56;
    g.fillStyle = team ? "rgba(214,92,8,.86)" : "rgba(16,84,214,.86)";
    g.beginPath();
    g.moveTo(256 - w / 2 + 14, 14); g.lineTo(256 + w / 2, 14); g.lineTo(256 + w / 2 - 14, 78); g.lineTo(256 - w / 2, 78);
    g.closePath(); g.fill();
    g.fillStyle = "#fff";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(s, 256, 48);
  });

  // ------------------------------------------------------------------ the arena

  /** the eight corners of the pitch, w metres in from the walls */
  function ring(w) {
    const x = F.X - w, y = F.Y - w, c = F.CUT - w * Math.SQRT2;
    return [[x, c - x], [c - y, y], [-(c - y), y], [-x, c - x], [-x, -(c - x)], [-(c - y), -y], [c - y, -y], [x, -(c - x)]];
  }
  /** the walls as three meshes: the ramp below, the glass, the curve above. The holes are the goals. */
  function walls(T) {
    const R = F.RAMP;
    const steps = 7;
    const low = [], high = [];
    for (let i = 0; i <= steps; i++) {
      const a = (Math.PI / 2) * (1 - i / steps);
      low.push([R - R * Math.cos(a), R - R * Math.sin(a)]);
    }
    for (let i = 0; i <= steps; i++) {
      const a = (Math.PI / 2) * (i / steps);
      high.push([R - R * Math.cos(a), F.Z - R + R * Math.sin(a)]);
    }
    const mid = [[0, R], [0, F.GZ], [0, 12], [0, F.Z - R]];
    const build = (rows) => {
      const pos = [], uv = [], col = [], idx = [];
      const add = (x, y, z, u) => {
        pos.push(x, z, -y);
        uv.push(u / 9, z / 9);
        const t = Math.max(-1, Math.min(1, y / 40));
        const b = t < 0 ? -t : 0, o = t > 0 ? t : 0;
        const c = 1 - Math.abs(t);
        col.push(0.10 * b + 1.0 * o + 0.42 * c, 0.42 * b + 0.45 * o + 0.5 * c, 1.0 * b + 0.08 * o + 0.62 * c);
        return pos.length / 3 - 1;
      };
      for (let r = 0; r + 1 < rows.length; r++) {
        const [wa, za] = rows[r], [wb, zb] = rows[r + 1];
        const A = ring(wa), B = ring(wb);
        for (let e = 0; e < 8; e++) {
          const n = (e + 1) % 8;
          const end = e === 1 || e === 5;
          const cuts = end ? [0, 1, 2, 3] : [0, 3];
          for (let k = 0; k + 1 < cuts.length; k++) {
            if (end && k === 1 && zb <= F.GZ + 0.01) continue; // the goal
            const at = (P, q, z, i) => {
              let x = P[q][0], y = P[q][1];
              const s = P[e][0] > P[n][0] ? 1 : -1;
              if (end) (x = [P[e][0], s * F.GX, -s * F.GX, P[n][0]][i]), (y = P[e][1]);
              return add(x, y, z, end ? x : Math.abs(P[e][0] - P[n][0]) > Math.abs(P[e][1] - P[n][1]) * 2 ? x : y);
            };
            const i = end ? k : 0, j = end ? k + 1 : 3;
            const a = at(A, e, za, i), b = at(A, n, za, j), c = at(B, n, zb, j), d = at(B, e, zb, i);
            idx.push(a, c, b, a, d, c);
          }
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
      g.setAttribute("color", new T.Float32BufferAttribute(col, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      return g;
    };
    return { low: build(low), mid: build(mid), high: build(high) };
  }
  function floor(T) {
    const s = new T.Shape();
    const P = ring(F.RAMP);
    s.moveTo(P[0][0], P[0][1]);
    const y = F.Y + F.GD;
    for (let i = 1; i < 8; i++) {
      s.lineTo(P[i][0], P[i][1]);
      // through the mouth into the goal and out again
      if (i === 1) for (const [a, b] of [[F.GX, P[1][1]], [F.GX, y], [-F.GX, y], [-F.GX, P[1][1]]]) s.lineTo(a, b);
      if (i === 5) for (const [a, b] of [[-F.GX, -P[1][1]], [-F.GX, -y], [F.GX, -y], [F.GX, -P[1][1]]]) s.lineTo(a, b);
    }
    const g = new T.ShapeGeometry(s);
    const p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 92 + 0.5, p.getY(i) / 126 + 0.5);
    g.rotateX(-Math.PI / 2);
    return g;
  }

  // ------------------------------------------------------------------ the scene

  const Q = {
    low: { ratio: 0.8, crowd: 0, dots: 500, few: true, shadows: false, pitch: 7, aniso: 2, anti: false },
    medium: { ratio: 0.9, crowd: 1400, dots: 1000, shadows: false, pitch: 12, aniso: 4, anti: true },
    high: { ratio: 1, crowd: 4200, dots: 1800, shadows: true, pitch: 16, aniso: 8, anti: true },
  };

  /**
   * @param {{ sim: any, people: { name: string }[], quality: "low"|"medium"|"high", pov: number }} o
   * people in the order of sim.cars
   */
  function create(o) {
    const T = window.THREE;
    const q = Q[o.quality] || Q.medium;
    const S = o.sim;
    const renderer = new T.WebGLRenderer({ antialias: q.anti, alpha: false, powerPreference: "high-performance" });
    const el = renderer.domElement;
    el.className = "sw-canvas";
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    if (q.shadows) (renderer.shadowMap.enabled = true), (renderer.shadowMap.type = T.PCFSoftShadowMap);
    let ratio = q.ratio * Math.min(1.5, window.devicePixelRatio || 1);
    renderer.setPixelRatio(ratio);

    const scene = new T.Scene();
    scene.background = new T.Color(0x060a14);
    scene.fog = new T.Fog(0x0a1122, 120, 330);
    const tex = (c, color, repeat) => {
      const t = new T.CanvasTexture(c);
      if (color) t.colorSpace = T.SRGBColorSpace;
      if (repeat) t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = q.aniso;
      return t;
    };
    const spot = tex(dot());
    const glow = (color, size, opacity = 1) => {
      const s = new T.Sprite(new T.SpriteMaterial({ map: spot, color, transparent: true, opacity, blending: T.AdditiveBlending, depthWrite: false, fog: false }));
      s.scale.setScalar(size);
      return s;
    };

    scene.add(new T.HemisphereLight(0xcfe0ff, 0x2a3a2c, 1.5));
    const sun = new T.DirectionalLight(0xffffff, 2.4);
    sun.position.set(24, 62, 30);
    if (q.shadows) {
      sun.castShadow = true;
      sun.shadow.mapSize.set(2048, 2048);
      Object.assign(sun.shadow.camera, { left: -48, right: 48, top: 66, bottom: -66, near: 10, far: 160 });
      sun.shadow.bias = -0.0006;
    }
    const fill = new T.DirectionalLight(0xbdd4ff, 0.9);
    fill.position.set(-30, 40, -40);
    scene.add(sun, fill);

    const ground = new T.Mesh(floor(T), new T.MeshStandardMaterial({ map: tex(pitch(q.pitch), true), roughness: 0.92, metalness: 0 }));
    ground.receiveShadow = q.shadows;
    scene.add(ground);
    const W = walls(T);
    const pattern = tex(glass(), false, true);
    // (seen from outside a wall is not there: the broadcast camera looks through it)
    const wall = new T.Mesh(W.low, new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.25, color: 0x667089 }));
    wall.receiveShadow = q.shadows;
    scene.add(wall, new T.Mesh(W.mid, new T.MeshBasicMaterial({ vertexColors: true, map: pattern, transparent: true, opacity: 0.26, depthWrite: false })), new T.Mesh(W.high, new T.MeshBasicMaterial({ vertexColors: true, map: pattern, transparent: true, opacity: 0.2, depthWrite: false })));
    // the light along the foot of the walls
    for (const z of [F.RAMP, F.Z - F.RAMP]) {
      const pts = ring(0.02);
      for (let i = 0; i < 8; i++) {
        const [a, b] = [pts[i], pts[(i + 1) % 8]];
        const end = i === 1 || i === 5;
        const runs = end && z < F.GZ ? [[a, [Math.sign(a[0]) * F.GX, a[1]]], [[-Math.sign(a[0]) * F.GX, a[1]], b]] : [[a, b]];
        for (const [m, n] of runs) {
          const l = Math.hypot(n[0] - m[0], n[1] - m[1]);
          const y = (m[1] + n[1]) / 2;
          const bar = new T.Mesh(new T.BoxGeometry(l, 0.12, 0.08), new T.MeshBasicMaterial({ color: Math.abs(y) < 5 && !end ? 0xdfe9ff : y < 0 ? HOT[0] : HOT[1] }));
          bar.position.set((m[0] + n[0]) / 2, z, -y);
          bar.rotation.y = Math.atan2(n[1] - m[1], n[0] - m[0]);
          scene.add(bar);
        }
      }
    }

    // ---- goals
    const mesh = tex(net(), false, true);
    for (const s of [-1, 1]) {
      const team = s < 0 ? 0 : 1;
      const m = new T.MeshBasicMaterial({ color: TEAM[team], map: mesh, transparent: true, opacity: 0.5, side: T.DoubleSide, depthWrite: false });
      const quad = (w, hgt, x, y, z, rx, ry) => {
        const g = new T.PlaneGeometry(w, hgt);
        const uv = g.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 3), uv.getY(i) * (hgt / 3));
        const p = new T.Mesh(g, m);
        p.position.set(x, z, -y);
        p.rotation.set(rx, ry, 0);
        scene.add(p);
      };
      quad(F.GX * 2, F.GZ, 0, s * (F.Y + F.GD), F.GZ / 2, 0, 0);
      for (const x of [-F.GX, F.GX]) quad(F.GD, F.GZ, x, s * (F.Y + F.GD / 2), F.GZ / 2, 0, Math.PI / 2);
      quad(F.GX * 2, F.GD, 0, s * (F.Y + F.GD / 2), F.GZ, Math.PI / 2, 0);
      const steel = new T.MeshStandardMaterial({ color: 0xffffff, emissive: TEAM[team], emissiveIntensity: 1.6, roughness: 0.3 });
      for (const x of [-F.GX, F.GX]) {
        const p = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, F.GZ, 10), steel);
        p.position.set(x, F.GZ / 2, -s * F.Y);
        scene.add(p);
      }
      const bar = new T.Mesh(new T.CylinderGeometry(0.2, 0.2, F.GX * 2 + 0.4, 10), steel);
      bar.rotation.z = Math.PI / 2;
      bar.position.set(0, F.GZ, -s * F.Y);
      const light = glow(TEAM[team], 26, 0.34);
      light.position.set(0, 3.4, -s * (F.Y + 6));
      scene.add(bar, light);
    }

    // ---- the stadium: rows of seats behind the glass, a roof of light, the night
    const night = new T.Mesh(new T.SphereGeometry(300, 24, 16), new T.MeshBasicMaterial({ map: tex(sky(), true), side: T.BackSide, fog: false }));
    scene.add(night);
    const seats = [];
    {
      const pos = [], idx = [];
      for (let r = 0; r < 9; r++) {
        const wa = -5 - r * 3.2, z = 1 + r * 2.5;
        for (const [w1, z1, w2, z2] of [[wa, z, wa - 3.2, z], [wa, z - 2.5, wa, z]]) {
          const A = ring(w1), B = ring(w2);
          for (let e = 0; e < 8; e++) {
            const n = (e + 1) % 8;
            const i = pos.length / 3;
            pos.push(A[e][0], z1, -A[e][1], A[n][0], z1, -A[n][1], B[n][0], z2, -B[n][1], B[e][0], z2, -B[e][1]);
            idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
          }
        }
        const C = ring(wa - 1.5);
        for (let e = 0; e < 8; e++) seats.push([C[e], C[(e + 1) % 8], z]);
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      scene.add(new T.Mesh(g, new T.MeshLambertMaterial({ color: 0x141b2c, side: T.DoubleSide })));
      const base = new T.Mesh(new T.CircleGeometry(160, 40), new T.MeshLambertMaterial({ color: 0x0b101b }));
      base.rotation.x = -Math.PI / 2;
      base.position.y = -0.6;
      scene.add(base);
    }
    const crowd = [];
    if (q.crowd) {
      const total = seats.reduce((n, [a, b]) => n + Math.hypot(a[0] - b[0], a[1] - b[1]), 0);
      const r = SIM.rng(5);
      const m = new T.MeshLambertMaterial({ emissive: 0x07080c });
      const g = new T.CapsuleGeometry(0.27, 0.42, 1, 5);
      const mat = new T.Matrix4();
      const c = new T.Color();
      for (let k = 0; k < 4; k++) crowd.push(new T.InstancedMesh(g, m, Math.ceil(q.crowd / 4)));
      const used = [0, 0, 0, 0];
      for (let i = 0; i < q.crowd; i++) {
        let d = r() * total;
        const s = seats.find(([a, b]) => (d -= Math.hypot(a[0] - b[0], a[1] - b[1])) <= 0) || seats[0];
        const t = r();
        const k = i % 4;
        const x = s[0][0] + (s[1][0] - s[0][0]) * t, y = s[0][1] + (s[1][1] - s[0][1]) * t;
        if (used[k] >= crowd[k].count) continue;
        mat.makeTranslation(x, s[2] + 0.6, -y);
        crowd[k].setMatrixAt(used[k], mat);
        const fan = r();
        crowd[k].setColorAt(used[k]++, fan < 0.38 ? c.setHex(y < 0 ? 0x1f4fa8 : 0xa8560f) : c.setHSL(0.55 + r() * 0.5, 0.16, 0.08 + r() * 0.2));
      }
      crowd.forEach((x, k) => ((x.count = used[k]), (x.frustumCulled = false), scene.add(x)));
    }
    for (const [x, y] of [[-62, -46], [62, -46], [-62, 46], [62, 46], [-68, 0], [68, 0]]) {
      const l = glow(0xe8f1ff, 34, 0.75);
      l.position.set(x, 44, y);
      const lamp = new T.Mesh(new T.BoxGeometry(9, 4, 1), new T.MeshBasicMaterial({ color: 0xffffff, fog: false }));
      lamp.position.set(x * 1.02, 44, y * 1.02);
      lamp.lookAt(0, 0, 0);
      scene.add(l, lamp);
    }

    // ---- pads
    const pads = S.pads.map((p) => {
      const g = new T.Group();
      g.position.set(p.x, 0, -p.y);
      const rim = new T.Mesh(new T.TorusGeometry(p.big ? 1.75 : 0.72, p.big ? 0.09 : 0.05, 6, 28), new T.MeshBasicMaterial({ color: 0xffb020 }));
      rim.rotation.x = Math.PI / 2;
      rim.position.y = 0.06;
      const full = new T.Group();
      if (p.big) {
        const orb = new T.Mesh(new T.SphereGeometry(0.62, 18, 14), new T.MeshBasicMaterial({ color: 0xffc648 }));
        orb.position.y = 1.35;
        const halo = glow(0xffa010, 5.4, 0.8);
        halo.position.y = 1.35;
        full.add(orb, halo);
      } else {
        const chip = new T.Mesh(new T.CylinderGeometry(0.5, 0.6, 0.12, 18), new T.MeshBasicMaterial({ color: 0xffc648 }));
        chip.position.y = 0.09;
        const halo = glow(0xffa010, 2.3, 0.5);
        halo.position.y = 0.3;
        full.add(chip, halo);
      }
      g.add(rim, full);
      scene.add(g);
      return { p, full };
    });

    // ---- the ball
    const ball = new T.Mesh(new T.SphereGeometry(F.R, 32, 22), new T.MeshStandardMaterial({ map: tex(leather(), true), roughness: 0.42, metalness: 0.3, emissive: 0x20242c }));
    ball.castShadow = q.shadows;
    const under = new T.Mesh(new T.RingGeometry(0.92, 1.08, 36), new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
    under.rotation.x = -Math.PI / 2;
    scene.add(ball, under);

    // ---- the cars
    const M = window.OCTANE_MODEL && window.OCTANE_MODEL.parts ? window.OCTANE_MODEL : null;
    // (what lies under the body is half of the car: not on a weak PC)
    const parts = M ? M.parts.filter((p) => !q.few || p.kind !== "chassis").map((p) => ({ kind: p.kind, g: part(T, p, M.scale) })) : null;
    const loader = new T.TextureLoader();
    const mask = M ? loader.load(M.textures.mask) : null;
    const tire = M ? loader.load(M.textures.tire) : null;
    if (tire) tire.colorSpace = T.SRGBColorSpace;
    const common = {
      chassis: new T.MeshStandardMaterial({ color: 0x2c3037, metalness: 0.5, roughness: 0.5 }),
      window: new T.MeshStandardMaterial({ color: 0x090c12, metalness: 0.3, roughness: 0.12 }),
      lights: new T.MeshBasicMaterial({ color: 0xfff3d6 }),
      rim: new T.MeshStandardMaterial({ color: 0xb9c0ca, metalness: 0.7, roughness: 0.3 }),
      tread: new T.MeshStandardMaterial({ map: tire, color: tire ? 0xffffff : 0x17191d, roughness: 0.9 }),
    };
    /** the body in two colours: the model's mask says where which one is */
    function paint(first, second) {
      if (!mask) return new T.MeshStandardMaterial({ color: first, metalness: 0.35, roughness: 0.38 });
      const m = new T.MeshStandardMaterial({ map: mask, metalness: 0.35, roughness: 0.36, emissive: first, emissiveIntensity: 0.1 });
      const u = { swA: { value: new T.Color(first) }, swB: { value: new T.Color(second) } };
      m.onBeforeCompile = (sh) => {
        Object.assign(sh.uniforms, u);
        sh.fragmentShader = sh.fragmentShader
          .replace("#include <common>", "#include <common>\nuniform vec3 swA;\nuniform vec3 swB;")
          .replace("#include <map_fragment>", "float zone = texture2D( map, vMapUv ).r;\nvec3 ink = mix( vec3( .02 ), swB, smoothstep( .1, .2, zone ) );\ndiffuseColor.rgb *= mix( ink, swA, smoothstep( .45, .65, zone ) );");
      };
      m.customProgramCacheKey = () => "sw-paint";
      return m;
    }
    const plain = M ? null : [
      ["body", new T.BoxGeometry(1.24, 0.24, 0.74), [0, 0.24, 0]],
      ["window", new T.BoxGeometry(0.62, 0.2, 0.62), [-0.08, 0.43, 0]],
      ["rim", new T.BoxGeometry(0.2, 0.05, 0.72), [-0.56, 0.5, 0]],
      ...[[-0.42, 0.36], [0.42, 0.36], [-0.42, -0.36], [0.42, -0.36]].map(([x, z]) => ["tread", new T.CylinderGeometry(0.17, 0.17, 0.14, 12).rotateX(Math.PI / 2), [x, 0.17, z]]),
    ];
    const blob = tex(shade());
    const cars = S.cars.map((c, i) => {
      const g = new T.Group(); // (where the car is and how it stands)
      const spin = new T.Group(); // (the flip in it)
      spin.position.y = 0.13;
      const inner = new T.Group();
      inner.position.y = -0.13 - SIM.CAR.UP;
      const hue = new T.Color(BODY[c.team]).offsetHSL((i % 3) * 0.022 - 0.022, 0, (i % 3) * 0.045 - 0.03);
      const mats = { ...common, body: paint(hue.getHex(), c.team ? 0x3a1b08 : 0x0a1a3c), paint: new T.MeshStandardMaterial({ color: 0xe8ecf2, metalness: 0.4, roughness: 0.35 }) };
      for (const p of parts || plain) {
        const x = new T.Mesh(p.g || p[1], mats[p.kind || p[0]] || common.chassis);
        if (Array.isArray(p)) x.position.set(...p[2]);
        x.castShadow = q.shadows && /^(body|rim|tread)$/.test(p.kind || p[0]); // (the rest lies inside their shadow)
        inner.add(x);
      }
      const flame = new T.Mesh(new T.ConeGeometry(0.15, 1.05, 12, 1, true).rotateZ(Math.PI / 2).translate(-0.52, 0, 0), new T.MeshBasicMaterial({ color: c.team ? 0xffa53a : 0x8fd0ff, transparent: true, opacity: 0.6, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
      flame.position.set(-0.62, 0.3, 0);
      const fire = glow(c.team ? 0xff8a1a : 0x55aaff, 1.7, 0.9);
      fire.position.set(-0.85, 0.3, 0);
      inner.add(flame, fire);
      spin.add(inner);
      g.add(spin);
      const shadow = new T.Mesh(new T.PlaneGeometry(1.9, 1.3), new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false, opacity: q.shadows ? 0.55 : 0.95 }));
      shadow.rotation.x = -Math.PI / 2;
      const name = new T.Sprite(new T.SpriteMaterial({ map: tex(plate((o.people[i] || {}).name || "", c.team), true), transparent: true, depthTest: false, depthWrite: false, fog: false }));
      name.renderOrder = 5;
      scene.add(g, shadow, name);
      return { g, spin, flame, fire, shadow, name };
    });
    const ballShadow = new T.Mesh(new T.PlaneGeometry(2.7, 2.7), new T.MeshBasicMaterial({ map: blob, transparent: true, depthWrite: false }));
    ballShadow.rotation.x = -Math.PI / 2;
    scene.add(ballShadow);

    // ---- sparks: one cloud for boost, trails and explosions
    const N = q.dots;
    const spark = { at: 0, p: new Float32Array(N * 3), v: new Float32Array(N * 3), c: new Float32Array(N * 3), s: new Float32Array(N), life: new Float32Array(N), of: new Float32Array(N), g: new Float32Array(N), size: new Float32Array(N) };
    const cloud = new T.BufferGeometry();
    cloud.setAttribute("position", new T.BufferAttribute(spark.p, 3).setUsage(T.DynamicDrawUsage));
    cloud.setAttribute("color", new T.BufferAttribute(spark.c, 3).setUsage(T.DynamicDrawUsage));
    cloud.setAttribute("size", new T.BufferAttribute(spark.s, 1).setUsage(T.DynamicDrawUsage));
    const dust = new T.Points(cloud, new T.ShaderMaterial({
      uniforms: { map: { value: spot }, high: { value: 500 } },
      vertexShader: "attribute float size; varying vec3 ink; uniform float high; void main() { ink = color; vec4 p = modelViewMatrix * vec4( position, 1. ); gl_PointSize = clamp( size * high / max( .1, -p.z ), 0., 220. ); gl_Position = projectionMatrix * p; }",
      fragmentShader: "uniform sampler2D map; varying vec3 ink; void main() { gl_FragColor = vec4( ink, 1. ) * texture2D( map, gl_PointCoord ).a; }",
      vertexColors: true, transparent: true, blending: T.AdditiveBlending, depthWrite: false,
    }));
    dust.frustumCulled = false;
    scene.add(dust);
    const col = new T.Color();
    function emit(x, y, z, vx, vy, vz, life, size, color, fall = 0) {
      const i = spark.at;
      spark.at = (i + 1) % N;
      spark.p[i * 3] = x; spark.p[i * 3 + 1] = z; spark.p[i * 3 + 2] = -y;
      spark.v[i * 3] = vx; spark.v[i * 3 + 1] = vz; spark.v[i * 3 + 2] = -vy;
      col.setHex(color);
      spark.c[i * 3] = col.r; spark.c[i * 3 + 1] = col.g; spark.c[i * 3 + 2] = col.b;
      spark.life[i] = spark.of[i] = life; spark.size[i] = size; spark.g[i] = fall;
    }
    function drift(dt) {
      for (let i = 0; i < N; i++) {
        if (spark.life[i] <= 0) continue;
        spark.life[i] -= dt;
        const k = Math.max(0, spark.life[i] / spark.of[i]);
        spark.v[i * 3 + 1] -= spark.g[i] * dt;
        spark.p[i * 3] += spark.v[i * 3] * dt; spark.p[i * 3 + 1] += spark.v[i * 3 + 1] * dt; spark.p[i * 3 + 2] += spark.v[i * 3 + 2] * dt;
        if (spark.p[i * 3 + 1] < 0.05) spark.p[i * 3 + 1] = 0.05;
        spark.s[i] = spark.size[i] * k;
      }
      for (const a of ["position", "color", "size"]) cloud.attributes[a].needsUpdate = true;
    }
    const wave = new T.Mesh(new T.SphereGeometry(1, 28, 18), new T.MeshBasicMaterial({ transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false, side: T.DoubleSide }));
    wave.visible = false;
    const flash = new T.PointLight(0xffffff, 0, 90, 1.4);
    scene.add(wave, flash);
    let blast = 0;
    let shake = 0;
    let cheer = 0;
    function boom(x, y, z, team, big) {
      const n = big ? Math.round(N * 0.5) : 70;
      for (let i = 0; i < n; i++) {
        const a = Math.random() * 6.283, e = Math.acos(2 * Math.random() - 1), v = (big ? 26 : 13) * (0.25 + Math.random());
        emit(x, y, z, Math.sin(e) * Math.cos(a) * v, Math.sin(e) * Math.sin(a) * v, Math.abs(Math.cos(e)) * v, (big ? 1.5 : 0.7) * (0.5 + Math.random()), big ? 1.5 : 0.8, Math.random() < 0.3 ? 0xffffff : Math.random() < 0.5 ? TEAM[team] : HOT[team], big ? 9 : 5);
      }
      if (!big) return;
      wave.position.set(x, z, -y);
      wave.material.color.setHex(TEAM[team]);
      flash.color.setHex(HOT[team]);
      flash.position.set(x, z + 2, -y);
      blast = 1;
      shake = 1;
      cheer = 1;
    }

    // ---- what is shown: between two steps of the simulation, or a moment of the replay
    const SIZE = 9; // of a car: place, nose, roof
    const now = { ball: new Float32Array(3), turn: new T.Quaternion(), cars: S.cars.map(() => ({ v: new Float32Array(SIZE), demo: 0, boost: false, fast: false, flip: 0, a: 0, b: 0 })) };
    const last = { ball: new Float32Array(3), cars: S.cars.map(() => new Float32Array(SIZE)) };
    const tape = []; // the last seconds, for the replay
    const TAPE = 6.4 * 30;
    const write = (c, v) => ((v[0] = c.x), (v[1] = c.y), (v[2] = c.z), (v[3] = c.fx), (v[4] = c.fy), (v[5] = c.fz), (v[6] = c.ux), (v[7] = c.uy), (v[8] = c.uz));
    const axis = new T.Vector3();
    const dq = new T.Quaternion();
    /** before every step of the simulation */
    function before() {
      last.ball[0] = S.ball[0]; last.ball[1] = S.ball[1]; last.ball[2] = S.ball[2];
      S.cars.forEach((c, i) => write(c, last.cars[i]));
    }
    /** after it: the ball rolls on, and the tape keeps it */
    function after() {
      const w = Math.sqrt(S.ball[6] ** 2 + S.ball[7] ** 2 + S.ball[8] ** 2);
      if (w > 0.01) {
        axis.set(S.ball[6] / w, S.ball[8] / w, -S.ball[7] / w);
        now.turn.premultiply(dq.setFromAxisAngle(axis, w * SIM.DT)).normalize();
      }
      if (S.tick % 2 || (S.phase !== "play" && S.phase !== "goal")) return;
      const f = { ball: Float32Array.of(S.ball[0], S.ball[1], S.ball[2]), turn: now.turn.clone(), goal: S.phase === "goal", cars: S.cars.map((c) => {
        const v = new Float32Array(SIZE);
        write(c, v);
        return { v, demo: c.demo, boost: c.boosting, fast: c.fast, flip: c.flip, a: c.flipA, b: c.flipB };
      }) };
      tape.push(f);
      if (tape.length > TAPE) tape.shift();
    }
    /** a new place for everybody (a kickoff): nothing glides there */
    function jump() {
      before();
      tape.length = 0;
    }

    const right = new T.Vector3(), nose = new T.Vector3(), roof = new T.Vector3(), basis = new T.Matrix4();
    const mix = (a, b, k) => a + (b - a) * k;
    let shownGoal = false;
    function pose(k, replay) {
      if (replay != null && tape.length > 8) {
        const x = Math.max(0, Math.min(tape.length - 1.001, replay * (tape.length - 1)));
        const i = Math.floor(x), t = x - i;
        const A = tape[i], B = tape[i + 1];
        for (let n = 0; n < 3; n++) now.ball[n] = mix(A.ball[n], B.ball[n], t);
        now.show = A.turn;
        shownGoal = A.goal;
        now.cars.forEach((c, n) => {
          for (let m = 0; m < SIZE; m++) c.v[m] = mix(A.cars[n].v[m], B.cars[n].v[m], t);
          Object.assign(c, { demo: A.cars[n].demo, boost: A.cars[n].boost, fast: A.cars[n].fast, flip: A.cars[n].flip, a: A.cars[n].a, b: A.cars[n].b });
        });
        return;
      }
      now.show = now.turn;
      shownGoal = S.phase === "goal" || S.phase === "replay";
      for (let n = 0; n < 3; n++) now.ball[n] = mix(last.ball[n], S.ball[n], k);
      S.cars.forEach((c, n) => {
        const to = now.cars[n];
        write(c, to.v);
        const from = last.cars[n];
        // (somebody who comes back after a demolition does not fly across the pitch)
        if (Math.abs(from[0] - to.v[0]) + Math.abs(from[1] - to.v[1]) < 3) for (let m = 0; m < SIZE; m++) to.v[m] = mix(from[m], to.v[m], k);
        Object.assign(to, { demo: c.demo, boost: c.boosting, fast: c.fast, flip: c.flip, a: c.flipA, b: c.flipB });
      });
    }

    // ---- cameras
    const cam = new T.PerspectiveCamera(70, 16 / 9, 0.1, 700);
    const view = { mode: "ball", pov: o.pov || 0, yaw: 0.7, pitch: 0.42, dist: 34, px: 0, py: -40, pz: 14, lx: 0, ly: 0, lz: 1, fov: 70, cut: true, rx: 0, ry: 0, rz: 0, hx: 0, hy: 1 };
    let wide = 16 / 9;
    /** Rocket League's field of view is across the screen */
    const across = (deg) => (2 * Math.atan(Math.tan((deg * Math.PI) / 360) / wide) * 180) / Math.PI;
    function look(dt, mode, t) {
      const b = now.ball;
      const c = now.cars[view.pov] || now.cars[0];
      const v = c.v;
      let x, y, z, lx, ly, lz, fov = across(100), soft = 9;
      if (mode !== "replay" && view.shot) (view.shot = 0), (view.cut = true);
      if (mode === "ball" || mode === "car") {
        if (c.demo) return void aim(dt, view.px, view.py, view.pz, b[0], b[1], b[2], view.fov, 4);
        let dx, dy, dz = 0;
        if (mode === "ball") {
          dx = b[0] - v[0]; dy = b[1] - v[1]; dz = b[2] + 0.2 - v[2];
          const l = Math.hypot(dx, dy, dz) || 1;
          dx /= l; dy /= l; dz /= l;
          dz = Math.max(-0.35, Math.min(0.8, dz));
        } else {
          // behind the car, the way it goes; slowly round when it turns on the spot
          const l = Math.hypot(v[3], v[4]);
          if (l > 0.35) {
            const k = 1 - Math.exp(-7 * dt);
            view.hx += (v[3] / l - view.hx) * k; view.hy += (v[4] / l - view.hy) * k;
          }
          const m = Math.hypot(view.hx, view.hy) || 1;
          dx = view.hx / m; dy = view.hy / m;
          dz = v[2] > 1.2 ? Math.max(-0.4, Math.min(0.5, v[5])) : 0;
        }
        const far = 2.75, up = 1.05;
        x = v[0] - dx * far; y = v[1] - dy * far; z = v[2] - dz * far + up;
        lx = v[0] + dx * 9; ly = v[1] + dy * 9; lz = v[2] + dz * 9 + (mode === "ball" ? 0.5 : 0.25);
        soft = 16;
      } else if (mode === "free") {
        const k = 1 - Math.exp(-5 * dt);
        view.rx += (b[0] - view.rx) * k; view.ry += (b[1] - view.ry) * k; view.rz += (Math.min(6, b[2]) - view.rz) * k;
        x = view.rx + Math.cos(view.yaw) * Math.cos(view.pitch) * view.dist; y = view.ry + Math.sin(view.yaw) * Math.cos(view.pitch) * view.dist;
        z = Math.max(0.5, view.rz + Math.sin(view.pitch) * view.dist);
        lx = view.rx; ly = view.ry; lz = view.rz;
        fov = 48;
        soft = 14;
      } else if (mode === "replay") {
        // from the side of the goal, then behind the scorer
        const s = S.goal ? (S.goal.team ? -1 : 1) : 1;
        const shot = t < 0.55 ? 1 : 2;
        if (view.shot !== shot) (view.shot = shot), (view.cut = true);
        if (t < 0.55 && S.goal && S.goal.by >= 0) {
          const g = now.cars[S.goal.by].v;
          const dx = b[0] - g[0], dy = b[1] - g[1], l = Math.hypot(dx, dy) || 1;
          x = g[0] - (dx / l) * 5.5; y = g[1] - (dy / l) * 5.5; z = g[2] + 2.3;
        } else (x = b[0] > 0 ? -15 : 15), (y = s * (F.Y - 15)), (z = 5);
        lx = b[0]; ly = b[1]; lz = b[2];
        fov = 56;
        soft = 7;
      } else {
        // the broadcast: high behind the glass, along with the ball
        x = -61; y = b[1] * 0.62; z = 27;
        lx = b[0] * 0.42 - 4; ly = b[1] * 0.86; lz = 1 + b[2] * 0.25;
        fov = 40;
        soft = 3.2;
      }
      aim(dt, x, y, z, lx, ly, lz, fov, soft);
    }
    function aim(dt, x, y, z, lx, ly, lz, fov, soft) {
      const k = view.cut ? 1 : 1 - Math.exp(-soft * dt);
      view.cut = false;
      view.px += (x - view.px) * k; view.py += (y - view.py) * k; view.pz += (z - view.pz) * k;
      const j = Math.min(1, k * 1.3);
      view.lx += (lx - view.lx) * j; view.ly += (ly - view.ly) * j; view.lz += (lz - view.lz) * j;
      view.fov += (fov - view.fov) * k;
      let [px, py, pz] = [view.px, view.py, Math.max(0.45, view.pz)];
      if (view.mode !== "free" && Math.abs(px) < F.X && Math.abs(py) < F.Y + F.GD) {
        // inside the arena: not through its walls
        const s = SIM.surf(px, py, pz, 0);
        if (s.d < 0.4) (px += s.x * (0.4 - s.d)), (py += s.y * (0.4 - s.d)), (pz += s.z * (0.4 - s.d));
      }
      const e = shake > 0 ? shake * 0.22 : 0;
      cam.position.set(px + (Math.random() - 0.5) * e, pz + (Math.random() - 0.5) * e, -py + (Math.random() - 0.5) * e);
      cam.lookAt(view.lx, view.lz, -view.ly);
      if (Math.abs(cam.fov - view.fov) > 0.01) (cam.fov = view.fov), cam.updateProjectionMatrix();
    }

    let clock = 0;
    let size = "";
    function fit(w, h) {
      const s = `${w}x${h}@${ratio}`;
      if (s === size || !w || !h) return;
      size = s;
      wide = w / h;
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h, false);
      cam.aspect = wide;
      cam.updateProjectionMatrix();
      dust.material.uniforms.high.value = h * ratio * 0.9;
    }

    /**
     * One picture. k: how far between the last two steps (0..1); replay: null, or how far through the tape (0..1)
     */
    function draw(dt, k, replay) {
      clock += dt;
      pose(k, replay);
      const b = now.ball;
      const gone = shownGoal;
      ball.visible = under.visible = ballShadow.visible = !gone;
      ball.position.set(b[0], b[2], -b[1]);
      ball.quaternion.copy(now.show);
      under.position.set(b[0], 0.05, -b[1]);
      under.scale.setScalar(1 + b[2] * 0.03);
      ballShadow.position.set(b[0], 0.03, -b[1]);
      ballShadow.material.opacity = Math.max(0.1, 0.9 - b[2] * 0.07);
      const pov = view.mode === "ball" || view.mode === "car" ? view.pov : -1;
      cars.forEach((c, i) => {
        const s = now.cars[i];
        const v = s.v;
        c.g.visible = c.shadow.visible = !s.demo;
        c.name.visible = !s.demo && (i !== pov || replay != null);
        if (s.demo) return;
        nose.set(v[3], v[5], -v[4]).normalize();
        roof.set(v[6], v[8], -v[7]).normalize();
        right.crossVectors(nose, roof).normalize();
        roof.crossVectors(right, nose);
        basis.makeBasis(nose, roof, right);
        c.g.quaternion.setFromRotationMatrix(basis);
        c.g.position.set(v[0], v[2], -v[1]);
        const p = s.flip > 0 ? (1 - s.flip / 0.62) * Math.PI * 2 : 0;
        c.spin.rotation.set(p * s.b, 0, -p * s.a);
        const on = s.boost && (replay != null || S.phase !== "end");
        c.flame.visible = c.fire.visible = on;
        if (on) {
          const f = 0.75 + Math.random() * 0.5;
          c.flame.scale.set(f, 0.85 + Math.random() * 0.3, 0.85 + Math.random() * 0.3);
          const team = S.cars[i].team;
          for (let n = 0; n < (N > 900 ? 2 : 1); n++) emit(v[0] - v[3] * (0.9 + n * 0.3), v[1] - v[4] * (0.9 + n * 0.3), v[2] + 0.1 - v[5] * 0.9, -v[3] * 4 + (Math.random() - 0.5) * 2, -v[4] * 4 + (Math.random() - 0.5) * 2, -v[5] * 4 + (Math.random() - 0.5) * 2, 0.42, 0.55, n ? TEAM[team] : HOT[team]);
        }
        if (s.fast) for (const e of [-0.36, 0.36]) emit(v[0] - v[3] * 0.6 + right.x * e, v[1] - v[4] * 0.6 - right.z * e, v[2] + 0.05, 0, 0, 0, 0.5, 0.22, HOT[S.cars[i].team]);
        c.shadow.position.set(v[0], 0.035, -v[1]);
        c.shadow.rotation.z = Math.atan2(v[4], v[3]);
        c.shadow.material.opacity = Math.max(0, (q.shadows ? 0.55 : 0.95) - v[2] * 0.09);
        // the name stands over the car and has about the same size everywhere
        c.name.position.set(v[0], v[2] + 1.15, -v[1]);
        const d = cam.position.distanceTo(c.name.position);
        const w = Math.max(1.5, Math.min(12, d * (view.mode === "director" ? 0.17 : 0.105))) * (cam.fov / 60);
        c.name.scale.set(w, w * 0.1875, 1);
        c.name.material.opacity = Math.max(0.35, 1 - d / 160);
      });
      for (const x of pads) {
        x.full.visible = x.p.wait <= 0;
        if (x.p.big && x.full.visible) x.full.position.y = Math.sin(clock * 2 + x.p.x) * 0.12;
      }
      if (blast > 0) {
        blast = Math.max(0, blast - dt * 1.1);
        wave.visible = blast > 0;
        wave.scale.setScalar(2 + (1 - blast) * 30);
        wave.material.opacity = blast * 0.28;
        flash.intensity = blast * 650;
      }
      shake = Math.max(0, shake - dt * 1.4);
      cheer = Math.max(0.12, cheer - dt * 0.22);
      crowd.forEach((x, i) => (x.position.y = Math.abs(Math.sin(clock * (3 + cheer * 5) + i * 1.7)) * cheer * 0.9));
      look(dt, replay != null && view.mode !== "free" ? "replay" : view.mode, replay || 0);
      night.position.copy(cam.position);
      drift(dt);
      renderer.render(scene, cam);
    }

    let dead = false;
    return {
      el, view, before, after, jump, fit, draw, boom,
      cut: () => (view.cut = true),
      cheer: (n) => (cheer = Math.max(cheer, n)),
      /** the picture gets smaller when the PC does not keep up, never larger than it began */
      ease() {
        if (ratio <= 0.5) return false;
        ratio = Math.max(0.5, ratio * 0.82);
        return true;
      },
      stats: () => ({ calls: renderer.info.render.calls, triangles: renderer.info.render.triangles, ratio }),
      dispose() {
        if (dead) return;
        dead = true;
        const gone = new Set();
        const free = (x) => x && typeof x.dispose === "function" && !gone.has(x) && (gone.add(x), x.dispose());
        scene.traverse((x) => {
          free(x.geometry);
          for (const m of Array.isArray(x.material) ? x.material : [x.material]) if (m) free(m.map), free(m);
          if (x.isInstancedMesh) free(x);
        });
        for (const m of Object.values(common)) free(m.map), free(m);
        free(spot); free(mask); free(sun.shadow && sun.shadow.map);
        renderer.dispose();
        if (renderer.forceContextLoss) renderer.forceContextLoss();
        el.remove();
      },
    };
  }

  ctx.streamScene = { available, create };
};
