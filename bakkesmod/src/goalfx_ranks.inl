// The explosions of the ranked seasons: what the cards work out (goalfx_models.inl has the models). SHOW: 3 the kraken, 5
// the ice, 7 the pyramid, 9 the hammer, 10 the bomb. RK: the rank, 0 bronze .. 7 Supersonic Legend; a higher one has
// more of everything, and from champion on the whole world is another. Both are fixed when the shaders are made.
static const char kRankAll[] = R"FX(
float n3(float3 p) { return noiseT.SampleLevel(rep, p, 0); }
float sm(float a, float b, float x) { return smoothstep(a, b, x); }
float starsIn(float3 d, float s, float k) { // the sky of a place without an arena
  float3 q = d * s, c = floor(q), f = q - c - .5; float3 r = frac(sin(float3(dot(c, float3(127.1, 311.7, 74.7)), dot(c, float3(269.5, 183.3, 246.1)), dot(c, float3(113.5, 271.9, 124.6)))) * 43758.5453);
  float3 o = (r - .5) * .5; return step(.80, r.x) * exp(-dot(f - o, f - o) * k) * (.35 + 1.9 * r.y * r.y) * (.75 + .25 * sin(T * 5 + r.z * 90)); }
// how big the models are: seen from the other half they grow, so one sees what it is; close by they shrink
float sizeOf() { float l = length(eye.xy - cen.xy); return l < 2000 ? lerp(.45, 1, saturate(l / 2000)) : lerp(1, 2.1, saturate((l - 2000) / 4200)); }
#define WORLD (RK > 4 || SHOW == 10)
float worldOn() { // how much of another place this is
#if SHOW == 10
  return sm(.0, .22, T) * (RK > 4 ? sm(3.75, 3.1, T) : sm(.10, .0, NT));
#else
  return RK > 4 ? sm(.05, .55, NT) * sm(3.2, 2.5, NT) : 0;
#endif
}
float3 skyOf(float3 d) {
  float3 st = (starsIn(d, 46, 90) * 1.7 + starsIn(d, 105, 60) * .8) * lerp(float3(.75, .85, 1), float3(1, .86, .7), frac(d.x * 37));
  float a = n3(d * .42 + .2), b = n3(d * 1.15 + a * .4 + .6), h = saturate(d.z);
#if SHOW == 3
  float3 m = normalize(float3(.42, -cen.w * .8, .40)); float md = dot(d, m); // the moon over the open sea
  float3 c = lerp(float3(.012, .030, .055), float3(.002, .004, .012), sqrt(h)) + mid.rgb * .05 * pow(saturate(1 - h), 6) + st * .6 * sm(.02, .3, h);
  float disc_ = sm(.9950, .9956, md); c = lerp(c, float3(.95, .93, .86) * (.60 + .5 * n3(d * 7)), disc_); c += float3(.55, .62, .75) * (pow(saturate(md), 260) * .5 + pow(saturate(md), 24) * .08);
  float cl = sm(.48, .78, a * .55 + b * .5); return lerp(c, float3(.018, .024, .036) + float3(.35, .40, .50) * pow(saturate(md), 14) * .4, cl * .8);
#elif SHOW == 5
  float3 c = lerp(float3(.020, .045, .085), float3(.002, .005, .016), sqrt(h)) + st * .9; // northern lights
  [unroll] for (int k = 0; k < 3; k++) { float2 p = d.xy / (d.z + .18) * (.30 + .11 * k); float w = n3(float3(p * .55 + k * .3, T * .035)) - .5, x = abs(p.y + w * 2.6 - .25 * k); float cu = exp(-x * 7) * (.35 + .9 * n3(float3(p.x * 2.6 + w * 3, k * .3, T * .11))); gH = k * .22 + p.x * .1; c += lerp(heat(1.25), float3(.10, .95, .55), RK == 7 ? 0 : .35) * cu * .62 * sm(.02, .22, d.z); }
  return c;
#elif SHOW == 7
  float3 c = lerp(float3(.20, .085, .030), float3(.006, .007, .024), pow(h, .38)) + st * 1.1 * sm(.03, .25, h); // the night over the desert
  float w = pow(saturate(1 - abs(dot(d, normalize(float3(.55, .25, -.62)))) * 2.4), 2) * (a * .6 + b * .7); return c + lerp(float3(.28, .22, .34), mid.rgb, .30) * w * w * .9;
#elif SHOW == 9
  float2 p = d.xy / (abs(d.z) + .10); float r = length(p), an = atan2(p.y, p.x) + 1.9 / (r + .35) + T * .35; float2 q = float2(cos(an), sin(an)) * r; // inside the storm
  float c0 = n3(float3(q * .16, T * .03)) * .55 + n3(float3(q * .47, T * .07)) * .32 + n3(float3(q * 1.3, .4)) * .16, fl = pow(saturate(n3(float3(p * .2, floor(T * 9) * .21)) * 2 - .9), 2);
  return float3(.012, .014, .022) + lerp(float3(.11, .12, .16), mid.rgb * .30, .45) * sm(.35, .80, c0) + heat(1.6) * fl * 1.5 + heat(1.3) * exp(-r * 1.5) * .6;
#else
  float cl = sm(.42, .80, a * .5 + b * .5); return st * 1.5 + mid.rgb * cl * cl * .05 + float3(.001, .001, .003); // black, and stars
#endif
}
)FX";

static const char kRankModel[] = R"FX(
struct Corner { float3 p; float3 n; float2 uv; float part; float3 pad; };
StructuredBuffer<Corner> meshT : register(t9);
struct M { float4 p : SV_Position; float3 w : TEXCOORD0; float3 n : TEXCOORD1; float3 q : TEXCOORD2; float4 k : TEXCOORD3; float d : TEXCOORD4; };
float2x2 rot(float a) { float s, c; sincos(a, s, c); return float2x2(c, -s, s, c); }
float back3(float x) { x = saturate(x) - 1; return 1 + 2.3 * x * x * x + 1.3 * x * x; }
M modelVS(uint v : SV_VertexID, uint id : SV_InstanceID) {
  Corner c = meshT[v]; M o = (M)0; o.p = float4(0, 0, -1, 1); o.k = float4(c.uv, c.part, id);
  float3 at = cen.xyz, p = c.p, n = c.n; float out_ = cen.w; // out_: the way out of the goal along y
  float near_ = (sizeOf() - .35) / .65;
#if SHOW == 3
  if (NT < 0) return o;
  float i = id, many = max(1, (RK + 2) - 1.0), a = (i / many - .5) * 2.7 + .25 * (h1(i * 3.1) - .5), on = sm(.02 + .05 * i, .62 + .05 * i, NT) * sm(3.25, 2.55, NT); if (on < .01) return o;
  float2 dir = float2(sin(a), cos(a) * out_), side2 = float2(-dir.y, dir.x);
  float L = (900 + 420 * h1(i * 7.7)) * (.72 + .06 * RK) * (.35 + .65 * near_), R0 = L * .085;
  float3 b = float3(at.xy + dir * (430 + 380 * h1(i * 5.3)) * sizeOf() + float2(0, out_ * 130), -L * .25 - L * (1 - on));
  // it curls up, waits, and comes down
  float hit = 1.25 + .16 * i, sl = sm(hit - .34, hit, NT), rise = 1 - sl, sway = T * 2.1 + i * 1.7, s = c.uv.y; float3 q = b, t = float3(0, 0, 1), up3 = t, in3 = float3(dir, 0);
  const int N = 20; float ds = s * L / N;
  [loop] for (int k = 0; k < N; k++) {
    float x = (k + .5) / N * s; float ph_ = lerp(.35 + x * (1.0 + .5 * sin(sway)) + x * x * 2.9, .10 + x * 1.55 + .25 * sin(x * 9 - T * 7) * x, sl), sw = .55 * sin(x * 5.2 - sway * 1.3) * (.3 + x) * rise;
    t = normalize(in3 * sin(ph_) + float3(side2, 0) * sw + up3 * cos(ph_)); q += t * ds;
  }
  float3 f = normalize(cross(t, float3(side2, 0))), g = cross(f, t); float an = c.uv.x * 6.2831853, r = R0 * (pow(saturate(1 - s), .75) + .035) * (1 + .05 * sin(s * 60 - T * 5));
  float ca = cos(an), sa = sin(an); float under = sm(.55, .95, -ca); r *= 1 - .22 * under;
  n = normalize(f * ca + g * sa + t * .10); p = q + (f * ca + g * sa) * r; o.q = float3(an, s, L); o.k.z = under;
#elif SHOW == 5 && RK == 4
  if (NT < 0) return o;
  float g = back3(NT / .38) * (1 - sm(2.45, 2.52, NT)); if (g < .01) return o; // one great stone
  p.xy = mul(rot(T * 1.5), p.xy), n.xy = mul(rot(T * 1.5), n.xy); float ti = .30 + .10 * sin(T * 1.7); p.yz = mul(rot(ti), p.yz), n.yz = mul(rot(ti), n.yz);
  o.q = c.p; p = at + float3(0, out_ * 420, 330 + 40 * sin(T * 2)) + p * 430 * g * (.35 + .65 * near_);
#elif SHOW == 5
  if (NT < 0) return o;
  float i = id, x = back3((NT - .012 * i) / .24) * (1 - sm(2.45 + .01 * i, 2.56 + .01 * i, NT)); if (x < .01) return o;
  bool ring = (id % 3 == 2) && RK > 1; float a = h1(i * 2.9) * 6.2831853; float3 d, b = at; float L;
  if (ring) { float2 e = float2(cos(a), sin(a)); float R = 420 + 1500 * h1(i * 6.1); b = float3(at.x + e.x * R, at.y + out_ * (150 + abs(e.y) * R), -40); d = normalize(float3(e * .35 + (h1(i * 4) - .5) * .4, 1)); L = 260 + 560 * h1(i * 8.3); x = back3((NT - R / 3800) / .22) * (1 - sm(2.5, 2.6, NT)); }
  else { d = normalize(dirOf(i * 3.3 + 2) + float3(0, out_ * .95, .42)); L = (560 + 900 * h1(i * 7.1 + 4)) * (.70 + .055 * RK); b.z = lerp(at.z, 60, .5); }
  float3 u = normalize(cross(d, float3(.31, .2, .93))), w = cross(d, u); L *= .35 + .65 * near_;
  o.q = c.p; p = b + (u * c.p.x + w * c.p.y) * L * (ring ? 1.5 : 1.15) * sqrt(x) + d * c.p.z * L * x; n = normalize(u * c.n.x + w * c.n.y + d * c.n.z);
#elif SHOW == 7
  float S = (540 + 14 * RK) * (.30 + .70 * near_), up_ = NT < 0 ? .10 * sm(.1, .6, T) : lerp(.10, 1, back3((NT - .05) / .75)); up_ *= sm(3.2, 2.5, NT); if (up_ < .01) return o;
  float lift = c.part > .5 ? sm(.75, 1.25, NT) * sm(2.75, 2.35, NT) : 0;
  p.xy = mul(rot(.785 * 0 + .18 + (c.part > .5 ? lift * T * 2.2 : 0)), p.xy), n.xy = mul(rot(.18 + (c.part > .5 ? lift * T * 2.2 : 0)), n.xy);
  float sh = NT > 0 ? sin(T * 71) * 7 * sm(.8, .1, NT) : 0;
  o.q = c.p; p = float3(at.x + sh, at.y + out_ * (S * .75 + 120), -S * 1.28 * (1 - up_)) + p * S + float3(0, 0, lift * S * .42 + lift * 18 * sin(T * 3));
#elif SHOW == 9
  float S = (330 + 22 * RK) * (.35 + .65 * near_), t = T - .36, x = saturate(t / .26), gone = sm(2.1, 2.9, NT); if (t < 0 || gone > .99) return o; // it comes out of the cloud
  float3 from = float3(at.x - 500, at.y + out_ * 900, 2500), to = float3(at.x, at.y + out_ * 120, S * .56);
  p.xz = mul(rot(lerp(-1.1, .16, x * x) + (NT > 0 ? .05 * exp(-6 * NT) * sin(NT * 46) : 0)), p.xz), n.xz = mul(rot(lerp(-1.1, .16, x * x)), n.xz); p.xy = mul(rot(.42), p.xy), n.xy = mul(rot(.42), n.xy);
  o.q = c.p; p = lerp(from, to, x * x) + p * S + float3(0, 0, gone * gone * 900); o.k.w = gone;
#elif SHOW == 10
  if (NT > .03) return o;
  float S = (430 + 22 * RK) * (.35 + .65 * near_), x = saturate(T / .62), z = lerp(2300, 150 * sizeOf(), x * x) + (x >= 1 ? 10 * sin((T - .62) * 9) : 0); // it falls, and stands still
  p.xy = mul(rot(T * .9), p.xy), n.xy = mul(rot(T * .9), n.xy); float ti = .10 * sin(T * 2.3); p.xz = mul(rot(ti), p.xz), n.xz = mul(rot(ti), n.xz);
  o.q = c.p; p = float3(at.x, at.y + out_ * 330, z) + p * S;
#endif
  o.w = p, o.n = n, o.p = clipOf(p), o.d = o.p.w, o.p.z = o.p.w - 10; return o;
}
// a dark hall with lamps, and the sky of this place: what polished things show
float3 room(float3 r) {
  float3 c = lerp(float3(.012, .013, .017), float3(.07, .08, .10), sm(-.1, .9, r.z)); float2 t = r.xy / max(r.z, .05);
  c += float3(1.2, 1.15, 1.05) * step(0, r.z) * sm(1.6, 1.2, abs(t.x)) * sm(.55, .35, abs(t.y - .3)); c += float3(.55, .65, .85) * sm(.10, .14, r.z) * sm(.34, .28, r.z) * .7;
  return c + heat(1.2) * pow(saturate(dot(r, normalize(float3(.3, cen.w * .5, -.25)))), 5) * .8 + skyOf(r) * worldOn();
}
float4 modelPS(M i) : SV_Target {
  float2 uv = i.p.xy * scr.zw; if (dep.z > .5 && farAt(uv) < i.d - 8) discard;
  float3 v = normalize(i.w - eye.xyz), n = normalize(i.n); n *= dot(n, v) > 0 ? -1 : 1; float3 r = reflect(v, n), c = 0; float fr = pow(1 - saturate(-dot(n, v)), 4);
  float3 key = normalize(float3(-.45, cen.w * .5, .75)); float df = saturate(dot(n, key)), sp = pow(saturate(dot(r, key)), 40); gH = i.w.z / 900 + i.k.w * .17;
  float3 li = cen.xyz - i.w; float ld = length(li); float3 burst = heat(1.5) * (NT > 0 ? 7 * exp(-3.2 * NT) + .9 * sm(3, 1, NT) : 1.2) * saturate(dot(n, li / ld) * .6 + .4) / (1 + pow(ld / 620, 2));
#if SHOW == 3
  static const float3 kSkin[8] = { float3(.32, .085, .04), float3(.20, .23, .26), float3(.48, .26, .03), float3(.02, .30, .29), float3(.015, .09, .36), float3(.20, .03, .34), float3(.30, .008, .02), float3(.06, .06, .10) };
  float an = i.q.x, s = i.q.y, under = i.k.z; float2 sk = float2(an * 3, s * 34); float ws = n3(float3(sk * .11, .3)), ws2 = n3(float3(sk * .43, .6));
  float3 skin = kSkin[RK] * (.55 + .9 * ws); skin = lerp(skin, kSkin[RK] * .25, sm(.56, .66, ws2) * .7); skin = lerp(skin, float3(.80, .62, .55) * lerp(1, kSkin[RK] * 2.2, .45), under * .85);
  float2 cu = float2((an - 3.14159) * 1.25, frac(s * 26) - .5); cu.x = abs(cu.x) - .30; float rr = length(cu * float2(1.5, 1)), cup = step(rr, .42) * under; // suckers, two rows
  skin = lerp(skin, lerp(float3(.95, .80, .74), float3(.20, .06, .06), sm(.24, .10, rr)), cup * .9); n = normalize(n + (rr > .24 ? 1 : -1) * cup * .25 * i.n); 
  c = skin * (.10 + .95 * df + .25 * saturate(n.z)) + skin * burst; c += (room(r) * .30 + sp * .9) * (.35 + .65 * fr + .25 * ws2); // wet
  float spot = sm(.66, .74, n3(float3(sk * .17, .9))) * (1 - under); c += heat(1.8) * spot * (RK > 3 ? .5 + .5 * sin(T * 5 - s * 14) : .0) * (.35 + .18 * RK);
  c += mid.rgb * pow(1 - saturate(-dot(n, v)), 3) * .30; c = lerp(c, mid.rgb * .05 + float3(.01, .02, .03), sm(90, -30, i.w.z));
#elif SHOW == 5
  float2 to = uvOf(i.w + refract(v, n, .78) * 260 - eye.xyz); float3 th = pow(abs(sceneT.SampleLevel(lin, 1 - abs(1 - abs(to)), 0).rgb), ex.y > .5 ? 2.2 : 1);
  th = lerp(th, skyOf(refract(v, n, .78)), worldOn()); float3 tint = lerp(float3(.72, .90, 1), saturate(hot.rgb * .55 + mid.rgb * .75), RK == 1 ? .2 : .78);
  float in_ = n3(i.q * float3(1.9, 1.9, .55) + i.k.w * .31 + n * .12), cr = pow(saturate(1 - abs(n3(i.q * float3(2.7, 2.7, 1.1) + i.k.w * .13) - .5) * 10), 3);
#if RK == 4
  float id = frac(sin(dot(float2(i.k.x * 16, i.k.y * 10), float2(12.9, 78.2))) * 43758.5); float3 r2 = refract(v, n, .55), q2 = normalize(r2 + (id - .5) * .9);
  float fl = pow(saturate(.5 + .5 * sin(dot(q2, float3(9, 7, 11)) * 2.2 + T * 2.6 + id * 6)), 5); gH = id + dot(r, float3(.3, .5, .4)); float3 fire = pow(.5 + .5 * cos((gH * 2.3 + float3(0, .33, .67)) * 6.28318), 3);
  c = th * tint * .55 + tint * (.05 + .55 * fl) + fire * fl * .75 + room(r) * (.18 + .8 * fr) + room(reflect(r2, n)) * tint * .55 + sp * 2.4 + tint * burst * .5;
#else
  c = lerp(th * tint * 1.05, tint * (.10 + .42 * in_) + mid.rgb * .10, .42) + tint * cr * .35 + room(r) * (.10 + .75 * fr) + sp * 1.6 + tint * burst * .8;
  c += heat(1.7) * exp(-i.q.z * 5) * (.55 + 1.6 * exp(-2 * NT)) + tint * sm(.80, 1, i.q.z) * .35;
#endif
#elif SHOW == 7
  if (i.k.z < .5) {
    float3 p = i.q; float2 f = abs(i.n.z) > .8 ? p.xy : abs(i.n.x) > abs(i.n.y) ? p.yz : p.xz; float row = floor(p.z * 12.8), x = f.x * 7 + row * .5, st = min(frac(x), 1 - frac(x)) * .14;
    float g = n3(p * float3(1.3, 1.3, 1.3)) * .6 + n3(p * 5.1) * .4, h = frac(sin(dot(float2(floor(x), row), float2(12.9, 78.2))) * 43758.5);
    static const float3 kStone[8] = { float3(.52, .33, .18), float3(.50, .52, .55), float3(.66, .46, .17), float3(.34, .50, .47), float3(.16, .20, .33), float3(.16, .11, .22), float3(.20, .075, .06), float3(.030, .030, .038) };
    float3 a = kStone[RK] * (.55 + .55 * g + .22 * (h - .5)) * sm(.0, .012, st); c = a * (.10 + 1.0 * df + .22 * saturate(n.z)) + a * burst * 1.3; if (RK == 7) c += room(r) * (.10 + .6 * fr);
    // signs cut into it, and light in them that climbs
    float2 gl = float2(f.x * 7, p.z * 12.8); float2 ci = floor(gl), ce = frac(gl) - .5; float k = frac(sin(dot(ci, float2(39.3, 11.1)) + 2) * 9758.5), sg = k < .2 ? min(abs(length(ce * float2(.8, 1.7)) - .25), length(ce)) : k < .4 ? max(min(abs(ce.y - .10 - .10 * (abs(frac(ce.x * 4) - .5) * 2 - .5)), abs(ce.y + .12 - .10 * (abs(frac(ce.x * 4) - .5) * 2 - .5))), abs(ce.x) - .34) : k < .6 ? min(abs(length(ce - float2(0, .08)) - .15), max(abs(ce.y + .20), abs(ce.x) - .26)) : k < .8 ? max(min(abs(ce.x), min(abs(ce.x - .17), abs(ce.x + .17))) , abs(ce.y) - .26 + abs(ce.x) * .6) : max(abs(abs(ce.x) * .9 + ce.y - .18), -ce.y - .22);
    float lit = sm(-.05, .05, NT * .95 - .25 - p.z * .8 - .15 * k) * sm(2.9, 2.3, NT) * step(abs(i.n.z), .7) * step(.5 - .05 * RK, frac(k * 7.7)); c += heat(1.9) * (sm(.075, .03, sg) * 1.25 + exp(-sg * 11) * .16) * lit * (.75 + .25 * sin(T * 7 + k * 30));
    c = lerp(c, float3(.50, .31, .14) * (.25 + .6 * df), sm(50, 0, i.w.z) * .8);
  } else { // the top: gold that shines from within
    float2 f = float2(atan2(i.q.y, i.q.x), (i.q.z - 1.0156) / .2344); float fa = (frac(f.x / 1.5708 + .5) - .5) * 1.5708 * (1 - f.y) * 1.2; float2 e = float2(fa, f.y - .36); float eye_ = length(float2(e.x, e.y * 1.9)) - .30 * (1 - abs(e.x) * 1.2), pu = length(e) - .09;
    c = lerp(float3(.95, .60, .16), hot.rgb, .35) * (room(r) * 1.1 + .12 + .5 * df) + burst * .6; float on = sm(.8, 1.2, NT) * sm(2.8, 2.4, NT); c += heat(2.5) * (sm(.03, .0, abs(eye_)) * step(eye_, .05) + sm(.02, -.01, pu) * 1.5 + exp(-max(abs(eye_), 0) * 12) * .22) * on * 1.6;
  }
#elif SHOW == 9
  static const float3 kMetal[8] = { float3(.62, .33, .17), float3(.68, .71, .75), float3(.95, .66, .24), float3(.42, .66, .66), float3(.22, .34, .62), float3(.30, .24, .42), float3(.16, .13, .14), float3(.62, .62, .70) };
  float wr = n3(i.q * 2.3) * .6 + n3(i.q * 9) * .4; float3 me = kMetal[RK]; n = normalize(n + (wr - .5) * .10); r = reflect(v, n);
  if (i.k.z < 1.5) {
    me = i.k.z > .5 ? lerp(float3(.90, .62, .22), me, .35) : me * (.45 + .6 * wr); c = me * (room(r) * 1.15 + .07 + .55 * df) + me * burst * 1.2 + sp * .8 + i.k.x * me * .35;
    float3 a = abs(i.n); float2 f = a.z > .7 ? i.q.xy : i.q.xz; f /= float2(1, .55); float R = length(f * float2(1.05, 1)), kn = min(abs(R - .36), abs(abs(f.x) + abs(f.y) - .50)); kn = min(kn, max(abs(f.x), abs(f.y)) > .62 ? 9 : abs(max(abs(f.x), abs(f.y)) - .58)); // a knot of lines on its sides
    float on = i.k.z < .5 ? (.35 + .65 * sm(-.3, 0, NT)) * (.7 + .3 * sin(T * 11 - R * 9)) : 0; c *= 1 - .6 * sm(.035, .015, kn) * step(i.k.z, .5); c += heat(2.2) * (sm(.030, .010, kn) * 1.9 + exp(-kn * 24) * .28) * on;
  } else { float w = frac(i.q.z * 9 + atan2(i.q.y, i.q.x) / 6.28318), le = sm(.06, .16, w) * sm(1, .9, w); bool grip = i.q.z > .82 && i.q.z < 2.0; c = grip ? float3(.16, .075, .04) * (.25 + 1.0 * df) * (.35 + .75 * le) + burst * .1 + sp * .12 * le : me * (room(r) * 1.1 + .1 + .5 * df) + burst * me; }
  float dis = n3(i.q * 1.7) - i.k.w * 1.25 + .12; clip(dis); c += heat(2.4) * exp(-dis * 22) * step(.01, i.k.w) * 2.5;
#elif SHOW == 10
  static const float3 kShell[8] = { float3(.42, .20, .09), float3(.52, .54, .57), float3(.80, .52, .08), float3(.05, .34, .33), float3(.04, .12, .42), float3(.17, .05, .32), float3(.52, .02, .03), float3(.72, .74, .80) };
  float3 p = i.q; float an = atan2(p.y, p.x) / 6.28318, wr = n3(p * 2.1) * .55 + n3(p * 8) * .45; float3 a = kShell[RK] * (.72 + .45 * wr); float worn = sm(.66, .74, wr); a = lerp(a, float3(.40, .41, .43), worn * .6);
  float seam = min(abs(frac(an * 6) - .5) / 6 * 1.9, min(abs(p.z - .24), abs(p.z - .80))); a *= 1 - .6 * sm(.006, .002, seam); float2 rv = float2(frac(an * 36) - .5, (p.z - .265) * 20); a *= 1 - .45 * sm(.34, .26, length(rv));
  float tip = p.z < .115 ? 1 : 0; a = lerp(a, float3(.85, .10, .03), tip * (RK == 6 ? 0 : 1)); if (RK == 6) a = lerp(a, float3(.9, .88, .82), tip);
  if (i.k.z > .5 && i.k.z < 1.5) { float st = step(.5, frac(an * 14 + p.z * 5)); a = lerp(float3(.95, .66, .04), float3(.02, .02, .02), st); } // the warning band
  float2 w = float2((frac(an * 2 + .5) - .5) * 3.1415 * .30 * 1.0, p.z - .41) / .085; float wr2 = length(w), sec = frac(atan2(w.y, w.x) / 2.0944 + .25), tre = step(wr2, 1) * (step(wr2, .17) + step(.27, wr2) * step(.5, sec) * step(wr2, .92)); // the three blades
  if (i.k.z < .5) { a = lerp(a, float3(.95, .72, .05), step(wr2, 1.12)); a = lerp(a, float3(.02, .02, .02), saturate(tre + step(1.02, wr2) * step(wr2, 1.12))); }
  c = a * (.05 + .9 * df) + (room(r) * (.14 + .75 * fr) + sp) * (.45 + .4 * (1 - wr)) + a * burst * .2;
  float ti = T - .30, rate = lerp(5, 16, saturate(ti)), bl = step(.5, frac(ti * rate)); float ring = exp(-abs(p.z - .55) * 60); c += float3(1, .05, .02) * (ring * 2.2 + .12) * bl; c += heat(2.9) * sm(-.16, 0, NT) * 3; // it ticks
#endif
  return float4(c, 1);
}
)FX";

static const char kRankMarch[] = R"FX(
struct O { float4 e : SV_Target0; float4 w : SV_Target1; };
// a cloud inside a shape: dens(q) 0..1 in cm
float puff(float3 q, float a, float fine) { float n = n3(q * .00062 * fine + upv.w * .13 - float3(0, 0, a * .05)), m = n3(q * .0019 * fine + n * .30), f = 1 - abs(n3(q * .0052 * fine + m * .24) * 2 - 1); return n * .5 + m * .3 + f * .2; }
float body(float3 q, out float core) { // q from the goal's place, on the floor
  float a = NT; core = 0; float out_ = cen.w;
#if SHOW == 10
  q.y -= out_ * 330; float H = (520 + 60 * RK) * (1 - exp(-1.5 * a)) * (1 + .14 * a) * 1.55, R = 300 + 330 * (1 - exp(-1.7 * a)) + 30 * RK; float r = length(q.xy); // the mushroom
  float2 t = float2(r - R * .58, (q.z - H) * 1.25); float cap = 1 - length(t) / (R * .56), dome = 1 - length(float3(q.xy * .95, (q.z - H) * 1.35)) / (R * .96), st = 1 - r / (95 + 60 * sm(H * .5, 0, q.z) + 240 * sm(150, 0, q.z) * (1 + a) + 60 * sm(H * .6, H, q.z)); if (q.z > H) st = -1;
  float sk = .55 - length(float2(r - R * .45, (q.z - H * .55) * 2.2)) / (R * .20) * .55 - 1.2 * sm(.8, .3, a), d = max(max(cap, dome * .9), max(st * .95, sk)); core = saturate(1.15 - r / (R * .9)) * sm(H * 1.25, H * .6, q.z); return d;
#elif SHOW == 3
  q.y -= out_ * 120; float H = 900 * sm(0, .35, a) * (1 - .9 * sm(.5, 1.6, a)), r = length(q.xy); return 1 - r / (70 + 150 * sm(.3, 1.2, q.z / max(H, 1)) + 260 * a * sm(260, 0, q.z)) - 2 * sm(H * .8, H * 1.15, q.z) - .8 * a; // a fountain
#elif SHOW == 9
  q.z -= 60; float r = length(q.xy), R = 1500 * (1 - exp(-2.2 * a)); return 1 - length(float2(r - R, (q.z - 40) * 1.5)) / (110 + 90 * a) - .25 * a; // dust that runs out in a ring
#elif SHOW == 7
  q.y -= out_ * 560; float r = length(q.xy), R = 620 + 900 * (1 - exp(-1.6 * a)); return max(1 - length(float2(r - R, (q.z - 40) * 1.3)) / (130 + 130 * a) - .3 * a, 1 - length(q / float3(820, 820, 420)) - 1.6 * sm(.1, .8, a));
#else
  q.z -= 160; return 1 - length(q * float3(1, 1, 1.5)) / (300 + 560 * (1 - exp(-3 * a))) - .55 * a; // breath of cold
#endif
}
O rankMarchPS(V i) {
  O o; o.e = float4(0, 0, 0, 1), o.w = 0; float3 rd = rayOf(i.uv); float sceneD = farAt(i.uv) / max(.05, dot(rd, fwd.xyz)); gH = dot(rd, rgt.xyz) * .8 + rd.z * .5;
  float3 p = eye.xyz - cen.xyz; float along = -dot(p, rd), miss = sqrt(max(0, dot(p, p) - along * along)), vis = sm(-300, 100, sceneD - along) * step(0, along); float3 col = 0; float Tr = 1; float2 bend = 0;
  if (NT < 0) { // before
#if SHOW == 5
    float g = sm(.1, .6, T); col += float3(.7, .9, 1) * exp(-miss / (40 + 60 * g)) * g * .9 * vis;
#elif SHOW == 9
    float g = sm(.05, .5, T); float2 a = rd.xy * along + p.xy; col += heat(2.3) * exp(-length(a) / (26 * g + 4)) * g * vis * .9 * step(0, rd.z * along + eye.z);
#elif SHOW == 7
    float g = sm(.1, .6, T); col += heat(1.3) * exp(-miss / 200) * g * .35 * vis;
#elif SHOW == 10
    col += heat(1.1) * exp(-miss / 420) * sm(.5, 1.05, T) * .16 * vis * step(.5, frac((T - .3) * lerp(5, 16, saturate(T - .3))));
#endif
    o.e = float4(col, 1); return o;
  }
  float a = NT, Rs = (SHOW == 10 ? 7600 : 5200) * (1 - exp(-1.15 * a)), wide = 70 + Rs * .055; float2 c = uvOf(-p), dirS = (i.uv - c) * float2(scr.x * scr.w, 1);
  float shell = exp(-pow((miss - Rs) / wide, 2)) * exp(-2.1 * a) * step(0, along); bend += -normalize(dirS + 1e-5) * float2(scr.w * scr.y * scr.y * scr.z, 1) * shell * (SHOW == 10 ? .16 : .07); if (SHOW == 9 || SHOW == 10) col += hot.rgb * shell * .10 * saturate(1 - miss / 4200);
  // the cloud of this show
  float3 o3 = eye.xyz - float3(cen.xy, 0); float R = 2100, b = dot(o3, rd), cc = dot(o3, o3) - R * R, disk = b * b - cc; float life = SHOW == 10 ? 3.1 : SHOW == 3 ? 1.7 : 1.9;
  if (disk > 0 && a < life) {
    float t0 = max(0, -b - sqrt(disk)), t1 = min(sceneD, -b + sqrt(disk)); const int N = (dep.w > .5 ? 26 : 46) + (SHOW == 10 ? 14 : 0);
    if (t1 > t0) { float st = (t1 - t0) / N, jit = h2(i.uv * scr.xy + T * 61), fade = sm(life, life * .55, a);
      [loop] for (int k = 0; k < N && Tr > .03; k++) {
        float3 q = o3 + rd * (t0 + (k + jit) * st); if (q.z < 0) break; float core, s = body(q, core); if (s < -.35) continue;
        float3 w = q; if (SHOW == 10) w.z -= a * 260; float n = puff(w, a, 1), d = saturate((s + (n - .52) * 1.9) * 3.2) * fade; if (d < .004) continue;
        float al = 1 - exp(-d * st * (SHOW == 10 ? .020 : SHOW == 3 ? .0065 : .0055)); float3 x;
#if SHOW == 10
        float hotN = saturate(core * 1.25 - .12 + (n - .5) * 1.7) * exp(-.62 * a) + exp(-5 * a) * 1.5; float li = saturate(body(q + float3(-60, cen.w * 60, 90), core) * -1 + s + .35);
        x = lerp(float3(.030, .026, .026) + float3(.16, .14, .135) * li, mid.rgb * .05 + .02, RK > 4 ? .4 : .1) + heat(hotN * 3.0) * hotN * hotN * 2.6;
#elif SHOW == 3
        x = lerp(float3(.55, .68, .78), float3(1, 1, 1), n) * (.35 + .7 * n) + mid.rgb * .15;
#elif SHOW == 5
        x = float3(.62, .76, .88) * (.30 + .7 * n) + heat(1.2) * .35 * exp(-2.5 * a);
#else
        x = (SHOW == 7 ? float3(.56, .36, .17) : float3(.17, .165, .17)) * (.20 + .95 * n) + heat(1.5) * exp(-3.6 * a) * 1.3;
#endif
        col += Tr * al * x; Tr *= 1 - al * .94;
      } }
  }
#if SHOW == 9
  { // lightning out of the clouds, and around the hammer
    const int many = 2 + RK / 2 + 1, seg = 12;
    [loop] for (int s = 0; s < many; s++) {
      float bt = floor(NT * 3.1 + s * .37) + s * 11, ph_ = frac(NT * 3.1 + s * .37), on = (s < 2 ? exp(-ph_ * 5) : step(.35, h1(bt * 3.3 + s)) * exp(-ph_ * 7)) * (.55 + .45 * step(.3, frac(ph_ * 9))) * sm(2.9, 2.3, NT); if (on < .03) continue;
      float an = h1(s * 5.3 + bt * 1.7) * 6.2831853; float3 A = float3(cen.xy + float2(cos(an), sin(an)) * (400 + 1300 * h1(s * 2.1 + bt)) + float2(0, cen.w * 600), 2300), E = s < 1 ? float3(cen.x, cen.y + cen.w * 120, 560) : float3(cen.xy + float2(cos(an * 2.3), .5 * sin(an * 2.3) + cen.w) * (700 + 2600 * h1(s * 8.8 + bt)), 4);
      float best = 1e6; float3 q0 = A;
      [loop] for (int k = 1; k <= seg; k++) { float x = k / (float)seg, w = x * (1 - x) * 4; float3 q1 = lerp(A, E, x); float2 j = float2(n3(float3(x * .9 + s * .31, bt * .171, .1)), n3(float3(x * .9 + s * .31, bt * .171, .6))) - .5, f = float2(h1(k + s * 19 + bt), h1(k + s * 23 + bt * 2)) - .5; q1.xy += (j * 1500 + f * 210) * w;
        float3 u = q1 - q0, g = q0 - eye.xyz; float uu = dot(u, u), ur = dot(u, rd), den = uu - ur * ur, v = saturate(den < 1 ? 0 : (ur * dot(g, rd) - dot(g, u)) / den); float3 m = q0 + u * v - eye.xyz; float al = dot(m, rd); if (al > 10 && al < sceneD + 40) best = min(best, max(0, length(m - rd * al) - al * fwd.w * 2 * scr.z)); q0 = q1; }
      col += (heat(2.8) * exp(-best / 7) * 5.5 + heat(1.7) * exp(-best / 42) * .9 + heat(1.1) * exp(-best / 190) * .2) * on; } }
#elif SHOW == 7
  { // the light that goes up from the top
    float S = (540 + 14 * RK) * sizeOf(); float2 x = float2(cen.x, cen.y + cen.w * (S * .75 + 120)); float2 oo = eye.xy - x; float aa = dot(rd.xy, rd.xy), t = -dot(oo, rd.xy) / max(aa, 1e-5), m = length(oo + rd.xy * t), z = eye.z + rd.z * t, on = sm(.9, 1.2, NT) * sm(2.75, 2.3, NT);
    if (t > 0 && t < sceneD) col += (heat(2.7) * exp(-m / 16) * 2.6 + heat(1.6) * exp(-m / 80) * .55) * on * sm(S * 1.2, S * 1.7, z) * (.8 + .2 * sin(z * .02 - T * 40));
  }
#endif
  col += heat(2.8) * (SHOW == 10 ? 9 : SHOW == 3 ? .5 : 1.8) * exp(-miss / (150 + (SHOW == 10 ? 1500 : 420) * a)) * exp(-(SHOW == 10 ? 5.5 : 9) * a) * vis;
  o.e = float4(col, Tr), o.w = float4(clamp(bend, -.5, .5), 0, 0); return o;
}
)FX";

// what flies, for each show its own
static const char kRankSparks[] = R"FX(
S rankSparkVS(uint v : SV_VertexID, uint id : SV_InstanceID) {
  S none = (S)0; none.p = float4(0, 0, -1, 1); float n = id * 1.618 + 3; float3 r = rnd3(n), d = dirOf(n + 50), a, b; float t = NT, out_ = cen.w; gH = r.x;
#if SHOW == 10
  if (t < 0) return none; if (id % 3 == 0) { // ash that comes down
    a = float3((r.xy - .5) * float2(7000, 6000) + float2(0, cen.y * .45), frac(r.z + .5 - T * (.05 + .05 * r.x)) * 1700); a.xy += sin(T * 1.3 + n) * 60; float gl = pow(r.y, 5); return streak(v, a, a + float3(0, 0, 8), 4 + 3 * r.z, lerp(float3(.10, .09, .09), heat(2) * 1.6, gl) * sm(.4, 1.1, t) * sm(3, 2.3, t)); }
  float life = t / (.8 + 2.2 * r.y); if (life > 1) return none; d = normalize(d + float3(0, out_ * .6, .55)); float3 v0 = d * (1400 + 7600 * pow(r.x, 2)); a = flight(v0, 1.3, t, 900), b = flight(v0, 1.3, max(0, t - .03), 900); return streak(v, a, b, 3 + 7 * r.z * r.z, heat(2.9 - 2.4 * life) * (1 - life) * 1.7);
#elif SHOW == 3
  if (t < 0) { float x = frac(r.x + T * 1.4); a = float3(cen.xy + d.xy * 260 * (1 - x) + float2(0, out_ * 120), 20 + 260 * x * x); return streak(v, a, a + float3(0, 0, 22), 3, float3(.5, .7, .8) * (1 - x) * T); }
  float life = t / (1.1 + 1.0 * r.y); if (life > 1) return none; float3 v0 = float3(d.xy * (300 + 1500 * r.x), 900 + 2300 * r.z * r.z) * 1.15; a = float3(cen.xy + float2(0, out_ * 120), 30) + v0 * t - float3(0, 0, 1100 * t * t), b = a - (v0 - float3(0, 0, 2200 * t)) * .022; if (a.z < 0) return none; return streak(v, a, b, 2.5 + 7 * r.y * r.y, lerp(float3(.55, .75, .9), hot.rgb, .25) * (1 - life) * .85);
#elif SHOW == 5
  if (t < 0) { float x = frac(r.x + T * 1.1); a = cen.xyz + d * 700 * (1 - x) * (1 - x); return streak(v, a, a + d * 14, 2.4, float3(.7, .9, 1) * x * T * 1.2); }
  if (id % 2) { a = float3((r.xy - .5) * float2(8000, 7000) + float2(0, cen.y * .45), frac(r.z - T * (.06 + .05 * r.y)) * 1900); a.xy += float2(sin(T + n), cos(T * .8 + n)) * 90; return streak(v, a, a + float3(0, 0, 5), 4 + 4 * r.x, float3(.8, .9, 1) * .55 * sm(.1, .8, t) * sm(3.1, 2.5, t)); } // snow
  if (t > 2.45) { float u = t - 2.45, life = u / .75; if (life > 1) return none; float3 o3 = cen.xyz + normalize(d + float3(0, out_ * .9, .4)) * 900 * r.x; a = o3 + d * u * 1500 * r.y - float3(0, 0, 900 * u * u); return streak(v, a, a + d * 30 * r.z, 5, heat(2.2) * (1 - life) * (.4 + step(.6, frac(T * 11 + r.z * 9)))); } // it breaks
  float life = t / (.5 + .9 * r.y); if (life > 1) return none; a = flight(d * (700 + 3000 * r.x), 2.6, t, 300), b = flight(d * (700 + 3000 * r.x), 2.6, max(0, t - .02), 300); return streak(v, a, b, 2 + 4 * r.z, lerp(float3(.8, .93, 1), hot.rgb, .5) * (1 - life) * (.5 + .8 * step(.5, frac(T * 9 + r.y * 7))));
#elif SHOW == 7
  float on = T < .1 ? 0 : sm(0, .5, T) * sm(3.2, 2.4, t), sp = (1.3 + 1.4 * r.y) * T * 2 + r.x * 6.2831853, S = (540 + 14 * RK) * sizeOf(), R = S * (.9 + 1.5 * r.z * r.z) * (.5 + .5 * sm(0, 1, t)); float2 c2 = float2(cen.x, cen.y + out_ * (S * .75 + 120)); float z = pow(r.y, 2) * 1500 * sm(0, .9, t) + 15; // sand that goes round
  a = float3(c2 + float2(cos(sp), sin(sp)) * R, z), b = float3(c2 + float2(cos(sp - .04), sin(sp - .04)) * R, z); return streak(v, a, b, 2.2 + 2.5 * r.x, lerp(float3(.75, .48, .22), heat(1.9), step(.80, r.z) * .8) * .55 * on);
#else
  if (t < 0) return none; float life = t / (.35 + .9 * r.y); if (life > 1) return none; d = normalize(float3(d.xy, abs(d.z) * .55)); float3 v0 = d * (900 + 5200 * r.x * r.x); a = flight(v0, 2.2, t, 1500), b = flight(v0, 2.2, max(0, t - .022), 1500); a.z -= cen.z - 30, b.z -= cen.z - 30; a.z = abs(a.z) + 4, b.z = abs(b.z) + 4; return streak(v, a, b, 2.4 + 3.5 * r.z, heat(2.9 - 1.6 * life) * (1 - life) * 1.9);
#endif
}
)FX";

static const char kRankEnd[] = R"FX(
#if SHOW == 3
float tide() { return sm(.10, .9, NT) * sm(3.35, 2.45, NT); }
float seaAt(float2 p) { // the water's height over the floor
  float f = length(p - cen.xy), R = 300 + 7200 * (1 - exp(-.75 * NT)), up = 1 - exp(-2.5 * NT), k = .55 + .09 * RK; float wave = exp(-pow((f - R) / (230 + R * .05), 2)) * 560 * k * exp(-.55 * NT) * up, behind = sm(R + 120, R - 500, f);
  float n = (n3(float3(p * .00042, T * .11)) - .5) * 190 * k + (n3(float3(p * .0013 + .3, T * .22)) - .5) * 62 + (n3(float3(p * .0041, T * .35)) - .5) * 15; float h = wave * (1 + .35 * (n3(float3(p * .0016, T * .5)) - .5)) + behind * ((60 + 11 * RK) + n) * tide();
  return min(h, lerp(max(20, eye.z - 62), 2000, sm(250, 1100, length(p - eye.xy)))) - 12; }
#endif
#if SHOW == 7
float duneAt(float2 p) { float a = n3(float3(p * .00016, .3)), b = n3(float3(p * .00043 + a * .3, .6)); return (1 - abs(a * 2 - 1)) * 620 + (1 - abs(b * 2 - 1)) * 210 - 470; }
#endif
// the place behind the arena: along a ray that would have met a wall. q: where it starts
float3 placeOf(float3 o, float3 d, float3 floorP, bool onFloor, out float3 add) {
  add = 0;
#if SHOW == 10 || SHOW == 9
  if (onFloor) { float3 w = normalize(float3((n3(float3(floorP.xy * .0011, T * .05)) - .5) * .05, (n3(float3(floorP.yx * .0011, T * .05 + .5)) - .5) * .05, 1)), q = reflect(d, w); q.z = abs(q.z); float fr = .25 + .75 * pow(1 - saturate(-d.z), 3); return skyOf(q) * fr * .8 + float3(.002, .002, .004); }
#elif SHOW == 5
  if (onFloor) { float2 f = floorP.xy; float c1 = cracks(f * .0016), c2 = cracks(f * .0075 + 3.3), de = n3(float3(f * .0006, .3)) * .6 + n3(float3(f * .0022, .7)) * .4; float3 q = d; q.z = abs(q.z); float fr = .12 + .88 * pow(1 - saturate(-d.z), 4); // a lake that is frozen through
    return lerp(float3(.004, .022, .045), float3(.05, .22, .32), de) + mid.rgb * .03 + float3(.55, .75, .85) * (sm(.035, 0, c1) * .28 + sm(.04, 0, c2) * .07) + skyOf(q) * fr * .8; }
#elif SHOW == 7
  if (d.z < .12) { float t = onFloor ? length(floorP - o) : 2500, l = t; bool in_ = onFloor && duneAt(floorP.xy) > -40; if (!in_) { [loop] for (int k = 0; k < 44; k++) { float3 q = o + d * t; float h = q.z - max(duneAt(q.xy), 0) + 14; if (h < 4) { in_ = true; break; } l = t; t += max(h * .6, t * .022); if (t > 42000) break; } }
    if (in_) { float3 q = o + d * t; float E = 12 + t * .004; float2 g = float2(duneAt(q.xy + float2(E, 0)) - duneAt(q.xy - float2(E, 0)), duneAt(q.xy + float2(0, E)) - duneAt(q.xy - float2(0, E))) / (2 * E); float rip = sin((q.y + n3(float3(q.xy * .0006, .2)) * 2600) * .033) * exp(-t / 2600); float3 n = normalize(float3(-g + float2(0, rip * .13), 1)), moon = normalize(float3(-.55, .35, .42)); float l1 = saturate(dot(n, moon));
      float3 c = float3(.42, .27, .145) * (.05 + .62 * l1 + .05 * n.z) * (.9 + .2 * h2(floor(q.xy * .5))) + mid.rgb * .05 * saturate(n.z); return lerp(c, float3(.20, .085, .030) * .7, 1 - exp(-t / 15000)); } }
#endif
  return skyOf(d);
}
float4 rankEndPS(V i) : SV_Target {
  float2 uv = i.uv, w = aT.SampleLevel(lin, uv, 0).xy, su = uv + w; su = 1 - abs(1 - abs(su)); float2 split = w * .035; float jit = h2(i.p.xy);
  float3 s = float3(sceneT.SampleLevel(lin, su + split, 0).r, sceneT.SampleLevel(lin, su, 0).g, sceneT.SampleLevel(lin, su - split, 0).b); if (ex.y > .5) s = pow(abs(s), 2.2);
  float3 add = 0, r = rayOf(su); float cz = max(.05, dot(r, fwd.xyz)), show = NT < 0 ? 0 : sm(0, .25, NT) * sm(3.2, 2.5, NT), cover = 0;
  if (dep.z > .5) {
    float d = farAt(su), len = min(d / cz, 60000); float3 p = eye.xyz + r * len; float far_ = length(p - cen.xyz); gH = far_ / 5200; bool here = d < 3e4;
    float2 e = scr.zw * 2; float3 rx = rayOf(su + float2(e.x, 0)), ry = rayOf(su + float2(0, e.y)), rm = rayOf(su - float2(e.x, 0)), rn = rayOf(su - float2(0, e.y)); float dx = farAt(su + float2(e.x, 0)), dm = farAt(su - float2(e.x, 0)), dy = farAt(su + float2(0, e.y)), dn = farAt(su - float2(0, e.y));
    float3 px = abs(dx - d) < abs(dm - d) ? eye.xyz + rx * (dx / dot(rx, fwd.xyz)) - p : p - (eye.xyz + rm * (dm / dot(rm, fwd.xyz))), py = abs(dy - d) < abs(dn - d) ? eye.xyz + ry * (dy / dot(ry, fwd.xyz)) - p : p - (eye.xyz + rn * (dn / dot(rn, fwd.xyz))); float3 n = normalize(cross(px, py)); n *= dot(n, r) > 0 ? -1 : 1;
    float2 flat_ = p.xy + (abs(n.z) < .5 ? p.z : 0); float R = (SHOW == 10 ? 7600 : 5200) * (1 - exp(-1.15 * max(NT, 0)));
    // cars and the ball stay what they are
    float2 ab = abs(p.xy); float wall = min(min(4096 - ab.x, 5120 - ab.y), (8064 - ab.x - ab.y) * .7071), high = min(p.z, 2044 - p.z), curve = wall < 270 && p.z < 270 ? 270 - length(float2(270 - max(wall, 0), 270 - p.z)) : min(wall, high), body = 0;
    [loop] for (int k = 0; k < (int)ex.w; k++) body = max(body, sm(car[k].w, car[k].w - 12, length(p - car[k].xyz)));
    float3 m3 = abs(n); body *= sm(6, 13, curve) * (1 - sm(.72, .90, max(m3.x, max(m3.y, m3.z))) * sm(17, 11, curve));
    // another place: it spreads from the goal, in plates
    float wo = worldOn(); bool floor_ = here && p.z < 26 && wall > -40;
    if (wo > .001) { float j = (n3(p * .00055) - .5) * 1700 + (cell(floor((p.xy + 71) / 260) + floor((p.z + 90) / 260) * 7).x - .5) * 620, x = wo * 11500 - min(far_, 8000) - j - 900; float m = saturate(x / 90); if (SHOW == 10 && NT < 0) m = wo; cover = m * (1 - body); add += heat(1.9) * exp(-abs(x) / 120) * step(.01, wo) * step(wo, .99) * (SHOW == 10 ? 0 : .8); 
      if (cover > .001) { float3 a2, c = placeOf(eye.xyz, r, p, floor_, a2); float3 a0 = sceneT.SampleLevel(lin, su, 0).rgb, a1 = sceneT.SampleLevel(lin, su + float2(scr.z * 1.5, 0), 0).rgb, b1 = sceneT.SampleLevel(lin, su + float2(0, scr.w * 1.5), 0).rgb; float line_ = saturate((dot(abs(a0 - a1) + abs(a0 - b1), .5) - .10) * 1.6) * (here ? 1 : 0);
        c += line_ * mid.rgb * (SHOW == 10 && NT < 0 ? .03 : .10); s = lerp(s, c, cover); } }
    if (here) { // its light on floor and walls
      float3 l = cen.xyz - p; float face = saturate(dot(n, l / far_)) * .85 + .15, power = NT >= 0 ? (SHOW == 10 ? 60 * exp(-3.2 * NT) + 6 * exp(-.9 * NT) : SHOW == 3 ? 3 * exp(-3 * NT) : 13 * exp(-4 * NT) + 2.0 * exp(-1.2 * NT)) : (SHOW == 10 ? .25 : 1.2) * sm(0, .5, T);
      add += (s + .006) * heat(1.1 + saturate(1 - NT * 1.6) * step(0, NT)) * power * face / (1 + pow(far_ / (SHOW == 10 ? 1900 : 950), 2));
      if (NT >= 0 && SHOW != 3) { float x = far_ - R; add += heat(1.5) * (exp(-pow(x / 42, 2)) * 1.4 + .14 * exp(-max(0, -x) / 380) * step(x, 0)) * exp(-1.35 * NT) * sm(7000, 900, far_) * (1 - body); }
    }
#if SHOW == 3
    if (NT >= 0) { // over the water, until the ray goes in
      float top = 660, t = eye.z > top ? (top - eye.z) / min(r.z, -1e-4) : 0, last = t; bool in_ = false;
      if (r.z < 0 || eye.z < top) { const int N = dep.w > .5 ? 34 : 64; t += 20 * jit; [loop] for (int k = 0; k < N; k++) { float3 q = eye.xyz + r * t; if (t > (cover > .5 ? 30000 : len + 30) || q.z > top + 40) break; float h = q.z - seaAt(q.xy); if (h < 0) { in_ = true; break; } last = t; t += max(h * .55, 7 + t * .012); } }
      if (in_) { [unroll] for (int k = 0; k < 5; k++) { float m = (last + t) * .5; float3 q = eye.xyz + r * m; if (q.z - seaAt(q.xy) < 0) t = m; else last = m; }
        if (t < len || cover > .5) {
          float3 q = eye.xyz + r * t; float E = 5 + t * .004, h0 = seaAt(q.xy); float2 g = float2(seaAt(q.xy + float2(E, 0)) - h0, seaAt(q.xy + float2(0, E)) - h0) / E; g += (float2(n3(float3(q.xy * .0105, T * .6)), n3(float3(q.yx * .0105 + .5, T * .6))) - .5) * .55 * exp(-t / 1900);
          float3 wn = normalize(float3(-g, 1)); float fr = .03 + .97 * pow(1 - saturate(-dot(r, wn)), 5), through = cover > .5 ? lerp(max(len - t, 0), 900, .6) : len - t; float2 bent = su + wn.xy * .055 * saturate(through / 220) / (1 + t / 2500); float d2 = farAt(bent) / cz; if (d2 < t) bent = su;
          float3 under = pow(abs(sceneT.SampleLevel(lin, 1 - abs(1 - abs(bent)), 0).rgb), ex.y > .5 ? 2.2 : 1); float3 bp = eye.xyz + r * min(len, 20000); float ca = pow(saturate(1 - abs(n3(float3(bp.xy * .0024, T * .28)) + (n3(float3(bp.xy * .0051 + .4, T * .33)) - .5) * .5 - .5) * 7), 4); under = (under * (1 + ca * 3.2 * saturate(1 - through / 1400)) + mid.rgb * ca * .10 * saturate(1 - through / 1400)) * (1 - cover * .6);
          static const float3 kSea[8] = { float3(.30, .42, .36), float3(.36, .52, .60), float3(.55, .62, .36), float3(.30, .95, .90), float3(.12, .45, .95), float3(.30, .25, .85), float3(.75, .07, .07), float3(.15, .85, .95) }; float3 tint = kSea[RK], fog = exp(-through * (1.18 - tint * .9) * .0042), wc = under * fog + tint * .075 * (1 - fog);
          float3 rf = reflect(r, wn); rf.z = abs(rf.z); float2 ruv = uvOf(rf * 3000 + q - eye.xyz); float3 mir = pow(abs(sceneT.SampleLevel(lin, 1 - abs(1 - abs(ruv)), 0).rgb), ex.y > .5 ? 2.2 : 1) * 1.3; mir = lerp(mir, skyOf(rf) * 1.6, cover); wc = lerp(wc, mir, fr);
          float steep = length(g), f0 = n3(float3(q.xy * .0062, T * .18)) * .6 + n3(float3(q.xy * .019, T * .3)) * .4, foam = sm(.62, 1.15, steep + (f0 - .5) * .9) * sm(.38, .62, n3(float3(q.xy * .034, T * .5))) + sm(40, 0, through) * sm(.40, .62, f0) * .8 * (1 - cover) + sm(.56, .70, f0) * .5 * sm(1500, 200, length(q.xy - cen.xy)); foam = saturate(foam) * (.35 + .65 * n3(float3(q.xy * .027, T * .25)));
          wc = lerp(wc, lerp(float3(.80, .88, .93), tint, .25) * (.30 + .55 * saturate(wn.z)) * (1 - .45 * cover), foam * .85); wc += float3(1, .97, .9) * pow(saturate(dot(rf, normalize(float3(.42, -cen.w * .8, .40)))), 90) * (RK > 4 ? 1.5 : .6);
          if (RK == 7 || RK == 5) { gH = q.x / 2600 + q.y / 3300; float pl = sm(.50, .95, steep + n3(float3(q.xy * .0075, T * .3)) * .55) * sm(.42, .62, n3(float3(q.xy * .021, T * .4))); wc += heat(1.4) * pl * (RK == 7 ? .30 : .12) * tide(); } // it glows where it moves
          float al = cover > .5 ? 1 : saturate(through / 14); s = lerp(s, wc, al * (1 - body * step(25, p.z) * step(len, t + 5))), add *= 1 - al * .8; } } }
#elif SHOW == 5
    if (NT >= 0 && cover < .99) { // everything freezes
      float j = (n3(p * .0011) - .5) * 900 + (n3(p * .0042) - .5) * 260, F = (2600 + 1100 * RK) * (1 - exp(-1.3 * NT)), x = F - far_ - j, on = saturate(x / 160) * sm(3.2, 2.6, NT), edge = exp(-abs(x) / 95) * exp(-.9 * NT);
      if (here) { float c1 = cracks(flat_ * .0026), fe = n3(float3(flat_ * .0017, .2)) * .5 + n3(float3(flat_ * .0066, .5)) * .3 + n3(float3(flat_ * .021, .8)) * .2, lum = dot(s, float3(.3, .5, .2)), fern = pow(saturate(1 - abs(fe - .5) * 7), 2), snow = sm(.45, .62, n3(float3(p.xy * .0009, .4)) * .7 + n3(float3(p.xy * .0035, .1)) * .3) * sm(.4, .9, n.z);
        float3 ic = float3(.62, .80, .95) * (.07 + lum * .9 + .20 * fern) + float3(.62, .80, .95) * sm(.05, 0, c1) * .38; ic = lerp(ic, float3(.86, .91, .97) * (.34 + .5 * lum + .10 * fe), snow); float gl = cell(floor(flat_ / 9)).x; ic += float3(1, 1, 1) * step(.988, gl) * pow(saturate(.5 + .5 * sin(T * 7 + gl * 900 + dot(r, float3(120, 90, 70)))), 8) * exp(-len / 2600) * 1.8;
        float fres = pow(1 - saturate(-dot(n, r)), 4); ic += float3(.5, .7, .9) * fres * .3; s = lerp(s, ic, on * (1 - body * .6) * (1 - cover) * .93); }
      add += lerp(float3(.7, .9, 1), hot.rgb, .5) * edge * .8 * (1 - body); }
#elif SHOW == 7
    if (T > .1 && cover < .99) { float on = NT < 0 ? .25 * sm(.1, .6, T) * sm(1400, 300, far_) : sm(R + 300, R - 500, far_) * show;
      if (here) { float du = n3(float3(p.xy * .00035, .3)), rip = .5 + .5 * sin((p.y + du * 2600) * .034 + n3(float3(p.xy * .0011, .7)) * 9), gr = h2(floor(p.xy * .6)); float3 sand = float3(.62, .40, .19) * (.30 + .30 * du + .24 * rip) * (.88 + .24 * gr); float cv = sm(.25, .85, n.z) * sm(200, 30, p.z) * sm(.30, .52, du + on * .5 - .1) * on; s = lerp(s, sand * (.6 + dot(s, .5)), cv * (1 - body) * .94); s = lerp(s, dot(s, .33) * float3(.95, .66, .36) + .01, on * .5 * (1 - body)); }
      float fog = (1 - exp(-min(len, 12000) / 9500)) * on, du2 = n3(float3(r.xy * .7 + T * .05, r.z * 2)); s = lerp(s, float3(.42, .25, .11) * (.35 + .6 * du2), fog * .55 * (1 - cover)); }
#elif SHOW == 9
    if (T > 0) { float pre = sm(0, .35, T) * sm(3.2, 2.5, NT), bt = frac(NT * 3.1), fl = (exp(-bt * 6) + .5 * exp(-frac(NT * 3.1 + .37) * 7)) * show; s *= 1 - .60 * pre * (1 - body * .6) * (1 - cover * .8); add += s * heat(1.9) * fl * 2.0;
      if (here && NT >= 0) { float q0 = floor(T * 17), v = abs(n3(float3(flat_ * .0011, q0 * .137)) * .7 + n3(float3(flat_ * .0036, q0 * .31 + .5)) * .3 - .5), arc_ = (exp(-v * 260) * 1.9 + exp(-v * 46) * .2) * sm(.44, .64, n3(float3(flat_ * .0005, T * 1.3))) * sm(R + 300, R - 400, far_) * show * exp(-far_ / (500 + 330 * RK)); add += heat(2.3) * arc_ * (1 - body);
        float2 cd = p.xy - float2(cen.x, cen.y + cen.w * 120); float rr = length(cd); if (n.z > .6 && p.z < 60) { float cr = 1 - sm(0, .06 + .05 * exp(-NT), cracks(p.xy * .0042 + n3(float3(p.xy * .0007, .5)) * 1.2)), cra = cr * sm(1500 + 120 * RK, 200, rr) * sm(R, R - 300, rr); s *= 1 - .75 * cra * show; add += heat(1.2 + 1.6 * exp(-1.2 * NT)) * cra * (.35 + 2.2 * exp(-1.4 * NT)) * show; } } // the ground breaks where it struck
      float ct = (1560 - eye.z) / max(r.z, 1e-3); if (r.z > .01 && ct < len + 300 && cover < .99) { float2 q = eye.xy + r.xy * ct - cen.xy; float rr = length(q), an = atan2(q.y, q.x) + 2200 / (rr + 600) + T * .5; float2 k = float2(cos(an), sin(an)) * rr; float c = n3(float3(k * .00033, T * .04)) * .55 + n3(float3(k * .0011, T * .09)) * .3 + n3(float3(k * .0034, .5)) * .15, th = sm(.34, .66, c) * pre * sm(9500, 3500, rr), in_ = pow(saturate(n3(float3(q * .0004, floor(T * 9) * .21)) * 2 - .85), 2); float3 cc = float3(.018, .02, .03) + mid.rgb * .04 * c + heat(1.7) * in_ * (fl + .15) * 2.2 + heat(1.4) * exp(-rr / 900) * (.25 * pre + fl); s = lerp(s, cc, th * .93 * (1 - cover)), add *= 1 - th * .8; } }
#elif SHOW == 10
    if (NT >= 0) { float burnt = sm(R + 200, R - 600, far_) * sm(3.25, 2.6, NT) * (1 - cover); // what is left of it
      if (here) { float c1 = cracks(flat_ * .0031 + n3(float3(flat_ * .0006, .5)) * 1.1), ch = n3(float3(flat_ * .0012, .3)) * .6 + n3(float3(flat_ * .0051, .6)) * .4, lum = dot(s, .33); float3 b0 = float3(.020, .018, .018) * (.5 + 1.2 * ch) + lum * float3(.20, .17, .16); s = lerp(s, b0, burnt * (1 - body) * sm(.10, .34, ch + .35 * exp(-far_ / 2500))); float em = exp(-.55 * NT) * sm(6500, 300, far_); add += heat(.9 + 1.4 * em) * (1 - sm(0, .045 + .05 * em, c1)) * em * burnt * (here && n.z > .6 ? 1.3 : .35) * (1 - body) * (.7 + .3 * sin(T * 8 + ch * 30)); }
      else s = lerp(s, s * .25 + heat(.8) * .03, burnt); s = lerp(s, float3(.10, .07, .055) * (.4 + n3(float3(r.xy, r.z + T * .1))), (1 - exp(-min(len, 9000) / 9000)) * burnt * .35); }
#endif
    s += s * body * heat(1.0) * show * .30;
  }
  float4 m = cT.SampleLevel(lin, uv, 0), g = bT.Load(int3(i.p.xy, 0)); float2 c = uvOf(cen.xyz - eye.xyz); float ahead = step(50, dot(cen.xyz - eye.xyz, fwd.xyz));
  float3 bl = bloomT.SampleLevel(lin, uv, 0).rgb, ray = 0; float wsum = 0; [unroll] for (int k = 0; k < 12; k++) { float f = (k + jit) / 12; ray += bloomT.SampleLevel(lin, lerp(uv, c, f * .72), 0).rgb * (1 - f); wsum += 1 - f; }
  float3 e = m.rgb * (1 - g.a) + g.rgb + bl * .085 + ray / wsum * ahead * (NT >= 0 ? (SHOW == 3 ? .3 : 1.1) * exp(-3 * NT) + .05 : .12) * .26;
#if SHOW == 10
  float white = NT < 0 ? 0 : 7 * exp(-NT * 5.2) * (1 - .5 * sm(0, .3, NT)); e += lerp(float3(1, 1, 1), hot.rgb, .25) * white * (.35 + .65 * exp(-length((uv - c) * float2(scr.x * scr.w, 1)) * 1.3));
#else
  e += (hot.rgb * .45 + .55) * ph.z * (SHOW == 3 ? .15 : 1) * ahead * (.015 + 1.5 * exp(-length((uv - c) * float2(scr.x * scr.w, 1)) * 3.4));
#endif
  float3 base = (s + add) * m.a * (1 - g.a), over = max(0, base - s) + e; float lum = max(over.r, max(over.g, over.b)); over = lerp(over, lum.xxx, saturate((lum - 5) * .04) * .5);
  float3 under = min(base, s), x = under + (1 - saturate(under)) * (1 - exp(-over * 1.15)); x += (jit - .5) / 255; return float4(ex.y > .5 ? pow(saturate(x), 1 / 2.2) : saturate(x), 1);
}
)FX";
