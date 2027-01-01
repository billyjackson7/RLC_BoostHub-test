// The show's shaders (goalfx_gpu.cpp). A compiler takes no string longer than 16 KB: they stand in pieces.
static const char kCommon[] = R"FX(
cbuffer N : register(b0) {
  float4 eye, fwd, rgt, upv, cen, scr, dep, hot, mid, deep, tc, tr, tu, ph, ex, car[12];
};
// eye.w time | fwd.w tanH | rgt.w tanV | upv.w seed | scr size, 1/size | dep far, near, there?, card is slow
// tc.w name there? | ph hole's radius, time since the nova, flash, dim | ex points of the name, encode?, steps, -
#define T eye.w
#define NT ph.y
SamplerState lin : register(s0);
SamplerState rep : register(s1);
Texture2D<float> depthT : register(t0);
Texture3D<float> noiseT : register(t1);
float h1(float n) { return frac(sin(n * 12.9898 + upv.w) * 43758.5453); }
float h2(float2 p) { return frac(52.9829189 * frac(dot(p, float2(.06711056, .00583715)))); }
float3 rnd3(float n) { return float3(h1(n), h1(n + 17.17), h1(n + 41.7)); }
float3 dirOf(float n) { float z = h1(n) * 2 - 1, a = h1(n + 7.7) * 6.2831853; return float3(sqrt(1 - z * z) * float2(cos(a), sin(a)), z); }
float3 rayOf(float2 uv) { float2 q = float2(uv.x * 2 - 1, 1 - uv.y * 2); return normalize(fwd.xyz + q.x * fwd.w * rgt.xyz + q.y * rgt.w * upv.xyz); }
float2 uvOf(float3 d) { float z = max(dot(d, fwd.xyz), 1e-3); return float2(.5 + .5 * dot(d, rgt.xyz) / (z * fwd.w), .5 - .5 * dot(d, upv.xyz) / (z * rgt.w)); }
float4 clipOf(float3 p) { float3 d = p - eye.xyz; float w = dot(d, fwd.xyz); return float4(dot(d, rgt.xyz) / fwd.w, dot(d, upv.xyz) / rgt.w, w * .5, w); }
float rawAt(float2 uv) { uint w, h; depthT.GetDimensions(w, h); return depthT.Load(int3(clamp(uv * float2(w, h), 0, float2(w, h) - 1), 0)); }
float farAt(float2 uv) { // along the view
  if (dep.z < .5) return 1e6;
  float d = rawAt(uv) - dep.x;
  return d > -1e-6 ? 1e6 : dep.y / d;
}
static float gH = 0;  // where in the rainbow (the highest rank's explosions have all colours: hot.w)
float3 heat(float x) { // 0 dark .. 1 brand .. 2 and more: white hot
  x = clamp(x, 0, 3.4);
  float3 D = deep.rgb, M = mid.rgb, H = hot.rgb, W = float3(1.9, 1.5, 1.15);
  if (hot.w > .5) { float3 a = frac(gH + T * .22 + float3(0, .67, .33)) * 6.2831853; M = pow(.5 + .5 * cos(a), 1.6) * .95 + .02, H = lerp(M, float3(1, 1, 1), .42), D = M * .16, W = float3(1.7, 1.7, 1.8); }
  else if (mid.w > .5) W = float3(1.5, 1.5, 1.5) + hot.rgb * .35;
  return x < 1 ? lerp(D * x, M, x * x) : x < 2 ? lerp(M, H * 1.25, x - 1) : lerp(H * 1.25, W, (x - 2) / 1.4);
}
struct V { float4 p : SV_Position; float2 uv : TEXCOORD0; };
V fullVS(uint i : SV_VertexID) { V o; o.uv = float2((i << 1) & 2, i & 2); o.p = float4(o.uv * float2(2, -2) + float2(-1, 1), 0, 1); return o; }
)FX";

static const char kMarch[] = R"FX(
struct O { float4 e : SV_Target0; float4 w : SV_Target1; };
float disc(float3 q, float3 nrm, float3 v, out float3 col) {
  float r = length(q);
  float3 a = normalize(cross(nrm, float3(.31, .95, .02))), b = cross(nrm, a);
  float2 c = float2(dot(q, a), dot(q, b));
  float turn = 11 * pow(r, -1.5) * (T + .5) * 3.2 + .55 * r;     // the inner rings run faster
  float s, k; sincos(turn, s, k);
  float2 m = float2(c.x * k - c.y * s, c.x * s + c.y * k) / r;
  float n = noiseT.SampleLevel(rep, float3(m * .42, r * .33 - T * .8), 0) * .62 + noiseT.SampleLevel(rep, float3(m * 1.1, r * .9 - T * 1.5), 0) * .5;
  float band = smoothstep(2.3, 3.0, r) * smoothstep(9.2, 4.2, r);
  float3 run = normalize(cross(nrm, q));
  float dop = 1 + .5 * dot(run, -v);                             // what comes at us is brighter
  float x = band * (2.1 * n * n * n + .10) * dop * dop;
  col = heat(x * 2.3 * smoothstep(10, 2.4, r) + smoothstep(4.2, 2.4, r) * .8) * (.10 + 1.15 * x);
  return saturate(band * (n * 1.7 - .1));
}
O hole(float2 uv, float3 rd, float rs, float sceneD) {
  O o; o.e = float4(0, 0, 0, 1), o.w = 0;
  const float R = 15;
  float3 p = (eye.xyz - cen.xyz) / rs;
  float b = dot(p, rd), c = dot(p, p) - R * R, disk = b * b - c;
  if (disk < 0) return o;
  float t0 = max(0, -b - sqrt(disk));
  float front = saturate((sceneD / rs + b + 2.2) / 2.2);          // something stands before the hole
  if (front <= 0) return o;
  float3 q = p + rd * t0, v = rd, col = 0;
  float gone = t0, Tr = 1;
  float3 hh = cross(q, v); float h = dot(hh, hh);
  float3 nrm = normalize(float3(.34, cen.w * -.46, .86));
  float s0 = dot(q, nrm);
  int steps = (int)ex.z;
  bool eaten = false;
  float near = 1e3;
  [loop] for (int i = 0; i < steps; i++) {
    float r = length(q);
    near = min(near, r);
    float ds = clamp((r - .7) * .16, .045, 1.1) * (72.0 / steps);
    v += -1.5 * h * q / (r * r * r * r * r) * ds;
    float3 n = q + v * ds;
    gone += ds;
    float s1 = dot(n, nrm);
    if (s0 * s1 < 0) {
      float3 x = lerp(q, n, s0 / (s0 - s1));
      if (gone * rs < sceneD) { float3 cc; float al = disc(x, nrm, normalize(v), cc); col += Tr * cc * step(length(x), 9.3) * step(2.2, length(x)); Tr *= 1 - al * .75; }
    }
    q = n, s0 = s1;
    if (r < 1.02) { eaten = true; break; }
    if (r > R + .5 && dot(q, v) > 0) break;
  }
  col += heat(2.3) * Tr * exp(-abs(near - 1.52) * 15) * (eaten ? .15 : .8);   // light that ran around it
  float imp = sqrt(h);
  float2 to = uvOf(v);
  float bend = smoothstep(R * .95, 4.5, imp) * .8;
  o.w.xy = eaten || dot(v, fwd.xyz) < .05 ? 0 : clamp((to - uv) * bend, -.5, .5) * front;
  o.e = float4(col * front, lerp(1, eaten ? 0 : Tr, front));
  return o;
}
O nova(float2 uv, float3 rd, float sceneD) {
  O o; o.e = float4(0, 0, 0, 1), o.w = 0;
  float a = NT;
  float3 p = eye.xyz - cen.xyz;
  float along = -dot(p, rd), miss = sqrt(max(0, dot(p, p) - along * along));
  // the wave through the air: a shell that bends what is behind it
  float Rs = 5200 * (1 - exp(-1.15 * a)), wide = 70 + Rs * .055;
  float2 c = uvOf(-p), dirS = (uv - c) * float2(scr.x * scr.w, 1);
  float shell = exp(-pow((miss - Rs) / wide, 2)) * exp(-2.1 * a) * step(0, along);
  o.w.xy = -normalize(dirS + 1e-5) * float2(scr.w * scr.y * scr.y * scr.z, 1) * shell * .085;
  float3 col = hot.rgb * shell * .22 * saturate(1 - miss / 4200);
  // the fire
  float R = 1850 * (1 - exp(-4.6 * a)) + 40, age = a / .88;
  float disk = R * R - miss * miss;
  float Tr = 1;
  if (disk > 0 && age < 1) {
    float half_ = sqrt(disk), from = max(0, along - half_), to = min(along + half_, sceneD);
    int steps = (int)(ex.z * .55);
    float ds = (to - from) / steps;
    if (ds > 0) {
      float x = from + ds * h2(uv * scr.xy * .5 + frac(T * 7) * 57);
      float cool = exp(-2.6 * age), k = ds / R * 17;
      [loop] for (int i = 0; i < steps && Tr > .02; i++, x += ds) {
        float3 q = (p + rd * x) / R;
        float r = length(q);
        float3 w = q * .34 + upv.w * .13 - q / max(r, .05) * a * .055;
        float n = noiseT.SampleLevel(rep, w, 0);
        float n2 = noiseT.SampleLevel(rep, w * 2.9 + n * .30 + a * .07, 0);
        float n3 = 1 - abs(noiseT.SampleLevel(rep, w * 7.3 + n2 * .24 - a * .05, 0) * 2 - 1);   // folds, thin as threads
        n = n * .50 + n2 * .30 + n3 * .20;
        // rays that shoot out of it: the noise of the direction alone
        float ray = noiseT.SampleLevel(rep, q / max(r, .05) * .47 + upv.w, 0);
        float d = saturate((n * 2.1 - .46 + (ray - .5) * 1.5 - r * (.62 + age * .55)) * 3.4) * smoothstep(1, .82, r);
        if (d > .002) {
          float al = 1 - exp(-d * k * (1 - age * .55));
          float fold = saturate(n3 * 1.25 - .15), hotness = (d * fold * (3.5 - r * 2.0) + .12) * (.30 + 1.0 * cool) + pow(1 - r, 4) * 1.6 * cool;
          float3 e = heat(hotness) * (.30 + 1.1 * cool) * (.10 + hotness * hotness * .42) * smoothstep(1, .5, age);
          col += Tr * al * e;
          Tr *= 1 - al * .93 * smoothstep(1, .5, age);
        }
      }
    }
  }
  // the core
  col += heat(2.8) * 2.4 * exp(-miss / (150 + 420 * a)) * exp(-9 * a) * step(0, along) * smoothstep(-300, 100, sceneD - along);
  o.e = float4(col, Tr);
  return o;
}
O marchPS(V i) {
  float3 rd = rayOf(i.uv);
  float d = farAt(i.uv) / max(.05, dot(rd, fwd.xyz));
  if (ph.x > 1) return hole(i.uv, rd, ph.x, d);
  if (NT >= 0) return nova(i.uv, rd, d);
  O o; o.e = float4(0, 0, 0, 1), o.w = 0; return o;
}
)FX";

static const char kSparks[] = R"FX(
StructuredBuffer<float2> pointT : register(t2);
Texture2D<float> nameT : register(t3);
struct S { float4 p : SV_Position; float2 q : TEXCOORD0; float4 c : COLOR0; float d : TEXCOORD1; };
// a streak from a to b, never thinner than a point of the screen
S streak(uint v, float3 a, float3 b, float size, float3 col) {
  S o;
  float2 k = float2(v == 1 || v == 2 || v == 4 ? 1 : 0, v == 2 || v == 4 || v == 5 ? 1 : 0);
  float4 ca = clipOf(a), cb = clipOf(b);
  o.q = k * 2 - 1, o.d = min(ca.w, cb.w), o.c = 0, o.p = float4(0, 0, -1, 1);
  if (o.d < 12) return o;
  float2 sa = ca.xy / ca.w * scr.xy * .5, sb = cb.xy / cb.w * scr.xy * .5, ax = sb - sa;
  float len = length(ax);
  ax = len > .01 ? ax / len : float2(1, 0);
  float px = size / o.d / fwd.w * scr.x * .5, most = scr.y * .0035, thin = clamp(px, .8, most);
  float2 s = lerp(sa, sb, k.x) + ax * (k.x * 2 - 1) * thin + float2(-ax.y, ax.x) * (k.y * 2 - 1) * thin;
  o.p = float4(s / (scr.xy * .5), .5, 1);
  o.c = float4(col * saturate(px / .8) * saturate(o.d / 700 - .15) , len / thin);
  return o;
}
float3 flight(float3 v0, float k, float t, float g) {
  float3 p = cen.xyz + v0 * (1 - exp(-k * t)) / k;
  p.z -= g * t * t * .5;
  float f = 6;
  p.z = p.z < f ? f + (f - p.z) * .32 * exp(-t * .8) : p.z;                       // off the floor
  return p;
}
S sparkVS(uint v : SV_VertexID, uint id : SV_InstanceID) {
  float n = id * 1.618 + 3; float3 r = rnd3(n);
  if (NT < 0) { // drawn into the hole
    float at = r.x * .45, life = (T - at) / (.16 + .22 * r.y);
    if (life < 0 || life > 1 || ph.x < 1 || id > 1500) { S o = (S)0; o.p = float4(0, 0, -1, 1); return o; }
    float3 d = dirOf(n + 90), side = normalize(cross(d, float3(.34, .4, .86)));
    float R = 500 + 1700 * r.z;
    float e0 = life * life, e1 = saturate(life + .07); e1 *= e1;
    float3 a = cen.xyz + (d * cos(e0 * 2.2) + side * sin(e0 * 2.2)) * R * (1 - e0);
    float3 b = cen.xyz + (d * cos(e1 * 2.2) + side * sin(e1 * 2.2)) * R * (1 - e1);
    float in_ = smoothstep(2.4, 4.5, R * (1 - e1) / ph.x);                          // nothing shines inside the hole
    return streak(v, a, b, 2.4 + 2 * r.y, heat(.9 + life * 1.5) * life * .9 * in_);
  }
  float3 d = dirOf(n + 50);
  d = normalize(d + float3(0, cen.w * .55, .32));                                    // out of the goal, and up
  float fast = pow(r.x, 2.4), life = NT / (.55 + 2.3 * r.y * r.y);
  if (life > 1) { S o = (S)0; o.p = float4(0, 0, -1, 1); return o; }
  float3 v0 = d * (900 + 7800 * fast);
  float k = 1.5 + 1.6 * r.z, g = 420 + 500 * r.y, dt = .012 + .03 * fast;
  float3 a = flight(v0, k, NT, g), b = flight(v0, k, max(0, NT - dt), g);
  float wob = (noiseT.SampleLevel(rep, a * .0011 + T * .1, 0) - .5) * 300 * saturate(NT - .3);
  a += wob * float3(1, .3, .5), b += wob * float3(1, .3, .5);
  float tw = .65 + .35 * sin(T * (30 + 50 * r.z) + n);
  return streak(v, a, b, 1.6 + 4.2 * r.z * r.z, heat(2.7 * (1 - life) + .45) * (1 - life * life) * tw * (.8 + .9 * fast));
}
// embers that become the name, and leave it again
S emberVS(uint v : SV_VertexID, uint id : SV_InstanceID) {
  float n = id * 2.39 + 11; float3 r = rnd3(n);
  S none = (S)0; none.p = float4(0, 0, -1, 1);
  if (tc.w < .5 || ex.x < 1 || NT < 0) return none;
  if (id % 5 == 0) { // two comets that run around the name
    float on = smoothstep(1.15, 1.6, T) * smoothstep(2.95, 2.5, T);
    if (on <= 0) return none;
    float lag = r.x * r.x * 2.3, w0 = T * 4.4 - lag + (id % 2) * 3.14159265, w1 = w0 - .05;
    float3 out_ = normalize(cross(tr.xyz, tu.xyz)) * length(tr.xyz) * .55, j = (dirOf(n) * (8 + 85 * lag * r.y));
    float tilt = id % 2 ? .75 : -.75, big = 1.22 + .1 * r.z * lag;
    float3 a = tc.xyz + (cos(w0) * (tr.xyz + tu.xyz * tilt) + sin(w0) * out_) * big + j, b = tc.xyz + (cos(w1) * (tr.xyz + tu.xyz * tilt) + sin(w1) * out_) * big + j;
    float behind = dot(sin(w0) * out_, tc.xyz - eye.xyz) > 0 ? .4 : 1, tw = .6 + .4 * sin(T * 40 * r.z + n);
    return streak(v, a, b, 3.5 + 5 * r.z * exp(-lag * 2), heat(2.9 * exp(-lag * 1.3) + .25) * on * behind * tw * (.35 + 1.1 * exp(-lag * 2.2)));
  }
  float2 q = pointT[id % (uint)ex.x];
  float3 goal = tc.xyz + q.x * tr.xyz + q.y * tu.xyz;
  float land = (.95 - .62) + (q.x * .5 + .5) * .42 + r.x * .12;
  float leave = (2.45 - .62) + (q.x * .5 + .5) * .35 + r.y * .25;
  float3 a, b; float glow;
  float3 v0 = dirOf(n + 3) * (900 + 1800 * r.z);
  if (NT < land) {
    float x = NT / land, y = max(0, x - .06);
    float3 p0 = cen.xyz + v0 * (1 - exp(-3 * NT)) / 3 * 1.6, p1 = cen.xyz + v0 * (1 - exp(-3 * max(0, NT - .02))) / 3 * 1.6;
    float w = x * x * x, w1 = y * y * y;
    a = lerp(p0, goal, w), b = lerp(p1, goal, w1), glow = 1.1 + 1.1 * x;
  } else if (NT < leave) {
    a = b = goal + (r - .5) * 6, glow = 2.2 * exp(-(NT - land) * 5.5) + (r.z > .93 ? .5 * abs(sin(T * 9 + n)) : 0);
    if (glow < .03) return none;
  } else {
    float x = (NT - leave) / (.6 + .9 * r.z), y = max(0, x - .05);
    if (x > 1) return none;
    float3 go = float3((r.xy - .5) * 420, 260 + 520 * r.y);
    float3 sw = float3(noiseT.SampleLevel(rep, goal * .0013 + x * .3, 0) - .5, noiseT.SampleLevel(rep, goal * .0013 + x * .3 + .4, 0) - .5, 0) * 900;
    a = goal + (go + sw * x) * x, b = goal + (go + sw * y) * y, glow = 1.9 * (1 - x) * (1 - x) + .1 * (1 - x);
  }
  return streak(v, a, b, 2.2 + 2.6 * r.x * r.x, heat(.8 + glow * .8) * glow * .7);
}
// lightning: arcs of 18 pieces
float3 arc(float s, uint k) {
  float x = k / 18.0, beat = floor(T * 22) + s * 31;
  float3 d = normalize(dirOf(s * 5.1 + floor(T * 11)) + float3(0, cen.w * .5, .3)), side = normalize(cross(d, float3(.2, .3, .9))), up = cross(d, side);
  float len = (500 + 1500 * h1(s * 3 + beat)) * saturate(.35 + NT * 2);
  float2 j = float2(noiseT.SampleLevel(rep, float3(x * .55, beat * .137, .1), 0), noiseT.SampleLevel(rep, float3(x * .55, beat * .137, .6), 0)) - .5;
  float2 f = float2(h1(k + beat * 1.3), h1(k + beat * 2.1 + 5)) - .5;
  return cen.xyz + d * len * x + (side * (j.x * 1.5 + f.x * .16) + up * (j.y * 1.5 + f.y * .16)) * len * x * (1.3 - x * .6);
}
S boltVS(uint v : SV_VertexID, uint id : SV_InstanceID) {
  S none = (S)0; none.p = float4(0, 0, -1, 1);
  uint k = id % 18, s = id / 18;
  float on = step(.35, h1(floor(T * 22) * 1.7 + s * 9.1)) * exp(-2.4 * max(0, NT)) * step(NT, 1.1);
  if (NT < 0 || on < .02) return none;
  return streak(v, arc(s, k), arc(s, k + 1), 5.5 * (1 - k / 22.0), (hot.rgb + float3(.6, .5, .55)) * on * 1.6);
}
float4 sparkPS(S i) : SV_Target {
  float behind = dep.z < .5 ? 1 : saturate((farAt(i.p.xy * scr.zw) - i.d) / 25 + 1);
  float2 q = i.q; float l = i.c.w + 1;
  q.x = max(0, abs(q.x) * l - (l - 1));
  float f = saturate(1 - dot(q, q));
  float tail = lerp(1, saturate(.5 - i.q.x * .5), saturate(i.c.w * .2));
  return float4(i.c.rgb * f * f * (.25 + tail) * behind, 0);
}
// the name, in depth: the same letters one behind the other
struct L { float4 p : SV_Position; float2 uv : TEXCOORD0; float k : TEXCOORD1; float d : TEXCOORD2; float2 w : TEXCOORD3; };
L nameVS(uint v : SV_VertexID, uint id : SV_InstanceID) {
  L o; float2 q = float2(v == 1 || v == 2 || v == 4 ? 1 : -1, v == 2 || v == 4 || v == 5 ? -1 : 1);
  o.k = id / 13.0;                                                                 // 0 the back, 1 the face
  float3 back = normalize(cross(tr.xyz, tu.xyz)); back *= dot(back, tc.xyz - eye.xyz) > 0 ? 1 : -1;
  float3 p = tc.xyz + q.x * tr.xyz + q.y * tu.xyz + back * (1 - o.k) * length(tu.xyz) * .30;
  o.p = clipOf(p), o.d = o.p.w, o.uv = float2(q.x, -q.y) * .5 + .5, o.w = q;
  return o;
}
float4 namePS(L i) : SV_Target {
  float c = nameT.Sample(lin, i.uv);
  if (c < .02 || tc.w < .5) discard;
  float a = T - .95 - i.uv.x * .42;                                                // the glow runs from left to right
  float burn = (T - 2.45 - i.uv.x * .3) / .62;
  float n = noiseT.SampleLevel(rep, float3(i.uv * float2(2.6, .7), .3), 0) * .7 + noiseT.SampleLevel(rep, float3(i.uv * float2(7, 1.9), .7), 0) * .3;
  float rest = n * 1.5 - .25 - burn * 1.15;
  if (a < 0 || (burn > 0 && rest < 0)) discard;
  float hotN = exp(-a * 4.2), edge = burn > 0 ? saturate(1 - rest * 7) * saturate(burn * 5) : 0;
  float3 col;
  if (i.k > .99) {
    float y = i.uv.y, sheen = exp(-pow((i.uv.x + y * .16 - frac((T - 1.35) * .62) * 1.6 + .2) * 13, 2));
    float3 up = lerp(float3(.98, .97, 1), float3(.36, .35, .40), smoothstep(.12, .50, y)), low = lerp(float3(.13, .015, .02), float3(1, .30, .22), smoothstep(.50, .92, y));
    if (i.uv.x > tr.w) { // HUB: red metal, as in the logo
      up = lerp(float3(1.25, .16, .13), float3(.55, .012, .02), smoothstep(.12, .50, y)), low = lerp(float3(.07, 0, .004), float3(1.1, .07, .05), smoothstep(.50, .92, y));
    } else low = lerp(float3(.05, .05, .075), float3(.80, .82, .92), smoothstep(.50, .92, y));
    col = (y < .505 ? up : low) * 1.35 + sheen * 1.8;                                // chrome: sky above, glow below
    float2 px = float2(1.4, 0) / float2(1024, 256);
    float rim = saturate((nameT.Sample(lin, i.uv + float2(-.0022, -.010)) - nameT.Sample(lin, i.uv + float2(.0022, .010))) * -1);
    col += rim * hot.rgb * 1.6;
  } else col = lerp(deep.rgb * .10, mid.rgb * 1.5, i.k * i.k * i.k);                     // the sides glow
  col += heat(1.4 + hotN * 1.6) * hotN * 3.4 + heat(2.1) * edge * 3;
  float al = c * smoothstep(0, .05, a);
  if (dep.z > .5) al *= saturate((farAt(i.p.xy * scr.zw) - i.d) / 30 + 1);
  return float4(col * al, al);
}
)FX";

static const char kEnd1[] = R"FX(
Texture2D<float4> aT : register(t4);
Texture2D<float4> bT : register(t5);
Texture2D<float4> cT : register(t6);
Texture2D<float4> sceneT : register(t7);
Texture2D<float4> bloomT : register(t8);
// what shines: both pictures of ours together, smaller; then smaller and smaller, and back up
float4 firstPS(V i) : SV_Target {
  float2 d = scr.zw * 1.5; float3 c = 0;
  [unroll] for (int k = 0; k < 4; k++) { float2 u = i.uv + d * float2(k & 1 ? 1 : -1, k & 2 ? 1 : -1); float4 g = bT.SampleLevel(lin, u, 0); c += min(aT.SampleLevel(lin, u, 0).rgb * (1 - g.a) + g.rgb, 40); }
  return float4(c * .25, 1);
}
float4 downPS(V i) : SV_Target {
  uint w, h; aT.GetDimensions(w, h); float2 d = 1.0 / float2(w, h); float3 c = aT.SampleLevel(lin, i.uv, 0).rgb * .5;
  [unroll] for (int k = 0; k < 4; k++) c += aT.SampleLevel(lin, i.uv + d * float2(k & 1 ? 1 : -1, k & 2 ? 1 : -1), 0).rgb * .125;
  return float4(c, 1);
}
float4 upPS(V i) : SV_Target {
  uint w, h; aT.GetDimensions(w, h); float2 d = 1.0 / float2(w, h); float3 c = 0;
  [unroll] for (int y = -1; y <= 1; y++) [unroll] for (int x = -1; x <= 1; x++) c += aT.SampleLevel(lin, i.uv + d * float2(x, y), 0).rgb * (2 - abs(x)) * (2 - abs(y)) / 16;
  return float4(c * .82, 0);  // laid over the one below, which stays
}
float2 cell(float2 p) { float2 q = float2(dot(p, float2(127.1, 311.7)), dot(p, float2(269.5, 183.3))); return frac(sin(q) * 43758.5453); }
float cracks(float2 p) { // how far the nearest border between two plates is
  float2 g = floor(p), f = p - g; float a = 9, b = 9;
  [unroll] for (int y = -1; y <= 1; y++) [unroll] for (int x = -1; x <= 1; x++) { float2 o = float2(x, y); float d = length(o + cell(g + o) - f); if (d < a) b = a, a = d; else if (d < b) b = d; }
  return b - a;
}
)FX";

// the other world: after the blast the arena is in space, with planets that came out of it
static const char kSpace[] = R"FX(
float h3(float3 p) { p = frac(p * .3183099 + .1); p *= 17; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float stars(float3 d, float s, float k) {
  float3 q = d * s, c = floor(q), f = q - c - .5;
  float h = h3(c);
  float3 o = float3(h3(c + 3.1), h3(c + 7.7), h3(c + 5.3)) * .5 - .25;
  return h > .86 ? exp(-dot(f - o, f - o) * k) * (.4 + 1.6 * frac(h * 91)) * (.75 + .25 * sin(T * 6 + h * 900)) : 0;
}
float3 sky(float3 d) {
  float a = noiseT.SampleLevel(rep, d * .31 + float3(.2, .1, T * .006), 0);
  float b = noiseT.SampleLevel(rep, d * .74 + a * .30 + .37, 0);
  float c = noiseT.SampleLevel(rep, d * 1.9 + b * .24 + .11, 0);
  float e = noiseT.SampleLevel(rep, d * 4.7 + c * .15, 0);
  float cloud = smoothstep(.38, .92, a * .42 + b * .36 + c * .22 + e * .10), vein = pow(saturate(1 - abs(b - .5) * 5), 3) * c;
  float3 col = lerp(float3(.006, .004, .030), float3(.045, .012, .16), a);
  col += cloud * cloud * lerp(float3(.10, .16, .95), float3(.95, .09, .62), smoothstep(.35, .7, c)) * (.35 + .9 * e);
  col += vein * float3(.05, .55, .75) * .55;
  float at = saturate(dot(d, normalize(float3(0, -cen.w, .22))));                 // it still glows where it all began
  col += (mid.rgb * .55 + hot.rgb * .35) * pow(at, 7) * (.25 + cloud) * .8;
  float dust = 1 - .75 * smoothstep(.55, .8, noiseT.SampleLevel(rep, d * 1.1 + .7, 0));
  col *= dust;
  float st = stars(d, 42, 95) * 1.6 + stars(d, 95, 60) * .8;
  col = col * .30 + col * col * .16;                                              // deep and dark: only the thick of a cloud shines
  return col + st * lerp(float3(.7, .82, 1), float3(1, .82, .66), frac(st * 7)) * 1.5;
}
#define PLANETS 7
float4 planet(int i, out float born) {
  static const float4 where_[PLANETS] = { float4(0, 6150, 900, 800), float4(-5400, 8600, 2700, 1050), float4(4300, 7900, 3500, 640), float4(8200, 3300, 2100, 1350),
    float4(-8000, 300, 2500, 1000), float4(1500, 11500, 5200, 520), float4(-1500, -10500, 3300, 1900) };
  float4 w = where_[i]; w.y *= -cen.w;
  float x = saturate((NT - (i ? .10 + .05 * i : .30)) / (i ? .95 : .75)) - 1;
  born = 1 + 2.4 * x * x * x + 1.4 * x * x;                                         // a little too far, and back
  float gone = smoothstep(2.82, 2.45, NT);
  born *= gone;
  w.xyz = lerp(cen.xyz, w.xyz, i ? born : saturate(born)); w.w *= max(born, 0);
  if (i) w.xyz += float3(sin(T * .5 + i * 2), cos(T * .4 + i), sin(T * .7 + i * 3)) * 90;
  return w;
}
float3 ringN() { return normalize(float3(.27, cen.w * .36, .89)); }
float3 ground(int k, float3 n, out float shine) { // what a planet is made of
  float s, c; sincos(T * (k ? .35 : .5) + k * 1.3, s, c);
  float3 ax = k ? normalize(float3(.2 * k - .5, .3, 1)) : ringN(), u = normalize(cross(ax, float3(.9, .1, .3))), v = cross(ax, u);
  float3 q = float3(dot(n, u) * c - dot(n, v) * s, dot(n, u) * s + dot(n, v) * c, dot(n, ax));
  float a = noiseT.SampleLevel(rep, q * .46 + k * .23, 0), b = noiseT.SampleLevel(rep, q * 1.5 + a * .3 + k * .11, 0), e = noiseT.SampleLevel(rep, q * 4.6 + b * .2, 0);
  shine = 0;
  if (k == 0 || k == 4) { // gas in bands
    float l = q.z * 7.5 + (a - .5) * 1.5 + (b - .5) * .9, w = .5 + .5 * sin(l * 2.6), w2 = .5 + .5 * sin(l * 6.1 + 1);
    float3 x = k ? lerp(float3(.16, .05, .50), float3(.62, .32, .95), w) : lerp(float3(.42, .018, .03), float3(.92, .30, .09), w);
    x = lerp(x, k ? float3(.95, .75, 1) : float3(1, .74, .46), w2 * w2 * .5);
    float2 eye_ = float2(atan2(q.y, q.x) - .6, (q.z + .28) * 2.2); float storm = exp(-dot(eye_, eye_) * 14);
    return lerp(x, k ? float3(.2, .8, 1) : float3(.75, .03, .02), storm * .85) * (.72 + .5 * e);
  }
  if (k == 1) return lerp(float3(.10, .38, .80), float3(.85, .97, 1), smoothstep(.35, .75, b * .7 + e * .4)) * (.7 + .4 * a);   // ice
  if (k == 2) { float f = pow(saturate(1 - abs(b - .5) * 6), 2.5); shine = f * 1.6; return lerp(float3(.07, .03, .035), float3(.18, .08, .07), e); }      // lava
  if (k == 3) { float land = smoothstep(.52, .58, a * .6 + b * .4), cl = smoothstep(.5, .75, noiseT.SampleLevel(rep, q * .9 + float3(T * .02, 0, .6) + e * .1, 0));
    return lerp(lerp(float3(.015, .11, .42), lerp(float3(.05, .32, .09), float3(.45, .34, .16), e), land), float3(.95, .97, 1), max(cl * .85, smoothstep(.82, .9, abs(q.z)))); }
  if (k == 5) return (.30 + .5 * b) * (1 - .55 * smoothstep(.62, .72, e)) * float3(.85, .82, .80);
  return lerp(float3(.02, .30, .32), float3(.30, .95, .72), .5 + .5 * sin(q.z * 9 + a * 6)) * (.7 + .5 * e);
}
static const float3 airOf[PLANETS] = { float3(1, .34, .12), float3(.35, .75, 1), float3(1, .25, .05), float3(.25, .55, 1), float3(.65, .3, 1), float3(.3, .3, .35), float3(.2, 1, .8) };
// planets along a ray: rgb and how much of what is behind is covered
float4 worlds(float3 o, float3 d, float most) {
  float3 sun = normalize(float3(-.62, cen.w * .62, .48));
  float4 col = 0; float near_ = most;
  float3 air = 0; float born;
  [loop] for (int i = 0; i < PLANETS; i++) {
    float4 w = planet(i, born);
    if (w.w < 5) continue;
    float3 q = o - w.xyz; float b = dot(q, d), miss = sqrt(max(0, dot(q, q) - b * b)), disk = w.w * w.w - miss * miss;
    float t = -b - sqrt(max(disk, 0));
    if (disk > 0 && t > 0 && t < near_) {
      float3 n = (q + d * t) / w.w; float shine;
      float3 g = ground(i, n, shine);
      float3 sun_ = i == 4 || i == 6 ? sun * float3(1, -1, 1) : sun;                // those behind us show their bright side too
      float l = dot(n, sun_), day = smoothstep(-.18, .75, l), rim = pow(1 - saturate(-dot(n, d)), 3);
      if (i == 0) { // the ring's shadow
        float3 rn = ringN(); float k = -dot(n, rn) / (abs(dot(sun, rn)) < .01 ? .01 : dot(sun, rn)); float rr = length(n + sun * k);
        if (k > 0) day *= 1 - .65 * smoothstep(1.36, 1.45, rr) * smoothstep(2.3, 2.1, rr);
      }
      float edge = saturate(sqrt(disk) / w.w * 14);
      float3 c = g * (day * .82 + .010) + airOf[i] * rim * (.10 + 1.0 * day) + shine * float3(1.6, .42, .06);
      c += (mid.rgb * 1.4 + hot.rgb) * saturate(-dot(n, normalize(cen.xyz - w.xyz)) * -1) * .22 * exp(-1.2 * NT);
      col = lerp(col, float4(c, 1), edge); near_ = t;
    } else if (b < 0 && -b < near_ + w.w * 2) air += airOf[i] * exp(-max(0, miss - w.w) / (w.w * .085)) * .42 * saturate(born) * step(0, miss - w.w);
  }
  air *= .6;
  // the ring of the big one
  float4 w = planet(0, born); float3 rn = ringN(); float dn = dot(d, rn), t = dot(w.xyz - o, rn) / (abs(dn) < 1e-4 ? 1e-4 : dn);
  if (t > 0 && t < near_ && w.w > 5) {
    float3 h = o + d * t - w.xyz; float rr = length(h) / w.w;
    if (rr > 1.3 && rr < 2.45) {
      float open = smoothstep(.55, 1.15, NT);                                         // it spreads out
      float line_ = noiseT.SampleLevel(rep, float3(rr * 1.9, .3, .1), 0) * .65 + noiseT.SampleLevel(rep, float3(rr * 7.3, .7, .4), 0) * .5;
      float al = smoothstep(1.3, 1.4, rr) * smoothstep(1.35 + 1.1 * open, 1.25 + 1.05 * open, rr) * saturate(line_ * 1.9 - .42) * (1 - .8 * smoothstep(.03, 0, abs(rr - 1.98) - .02));
      float2 ang = float2(atan2(h.y, h.x) * 190 + T * 30 / rr, rr * 260); float grit = cell(floor(ang)).x;
      float3 s0 = h / w.w; float sb = dot(s0, sun), dark = (sb < 0 && dot(s0, s0) - sb * sb < 1) ? .10 : 1;
      float3 c = lerp(float3(1, .50, .24), float3(1, .88, .74), line_) * (.62 + .38 * grit) * dark * .62;
      al *= .9 * smoothstep(150, 700, t);
      col.rgb = col.rgb * (1 - al) + c * al; col.a = col.a + al * (1 - col.a);
    }
  }
  col.rgb += air * (1 - col.a * .8);
  return col;
}
// how far this place has changed: the wave tears the arena away in plates, and at the end it falls back
float changed(float3 p, float far_, out float glow) {
  float j = (noiseT.SampleLevel(rep, p * .00055, 0) - .5) * 1300 + (cell(floor((p.xy + 71) / 260) + floor((p.z + 90) / 260) * 7).x - .5) * 520;
  float out_ = 15500 * pow(saturate((NT - .04) / .85), 1.35), back_ = 15500 * (1 - pow(saturate((NT - 2.35) / .60), .75));
  float x = out_ - (far_ + j), y = back_ - (far_ + j);
  glow = exp(-abs(x) / 150) * step(.05, NT) * step(NT, .95) + exp(-abs(y) / 170) * step(2.35, NT);
  return step(0, x) * step(0, y);
}
)FX";
static const char kEnd2[] = R"FX(
float4 endPS(V i) : SV_Target {
  float2 uv = i.uv;
  float2 w = aT.SampleLevel(lin, uv, 0).xy;
  float2 su = uv + w; su = 1 - abs(1 - abs(su));                                   // at the edge: mirrored, never empty
  float2 split = w * .035;
  float3 s = float3(sceneT.SampleLevel(lin, su + split, 0).r, sceneT.SampleLevel(lin, su, 0).g, sceneT.SampleLevel(lin, su - split, 0).b);
  if (ex.y > .5) s = pow(abs(s), 2.2);
  s *= 1 - ph.w;                                                                     // the hole drinks the light
  float3 add = 0;
  float space = 0;
  if (dep.z > .5) {
    float d = farAt(su);
    float3 look = rayOf(su);
    if (NT > .04) {
      float len = min(d / dot(look, fwd.xyz), 60000), glow;
      float3 p = eye.xyz + look * len; float far_ = min(length(p - cen.xyz), 9000);
      float m = changed(eye.xyz + look * min(len, 12000), far_, glow);
      // cars and the ball stay: what is near one of them and not the arena's own floor or wall
      float2 ab = abs(p.xy);
      float wall = min(min(4096 - ab.x, 5120 - ab.y), (8064 - ab.x - ab.y) * .7071), high = min(p.z, 2044 - p.z);
      float curve = wall < 270 && p.z < 270 ? 270 - length(float2(270 - max(wall, 0), 270 - p.z)) : min(wall, high);
      float body = 0;
      [loop] for (int k = 0; k < (int)ex.w; k++) body = max(body, smoothstep(car[k].w, car[k].w - 12, length(p - car[k].xyz)));
      { // the arena under a car: flat, and level with it
        float2 e = scr.zw * 2;
        float3 lx = rayOf(su + float2(e.x, 0)), ly = rayOf(su + float2(0, e.y));
        float3 ax = eye.xyz + lx * (farAt(su + float2(e.x, 0)) / dot(lx, fwd.xyz)) - p, ay = eye.xyz + ly * (farAt(su + float2(0, e.y)) / dot(ly, fwd.xyz)) - p;
        float3 m3 = abs(normalize(cross(ax, ay)));
        body *= smoothstep(2, 5, curve) * (1 - smoothstep(.72, .90, max(m3.x, max(m3.y, m3.z))) * smoothstep(17, 11, curve));
      }
      space = m * (1 - body);
      if (space > .001 || m > 0) {
        float3 col; float floor_ = step(p.z, 26) * step(-40, wall) * step(d, 3e4);
        float4 w = worlds(eye.xyz, look, body > .5 || floor_ > .5 ? len : 1e6);
        if (floor_ > .5) { // glass: the sky and the planets lie in it
          float3 n = float3(0, 0, 1);
          float2 wav = float2(noiseT.SampleLevel(rep, float3(p.xy * .0012, T * .05), 0), noiseT.SampleLevel(rep, float3(p.yx * .0012, T * .05 + .5), 0)) - .5;
          n = normalize(n + float3(wav * .035, 0));
          float3 q = reflect(look, n); q.z = abs(q.z);
          float4 v = worlds(float3(p.xy, 1), q, 1e6);
          float fres = .30 + .70 * pow(1 - saturate(-look.z), 3);
          float3 below = sky(normalize(float3(look.xy, look.z)));
          col = lerp(below * .55, sky(q) * (1 - v.a) + v.rgb, fres);
          float2 g = abs(frac(p.xy / 512 + .5) - .5) * 512, wd = max(2, len * .0014);
          float net = saturate(max(1 - g.x / wd.x, 1 - g.y / wd.x)) * exp(-len / 5200);
          float beat = exp(-abs(frac(length(p.xy - cen.xy) / 2600 - T * .55) - .5) * 14);
          col += net * float3(.18, .55, 1) * (.16 + 1.3 * beat);
        } else col = sky(look);
        // the arena's own lines are left, like a drawing of light
        float3 a0 = sceneT.SampleLevel(lin, su, 0).rgb, a1 = sceneT.SampleLevel(lin, su + float2(scr.z * 1.5, 0), 0).rgb, a2 = sceneT.SampleLevel(lin, su + float2(0, scr.w * 1.5), 0).rgb;
        float line_ = saturate((dot(abs(a0 - a1) + abs(a0 - a2), .5) - .10) * 1.6) * step(d, 3e4);
        col += line_ * lerp(float3(.15, .55, 1), float3(1, .25, .7), saturate(far_ / 7000)) * (floor_ > .5 ? .42 : .20);
        col = col * (1 - w.a) + w.rgb;
        col = 1 - exp(-col * 1.35);
        float cover = max(space, m * body * w.a);
        s = lerp(s, col, cover); space = cover;
        s *= 1 + m * body * (1 - w.a) * (ph.w / max(.2, 1 - ph.w));                   // the car itself is not dimmed
        s += m * body * (1 - w.a) * s * float3(.30, .08, .60) * .7;                   // and the cars stand in its light
      }
      add += heat(2.1) * glow * 1.5;
    }
    if (d < 3e4) {
      float3 r = rayOf(su), p = eye.xyz + r * (d / dot(r, fwd.xyz));
      float2 e = scr.zw * 2.0;
      float3 rx = rayOf(su + float2(e.x, 0)), ry = rayOf(su + float2(0, e.y)), rm = rayOf(su - float2(e.x, 0)), rn = rayOf(su - float2(0, e.y));
      float dx = farAt(su + float2(e.x, 0)), dm = farAt(su - float2(e.x, 0)), dy = farAt(su + float2(0, e.y)), dn = farAt(su - float2(0, e.y));
      float3 px = abs(dx - d) < abs(dm - d) ? eye.xyz + rx * (dx / dot(rx, fwd.xyz)) - p : p - (eye.xyz + rm * (dm / dot(rm, fwd.xyz)));
      float3 py = abs(dy - d) < abs(dn - d) ? eye.xyz + ry * (dy / dot(ry, fwd.xyz)) - p : p - (eye.xyz + rn * (dn / dot(rn, fwd.xyz)));
      float3 n = normalize(cross(px, py)); n *= dot(n, r) > 0 ? -1 : 1;
      float3 l = cen.xyz - p; float far_ = length(l);
      float face = saturate(dot(n, l / far_)) * .85 + .15;
      float power = NT >= 0 ? 15 * exp(-4 * NT) + 2.6 * exp(-1.3 * NT) : 2.2 * smoothstep(0, .4, T);
      float3 lamp = lerp(mid.rgb, hot.rgb, saturate(1 - NT * 1.6) * step(0, NT) * .85 + .1) * power * face / (1 + pow(far_ / 900, 2));
      if (tc.w > .5) { // the name lights the arena too
        float3 m = tc.xyz - p; float md = length(m);
        lamp += mid.rgb * 3.4 * smoothstep(.95, 1.4, T) * smoothstep(3.1, 2.5, T) * (saturate(dot(n, m / md)) * .85 + .15) / (1 + pow(md / 750, 2)) * (.9 + .1 * sin(T * 23));
      }
      add += (s + .005) * lamp * (1 - space * .85);
      if (NT >= 0) {
        float R = 5200 * (1 - exp(-1.15 * NT)), x = far_ - R;                      // the wave over floor and walls
        float ring = exp(-pow(x / 42, 2)) * 1.6 + .16 * exp(-max(0, -x) / 380) * step(x, 0);
        float vein = 1 - smoothstep(.015, .075, cracks(p.xy * .0042 + (abs(n.z) < .5 ? p.z * .0042 : 0)));
        add += (1 - space) * (heat(1.35) * ring * (.45 + 1.5 * vein) * exp(-1.35 * NT)) * smoothstep(5200, 900, far_);
        float open = saturate((R * .8 - far_) / 300) * smoothstep(1900, 250, length(p.xy - cen.xy)) * smoothstep(.5, .8, n.z) * step(p.z, 60);
        float life = exp(-.75 * NT), pulse = .8 + .2 * sin(T * 9 - far_ * .012);
        float v2 = 1 - smoothstep(.0, .05 + .05 * life, cracks(p.xy * .0058 + noiseT.SampleLevel(rep, float3(p.xy * .0007, .5), 0) * 1.2));
        add += (1 - space) * heat(.5 + 1.7 * life) * v2 * open * pulse * life * 2.4;                // the floor has cracks that glow
      }
    }
  }
  float4 m = cT.SampleLevel(lin, uv, 0), g = bT.Load(int3(i.p.xy, 0));
  // light in rays from the middle
  float2 c = uvOf(cen.xyz - eye.xyz); float ahead = step(50, dot(cen.xyz - eye.xyz, fwd.xyz));
  float3 bl = bloomT.SampleLevel(lin, uv, 0).rgb, ray = 0; float wsum = 0;
  float jit = h2(i.p.xy);
  [unroll] for (int k = 0; k < 12; k++) { float f = (k + jit) / 12; ray += bloomT.SampleLevel(lin, lerp(uv, c, f * .72), 0).rgb * (1 - f); wsum += 1 - f; }
  float rays = ahead * (NT >= 0 ? 1.1 * exp(-3 * NT) + .05 : .16);
  float3 e = (m.rgb + 0) * (1 - g.a) + g.rgb + bl * .085 + ray / wsum * rays * .26;
  e += (hot.rgb * .45 + .55) * ph.z * ahead * (.015 + 1.5 * exp(-length((uv - c) * float2(scr.x * scr.w, 1)) * 3.4));
  float3 base = (s + add) * m.a * (1 - g.a);
  // the arena keeps its own colours; only what we add is pressed into what a screen can show
  float3 x = base + e;
  float3 over = max(0, base - s) + e;
  float lum = max(over.r, max(over.g, over.b));
  over = lerp(over, lum.xxx, saturate((lum - 5) * .04) * .5);
  float3 under = min(base, s);
  x = under + (1 - under) * (1 - exp(-over * 1.15));
  x += (jit - .5) / 255;
  return float4(ex.y > .5 ? pow(saturate(x), 1 / 2.2) : saturate(x), 1);
}
)FX";
