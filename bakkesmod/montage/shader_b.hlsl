// ---- the other worlds. ro: where the camera stands (in arena units), rd: where it looks
float stars(float3 d, float k) {
  float3 p = d * k, i = floor(p); float h = hash3(i);
  return h > .985 ? smoothstep(.42, 0, length(frac(p) - .5)) * (.35 + .65 * frac(h * 991.7)) : 0;
}
float3 sky(float3 d) { return (stars(d, 90) + stars(d.zxy, 170) * .6) * float3(.9, .95, 1); }
float3 turned(float3 d, float a) { d.xy = spin(d.xy, a); return d; }

/** light bent around a hole; close: 0 far away .. 1 inside. The disc glows, the ring of light stands still */
float3 holeWorld(Look L, float3 rd, float t) {
  float close = saturate(L.w1.x);
  float3 d = turned(rd, -L.w0.w);
  float dist0 = lerp(26, 1.35, pow(close, .55));
  float3 p = float3(-dist0, 0, dist0 * lerp(.17, .05, close)), v = normalize(d + float3(0, 0, -.13 + .1 * close));
  float3 col = 0; float seen = 1, near1 = 1e9;
  for (int i = 0; i < 110; i++) {
    float r2 = dot(p, p), r = sqrt(r2);
    near1 = min(near1, r);
    if (r < 1) { seen = 0; break; }
    if (r > dist0 + 14 && dot(p, v) > 0) break;
    float h = clamp(r * .11, .03, 1.1);
    float3 c = cross(p, v);
    v = normalize(v - p * (1.5 * dot(c, c) / (r2 * r2 * r)) * h);
    float3 q = p + v * h;
    if (p.z * q.z < 0) {
      float3 x = lerp(p, q, p.z / (p.z - q.z)); float a = length(x.xy);
      if (a > 2.1 && a < 11) {
        float ang = atan2(x.y, x.x) + 5.5 / a * t * .6 + t * .15;
        float n = fbm(float3(cos(ang) * a * .7, sin(ang) * a * .7, a * 1.6)) ;
        float band = .55 + .45 * sin(a * 9 + n * 9);
        float fade = smoothstep(2.1, 2.7, a) * pow(saturate(1 - (a - 2.1) / 8.9), 1.7);
        float beam = 1 + .75 * dot(normalize(float3(-x.y, x.x, 0)), -v);
        float g = fade * (.35 + n * 1.5) * band * beam;
        col += seen * lerp(L.c3.rgb, L.c2.rgb, saturate(fade * 1.7)) * g * 2.6;
        seen *= 1 - saturate(g * .75);
      }
    }
    p = q;
  }
  col += seen * (sky(v) + L.c3.rgb * .1 * pow(fbm(v * 3 + 2), 3));
  float ring = exp(-pow((near1 - 1.5) * 5.5, 2));
  return col + L.c2.rgb * ring * 1.15 * (.3 + seen);
}
float3 wormWorld(Look L, float3 rd, float t) {
  float3 d = turned(rd, -L.w0.w);
  float2 q = d.yz + float2(sin(t * .7) * .13, cos(t * .53) * .1) * saturate(d.x);
  float r = max(length(q), 1e-3), a = atan2(q.y, q.x), z = abs(d.x) / r;
  float s = z * 1.6 + t * 3 * sign(d.x + .001);
  float n = fbm(float3(cos(a) * 2, sin(a) * 2, s * .8)), lines = pow(abs(sin(a * 9 + s * .7 + n * 5)), 14);
  float streak = pow(noise(float3(a * 14, s * .35, 2)), 6) * 5;
  float3 c = lerp(L.c3.rgb, L.c2.rgb, saturate(.5 + .5 * sin(s * .5 + n * 5)));
  float fog = exp(-z * .22);
  return L.c1.rgb + c * (n * n * 1.7 + lines * .7 + streak) * fog + L.c2.rgb * exp(-r * 7) * 2.4 * step(0, d.x);
}
/** a room of light in the arena's own measure: the car really drives through it. n1: cell, line, shine, fog; n2: size x y z, which sides */
float3 roomWorld(Look L, float3 ro, float3 rd, float t) {
  float3 b = float3(4600, 6100, 1025) * L.n2.xyz, o = ro - float3(0, 0, b.z);
  rd.xy = spin(rd.xy, -L.w0.w); o.xy = spin(o.xy, -L.w0.w);
  o = clamp(o, -b * .995, b * .995);
  float3 way = rd < 0 ? -1 : 1, k = (b - o * way) / max(abs(rd), 1e-5);
  float m = min(k.x, min(k.y, k.z)); float3 p = o + rd * m;
  int side = m == k.z ? (rd.z < 0 ? 1 : 4) : 2; bool on = ((int)(L.n2.w + .5) & side) != 0;
  float2 g = m == k.x ? p.yz : m == k.y ? p.xz : p.xy; g /= L.n1.x;
  float slant = m == k.x ? abs(rd.x) : m == k.y ? abs(rd.y) : abs(rd.z);
  float2 w = min(m / L.n1.x * 2 * fwd.w * crop.z * size.z / max(slant, .06), .4) + .002, e = abs(frac(g + .5) - .5); float th = .012 * L.n1.y;
  float ln = max(smoothstep(w.x + th, th * .3, e.x), smoothstep(w.y + th, th * .3, e.y)), gl = max(exp(-e.x * 16 / max(L.n1.y, .3)), exp(-e.y * 16 / max(L.n1.y, .3)));
  float up = saturate((p.z + b.z) / (2 * b.z)), pulse = .75 + .25 * sin(t * 2 - m * .0016) + dep.w * .7;
  float3 c = lerp(L.c2.rgb, L.c3.rgb, saturate(up * .8 + .35 * sin(p.y * .0005 + t * .3)));
  float fog = exp(-m * .00014 * L.n1.w);
  if (!on) return L.c1.rgb + sky(rd) * .8;
  return L.c1.rgb + c * (ln * 1.5 + gl * .28) * pulse * fog * L.n1.z + c * .03;
}
float3 spaceWorld(Look L, float3 rd, float t) {
  float3 d = turned(rd, -L.w0.w + t * .012);
  float n = fbm(d * 2.4 + fbm(d * 3 + t * .02) * 1.6), m = fbm(d * 5.2 - 3);
  float band = exp(-pow(dot(d, normalize(float3(.3, .25, 1))) * 2.6, 2));
  float3 c = L.c1.rgb + lerp(L.c2.rgb, L.c3.rgb, saturate(n * 1.8 - .4)) * pow(n, 2.2) * (1.1 + band * 3.2) + band * m * m * L.c3.rgb * .8;
  return c * (1 - .55 * band * smoothstep(.5, .75, m)) + sky(d) * 1.5 + stars(d.yzx, 45) * float3(1, .9, .8) * 1.6;
}
float3 sunsetWorld(Look L, float3 ro, float3 rd, float t) {
  float3 d = turned(rd, -L.w0.w);
  float3 c = lerp(L.c2.rgb * .85, L.c1.rgb, saturate(d.z * 2.1 + .12)) + sky(d) * saturate(d.z * 2);
  float big = lerp(.16, .62, L.w1.x); float2 s = float2(atan2(d.y, d.x), d.z - big * .55);
  float r = length(s), cut = step(.0, sin(s.y * 95 + t * 1.4) + 1.5 * saturate(s.y / big * 1.4 + .55));
  c = lerp(c, lerp(L.c2.rgb, L.c3.rgb, saturate(s.y / big * .8 + .5)) * 1.25, smoothstep(big, big - .006, r) * cut * step(0, d.x));
  c += L.c2.rgb * exp(-max(r - big, 0) * 5) * .5 * step(-.2, d.x);
  float a = atan2(d.y, d.x), hill = .03 + .16 * pow(noise(float3(a * 5, 3, 0)), 1.5) * smoothstep(.15, .7, abs(a)) + .035 * noise(float3(a * 27, 7, 1)) * smoothstep(.1, .6, abs(a));
  c = lerp(c, L.c1.rgb * .55 + L.c2.rgb * .1 * smoothstep(hill - .03, hill, d.z), smoothstep(hill + .003, hill - .003, d.z));
  if (d.z < -.001) {
    float k = max(ro.z, 20) / -d.z; float2 g = (ro.xy + rd.xy * k) / L.n1.x;
    float2 w = min(k / L.n1.x * 2 * fwd.w * crop.z * size.z * float2(1, 1) / max(-d.z, .02), .4) + .002, e = abs(frac(g + .5) - .5);
    float ln = max(smoothstep(w.x + .018 * L.n1.y, .003, e.x), smoothstep(w.y + .018 * L.n1.y, .003, e.y));
    c = L.c1.rgb * .5 + L.c2.rgb * (ln * 1.4 * L.n1.z + .06) * exp(-k * .00011 * L.n1.w) + L.c2.rgb * .55 * exp(d.z * 16);
  }
  return c;
}
float3 fireWorld(Look L, float3 rd, float t) {
  float3 d = turned(rd, -L.w0.w); float3 q = float3(d.xy * 3.2, d.z * 2.2 - t * .9);
  float n = fbm(q + fbm(q * 1.7 + t * .3) * 1.7), h = saturate(n * 1.5 - d.z * .75 - .18);
  float3 c = L.c1.rgb + L.c2.rgb * pow(h, 1.6) * 2.4 + L.c3.rgb * pow(h, 5) * 4.5;
  float3 e = float3(d.xy * 26, d.z * 20 - t * 7); float sp = hash3(floor(e));
  return c + (sp > .988 ? smoothstep(.3, 0, length(frac(e) - .5)) : 0) * L.c3.rgb * 3;
}
float3 auroraWorld(Look L, float3 rd, float t) {
  float3 d = turned(rd, -L.w0.w), c = L.c1.rgb * (1.4 - d.z) + sky(d);
  float up = max(d.z, .02); float2 g = d.xy / (up + .16);
  [loop] for (int i = 0; i < 12; i++) {
    float h = 1 + i * .06; float2 p = g * h * 1.1;
    float n = noise(float3(p.x * 1.3 + t * .13, p.y * .8 + noise(float3(p * .9, t * .16)) * 2.4, 4)), ln = pow(saturate(1 - abs(n - .5) * 9), 2);
    c += lerp(L.c2.rgb, L.c3.rgb, i / 12.) * ln * .3 * smoothstep(0, .16, d.z) * exp(-i * .12) * (.4 + noise(float3(p * 9, t)));
  }
  float snow = smoothstep(.02, -.02, d.z);
  return lerp(c, L.c1.rgb * 2 + L.c2.rgb * .13 * exp(d.z * 7) + .02, snow);
}
float3 rainWorld(Look L, float3 rd, float t) {
  float3 d = turned(rd, -L.w0.w), c = L.c1.rgb; float a = atan2(d.y, d.x) / PI, z = d.z / max(length(d.xy), .12);
  [loop] for (int i = 0; i < 3; i++) {
    float k = 34 + i * 30; float2 g = float2(a * k, z * k * .3 + 40);
    float col = floor(g.x), sp = 2.2 + hash(float2(col, i)) * 4.5, y = g.y + t * sp + hash(float2(col, i + 5)) * 60;
    float tail = frac(y / 17), cell = hash(float2(floor(g.y), col + floor(t * 7 + hash(float2(col, floor(g.y))) * 9)));
    float2 f = frac(g), b = floor(f * float2(5, 6)); float on = step(.52, hash(b + cell * 91.7 + col)) * step(.5, b.x) * step(.5, b.y);
    float head = smoothstep(.93, 1, tail); c += on * (L.c2.rgb * pow(tail, 3) + L.c3.rgb * head * 1.4) * (1 - i * .27);
  }
  return c;
}
/** the arena itself as lines of light: edges of the depth and of the colours */
float3 linesWorld(Look L, float2 s, float3 real, float t) {
  float2 px = float2(1 / 1920., 1 / 1080.) * 1.3;
  float4 a = placeOf(s), b = placeOf(s + float2(px.x, 0)), c = placeOf(s + float2(0, px.y));
  float e = saturate((abs(b.w - a.w) + abs(c.w - a.w)) / max(a.w, 1) * 9 - .25);
  float g = length(tColor.SampleLevel(sLin, s + float2(px.x, 0), 0).rgb - tColor.SampleLevel(sLin, s - float2(px.x, 0), 0).rgb) + length(tColor.SampleLevel(sLin, s + float2(0, px.y), 0).rgb - tColor.SampleLevel(sLin, s - float2(0, px.y), 0).rgb);
  float2 q = abs(frac(a.xy / L.n1.x + .5) - .5) * L.n1.x; float z = abs(frac(a.z / L.n1.x + .5) - .5) * L.n1.x, w = (5 + a.w * .0022) * L.n1.y;
  float grid = a.w > 9e4 ? 0 : a.z < 12 ? max(smoothstep(w, 0, q.x), smoothstep(w, 0, q.y)) : smoothstep(w, 0, z);
  float wave = pow(saturate(1 - abs(frac(length(a.xyz - eye.xyz) / 5200 - t * .35) - .5) * 9), 3);
  float3 k = lerp(L.c2.rgb, L.c3.rgb, saturate(.5 + .5 * sin(a.x * .0009 + a.y * .0007 + a.z * .001 + t * .4)));
  return L.c1.rgb + real * .05 + k * (e * 1.3 + saturate(g * 1.6 - .12) * .9 + grid * .5 + wave * .28) * (a.w > 9e4 ? .5 : 1) * L.n1.z;
}
float3 voidWorld(Look L, float3 rd) {
  float g = saturate(rd.z * .5 + .5);
  return lerp(L.c2.rgb, L.c1.rgb, smoothstep(.2, .55, g));
}
#if THINGS
/** the player's own pieces: the nearest one on this line of sight. rgb, how much it covers; far: how far away */
float4 piecesOf(int from, int to, float3 ro, float3 rd, float t, inout float afar, inout float3 light) {
  float4 hit = 0;
  [loop] for (int i = from; i < to; i++) {
    Thing T = things[i]; float3 d = ro - T.c.xyz, h = float3(T.x.w, T.y.w, T.z.w);
    float3 o = float3(dot(d, T.x.xyz), dot(d, T.y.xyz), dot(d, T.z.xyz)), v = float3(dot(rd, T.x.xyz), dot(rd, T.y.xyz), dot(rd, T.z.xyz));
    int kind = (int)(T.c.w + .5), stuff = (int)(T.col.w + .5); float th = thick[i].x, k = -1, out2 = -1; float3 n = 0;
    float R = length(h), b0 = dot(o, v), near0 = sqrt(max(dot(o, o) - b0 * b0, 0));  // light around it
    if (b0 < 0 || dot(o, o) < R * R) light += T.col.rgb * T.inn.w * .06 * exp(-max(near0 - R * .55, 0) / (R * .35));
    if (near0 > R) continue;
    if (kind == 0 || kind == 3 || kind == 4) {
      if (kind == 3) { float2 q = v.xy / h.xy, p = o.xy / h.xy; float A = dot(q, q), B = dot(p, q), C = dot(p, p) - 1, D = B * B - A * C; if (D < 0) continue; D = sqrt(D);
        float a = (-B - D) / A, b = (-B + D) / A; float2 zz = (float2(-h.z, h.z) - o.z) / (abs(v.z) < 1e-5 ? 1e-5 : v.z); float lo = max(a, min(zz.x, zz.y)), hi = min(b, max(zz.x, zz.y)); if (hi < max(lo, 0)) continue; k = lo > 0 ? lo : hi; out2 = hi; n = lo == a ? float3((o.xy + v.xy * a) / h.xy, 0) : float3(0, 0, -sign(v.z)); }
      else { float3 iv = (v < 0 ? -1 : 1) / max(abs(v), 1e-5), a = (-h - o) * iv, b = (h - o) * iv, lo3 = min(a, b), hi3 = max(a, b); float lo = max(lo3.x, max(lo3.y, lo3.z)), hi = min(hi3.x, min(hi3.y, hi3.z)); if (hi < max(lo, 0)) continue; k = lo > 0 ? lo : hi; out2 = hi; n = -sign(v) * step(lo3.yzx, lo3.xyz) * step(lo3.zxy, lo3.xyz); }
    } else if (kind == 1) { float3 q = v / h, p = o / h; float A = dot(q, q), B = dot(p, q), C = dot(p, p) - 1, D = B * B - A * C; if (D < 0) continue; D = sqrt(D); k = (-B - D) / A; out2 = (-B + D) / A; if (out2 < 0) continue; if (k < 0) k = out2; n = normalize((o + v * k) / (h * h)); }
    else { float r0 = th * h.x, e = 1e9, s = max(b0 < 0 ? -b0 - R : 0, 0); bool got = false; [loop] for (int j = 0; j < 40; j++) { float3 p = o + v * s; e = length(float2(length(p.xz) - (h.x - r0), p.y)) - r0; if (e < 1 + s * .0006) { got = true; break; } s += e; if (s > -b0 + R) break; } if (!got) continue; k = s; out2 = s; float3 p = o + v * k; n = normalize(p - float3(normalize(p.xz) * (h.x - r0), 0).xzy); }
    if (k >= afar && hit.a > .99) continue;
    float cover = 0; float3 c = 0; float use = k;
    [loop] for (int side = 0; side < 2; side++) {
      float kk = side ? out2 : k; if (side && (kind == 2 || out2 <= k)) break; float3 p = (o + v * kk) / h, q = abs(p);
      float edge;
      if (kind == 1) { float a = atan2(p.y, p.x) / PI * 8, u = asin(clamp(p.z, -1, 1)) / PI * 10; edge = min(abs(frac(a) - .5), abs(frac(u) - .5)) * .5; }
      else if (kind == 3) edge = min(1 - q.z, abs(frac(atan2(p.y, p.x) / PI * 6) - .5));
      else if (kind == 2) edge = 0;
      else { float3 s3 = 1 - q; float mx = max(s3.x, max(s3.y, s3.z)), mn = min(s3.x, min(s3.y, s3.z)); edge = s3.x + s3.y + s3.z - mx - mn; }
      float aa = kk * .0016 / min(h.x, min(h.y, h.z)); float ln = smoothstep(th + aa, max(th - aa, 0), edge), gl = exp(-edge * 9) * .5;
      if (kind == 4 && edge > th * 2) continue;  // a gate: only its frame is there
      float3 real = T.x.xyz * n.x + T.y.xyz * n.y + T.z.xyz * n.z; float lit = .25 + .75 * saturate(dot(real, normalize(float3(-.4, .3, .8))) * .5 + .5), f = pow(1 - saturate(abs(dot(real, rd))), 3);
      float3 cc; float a;
      if (stuff == 0) { cc = T.inn.rgb * lit + T.col.rgb * (ln * 1.6 + gl) * T.inn.w; a = saturate(ln + gl * .5 + (side ? 0 : .35)); if (kind == 2) { cc = T.col.rgb * T.inn.w * (1 + f); a = 1; } }
      else if (stuff == 1) { cc = T.col.rgb * T.inn.w * (.75 + .5 * f) + ln * .2; a = 1; }
      else if (stuff == 2) { cc = T.col.rgb * (.1 + f * 1.3 + ln * .7) * T.inn.w; a = .16 + f * .5 + ln * .4; }
      else if (stuff == 3) { cc = lerp(T.inn.rgb, T.col.rgb, .75) * lit * T.inn.w * (.9 + .2 * noise(p * 9)); a = 1; }
      else { float3 r = reflect(rd, real); float e = smoothstep(-.1, .7, r.z); cc = lerp(T.inn.rgb, T.col.rgb, e) * (.4 + .7 * noise(r * 5 + t * .1)) * T.inn.w + f * .5 + pow(saturate(r.z), 24); a = 1; }
      c += cc * a * (1 - cover); cover += a * (1 - cover); if (cover > .98) break;
    }
    if (cover < .004) continue;
    if (use < afar) { hit = float4(c + hit.rgb * (1 - cover), cover + hit.a * (1 - cover)); afar = use; } else { hit = float4(hit.rgb + c * (1 - hit.a), hit.a + cover * (1 - hit.a)); }
  }
  return hit;
}
#endif
float3 worldOf(Look L, int which, float2 s, float3 real) {
  float t = L.w0.z; float3 rd = rayOf(s), ro = eye.xyz;
#if WORLD == 1
  return voidWorld(L, rd);
#endif
#if WORLD == 2
  return holeWorld(L, rd, t);
#endif
#if WORLD == 3
  return roomWorld(L, ro, rd, t);
#endif
#if WORLD == 4
  return spaceWorld(L, rd, t);
#endif
#if WORLD == 5
  return wormWorld(L, rd, t);
#endif
#if WORLD == 6
  return sunsetWorld(L, ro, rd, t);
#endif
#if WORLD == 7
  return fireWorld(L, rd, t);
#endif
#if WORLD == 8
  return auroraWorld(L, rd, t);
#endif
#if WORLD == 9
  return rainWorld(L, rd, t);
#endif
#if WORLD == 10
  return linesWorld(L, s, real, t);
#endif
#if WORLD == 11
  {
      float3 d = turned(rd, -L.w0.w);
      float2 u = float2(.5 + atan2(d.y, d.x) / (2 * PI) * 2.2, .5 - asin(d.z) / PI * 2.2);
      return which ? tWorldB.SampleLevel(sWrap, u, 0).rgb : tWorldA.SampleLevel(sWrap, u, 0).rgb;
    }
#endif
  return real;
}
