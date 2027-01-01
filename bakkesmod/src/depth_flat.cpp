// See depth_flat.h.
#include "depth_flat.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include <windows.h>
#include <d3d11.h>
#include <d3dcommon.h>

#include "goalfx_kept.h"

namespace rlcc {
namespace depth {

namespace {
template <class T>
void drop1(T*& p) {
	if (p) p->Release();
	p = nullptr;
}

const char kText[] = R"(
#if SAMPLES > 1
#define TEX Texture2DMS<float>
#define AT(t) t.Load(at, 0)
#else
#define TEX Texture2D<float>
#define AT(t) t.Load(int3(at, 0))
#endif
TEX c0 : register(t0); TEX c1 : register(t1); TEX c2 : register(t2); TEX c3 : register(t3);
TEX c4 : register(t4); TEX c5 : register(t5); TEX c6 : register(t6); TEX c7 : register(t7);
// part: left, top, width, height in the game's pixels; more: 1 / size of what comes out, how many copies
cbuffer Numbers : register(b0) { float4 part; float4 more; };
float4 vs(uint id : SV_VertexID) : SV_Position { return float4((id == 1) ? 3 : -1, (id == 2) ? -3 : 1, 0, 1); }
// the nearest of all; 0 is no depth of the game (nothing stands in the lens)
float nearer(float a, float b) { return b > 0 && b < a ? b : a; }
float4 ps(float4 pos : SV_Position) : SV_Target {
  int2 at = int2(part.xy + pos.xy * more.xy * part.zw);
  float d = nearer(1, AT(c0)); int n = (int)more.z;
  if (n > 1) d = nearer(d, AT(c1));
  if (n > 2) d = nearer(d, AT(c2));
  if (n > 3) d = nearer(d, AT(c3));
  if (n > 4) d = nearer(d, AT(c4));
  if (n > 5) d = nearer(d, AT(c5));
  if (n > 6) d = nearer(d, AT(c6));
  if (n > 7) d = nearer(d, AT(c7));
  return float4(d, 0, 0, 1);
}
)";
struct Numbers {
	float part[4], more[4];
};
}  // namespace

bool formats(int format, int* copy, int* view) {
	switch (format) {
	case DXGI_FORMAT_R24G8_TYPELESS:
	case DXGI_FORMAT_D24_UNORM_S8_UINT: *copy = DXGI_FORMAT_R24G8_TYPELESS, *view = DXGI_FORMAT_R24_UNORM_X8_TYPELESS; return true;
	case DXGI_FORMAT_R32G8X24_TYPELESS:
	case DXGI_FORMAT_D32_FLOAT_S8X24_UINT: *copy = DXGI_FORMAT_R32G8X24_TYPELESS, *view = DXGI_FORMAT_R32_FLOAT_X8X24_TYPELESS; return true;
	case DXGI_FORMAT_R32_TYPELESS:
	case DXGI_FORMAT_D32_FLOAT: *copy = DXGI_FORMAT_R32_TYPELESS, *view = DXGI_FORMAT_R32_FLOAT; return true;
	default: return false;
	}
}

bool copyLike(ID3D11Device* dev, ID3D11Texture2D* game, ID3D11Texture2D** copy, ID3D11ShaderResourceView** view) {
	D3D11_TEXTURE2D_DESC d;
	game->GetDesc(&d);
	int c = 0, v = 0;
	if (!formats(static_cast<int>(d.Format), &c, &v)) return false;
	d.Format = static_cast<DXGI_FORMAT>(c), d.Usage = D3D11_USAGE_DEFAULT, d.CPUAccessFlags = 0, d.MiscFlags = 0;
	// (several samples per pixel: Direct3D only makes what can be drawn into)
	d.BindFlags = D3D11_BIND_SHADER_RESOURCE | (d.SampleDesc.Count > 1 ? D3D11_BIND_DEPTH_STENCIL : 0);
	if (FAILED(dev->CreateTexture2D(&d, nullptr, copy))) return false;
	D3D11_SHADER_RESOURCE_VIEW_DESC s{};
	s.Format = static_cast<DXGI_FORMAT>(v);
	s.ViewDimension = d.SampleDesc.Count > 1 ? D3D11_SRV_DIMENSION_TEXTURE2DMS : D3D11_SRV_DIMENSION_TEXTURE2D;
	if (d.SampleDesc.Count == 1) s.Texture2D.MipLevels = 1;
	if (SUCCEEDED(dev->CreateShaderResourceView(*copy, &s, view))) return true;
	drop1(*copy);
	return false;
}

bool partOf(float vx, float vy, float vw, float vh, float tw, float th, float shape, Part* out) {
	if (!(vw > 0 && vh > 0 && tw > 0 && th > 0) || vx < 0 || vy < 0 || vx + vw > tw + 1 || vy + vh > th + 1) return false;
	if (vw < tw * .4f || std::fabs(vw / vh - shape) > shape * .03f) return false;
	*out = {vx / tw, vy / th, std::min(1.f, vw / tw), std::min(1.f, vh / th)};
	return true;
}

bool Plain::make(ID3D11Device* dev, int width, int height) {
	if (tex && w == width && h == height) return true;
	drop();
	D3D11_TEXTURE2D_DESC d{};
	d.Width = static_cast<UINT>(width), d.Height = static_cast<UINT>(height), d.MipLevels = d.ArraySize = 1, d.Format = DXGI_FORMAT_R32_FLOAT, d.SampleDesc.Count = 1;
	d.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
	if (FAILED(dev->CreateTexture2D(&d, nullptr, &tex)) || FAILED(dev->CreateRenderTargetView(tex, nullptr, &to)) || FAILED(dev->CreateShaderResourceView(tex, nullptr, &view))) return drop(), false;
	w = width, h = height;
	return true;
}
void Plain::drop() { drop1(view), drop1(to), drop1(tex), w = h = 0; }

bool Small::ask(ID3D11DeviceContext* ctx, const Plain& from) {
	if (!from.tex) return false;
	if (!back_ || w_ != from.w || h_ != from.h) {
		drop();
		ID3D11Device* dev = nullptr;
		ctx->GetDevice(&dev);
		D3D11_TEXTURE2D_DESC d;
		from.tex->GetDesc(&d);
		d.Usage = D3D11_USAGE_STAGING, d.BindFlags = 0, d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
		const bool ok = SUCCEEDED(dev->CreateTexture2D(&d, nullptr, &back_));
		dev->Release();
		if (!ok) return false;
		w_ = from.w, h_ = from.h;
	}
	ctx->CopyResource(back_, from.tex);
	return waiting_ = true;
}
int Small::fetch(ID3D11DeviceContext* ctx, bool wait, std::vector<float>* out) {
	if (!waiting_) return -1;
	D3D11_MAPPED_SUBRESOURCE m{};
	const HRESULT hr = ctx->Map(back_, 0, D3D11_MAP_READ, wait ? 0 : D3D11_MAP_FLAG_DO_NOT_WAIT, &m);
	if (hr == DXGI_ERROR_WAS_STILL_DRAWING) return 0;
	waiting_ = false;
	if (FAILED(hr)) return -1;
	out->resize(static_cast<size_t>(w_) * h_);
	for (int y = 0; y < h_; y++) std::memcpy(&(*out)[static_cast<size_t>(y) * w_], static_cast<const char*>(m.pData) + static_cast<size_t>(m.RowPitch) * y, static_cast<size_t>(w_) * 4);
	ctx->Unmap(back_, 0);
	return 1;
}
void Small::drop() { drop1(back_), w_ = h_ = 0, waiting_ = false; }

ID3D11PixelShader* Flat::shader(int samples) {
	ID3D11PixelShader*& ps = samples > 1 ? many_ : one_;
	if (ps && (samples <= 1 || samples == manySamples_)) return ps;
	drop1(ps);
	// part of Windows since 8.1
	HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
	using Compile = HRESULT(WINAPI*)(LPCVOID, SIZE_T, LPCSTR, const D3D_SHADER_MACRO*, ID3DInclude*, LPCSTR, LPCSTR, UINT, UINT, ID3DBlob**, ID3DBlob**);
	auto compile = lib ? reinterpret_cast<Compile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
	const auto make = [&](const char* name, const char* model) {
		const D3D_SHADER_MACRO with[] = {{"SAMPLES", samples > 1 ? "2" : "1"}, {nullptr, nullptr}};
		ID3DBlob *code = nullptr, *err = nullptr;
		if (compile && FAILED(compile(kText, sizeof kText - 1, nullptr, with, nullptr, name, model, 0, 0, &code, &err))) log_ += std::string("depth: ") + (err ? static_cast<const char*>(err->GetBufferPointer()) : "?") + "\n";
		drop1(err);
		return code;
	};
	if (!vs_)
		if (ID3DBlob* c = make("vs", "vs_4_0")) dev_->CreateVertexShader(c->GetBufferPointer(), c->GetBufferSize(), nullptr, &vs_), c->Release();
	if (ID3DBlob* c = make("ps", samples > 1 ? "ps_4_1" : "ps_4_0")) dev_->CreatePixelShader(c->GetBufferPointer(), c->GetBufferSize(), nullptr, &ps), c->Release();
	manySamples_ = samples > 1 ? samples : manySamples_;
	return ps;
}

bool Flat::lay(ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* const* copies, int n, const Part& part, const Plain& to) {
	n = std::min(n, kMost);
	if (n < 1 || !copies[0] || !to.to) return false;
	ID3D11Device* dev = nullptr;
	ctx->GetDevice(&dev);
	if (dev != dev_) release(), dev_ = dev;
	else dev->Release();
	if (failed_) return false;
	ID3D11Resource* r = nullptr;
	copies[0]->GetResource(&r);
	ID3D11Texture2D* t = nullptr;
	r->QueryInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(&t)), r->Release();
	if (!t) return false;
	D3D11_TEXTURE2D_DESC d;
	t->GetDesc(&d), t->Release();
	ID3D11PixelShader* ps = shader(static_cast<int>(d.SampleDesc.Count));
	if (!cb_) {
		D3D11_BUFFER_DESC b{};
		b.ByteWidth = sizeof(Numbers), b.Usage = D3D11_USAGE_DEFAULT, b.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
		dev_->CreateBuffer(&b, nullptr, &cb_);
		D3D11_RASTERIZER_DESC ra{};
		ra.FillMode = D3D11_FILL_SOLID, ra.CullMode = D3D11_CULL_NONE, ra.DepthClipEnable = TRUE;
		dev_->CreateRasterizerState(&ra, &raster_);
		D3D11_DEPTH_STENCIL_DESC dd{};
		dev_->CreateDepthStencilState(&dd, &off_);
	}
	if (!ps || !vs_ || !cb_ || !raster_ || !off_) return failed_ = true, false;
	const Numbers num{{part.x * d.Width, part.y * d.Height, part.w * d.Width, part.h * d.Height}, {1.f / to.w, 1.f / to.h, static_cast<float>(n), 0}};
	const goalfx::Kept kept(ctx);
	ctx->UpdateSubresource(cb_, 0, nullptr, &num, 0, 0);
	const D3D11_VIEWPORT vp{0, 0, static_cast<float>(to.w), static_cast<float>(to.h), 0, 1};
	ID3D11ShaderResourceView* in[kMost] = {};
	std::copy(copies, copies + n, in);
	const float factor[4] = {};
	ctx->PSSetShaderResources(0, kMost, in);  // (first: what is read may still stand as what is drawn into)
	ctx->OMSetRenderTargets(1, &to.to, nullptr);
	ctx->PSSetShaderResources(0, kMost, in);
	ctx->RSSetViewports(1, &vp), ctx->RSSetState(raster_), ctx->OMSetBlendState(nullptr, factor, ~0u), ctx->OMSetDepthStencilState(off_, 0);
	ctx->IASetInputLayout(nullptr), ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
	ctx->VSSetShader(vs_, nullptr, 0), ctx->PSSetShader(ps, nullptr, 0), ctx->GSSetShader(nullptr, nullptr, 0), ctx->HSSetShader(nullptr, nullptr, 0), ctx->DSSetShader(nullptr, nullptr, 0);
	ctx->PSSetConstantBuffers(0, 1, &cb_);
	ctx->Draw(3, 0);
	ID3D11ShaderResourceView* none[kMost] = {};
	ctx->PSSetShaderResources(0, kMost, none);
	return true;
}

std::string Flat::takeLog() {
	std::string o;
	o.swap(log_);
	return o;
}
void Flat::release() {
	drop1(vs_), drop1(one_), drop1(many_), drop1(cb_), drop1(raster_), drop1(off_), drop1(dev_);
	failed_ = false, manySamples_ = 0;
}

}  // namespace depth
}  // namespace rlcc
