// The graphics card's side of depth.h.
#include "depth.h"

#include <algorithm>
#include <atomic>
#include <iterator>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <utility>

#include <windows.h>
#include <d3d11.h>
#include <d3dcommon.h>

#include "hook_order.h"

namespace rlcc {
namespace depth {

namespace {

const char kShader[] = R"(
Texture2D<float> depthNow : register(t1);
// plane: the floor (1 / distance over the screen) and the camera's height over it; scale: how a depth is read,
// and from which height on something stands there; size: the picture's pixels -> the depth's, and how many it has
cbuffer Numbers : register(b0) { float4 plane; float4 scale; float4 size; };
struct In { float4 pos : SV_POSITION; float4 col : COLOR0; float2 uv : TEXCOORD0; };
float covered(float2 p) {
  int2 at = clamp(int2(p * size.xy), int2(0, 0), int2(size.zw) - 1);
  float iz = (depthNow.Load(int3(at, 0)) - scale.x) / scale.y;
  float high = iz <= 1e-9 ? -1e6 : plane.w * (1 - (plane.x * p.x + plane.y * p.y + plane.z) / iz);
  return smoothstep(scale.z, scale.w, high);
}
float4 main(In i) : SV_Target {
  float2 p = i.pos.xy;
  float c = covered(p) * 2 + covered(p + float2(-.7, -.7)) + covered(p + float2(.7, -.7)) + covered(p + float2(-.7, .7)) + covered(p + float2(.7, .7));
  float a = i.col.a * (1 - c / 6);
  if (a <= .002) discard;
  return float4(i.col.rgb, a);
}
)";
struct Numbers {
	float plane[4], scale[4], size[4];
};
// something counts from here on, fully from there: the tyres show down to where they touch the platform
constexpr float kFrom = .3f, kFull = 1.1f;

template <class T>
void drop1(void*& p) {
	if (p) static_cast<T*>(p)->Release();
	p = nullptr;
}

// ---- the game's drawing, looked at: which depth it draws with, and a copy of it each time the game turns away from it.
// All of this runs on the thread that draws.

constexpr int kSlots = Flat::kMost;
struct Look {
	std::vector<std::pair<ID3D11Texture2D*, int>> seen;  // while searching: every depth and how often
	bool search = false;
	ID3D11Texture2D* tex = nullptr;                      // the arena's depth (not ours to release)
	ID3D11Texture2D* copy[kSlots] = {};
	ID3D11ShaderResourceView* view[kSlots] = {};
	bool fresh[kSlots] = {};                             // of this picture
	int turn = 0;                                        // how often it has turned away in this picture
	int from = 0, to = kSlots - 1;                       // these turns are copied, the first of them into the first copy
	bool bound = false;
	float shape = 0;
	Part part;
	bool partKnown = false;
	void* screen = nullptr;                              // the texture the screen shows (only compared)
	Mask* asks = nullptr;                                // whole(): it is told once a picture, before the HUD
	void (*before)(void*) = nullptr;
	bool asked = false;
} g;
/** a copy of what is in it now */
void keep(ID3D11DeviceContext* c, int i) {
	if (!g.copy[i]) {
		ID3D11Device* dev = nullptr;
		c->GetDevice(&dev);
		copyLike(dev, g.tex, &g.copy[i], &g.view[i]);
		dev->Release();
	}
	if (g.copy[i]) c->CopyResource(g.copy[i], g.tex), g.fresh[i] = true;
}
void dropCopy(int i) {
	if (g.view[i]) g.view[i]->Release();
	if (g.copy[i]) g.copy[i]->Release();
	g.view[i] = nullptr, g.copy[i] = nullptr, g.fresh[i] = false;
}
constexpr int kSetTargets = 33;  // ID3D11DeviceContext::OMSetRenderTargets
using SetTargets = void(STDMETHODCALLTYPE*)(ID3D11DeviceContext*, UINT, ID3D11RenderTargetView* const*, ID3D11DepthStencilView*);
// the runtime can hand the context another table of functions: every one ours stood in is remembered with what was
// there, so none keeps a way into this DLL once it is gone (as in pictures_game.cpp)
struct Table {
	void** at = nullptr;
	std::atomic<SetTargets> was{nullptr};
};
int g_ran = 0, g_deep = 0;           // calls since the last look; inside our own call (the drawing thread's)
SetTargets g_ownSets = nullptr;     // the runtime's own, for a call that came back to us
Table g_tables[8];
std::atomic<int> g_tableCount{0};
const Table* tableOf(void** table) {
	const int n = g_tableCount.load(std::memory_order_acquire);
	for (int i = 0; i < n; i++)
		if (g_tables[i].at == table) return &g_tables[i];
	return n ? &g_tables[0] : nullptr;
}

void STDMETHODCALLTYPE onSetTargets(ID3D11DeviceContext* c, UINT n, ID3D11RenderTargetView* const* rt, ID3D11DepthStencilView* ds) {
	if (g_deep > 0) {  // never round in a circle
		if (g_ownSets) g_ownSets(c, n, rt, ds);
		return;
	}
	g_ran++;
	ID3D11Texture2D* t = nullptr;
	if (ds) {
		ID3D11Resource* r = nullptr;
		ds->GetResource(&r);
		if (r) {
			r->QueryInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(&t));
			r->Release();
		}
	}
	if (t && g.search) {
		auto it = std::find_if(g.seen.begin(), g.seen.end(), [t](const std::pair<ID3D11Texture2D*, int>& s) { return s.first == t; });
		if (it != g.seen.end()) it->second++;
		else t->AddRef(), g.seen.push_back({t, 1});  // kept until the picture is over
	}
	const bool ours = t && t == g.tex;
	// (what we draw ourselves in the middle of the picture, a moving decal, say, is no turn of the game's)
	const bool left = g.tex && g.bound && !ours && !hook::Aside::on(c);
	if (left) {
		// how much of its texture the game draws into (it can draw smaller and enlarge it afterwards)
		UINT n1 = 1;
		D3D11_VIEWPORT vp{};
		c->RSGetViewports(&n1, &vp);
		D3D11_TEXTURE2D_DESC d;
		g.tex->GetDesc(&d);
		if (n1) g.partKnown = partOf(vp.TopLeftX, vp.TopLeftY, vp.Width, vp.Height, static_cast<float>(d.Width), static_cast<float>(d.Height), g.shape, &g.part) || g.partKnown;
	}
	const Table* table = tableOf(*reinterpret_cast<void***>(c));
	const SetTargets was = table ? table->was.load() : nullptr;
	// the HUD is drawn into the finished picture, with the arena's depth texture for its masks: here it begins
	if (g.before && was && ours && !g.asked && g.turn > 0 && n && rt && rt[0] && !hook::Aside::on(c)) {
		ID3D11Resource* r = nullptr;
		rt[0]->GetResource(&r);
		if (r == g.screen) {
			g.asked = true;
			const hook::Aside aside(c);
			g_deep++, was(c, 1, rt, nullptr), g_deep--;
			g.asks->flattenNow();
			g.before(c);
		}
		if (r) r->Release();
	}
	if (was) g_deep++, was(c, n, rt, ds), g_deep--;
	if (left) {
		if (g.turn >= g.from && g.turn <= g.to && g.turn - g.from < kSlots) keep(c, g.turn - g.from);
		g.turn++;
	}
	g.bound = ours;
	if (t) t->Release();
}
bool setEntry(void** table, int at, void* to) {
	DWORD old = 0;
	if (!VirtualProtect(&table[at], sizeof(void*), PAGE_READWRITE, &old)) return false;
	InterlockedExchangePointer(&table[at], to);
	VirtualProtect(&table[at], sizeof(void*), old, &old);
	return true;
}
/** the graphics card's driver may write its own functions again: then ours goes in once more */
bool look(ID3D11DeviceContext* c) {
	void** table = *reinterpret_cast<void***>(c);
	const int n = g_tableCount.load();
	int i = 0;
	while (i < n && g_tables[i].at != table) i++;
	const bool ran = g_ran > 0;
	g_ran = 0;
	if (!hook::needed(table[kSetTargets], reinterpret_cast<void*>(&onSetTargets), i < n, ran)) return true;
	if (i == static_cast<int>(std::size(g_tables))) return false;
	g_tables[i].was = reinterpret_cast<SetTargets>(table[kSetTargets]);
	if (hook::runtimes(table[kSetTargets])) g_ownSets = reinterpret_cast<SetTargets>(table[kSetTargets]);
	if (i == n) g_tables[i].at = table, g_tableCount.store(n + 1, std::memory_order_release);
	return setEntry(table, kSetTargets, reinterpret_cast<void*>(&onSetTargets));
}
void lookAway() {
	const int n = g_tableCount.load();
	for (int i = 0; i < n; i++) {
		void** t = g_tables[i].at;
		if (t[kSetTargets] != reinterpret_cast<void*>(&onSetTargets) && !hook::runtimes(t[kSetTargets])) hook::pin(reinterpret_cast<void*>(&onSetTargets));
		if (t[kSetTargets] == reinterpret_cast<void*>(&onSetTargets)) setEntry(t, kSetTargets, reinterpret_cast<void*>(g_tables[i].was.load()));
	}
}
void forgetSeen() {
	for (auto& s : g.seen) s.first->Release();
	g.seen.clear();
	g.search = false;
}

}  // namespace

bool Mask::shader() {
	if (ps_ && cb_) return true;
	if (noShader_) return false;
	noShader_ = true;  // one try
	// part of Windows since 8.1
	HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
	using Compile = HRESULT(WINAPI*)(LPCVOID, SIZE_T, LPCSTR, const D3D_SHADER_MACRO*, ID3DInclude*, LPCSTR, LPCSTR, UINT, UINT, ID3DBlob**, ID3DBlob**);
	auto compile = lib ? reinterpret_cast<Compile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
	auto* dev = static_cast<ID3D11Device*>(dev_);
	ID3DBlob *code = nullptr, *err = nullptr;
	if (compile && SUCCEEDED(compile(kShader, sizeof kShader - 1, nullptr, nullptr, nullptr, "main", "ps_4_0", 0, 0, &code, &err)) && code) {
		ID3D11PixelShader* ps = nullptr;
		if (SUCCEEDED(dev->CreatePixelShader(code->GetBufferPointer(), code->GetBufferSize(), nullptr, &ps))) ps_ = ps;
	} else {
		log_ += "depth: the shader does not compile" + (err ? ": " + std::string(static_cast<const char*>(err->GetBufferPointer())) : std::string()) + "\n";
	}
	if (code) code->Release();
	if (err) err->Release();
	D3D11_BUFFER_DESC d{};
	d.ByteWidth = sizeof(Numbers), d.Usage = D3D11_USAGE_DEFAULT, d.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
	ID3D11Buffer* cb = nullptr;
	if (ps_ && SUCCEEDED(dev->CreateBuffer(&d, nullptr, &cb))) cb_ = cb;
	return ps_ && cb_;
}

/** the first call searches the next picture, the second one takes what was seen */
void Mask::find() {
	const int64_t now = static_cast<int64_t>(GetTickCount64());
	if (!looking_) {
		if (now < nextFind_) return;
		forgetSeen();
		g.search = looking_ = true;
		nextFind_ = now + 2000;
		return;
	}
	looking_ = false;
	ID3D11Texture2D* best = nullptr;
	int most = 0;
	D3D11_TEXTURE2D_DESC is{};
	for (auto& s : g.seen) {
		D3D11_TEXTURE2D_DESC d;
		s.first->GetDesc(&d);
		// as big as the screen (or as the game draws it, in the same shape), in a form we can read
		const float sx = d.Width / w_, sy = d.Height / h_;
		int copy = 0, view = 0;
		if (sx < .45f || std::fabs(sx - sy) > .03f || d.ArraySize != 1 || d.MipLevels != 1 || !formats(static_cast<int>(d.Format), &copy, &view)) continue;
		if (s.second > most) most = s.second, best = s.first, is = d;
	}
	char b[160];
	std::snprintf(b, sizeof b, "depth: %zu seen, %s %ux%u format %d, %u samples\n", g.seen.size(), best ? "taken" : "none fits", is.Width, is.Height, static_cast<int>(is.Format), is.SampleDesc.Count);
	if (!said_ || !best) log_ += b;
	said_ = true;
	if (best) {
		drop();
		best->AddRef();
		tex_ = best, g.tex = best;
		g.shape = w_ / h_;
		learn();
	}
	forgetSeen();
}

/** looked at anew: how is a depth read? */
void Mask::learn() {
	g.from = 0, g.to = kSlots - 1, found_ = false, bad_ = 0, nextCheck_ = 0;
	for (bool& f : g.fresh) f = false;
	back_.drop();
	askedFloor_ = Floor{};
}

/**
 * This picture's copies on each other: the nearest of each pixel. No single one is always the right one: the first has the
 * car without its wheels, the last is emptied or has the car once more, and how many there are changes from one picture to
 * the next (measured 2027-01-01; one turn chosen for good cut the wheels off as soon as the count moved).
 */
bool Mask::layAll() {
	ID3D11ShaderResourceView* v[kSlots] = {};
	int n = 0;
	for (int i = 0; i < kSlots; i++)
		if (g.fresh[i] && g.view[i] && (g.turn < 3 || g.from + i < g.turn - 1)) v[n++] = g.view[i];
	if (!n || !g.tex) return false;
	const Part part = g.partKnown ? g.part : Part{};
	D3D11_TEXTURE2D_DESC d;
	g.tex->GetDesc(&d);
	return plain_.make(static_cast<ID3D11Device*>(dev_), static_cast<int>(d.Width * part.w + .5f), static_cast<int>(d.Height * part.h + .5f)) && flat_.lay(static_cast<ID3D11DeviceContext*>(ctx_), v, n, part, plain_);
}

/** this picture's depth, as the shader and the check read it. False: the game drew nothing into it */
bool Mask::gather() {
	auto* ctx = static_cast<ID3D11DeviceContext*>(ctx_);
	const int64_t now = static_cast<int64_t>(GetTickCount64());
	const bool any = layAll();
	if (any && !back_.waiting() && now >= nextCheck_) {
		if (few_.make(static_cast<ID3D11Device*>(dev_), 96, 54) && flat_.lay(ctx, &plain_.view, 1, Part{}, few_)) back_.ask(ctx, few_);
		askedFloor_ = Floor{};
	}
	log_ += flat_.takeLog();
	for (bool& f : g.fresh) f = false;
	// the next picture: three turns before the last one are enough, also when it has one or two fewer
	if (g.turn > 4) g.from = g.turn - 4, g.to = g.turn - 2;
	else g.from = 0, g.to = kSlots - 1;
	g.turn = 0;
	return any;
}

/** holds a handful of it against where the floor and the car must be */
void Mask::check(const Floor& floor, const std::vector<Spot>& car) {
	if (!back_.waiting()) return;
	if (!askedFloor_.ok) return void((askedFloor_ = floor, askedCar_ = car));  // of the picture it was asked in
	std::vector<float> d;
	const int got = back_.fetch(static_cast<ID3D11DeviceContext*>(ctx_), false, &d);
	if (!got) return;
	float f = -1.f, c = -1.f;
	Scale scale;
	if (got > 0) {
		std::vector<Sample> s, body;
		for (int j = 0; j < few_.h; j++)
			for (int i = 0; i < few_.w; i++) {
				const float x = (i + .5f) / few_.w * w_, y = (j + .5f) / few_.h * h_, inv = invAt(askedFloor_, x, y);
				const Sample a{inv, d[static_cast<size_t>(j) * few_.w + i]};
				if (inv >= 1.f / 6000.f) s.push_back(a);  // else above the horizon, or too far away to say
				if (inside(askedCar_, x, y, h_ * .008f)) body.push_back(a);
			}
		scale = fit(s, askedFloor_.eye);
		if (scale.ok) f = scale.share, c = standing(scale, body, askedFloor_.eye);
	}
	askedFloor_ = Floor{};
	const int64_t now = static_cast<int64_t>(GetTickCount64());
	// the floor alone is not enough: without the car in it the platform would lie over the car
	const bool good = f > 0 && !(c >= 0 && c < .5f);
	char b[200];
	if (good) {
		if (!found_) {
			std::snprintf(b, sizeof b, "depth: read (floor %.0f%%, car %.0f%%), far %.5f near %.3f, part %.2f\n", f * 100.f, c * 100.f, scale.zFar, scale.zNear, g.partKnown ? g.part.w : 1.f);
			if (lostTimes_ < 5) log_ += b;
		}
		found_ = true, scale_ = scale, bad_ = 0, nextCheck_ = now + 1200;
	} else if (found_) {
		if (++bad_ <= 3) return void(nextCheck_ = now + 100);
		std::snprintf(b, sizeof b, "depth: does not fit any more (floor %.0f%%, car %.0f%%), looking again\n", f * 100.f, c * 100.f);
		if (lostTimes_++ < 5) log_ += b;
		learn(), since_ = now;
	} else {
		nextCheck_ = now + 80;
		if (now - since_ <= 6000) return;
		std::snprintf(b, sizeof b, "depth: nothing fits (floor %.0f%%, car %.0f%%)\n", f * 100.f, c * 100.f);
		if (lostTimes_ < 5) log_ += b;
		lost();  // another texture may be the one by now
	}
}

/** nothing fits: all of it again, a little later */
void Mask::lost() {
	drop();
	nextFind_ = static_cast<int64_t>(GetTickCount64()) + std::min(30000, 500 * ++lostTimes_);
}

/** the graphics card and the screen's size as they are now */
bool Mask::device(void* anyTexture, float w, float h) {
	if (closed_ || !anyTexture || w < 64 || h < 64) return false;
	ID3D11Device* dev = nullptr;
	static_cast<ID3D11ShaderResourceView*>(anyTexture)->GetDevice(&dev);
	if (!dev) return false;
	if (dev != dev_) {
		release();
		dev_ = dev;  // keeps the reference
		ID3D11DeviceContext* c = nullptr;
		dev->GetImmediateContext(&c);
		ctx_ = c;
	} else {
		dev->Release();
	}
	if (w != w_ || h != h_) {
		drop();
		w_ = w, h_ = h, nextFind_ = 0;
	}
	return ctx_ != nullptr;
}

void Mask::flatten() {
	flatOk_ = layAll();
	log_ += flat_.takeLog();
}

bool Mask::whole(void* anyTexture, float w, float h, void* screen, void (*before)(void*)) {
	if (!device(anyTexture, w, h) || !look(static_cast<ID3D11DeviceContext*>(ctx_))) return false;
	if (!whole_) learn(), whole_ = true, nextFind_ = 0;
	// the HUD never came: who draws over it all still gets the depth
	if (tex_ && !g.asked) flatten();
	if (tex_ && g.turn) empty_ = 0;
	else if (tex_ && ++empty_ > 90) return lost(), false;
	for (bool& f : g.fresh) f = false;
	g.turn = 0, g.asked = false, g.screen = screen, g.before = before, g.asks = this;  // the next picture begins
	if (looking_ || !tex_) find();
	return tex_ != nullptr;
}
bool Mask::asked() const { return g.asked; }

bool Mask::ready(void* anyTexture, float w, float h, const Floor& floor, const std::vector<Spot>& car) {
	if (!device(anyTexture, w, h) || !shader()) return false;
	if (whole_) whole_ = flatOk_ = false, g.before = nullptr, learn(), since_ = 0;  // (the time it may take counts from now)
	if (!look(static_cast<ID3D11DeviceContext*>(ctx_))) return false;
	if (looking_ || !tex_) find();
	if (!since_) since_ = static_cast<int64_t>(GetTickCount64());
	if (!tex_) return false;
	if (gather()) empty_ = 0;
	else if (++empty_ > 90) return lost(), false;  // not drawn into any more
	if (!floor.ok) return false;
	check(floor, car);
	if (!found_ || !plain_.view) return false;
	const Scale& k = scale_;
	Numbers n{{floor.a, floor.b, floor.c, floor.eye}, {k.zFar, k.zNear, kFrom, kFull}, {plain_.w / w_, plain_.h / h_, static_cast<float>(plain_.w), static_cast<float>(plain_.h)}};
	static_cast<ID3D11DeviceContext*>(ctx_)->UpdateSubresource(static_cast<ID3D11Buffer*>(cb_), 0, nullptr, &n, 0, 0);
	return true;
}

void Mask::bind() {
	auto* ctx = static_cast<ID3D11DeviceContext*>(ctx_);
	if (!ctx || !plain_.view || oldPs_) return;
	ID3D11PixelShader* ps = nullptr;
	ID3D11ShaderResourceView* v = nullptr;
	ID3D11Buffer* b = nullptr;
	ctx->PSGetShader(&ps, nullptr, nullptr);
	ctx->PSGetShaderResources(1, 1, &v);
	ctx->PSGetConstantBuffers(0, 1, &b);
	oldPs_ = ps, oldSrv_ = v, oldCb_ = b;
	auto* mine = plain_.view;
	auto* cb = static_cast<ID3D11Buffer*>(cb_);
	ctx->PSSetShader(static_cast<ID3D11PixelShader*>(ps_), nullptr, 0);
	ctx->PSSetShaderResources(1, 1, &mine);
	ctx->PSSetConstantBuffers(0, 1, &cb);
}

void Mask::unbind() {
	auto* ctx = static_cast<ID3D11DeviceContext*>(ctx_);
	if (!ctx || !oldPs_) return;
	auto* ps = static_cast<ID3D11PixelShader*>(oldPs_);
	auto* v = static_cast<ID3D11ShaderResourceView*>(oldSrv_);
	auto* b = static_cast<ID3D11Buffer*>(oldCb_);
	ctx->PSSetShader(ps, nullptr, 0);
	ctx->PSSetShaderResources(1, 1, &v);
	ctx->PSSetConstantBuffers(0, 1, &b);
	drop1<ID3D11PixelShader>(oldPs_);
	drop1<ID3D11ShaderResourceView>(oldSrv_);
	drop1<ID3D11Buffer>(oldCb_);
}

std::string Mask::takeLog() {
	std::string out;
	out.swap(log_);
	while (!out.empty() && out.back() == '\n') out.pop_back();
	return out;
}

void Mask::drop() {
	g.tex = nullptr;
	g.bound = g.partKnown = false, g.turn = g.from = 0, g.to = kSlots - 1;
	back_.drop();
	for (int i = 0; i < kSlots; i++) dropCopy(i);
	plain_.drop(), few_.drop();
	drop1<ID3D11Texture2D>(tex_);
	found_ = false;
	askedFloor_ = Floor{};
	empty_ = bad_ = 0, since_ = 0, flatOk_ = false;
}

void Mask::release() {
	if (!dev_) return;
	lookAway();
	Sleep(60);  // a call that is on its way through ours
	forgetSeen();
	looking_ = false;
	drop();
	g.before = nullptr, g.asks = nullptr, whole_ = false;
	flat_.release();
	drop1<ID3D11PixelShader>(ps_);
	drop1<ID3D11Buffer>(cb_);
	drop1<ID3D11DeviceContext>(ctx_);
	drop1<ID3D11Device>(dev_);
	noShader_ = said_ = false;
	nextFind_ = 0, lostTimes_ = 0;
}

}  // namespace depth
}  // namespace rlcc
