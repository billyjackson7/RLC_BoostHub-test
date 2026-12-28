// The graphics card's side of anim_gpu.h.
#include "anim_gpu.h"

#include <cmath>
#include <cstdio>
#include <cstring>

#include <windows.h>
#include <d3d11_1.h>
#include <d3dcommon.h>

namespace rlcc {
namespace anim {

namespace {

const char kShader[] = R"(
Texture2D<float4> still : register(t0);
Texture2D<float>  cover : register(t1);   // where the car is paint
Texture2D<float4> car   : register(t2);   // tail 0 .. nose 1, height, |side| (all in car lengths), known
Texture3D<float>  box   : register(t3);
SamplerState lin : register(s0);
SamplerState rep : register(s1);
cbuffer Now : register(b0) { float at; float side; float2 pad; };

float4 vsMain(uint i : SV_VertexID) : SV_Position { return float4(i == 1 ? 3 : -1, i == 2 ? -3 : 1, 0, 1); }

// noise ready made (noiseBox): it repeats itself after 8 cells. Moved along the car by whole boxes in one loop, the end
// is the beginning
float noise(float3 cell) { return box.SampleLevel(rep, cell / 8, 0); }
// a bright line where the noise crosses its middle, as wide as asked for but never finer than the picture
float vein(float n, float wide, float aa) {
  float d = abs(n - .5);
  return 1 - smoothstep(wide * .35, wide + aa, d);
}
float4 psMain(float4 pos : SV_Position) : SV_Target {
  float2 uv = pos.xy / side;
  float4 under = still.Load(int3(pos.xy, 0));
  float paint = cover.SampleLevel(lin, uv, 0);
  float3 p = car.SampleLevel(lin, uv, 0).xyz;
  float3 col = 0;
  [branch] if (paint > .004) {  // half of the picture is no car at all
  float soft = 2.2 / side;  // a point of the picture in car lengths, and how steep the noise gets
  // from the nose to the tail: three layers, the near one faster
  float bend = noise(float3(p.x * 3 + at * 8, p.y * 5, p.z * 5)) - .5;
  float3 q = p + float3(0, bend * .10, bend * .12);
  float deep = noise(float3(q.x * 4 + at * 8, q.y * 7, q.z * 7));
  float mid = noise(float3(q.x * 5 + at * 16, q.y * 13 + 7, q.z * 13));
  float near = noise(float3(q.x * 7 + at * 32, q.y * 22 + 3, q.z * 22 + 5));
  float a = vein(mid, .035, soft * 13), b = vein(near, .022, soft * 22), halo = 1 - smoothstep(0, .16, abs(mid - .5));
  col = lerp(float3(.03, .02, .10), float3(.16, .05, .42), smoothstep(.25, .8, deep));
  col += float3(.05, .35, .85) * halo * halo * (.35 + .65 * deep);
  col = lerp(col, float3(.35, .95, 1), a * (.4 + .6 * deep));
  col = lerp(col, float3(1, .55, .95), b * .75 * smoothstep(.35, .7, deep));
  }
  return float4(lerp(under.rgb, saturate(col), paint), under.a);
}
)";
struct Now {
	float at, side, pad[2];
};

template <class T>
void drop(void*& p) {
	if (p) static_cast<T*>(p)->Release();
	p = nullptr;
}
template <class T>
void drop(T*& p) {
	if (p) p->Release();
	p = nullptr;
}
bool blue(DXGI_FORMAT f) { return f == DXGI_FORMAT_B8G8R8A8_TYPELESS || f == DXGI_FORMAT_B8G8R8A8_UNORM || f == DXGI_FORMAT_B8G8R8A8_UNORM_SRGB; }
// as numbers, whatever the game reads them as: a picture is made in the colours a canvas has
DXGI_FORMAT plain(DXGI_FORMAT f) { return blue(f) ? DXGI_FORMAT_B8G8R8A8_UNORM : DXGI_FORMAT_R8G8B8A8_UNORM; }
/** smooth noise of 8 x 8 x 8 cells that goes on at its end: 64 a side */
std::vector<uint16_t> noiseBox() {
	constexpr int kSide = 64, kCells = 8;
	const auto hash = [](int x, int y, int z) {
		uint32_t h = static_cast<uint32_t>(x & 7) * 374761393u + static_cast<uint32_t>(y & 7) * 668265263u + static_cast<uint32_t>(z & 7) * 2246822519u + 99u;
		h = (h ^ (h >> 13)) * 1274126177u;
		h = (h ^ (h >> 15)) * 2246822519u;
		return static_cast<float>((h ^ (h >> 16)) & 0xFFFFu) / 65535.f;
	};
	const auto mix = [](float a, float b, float k) { return a + (b - a) * k; };
	std::vector<uint16_t> out(kSide * kSide * kSide);
	int cell[kSide];
	float in[kSide];
	for (int i = 0; i < kSide; i++) {
		const float p = (i + .5f) * kCells / kSide, f = p - std::floor(p);
		cell[i] = static_cast<int>(p), in[i] = f * f * f * (f * (f * 6 - 15) + 10);
	}
	for (int z = 0; z < kSide; z++)
		for (int y = 0; y < kSide; y++)
			for (int x = 0; x < kSide; x++) {
				float v[2];
				for (int k = 0; k < 2; k++)
					v[k] = mix(mix(hash(cell[x], cell[y], cell[z] + k), hash(cell[x] + 1, cell[y], cell[z] + k), in[x]), mix(hash(cell[x], cell[y] + 1, cell[z] + k), hash(cell[x] + 1, cell[y] + 1, cell[z] + k), in[x]), in[y]);
				out[static_cast<size_t>((z * kSide + y) * kSide + x)] = static_cast<uint16_t>(mix(v[0], v[1], in[z]) * 65535.f + .5f);
			}
	return out;
}
double qpcMs() {
	static const double k = [] {
		LARGE_INTEGER f;
		QueryPerformanceFrequency(&f);
		return 1000.0 / static_cast<double>(f.QuadPart);
	}();
	LARGE_INTEGER v;
	QueryPerformanceCounter(&v);
	return static_cast<double>(v.QuadPart) * k;
}
}  // namespace

bool CarMap::read(const std::vector<uint8_t>& f) {
	uint32_t w = 0, h = 0;
	if (f.size() < 12 || std::memcmp(f.data(), "RLM1", 4) != 0) return false;
	std::memcpy(&w, f.data() + 4, 4), std::memcpy(&h, f.data() + 8, 4);
	if (w != h || w < 64 || w > 4096 || f.size() != 12 + static_cast<size_t>(w) * h * 8) return false;
	half.resize(static_cast<size_t>(w) * h * 4);
	std::memcpy(half.data(), f.data() + 12, f.size() - 12);
	side = w;
	return true;
}

bool Painter::shaders() {
	HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);  // part of Windows since 8.1
	using Compile = HRESULT(WINAPI*)(LPCVOID, SIZE_T, LPCSTR, const D3D_SHADER_MACRO*, ID3DInclude*, LPCSTR, LPCSTR, UINT, UINT, ID3DBlob**, ID3DBlob**);
	auto compile = lib ? reinterpret_cast<Compile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
	if (!compile) return log_ += "anim: no shader compiler\n", false;
	const double t0 = qpcMs();
	for (int k = 0; k < 2; k++) {
		ID3DBlob *code = nullptr, *err = nullptr;
		const HRESULT hr = compile(kShader, sizeof kShader - 1, nullptr, nullptr, nullptr, k ? "psMain" : "vsMain", k ? "ps_4_0" : "vs_4_0", 1 << 15 /* O3 */, 0, &code, &err);
		if (FAILED(hr) || !code) log_ += "anim: the shader does not compile: " + std::string(err ? static_cast<const char*>(err->GetBufferPointer()) : "") + "\n";
		else if (k) dev_->CreatePixelShader(code->GetBufferPointer(), code->GetBufferSize(), nullptr, reinterpret_cast<ID3D11PixelShader**>(&ps_));
		else dev_->CreateVertexShader(code->GetBufferPointer(), code->GetBufferSize(), nullptr, reinterpret_cast<ID3D11VertexShader**>(&vs_));
		if (code) code->Release();
		if (err) err->Release();
	}
	char b[80];
	std::snprintf(b, sizeof b, "anim: shaders made in %.0f ms\n", qpcMs() - t0);
	log_ += b;
	return vs_ && ps_;
}

bool Painter::begin(ID3D11DeviceContext* ctx, ID3D11Texture2D* target, const CarMap& car, const std::vector<uint8_t>& cover, uint32_t coverSide, const Setup& how) {
	release();
	how_ = how;
	target->GetDevice(&dev_);
	if (!dev_) return false;
	ctx->AddRef(), ctx_ = ctx;
	D3D11_TEXTURE2D_DESC is{};
	target->GetDesc(&is);
	char b[260];
	std::snprintf(b, sizeof b, "anim: the texture is %ux%u, format %d, mips %u, usage %d, bind 0x%x, cpu 0x%x, misc 0x%x; device flags 0x%x, level 0x%x\n", is.Width, is.Height, static_cast<int>(is.Format), is.MipLevels,
	              static_cast<int>(is.Usage), is.BindFlags, is.CPUAccessFlags, is.MiscFlags, dev_->GetCreationFlags(), static_cast<unsigned>(dev_->GetFeatureLevel()));
	log_ += b;
	const bool known = blue(is.Format) || is.Format == DXGI_FORMAT_R8G8B8A8_TYPELESS || is.Format == DXGI_FORMAT_R8G8B8A8_UNORM || is.Format == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB;
	if (!known || is.SampleDesc.Count != 1 || is.Usage == D3D11_USAGE_IMMUTABLE || is.Usage == D3D11_USAGE_STAGING) return log_ += "anim: not a texture that can move\n", release(), false;
	w_ = is.Width, h_ = is.Height;
	if (how_.straight && !(is.BindFlags & D3D11_BIND_RENDER_TARGET)) how_.straight = false, log_ += "anim: cannot be drawn into: copied\n";
	how_.side = static_cast<int>(w_);
	if (!shaders()) return release(), false;

	bool ok = true;
	D3D11_TEXTURE2D_DESC d = is;
	d.MipLevels = 1, d.ArraySize = 1, d.Usage = D3D11_USAGE_DEFAULT, d.CPUAccessFlags = 0, d.MiscFlags = 0;
	const DXGI_FORMAT open = blue(is.Format) ? DXGI_FORMAT_B8G8R8A8_TYPELESS : DXGI_FORMAT_R8G8B8A8_TYPELESS;
	d.Format = open, d.BindFlags = D3D11_BIND_SHADER_RESOURCE;
	ID3D11Texture2D* t = nullptr;
	ok = SUCCEEDED(dev_->CreateTexture2D(&d, nullptr, &t));
	still_ = t;
	D3D11_SHADER_RESOURCE_VIEW_DESC v{};
	v.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, v.Texture2D.MipLevels = 1, v.Format = plain(is.Format);
	ok = ok && SUCCEEDED(dev_->CreateShaderResourceView(t, &v, reinterpret_cast<ID3D11ShaderResourceView**>(&stillV_)));
	if (ok) ctx->CopySubresourceRegion(t, 0, 0, 0, 0, target, 0, nullptr);  // what it is now: no second way over the bus

	D3D11_RENDER_TARGET_VIEW_DESC r{};
	r.ViewDimension = D3D11_RTV_DIMENSION_TEXTURE2D, r.Format = plain(is.Format);
	if (!how_.straight) {
		d.BindFlags = D3D11_BIND_RENDER_TARGET;
		ok = ok && SUCCEEDED(dev_->CreateTexture2D(&d, nullptr, &made_));
	}
	ok = ok && SUCCEEDED(dev_->CreateRenderTargetView(how_.straight ? target : made_, &r, reinterpret_cast<ID3D11RenderTargetView**>(&view_)));

	const auto table = [&](uint32_t side, DXGI_FORMAT f, const void* px, UINT pitch, void** tex, void** view) {
		D3D11_TEXTURE2D_DESC m{};
		m.Width = m.Height = side, m.MipLevels = m.ArraySize = 1, m.Format = f, m.SampleDesc.Count = 1, m.Usage = D3D11_USAGE_IMMUTABLE, m.BindFlags = D3D11_BIND_SHADER_RESOURCE;
		D3D11_SUBRESOURCE_DATA s{px, pitch, 0};
		ID3D11Texture2D* x = nullptr;
		if (FAILED(dev_->CreateTexture2D(&m, &s, &x))) return false;
		*tex = x;
		return SUCCEEDED(dev_->CreateShaderResourceView(x, nullptr, reinterpret_cast<ID3D11ShaderResourceView**>(view)));
	};
	ok = ok && car.side && cover.size() == static_cast<size_t>(coverSide) * coverSide;
	ok = ok && table(car.side, DXGI_FORMAT_R16G16B16A16_FLOAT, car.half.data(), car.side * 8, &car_, &carV_) && table(coverSide, DXGI_FORMAT_R8_UNORM, cover.data(), coverSide, &cover_, &coverV_);

	{
		const std::vector<uint16_t> px = noiseBox();
		D3D11_TEXTURE3D_DESC m{64, 64, 64, 1, DXGI_FORMAT_R16_UNORM, D3D11_USAGE_IMMUTABLE, D3D11_BIND_SHADER_RESOURCE, 0, 0};
		D3D11_SUBRESOURCE_DATA sd{px.data(), 128, 128 * 64};
		ID3D11Texture3D* x = nullptr;
		ok = ok && SUCCEEDED(dev_->CreateTexture3D(&m, &sd, &x));
		box_ = x;
		ok = ok && SUCCEEDED(dev_->CreateShaderResourceView(x, nullptr, reinterpret_cast<ID3D11ShaderResourceView**>(&boxV_)));
	}
	D3D11_BUFFER_DESC c{};
	c.ByteWidth = sizeof(Now), c.Usage = D3D11_USAGE_DEFAULT, c.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
	ok = ok && SUCCEEDED(dev_->CreateBuffer(&c, nullptr, reinterpret_cast<ID3D11Buffer**>(&cb_)));
	D3D11_SAMPLER_DESC s{};
	s.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR, s.AddressU = s.AddressV = s.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP, s.MaxLOD = D3D11_FLOAT32_MAX, s.ComparisonFunc = D3D11_COMPARISON_NEVER;
	ok = ok && SUCCEEDED(dev_->CreateSamplerState(&s, reinterpret_cast<ID3D11SamplerState**>(&lin_)));
	s.AddressU = s.AddressV = s.AddressW = D3D11_TEXTURE_ADDRESS_WRAP;
	ok = ok && SUCCEEDED(dev_->CreateSamplerState(&s, reinterpret_cast<ID3D11SamplerState**>(&rep_)));
	D3D11_BLEND_DESC bl{};
	bl.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
	ok = ok && SUCCEEDED(dev_->CreateBlendState(&bl, reinterpret_cast<ID3D11BlendState**>(&blend_)));
	D3D11_RASTERIZER_DESC ra{};
	ra.FillMode = D3D11_FILL_SOLID, ra.CullMode = D3D11_CULL_NONE, ra.DepthClipEnable = TRUE;
	ok = ok && SUCCEEDED(dev_->CreateRasterizerState(&ra, reinterpret_cast<ID3D11RasterizerState**>(&raster_)));
	D3D11_DEPTH_STENCIL_DESC ds{};
	ds.DepthFunc = D3D11_COMPARISON_ALWAYS;
	ok = ok && SUCCEEDED(dev_->CreateDepthStencilState(&ds, reinterpret_cast<ID3D11DepthStencilState**>(&depth_)));

	if (ok && how_.keep == Keep::List && FAILED(dev_->CreateDeferredContext(0, &own_))) how_.keep = Keep::Swap, log_ += "anim: this device makes no command lists: states are swapped\n";
	if (ok && how_.keep == Keep::Swap) {
		ID3D11Device1* d1 = nullptr;
		ok = SUCCEEDED(ctx->QueryInterface(__uuidof(ID3D11DeviceContext1), &ctx1_)) && SUCCEEDED(dev_->QueryInterface(__uuidof(ID3D11Device1), reinterpret_cast<void**>(&d1)));
		const D3D_FEATURE_LEVEL level = dev_->GetFeatureLevel();
		const UINT flags = dev_->GetCreationFlags() & D3D11_CREATE_DEVICE_SINGLETHREADED ? D3D11_1_CREATE_DEVICE_CONTEXT_STATE_SINGLETHREADED : 0;
		ok = ok && SUCCEEDED(d1->CreateDeviceContextState(flags, &level, 1, D3D11_SDK_VERSION, __uuidof(ID3D11Device1), nullptr, reinterpret_cast<ID3DDeviceContextState**>(&state_)));
		if (d1) d1->Release();
	}
	for (Query& q : q_) {
		D3D11_QUERY_DESC qd{D3D11_QUERY_TIMESTAMP_DISJOINT, 0}, qt{D3D11_QUERY_TIMESTAMP, 0};
		dev_->CreateQuery(&qd, reinterpret_cast<ID3D11Query**>(&q.span));
		dev_->CreateQuery(&qt, reinterpret_cast<ID3D11Query**>(&q.from));
		dev_->CreateQuery(&qt, reinterpret_cast<ID3D11Query**>(&q.to));
	}
	if (!ok) return log_ += "anim: something could not be made\n", release(), false;
	target->AddRef(), target_ = target;
	return true;
}

void Painter::commands(ID3D11DeviceContext* c, float at) {
	const Now n{at, static_cast<float>(how_.side), {0.f, 0.f}};
	c->UpdateSubresource(static_cast<ID3D11Buffer*>(cb_), 0, nullptr, &n, 0, 0);
	auto* rt = static_cast<ID3D11RenderTargetView*>(view_);
	ID3D11ShaderResourceView* in[4] = {static_cast<ID3D11ShaderResourceView*>(stillV_), static_cast<ID3D11ShaderResourceView*>(coverV_), static_cast<ID3D11ShaderResourceView*>(carV_), static_cast<ID3D11ShaderResourceView*>(boxV_)};
	auto* cb = static_cast<ID3D11Buffer*>(cb_);
	ID3D11SamplerState* s[2] = {static_cast<ID3D11SamplerState*>(lin_), static_cast<ID3D11SamplerState*>(rep_)};
	const float none[4] = {1, 1, 1, 1};
	const D3D11_VIEWPORT v{0, 0, static_cast<float>(how_.side), static_cast<float>(how_.side), 0, 1};
	c->OMSetRenderTargets(1, &rt, nullptr);
	c->OMSetBlendState(static_cast<ID3D11BlendState*>(blend_), none, 0xffffffff);
	c->OMSetDepthStencilState(static_cast<ID3D11DepthStencilState*>(depth_), 0);
	c->RSSetState(static_cast<ID3D11RasterizerState*>(raster_));
	c->RSSetViewports(1, &v);
	c->IASetInputLayout(nullptr);
	c->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
	c->VSSetShader(static_cast<ID3D11VertexShader*>(vs_), nullptr, 0);
	c->PSSetShader(static_cast<ID3D11PixelShader*>(ps_), nullptr, 0);
	c->PSSetShaderResources(0, 4, in);
	c->PSSetConstantBuffers(0, 1, &cb);
	c->PSSetSamplers(0, 2, s);
	for (int i = 0; i < how_.copies; i++) {
		c->Draw(3, 0);
		if (!how_.straight) c->CopySubresourceRegion(target_, 0, 0, 0, 0, made_, 0, nullptr);
	}
}

bool Painter::draw(double seconds) {
	if (!target_) return false;
	const double t0 = qpcMs();
	const float at = static_cast<float>(std::fmod(seconds, static_cast<double>(how_.loop)) / how_.loop);  // wrapped before it is made small
	queriesRead();
	Query& q = q_[qAt_];
	const bool ask = q.span && q.from && q.to && !q.asked;
	if (ask) ctx_->Begin(static_cast<ID3D11Query*>(q.span)), ctx_->End(static_cast<ID3D11Query*>(q.from));
	bool ok = true;
	if (how_.keep == Keep::List) {
		commands(own_, at);
		ID3D11CommandList* list = nullptr;
		ok = SUCCEEDED(own_->FinishCommandList(FALSE, &list)) && list;
		if (list) ctx_->ExecuteCommandList(list, TRUE), list->Release();
	} else {
		auto* c1 = static_cast<ID3D11DeviceContext1*>(ctx1_);
		ID3DDeviceContextState* theirs = nullptr;
		c1->SwapDeviceContextState(static_cast<ID3DDeviceContextState*>(state_), &theirs);
		commands(ctx_, at);
		ctx_->ClearState();
		c1->SwapDeviceContextState(theirs, nullptr);
		if (theirs) theirs->Release();
	}
	if (ask) ctx_->End(static_cast<ID3D11Query*>(q.to)), ctx_->End(static_cast<ID3D11Query*>(q.span)), q.asked = true, qAt_ = (qAt_ + 1) % 8;
	const double ms = qpcMs() - t0;
	t_.drawn++, t_.cpuMs += ms, t_.cpuWorst = ms > t_.cpuWorst ? ms : t_.cpuWorst;
	return ok;
}

/** what the card took, some pictures later: never waited for */
void Painter::queriesRead() {
	for (Query& q : q_) {
		if (!q.asked) continue;
		D3D11_QUERY_DATA_TIMESTAMP_DISJOINT d{};
		UINT64 a = 0, b = 0;
		if (ctx_->GetData(static_cast<ID3D11Query*>(q.span), &d, sizeof d, D3D11_ASYNC_GETDATA_DONOTFLUSH) != S_OK) continue;
		if (ctx_->GetData(static_cast<ID3D11Query*>(q.from), &a, sizeof a, D3D11_ASYNC_GETDATA_DONOTFLUSH) != S_OK || ctx_->GetData(static_cast<ID3D11Query*>(q.to), &b, sizeof b, D3D11_ASYNC_GETDATA_DONOTFLUSH) != S_OK) continue;
		q.asked = false;
		if (d.Disjoint || !d.Frequency || b < a) continue;
		const double ms = static_cast<double>(b - a) * 1000.0 / static_cast<double>(d.Frequency);
		t_.gpuMs += ms, t_.gpuWorst = ms > t_.gpuWorst ? ms : t_.gpuWorst, t_.n++;
	}
}

Times Painter::takeTimes() {
	Times t = t_;
	if (t.n) t.gpuMs /= t.n;
	if (t.drawn) t.cpuMs /= t.drawn;
	t_ = Times{};
	return t;
}
std::string Painter::takeLog() {
	std::string out;
	out.swap(log_);
	while (!out.empty() && out.back() == '\n') out.pop_back();
	return out;
}

void Painter::end() {
	if (target_ && still_) ctx_->CopySubresourceRegion(target_, 0, 0, 0, 0, static_cast<ID3D11Texture2D*>(still_), 0, nullptr);
	release();
}

void Painter::release() {
	for (Query& q : q_) drop<ID3D11Query>(q.span), drop<ID3D11Query>(q.from), drop<ID3D11Query>(q.to), q.asked = false;
	qAt_ = 0;
	drop<ID3DDeviceContextState>(state_);
	drop<ID3D11DeviceContext1>(ctx1_);
	drop<ID3D11DepthStencilState>(depth_), drop<ID3D11RasterizerState>(raster_), drop<ID3D11BlendState>(blend_), drop<ID3D11SamplerState>(lin_), drop<ID3D11Buffer>(cb_);
	drop<ID3D11PixelShader>(ps_), drop<ID3D11VertexShader>(vs_);
	drop<ID3D11SamplerState>(rep_), drop<ID3D11ShaderResourceView>(boxV_), drop<ID3D11Texture3D>(box_);
	drop<ID3D11ShaderResourceView>(coverV_), drop<ID3D11Texture2D>(cover_), drop<ID3D11ShaderResourceView>(carV_), drop<ID3D11Texture2D>(car_);
	drop<ID3D11ShaderResourceView>(stillV_), drop<ID3D11Texture2D>(still_), drop<ID3D11RenderTargetView>(view_);
	drop(made_), drop(target_), drop(own_), drop(ctx_), drop(dev_);
	t_ = Times{};
}

std::string stateOf(ID3D11DeviceContext* c) {
	std::string out;
	const auto say = [&](const char* what, const void* p, size_t n) {
		out += what;
		char b[4];
		for (size_t i = 0; i < n; i++) std::snprintf(b, sizeof b, "%02x", static_cast<const uint8_t*>(p)[i]), out += b;
		out += "\n";
	};
	const auto let = [](auto** p, size_t n) {
		for (size_t i = 0; i < n; i++)
			if (p[i]) p[i]->Release();
	};
	ID3D11RenderTargetView* rt[8] = {};
	ID3D11DepthStencilView* dv = nullptr;
	c->OMGetRenderTargets(8, rt, &dv);
	say("targets ", rt, sizeof rt), say("depth ", &dv, sizeof dv), let(rt, 8), let(&dv, 1);
	ID3D11BlendState* bs = nullptr;
	float f[4];
	UINT m = 0;
	c->OMGetBlendState(&bs, f, &m), say("blend ", &bs, sizeof bs), say("factor ", f, sizeof f), say("mask ", &m, sizeof m), let(&bs, 1);
	ID3D11DepthStencilState* ds = nullptr;
	c->OMGetDepthStencilState(&ds, &m), say("depth state ", &ds, sizeof ds), say("ref ", &m, sizeof m), let(&ds, 1);
	ID3D11RasterizerState* rs = nullptr;
	c->RSGetState(&rs), say("raster ", &rs, sizeof rs), let(&rs, 1);
	D3D11_VIEWPORT vp[16] = {};
	UINT n = 16;
	c->RSGetViewports(&n, vp), say("viewports ", vp, n * sizeof *vp);
	D3D11_RECT rc[16] = {};
	n = 16;
	c->RSGetScissorRects(&n, rc), say("scissors ", rc, n * sizeof *rc);
	ID3D11InputLayout* il = nullptr;
	c->IAGetInputLayout(&il), say("layout ", &il, sizeof il), let(&il, 1);
	D3D11_PRIMITIVE_TOPOLOGY pt;
	c->IAGetPrimitiveTopology(&pt), say("topology ", &pt, sizeof pt);
	ID3D11Buffer* b[16] = {};
	UINT st[16] = {}, of[16] = {};
	c->IAGetVertexBuffers(0, 16, b, st, of), say("vertices ", b, sizeof b), say("strides ", st, sizeof st), say("offsets ", of, sizeof of), let(b, 16);
	DXGI_FORMAT xf;
	ID3D11Buffer* ib = nullptr;
	c->IAGetIndexBuffer(&ib, &xf, &m), say("indices ", &ib, sizeof ib), say("format ", &xf, sizeof xf), let(&ib, 1);
	ID3D11VertexShader* vs = nullptr;
	ID3D11PixelShader* ps = nullptr;
	ID3D11GeometryShader* gs = nullptr;
	c->VSGetShader(&vs, nullptr, nullptr), c->PSGetShader(&ps, nullptr, nullptr), c->GSGetShader(&gs, nullptr, nullptr);
	say("vs ", &vs, sizeof vs), say("ps ", &ps, sizeof ps), say("gs ", &gs, sizeof gs), let(&vs, 1), let(&ps, 1), let(&gs, 1);
	ID3D11Buffer* k[14] = {};
	c->VSGetConstantBuffers(0, 14, k), say("vs numbers ", k, sizeof k), let(k, 14);
	std::memset(k, 0, sizeof k);
	c->PSGetConstantBuffers(0, 14, k), say("ps numbers ", k, sizeof k), let(k, 14);
	ID3D11ShaderResourceView* sr[32] = {};
	c->PSGetShaderResources(0, 32, sr), say("ps textures ", sr, sizeof sr), let(sr, 32);
	std::memset(sr, 0, sizeof sr);
	c->VSGetShaderResources(0, 32, sr), say("vs textures ", sr, sizeof sr), let(sr, 32);
	ID3D11SamplerState* sm[16] = {};
	c->PSGetSamplers(0, 16, sm), say("samplers ", sm, sizeof sm), let(sm, 16);
	return out;
}

}  // namespace anim
}  // namespace rlcc
