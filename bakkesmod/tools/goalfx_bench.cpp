// BoostHub's goal explosion beside the game (goalfx_gpu.cpp): in an arena made of a few boxes, with its depth as the
// game keeps it. Pictures to look at, what one costs on every graphics card, and that the context is left as it was.
//   rlcc_goalfx_bench <folder> [name] [width height] [camera 0-2] [time ...]      pictures at these seconds
//   rlcc_goalfx_bench <folder> film [name] [camera]                               every 1/30 s
//   rlcc_goalfx_bench time                                                        what it costs
//   rlcc_goalfx_bench ranks <season>                                              what going through the ranks costs
// camera 3 is the menu's (ingame/scene.js, a place): MENUCAM="<x y of the car> <x y it looks at> <elevation> <fov> <zoom> <far> <carX> <carY>"
#include "goalfx.h"
#include "stage.h"

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <fstream>
#include <string>
#include <vector>

#include <windows.h>
#include <d3d11.h>
#include <d3dcompiler.h>
#include <dxgi.h>

using namespace rlcc;

static const char kArena[] = R"(
cbuffer C : register(b0) { float4 eye, fwd, rgt, upv; };
struct V { float4 p : SV_Position; float2 uv : TEXCOORD0; };
V vs(uint i : SV_VertexID) { V o; o.uv = float2((i << 1) & 2, i & 2); o.p = float4(o.uv * float2(2, -2) + float2(-1, 1), 0, 1); return o; }
struct O { float4 c : SV_Target0; float d : SV_Target1; };
void box(float3 o, float3 r, float3 a, float3 b, float3 col, inout float t, inout float3 c) {
  float3 x = (a - o) / r, y = (b - o) / r, lo = min(x, y), hi = max(x, y); float n = max(lo.x, max(lo.y, lo.z)), f = min(hi.x, min(hi.y, hi.z));
  if (n < f && n > 0 && n < t) { t = n; float3 p = o + r * n; float3 m = step(abs(n - lo), .001); c = col * (.45 + .55 * dot(m, float3(.5, .7, 1))); }
}
O ps(V i) {
  float2 q = float2(i.uv.x * 2 - 1, 1 - i.uv.y * 2);
  float3 r = normalize(fwd.xyz + q.x * fwd.w * rgt.xyz + q.y * rgt.w * upv.xyz), o = eye.xyz, c = 0; float t = 1e9;
  float f = (0 - o.z) / r.z;
  if (f > 0) { t = f; float3 p = o + r * f; float g = .5 + .5 * sign(sin(p.y * .0061)); c = lerp(float3(.05, .13, .05), float3(.065, .16, .06), g); c *= .85 + .3 * frac(sin(dot(floor(p.xy / 7), float2(12.9, 78.2))) * 43758.5);
    if (abs(p.y - 5120) < 8 || (abs(abs(p.x) - 1100) < 8 && p.y > 4200) || (abs(p.y - 4200) < 8 && abs(p.x) < 1100)) c = .6; }
  float w = (5120 - o.y) / r.y;
  if (w > 0 && w < t) { float3 p = o + r * w; if (!(abs(p.x) < 893 && p.z < 642)) { t = w; float k = p.z / 2044; c = p.z > 2044 ? float3(.012, .016, .03) * (1 + .8 * frac(sin(dot(floor(p.xz / 60), float2(12.9, 78.2))) * 43758.5)) : lerp(float3(.09, .1, .13), float3(.03, .035, .06), k);
      if (p.z > 700 && p.z < 860) c = frac(p.x / 900) < .7 ? float3(.02, .12, .35) : float3(.3, .32, .36); if (abs(p.x) < 940 && p.z < 690) c = float3(.7, .28, .05); } }
  float s = ((r.x > 0 ? 4096 : -4096) - o.x) / r.x; if (s > 0 && s < t) { t = s; float3 p = o + r * s; c = p.z > 2044 ? float3(.01, .012, .02) : float3(.05, .055, .075) * (.7 + .3 * step(.5, frac(p.y / 700))); }
  float b = (6000 - o.y) / r.y; if (b > 0 && b < t) { t = b; float3 p = o + r * b; float2 n = abs(frac(p.xz / 70) - .5); c = float3(.05, .02, .01) + (max(n.x, n.y) > .46 ? .16 : 0); }
  float u = (2300 - o.z) / r.z; if (u > 0 && u < t) { t = u; c = float3(.012, .014, .028); }
  box(o, r, float3(-420, 3450, 17), float3(-300, 3540, 60), float3(.05, .14, .5), t, c); box(o, r, float3(-400, 3465, 60), float3(-325, 3525, 88), float3(.02, .03, .05), t, c);
  box(o, r, float3(520, 4300, 17), float3(610, 4420, 60), float3(.6, .22, .03), t, c); box(o, r, float3(535, 4325, 60), float3(595, 4400, 88), float3(.05, .03, .02), t, c);
  if (eye.w != 0) { box(o, r, float3(upv.w - 42, eye.w - 59, 22), float3(upv.w + 42, eye.w + 59, 52), float3(.5, .05, .12), t, c); box(o, r, float3(upv.w - 30, eye.w - 30, 52), float3(upv.w + 30, eye.w + 25, 76), float3(.1, .1, .13), t, c); }
  O x; x.c = float4(pow(saturate(c * 1.25), 1 / 2.2), 1); x.d = .999 - 9.99 / max(10, t * dot(r, fwd.xyz)); return x;
})";

template <class T>
static T* need(T* x, const char* what) {
	if (!x) printf("no %s\n", what), exit(1);
	return x;
}
static void bmp(const std::string& name, const std::vector<uint8_t>& px, UINT W, UINT H) {
	const uint32_t size = 54 + W * H * 4, off = 54, head = 40, planes = 1 | 32 << 16;
	const int32_t w = static_cast<int32_t>(W), h = -static_cast<int32_t>(H);
	uint8_t b[54] = {'B', 'M'};
	memcpy(b + 2, &size, 4), memcpy(b + 10, &off, 4), memcpy(b + 14, &head, 4), memcpy(b + 18, &w, 4), memcpy(b + 22, &h, 4), memcpy(b + 26, &planes, 4);
	std::ofstream o(name, std::ios::binary);
	o.write(reinterpret_cast<const char*>(b), 54), o.write(reinterpret_cast<const char*>(px.data()), static_cast<std::streamsize>(px.size()));
}

struct Stage {
	ID3D11Device* dev = nullptr;
	ID3D11DeviceContext* ctx = nullptr;
	ID3D11Texture2D *pic = nullptr, *deep = nullptr, *back = nullptr;
	ID3D11RenderTargetView *picT = nullptr, *deepT = nullptr;
	ID3D11ShaderResourceView* deepV = nullptr;
	ID3D11VertexShader* vs = nullptr;
	ID3D11PixelShader* ps = nullptr;
	ID3D11Buffer* cb = nullptr;
	UINT w, h;
	Stage(IDXGIAdapter* a, UINT W, UINT H) : w(W), h(H) {
		const D3D_FEATURE_LEVEL want = D3D_FEATURE_LEVEL_11_0;
		if (FAILED(D3D11CreateDevice(a, a ? D3D_DRIVER_TYPE_UNKNOWN : D3D_DRIVER_TYPE_HARDWARE, nullptr, D3D11_CREATE_DEVICE_SINGLETHREADED, &want, 1, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return;
		D3D11_TEXTURE2D_DESC t{};
		t.Width = w, t.Height = h, t.MipLevels = t.ArraySize = 1, t.Format = DXGI_FORMAT_B8G8R8A8_UNORM, t.SampleDesc.Count = 1, t.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
		dev->CreateTexture2D(&t, nullptr, &pic), dev->CreateRenderTargetView(pic, nullptr, &picT);
		t.Format = DXGI_FORMAT_R32_FLOAT;
		dev->CreateTexture2D(&t, nullptr, &deep), dev->CreateRenderTargetView(deep, nullptr, &deepT), dev->CreateShaderResourceView(deep, nullptr, &deepV);
		t.Format = DXGI_FORMAT_B8G8R8A8_UNORM, t.Usage = D3D11_USAGE_STAGING, t.BindFlags = 0, t.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
		dev->CreateTexture2D(&t, nullptr, &back);
		ID3DBlob *v = nullptr, *p = nullptr, *e = nullptr;
		D3DCompile(kArena, sizeof kArena - 1, nullptr, nullptr, nullptr, "vs", "vs_5_0", 0, 0, &v, &e);
		D3DCompile(kArena, sizeof kArena - 1, nullptr, nullptr, nullptr, "ps", "ps_5_0", 0, 0, &p, &e);
		if (e) printf("%s\n", static_cast<const char*>(e->GetBufferPointer()));
		need(v, "arena"), need(p, "arena");
		dev->CreateVertexShader(v->GetBufferPointer(), v->GetBufferSize(), nullptr, &vs), dev->CreatePixelShader(p->GetBufferPointer(), p->GetBufferSize(), nullptr, &ps);
		D3D11_BUFFER_DESC b{64, D3D11_USAGE_DEFAULT, D3D11_BIND_CONSTANT_BUFFER};
		dev->CreateBuffer(&b, nullptr, &cb);
	}
	float carX = 0, carY = 0;  // the menu's car, when its camera looks
	void arena(const goalfx::Camera& c) {
		const float n[16] = {c.eye.x, c.eye.y, c.eye.z, carY, c.fwd.x, c.fwd.y, c.fwd.z, c.tanH, c.right.x, c.right.y, c.right.z, c.tanV, c.up.x, c.up.y, c.up.z, carX};
		ctx->UpdateSubresource(cb, 0, nullptr, n, 0, 0);
		const D3D11_VIEWPORT v{0, 0, static_cast<float>(w), static_cast<float>(h), 0, 1};
		ID3D11RenderTargetView* two[2] = {picT, deepT};
		ctx->OMSetRenderTargets(2, two, nullptr), ctx->RSSetViewports(1, &v), ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
		ctx->VSSetShader(vs, nullptr, 0), ctx->PSSetShader(ps, nullptr, 0), ctx->PSSetConstantBuffers(0, 1, &cb), ctx->Draw(3, 0);
		ctx->OMSetRenderTargets(1, &picT, nullptr);
	}
	std::vector<uint8_t> read() {
		ctx->CopyResource(back, pic);
		D3D11_MAPPED_SUBRESOURCE m{};
		ctx->Map(back, 0, D3D11_MAP_READ, 0, &m);
		std::vector<uint8_t> out(static_cast<size_t>(w) * h * 4);
		for (UINT y = 0; y < h; y++) memcpy(&out[static_cast<size_t>(y) * w * 4], static_cast<uint8_t*>(m.pData) + static_cast<size_t>(y) * m.RowPitch, static_cast<size_t>(w) * 4);
		ctx->Unmap(back, 0);
		return out;
	}
};

/** the camera of a place of the menu, as showroom.cpp puts it: behind the car, looking over it at the second point */
static goalfx::Camera menu(UINT w, UINT h, float* x0 = nullptr, float* y0 = nullptr) {
	float x = 200, y = 1160, tx = 820, ty = 5120, elevation = 10, fov = 88, zoom = 1, away = 1.9f, carX = .08f, carY = .22f;  // goal-explosions/ui.js, PLACE
	if (const char* e = getenv("MENUCAM")) sscanf_s(e, "%f %f %f %f %f %f %f %f %f %f", &x, &y, &tx, &ty, &elevation, &fov, &zoom, &away, &carX, &carY);
	if (x0) *x0 = x, *y0 = y;
	const float aspect = static_cast<float>(h) / static_cast<float>(w), tanHalf = std::tan(fov * .5f * stage::kPi / 180.f);
	const stage::V3 half = stage::hitboxHalf({}), at{x, y, (20.8f + half.z + 22.f) * .45f + 12.f};
	const float dist = stage::stageDistance(stage::platformRadius(half), 20.8f + half.z + 22.f, tanHalf, aspect, .62f, zoom) * away;
	const stage::V3 eye = stage::orbitPoint(at, std::atan2(y - ty, x - tx) * 180.f / stage::kPi, elevation, dist);
	float pitch = 0, yaw = 0;
	stage::lookAt(eye, at, &pitch, &yaw);
	yaw += stage::framingShift(carX, tanHalf) * 180.f / stage::kPi, pitch += std::atan(carY * tanHalf * aspect) * 180.f / stage::kPi;
	const float deg = stage::kPi / 180.f;
	return goalfx::camera({eye.x, eye.y, eye.z}, pitch * deg, yaw * deg, 0, fov * deg, static_cast<float>(w), static_cast<float>(h));
}
static goalfx::Camera look(int which, float t, UINT w, UINT h) {
	const float deg = 3.14159265f / 180.f;
	if (which == 3) return menu(w, h);
	if (which == 1) return goalfx::camera({1900.f - t * 60, 2900.f + t * 60, 330.f}, 1.f * deg, 125.f * deg, 0, 100 * deg, static_cast<float>(w), static_cast<float>(h));  // from the side
	if (which == 2) return goalfx::camera({-200.f, 300.f, 420.f}, -1.f * deg, 88.f * deg, 0, 110 * deg, static_cast<float>(w), static_cast<float>(h));               // from far away
	return goalfx::camera({-370.f + 20 * t, 3150.f + 60 * t, 200.f}, 5.f * deg, 82.f * deg, 0, 108 * deg, static_cast<float>(w), static_cast<float>(h));                // the scorer's own
}
static std::wstring wide(const char* s) {
	wchar_t b[128] = {};
	MultiByteToWideChar(CP_ACP, 0, s, -1, b, 127);
	return b;
}

int main(int argc, char** argv) {
	if (argc < 2) return printf("rlcc_goalfx_bench <folder> [name] [w h] [camera] [time ...] | <folder> film [name] [camera] | time\n"), 1;
	// RANKFX=<season>-<rank 0..7>: a ranked season's
	int show = 0, rank = -1;
	if (const char* e = getenv("RANKFX")) sscanf_s(e, "%d-%d", &show, &rank);
	const ULONGLONG t0 = GetTickCount64();
	const auto prog = goalfx::program(show, rank);
	std::string why;
	if (!goalfx::good(*prog, &why)) return printf("%s\n", why.c_str()), 1;
	printf("the shaders are made in %llu ms\n", GetTickCount64() - t0);
	const std::string dir = argv[1];
	if (dir == "ranks") {  // somebody goes through the list: the first picture of each has its shaders, models and room to make
		const int season = argc > 2 ? atoi(argv[2]) : 3;
		Stage s(nullptr, 1920, 1080);
		goalfx::Painter p;
		for (int r = 0; r < 8; r++) {
			const ULONGLONG a = GetTickCount64();
			const auto prog = goalfx::program(season, r);
			const ULONGLONG b = GetTickCount64();
			goalfx::Frame f;
			f.t = .3f, f.cam = menu(1920, 1080), f.at = goalfx::centre({0, 5200, 200}), f.depth = s.deepV;
			goalfx::wear(&f, r);
			s.arena(f.cam);
			LARGE_INTEGER q, x, y, z;
			QueryPerformanceFrequency(&q), QueryPerformanceCounter(&x);
			if (!p.draw(s.ctx, *prog, f)) return printf("not drawn: %s\n", p.takeLog().c_str()), 1;
			QueryPerformanceCounter(&y), s.read(), QueryPerformanceCounter(&z);
			printf("rank %d: shaders %llu ms beside the game, first picture %.1f ms on the drawing thread, %.1f until it is there\n", r, b - a, (y.QuadPart - x.QuadPart) * 1000.0 / q.QuadPart, (z.QuadPart - x.QuadPart) * 1000.0 / q.QuadPart);
		}
		return 0;
	}
	const bool film = argc > 2 && std::string(argv[2]) == "film", clock = dir == "time";
	const char* name = film ? (argc > 3 ? argv[3] : "BOOSTHUB") : argc > 2 ? argv[2] : "BOOSTHUB";
	const auto letters = std::make_shared<goalfx::Letters>(goalfx::letters(wide(name), std::string(name) == "BOOSTHUB" ? 5 : 0));
	const auto frame = [&](Stage& s, int cam, float t, int quality) {
		goalfx::Frame f;
		f.t = t, f.seed = 3.7f, f.cam = look(cam, t, s.w, s.h), f.at = goalfx::centre({120, 5200, 190});
		f.name = goalfx::place(look(cam, goalfx::kNova, s.w, s.h), f.at, letters->aspect());
		if (rank >= 0) goalfx::wear(&f, rank);
		f.letters = rank >= 0 ? nullptr : letters, f.depth = s.deepV, f.quality = quality;
		f.bodies[0] = {{-360.f, 3495.f, 50.f}, 125.f}, f.bodies[1] = {{565.f, 4360.f, 50.f}, 125.f}, f.count = 2;
		return f;
	};
	if (clock) {
		IDXGIFactory1* fac = nullptr;
		CreateDXGIFactory1(__uuidof(IDXGIFactory1), reinterpret_cast<void**>(&fac));
		IDXGIAdapter1* ad = nullptr;
		for (UINT i = 0; fac->EnumAdapters1(i, &ad) == S_OK; i++) {
			DXGI_ADAPTER_DESC1 d;
			ad->GetDesc1(&d);
			if (d.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) continue;
			Stage s(ad, 1920, 1080);
			if (!s.dev) continue;
			printf("\n== %ls, 1920x1080\n", d.Description);
			for (int q : {1, 0}) {
				goalfx::Painter p;
				const struct { const char* n; float a, b; } parts[] = {{"hole", .1f, .6f}, {"nova", .63f, 1.2f}, {"name", 1.3f, 2.7f}, {"burn", 2.6f, 3.85f}};
				for (const auto& x : parts) {
					double m = 0, w = 0;
					for (int k = 0; k < 60; k++) {
						const goalfx::Frame f = frame(s, 0, x.a + (x.b - x.a) * k / 60, q);
						s.arena(f.cam);
						if (!p.draw(s.ctx, *prog, f)) return printf("not drawn: %s\n", p.takeLog().c_str()), 1;
						if (k % 3 == 2) s.read();
						if (k == 5) p.takeTimes(&m, &w);
					}
					p.takeTimes(&m, &w);
					printf("quality %d  %-5s %.2f ms (longest %.2f)\n", q, x.n, m, w);
				}
			}
		}
		return 0;
	}
	const UINT W = !film && argc > 4 ? atoi(argv[3]) : 1280, H = !film && argc > 4 ? atoi(argv[4]) : 720;
	const int cam = film ? (argc > 4 ? atoi(argv[4]) : 0) : argc > 5 ? atoi(argv[5]) : 0;
	std::vector<float> times;
	if (film) for (int i = 0; i < 117; i++) times.push_back(i / 30.f);
	else for (int i = 6; i < argc; i++) times.push_back(static_cast<float>(atof(argv[i])));
	if (times.empty()) times = {.15f, .4f, .6f, .66f, .8f, 1.05f, 1.3f, 1.9f, 2.9f};
	Stage s(nullptr, W, H);
	goalfx::Painter p;
	for (size_t i = 0; i < times.size(); i++) {
		if (cam == 3) menu(W, H, &s.carX, &s.carY);
		goalfx::Frame f = frame(s, cam, times[i], 1);
		if (cam == 3) f.at = goalfx::centre({0, 5200, 200}), f.bodies[f.count++] = {{s.carX, s.carY, 40.f}, 125.f};
		s.arena(f.cam);
		ID3D11RenderTargetView* was = nullptr;
		if (!p.draw(s.ctx, *prog, f)) return printf("not drawn at %.2f: %s\n", times[i], p.takeLog().c_str()), 1;
		s.ctx->OMGetRenderTargets(1, &was, nullptr);
		if (was != s.picT) printf("the context is not as it was\n");
		if (was) was->Release();
		char n[64];
		snprintf(n, sizeof n, film ? "/f%03zu.bmp" : "/s%02zu.bmp", i);
		bmp(dir + n, s.read(), W, H);
	}
	printf("%zu pictures\n", times.size());
	return 0;
}
