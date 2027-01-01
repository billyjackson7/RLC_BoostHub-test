// A graphics card's context as a game leaves it in the middle of a picture: something in every corner of it, far beyond the
// slots we use ourselves. For the self tests and the bench (tools/anim_bench.cpp): whoever draws in between has to leave
// all of it as it was, or Rocket League draws on with a texture missing, and that is a flicker.
#pragma once

#include <d3d11_1.h>
#include <d3dcommon.h>

#include <cstring>
#include <functional>
#include <memory>
#include <vector>

#include "anim_gpu.h"

namespace gamelike {

inline ID3DBlob* shader(const char* text, const char* name, const char* model) {
	HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);
	using Compile = HRESULT(WINAPI*)(LPCVOID, SIZE_T, LPCSTR, const D3D_SHADER_MACRO*, ID3DInclude*, LPCSTR, LPCSTR, UINT, UINT, ID3DBlob**, ID3DBlob**);
	const auto compile = lib ? reinterpret_cast<Compile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
	ID3DBlob *code = nullptr, *err = nullptr;
	if (compile) compile(text, std::strlen(text), nullptr, nullptr, nullptr, name, model, 0, 0, &code, &err);
	if (err) err->Release();
	return code;
}

struct Context {
	ID3D11Device* dev;
	ID3D11DeviceContext* ctx;
	std::vector<IUnknown*> own;
	bool pieces = false;  // this card takes numbers as a piece of a bigger buffer

	template <class T>
	T* keep(T* x) {
		if (x) own.push_back(x);
		return x;
	}
	ID3D11Texture2D* texture(UINT w, UINT h, DXGI_FORMAT f, UINT bind) {
		D3D11_TEXTURE2D_DESC d{};
		d.Width = w, d.Height = h, d.MipLevels = d.ArraySize = 1, d.Format = f, d.SampleDesc.Count = 1, d.BindFlags = bind;
		ID3D11Texture2D* t = nullptr;
		dev->CreateTexture2D(&d, nullptr, &t);
		return keep(t);
	}
	ID3D11RenderTargetView* target(ID3D11Texture2D* t) {
		ID3D11RenderTargetView* v = nullptr;
		dev->CreateRenderTargetView(t, nullptr, &v);
		return keep(v);
	}
	ID3D11Buffer* buffer(UINT bytes, UINT bind) {
		D3D11_BUFFER_DESC d{};
		d.ByteWidth = bytes, d.BindFlags = bind;
		ID3D11Buffer* b = nullptr;
		dev->CreateBuffer(&d, nullptr, &b);
		return keep(b);
	}

	/** decal: a texture the game reads while ours draws into it; writes: the pixel shader writes into a texture of its own */
	Context(ID3D11Device* device, ID3D11DeviceContext* context, ID3D11ShaderResourceView* decal, bool writes) : dev(device), ctx(context) {
		const char text[] = R"(
struct P { float4 pos : SV_Position; };
struct C { float e[3] : SV_TessFactor; float i : SV_InsideTessFactor; };
float4 plain(float3 p : PLACE) : SV_Position { return float4(p, 1); }
[maxvertexcount(3)] void gs(triangle P p[3], inout TriangleStream<P> o) { for (int i = 0; i < 3; i++) o.Append(p[i]); }
C each() { C c; c.e[0] = c.e[1] = c.e[2] = c.i = 1; return c; }
[domain("tri")][partitioning("integer")][outputtopology("triangle_cw")][outputcontrolpoints(3)][patchconstantfunc("each")]
P hs(InputPatch<P, 3> p, uint i : SV_OutputControlPointID) { return p[i]; }
[domain("tri")] P ds(C c, float3 w : SV_DomainLocation, const OutputPatch<P, 3> p) { P o; o.pos = p[0].pos * w.x + p[1].pos * w.y + p[2].pos * w.z; return o; }
float4 ps() : SV_Target { return float4(0, 1, 0, 1); }
[numthreads(1, 1, 1)] void cs() {}
)";
		ID3D11VertexShader* vs = nullptr;
		ID3D11PixelShader* ps = nullptr;
		ID3D11GeometryShader* gs = nullptr;
		ID3D11HullShader* hs = nullptr;
		ID3D11DomainShader* ds = nullptr;
		ID3D11ComputeShader* cs = nullptr;
		ID3D11InputLayout* layout = nullptr;
		if (ID3DBlob* b = shader(text, "plain", "vs_5_0")) {
			const D3D11_INPUT_ELEMENT_DESC in{"PLACE", 0, DXGI_FORMAT_R32G32B32_FLOAT, 0, 0, D3D11_INPUT_PER_VERTEX_DATA, 0};
			dev->CreateVertexShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &vs), dev->CreateInputLayout(&in, 1, b->GetBufferPointer(), b->GetBufferSize(), &layout), b->Release();
		}
		if (ID3DBlob* b = shader(text, "ps", "ps_5_0")) dev->CreatePixelShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &ps), b->Release();
		if (ID3DBlob* b = shader(text, "gs", "gs_5_0")) dev->CreateGeometryShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &gs), b->Release();
		if (ID3DBlob* b = shader(text, "hs", "hs_5_0")) dev->CreateHullShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &hs), b->Release();
		if (ID3DBlob* b = shader(text, "ds", "ds_5_0")) dev->CreateDomainShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &ds), b->Release();
		if (ID3DBlob* b = shader(text, "cs", "cs_5_0")) dev->CreateComputeShader(b->GetBufferPointer(), b->GetBufferSize(), nullptr, &cs), b->Release();
		ctx->VSSetShader(keep(vs), nullptr, 0), ctx->PSSetShader(keep(ps), nullptr, 0), ctx->GSSetShader(keep(gs), nullptr, 0), ctx->HSSetShader(keep(hs), nullptr, 0), ctx->DSSetShader(keep(ds), nullptr, 0), ctx->CSSetShader(keep(cs), nullptr, 0);

		// what is drawn into: two targets, a depth, and a texture the pixel shader writes into
		ID3D11RenderTargetView* rt[2];
		for (auto& r : rt) r = target(texture(256, 256, DXGI_FORMAT_B8G8R8A8_UNORM, D3D11_BIND_RENDER_TARGET));
		ID3D11DepthStencilView* dsv = nullptr;
		dev->CreateDepthStencilView(texture(256, 256, DXGI_FORMAT_D24_UNORM_S8_UINT, D3D11_BIND_DEPTH_STENCIL), nullptr, &dsv), keep(dsv);
		ID3D11UnorderedAccessView* uav = nullptr;
		dev->CreateUnorderedAccessView(texture(256, 256, DXGI_FORMAT_R32_UINT, D3D11_BIND_UNORDERED_ACCESS), nullptr, &uav), keep(uav);
		if (writes) ctx->OMSetRenderTargetsAndUnorderedAccessViews(2, rt, dsv, 3, 1, &uav, nullptr);
		else ctx->OMSetRenderTargets(2, rt, dsv);

		// what is read, by every stage and far up
		ctx->PSSetShaderResources(3, 1, &decal), ctx->PSSetShaderResources(20, 1, &decal), ctx->PSSetShaderResources(100, 1, &decal);
		ctx->VSSetShaderResources(1, 1, &decal), ctx->VSSetShaderResources(40, 1, &decal);
		ctx->GSSetShaderResources(5, 1, &decal), ctx->HSSetShaderResources(0, 1, &decal), ctx->DSSetShaderResources(7, 1, &decal), ctx->CSSetShaderResources(2, 1, &decal);

		D3D11_FEATURE_DATA_D3D11_OPTIONS o{};
		ID3D11DeviceContext1* c1 = nullptr;
		ctx->QueryInterface(__uuidof(ID3D11DeviceContext1), reinterpret_cast<void**>(&c1));
		pieces = c1 && SUCCEEDED(dev->CheckFeatureSupport(D3D11_FEATURE_D3D11_OPTIONS, &o, sizeof o)) && o.ConstantBufferOffsetting;
		for (UINT i = 0; i < 3; i++) {
			ID3D11Buffer* b = buffer(1024, D3D11_BIND_CONSTANT_BUFFER);
			ctx->VSSetConstantBuffers(i, 1, &b), ctx->PSSetConstantBuffers(i, 1, &b);
			const UINT from = 16, count = 32;
			if (!i && pieces) c1->VSSetConstantBuffers1(0, 1, &b, &from, &count), c1->PSSetConstantBuffers1(0, 1, &b, &from, &count);
		}
		if (c1) c1->Release();
		D3D11_SAMPLER_DESC sd{};
		sd.Filter = D3D11_FILTER_ANISOTROPIC, sd.AddressU = sd.AddressV = sd.AddressW = D3D11_TEXTURE_ADDRESS_MIRROR, sd.MaxAnisotropy = 4, sd.ComparisonFunc = D3D11_COMPARISON_NEVER;
		ID3D11SamplerState* sm = nullptr;
		dev->CreateSamplerState(&sd, &sm), keep(sm);
		for (UINT i : {0u, 1u, 9u}) ctx->VSSetSamplers(i, 1, &sm), ctx->PSSetSamplers(i, 1, &sm);

		ID3D11Buffer *vb = buffer(256, D3D11_BIND_VERTEX_BUFFER), *ib = buffer(256, D3D11_BIND_INDEX_BUFFER), *so = buffer(256, D3D11_BIND_STREAM_OUTPUT);
		const UINT stride = 12, off = 12;
		ctx->IASetVertexBuffers(0, 1, &vb, &stride, &off), ctx->IASetIndexBuffer(ib, DXGI_FORMAT_R16_UINT, 4), ctx->IASetInputLayout(keep(layout));
		ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_3_CONTROL_POINT_PATCHLIST), ctx->SOSetTargets(1, &so, &off);
		const D3D11_VIEWPORT vp[2] = {{3, 4, 200, 100, 0, .5f}, {0, 0, 10, 10, 0, 1}};
		const D3D11_RECT rc[2] = {{1, 2, 30, 40}, {5, 6, 7, 8}};
		ctx->RSSetViewports(2, vp), ctx->RSSetScissorRects(2, rc);
		D3D11_RASTERIZER_DESC rd{};
		rd.FillMode = D3D11_FILL_WIREFRAME, rd.CullMode = D3D11_CULL_FRONT, rd.DepthClipEnable = TRUE;
		ID3D11RasterizerState* rs = nullptr;
		dev->CreateRasterizerState(&rd, &rs), ctx->RSSetState(keep(rs));
		D3D11_BLEND_DESC bd{};
		bd.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_RED;
		ID3D11BlendState* bs = nullptr;
		dev->CreateBlendState(&bd, &bs);
		const float factor[4] = {.1f, .2f, .3f, .4f};
		ctx->OMSetBlendState(keep(bs), factor, 0x0f0f);
		D3D11_DEPTH_STENCIL_DESC dd{};
		dd.DepthEnable = TRUE, dd.DepthFunc = D3D11_COMPARISON_GREATER, dd.DepthWriteMask = D3D11_DEPTH_WRITE_MASK_ALL;
		ID3D11DepthStencilState* dss = nullptr;
		dev->CreateDepthStencilState(&dd, &dss), ctx->OMSetDepthStencilState(keep(dss), 7);
		// and it draws only if something was seen, which nothing was
		const D3D11_QUERY_DESC qd{D3D11_QUERY_OCCLUSION_PREDICATE, 0};
		ID3D11Predicate* only = nullptr;
		dev->CreatePredicate(&qd, &only), keep(only);
		if (only) ctx->Begin(only), ctx->End(only), ctx->SetPredication(only, FALSE);
	}
	~Context() {
		ctx->ClearState();
		for (IUnknown* x : own) x->Release();
	}
	Context(const Context&) = delete;
	Context& operator=(const Context&) = delete;
};

/** a decal that looks another way at every moment */
inline std::shared_ptr<rlcc::anim::Moves> decal() {
	auto d = std::make_shared<rlcc::anim::Design>();
	d->side = 64, d->loop = 1.f;
	d->text = "vec3 design(vec2 uv, float at, float soft) { return vec3(at, uv.x, uv.y); }";
	auto m = std::make_shared<rlcc::anim::Moves>();
	m->design = d, m->program = rlcc::anim::program(*d);
	return m;
}
/** worn by a car in the picture */
inline rlcc::anim::Want worn(const char* key, ID3D11Texture2D* t, const std::shared_ptr<rlcc::anim::Moves>& m) {
	rlcc::anim::Want w;
	w.key = key, w.texture = t, w.moves = m;
	return w;
}
/** the game's own texture for it */
inline ID3D11Texture2D* decalTexture(ID3D11Device* dev, UINT side) {
	D3D11_TEXTURE2D_DESC d{};
	d.Width = d.Height = side, d.MipLevels = d.ArraySize = 1, d.Format = DXGI_FORMAT_B8G8R8A8_TYPELESS, d.SampleDesc.Count = 1, d.BindFlags = D3D11_BIND_SHADER_RESOURCE | D3D11_BIND_RENDER_TARGET;
	const std::vector<uint32_t> px(static_cast<size_t>(side) * side, 0xFF14101Eu);
	const D3D11_SUBRESOURCE_DATA s{px.data(), side * 4, 0};
	ID3D11Texture2D* t = nullptr;
	dev->CreateTexture2D(&d, &s, &t);
	return t;
}
inline ID3D11ShaderResourceView* decalView(ID3D11Device* dev, ID3D11Texture2D* t) {
	D3D11_SHADER_RESOURCE_VIEW_DESC v{};
	v.Format = DXGI_FORMAT_B8G8R8A8_UNORM_SRGB, v.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, v.Texture2D.MipLevels = 1;
	ID3D11ShaderResourceView* r = nullptr;
	dev->CreateShaderResourceView(t, &v, &r);
	return r;
}
/** what is in a texture, four bytes a point */
inline std::vector<uint8_t> pixels(ID3D11Device* dev, ID3D11DeviceContext* ctx, ID3D11Texture2D* t) {
	D3D11_TEXTURE2D_DESC d;
	t->GetDesc(&d);
	d.Usage = D3D11_USAGE_STAGING, d.BindFlags = 0, d.CPUAccessFlags = D3D11_CPU_ACCESS_READ, d.MiscFlags = 0;
	ID3D11Texture2D* y = nullptr;
	dev->CreateTexture2D(&d, nullptr, &y), ctx->CopyResource(y, t);
	D3D11_MAPPED_SUBRESOURCE m{};
	std::vector<uint8_t> out(static_cast<size_t>(d.Width) * d.Height * 4);
	if (SUCCEEDED(ctx->Map(y, 0, D3D11_MAP_READ, 0, &m))) {
		for (UINT r = 0; r < d.Height; r++) std::memcpy(&out[static_cast<size_t>(r) * d.Width * 4], static_cast<uint8_t*>(m.pData) + static_cast<size_t>(r) * m.RowPitch, static_cast<size_t>(d.Width) * 4);
		ctx->Unmap(y, 0);
	}
	y->Release();
	return out;
}
/** the same of a depth laid flat; empty: there is none */
inline std::vector<float> depths(ID3D11Device* dev, ID3D11DeviceContext* ctx, ID3D11ShaderResourceView* v) {
	if (!v) return {};
	ID3D11Resource* r = nullptr;
	v->GetResource(&r);
	const auto b = pixels(dev, ctx, static_cast<ID3D11Texture2D*>(r));
	r->Release();
	std::vector<float> out(b.size() / 4);
	std::memcpy(out.data(), b.data(), b.size());
	return out;
}

/** pictures drawn in the order Rocket League draws them: into the arena with its depth, away from it and back, several
 *  times, then the HUD into the finished picture with the same depth behind it */
struct Pictures {
	static constexpr UINT w = 256, h = 144;
	static constexpr int kTurns = 5;
	ID3D11Device* dev;
	ID3D11DeviceContext* ctx;
	std::vector<IUnknown*> own;
	ID3D11RenderTargetView *scene, *shadow, *shown;
	ID3D11Texture2D* screen;
	ID3D11DepthStencilView* depth = nullptr;

	ID3D11Texture2D* texture(DXGI_FORMAT f, UINT bind) {
		D3D11_TEXTURE2D_DESC d{};
		d.Width = w, d.Height = h, d.MipLevels = d.ArraySize = 1, d.Format = f, d.SampleDesc.Count = 1, d.BindFlags = bind;
		ID3D11Texture2D* t = nullptr;
		dev->CreateTexture2D(&d, nullptr, &t), own.push_back(t);
		return t;
	}
	ID3D11RenderTargetView* target(ID3D11Texture2D* t) {
		ID3D11RenderTargetView* v = nullptr;
		dev->CreateRenderTargetView(t, nullptr, &v), own.push_back(v);
		return v;
	}
	Pictures(ID3D11Device* d, ID3D11DeviceContext* c) : dev(d), ctx(c) {
		const auto colour = [&] { return texture(DXGI_FORMAT_B8G8R8A8_UNORM, D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE); };
		scene = target(colour()), shadow = target(colour()), screen = colour(), shown = target(screen);
		D3D11_DEPTH_STENCIL_VIEW_DESC v{};
		v.Format = DXGI_FORMAT_D24_UNORM_S8_UINT, v.ViewDimension = D3D11_DSV_DIMENSION_TEXTURE2D;
		dev->CreateDepthStencilView(texture(DXGI_FORMAT_R24G8_TYPELESS, D3D11_BIND_DEPTH_STENCIL | D3D11_BIND_SHADER_RESOURCE), &v, &depth), own.push_back(depth);
	}
	~Pictures() {
		ctx->ClearState();
		for (IUnknown* x : own) x->Release();
	}
	Pictures(const Pictures&) = delete;
	Pictures& operator=(const Pictures&) = delete;
	static int steps() { return kTurns * 2 + 2; }
	/** one picture; before its step `at` somebody else draws */
	void draw(int at, const std::function<void()>& other) {
		const D3D11_VIEWPORT all{0, 0, static_cast<float>(w), static_cast<float>(h), 0, 1};
		for (int i = 0; i < steps(); i++) {
			if (i == at) other();
			if (i == kTurns * 2) ctx->OMSetRenderTargets(1, &shown, depth);      // the HUD
			else if (i > kTurns * 2) ctx->OMSetRenderTargets(1, &shown, nullptr);  // and what comes last
			else if (i % 2) ctx->OMSetRenderTargets(1, &shadow, nullptr);
			else {
				// every time something nearer has come into it
				ctx->OMSetRenderTargets(1, &scene, depth);
				ctx->ClearDepthStencilView(depth, D3D11_CLEAR_DEPTH, .9f - .05f * static_cast<float>(i / 2), 0);
			}
			ctx->RSSetViewports(1, &all);
		}
	}
};

/** stands where depth.cpp and montage/grab.cpp stand: is it still there after somebody drew? */
struct Watch {
	using SetTargets = void(STDMETHODCALLTYPE*)(ID3D11DeviceContext*, UINT, ID3D11RenderTargetView* const*, ID3D11DepthStencilView*);
	static constexpr int kAt = 33;
	static SetTargets& was() {
		static SetTargets f = nullptr;
		return f;
	}
	static void STDMETHODCALLTYPE mine(ID3D11DeviceContext* c, UINT n, ID3D11RenderTargetView* const* rt, ID3D11DepthStencilView* ds) { was()(c, n, rt, ds); }
	void** table;
	explicit Watch(ID3D11DeviceContext* c) : table(*reinterpret_cast<void***>(c)) {
		was() = reinterpret_cast<SetTargets>(table[kAt]);
		put(reinterpret_cast<void*>(&mine));
	}
	~Watch() { put(reinterpret_cast<void*>(was())); }
	bool stands(ID3D11DeviceContext* c) const { return *reinterpret_cast<void***>(c) == table && table[kAt] == reinterpret_cast<void*>(&mine); }
	void put(void* f) {
		DWORD old = 0;
		VirtualProtect(&table[kAt], sizeof(void*), PAGE_READWRITE, &old);
		table[kAt] = f;
		VirtualProtect(&table[kAt], sizeof(void*), old, &old);
	}
};

}  // namespace gamelike
