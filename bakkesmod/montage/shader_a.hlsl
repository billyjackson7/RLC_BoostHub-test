// The montage editor's picture: car and ball are cut out of the game's own picture by their depth, everything behind
// them can be another world. Compiled inside the game (d3dcompiler_47); split in files, a compiler takes no longer text.
struct Car { float4 c, x, y, z; };          // middle + how much it stands out; its three axes with their half lengths
struct Look { float4 w0, w1, c1, c2, c3, tint, s1, s2, rim, b1, b2, misc, n1, n2; };
struct Thing { float4 c, x, y, z, col, inn; };  // middle + kind, axes + half sizes, colour + stuff, inside + light
cbuffer Things : register(b2) { Thing things[96]; float4 thick[96]; };
cbuffer Frame : register(b0) {
  float4 eye, fwd, rgt, upp;    // + time, tan of half the view (x), (y), is there a depth
  float4 dep;                   // far, near of the game's depth; the screen's shape; the beat
  float4 cnt;                   // cars, ball, pieces of the scene before, all pieces
  float4 trn;                   // the change between two scenes: kind, how far (0..1), its middle on the picture
  float4 bal;                   // the ball
  float4 post, post2;           // zoom, shake x, y, turn; colour edges, grain, dark corners, bars
  float4 crop;                  // picture -> screen: offset, size
  float4 size;                  // of what is drawn, 1/size
  Car cars[8];
  Look look[2];                 // the scene before, this scene
  float4 wheel[32];             // four of each car that stands on the pitch: middle, radius (0: none)
};
Texture2D tColor : register(t0);
Texture2D<float> tDepth : register(t1);
Texture2D tSoft : register(t2);
Texture2D tWorldA : register(t3);
Texture2D tWorldB : register(t4);
Texture2D tSkinA : register(t5);
Texture2D tSkinB : register(t6);
Texture2D tMask : register(t7);
SamplerState sLin : register(s0);
SamplerState sWrap : register(s1);
struct V { float4 pos : SV_POSITION; float2 uv : TEXCOORD0; };
static const float PI = 3.14159265;

float hash(float2 p) { p = frac(p * float2(123.34, 456.21)); p += dot(p, p + 45.32); return frac(p.x * p.y); }
float hash3(float3 p) { p = frac(p * .3183099 + .1); p *= 17; return frac(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise(float3 p) {
  float3 i = floor(p), f = frac(p); f = f * f * (3 - 2 * f);
  return lerp(lerp(lerp(hash3(i), hash3(i + float3(1,0,0)), f.x), lerp(hash3(i + float3(0,1,0)), hash3(i + float3(1,1,0)), f.x), f.y),
              lerp(lerp(hash3(i + float3(0,0,1)), hash3(i + float3(1,0,1)), f.x), lerp(hash3(i + float3(0,1,1)), hash3(i + float3(1,1,1)), f.x), f.y), f.z);
}
float fbm(float3 p) { float s = 0, a = .5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 7.1; a *= .5; } return s; }
float2 spin(float2 p, float a) { float s, c; sincos(a, s, c); return float2(p.x * c - p.y * s, p.x * s + p.y * c); }
float lum(float3 c) { return dot(c, float3(.2126, .7152, .0722)); }

float2 screenOf(float2 uv) { return crop.xy + uv * crop.zw; }
/** where the game's pixel lies in the arena; w: how far away */
float4 placeOf(float2 s) {
  uint w, h; tDepth.GetDimensions(w, h);
  float d = tDepth.Load(int3(clamp(int2(s * float2(w, h)), int2(0, 0), int2(w, h) - 1), 0));
  float iz = (d - dep.x) / dep.y;
  float z = iz <= 1e-7 ? 1e6 : 1 / iz;
  float2 n = float2(s.x * 2 - 1, 1 - s.y * 2);
  return float4(eye.xyz + (fwd.xyz + rgt.xyz * n.x * fwd.w + upp.xyz * n.y * rgt.w) * z, z);
}
float3 rayOf(float2 s) {
  float2 n = float2(s.x * 2 - 1, 1 - s.y * 2);
  return normalize(fwd.xyz + rgt.xyz * n.x * fwd.w + upp.xyz * n.y * rgt.w);
}
/** the floor, a wall or the ceiling of the arena itself: never a part of a car that stands on it */
bool arena(float3 p) { return p.z < 3.2 || p.z > 2040.5 || abs(p.x) > 4092.5 || (abs(p.y) > 5116.5 && abs(p.y) < 5124); }
/** how far a place is from the arena's floor, walls and ceiling, its bends reckoned in (gapTo in grab.cpp) */
float gapTo(float3 p) {
  float2 a = abs(p.xy); float wall = min(4096 - a.x, (8064 - a.x - a.y) * .7071), level = min(p.z, 2044 - p.z);
  if (a.x < 893 && p.z < 643 && a.y > 4900) wall = abs(min(min(893 - a.x, 6000 - a.y), 643 - p.z)); else wall = min(wall, 5120 - a.y);
  if (wall < 256 && level < 256 && a.y < 5120) return 256 - length(float2(256 - wall, 256 - level));
  return min(wall, level);
}
static const float GRASS = 8.8;  // measured: the blades end at 8.2, a car (but its tyres) begins at 10
/** is the tyre really to be seen where it should stand? Right after a jump the game draws a car higher than it is */
bool stands(float4 w) {
  float3 q = float3(w.xy, max(w.z, GRASS + 2)), d = q - eye.xyz; float z = dot(d, fwd.xyz); if (z < 5) return false;
  float2 s = float2(.5 + .5 * dot(d, rgt.xyz) / (z * fwd.w), .5 - .5 * dot(d, upp.xyz) / (z * rgt.w));
  return any(s < 0) || any(s > 1) || distance(placeOf(s).xyz, q) < w.w + 7;
}
/** a tyre that stands on the pitch: is this place in one */
bool inWheel(float3 p) {
  for (int k = 0; k < (int)cnt.x; k++) {
    if (distance(p.xy, cars[k].c.xy) > 130) continue;
    for (int i = 0; i < 4; i++) {
      float4 w = wheel[k * 4 + i]; if (w.w <= 0) continue;
      float3 d = p - w.xyz; float side = dot(d, cars[k].y.xyz); d -= cars[k].y.xyz * side;
      if (abs(side) < w.w * .43 && length(d) < w.w + .3) return cars[k].c.w > .5 && stands(w);
    }
  }
  return false;
}
/** grass that stands before a tyre: the eye would meet the tyre right behind it */
bool tyreBehind(float3 p) {
  if (p.z > GRASS) return false;
  float3 rd = normalize(p - eye.xyz);
  for (int i = 1; i <= 14; i++) { float3 q = p + rd * (i * 2.); if (q.z < .4) return false; if (inWheel(q)) return true; }
  return false;
}
/** the car's own measure at a place, in units from its middle: how far outside its box (below 0: in it) */
float outOf(float3 p, int i) {
  float3 d = p - cars[i].c.xyz;
  float3 l = float3(abs(dot(d, cars[i].x.xyz)) - cars[i].x.w, abs(dot(d, cars[i].y.xyz)) - cars[i].y.w, abs(dot(d, cars[i].z.xyz)) - cars[i].z.w);
  return max(l.x, max(l.y, l.z));
}
/** car, ball: 0..1 */
float2 bodies(float3 p) {
  float2 m = 0; float near1 = 1e6; int who = -1;
  if (cnt.y > 0 && distance(p, bal.xyz) < bal.w + 7) m.y = 1;
  for (int i = 0; i < (int)cnt.x; i++) { float o = outOf(p, i); if (o < near1) { near1 = o; who = i; } }
  // a wing, a long nose, an antenna: many cars are larger than what they are played with. Away from the arena nothing
  // else can be that near to one
  if (who < 0 || near1 > 15) return m;
  if (near1 > 0) {
    if (m.y > 0) return m;
    float gap = gapTo(p); bool pitch = p.z < 60 && gap == p.z;
    if (gap < (pitch ? GRASS : near1 > 8 ? 26 : 16)) who = -1;
  }
  if (who >= 0 && !arena(p)) m.x = cars[who].c.w;
  if (p.z < GRASS && abs(p.x) < 3800 && abs(p.y) < 5900) m.x = inWheel(p) || tyreBehind(p) ? 1 : 0;
  return m;
}
/** the car's own measure at a place: -1..1 on each axis */
float3 inCar(float3 p, out float which) {
  which = -1; float3 best = 0;
  for (int i = 0; i < (int)cnt.x; i++) {
    float3 d = p - cars[i].c.xyz;
    float3 l = float3(dot(d, cars[i].x.xyz) / cars[i].x.w, dot(d, cars[i].y.xyz) / cars[i].y.w, dot(d, cars[i].z.xyz) / cars[i].z.w);
    if (outOf(p, i) <= 15 && (which < 0 || length(l) < length(best))) { which = i; best = l; }
  }
  return best;
}

float4 psMask(V i) : SV_Target {
  if (upp.w < .5) return 0;
  float2 s = screenOf(i.uv), px = crop.zw * size.zw * .3;
  float2 m = bodies(placeOf(s + px * float2(-1, -.4)).xyz) + bodies(placeOf(s + px * float2(.4, -1)).xyz) + bodies(placeOf(s + px * float2(1, .4)).xyz) + bodies(placeOf(s + px * float2(-.4, 1)).xyz);
  return float4(m / 4, 0, 1);
}
// post.xy: the step of the soft edge
float4 psBlur(V i) : SV_Target {
  float4 s = 0; float n = 0;
  for (int k = -8; k <= 8; k++) { float g = exp(-k * k / 22.); s += tMask.SampleLevel(sLin, i.uv + post.xy * k, 0) * g; n += g; }
  return s / n;
}
