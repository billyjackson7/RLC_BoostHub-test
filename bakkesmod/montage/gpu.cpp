#include "gpu.h"

#include <algorithm>
#include <cmath>
#include <cstring>
#include <chrono>
#include <cstdio>
#include <fstream>
#include <future>
#include <iterator>
#include <memory>

#include <windows.h>
#include <objidl.h>
#include <d3d11.h>
#include <d3dcompiler.h>
namespace Gdiplus {
using std::max;
using std::min;
}
#include <gdiplus.h>

namespace montage {

namespace {
const char kA[] =
#include "montage_a.inc"
    ;
const char kB[] =
#include "montage_b.inc"
    ;
const char kC[] =
#include "montage_c.inc"
    ;
constexpr UINT kViews = 12;
/** what the context holds for somebody else: given back when this goes */
struct Kept {
	ID3D11DeviceContext* c;
	ID3D11RenderTargetView* rt[4] = {};
	ID3D11DepthStencilView* dsv = nullptr;
	UINT vps = 8, scs = 8, mask = 0, ref = 0, stride = 0, off = 0, ioff = 0;
	D3D11_VIEWPORT vp[8];
	D3D11_RECT sc[8];
	ID3D11RasterizerState* ras = nullptr;
	ID3D11BlendState* bl = nullptr;
	float bf[4];
	ID3D11DepthStencilState* ds = nullptr;
	ID3D11ShaderResourceView* srv[kViews] = {};
	ID3D11SamplerState* sam[2] = {};
	ID3D11PixelShader* ps = nullptr;
	ID3D11VertexShader* vs = nullptr;
	ID3D11GeometryShader* gs = nullptr;
	ID3D11HullShader* hs = nullptr;
	ID3D11DomainShader* dom = nullptr;
	ID3D11Buffer *cb[3] = {}, *ib = nullptr, *vb = nullptr;
	D3D11_PRIMITIVE_TOPOLOGY top;
	DXGI_FORMAT ifmt;
	ID3D11InputLayout* il = nullptr;
	explicit Kept(ID3D11DeviceContext* x) : c(x) {
		c->OMGetRenderTargets(4, rt, &dsv), c->RSGetViewports(&vps, vp), c->RSGetScissorRects(&scs, sc), c->RSGetState(&ras), c->OMGetBlendState(&bl, bf, &mask), c->OMGetDepthStencilState(&ds, &ref);
		c->PSGetShaderResources(0, kViews, srv), c->PSGetSamplers(0, 2, sam), c->PSGetShader(&ps, nullptr, nullptr), c->VSGetShader(&vs, nullptr, nullptr), c->GSGetShader(&gs, nullptr, nullptr);
		c->HSGetShader(&hs, nullptr, nullptr), c->DSGetShader(&dom, nullptr, nullptr), c->PSGetConstantBuffers(0, 3, cb), c->IAGetPrimitiveTopology(&top), c->IAGetIndexBuffer(&ib, &ifmt, &ioff);
		c->IAGetVertexBuffers(0, 1, &vb, &stride, &off), c->IAGetInputLayout(&il);
	}
	~Kept() {
		c->OMSetRenderTargets(4, rt, dsv), c->RSSetViewports(vps, vp), c->RSSetScissorRects(scs, sc), c->RSSetState(ras), c->OMSetBlendState(bl, bf, mask), c->OMSetDepthStencilState(ds, ref);
		c->PSSetShaderResources(0, kViews, srv), c->PSSetSamplers(0, 2, sam), c->PSSetShader(ps, nullptr, 0), c->VSSetShader(vs, nullptr, 0), c->GSSetShader(gs, nullptr, 0);
		c->HSSetShader(hs, nullptr, 0), c->DSSetShader(dom, nullptr, 0), c->PSSetConstantBuffers(0, 3, cb), c->IASetPrimitiveTopology(top), c->IASetIndexBuffer(ib, ifmt, ioff);
		c->IASetVertexBuffers(0, 1, &vb, &stride, &off), c->IASetInputLayout(il);
		for (auto*& r : rt) if (r) r->Release();
		for (auto*& r : srv) if (r) r->Release();
		for (auto*& r : sam) if (r) r->Release();
		for (auto*& r : cb) if (r) r->Release();
		for (IUnknown* u : {static_cast<IUnknown*>(dsv), static_cast<IUnknown*>(ras), static_cast<IUnknown*>(bl), static_cast<IUnknown*>(ds), static_cast<IUnknown*>(ps), static_cast<IUnknown*>(vs), static_cast<IUnknown*>(gs), static_cast<IUnknown*>(hs), static_cast<IUnknown*>(dom), static_cast<IUnknown*>(ib), static_cast<IUnknown*>(vb), static_cast<IUnknown*>(il)})
			if (u) u->Release();
	}
};
struct F4 {
	float x = 0, y = 0, z = 0, w = 0;
};
struct Numbers {
	F4 eye, fwd, rgt, upp, dep, cnt, trn, bal, post, post2, crop, size;
	struct {
		F4 c, x, y, z;
	} cars[8];
	F4 look[2][14];
	F4 wheel[32];
};
constexpr int kPieces = 96;
struct ThingNumbers {
	struct {
		F4 c, x, y, z, col, inn;
	} t[kPieces];
	F4 thick[kPieces];
};
struct PieceNumbers {
	F4 p[7];
};
F4 of(V3 v, float w) { return {v.x, v.y, v.z, w}; }
F4 of(Rgb v, float w) { return {v.r, v.g, v.b, w}; }
template <class T> void drop(T*& p) {
	if (p) p->Release();
	p = nullptr;
}
float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
V3 sub(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
float ease(float t) { return t = std::max(0.f, std::min(1.f, t)), t * t * (3 - 2 * t); }
std::wstring wide(const std::string& s) {
	const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), nullptr, 0);
	std::wstring w(n, 0);
	MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), w.data(), n);
	return w;
}
}  // namespace

struct Made {
	std::vector<char> code;
	std::string why;
};
struct Job {
	std::string text, dir;
	pD3DCompile compile = nullptr;
	int world = 0;
	bool things = false;
	Made run() const {
		SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_BELOW_NORMAL);
		Made m;
		// kept as a file: the next start of the game has it at once
		unsigned long long h = 1469598103934665603ull;
		for (char c : text) h = (h ^ static_cast<unsigned char>(c)) * 1099511628211ull;
		char name[80];
		std::snprintf(name, sizeof name, "\\%016llx-%d-%d.cso", h, world, things ? 1 : 0);
		const std::wstring file = dir.empty() ? L"" : wide(dir + name);
		if (!file.empty()) {
			std::ifstream f(file, std::ios::binary);
			m.code.assign(std::istreambuf_iterator<char>(f), {});
			if (m.code.size() > 100 && !std::memcmp(m.code.data(), "DXBC", 4)) return m;
			m.code.clear();
		}
		const std::string w = std::to_string(world);
		const D3D_SHADER_MACRO mac[] = {{"WORLD", w.c_str()}, {"THINGS", things ? "1" : "0"}, {nullptr, nullptr}};
		ID3DBlob *c = nullptr, *e = nullptr;
		if (FAILED(compile(text.data(), text.size(), nullptr, mac, nullptr, "psPaint", "ps_5_0", 0, 0, &c, &e))) m.why = e ? static_cast<const char*>(e->GetBufferPointer()) : "?";
		drop(e);
		if (c) m.code.assign(static_cast<char*>(c->GetBufferPointer()), static_cast<char*>(c->GetBufferPointer()) + c->GetBufferSize()), c->Release();
		if (!file.empty() && !m.code.empty()) std::ofstream(file, std::ios::binary).write(m.code.data(), std::streamsize(m.code.size()));
		return m;
	}
};

struct Painter::Target {
	ID3D11Texture2D* t = nullptr;
	ID3D11RenderTargetView* r = nullptr;
	ID3D11ShaderResourceView* s = nullptr;
	int w = 0, h = 0;
	bool make(ID3D11Device* d, int W, int H, DXGI_FORMAT f) {
		clear();
		D3D11_TEXTURE2D_DESC c{};
		c.Width = W, c.Height = H, c.MipLevels = 1, c.ArraySize = 1, c.Format = f, c.SampleDesc.Count = 1, c.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
		w = W, h = H;
		return SUCCEEDED(d->CreateTexture2D(&c, nullptr, &t)) && SUCCEEDED(d->CreateRenderTargetView(t, nullptr, &r)) && SUCCEEDED(d->CreateShaderResourceView(t, nullptr, &s));
	}
	void clear() { drop(s), drop(r), drop(t); }
};
/** everything of one size the picture goes through */
struct Painter::Group {
	Target m, b1, b2, l1, l2, side[2], comp, out;
};
struct Painter::State : Painter::Group {
	Group other;  // the small ones, for the cards of the library
	ID3D11Device* dev = nullptr;
	ID3D11VertexShader* vs = nullptr;
	ID3D11PixelShader *mask = nullptr, *blur = nullptr, *mix = nullptr, *bright = nullptr, *piece = nullptr, *post = nullptr, *shrink = nullptr;
	ID3D11Buffer *cb = nullptr, *cb2 = nullptr, *cb3 = nullptr;
	ID3D11SamplerState *lin = nullptr, *wrap = nullptr;
	ID3D11BlendState *over = nullptr, *none = nullptr;
	ID3D11RasterizerState* ras = nullptr;
	ID3D11DepthStencilState* ds = nullptr;
	Target sheet[2];
	std::map<int, std::future<Made>> making;
	std::map<int, ID3D11PixelShader*> paint;  // by world and whether there are pieces
	std::string text;
	pD3DCompile compile = nullptr;
	ULONG_PTR gdi = 0;
	bool ok = false;
};

bool project(const View& v, V3 p, float* sx, float* sy) {
	const V3 d = sub(p, v.eye);
	const float z = dot(d, v.fwd);
	if (z < 5) return false;
	*sx = .5f + .5f * dot(d, v.right) / (z * v.tanX), *sy = .5f - .5f * dot(d, v.up) / (z * v.tanY);
	return true;
}

bool Painter::start(ID3D11DeviceContext* ctx) {
	ID3D11Device* dev = nullptr;
	ctx->GetDevice(&dev);
	if (s_ && s_->dev == dev) return dev->Release(), s_->ok;
	release();
	s_ = new State;
	s_->dev = dev;
	Gdiplus::GdiplusStartupInput in;
	Gdiplus::GdiplusStartup(&s_->gdi, &in, nullptr);
	HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
	s_->compile = lib ? reinterpret_cast<pD3DCompile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
	if (!s_->compile) return log_ += "no shader compiler\n", false;
	s_->text = std::string(kA) + kB + kC;
	const auto code = [&](const char* name, const char* model) { return static_cast<ID3DBlob*>(shader(name, model, 0, false)); };
	const auto ps = [&](const char* name, ID3D11PixelShader** to) {
		ID3DBlob* c = code(name, "ps_5_0");
		if (c) dev->CreatePixelShader(c->GetBufferPointer(), c->GetBufferSize(), nullptr, to), c->Release();
		return *to != nullptr;
	};
	if (ID3DBlob* c = code("vsAll", "vs_5_0")) dev->CreateVertexShader(c->GetBufferPointer(), c->GetBufferSize(), nullptr, &s_->vs), c->Release();
	bool ok = s_->vs && ps("psMask", &s_->mask) && ps("psBlur", &s_->blur) && ps("psMix", &s_->mix) && ps("psBright", &s_->bright) && ps("psPiece", &s_->piece) && ps("psPost", &s_->post);
	D3D11_BUFFER_DESC b{};
	b.Usage = D3D11_USAGE_DEFAULT, b.BindFlags = D3D11_BIND_CONSTANT_BUFFER, b.ByteWidth = sizeof(Numbers);
	ok = ok && SUCCEEDED(dev->CreateBuffer(&b, nullptr, &s_->cb));
	b.ByteWidth = sizeof(PieceNumbers);
	ok = ok && SUCCEEDED(dev->CreateBuffer(&b, nullptr, &s_->cb2));
	b.ByteWidth = sizeof(ThingNumbers);
	ok = ok && SUCCEEDED(dev->CreateBuffer(&b, nullptr, &s_->cb3));
	D3D11_SAMPLER_DESC q{};
	q.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR, q.MaxLOD = D3D11_FLOAT32_MAX, q.ComparisonFunc = D3D11_COMPARISON_NEVER, q.MaxAnisotropy = 1;
	q.AddressU = q.AddressV = q.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP;
	ok = ok && SUCCEEDED(dev->CreateSamplerState(&q, &s_->lin));
	q.AddressU = q.AddressV = q.AddressW = D3D11_TEXTURE_ADDRESS_WRAP;
	ok = ok && SUCCEEDED(dev->CreateSamplerState(&q, &s_->wrap));
	D3D11_BLEND_DESC bl{};
	auto& r = bl.RenderTarget[0];
	r.RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
	ok = ok && SUCCEEDED(dev->CreateBlendState(&bl, &s_->none));
	r.BlendEnable = TRUE, r.SrcBlend = r.SrcBlendAlpha = D3D11_BLEND_ONE, r.DestBlend = r.DestBlendAlpha = D3D11_BLEND_INV_SRC_ALPHA, r.BlendOp = r.BlendOpAlpha = D3D11_BLEND_OP_ADD;
	ok = ok && SUCCEEDED(dev->CreateBlendState(&bl, &s_->over));
	D3D11_RASTERIZER_DESC ra{};
	ra.FillMode = D3D11_FILL_SOLID, ra.CullMode = D3D11_CULL_NONE, ra.DepthClipEnable = TRUE;
	ok = ok && SUCCEEDED(dev->CreateRasterizerState(&ra, &s_->ras));
	D3D11_DEPTH_STENCIL_DESC dd{};
	ok = ok && SUCCEEDED(dev->CreateDepthStencilState(&dd, &s_->ds));
	return s_->ok = ok;
}

void* Painter::shader(const char* name, const char* model, int world, bool things) {
	const std::string w = std::to_string(world);
	const D3D_SHADER_MACRO mac[] = {{"WORLD", w.c_str()}, {"THINGS", things ? "1" : "0"}, {nullptr, nullptr}};
	ID3DBlob *c = nullptr, *e = nullptr;
	if (FAILED(s_->compile(s_->text.data(), s_->text.size(), nullptr, mac, nullptr, name, model, 0, 0, &c, &e)))
		log_ += std::string(name) + ": " + (e ? static_cast<const char*>(e->GetBufferPointer()) : "?") + "\n";
	drop(e);
	return c;
}

/** the picture of one scene with this world: made beside the game when it is first needed (a second each) */
bool Painter::ready(int world, bool things) {
	const int key = world * 2 + (things ? 1 : 0);
	if (s_->paint.count(key)) return s_->paint[key] != nullptr;
	auto it = s_->making.find(key);
	if (it == s_->making.end()) {
		auto job = std::make_shared<Job>();
		job->text = s_->text, job->compile = s_->compile, job->world = world, job->things = things, job->dir = cache;
		it = s_->making.emplace(key, std::async(std::launch::async, [job] { return job->run(); })).first;
	}
	if (!wait && it->second.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return false;
	const Made m = it->second.get();
	s_->making.erase(it);
	ID3D11PixelShader*& to = s_->paint[key];
	if (!m.code.empty()) s_->dev->CreatePixelShader(m.code.data(), m.code.size(), nullptr, &to);
	else log_ += "psPaint: " + m.why + "\n";
	return to != nullptr;
}

void Painter::prepare(ID3D11DeviceContext* ctx) {
	if (!start(ctx)) return;
	for (auto it = s_->making.begin(); it != s_->making.end(); ++it)
		if (it->second.wait_for(std::chrono::seconds(0)) == std::future_status::ready) return void(ready(it->first / 2, it->first % 2 != 0));
	if (!s_->making.empty()) return;
	for (int things : {0, 1})
		for (int w = 0; w < kWorlds; w++)
			if (!s_->paint.count(w * 2 + things)) return void(ready(w, things != 0));
}

ID3D11ShaderResourceView* Painter::drawSmall(ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* color, ID3D11ShaderResourceView* depth, const View& v, const Moment& m, int w, int h) {
	if (!ctx || !start(ctx)) return nullptr;
	const float at[] = {ballX, ballY, carX, carY};
	std::swap(static_cast<Group&>(*s_), s_->other);
	ID3D11ShaderResourceView* r = draw(ctx, color, depth, v, m, w, h);
	std::swap(static_cast<Group&>(*s_), s_->other);
	ballX = at[0], ballY = at[1], carX = at[2], carY = at[3], out_ = s_->out.t;
	return r;
}

bool Painter::targets(int w, int h) {
	if (s_->out.w == w && s_->out.h == h) return true;
	const auto f = DXGI_FORMAT_R16G16B16A16_FLOAT;
	const int q = 6;
	const bool ok = s_->m.make(s_->dev, w, h, DXGI_FORMAT_R8G8B8A8_UNORM) && s_->b1.make(s_->dev, w / q, h / q, DXGI_FORMAT_R8G8B8A8_UNORM) && s_->b2.make(s_->dev, w / q, h / q, DXGI_FORMAT_R8G8B8A8_UNORM) &&
	                s_->comp.make(s_->dev, w, h, f) && s_->l1.make(s_->dev, w / q, h / q, f) && s_->l2.make(s_->dev, w / q, h / q, f) && s_->side[0].make(s_->dev, w, h, f) && s_->side[1].make(s_->dev, w, h, f) && s_->out.make(s_->dev, w, h, DXGI_FORMAT_B8G8R8A8_UNORM);
	out_ = s_->out.t;
	if (!ok) log_ += "no room on the graphics card for the picture\n", s_->out.w = 0;
	return ok;
}

Painter::Pic& Painter::upload(Pic& p, const std::vector<unsigned>& px, int w, int h) {
	D3D11_TEXTURE2D_DESC c{};
	c.Width = w, c.Height = h, c.MipLevels = 0, c.ArraySize = 1, c.Format = DXGI_FORMAT_B8G8R8A8_UNORM, c.SampleDesc.Count = 1;
	c.BindFlags = D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET, c.MiscFlags = D3D11_RESOURCE_MISC_GENERATE_MIPS;
	ID3D11Texture2D* t = nullptr;
	if (FAILED(s_->dev->CreateTexture2D(&c, nullptr, &t))) return p;
	ID3D11DeviceContext* ctx = nullptr;
	s_->dev->GetImmediateContext(&ctx);
	ctx->UpdateSubresource(t, 0, nullptr, px.data(), w * 4, 0);
	if (SUCCEEDED(s_->dev->CreateShaderResourceView(t, nullptr, &p.srv))) ctx->GenerateMips(p.srv);
	ctx->Release(), t->Release();
	p.shape = float(w) / float(std::max(1, h));
	return p;
}

Painter::Pic& Painter::picture(const std::string& file) {
	auto it = pics_.find("f:" + file);
	if (it != pics_.end()) return it->second.used = turn_, it->second;
	Pic& p = pics_["f:" + file];
	p.used = turn_;
	if (file.empty()) return p;
	Gdiplus::Bitmap b(wide(file).c_str());
	int w = int(b.GetWidth()), h = int(b.GetHeight());
	if (b.GetLastStatus() != Gdiplus::Ok || w < 1 || h < 1) return log_ += "picture cannot be read: " + file + "\n", p;
	const float k = std::min(1.f, 4096.f / float(std::max(w, h)));
	w = std::max(1, int(w * k)), h = std::max(1, int(h * k));
	std::vector<unsigned> px(size_t(w) * h);
	Gdiplus::Bitmap to(w, h, w * 4, PixelFormat32bppARGB, reinterpret_cast<BYTE*>(px.data()));
	Gdiplus::Graphics g(&to);
	g.SetInterpolationMode(Gdiplus::InterpolationModeHighQualityBicubic);
	g.DrawImage(&b, Gdiplus::Rect(0, 0, w, h));
	g.Flush(Gdiplus::FlushIntentionSync);
	return upload(p, px, w, h);
}

/** r: the letters, g: with their edge, b: the light around them */
Painter::Pic& Painter::word(const Layer& l) {
	const std::string key = "t:" + l.font + "\n" + l.text;
	auto it = pics_.find(key);
	if (it != pics_.end()) return it->second.used = turn_, it->second;
	Pic& p = pics_[key];
	p.used = turn_;
	const std::wstring text = wide(l.text);
	if (text.empty()) return p;
	using namespace Gdiplus;
	FontFamily own(wide(l.font).c_str()), arial(L"Arial");
	const FontFamily& fam = own.IsAvailable() ? own : arial;
	const int style = fam.IsStyleAvailable(FontStyleBold) ? FontStyleBold : fam.IsStyleAvailable(FontStyleRegular) ? FontStyleRegular : FontStyleItalic;
	GraphicsPath path;
	StringFormat fmt;
	fmt.SetAlignment(StringAlignmentCenter);
	path.AddString(text.c_str(), -1, &fam, style, 200.f, PointF(0, 0), &fmt);
	RectF r;
	path.GetBounds(&r);
	if (r.Width < 1) return p;
	const float pad = 70, k = std::min(1.f, 3000.f / (r.Width + 2 * pad));
	const int w = int((r.Width + 2 * pad) * k), h = int((r.Height + 2 * pad) * k);
	const auto draw = [&](float edge) {
		std::vector<unsigned> px(size_t(w) * h);
		Bitmap to(w, h, w * 4, PixelFormat32bppARGB, reinterpret_cast<BYTE*>(px.data()));
		Graphics g(&to);
		g.SetSmoothingMode(SmoothingModeAntiAlias);
		g.ScaleTransform(k, k);
		g.TranslateTransform(pad - r.X, pad - r.Y);
		SolidBrush white(Color(255, 255, 255, 255));
		g.FillPath(&white, &path);
		if (edge > 0) {
			Pen pen(&white, edge);
			pen.SetLineJoin(LineJoinRound);
			g.DrawPath(&pen, &path);
		}
		g.Flush(FlushIntentionSync);
		std::vector<float> a(px.size());
		for (size_t i = 0; i < px.size(); i++) a[i] = float(px[i] >> 24) / 255.f;
		return a;
	};
	const std::vector<float> fill = draw(0), edge = draw(5);
	const auto blur = [&](std::vector<float> a, int rad) {
		std::vector<float> b(a.size());
		for (int pass = 0; pass < 3; pass++) {
			for (int y = 0; y < h; y++) {
				float s = 0;
				for (int x = -rad; x < w; x++) {
					if (x + rad < w) s += a[size_t(y) * w + x + rad];
					if (x - rad - 1 >= 0) s -= a[size_t(y) * w + x - rad - 1];
					if (x >= 0) b[size_t(y) * w + x] = s / float(2 * rad + 1);
				}
			}
			for (int x = 0; x < w; x++) {
				float s = 0;
				for (int y = -rad; y < h; y++) {
					if (y + rad < h) s += b[size_t(y + rad) * w + x];
					if (y - rad - 1 >= 0) s -= b[size_t(y - rad - 1) * w + x];
					if (y >= 0) a[size_t(y) * w + x] = s / float(2 * rad + 1);
				}
			}
		}
		return a;
	};
	const std::vector<float> tight = blur(edge, std::max(1, int(5 * k))), big = blur(edge, std::max(2, int(17 * k)));
	std::vector<unsigned> px(fill.size());
	const auto byte = [](float f) { return unsigned(std::max(0.f, std::min(1.f, f)) * 255.f + .5f); };
	for (size_t i = 0; i < px.size(); i++) px[i] = 255u << 24 | byte(fill[i]) << 16 | byte(edge[i]) << 8 | byte(tight[i] * tight[i] * .35f + big[i] * .5f);
	return upload(p, px, w, h);
}

ID3D11ShaderResourceView* Painter::draw(ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* color, ID3D11ShaderResourceView* depth, const View& v, const Moment& m, int w, int h) {
	if (!ctx || !color || !m.now || w < 64 || h < 64 || !start(ctx) || !targets(w, h)) return nullptr;
	turn_++;
	const auto shareOf = [](const Scene& s, float u) { return std::min(1.f, u / std::max(.01f, lengthOf(s))); };
	const Scene now = at(*m.now, shareOf(*m.now, m.u)), was = m.before ? at(*m.before, shareOf(*m.before, m.uBefore)) : now;
	const float len = std::max(.01f, lengthOf(now)), k = std::min(1.f, m.u / len);
	// ---- where car and ball are on the screen: a tall picture goes along with them
	float bx = .5f, by = .5f, cx = .5f, cy = .5f;
	const bool ball = v.hasBall && project(v, v.ball, &bx, &by);
	bool car = false;
	for (const Box& b : v.cars)
		if (b.star || v.cars.size() == 1) car = project(v, b.c, &cx, &cy);
	const auto in = [](float a) { return a > -.2f && a < 1.2f; };
	const float shape = float(w) / float(h), screen = v.tanX / v.tanY;
	Numbers n{};
	n.crop = shape < screen ? F4{.5f - .5f * shape / screen, 0, shape / screen, 1} : F4{0, .5f - .5f * screen / shape, 1, screen / shape};
	if (shape < screen) {
		float at = .5f;
		if (car && in(cx)) at = ball && in(bx) && std::fabs(bx - cx) < n.crop.z * 1.5f ? cx * .6f + bx * .4f : cx;
		else if (ball && in(bx)) at = bx;
		n.crop.x = std::max(0.f, std::min(1 - n.crop.z, at - n.crop.z * .5f));
	}
	const auto pic = [&](float& x, float& y) { x = (x - n.crop.x) / n.crop.z, y = (y - n.crop.y) / n.crop.w; };
	pic(bx, by), pic(cx, cy);
	ballX = ball ? bx : .5f, ballY = ball ? by : .5f, carX = car ? cx : .5f, carY = car ? cy : .5f;
	const auto inside = [](float& a, float lo, float hi) { a = std::max(lo, std::min(hi, a)); };
	// ---- numbers
	n.eye = of(v.eye, m.clock), n.fwd = of(v.fwd, v.tanX), n.rgt = of(v.right, v.tanY), n.upp = of(v.up, depth ? 1.f : 0.f);
	n.dep = {v.far_, v.near_, screen, m.beat * now.look.beat};
	const int cars = std::min<int>(8, int(v.cars.size()));
	n.cnt = {float(cars), v.hasBall ? 1.f : 0.f, 0, 0};
	for (int i = 0; i < cars; i++) {
		const Box& b = v.cars[i];
		n.cars[i].c = of(b.c, now.look.allCars || b.star || cars == 1 ? 1.f : 0.f), n.cars[i].x = of(b.x, b.hx), n.cars[i].y = of(b.y, b.hy), n.cars[i].z = of(b.z, b.hz);
	}
	for (int i = 0; i < cars; i++)
		for (int k = 0; k < std::min(4, v.cars[i].wheels); k++) n.wheel[i * 4 + k] = of(v.cars[i].wheel[k], v.cars[i].wheelR[k]);
	n.bal = of(v.ball, v.ballR);
	float mx = ball ? bx : car ? cx : .5f, my = ball ? by : car ? cy : .5f;
	inside(mx, .2f, .8f), inside(my, .25f, .75f);
	n.trn = {float(m.before ? now.trans : 0), m.t, mx, my};
	n.size = {float(w), float(h), 1.f / w, 1.f / h};
	const auto look = [&](F4* o, const Scene& s, float u, float front) {
		const Look& l = s.look;
		const float q = std::min(1.f, u / std::max(.01f, lengthOf(s)));
		float dive = l.dive0 + (l.dive1 - l.dive0) * q;
		const float pi = 3.14159265f;
		o[0] = {float(l.world), l.mix, m.clock * l.speed, (l.angle + (l.ahead ? std::atan2(v.fwd.y, v.fwd.x) * 180 / pi : s.front > 900 ? front : s.front)) * pi / 180};
		o[1] = {dive, float(l.skin), l.skinMix, l.skinScale};
		o[2] = of(l.c1, l.light), o[3] = of(l.c2, l.sat), o[4] = of(l.c3, l.contrast), o[5] = of(l.tintColor, l.tint);
		o[6] = of(l.s1, l.carLight), o[7] = of(l.s2, l.carSat), o[8] = of(l.rimColor, l.rim), o[9] = of(l.b1, float(l.ballSkin)), o[10] = of(l.b2, l.ballLight);
		o[11] = {l.ballRim, l.keep, 0, 0};
		o[12] = {l.cell, l.line, l.shine, l.fog}, o[13] = {l.roomW, l.roomL, l.roomH, float((l.floor ? 1 : 0) | (l.walls ? 2 : 0) | (l.roof ? 4 : 0))};
	};
	look(n.look[0], was, m.before ? m.uBefore : m.u, m.before ? m.frontBefore : m.front), look(n.look[1], now, m.u, m.front);
	// ---- the player's own pieces, every copy of them
	static ThingNumbers things;
	int pieces = 0;
	const auto build = [&](const Scene& s) {
		for (const Thing& x : s.things)
			for (int c = 0; c < x.copies && pieces < kPieces && !x.hidden; c++) {
				const float deg = 3.14159265f / 180, a = (x.yaw + x.stepYaw * c + x.spin * m.clock) * deg, e = x.pitch * deg, g = std::max(.05f, 1 + x.grow * c) * (1 + x.pulse * (.12f * std::sin(m.clock * 4 + c) + .35f * m.beat)) * .5f;
				const V3 X{std::cos(a) * std::cos(e), std::sin(a) * std::cos(e), std::sin(e)}, Y{-std::sin(a), std::cos(a), 0}, Z{-std::cos(a) * std::sin(e), -std::sin(a) * std::sin(e), std::cos(e)};
				auto& o = things.t[pieces];
				o.c = {x.x + x.stepX * c, x.y + x.stepY * c, x.z + x.stepZ * c + x.hover * std::sin(m.clock * 1.4f + c * .7f), float(x.kind)};
				o.x = of(X, x.w * g), o.y = of(Y, x.d * g), o.z = of(Z, x.h * g);
				if (x.kind == Ring) o.z.w = o.x.w;
				o.col = of(x.color, float(x.stuff)), o.inn = of(x.inner, x.glow * (1 + m.beat * x.pulse)), things.thick[pieces++] = {x.thick, 0, 0, 0};
			}
	};
	if (m.before) build(was);
	n.cnt.z = float(pieces);
	build(now);
	n.cnt.w = float(pieces);
	const Look& l = now.look;
	const float shake = (l.shake + m.beat * l.beat * .5f) * .02f, z = l.zoom0 + (l.zoom1 - l.zoom0) * ease(k) + m.beat * l.beat * .06f, c = m.clock * 31;
	const float sx = shake * (std::sin(c) + .6f * std::sin(c * 2.3f + 1)), sy = shake * (std::cos(c * 1.13f) + .6f * std::sin(c * 1.9f)), roll = shake * .7f * std::sin(c * .77f);
	const float zz = std::max(1.f, z + shake * 3.2f);
	n.post2 = {l.chroma + m.beat * l.beat * .5f, l.grain, l.vignette, l.bars * .4f};
	// ---- the caller's things aside
	// (by hand: when Windows swaps the whole state it also writes its functions anew, and whoever looks at the drawing is out)
	Kept kept(ctx);
	ctx->GSSetShader(nullptr, nullptr, 0), ctx->HSSetShader(nullptr, nullptr, 0), ctx->DSSetShader(nullptr, nullptr, 0);
	ctx->IASetInputLayout(nullptr);
	ctx->VSSetShader(s_->vs, nullptr, 0);
	ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
	ctx->RSSetState(s_->ras);
	ctx->OMSetDepthStencilState(s_->ds, 0);
	ID3D11SamplerState* sam[2] = {s_->lin, s_->wrap};
	ctx->PSSetSamplers(0, 2, sam);
	ID3D11Buffer* cbs[3] = {s_->cb, s_->cb2, s_->cb3};
	ctx->PSSetConstantBuffers(0, 3, cbs);
	if (pieces) ctx->UpdateSubresource(s_->cb3, 0, nullptr, &things, 0, 0);
	const float zero[4] = {};
	const auto pass = [&](Target& to, ID3D11PixelShader* ps, bool blend) {
		D3D11_VIEWPORT vp{0, 0, float(to.w), float(to.h), 0, 1};
		ctx->OMSetRenderTargets(1, &to.r, nullptr);
		ctx->RSSetViewports(1, &vp);
		ctx->OMSetBlendState(blend ? s_->over : s_->none, zero, ~0u);
		ctx->PSSetShader(ps, nullptr, 0);
		ctx->Draw(3, 0);
	};
	const auto srv = [&](UINT slot, ID3D11ShaderResourceView* s) { ctx->PSSetShaderResources(slot, 1, &s); };
	const auto put = [&] { ctx->UpdateSubresource(s_->cb, 0, nullptr, &n, 0, 0); };
	n.post = {}, put();
	srv(1, depth);
	pass(s_->m, s_->mask, false);
	srv(7, s_->m.s);
	n.post = {1.6f / s_->b1.w, 0, 0, 0}, put();
	pass(s_->b1, s_->blur, false);
	srv(7, s_->b1.s);
	n.post = {0, 1.6f / s_->b1.h, 0, 0}, put();
	pass(s_->b2, s_->blur, false);
	srv(0, color), srv(2, s_->b2.s), srv(7, s_->m.s);
	srv(3, was.look.world == World::Picture ? picture(was.look.picture).srv : nullptr), srv(4, l.world == World::Picture ? picture(l.picture).srv : nullptr);
	srv(5, was.look.skin == SkinPicture || was.look.ballSkin == SkinPicture ? picture(was.look.skinPicture).srv : nullptr);
	srv(6, l.skin == SkinPicture || l.ballSkin == SkinPicture ? picture(l.skinPicture).srv : nullptr);
	// ---- words and pictures, the ones behind first
	const auto layers = [&](Target& to, const Scene& s, float u, float share) {
		const float slen = std::max(.01f, lengthOf(s));
		for (int place : {int(InWorld), int(Behind), int(Front)})
			for (const Layer& y : s.layers) {
				const float a = y.from * slen, b = y.to * slen;
				if (y.place != place || u < a || u > b || b - a < .01f) continue;
				Pic& p = y.kind ? picture(y.file) : word(y);
				if (!p.srv) continue;
				const float t = u - a, left = b - u, inT = std::min(1.f, t / .22f), outT = std::min(1.f, left / .15f);
				float size = y.size, x = .5f + y.x * .5f, yy = .5f + y.y * .5f, alpha = y.alpha * ease(outT), show = 2;
				if (y.anchor == AtBall && ball) x = bx + y.x * .5f, yy = by + y.y * .5f;
				if (y.anchor == AtCar && car) x = cx + y.x * .5f, yy = cy + y.y * .5f;
				switch (y.anim) {
				case Pop: size *= 1 + .9f * std::pow(1 - inT, 3.f) + .05f * t / (b - a), alpha *= ease(inT); break;
				case Rise: yy += .09f * std::pow(1 - inT, 2.f), alpha *= ease(inT); break;
				case Type: show = t / std::max(.15f, (b - a) * .55f); break;
				case Pulse: size *= 1 + .05f * std::sin(t * 9) + .12f * m.beat, alpha *= ease(inT); break;
				case Through: {
					const float q = t / (b - a);
					size *= .25f + 3.4f * q * q * q + .75f * q, alpha *= ease(q * 5) * ease((1 - q) * 4);
					break;
				}
				default: break;
				}
				PieceNumbers q{};
				const float hw = size * .5f * shape, hh = hw / p.shape, r = y.turn * 3.14159265f / 180;
				q.p[0] = {x, yy, hw, hh};
				q.p[1] = {std::cos(r), std::sin(r), alpha * share, y.glow};
				q.p[2] = of(y.color, float(y.kind)), q.p[3] = of(y.edge, float(y.place));
				q.p[4] = {0, 0, 0, show};
				if (y.place == InWorld) {
					// a sign in the arena: it stands behind the ball (or in the middle) and looks at where the camera began
					const V3 mid = y.anchor == Screen ? V3{0, y.x * 4000, 700 - y.y * 700} : v.ball;
					const V3 to{v.fwd.x, v.fwd.y, 0};
					const float ln = std::max(.01f, std::sqrt(dot(to, to))), big = y.size * 2600;
					const V3 f{to.x / ln, to.y / ln, 0}, ri{-f.y, f.x, 0};
					const float behind = y.anchor == Screen ? 0.f : 500.f;
					q.p[4] = {mid.x + f.x * behind, mid.y + f.y * behind, mid.z, show}, q.p[5] = of(ri, big), q.p[6] = {0, 0, 1, big / p.shape};
				}
				ctx->UpdateSubresource(s_->cb2, 0, nullptr, &q, 0, 0);
				srv(8, p.srv);
				pass(to, s_->piece, true);
			}
	};
	const bool changing = m.before && m.t < 1 && now.trans != Cut;
	for (int i = changing ? 0 : 1; i < 2; i++) {
		const Scene& s = i ? now : was;
		Target& to = changing ? s_->side[i] : s_->comp;
		// what is drawn into the hole is only the world: car and ball stay where they are
		n.post = {float(i), !i && (now.trans == Portal || now.trans == Swirl) ? 1.f : 0.f, 0, 0}, put();
		srv(0, color);
		const bool some = (i ? pieces - int(n.cnt.z) : int(n.cnt.z)) > 0;
		making_ = false;
		if (ready(s.look.world, some)) pass(to, s_->paint[s.look.world * 2 + (some ? 1 : 0)], false);
		else if (making_ = true, ready(0, false)) pass(to, s_->paint[0], false);  // the real arena until it is there
		layers(to, s, i ? m.u : m.uBefore, 1);
	}
	if (changing) {
		ctx->OMSetRenderTargets(0, nullptr, nullptr), srv(9, s_->side[0].s), srv(10, s_->side[1].s);
		pass(s_->comp, s_->mix, false);
	}
	n.post = {zz, sx, sy, roll}, put();
	srv(0, nullptr), ctx->OMSetRenderTargets(0, nullptr, nullptr), srv(0, s_->comp.s);
	const F4 end = n.post;
	pass(s_->l1, s_->bright, false);
	for (int i = 0; i < 2; i++) {
		const float step = i ? 2.4f : 1.f;
		srv(7, s_->l1.s), n.post = {step / s_->l1.w, 0, 0, 0}, put(), pass(s_->l2, s_->blur, false);
		srv(7, nullptr), ctx->OMSetRenderTargets(0, nullptr, nullptr);
		srv(7, s_->l2.s), n.post = {0, step / s_->l1.h, 0, 0}, put(), pass(s_->l1, s_->blur, false);
		srv(7, nullptr), ctx->OMSetRenderTargets(0, nullptr, nullptr);
	}
	n.post = end, put(), srv(2, s_->l1.s);
	pass(s_->out, s_->post, false);
	ID3D11ShaderResourceView* none[kViews] = {};
	ctx->PSSetShaderResources(0, kViews, none);
	// what nobody used for long goes
	for (auto it = pics_.begin(); it != pics_.end();) {
		if (turn_ - it->second.used > 1800) drop(it->second.srv), it = pics_.erase(it);
		else ++it;
	}
	return s_->out.s;
}

/** every point of the small picture is the middle of all points it stands for */
static const char kSmall[] = "Texture2D t : register(t0); SamplerState l : register(s0); cbuffer C : register(b1) { float4 at, step; };\n"
                             "float4 psSmall(float4 p : SV_Position, float2 uv : TEXCOORD) : SV_Target { float3 c = 0; float2 u = at.xy + uv * at.zw;\n"
                             "[loop] for (int y = 0; y < 6; y++) for (int x = 0; x < 6; x++) c += t.SampleLevel(l, u + (float2(x, y) / 6 - 5. / 12) * step.xy, 0).rgb; return float4(c / 36, 1); }";

bool Painter::keep(ID3D11DeviceContext* ctx, int i, int cell, int cw, int ch, ID3D11ShaderResourceView* from, float u0, float v0, float u1, float v1) {
	if (!from || i < 0 || i > 1 || cell < 0 || cw < 8 || ch < 8 || !start(ctx)) return false;
	if (!sheetFor(i, cw, ch)) return false;
	Target& to = s_->sheet[i];
	const Sheet& sh = sheets_[i];
	if (cell >= sh.cols * sh.rows) return false;
	if (!s_->shrink) {
		ID3DBlob *c = nullptr, *e = nullptr;
		if (SUCCEEDED(s_->compile(kSmall, sizeof kSmall - 1, nullptr, nullptr, nullptr, "psSmall", "ps_5_0", 0, 0, &c, &e))) s_->dev->CreatePixelShader(c->GetBufferPointer(), c->GetBufferSize(), nullptr, &s_->shrink);
		else log_ += std::string("psSmall: ") + (e ? static_cast<const char*>(e->GetBufferPointer()) : "?") + "\n";
		drop(c), drop(e);
		if (!s_->shrink) return false;
	}
	Kept kept(ctx);
	PieceNumbers q{};
	q.p[0] = {u0, v0, u1 - u0, v1 - v0}, q.p[1] = {(u1 - u0) / float(cw), (v1 - v0) / float(ch), 0, 0};
	ctx->UpdateSubresource(s_->cb2, 0, nullptr, &q, 0, 0);
	ctx->GSSetShader(nullptr, nullptr, 0), ctx->HSSetShader(nullptr, nullptr, 0), ctx->DSSetShader(nullptr, nullptr, 0), ctx->IASetInputLayout(nullptr);
	ctx->VSSetShader(s_->vs, nullptr, 0), ctx->PSSetShader(s_->shrink, nullptr, 0), ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST), ctx->RSSetState(s_->ras), ctx->OMSetDepthStencilState(s_->ds, 0);
	const float zero[4] = {};
	ctx->OMSetBlendState(s_->none, zero, ~0u), ctx->PSSetSamplers(0, 1, &s_->lin), ctx->PSSetConstantBuffers(1, 1, &s_->cb2);
	ID3D11ShaderResourceView* none[kViews] = {};
	ctx->PSSetShaderResources(0, kViews, none);
	ctx->OMSetRenderTargets(1, &to.r, nullptr);
	ctx->PSSetShaderResources(0, 1, &from);
	const D3D11_VIEWPORT vp{float(cell % sh.cols * cw), float(cell / sh.cols * ch), float(cw), float(ch), 0, 1};
	ctx->RSSetViewports(1, &vp);
	ctx->Draw(3, 0);
	ctx->PSSetShaderResources(0, 1, none);
	return true;
}
bool Painter::sheetFor(int i, int cw, int ch) {
	Sheet& sh = sheets_[i];
	if (sh.cw == cw && sh.ch == ch) return true;
	const int w = 2048, h = i ? 1024 : 1536;
	sh = Sheet{};
	Target& to = s_->sheet[i];
	if (!to.make(s_->dev, w, h, DXGI_FORMAT_B8G8R8A8_UNORM)) return false;
	sh = {to.s, cw, ch, w / cw, h / ch};
	return true;
}
bool Painter::fill(ID3D11DeviceContext* ctx, int i, int cw, int ch, const unsigned char* px, int w, int h) {
	if (!px || w != 2048 || h > (i ? 1024 : 1536) || !start(ctx) || !sheetFor(i, cw, ch)) return false;
	const D3D11_BOX box{0, 0, 0, UINT(w), UINT(h), 1};
	ctx->UpdateSubresource(s_->sheet[i].t, 0, &box, px, UINT(w) * 4, 0);
	return true;
}
Painter::Sheet Painter::sheet(int i) const { return s_ ? sheets_[i] : Sheet{}; }
ID3D11Texture2D* Painter::sheetTexture(int i) const { return s_ ? s_->sheet[i].t : nullptr; }
float Painter::shapeOf(const Layer& l) const {
	const auto it = pics_.find(l.kind ? "f:" + l.file : "t:" + l.font + "\n" + l.text);
	return it != pics_.end() && it->second.srv ? it->second.shape : 0;
}

ID3D11ShaderResourceView* Painter::view() const { return s_ ? s_->out.s : nullptr; }

std::string Painter::takeLog() {
	std::string o;
	o.swap(log_);
	return o;
}

void Painter::release() {
	if (!s_) return;
	for (auto& p : pics_) drop(p.second.srv);
	pics_.clear();
	for (Target* t : {&s_->m, &s_->b1, &s_->b2, &s_->comp, &s_->out, &s_->side[0], &s_->side[1], &s_->l1, &s_->l2, &s_->other.m, &s_->other.b1, &s_->other.b2, &s_->other.comp, &s_->other.out, &s_->other.side[0], &s_->other.side[1], &s_->other.l1, &s_->other.l2, &s_->sheet[0], &s_->sheet[1]}) t->clear();
	sheets_[0] = sheets_[1] = Sheet{};
	for (auto& p : s_->paint) drop(p.second);
	drop(s_->vs), drop(s_->mask), drop(s_->blur), drop(s_->mix), drop(s_->bright), drop(s_->piece), drop(s_->post), drop(s_->shrink), drop(s_->cb), drop(s_->cb2), drop(s_->cb3), drop(s_->lin), drop(s_->wrap), drop(s_->over), drop(s_->none), drop(s_->ras), drop(s_->ds);
	if (s_->gdi) Gdiplus::GdiplusShutdown(s_->gdi);
	drop(s_->dev);
	delete s_;
	s_ = nullptr;
	out_ = nullptr;
}

}  // namespace montage
