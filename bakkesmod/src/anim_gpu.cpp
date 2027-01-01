// The graphics card's side of anim_gpu.h.
#include "anim_gpu.h"
#include "goalfx_kept.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <mutex>

#include <windows.h>
#include <d3d11_1.h>
#include <d3dcommon.h>

namespace rlcc {
namespace anim {

namespace {

// Direct3D's words for the shared text (decal-fx.js), which the build puts between these two
const char kBefore[] = R"(
#define vec2 float2
#define vec3 float3
#define vec4 float4
#define mix lerp
#define fract frac
Texture2D<float4> still : register(t0);
Texture2D<float4> masks : register(t1);   // where each of the three recipes shows
Texture2D<float>  cover : register(t2);   // where the car is paint
Texture2D<float4> car   : register(t3);   // the place on the car, halved
Texture3D<float>  noise : register(t4);
Texture2D<float4> tile  : register(t5);   // the player's own picture, for a pattern of it
SamplerState lin : register(s0);
SamplerState rep : register(s1);
cbuffer Now : register(b0) { float4 all; float4 how[3]; float4 colA[3]; float4 colB[3]; float4 colC[3]; };
float fxNoise(float3 cell) { return noise.SampleLevel(rep, cell / 8.0, 0); }
float4 fxTile(float2 uv, float far1) { return tile.SampleLevel(rep, uv, far1); }
float fxAngle(float y, float x) { return atan2(y, x); }
)";
const char kEffectsText[] =
#include "decal_fx.inc"
    ;
const char kAfter[] = R"(
float4 vsMain(uint i : SV_VertexID) : SV_Position { return float4(i == 1 ? 3 : -1, i == 2 ? -3 : 1, 0, 1); }
float4 psMain(float4 pos : SV_Position) : SV_Target {
  float2 uv = pos.xy / all.x;
  float3 p = car.SampleLevel(lin, uv, 0).xyz * 2;
  if (all.z < .5) p = float3(uv * 1.4, 0);  // a car whose shape nobody knows
  // how big this point is on the car; over the edge between two of its parts it would be nonsense
  float soft = max(min(max(length(ddx(p)), length(ddy(p))), 5.0 / all.x), all.y);
  float3 m = masks.SampleLevel(lin, uv, 0).rgb * cover.SampleLevel(lin, uv, 0);
  clip(max(m.r, max(m.g, m.b)) - .004);   // nothing moves here: what lies there stays
  float4 under = still.Load(int3(pos.xy, 0));
  float3 c = under.rgb;
  [branch] if (m.r > .004) c = lerp(c, decalFx(FX0, c, p, soft, how[0], colA[0].rgb, colB[0].rgb, colC[0].rgb), m.r);
  [branch] if (m.g > .004) c = lerp(c, decalFx(FX1, c, p, soft, how[1], colA[1].rgb, colB[1].rgb, colC[1].rgb), m.g);
  [branch] if (m.b > .004) c = lerp(c, decalFx(FX2, c, p, soft, how[2], colA[2].rgb, colB[2].rgb, colC[2].rgb), m.b);
  return float4(c, under.a);
}
)";
// a design's own shader (core/plugins/car-presets/decal-designs.js says what it may use)
const char kDesignBefore[] = R"(
#define vec2 float2
#define vec3 float3
#define vec4 float4
#define ivec2 int2
#define ivec3 int3
#define mix lerp
#define fract frac
Texture2D<float4> still : register(t0);
Texture2D<float>  cover : register(t2);
Texture3D<float>  noise : register(t4);
SamplerState lin : register(s0);
SamplerState rep : register(s1);
cbuffer Now : register(b0) { float4 all; float4 how[3]; };
float fxNoise(float3 cell) { return noise.SampleLevel(rep, cell / 8.0, 0); }
float fxAngle(float y, float x) { return atan2(y, x); }
float fxGoals() { return how[1].x; }
float fxBoost() { return how[1].y; }
float fxSpeed() { return how[1].z; }
float fxScored() { return how[1].w; }
)";
/** its pictures, each with the three ways to read it; one it does not have is black */
std::string imagesOf(const Design& d) {
	std::string out;
	for (size_t k = 0; k < Design::kImages; k++) {
		const std::string n = std::to_string(k), side = std::to_string(k < d.images.size() ? d.images[k].side : 1) + ".0";
		out += "Texture2D<float4> image" + n + " : register(t" + std::to_string(5 + k) + ");\n" +
		       "float4 fxMap" + n + "(float2 uv) { return image" + n + ".SampleLevel(lin, uv, 0); }\n" +
		       "float4 fxWrap" + n + "(float2 uv) { return image" + n + ".SampleLevel(rep, uv, 0); }\n" +
		       "float4 fxPoint" + n + "(float2 uv) { return image" + n + ".Load(int3(int2(uv * " + side + " - .25), 0)); }\n";
	}
	return out + "#line 1\n";
}
const char kDesignAfter[] = R"(
float4 psMain(float4 pos : SV_Position) : SV_Target {
  float2 uv = pos.xy / all.x;
  float k = cover.SampleLevel(lin, uv, 0);
  clip(k - .004);
  float4 under = still.Load(int3(pos.xy, 0));
  return float4(lerp(under.rgb, saturate(design(uv, how[0].x, max(1.0, all.y * all.x * .456))), k), under.a);
}
)";
struct Numbers {
	float all[4], how[3][4], a[3][4], b[3][4], c[3][4];
};
constexpr DXGI_FORMAT kPlace = DXGI_FORMAT_R16G16B16A16_UNORM;  // 0..1 for 0..2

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
bool blueFirst(DXGI_FORMAT f) { return f == DXGI_FORMAT_B8G8R8A8_TYPELESS || f == DXGI_FORMAT_B8G8R8A8_UNORM || f == DXGI_FORMAT_B8G8R8A8_UNORM_SRGB; }
bool redFirst(DXGI_FORMAT f) { return f == DXGI_FORMAT_R8G8B8A8_TYPELESS || f == DXGI_FORMAT_R8G8B8A8_UNORM || f == DXGI_FORMAT_R8G8B8A8_UNORM_SRGB; }
// as numbers, whatever the game reads them as: a picture is made in the colours a canvas has
DXGI_FORMAT plain(DXGI_FORMAT f) { return blueFirst(f) ? DXGI_FORMAT_B8G8R8A8_UNORM : DXGI_FORMAT_R8G8B8A8_UNORM; }
double nowMs() {
	static const double k = [] {
		LARGE_INTEGER f;
		QueryPerformanceFrequency(&f);
		return 1000.0 / static_cast<double>(f.QuadPart);
	}();
	LARGE_INTEGER v;
	QueryPerformanceCounter(&v);
	return static_cast<double>(v.QuadPart) * k;
}
/** the same with its smaller copies, for a tile that is seen small: RGBA, see-through places without a say in the colour */
bool tileTable(ID3D11Device* dev, uint32_t side, const std::vector<uint8_t>& px, void** texture, void** view) {
	std::vector<std::vector<uint8_t>> all{px};
	for (uint32_t n = side / 2; n >= 1; n /= 2) {
		const std::vector<uint8_t>& big = all.back();
		std::vector<uint8_t> one(static_cast<size_t>(n) * n * 4);
		for (size_t y = 0; y < n; y++)
			for (size_t x = 0; x < n; x++) {
				uint32_t sum[4] = {};
				for (size_t k = 0; k < 4; k++) {
					const uint8_t* q = &big[((y * 2 + k / 2) * n * 2 + x * 2 + (k & 1)) * 4];
					for (int c = 0; c < 3; c++) sum[c] += q[c] * q[3];
					sum[3] += q[3];
				}
				for (int c = 0; c < 3; c++) one[(y * n + x) * 4 + static_cast<size_t>(c)] = static_cast<uint8_t>(sum[3] ? sum[c] / sum[3] : 0);
				one[(y * n + x) * 4 + 3] = static_cast<uint8_t>(sum[3] / 4);
			}
		all.push_back(std::move(one));
	}
	std::vector<D3D11_SUBRESOURCE_DATA> s;
	for (size_t k = 0; k < all.size(); k++) s.push_back({all[k].data(), (side >> k) * 4, 0});
	D3D11_TEXTURE2D_DESC m{};
	m.Width = m.Height = side, m.MipLevels = static_cast<UINT>(all.size()), m.ArraySize = 1, m.Format = DXGI_FORMAT_R8G8B8A8_UNORM, m.SampleDesc.Count = 1, m.Usage = D3D11_USAGE_IMMUTABLE, m.BindFlags = D3D11_BIND_SHADER_RESOURCE;
	ID3D11Texture2D* x = nullptr;
	if (FAILED(dev->CreateTexture2D(&m, s.data(), &x))) return false;
	*texture = x;
	return SUCCEEDED(dev->CreateShaderResourceView(x, nullptr, reinterpret_cast<ID3D11ShaderResourceView**>(view)));
}
/** a picture the shader reads, with its pixels */
bool table(ID3D11Device* dev, uint32_t side, DXGI_FORMAT f, const void* px, UINT pitch, void** texture, void** view) {
	D3D11_TEXTURE2D_DESC m{};
	m.Width = m.Height = side, m.MipLevels = m.ArraySize = 1, m.Format = f, m.SampleDesc.Count = 1, m.Usage = D3D11_USAGE_IMMUTABLE, m.BindFlags = D3D11_BIND_SHADER_RESOURCE;
	D3D11_SUBRESOURCE_DATA s{px, pitch, 0};
	ID3D11Texture2D* x = nullptr;
	if (FAILED(dev->CreateTexture2D(&m, &s, &x))) return false;
	*texture = x;
	return SUCCEEDED(dev->CreateShaderResourceView(x, nullptr, reinterpret_cast<ID3D11ShaderResourceView**>(view)));
}
}  // namespace

static std::shared_ptr<const Program> compiled(const std::string& vertex, const std::string& pixel, const char* model) {
	{
		auto p = std::make_shared<Program>();
		HMODULE lib = LoadLibraryExW(L"d3dcompiler_47.dll", nullptr, LOAD_LIBRARY_SEARCH_SYSTEM32);  // part of Windows since 8.1
		using Compile = HRESULT(WINAPI*)(LPCVOID, SIZE_T, LPCSTR, const D3D_SHADER_MACRO*, ID3DInclude*, LPCSTR, LPCSTR, UINT, UINT, ID3DBlob**, ID3DBlob**);
		auto compile = lib ? reinterpret_cast<Compile>(GetProcAddress(lib, "D3DCompile")) : nullptr;
		if (!compile) return p->why = "this Windows has no shader compiler", p;
		for (int k = 0; k < 2; k++) {
			ID3DBlob *code = nullptr, *err = nullptr;
			const std::string& text = k ? pixel : vertex;
			if (text.empty()) continue;
			const HRESULT hr = compile(text.data(), text.size(), nullptr, nullptr, nullptr, k ? "psMain" : "vsMain", k ? model : "vs_4_0", 1 << 15 /* as fast as it gets */, 0, &code, &err);
			if (FAILED(hr) || !code) p->why = "the shader does not compile" + (err ? ": " + std::string(static_cast<const char*>(err->GetBufferPointer())) : std::string());
			else (k ? p->ps : p->vs).assign(static_cast<const uint8_t*>(code->GetBufferPointer()), static_cast<const uint8_t*>(code->GetBufferPointer()) + code->GetBufferSize());
			if (code) code->Release();
			if (err) err->Release();
		}
		return p;
	}
}
std::shared_ptr<const Program> program() {
	static const std::shared_ptr<const Program> made = [] {
		const std::string text = std::string("#define FX0 colA[0].w\n#define FX1 colA[1].w\n#define FX2 colA[2].w\n") + kBefore + kEffectsText + kAfter;
		return compiled(text, text, "ps_4_0");
	}();
	return made;
}
std::shared_ptr<const Program> program(const Moves& m) {
	if (m.design) return program(*m.design);
	std::string own;
	for (size_t k = 0; k < static_cast<size_t>(kTracks); k++) {
		const Track t = k < m.tracks.size() ? m.tracks[k] : Track{};
		own += "#define FX" + std::to_string(k) + " " + std::to_string(t.fx) + "." + std::to_string(t.tile) + "\n";
	}
	static std::mutex mx;
	static std::map<std::string, std::shared_ptr<const Program>> made;
	std::lock_guard<std::mutex> lk(mx);
	auto& p = made[own];
	if (!p) p = compiled(own + kBefore + kEffectsText + kAfter, own + kBefore + kEffectsText + kAfter, "ps_4_0");
	return p;
}
std::shared_ptr<const Program> program(const Design& d) {
	auto p = std::make_shared<Program>(*compiled("", kDesignBefore + imagesOf(d) + d.text + kDesignAfter, "ps_5_0"));
	p->vs = program()->vs;
	return p;
}

/** what all decals share; once a device */
bool Painter::ready(ID3D11DeviceContext* ctx) {
	if (ctx == ctx_) return !broken_;
	release();
	ctx->AddRef(), ctx_ = ctx;
	ctx->GetDevice(&dev_);
	broken_ = true;
	const auto p = program();
	if (!dev_ || !p->ok()) return log_ += "decals stand still: " + (p->why.empty() ? std::string("no device") : p->why) + "\n", false;
	bool ok = SUCCEEDED(dev_->CreateVertexShader(p->vs.data(), p->vs.size(), nullptr, reinterpret_cast<ID3D11VertexShader**>(&vs_)));
	{
		const std::vector<uint16_t> px = noiseBox();
		D3D11_TEXTURE3D_DESC m{64, 64, 64, 1, DXGI_FORMAT_R16_UNORM, D3D11_USAGE_IMMUTABLE, D3D11_BIND_SHADER_RESOURCE, 0, 0};
		D3D11_SUBRESOURCE_DATA s{px.data(), 128, 128 * 64};
		ID3D11Texture3D* x = nullptr;
		ok = ok && SUCCEEDED(dev_->CreateTexture3D(&m, &s, &x));
		box_ = x;
		ok = ok && SUCCEEDED(dev_->CreateShaderResourceView(x, nullptr, reinterpret_cast<ID3D11ShaderResourceView**>(&boxV_)));
	}
	D3D11_SAMPLER_DESC s{};
	s.Filter = D3D11_FILTER_MIN_MAG_MIP_LINEAR, s.AddressU = s.AddressV = s.AddressW = D3D11_TEXTURE_ADDRESS_CLAMP, s.MaxLOD = D3D11_FLOAT32_MAX, s.ComparisonFunc = D3D11_COMPARISON_NEVER;
	ok = ok && SUCCEEDED(dev_->CreateSamplerState(&s, reinterpret_cast<ID3D11SamplerState**>(&lin_)));
	s.AddressU = s.AddressV = s.AddressW = D3D11_TEXTURE_ADDRESS_WRAP;
	ok = ok && SUCCEEDED(dev_->CreateSamplerState(&s, reinterpret_cast<ID3D11SamplerState**>(&rep_)));
	D3D11_BLEND_DESC bl{};
	bl.RenderTarget[0].RenderTargetWriteMask = D3D11_COLOR_WRITE_ENABLE_ALL;
	ok = ok && SUCCEEDED(dev_->CreateBlendState(&bl, reinterpret_cast<ID3D11BlendState**>(&blend_)));
	D3D11_RASTERIZER_DESC ra{};
	ra.FillMode = D3D11_FILL_SOLID, ra.CullMode = D3D11_CULL_NONE, ra.DepthClipEnable = TRUE, ra.ScissorEnable = TRUE;
	ok = ok && SUCCEEDED(dev_->CreateRasterizerState(&ra, reinterpret_cast<ID3D11RasterizerState**>(&raster_)));
	D3D11_DEPTH_STENCIL_DESC ds{};
	ds.DepthFunc = D3D11_COMPARISON_ALWAYS;
	ok = ok && SUCCEEDED(dev_->CreateDepthStencilState(&ds, reinterpret_cast<ID3D11DepthStencilState**>(&depth_)));
	for (Query& q : q_) {
		D3D11_QUERY_DESC qd{D3D11_QUERY_TIMESTAMP_DISJOINT, 0}, qt{D3D11_QUERY_TIMESTAMP, 0};
		dev_->CreateQuery(&qd, reinterpret_cast<ID3D11Query**>(&q.span));
		dev_->CreateQuery(&qt, reinterpret_cast<ID3D11Query**>(&q.from));
		dev_->CreateQuery(&qt, reinterpret_cast<ID3D11Query**>(&q.to));
	}
	if (!ok) return log_ += "decals stand still: this graphics card does not take what they need\n", false;
	broken_ = false;
	return true;
}

/** one texture for all decals of a car */
void* Painter::mapView(const std::shared_ptr<const Map>& m) {
	for (MapTexture& t : maps_)
		if (t.of == m) return t.view;
	static const uint16_t kNone[4] = {};
	MapTexture t;
	t.of = m;
	const bool ok = m ? table(dev_, m->side, kPlace, m->place.data(), m->side * 8, &t.texture, &t.view) : table(dev_, 1, kPlace, kNone, 8, &t.texture, &t.view);
	if (!ok) return drop<ID3D11Texture2D>(t.texture), nullptr;
	maps_.push_back(t);
	return t.view;
}

bool Painter::begin(Picture& p, const Want& w) {
	D3D11_TEXTURE2D_DESC is{};
	w.texture->GetDesc(&is);
	char b[160];
	std::snprintf(b, sizeof b, "(%ux%u, format %d, usage %d, bind 0x%x)", is.Width, is.Height, static_cast<int>(is.Format), static_cast<int>(is.Usage), is.BindFlags);
	if ((!blueFirst(is.Format) && !redFirst(is.Format)) || is.SampleDesc.Count != 1 || is.Usage != D3D11_USAGE_DEFAULT || !(is.BindFlags & D3D11_BIND_RENDER_TARGET))
		return log_ += "a decal stands still: its texture cannot be drawn into " + std::string(b) + "\n", false;
	p.moves = w.moves, p.w = is.Width, p.h = is.Height;
	D3D11_TEXTURE2D_DESC d = is;
	d.MipLevels = d.ArraySize = 1, d.Usage = D3D11_USAGE_DEFAULT, d.CPUAccessFlags = d.MiscFlags = 0, d.BindFlags = D3D11_BIND_SHADER_RESOURCE;
	d.Format = blueFirst(is.Format) ? DXGI_FORMAT_B8G8R8A8_TYPELESS : DXGI_FORMAT_R8G8B8A8_TYPELESS;
	ID3D11Texture2D* t = nullptr;
	bool ok = SUCCEEDED(dev_->CreateTexture2D(&d, nullptr, &t));
	p.still = t;
	D3D11_SHADER_RESOURCE_VIEW_DESC v{};
	v.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, v.Texture2D.MipLevels = 1, v.Format = plain(is.Format);
	ok = ok && SUCCEEDED(dev_->CreateShaderResourceView(t, &v, reinterpret_cast<ID3D11ShaderResourceView**>(&p.stillV)));
	D3D11_RENDER_TARGET_VIEW_DESC r{};
	r.ViewDimension = D3D11_RTV_DIMENSION_TEXTURE2D, r.Format = plain(is.Format);
	ok = ok && SUCCEEDED(dev_->CreateRenderTargetView(w.texture, &r, reinterpret_cast<ID3D11RenderTargetView**>(&p.view)));
	const Moves& m = *w.moves;
	const auto own = m.program;
	ok = ok && own && own->ok() && SUCCEEDED(dev_->CreatePixelShader(own->ps.data(), own->ps.size(), nullptr, reinterpret_cast<ID3D11PixelShader**>(&p.ps)));
	if (m.design) {
		for (size_t k = 0; ok && k < m.design->images.size(); k++) {
			const Design::Image& x = m.design->images[k];
			ok = table(dev_, x.side, x.bytes1 == 8 ? DXGI_FORMAT_R16G16B16A16_UNORM : x.bytes1 == 4 ? DXGI_FORMAT_R8G8B8A8_UNORM : x.bytes1 == 2 ? DXGI_FORMAT_R8G8_UNORM : DXGI_FORMAT_R8_UNORM, x.bytes.data(), x.side * x.bytes1, &p.image[k], &p.imageV[k]);
		}
	} else {
		ok = ok && table(dev_, m.side, DXGI_FORMAT_B8G8R8A8_UNORM, m.masks.data(), m.side * 4, &p.masks, &p.masksV);
		if (m.tileSide) ok = ok && tileTable(dev_, m.tileSide, m.tile, &p.tile, &p.tileV);
	}
	static const uint8_t kAll = 255;
	const bool covered = m.coverSide && m.cover.size() == static_cast<size_t>(m.coverSide) * m.coverSide;
	ok = ok && table(dev_, covered ? m.coverSide : 1, DXGI_FORMAT_R8_UNORM, covered ? m.cover.data() : &kAll, covered ? m.coverSide : 1, &p.cover, &p.coverV);
	D3D11_BUFFER_DESC c{};
	c.ByteWidth = sizeof(Numbers), c.Usage = D3D11_USAGE_DEFAULT, c.BindFlags = D3D11_BIND_CONSTANT_BUFFER;
	ok = ok && SUCCEEDED(dev_->CreateBuffer(&c, nullptr, reinterpret_cast<ID3D11Buffer**>(&p.cb)));
	ok = ok && (p.mapV = mapView(m.map)) != nullptr;
	if (!ok) return log_ += "a decal stands still: no room for it on the graphics card " + std::string(b) + "\n", false;
	ctx_->CopySubresourceRegion(t, 0, 0, 0, 0, w.texture, 0, nullptr);  // as it is now: no second way over the bus
	w.texture->AddRef(), p.target = w.texture;
	log_ += "a decal moves " + std::string(b) + "\n";
	return true;
}

void Painter::end(Picture& p, bool stillBack) {
	if (stillBack && p.target && p.still) ctx_->CopySubresourceRegion(p.target, 0, 0, 0, 0, static_cast<ID3D11Texture2D*>(p.still), 0, nullptr);
	drop<ID3D11ShaderResourceView>(p.tileV), drop<ID3D11Texture2D>(p.tile);
	drop<ID3D11Buffer>(p.cb), drop<ID3D11PixelShader>(p.ps);
	for (size_t k = 0; k < Design::kImages; k++) drop<ID3D11ShaderResourceView>(p.imageV[k]), drop<ID3D11Texture2D>(p.image[k]);
	drop<ID3D11ShaderResourceView>(p.coverV), drop<ID3D11Texture2D>(p.cover), drop<ID3D11ShaderResourceView>(p.masksV), drop<ID3D11Texture2D>(p.masks);
	drop<ID3D11ShaderResourceView>(p.stillV), drop<ID3D11Texture2D>(p.still), drop<ID3D11RenderTargetView>(p.view);
	drop(p.target);
	p.moves.reset();
}

void Painter::draw(ID3D11DeviceContext* ctx, const std::vector<Want>& wants, double seconds, std::vector<std::string>* failed) {
	if (wants.empty() && pictures_.empty()) return;
	if (!ready(ctx)) {
		for (const Want& w : wants) failed->push_back(w.key);
		return;
	}
	const double t0 = nowMs();
	const goalfx::Kept kept(ctx_);  // (over the copies, too: what the game only draws on a condition would hold for them)
	for (auto it = pictures_.begin(); it != pictures_.end();) {
		const auto w = std::find_if(wants.begin(), wants.end(), [&](const Want& x) { return x.key == it->first; });
		const bool stays = w != wants.end() && w->texture == it->second.target && w->moves == it->second.moves;
		if (stays) ++it;
		else end(it->second, w == wants.end()), it = pictures_.erase(it);
	}
	bool any = false;
	for (const Want& w : wants) {
		if (!w.texture || !w.moves || !w.moves->any()) continue;
		if (!pictures_.count(w.key)) {
			Picture p;
			if (!begin(p, w)) {
				end(p, false);
				failed->push_back(w.key);
				continue;
			}
			pictures_[w.key] = p;
		}
		any = any || w.draw;
	}
	// maps of cars nobody has here any more
	for (auto it = maps_.begin(); it != maps_.end();) {
		const bool used = std::any_of(pictures_.begin(), pictures_.end(), [&](const auto& p) { return p.second.mapV == it->view; });
		if (used) ++it;
		else drop<ID3D11ShaderResourceView>(it->view), drop<ID3D11Texture2D>(it->texture), it = maps_.erase(it);
	}
	if (!any) return;

	queriesRead();
	Query& q = q_[qAt_];
	const bool ask = q.span && q.from && q.to && !q.asked;
	if (ask) ctx_->Begin(static_cast<ID3D11Query*>(q.span)), ctx_->End(static_cast<ID3D11Query*>(q.from));
	{
		ID3D11DeviceContext* c = ctx_;
		ID3D11SamplerState* s[2] = {static_cast<ID3D11SamplerState*>(lin_), static_cast<ID3D11SamplerState*>(rep_)};
		const float ones[4] = {1, 1, 1, 1};
		c->OMSetBlendState(static_cast<ID3D11BlendState*>(blend_), ones, 0xffffffff);
		c->OMSetDepthStencilState(static_cast<ID3D11DepthStencilState*>(depth_), 0);
		c->RSSetState(static_cast<ID3D11RasterizerState*>(raster_));
		c->IASetInputLayout(nullptr);
		c->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLELIST);
		c->VSSetShader(static_cast<ID3D11VertexShader*>(vs_), nullptr, 0);
		c->PSSetSamplers(0, 2, s);
		for (const Want& w : wants) {
			const auto it = pictures_.find(w.key);
			if (it == pictures_.end() || !w.draw) continue;
			const Picture& p = it->second;
			const Moves& m = *p.moves;
			Numbers n{};
			n.all[0] = static_cast<float>(p.w), n.all[1] = w.soft, n.all[2] = m.map ? 1.f : 0.f;
			if (m.design) n.how[0][0] = m.design->at(seconds), std::memcpy(n.how[1], w.live, sizeof w.live);
			for (size_t k = 0; k < m.tracks.size() && k < static_cast<size_t>(kTracks); k++) {
				const Track& t = m.tracks[k];
				const float how[4] = {t.at(seconds), t.whole ? 0.f : 1.f / t.scale, t.strength, t.dir};
				std::memcpy(n.how[k], how, sizeof how);
				std::memcpy(n.a[k], t.colours[0], 12), std::memcpy(n.b[k], t.colours[1], 12), std::memcpy(n.c[k], t.colours[2], 12);
				n.a[k][3] = static_cast<float>(t.fx) + static_cast<float>(t.tile) * .1f;
			}
			c->UpdateSubresource(static_cast<ID3D11Buffer*>(p.cb), 0, nullptr, &n, 0, 0);
			auto* rt = static_cast<ID3D11RenderTargetView*>(p.view);
			auto* cb = static_cast<ID3D11Buffer*>(p.cb);
			ID3D11ShaderResourceView* in[5 + Design::kImages] = {static_cast<ID3D11ShaderResourceView*>(p.stillV), static_cast<ID3D11ShaderResourceView*>(p.masksV), static_cast<ID3D11ShaderResourceView*>(p.coverV), static_cast<ID3D11ShaderResourceView*>(p.mapV),
			                                   static_cast<ID3D11ShaderResourceView*>(boxV_)};
			if (p.tileV) in[5] = static_cast<ID3D11ShaderResourceView*>(p.tileV);
			for (size_t k = 0; k < Design::kImages && m.design; k++) in[5 + k] = static_cast<ID3D11ShaderResourceView*>(p.imageV[k]);
			c->PSSetShader(static_cast<ID3D11PixelShader*>(p.ps), nullptr, 0);
			const D3D11_VIEWPORT v{0, 0, static_cast<float>(p.w), static_cast<float>(p.h), 0, 1};
			// only the piece of the picture where anything moves
			const auto edge = [&](int x, uint32_t size, int more) { return std::max<LONG>(0, std::min<LONG>(static_cast<LONG>(size), static_cast<LONG>(static_cast<int64_t>(x) * size / m.side) + more)); };
			D3D11_RECT piece{0, 0, static_cast<LONG>(p.w), static_cast<LONG>(p.h)};
			if (!m.design) piece = {edge(m.box[0], p.w, -2), edge(m.box[1], p.h, -2), edge(m.box[2], p.w, 2), edge(m.box[3], p.h, 2)};
			c->OMSetRenderTargets(1, &rt, nullptr);
			c->RSSetViewports(1, &v);
			c->RSSetScissorRects(1, &piece);
			c->PSSetShaderResources(0, 5 + Design::kImages, in);
			c->PSSetConstantBuffers(0, 1, &cb);
			c->Draw(3, 0);
			t_.decals++;
		}
	}
	if (ask) ctx_->End(static_cast<ID3D11Query*>(q.to)), ctx_->End(static_cast<ID3D11Query*>(q.span)), q.asked = true, qAt_ = (qAt_ + 1) % 8;
	const double ms = nowMs() - t0;
	t_.drawn++, t_.cpuMs += ms, t_.cpuWorst = std::max(t_.cpuWorst, ms);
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
		t_.gpuMs += ms, t_.gpuWorst = std::max(t_.gpuWorst, ms), t_.measured++;
		all_.gpuMs += ms, all_.measured++;
	}
}

Times Painter::takeTimes() {
	Times t = t_;
	if (t.measured) t.gpuMs /= t.measured;
	if (t.drawn) t.cpuMs /= t.drawn;
	t_ = Times{};
	return t;
}
std::string Painter::takeLog() {
	std::string out;
	out.swap(log_);
	return out;
}

void Painter::release() {
	for (auto& p : pictures_) end(p.second, true);
	pictures_.clear();
	for (MapTexture& t : maps_) drop<ID3D11ShaderResourceView>(t.view), drop<ID3D11Texture2D>(t.texture);
	maps_.clear();
	for (Query& q : q_) drop<ID3D11Query>(q.span), drop<ID3D11Query>(q.from), drop<ID3D11Query>(q.to), q.asked = false;
	qAt_ = 0;
	drop<ID3D11ShaderResourceView>(boxV_), drop<ID3D11Texture3D>(box_);
	drop<ID3D11DepthStencilState>(depth_), drop<ID3D11RasterizerState>(raster_), drop<ID3D11BlendState>(blend_), drop<ID3D11SamplerState>(rep_), drop<ID3D11SamplerState>(lin_);
	drop<ID3D11VertexShader>(vs_);
	drop(ctx_), drop(dev_);
	broken_ = false;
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
	ID3D11UnorderedAccessView* ua[8] = {};
	c->OMGetRenderTargets(8, rt, &dv);
	say("targets ", rt, sizeof rt), say("depth ", &dv, sizeof dv), let(rt, 8), let(&dv, 1);
	c->OMGetRenderTargetsAndUnorderedAccessViews(0, nullptr, nullptr, 0, 8, ua), say("writes ", ua, sizeof ua), let(ua, 8);
	std::memset(ua, 0, sizeof ua);
	c->CSGetUnorderedAccessViews(0, 8, ua), say("cs writes ", ua, sizeof ua), let(ua, 8);
	ID3D11Buffer* so[4] = {};
	c->SOGetTargets(4, so), say("stream out ", so, sizeof so), let(so, 4);
	ID3D11Predicate* only = nullptr;
	BOOL onlyIf = FALSE;
	c->GetPredication(&only, &onlyIf), say("only ", &only, sizeof only), say("only if ", &onlyIf, sizeof onlyIf), let(&only, 1);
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
	ID3D11DeviceContext1* c1 = nullptr;
	c->QueryInterface(__uuidof(ID3D11DeviceContext1), reinterpret_cast<void**>(&c1));
	// every stage: its shader, and all it reads
	const auto stage = [&](const char* name, auto* none, auto shader, auto views, auto samplers, auto numbers, auto pieces) {
		out += name;
		auto* sh = none;
		(c->*shader)(&sh, nullptr, nullptr), say(" shader ", &sh, sizeof sh), let(&sh, 1);
		ID3D11ShaderResourceView* sr[128] = {};
		(c->*views)(0, 128, sr), say(" textures ", sr, sizeof sr), let(sr, 128);
		ID3D11SamplerState* sm[16] = {};
		(c->*samplers)(0, 16, sm), say(" samplers ", sm, sizeof sm), let(sm, 16);
		ID3D11Buffer* k[14] = {};
		(c->*numbers)(0, 14, k), say(" numbers ", k, sizeof k), let(k, 14);
		if (!c1) return;
		UINT from[14] = {}, count[14] = {};
		std::memset(k, 0, sizeof k);
		(c1->*pieces)(0, 14, k, from, count), say(" from ", from, sizeof from), say(" count ", count, sizeof count), let(k, 14);
	};
#define STAGE(x, type) stage(#x, static_cast<type*>(nullptr), &ID3D11DeviceContext::x##GetShader, &ID3D11DeviceContext::x##GetShaderResources, &ID3D11DeviceContext::x##GetSamplers, &ID3D11DeviceContext::x##GetConstantBuffers, &ID3D11DeviceContext1::x##GetConstantBuffers1)
	STAGE(VS, ID3D11VertexShader), STAGE(HS, ID3D11HullShader), STAGE(DS, ID3D11DomainShader), STAGE(GS, ID3D11GeometryShader), STAGE(PS, ID3D11PixelShader), STAGE(CS, ID3D11ComputeShader);
#undef STAGE
	if (c1) c1->Release();
	return out;
}

}  // namespace anim
}  // namespace rlcc
