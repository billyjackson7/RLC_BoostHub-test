// The graphics card's side of goalfx.h. One picture of the show is: what is on the screen, copied; the hole or the
// fire, marched through at half the size; sparks, embers, lightning and the name; what shines, spread out; all of it
// put together, with the light the arena's floor and walls get from it. Nothing here runs without a show.
#include "goalfx.h"

#include <algorithm>
#include <array>
#include <cmath>
#include <cstring>
#include <thread>

#include <windows.h>
#include <d3d11.h>
#include <d3dcommon.h>

#include "goalfx_kept.h"
#include "goalfx_shader.inl"
#include "goalfx_ranks.inl"

namespace rlcc {
namespace goalfx {

namespace {

constexpr int kShines = 5;  // how often what shines is halved
constexpr UINT kSparkCount[2] = {2600, 7000}, kEmberCount[2] = {2600, 6500}, kBolts = 9 * 18, kLayers = 14;
constexpr UINT kSteps[2] = {44, 72};

template <class I>
void drop(I*& p) {
	if (p) p->Release();
	p = nullptr;
}

struct Numbers {
	float eye[4], fwd[4], rgt[4], upv[4], cen[4], scr[4], dep[4], hot[4], mid[4], deep[4], tc[4], tr[4], tu[4], ph[4], ex[4], car[12][4];
};

using Compile = HRESULT(WINAPI*)(LPCVOID, SIZE_T, LPCSTR, const D3D_SHADER_MACRO*, ID3DInclude*, LPCSTR, LPCSTR, UINT, UINT, ID3DBlob**, ID3DBlob**);

float smooth(float a, float b, float x) {
	x = std::max(0.f, std::min(1.f, (x - a) / (b - a)));
	return x * x * (3.f - 2.f * x);
}
V3 norm(V3 a) {
	const float l = std::sqrt(dot(a, a));
	return l > 1e-6f ? a * (1.f / l) : V3{0, 0, 1};
}

/** noise that repeats without a seam, three layers of it, stretched to 0..1 */
std::vector<uint8_t> noise(int side) {
	std::vector<float> out(static_cast<size_t>(side) * side * side, 0.f);
	uint32_t s = 0x51F15EEDu;
	const auto next = [&s] { s ^= s << 13, s ^= s >> 17, s ^= s << 5; return static_cast<float>(s >> 8) / 16777216.f; };
	float part = 1.f;
	for (int cells : {6, 13, 27}) {
		std::vector<float> v(static_cast<size_t>(cells) * cells * cells);
		for (float& x : v) x = next();
		std::vector<std::array<int, 2>> at(side);
		std::vector<float> w(side);
		for (int i = 0; i < side; i++) {
			const float x = static_cast<float>(i) * cells / side;
			const int k = static_cast<int>(x);
			const float f = x - k;
			at[i] = {k % cells, (k + 1) % cells}, w[i] = f * f * (3.f - 2.f * f);
		}
		size_t o = 0;
		const auto V = [&](int x, int y, int z) { return v[(static_cast<size_t>(z) * cells + y) * cells + x]; };
		const auto mix = [](float a, float b, float t) { return a + (b - a) * t; };
		for (int z = 0; z < side; z++)
			for (int y = 0; y < side; y++)
				for (int x = 0; x < side; x++, o++) {
					const auto X = at[x], Y = at[y], Z = at[z];
					const auto row = [&](int yy, int zz) { return mix(V(X[0], yy, zz), V(X[1], yy, zz), w[x]); };
					out[o] += part * mix(mix(row(Y[0], Z[0]), row(Y[1], Z[0]), w[y]), mix(row(Y[0], Z[1]), row(Y[1], Z[1]), w[y]), w[z]);
				}
		part *= .5f;
	}
	const auto [lo, hi] = std::minmax_element(out.begin(), out.end());
	const float a = *lo, b = 255.f / std::max(1e-6f, *hi - a);
	std::vector<uint8_t> px(out.size());
	for (size_t i = 0; i < out.size(); i++) px[i] = static_cast<uint8_t>((out[i] - a) * b);
	return px;
}

#include "goalfx_models.inl"

struct Surface {
	ID3D11Texture2D* t = nullptr;
	ID3D11RenderTargetView* rt = nullptr;
	ID3D11ShaderResourceView* sr = nullptr;
	UINT w = 0, h = 0;
	void free() { drop(sr), drop(rt), drop(t); }
	bool make(ID3D11Device* d, UINT W, UINT H, DXGI_FORMAT f, bool target = true) {
		free();
		w = std::max(1u, W), h = std::max(1u, H);
		D3D11_TEXTURE2D_DESC m{};
		m.Width = w, m.Height = h, m.MipLevels = m.ArraySize = 1, m.Format = f, m.SampleDesc.Count = 1, m.Usage = D3D11_USAGE_DEFAULT;
		m.BindFlags = D3D11_BIND_SHADER_RESOURCE | (target ? D3D11_BIND_RENDER_TARGET : 0);
		return SUCCEEDED(d->CreateTexture2D(&m, nullptr, &t)) && SUCCEEDED(d->CreateShaderResourceView(t, nullptr, &sr)) && (!target || SUCCEEDED(d->CreateRenderTargetView(t, nullptr, &rt)));
	}
};

DXGI_FORMAT plain(DXGI_FORMAT f) {
	switch (f) {
	case DXGI_FORMAT_B8G8R8A8_TYPELESS:
	case DXGI_FORMAT_B8G8R8A8_UNORM_SRGB: return DXGI_FORMAT_B8G8R8A8_UNORM;
	case DXGI_FORMAT_R8G8B8A8_TYPELESS:
	case DXGI_FORMAT_R8G8B8A8_UNORM_SRGB: return DXGI_FORMAT_R8G8B8A8_UNORM;
	case DXGI_FORMAT_R10G10B10A2_TYPELESS: return DXGI_FORMAT_R10G10B10A2_UNORM;
	default: return f;
	}
}

}  // namespace

void contextOf(ID3D11ShaderResourceView* v, ID3D11DeviceContext** ctx) {
	ID3D11Device* d = nullptr;
	v->GetDevice(&d);
	if (d) d->GetImmediateContext(ctx), d->Release();
}
void letGo(ID3D11DeviceContext* ctx) { ctx->Release(); }
void* targetOf(ID3D11DeviceContext* ctx) {
	ID3D11RenderTargetView* v = nullptr;
	ID3D11Resource* r = nullptr;
	ctx->OMGetRenderTargets(1, &v, nullptr);
	if (v) v->GetResource(&r), v->Release();
	if (r) r->Release();
	return r;
}

Camera camera(V3 eye, float pitch, float yaw, float roll, float fov, float width, float height) {
	Camera c;
	const float sp = std::sin(pitch), cp = std::cos(pitch), sy = std::sin(yaw), cy = std::cos(yaw), sr = std::sin(roll), cr = std::cos(roll);
	c.eye = eye;
	c.fwd = {cp * cy, cp * sy, sp};
	const V3 r{-sy, cy, 0}, u{-sp * cy, -sp * sy, cp};
	c.right = r * cr - u * sr;
	c.up = u * cr + r * sr;
	c.tanH = std::tan(std::max(.2f, std::min(2.9f, fov)) * .5f);
	c.tanV = c.tanH * height / std::max(1.f, width);
	return c;
}

V3 centre(V3 b) {
	const float side = b.y < 0 ? -1.f : 1.f;
	return {std::max(-620.f, std::min(620.f, b.x)), side * 4930.f, std::max(330.f, std::min(470.f, b.z))};
}

Place place(const Camera& c, V3 at, float aspect) {
	V3 to = at - c.eye;
	to.z = 0;
	const float away = std::sqrt(dot(to, to));
	const V3 f = away > 1.f ? to * (1.f / away) : V3{c.fwd.x, c.fwd.y, 0};
	Place p;
	// not seen from the side: at most 40 degrees off the way out of the goal
	V3 out{0, at.y < 0 ? -1.f : 1.f, 0};
	const float cross = out.x * f.y - out.y * f.x, dots = out.x * f.x + out.y * f.y;
	const float turn = std::max(-.7f, std::min(.7f, std::atan2(cross, dots)));
	const V3 g{out.x * std::cos(turn) - out.y * std::sin(turn), out.x * std::sin(turn) + out.y * std::cos(turn), 0};
	float half = std::max(600.f, std::min(3000.f, away * c.tanH * .52f)), high = half / std::max(1.f, aspect);
	const float most = std::max(150.f, std::min(760.f, away * c.tanV * .31f));
	if (high > most) half *= most / high, high = most;
	p.right = V3{-g.y, g.x, 0} * half;
	p.up = {0, 0, high};
	p.at = at - g * 420.f;
	// above the middle of the picture, over the line of the game's that says who scored
	const float d = std::max(300.f, dot(p.at - c.eye, V3{g.x, g.y, 0}));
	const float level = std::sqrt(std::max(.05f, 1.f - c.fwd.z * c.fwd.z));
	p.at.z = std::max(620.f + high, std::min(1750.f, c.eye.z + d * (c.fwd.z / level + c.tanV * .60f)));
	return p;
}
Place follow(const Place& was, const Place& now, float dt) {
	const float k = 1.f - std::exp(-5.f * std::max(0.f, std::min(.2f, dt)));
	const auto mix = [k](V3 a, V3 b) { return a + (b - a) * k; };
	return {mix(was.at, now.at), mix(was.right, now.right), mix(was.up, now.up)};
}

Letters letters(const std::wstring& name, int second) {
	Letters l;
	if (name.empty()) return l;
	const int H = 256;
	HDC dc = CreateCompatibleDC(nullptr);
	if (!dc) return l;
	HFONT font = CreateFontW(-190, 0, 0, 0, FW_BLACK, TRUE, FALSE, FALSE, DEFAULT_CHARSET, OUT_TT_PRECIS, CLIP_DEFAULT_PRECIS, ANTIALIASED_QUALITY, DEFAULT_PITCH, L"Bahnschrift SemiBold Condensed");
	HGDIOBJ oldFont = SelectObject(dc, font);
	SetTextCharacterExtra(dc, 8);
	SIZE s{};
	GetTextExtentPoint32W(dc, name.c_str(), static_cast<int>(name.size()), &s);
	if (second > 0 && second < static_cast<int>(name.size())) {
		SIZE a{};
		GetTextExtentPoint32W(dc, name.c_str(), second, &a);
		l.split = static_cast<float>(a.cx + 40) / static_cast<float>(std::max(64, std::min(4096, static_cast<int>(s.cx) + 90)));
	}
	const int W = std::max(64, std::min(4096, static_cast<int>(s.cx) + 90));
	BITMAPINFO bi{};
	bi.bmiHeader.biSize = sizeof bi.bmiHeader, bi.bmiHeader.biWidth = W, bi.bmiHeader.biHeight = -H, bi.bmiHeader.biPlanes = 1, bi.bmiHeader.biBitCount = 32;
	void* bits = nullptr;
	HBITMAP bmp = CreateDIBSection(dc, &bi, DIB_RGB_COLORS, &bits, nullptr, 0);
	if (bmp && bits) {
		HGDIOBJ old = SelectObject(dc, bmp);
		SetBkMode(dc, TRANSPARENT), SetTextColor(dc, RGB(255, 255, 255));
		TextOutW(dc, 40, (H - s.cy) / 2, name.c_str(), static_cast<int>(name.size()));
		GdiFlush();
		l.w = static_cast<uint32_t>(W), l.h = static_cast<uint32_t>(H);
		l.cover.resize(static_cast<size_t>(W) * H);
		const auto* px = static_cast<const uint8_t*>(bits);
		std::vector<uint32_t> in;
		for (size_t i = 0; i < l.cover.size(); i++) {
			l.cover[i] = px[i * 4 + 1];
			if (l.cover[i] > 150) in.push_back(static_cast<uint32_t>(i));
		}
		uint32_t r = 0x9E3779B9u;
		for (int k = 0; k < 4096 && !in.empty(); k++) {
			r ^= r << 13, r ^= r >> 17, r ^= r << 5;
			const uint32_t i = in[r % in.size()];
			l.points.push_back((static_cast<float>(i % l.w) + .5f) / l.w * 2.f - 1.f);
			l.points.push_back(1.f - (static_cast<float>(i / l.w) + .5f) / l.h * 2.f);
		}
		SelectObject(dc, old);
	}
	if (bmp) DeleteObject(bmp);
	SelectObject(dc, oldFont);
	DeleteObject(font), DeleteDC(dc);
	return l;
}

// ---- the shaders

enum Shader { FullVS, MarchPS, SparkVS, EmberVS, BoltVS, ModelVS, ModelPS, SparkPS, NameVS, NamePS, FirstPS, DownPS, UpPS, EndPS, Shaders };
struct Program {
	int show = 0, rank = 0;
	std::vector<uint8_t> code[Shaders];
	std::string why;
};

bool hasShow(int show) { return show == 0 || show == 3 || show == 5 || show == 7 || show == 9 || show == 10; }

void wear(Frame* f, int rank) {
	// linear light: hot, mid, deep
	static const float kLook[8][9] = {
	    {1.f, .52f, .24f, .72f, .17f, .035f, .13f, .020f, .003f}, {.80f, .92f, 1.f, .30f, .40f, .52f, .035f, .05f, .075f},
	    {1.f, .74f, .22f, .95f, .42f, .012f, .17f, .055f, .001f}, {.50f, 1.f, .90f, .010f, .66f, .52f, .001f, .11f, .09f},
	    {.42f, .74f, 1.f, .012f, .16f, .98f, .001f, .016f, .17f},  {.82f, .52f, 1.f, .36f, .035f, .95f, .055f, .003f, .17f},
	    {1.f, .34f, .24f, .95f, .012f, .025f, .20f, .001f, .006f}, {1.f, 1.f, 1.f, .60f, .55f, .80f, .09f, .07f, .14f}};
	f->rank = std::max(0, std::min(7, rank));
	const float* c = kLook[f->rank];
	std::memcpy(f->hot, c, 12), std::memcpy(f->mid, c + 3, 12), std::memcpy(f->deep, c + 6, 12);
}
float novaAt(int show) { return show == 10 ? 1.05f : kNova; }

std::shared_ptr<const Program> program(int show, int rank) {
	auto p = std::make_shared<Program>();
	p->show = hasShow(show) ? show : 0, p->rank = std::max(0, std::min(7, rank));
	HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);  // part of Windows since 8.1
	const auto compile = lib ? reinterpret_cast<Compile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
	if (!compile) return p->why = "Windows' shader compiler is not here", p;
	const bool own = p->show == 0;
	const std::string common = "#define SHOW " + std::to_string(p->show) + "\n#define RK " + std::to_string(p->rank) + "\n" + kCommon, all_ = own ? common : common + kRankAll, march = all_ + (own ? kMarch : kRankMarch), sparks = common + kSparks + (own ? "" : std::string(kRankAll) + kRankSparks),
	                  end = common + "Texture2D<float> unused : register(t3);\n" + kEnd1 + (own ? std::string(kSpace) + kEnd2 : std::string(kRankAll) + kRankEnd),
	                  model = all_ + "Texture2D<float4> sceneT : register(t7);\n" + kRankModel;
	const struct { Shader s; const std::string& text; const char *fn, *kind; } all[] = {
	    {FullVS, common, "fullVS", "vs_5_0"}, {MarchPS, march, own ? "marchPS" : "rankMarchPS", "ps_5_0"}, {SparkVS, sparks, own ? "sparkVS" : "rankSparkVS", "vs_5_0"}, {EmberVS, sparks, "emberVS", "vs_5_0"},
	    {BoltVS, sparks, "boltVS", "vs_5_0"}, {ModelVS, own ? common : model, own ? "fullVS" : "modelVS", "vs_5_0"}, {ModelPS, own ? sparks : model, own ? "sparkPS" : "modelPS", "ps_5_0"}, {SparkPS, sparks, "sparkPS", "ps_5_0"}, {NameVS, sparks, "nameVS", "vs_5_0"}, {NamePS, sparks, "namePS", "ps_5_0"},
	    {FirstPS, end, "firstPS", "ps_5_0"}, {DownPS, end, "downPS", "ps_5_0"}, {UpPS, end, "upPS", "ps_5_0"}, {EndPS, end, own ? "endPS" : "rankEndPS", "ps_5_0"}};
	std::string why[Shaders];
	std::vector<std::thread> hands;  // side by side: the big ones take a second or two each
	for (const auto& a : all)
		hands.emplace_back([&p, &why, compile, a] {
			ID3DBlob *code = nullptr, *err = nullptr;
			if (SUCCEEDED(compile(a.text.data(), a.text.size(), "goalfx", nullptr, nullptr, a.fn, a.kind, 0, 0, &code, &err)) && code) {
				const auto* b = static_cast<const uint8_t*>(code->GetBufferPointer());
				p->code[a.s].assign(b, b + code->GetBufferSize());
			} else {
				why[a.s] = std::string(a.fn) + ": " + (err ? static_cast<const char*>(err->GetBufferPointer()) : "does not compile");
			}
			if (code) code->Release();
			if (err) err->Release();
		});
	for (std::thread& t : hands) t.join();
	for (const std::string& w : why)
		if (p->why.empty()) p->why = w;
	return p;
}
bool good(const Program& p, std::string* why) {
	if (why) *why = p.why;
	return p.why.empty();
}

// ---- drawing

struct Painter::Gpu {
	ID3D11Device* dev = nullptr;
	ID3D11DeviceContext* ctx = nullptr;
	ID3D11VertexShader* vs[Shaders] = {};
	ID3D11PixelShader* ps[Shaders] = {};
	ID3D11Buffer* cb = nullptr;
	ID3D11SamplerState *lin = nullptr, *rep = nullptr;
	ID3D11BlendState *over = nullptr, *add = nullptr;
	ID3D11RasterizerState* raster = nullptr;
	ID3D11DepthStencilState* noDepth = nullptr;
	ID3D11Texture3D* noiseT = nullptr;
	ID3D11ShaderResourceView* noiseV = nullptr;
	ID3D11Texture2D* nameT = nullptr;
	ID3D11ShaderResourceView *nameV = nullptr, *pointsV = nullptr;
	ID3D11Buffer* pointsB = nullptr;
	std::shared_ptr<const Letters> have;
	Surface scene, march, warp, glow, shine[kShines], back[kShines];
	UINT w = 0, h = 0, part = 0;
	DXGI_FORMAT format = DXGI_FORMAT_UNKNOWN;
	bool broken = false;
	int show = 0, rank = 0;
	ID3D11Buffer* meshB = nullptr;
	ID3D11ShaderResourceView* meshV = nullptr;
	UINT corners = 0;
	ID3D11Texture2D* deepT = nullptr;
	ID3D11DepthStencilView* deepV = nullptr;
	ID3D11DepthStencilState* solid = nullptr;
	struct Query {
		ID3D11Query *span = nullptr, *from = nullptr, *to = nullptr;
		bool asked = false;
	} q[6];
	int at = 0, n = 0;
	double sum = 0, worst = 0;

	void letGoName() { drop(nameV), drop(nameT), drop(pointsV), drop(pointsB), have.reset(); }
	void surfaces() {
		for (Surface* s : {&scene, &march, &warp, &glow}) s->free();
		for (auto& s : shine) s.free();
		for (auto& s : back) s.free();
		drop(deepV), drop(deepT);
		w = h = 0;
	}
	~Gpu() {
		surfaces(), letGoName();
		drop(meshV), drop(meshB), drop(solid);
		for (auto& x : q) drop(x.span), drop(x.from), drop(x.to);
		drop(noiseV), drop(noiseT), drop(noDepth), drop(raster), drop(add), drop(over), drop(rep), drop(lin), drop(cb);
		for (auto& x : vs) drop(x);
		for (auto& x : ps) drop(x);
		drop(ctx), drop(dev);
	}
	bool make(ID3D11DeviceContext* c, const Program& p) {
		c->AddRef(), ctx = c;
		c->GetDevice(&dev);
		bool ok = dev->GetFeatureLevel() >= D3D_FEATURE_LEVEL_11_0;
		for (int i = 0; i < Shaders && ok; i++) {
			const auto& b = p.code[i];
			const bool v = i == FullVS || i == SparkVS || i == EmberVS || i == BoltVS || i == ModelVS || i == NameVS;
			ok = SUCCEEDED(v ? dev->CreateVertexShader(b.data(), b.size(), nullptr, &vs[i]) : dev->CreatePixelShader(b.data(), b.size(), nullptr, &ps[i]));
		}
		D3D11_BUFFER_DESC bd{};
		bd.ByteWidth = sizeof(Numbers), bd.Usage = D3D11_USAGE_DEFAULT, bd.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
		ok = ok && SUCCEEDED(dev->CreateBuffer(&bd, nullptr, &cb));
		D3D11_SAMPLER_DESC sd{};
		sd.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR, sd.MaxLOD = D3D11_FLOAT32_MAX, sd.ComparisonFunc = D3D11_COMPARISON_NEVER;
		sd.AddressU = sd.AddressV = sd.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
		ok = ok && SUCCEEDED(dev->CreateSamplerState(&sd, &lin));
		sd.AddressU = sd.AddressV = sd.AddressW = D3D11_TEXTURE_ADDRESS_WRAP;
		ok = ok && SUCCEEDED(dev->CreateSamplerState(&sd, &rep));
		D3D11_BLEND_DESC b{};
		auto& r = b.RenderTarget[0];
		r.BlendEnable = TRUE, r.SrcBlend = r.SrcBlendAlpha = D3D11_BLEND_ONE, r.DestBlend = r.DestBlendAlpha = D3D11_BLEND_INV_SRC_ALPHA;
		r.BlendOp = r.BlendOpAlpha = D3D11_BLEND_OP_ADD, r.RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
		ok = ok && SUCCEEDED(dev->CreateBlendState(&b, &over));
		r.BlendEnable = FALSE;  // the smaller pictures and the last one: as they are
		ok = ok && SUCCEEDED(dev->CreateBlendState(&b, &add));
		D3D11_RASTERIZER_DESC rd{};
		rd.FillMode = D3D11_FILL_SOLID, rd.CullMode = D3D11_CULL_NONE, rd.DepthClipEnable = TRUE;
		ok = ok && SUCCEEDED(dev->CreateRasterizerState(&rd, &raster));
		D3D11_DEPTH_STENCIL_DESC dd{};
		ok = ok && SUCCEEDED(dev->CreateDepthStencilState(&dd, &noDepth));
		if (ok && p.show) {  // the models of this show, and what hides them from each other
			dd.DepthEnable = TRUE, dd.DepthWriteMask = D3D11_DEPTH_WRITE_MASK_ALL, dd.DepthFunc = D3D11_COMPARISON_LESS;
			const Mesh m = modelOf(p.show, p.rank);
			corners = static_cast<UINT>(m.at.size());
			D3D11_BUFFER_DESC x{};
			x.ByteWidth = corners * static_cast<UINT>(sizeof(Corner)), x.Usage = D3D11_USAGE_IMMUTABLE, x.BindFlags = D3D11_BIND_SHADER_RESOURCE, x.MiscFlags = D3D11_RESOURCE_MISC_BUFFER_STRUCTURED, x.StructureByteStride = sizeof(Corner);
			D3D11_SUBRESOURCE_DATA s{m.at.data(), 0, 0};
			ok = SUCCEEDED(dev->CreateDepthStencilState(&dd, &solid)) && SUCCEEDED(dev->CreateBuffer(&x, &s, &meshB)) && SUCCEEDED(dev->CreateShaderResourceView(meshB, nullptr, &meshV));
		}
		if (ok) {
			constexpr int side = 64;
			const auto px = noise(side);
			D3D11_TEXTURE3D_DESC t{};
			t.Width = t.Height = t.Depth = side, t.MipLevels = 1, t.Format = DXGI_FORMAT_R8_UNORM, t.Usage = D3D11_USAGE_IMMUTABLE, t.BindFlags = D3D11_BIND_SHADER_RESOURCE;
			D3D11_SUBRESOURCE_DATA s{px.data(), side, side * side};
			ok = SUCCEEDED(dev->CreateTexture3D(&t, &s, &noiseT)) && SUCCEEDED(dev->CreateShaderResourceView(noiseT, nullptr, &noiseV));
		}
		for (auto& x : q) {
			D3D11_QUERY_DESC a{D3D11_QUERY_TIMESTAMP_DISJOINT, 0}, t{D3D11_QUERY_TIMESTAMP, 0};
			dev->CreateQuery(&a, &x.span), dev->CreateQuery(&t, &x.from), dev->CreateQuery(&t, &x.to);
		}
		return ok;
	}
	bool size(UINT W, UINT H, DXGI_FORMAT f, UINT p) {
		if (W == w && H == h && f == format && p == part) return true;
		surfaces();
		bool ok = scene.make(dev, W, H, f, false) && glow.make(dev, W, H, DXGI_FORMAT_R16G16B16A16_FLOAT) && march.make(dev, W / p, H / p, DXGI_FORMAT_R16G16B16A16_FLOAT) &&
		          warp.make(dev, W / p, H / p, DXGI_FORMAT_R16G16_FLOAT);
		for (int i = 0; i < kShines && ok; i++) ok = shine[i].make(dev, W >> (i + 2), H >> (i + 2), DXGI_FORMAT_R11G11B10_FLOAT) && back[i].make(dev, W >> (i + 2), H >> (i + 2), DXGI_FORMAT_R11G11B10_FLOAT);
		if (ok && show) {
			D3D11_TEXTURE2D_DESC m{};
			m.Width = W, m.Height = H, m.MipLevels = m.ArraySize = 1, m.Format = DXGI_FORMAT_D32_FLOAT, m.SampleDesc.Count = 1, m.BindFlags = D3D11_BIND_DEPTH_STENCIL;
			ok = SUCCEEDED(dev->CreateTexture2D(&m, nullptr, &deepT)) && SUCCEEDED(dev->CreateDepthStencilView(deepT, nullptr, &deepV));
		}
		if (!ok) return surfaces(), false;
		w = W, h = H, format = f, part = p;
		return true;
	}
	void takeName(const std::shared_ptr<const Letters>& l) {
		if (l == have) return;
		letGoName();
		have = l;
		if (!l || l->cover.empty() || l->points.empty()) return;
		D3D11_TEXTURE2D_DESC t{};
		t.Width = l->w, t.Height = l->h, t.MipLevels = t.ArraySize = 1, t.Format = DXGI_FORMAT_R8_UNORM, t.SampleDesc.Count = 1, t.Usage = D3D11_USAGE_IMMUTABLE, t.BindFlags = D3D11_BIND_SHADER_RESOURCE;
		D3D11_SUBRESOURCE_DATA s{l->cover.data(), l->w, 0};
		if (SUCCEEDED(dev->CreateTexture2D(&t, &s, &nameT))) dev->CreateShaderResourceView(nameT, nullptr, &nameV);
		D3D11_BUFFER_DESC b{};
		b.ByteWidth = static_cast<UINT>(l->points.size() * 4), b.Usage = D3D11_USAGE_IMMUTABLE, b.BindFlags = D3D11_BIND_SHADER_RESOURCE, b.MiscFlags = D3D11_RESOURCE_MISC_BUFFER_STRUCTURED, b.StructureByteStride = 8;
		D3D11_SUBRESOURCE_DATA d{l->points.data(), 0, 0};
		if (SUCCEEDED(dev->CreateBuffer(&b, &d, &pointsB))) dev->CreateShaderResourceView(pointsB, nullptr, &pointsV);
	}
	void read() {
		for (auto& x : q) {
			if (!x.asked) continue;
			D3D11_QUERY_DATA_TIMESTAMP_DISJOINT d{};
			UINT64 a = 0, b = 0;
			if (ctx->GetData(x.span, &d, sizeof d, D3D11_ASYNC_GETDATA_DONOTFLUSH) != S_OK || ctx->GetData(x.from, &a, sizeof a, D3D11_ASYNC_GETDATA_DONOTFLUSH) != S_OK || ctx->GetData(x.to, &b, sizeof b, D3D11_ASYNC_GETDATA_DONOTFLUSH) != S_OK) continue;
			x.asked = false;
			if (d.Disjoint || !d.Frequency || b < a) continue;
			const double ms = static_cast<double>(b - a) * 1000.0 / static_cast<double>(d.Frequency);
			sum += ms, worst = std::max(worst, ms), n++;
		}
	}
};

bool Painter::draw(ID3D11DeviceContext* ctx, const Program& p, const Frame& f) {
	if (!ctx || !good(p) || f.t < 0 || f.t > kEnd) return false;
	if (g_ && (g_->ctx != ctx || g_->show != p.show || g_->rank != p.rank)) g_.reset();
	if (!g_) {
		g_ = std::make_unique<Gpu>();
		g_->show = p.show, g_->rank = p.rank;
		if (!g_->make(ctx, p)) g_->broken = true, log_ += "goal explosion: this graphics card cannot draw it\n";
	}
	Gpu& g = *g_;
	if (g.broken) return false;

	// what is drawn into now: the picture on the screen
	ID3D11RenderTargetView* screen = nullptr;
	ctx->OMGetRenderTargets(1, &screen, nullptr);
	if (!screen) {
		if (!said_) log_ += "goal explosion: nothing is drawn into here\n";
		return said_ = true, false;
	}
	ID3D11Resource* res = nullptr;
	ID3D11Texture2D* target = nullptr;
	screen->GetResource(&res);
	if (res) res->QueryInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(&target)), res->Release();
	D3D11_TEXTURE2D_DESC is{};
	D3D11_RENDER_TARGET_VIEW_DESC vd{};
	if (target) target->GetDesc(&is);
	screen->GetDesc(&vd);
	const int fine = f.quality > 0 ? 1 : 0;
	if (!target || is.SampleDesc.Count != 1 || is.ArraySize != 1 || !g.size(is.Width, is.Height, plain(is.Format), fine ? 2 : 3)) {
		if (target) target->Release();
		screen->Release();
		if (!said_) log_ += "goal explosion: the picture is of a kind it cannot be drawn into (" + std::to_string(static_cast<int>(is.Format)) + ", " + std::to_string(is.SampleDesc.Count) + ")\n";
		said_ = true;
		if (!target || is.SampleDesc.Count != 1) return false;
		return g.broken = true, log_ += "goal explosion: no room for its pictures\n", false;
	}
	g.takeName(f.letters);

	const float at = novaAt(p.show), nova = f.t - at, W = static_cast<float>(is.Width), H = static_cast<float>(is.Height);
	Numbers n{};
	const auto put = [](float* to, V3 v, float w) { to[0] = v.x, to[1] = v.y, to[2] = v.z, to[3] = w; };
	put(n.eye, f.cam.eye, f.t), put(n.fwd, f.cam.fwd, f.cam.tanH), put(n.rgt, f.cam.right, f.cam.tanV), put(n.upv, f.cam.up, f.seed);
	put(n.cen, f.at, f.at.y < 0 ? 1.f : -1.f);  // w: the way out of the goal
	const float scr[4] = {W, H, 1.f / W, 1.f / H}, dep[4] = {f.zFar, f.zNear, f.depth ? 1.f : 0.f, fine ? 0.f : 1.f};
	std::memcpy(n.scr, scr, 16), std::memcpy(n.dep, dep, 16);
	std::memcpy(n.hot, f.hot, 12), std::memcpy(n.mid, f.mid, 12), std::memcpy(n.deep, f.deep, 12);
	n.hot[3] = f.rank == 7 ? 1.f : 0.f, n.mid[3] = f.rank >= 0 ? 1.f : 0.f, n.deep[3] = static_cast<float>(std::max(0, f.rank));
	put(n.tc, f.name.at, g.nameV && g.pointsV ? 1.f : 0.f), put(n.tr, f.name.right, g.have ? g.have->split : 2.f), put(n.tu, f.name.up, 0);
	{
		// it grows, holds its breath, falls into itself
		const float grow = smooth(0.f, .34f, f.t), fall = 1.f - smooth(at - .09f, at, f.t);
		n.ph[0] = nova < 0 ? 118.f * grow * (.12f + .88f * fall) : 0.f;
		n.ph[1] = nova;
		n.ph[2] = nova < 0 ? .6f * smooth(-.05f, 0.f, nova) : 1.6f * std::exp(-nova * 15.f);
		n.ph[3] = nova < 0 ? .74f * smooth(0.f, .3f, f.t) : .74f * std::exp(-nova * 16.f) + .40f * smooth(.02f, .25f, nova) * (1.f - smooth(1.7f, 2.5f, nova));
	}
	n.ex[0] = g.have && g.pointsV ? static_cast<float>(g.have->points.size() / 2) : 0.f;
	n.ex[1] = vd.Format == DXGI_FORMAT_B8G8R8A8_UNORM_SRGB || vd.Format == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB ? 0.f : 1.f;
	n.ex[2] = static_cast<float>(kSteps[fine]);

	n.ex[3] = static_cast<float>(std::min(12, f.count));
	for (int i = 0; i < f.count && i < 12; i++) put(n.car[i], f.bodies[i].at, f.bodies[i].reach);

	g.read();
	auto& q = g.q[g.at];
	const bool ask = q.span && q.from && q.to && !q.asked;
	if (ask) ctx->Begin(q.span), ctx->End(q.from);
	{
		const Kept kept(ctx);
		const float ones[4] = {1, 1, 1, 1}, none[4] = {0, 0, 0, 0};
		ctx->CopySubresourceRegion(g.scene.t, 0, 0, 0, 0, target, 0, nullptr);
		// (a screen in sRGB: read as its plain numbers, so it is always turned into light by our own shader)
		ctx->UpdateSubresource(g.cb, 0, nullptr, &n, 0, 0);
		ctx->OMSetDepthStencilState(g.noDepth, 0);
		ctx->RSSetState(g.raster);
		ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
		ctx->VSSetConstantBuffers(0, 1, &g.cb), ctx->PSSetConstantBuffers(0, 1, &g.cb);
		ID3D11SamplerState* s[2] = {g.lin, g.rep};
		ctx->VSSetSamplers(0, 2, s), ctx->PSSetSamplers(0, 2, s);
		const auto into = [&](UINT w, UINT h) {
			const D3D11_VIEWPORT v{0, 0, static_cast<float>(w), static_cast<float>(h), 0, 1};
			ctx->RSSetViewports(1, &v);
		};
		const auto whole = [&](Shader ps) { ctx->VSSetShader(g.vs[FullVS], nullptr, 0), ctx->PSSetShader(g.ps[ps], nullptr, 0), ctx->Draw(3, 0); };
		ID3D11ShaderResourceView* in[4] = {f.depth, g.noiseV, g.pointsV, g.nameV};
		ctx->VSSetShaderResources(0, 4, in), ctx->PSSetShaderResources(0, 4, in);
		const auto see = [&](UINT slot, ID3D11ShaderResourceView* v) { ctx->PSSetShaderResources(slot, 1, &v); };
		// the hole, the fire
		ctx->OMSetBlendState(g.add, ones, 0xffffffff);
		ID3D11RenderTargetView* two[2] = {g.march.rt, g.warp.rt};
		ctx->OMSetRenderTargets(2, two, nullptr), into(g.march.w, g.march.h), whole(MarchPS);
		// what flies, and the name
		ctx->OMSetRenderTargets(1, &g.glow.rt, nullptr), into(g.glow.w, g.glow.h);
		ctx->ClearRenderTargetView(g.glow.rt, none);
		ctx->OMSetBlendState(g.over, ones, 0xffffffff);
		if (p.show) {  // the models first: what flies goes over them
			ctx->ClearDepthStencilView(g.deepV, D3D11_CLEAR_DEPTH, 1.f, 0);
			ctx->OMSetRenderTargets(1, &g.glow.rt, g.deepV), ctx->OMSetDepthStencilState(g.solid, 0);
			ctx->VSSetShaderResources(9, 1, &g.meshV), see(7, g.scene.sr);
			ctx->VSSetShader(g.vs[ModelVS], nullptr, 0), ctx->PSSetShader(g.ps[ModelPS], nullptr, 0);
			ctx->DrawInstanced(g.corners, modelsOf(p.show, p.rank), 0, 0);
			see(7, nullptr), ctx->OMSetRenderTargets(1, &g.glow.rt, nullptr), ctx->OMSetDepthStencilState(g.noDepth, 0);
		}
		ctx->PSSetShader(g.ps[NamePS], nullptr, 0);
		if (n.tc[3] > 0 && f.t > kName) ctx->VSSetShader(g.vs[NameVS], nullptr, 0), ctx->DrawInstanced(6, kLayers, 0, 0);
		ctx->PSSetShader(g.ps[SparkPS], nullptr, 0);
		ctx->VSSetShader(g.vs[SparkVS], nullptr, 0), ctx->DrawInstanced(6, nova < 0 && !p.show ? 1500 : kSparkCount[fine], 0, 0);
		if (nova >= 0 && n.tc[3] > 0) ctx->VSSetShader(g.vs[EmberVS], nullptr, 0), ctx->DrawInstanced(6, kEmberCount[fine], 0, 0);
		if (nova >= 0 && nova < 1.1f && !p.show) ctx->VSSetShader(g.vs[BoltVS], nullptr, 0), ctx->DrawInstanced(6, kBolts, 0, 0);
		// what shines
		ctx->OMSetBlendState(g.add, ones, 0xffffffff);
		for (int i = 0; i < kShines; i++) {
			ctx->OMSetRenderTargets(1, &g.shine[i].rt, nullptr), into(g.shine[i].w, g.shine[i].h);
			see(4, i ? g.shine[i - 1].sr : g.march.sr), see(5, i ? nullptr : g.glow.sr);
			whole(i ? DownPS : FirstPS);
		}
		for (int i = kShines - 2; i >= 0; i--) {  // each on top of the one above it
			ctx->OMSetRenderTargets(0, nullptr, nullptr);
			ctx->CopyResource(g.back[i].t, g.shine[i].t);
			ctx->OMSetRenderTargets(1, &g.back[i].rt, nullptr), into(g.back[i].w, g.back[i].h);
			ctx->OMSetBlendState(g.over, ones, 0xffffffff);
			see(4, i == kShines - 2 ? g.shine[i + 1].sr : g.back[i + 1].sr);
			whole(UpPS);
		}
		// all together
		ctx->OMSetBlendState(g.add, ones, 0xffffffff);
		ctx->OMSetRenderTargets(1, &screen, nullptr), into(is.Width, is.Height);
		ID3D11ShaderResourceView* last[5] = {g.warp.sr, g.glow.sr, g.march.sr, g.scene.sr, g.back[0].sr};
		ctx->PSSetShaderResources(4, 5, last);
		whole(EndPS);
	}
	if (ask) ctx->End(q.to), ctx->End(q.span), q.asked = true, g.at = (g.at + 1) % 6;
	target->Release(), screen->Release();
	return true;
}

bool Painter::takeTimes(double* mean, double* worst) {
	if (!g_ || !g_->n) return false;
	*mean = g_->sum / g_->n, *worst = g_->worst;
	g_->sum = g_->worst = 0, g_->n = 0;
	return true;
}
std::string Painter::takeLog() {
	std::string out;
	out.swap(log_);
	return out;
}
void Painter::release() { g_.reset(); }
Painter::Painter() = default;
Painter::~Painter() = default;

}  // namespace goalfx
}  // namespace rlcc
