// ---- car and ball in another skin: p is a place in the thing's own measure, the light of the game stays on it
float3 skinOf(int kind, float3 real, float3 p, float3 n, float3 rd, float3 a, float3 b, float t, float scale, int which) {
  float l = lum(real), shade = .28 + 1.45 * pow(l, .75); float3 q = p * scale;
  [branch] switch (kind) {
    case 1: return a * shade + pow(l, 4) * .7;
    case 2: { float3 r = reflect(rd, n); float e = .5 + .5 * r.z; float s = smoothstep(.45, .55, e) * .75 + .15 + .35 * noise(r * 5 + t * .1); return lerp(a * .25, b, s) * (.45 + shade * .6) + pow(l, 3); }
    case 3: { float3 r = reflect(rd, n); float s = .35 + .65 * smoothstep(-.2, .8, r.z) + .3 * noise(r * 6); return float3(1, .69, .22) * s * (.4 + shade * .75) + float3(1, .9, .6) * pow(l, 3); }
    case 4: { float v = fbm(q * 2.6 + float3(0, 0, -t * .35)), c = pow(saturate(1 - abs(v - .47) * 7), 2); return float3(.07, .05, .05) * shade + a * c * 2.2 + b * pow(c, 5) * 2; }
    case 5: { float v = fbm(q * 2.2 + t * .1); return lerp(a, b, saturate(v * 2 - .5)) * pow(v, 1.6) * 2.4 * (.6 + shade * .4) + stars(normalize(p + .01) + float3(t * .003, 0, 0), 34) * 2 + stars(p * .7, 18) + pow(l, 3) * .4; }
    case 6: { float3 g = abs(frac(q * 3 + float3(t * .4, 0, 0)) - .5); float ln = smoothstep(.07, .0, min(g.x, min(g.y, g.z))); return float3(.02, .02, .03) + real * .12 + lerp(a, b, .5 + .5 * sin(q.x * 3 + t * 2)) * ln * 2; }
    case 7: { float s = .55 + .45 * sin(p.z * 60 * scale - t * 9), f = pow(1 - saturate(abs(dot(n, rd))), 2); return a * (.12 + l * .9) * s + a * f * 1.4 + b * smoothstep(.97, 1, sin(p.x * 2 - t * 2.3)) * .7; }
    case 8: { float v = noise(q * 4) * .5 + noise(q * 11) * .5, c = smoothstep(.06, 0, abs(v - .5)); return lerp(a * .55, float3(.92, .98, 1), saturate(shade * .55 + v * .25)) * (.55 + shade * .5) + c * .35 + pow(l, 2) * .4; }
    case 9: { float2 u = abs(n.z) > .55 ? float2(p.y, -p.x) : float2(p.x, -p.z * .5); u = u * .5 / scale + .5; float3 k = which ? tSkinB.SampleLevel(sWrap, u, 0).rgb : tSkinA.SampleLevel(sWrap, u, 0).rgb; return k * shade + pow(l, 4) * .4; }
  }
  return real;
}
float3 grade(float3 c, float light, float sat, float contrast) {
  c = lerp(lum(c), c, sat); c = (c - .5) * contrast + .5; return max(c, 0) * light;
}
/** the whole picture as one scene has it */
float3 paint(int w, float2 uv, float2 m, float4 soft) {
  Look L = look[w]; float2 s = screenOf(uv);
  float3 real = tColor.SampleLevel(sLin, saturate(s), 0).rgb; float t = L.w0.z;
  float4 at = placeOf(s); float body = saturate(m.x + m.y);
  // ---- behind
  float3 back = grade(real, L.c1.w, L.c2.w, L.c3.w);
  back = lerp(back, lum(back) * L.tint.rgb * 1.7, L.tint.w);
#if WORLD > 0
  {
    float3 o = worldOf(L, w, s, real);
    // boost and light beside the car stay: only what shines, and only near it
    float shine = smoothstep(.55, .95, max(real.r, max(real.g, real.b))) * saturate((soft.x + soft.y) * 3.2) * L.misc.y;
    o = max(o, real * shine);
    // what stands on the floor leaves its shadow there, in every world
    if (at.z < 16 && at.w < 9e4) {
      float dark = 0;
      for (int i = 0; i < (int)cnt.x; i++) { float2 d = at.xy - cars[i].c.xy; float r = length(float2(dot(d, cars[i].x.xy) / (cars[i].x.w * 1.15), dot(d, cars[i].y.xy) / (cars[i].y.w * 1.25))); r = max(r, length(d) / (cars[i].x.w * 1.4)); dark = max(dark, smoothstep(1.25, .35, r) * smoothstep(260, 25, cars[i].c.z)); }
      if (cnt.y > 0) dark = max(dark, smoothstep(1.3, .1, length(at.xy - bal.xy) / bal.w) * smoothstep(420, 90, bal.z));
      o *= 1 - .72 * dark;
    }
    back = lerp(back, o, L.w0.y);
  }
#endif
  float afar = 1e9; float4 piece = 0; float3 view = rayOf(s); float deep = at.w / max(dot(view, fwd.xyz), .05);
#if THINGS
  int p0 = w ? (int)cnt.z : 0, p1 = w ? (int)cnt.w : (int)cnt.z;
  if (p1 > p0) {
    float3 light = 0; piece = piecesOf(p0, p1, eye.xyz, view, t, afar, light);
    // in the real arena its walls cover what lies behind them, in another world nothing is there but the pieces
    if (WORLD == 0 && afar > deep) piece = 0;
    back = back * (1 - piece.a) + piece.rgb; back += light;
  }
#endif
  float halo = saturate(soft.x * 1.7) * (1 - m.x), haloB = saturate(soft.y * 1.7) * (1 - m.y);
  back += L.rim.rgb * (pow(halo, 1.5) * L.rim.w + pow(haloB, 1.5) * L.misc.x) * (.9 + dep.w);
  if (body <= .001 || post.y > .5) return back;
  // ---- car and ball
  // (blades of grass before a tyre are the tyre's own dark)
  if (L.w0.x > .5 && m.x > m.y && at.z < GRASS && !inWheel(at.xyz) && tyreBehind(at.xyz)) real = float3(.018, .019, .022) * (.7 + .5 * saturate(at.z / GRASS));
  float3 front = real;
  float2 e = float2(1 / 1920., 1 / 1080.) * 1.5;
  float3 dx = placeOf(s + float2(e.x, 0)).xyz - at.xyz, dy = placeOf(s + float2(0, e.y)).xyz - at.xyz;
  float3 n = normalize(cross(dy, dx) + 1e-5), rd = normalize(at.xyz - eye.xyz); if (dot(n, rd) > 0) n = -n;
  if (m.y > m.x) {
    float3 p = (at.xyz - bal.xyz) / bal.w; n = normalize(p + 1e-4);
    front = skinOf((int)(L.b1.w + .5), real, p, n, rd, L.b1.rgb, L.b2.rgb, t, 1, w) * L.b2.w;
    front += L.rim.rgb * pow(1 - saturate(-dot(n, rd)), 3) * L.misc.x;
  } else {
    float which; float3 p = inCar(at.xyz, which); int c = max((int)which, 0);
    float3 ln = float3(dot(n, cars[c].x.xyz), dot(n, cars[c].y.xyz), dot(n, cars[c].z.xyz));
    float3 lr = float3(dot(rd, cars[c].x.xyz), dot(rd, cars[c].y.xyz), dot(rd, cars[c].z.xyz));
    float3 k = skinOf((int)(L.w1.y + .5), real, p, ln, lr, L.s1.rgb, L.s2.rgb, t, L.w1.w, w);
    front = lerp(lum(real), real, L.s2.w); if (L.w1.y > .5) front = lerp(front, k, L.w1.z);
    front = front * L.s1.w + L.rim.rgb * pow(1 - saturate(-dot(n, rd)), 3) * L.rim.w * .8;
  }
  if (piece.a > 0 && afar < deep - 20) front = front * (1 - piece.a) + piece.rgb;
  return lerp(back, front, body);
}
float4 psPaint(V i) : SV_Target { return float4(paint((int)(post.x + .5), i.uv, tMask.SampleLevel(sLin, i.uv, 0).xy, tSoft.SampleLevel(sLin, i.uv, 0)), 1); }
Texture2D tBefore : register(t9);
Texture2D tNow : register(t10);
float3 A(float2 u) { return tBefore.SampleLevel(sLin, u, 0).rgb; }
float3 B(float2 u) { return tNow.SampleLevel(sLin, u, 0).rgb; }
float4 psMix(V i) : SV_Target {
  float2 uv = i.uv; int kind = (int)(trn.x + .5); float t = trn.y;
  float2 mid = trn.zw, d = (uv - mid) * float2(size.x / size.y, 1); float r = length(d), a = atan2(d.y, d.x);
  float2 m = tMask.SampleLevel(sLin, uv, 0).xy;
  float3 c;
  if (t >= 1 || kind == 0) c = B(uv);
  else if (kind == 1) { c = t < .12 ? A(uv) : B(uv); c = lerp(c, 1.25, exp(-pow((t - .12) * 4.2, 2)) * step(.12, t) + smoothstep(0, .12, t) * step(t, .12)); }
  else if (kind == 2) c = lerp(A(uv), B(uv), smoothstep(0, 1, t));
  else if (kind == 3) {
    // through the hole: the old world is drawn into it, a ring of light opens on the new one
    float go = smoothstep(.28, 1, t), R = go * go * 1.9 - .02, pull = smoothstep(0, .5, t);
    float wob = (noise(float3(cos(a) * 2, sin(a) * 2, t * 9)) - .5) * .09 * go, edge = r - R - wob;
    if (edge < 0) c = B(uv);
    else {
      float2 q = spin(d, pull * 2.2 * exp(-r * 2.2)) * (1 + pull * .9 * exp(-r * 1.6)); float2 u = mid + q / float2(size.x / size.y, 1);
      c = A(saturate(u)); float dark = smoothstep(.0, .3 + pull * .5, r - .34 * pull);
      c = lerp(c * lerp(1, dark, pull), B(uv), saturate(m.x + m.y));
    }
    float ring = exp(-pow(edge * lerp(34, 9, go), 2)) * smoothstep(0, .25, t) * (1 - saturate(m.x + m.y));
    c += (look[1].rim.rgb * .4 + look[1].c2.rgb + .35) * ring * 2.2 + look[1].c2.rgb * exp(-abs(edge) * 7) * .55 * pull * (1 - go) * (1 - saturate(m.x + m.y));
  }
  else if (kind == 4) { float k = sin(t * PI), b = saturate(m.x + m.y); float2 u = mid + spin(d, k * 3.2 * exp(-r * 1.4)) / float2(size.x / size.y, 1); c = lerp(lerp(A(u), B(uv), smoothstep(.35, .65, t)), B(uv), b); }
  else if (kind == 5) { float x = uv.x + uv.y * .25 - t * 1.45 + .1; c = x > 0 ? A(uv) : B(uv); c += exp(-abs(x) * 60) * (look[1].c2.rgb + .4); }
  else { float b = floor(uv.y * 26), j = hash(float2(b, floor(t * 14))); float2 u = uv + float2((j - .5) * .22 * step(.55, j) * sin(t * PI), 0); u = lerp(u, uv, saturate(m.x + m.y)); c = hash(float2(b * .37, floor(t * 9))) < t * 1.2 - .1 ? B(u) : A(u); }
  return float4(max(c, 0), 1);
}
// ---- a word or a picture: a flat piece on the screen or in the arena, behind car and ball or in front
cbuffer Piece : register(b1) { float4 p0, p1, p2, p3, p4, p5, p6; };
// p0 middle x y, half width, half height (picture) | p1 cos sin alpha glow | p2 colour, kind | p3 edge colour, place | p4 its middle in the arena, how much shows | p5 right, half width | p6 up, half height
Texture2D tPiece : register(t8);
float4 psPiece(V i) : SV_Target {
  float2 uv = i.uv, u; float vis = 1;
  if (p3.w > 1.5) {
    float2 s = screenOf(uv); float3 rd = rayOf(s), n = normalize(cross(p5.xyz, p6.xyz)); float k = dot(p4.xyz - eye.xyz, n) / dot(rd, n);
    if (k <= 0) discard; float3 q = eye.xyz + rd * k - p4.xyz; u = float2(dot(q, p5.xyz) / p5.w, -dot(q, p6.xyz) / p6.w) * .5 + .5;
    vis = smoothstep(-6, 6, placeOf(s).w - k * dot(rd, fwd.xyz));
  } else {
    float2 d = (uv - p0.xy) * float2(size.x / size.y, 1); d = float2(d.x * p1.x + d.y * p1.y, -d.x * p1.y + d.y * p1.x);
    u = d / p0.zw * .5 + .5; if (p3.w < .5) { float2 m = tMask.SampleLevel(sLin, uv, 0).xy; vis = 1 - saturate(m.x + m.y); }
  }
  if (any(u < 0) || any(u > 1)) discard;
  float4 t = tPiece.Sample(sLin, u); float show = smoothstep(p4.w + .012, p4.w - .012, u.x), a; float3 c;
  if (p2.w > .5) { c = t.rgb * p2.rgb; a = t.a; c *= a; }
  else {  // r: the letters, g: their edge, b: the light around them
    float g = t.b * p1.w * (1 + dep.w * .8); c = p2.rgb * t.r + p3.rgb * (saturate(t.g - t.r) * .55 + g * .9 * (1 - t.r)); a = saturate(max(t.r, t.g * .7) + g * .2);
  }
  float k = p1.z * vis * show; return float4(c * k, a * k);
}
float4 psBright(V i) : SV_Target { float3 c = 0; for (int k = 0; k < 4; k++) c += min(tColor.SampleLevel(sLin, i.uv + (float2(k & 1, k >> 1) - .5) * 3 * size.zw, 0).rgb, 3); c /= 4; return float4(max(c - .75, 0), 1); }
float4 psPost(V i) : SV_Target {
  float2 q = i.uv - .5; q = spin(q * float2(size.x / size.y, 1), post.w) / float2(size.x / size.y, 1);
  float2 u = q / post.x + .5 + post.yz; float2 k = q * post2.x * .02;
  float3 c = float3(tColor.SampleLevel(sLin, u + k, 0).r, tColor.SampleLevel(sLin, u, 0).g, tColor.SampleLevel(sLin, u - k, 0).b);
  c += tSoft.SampleLevel(sLin, u, 0).rgb * .85; c = c / (1 + max(c - 1, 0) * .35);
  c *= 1 - post2.z * smoothstep(.25, .85, length(q * float2(.95, 1.05)));
  c += (hash(i.uv * size.xy + eye.w * 60) - .5) * post2.y * .22;
  if (abs(q.y + 0) > .5 - post2.w * .5) c = 0;
  return float4(saturate(c), 1);
}
V vsAll(uint id : SV_VertexID) { V o; o.uv = float2((id << 1) & 2, id & 2); o.pos = float4(o.uv * float2(2, -2) + float2(-1, 1), 0, 1); return o; }
