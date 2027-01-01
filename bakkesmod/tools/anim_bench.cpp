// Moving decals beside the game (anim_gpu.cpp), on every graphics card of this PC: what a picture costs, that the
// context is left as it was found, that a loop ends where it began, that the still picture comes back, and pictures to
// look at or to hold against the editor's.
//   rlcc_anim_bench <car.rlm> <decal.rla> <folder for the pictures>     (six: one whole, five in half the size, as in a 3v3)
//   rlcc_anim_bench design <package folder> <folder for the pictures>   one of our own designs (decal-designs.js)
#include "anim_gpu.h"
#include "game_like.h"
#include "json.h"

#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <memory>

#include <windows.h>
#include <d3d11_1.h>
#include <dxgi.h>

using namespace rlcc;

static std::vector<uint8_t> file(const char* p) {
	std::ifstream in(p, std::ios::binary);
	return {std::istreambuf_iterator<char>(in), std::istreambuf_iterator<char>()};
}
static ID3D11Texture2D* textureLikeTheGames(ID3D11Device* d, UINT side, bool target) {
	D3D11_TEXTURE2D_DESC t{};
	t.Width = t.Height = side, t.MipLevels = t.ArraySize = 1, t.Format = DXGI_FORMAT_B8G8R8A8_TYPELESS, t.SampleDesc.Count = 1, t.Usage = D3D11_USAGE_DEFAULT;
	t.BindFlags = D3D11_BIND_SHADER_RESOURCE | (target ? D3D11_BIND_RENDER_TARGET : 0);
	std::vector<uint32_t> px(static_cast<size_t>(side) * side, 0xFF14101Eu);
	D3D11_SUBRESOURCE_DATA s{px.data(), side * 4, 0};
	ID3D11Texture2D* x = nullptr;
	d->CreateTexture2D(&t, &s, &x);
	return x;
}
static std::vector<uint8_t> back(ID3D11Device* d, ID3D11DeviceContext* c, ID3D11Texture2D* t) {
	D3D11_TEXTURE2D_DESC s;
	t->GetDesc(&s);
	s.Usage = D3D11_USAGE_STAGING, s.BindFlags = 0, s.CPUAccessFlags = D3D11_CPU_ACCESS_READ, s.MiscFlags = 0;
	ID3D11Texture2D* y = nullptr;
	d->CreateTexture2D(&s, nullptr, &y);
	c->CopyResource(y, t);
	D3D11_MAPPED_SUBRESOURCE m{};
	c->Map(y, 0, D3D11_MAP_READ, 0, &m);
	std::vector<uint8_t> out(static_cast<size_t>(s.Width) * s.Height * 4);
	for (UINT r = 0; r < s.Height; r++) memcpy(&out[static_cast<size_t>(r) * s.Width * 4], static_cast<uint8_t*>(m.pData) + static_cast<size_t>(r) * m.RowPitch, s.Width * 4);
	c->Unmap(y, 0), y->Release();
	return out;
}

/** a design's package as the core hands it to the plugin (decal-designs.js pack) */
static std::vector<uint8_t> packed(const std::string& dir) {
	const auto text = [&](const char* n) { const auto b = file((dir + "/" + n).c_str()); return std::string(b.begin(), b.end()); };
	const std::string head = text("design.json"), shader = text("shader.txt");
	const Json j = Json::parse(head);
	std::vector<uint8_t> out{'R', 'L', 'D', '1'};
	for (const std::string* s : {&head, &shader}) {
		const uint32_t n = static_cast<uint32_t>(s->size());
		out.insert(out.end(), reinterpret_cast<const uint8_t*>(&n), reinterpret_cast<const uint8_t*>(&n) + 4);
		out.insert(out.end(), s->begin(), s->end());
	}
	for (size_t i = 0; i < j["maps"].size(); i++) {
		const auto b = file((dir + "/" + j["maps"][i]["file"].str()).c_str());
		out.insert(out.end(), b.begin(), b.end());
	}
	return out;
}
/** a picture anybody can open */
static void bmp(const std::string& name, const std::vector<uint8_t>& bgra, UINT side) {
	const uint32_t size = 54 + side * side * 4, off = 54, head = 40, planes = 1 | 32 << 16;
	const int32_t w = static_cast<int32_t>(side), h = -w;
	uint8_t b[54] = {'B', 'M'};
	memcpy(b + 2, &size, 4), memcpy(b + 10, &off, 4), memcpy(b + 14, &head, 4), memcpy(b + 18, &w, 4), memcpy(b + 22, &h, 4), memcpy(b + 26, &planes, 4);
	std::ofstream o(name, std::ios::binary);
	o.write(reinterpret_cast<const char*>(b), 54), o.write(reinterpret_cast<const char*>(bgra.data()), static_cast<std::streamsize>(bgra.size()));
}

int main(int argc, char** argv) {
	if (argc < 4) return printf("rlcc_anim_bench <car.rlm> <decal.rla> <folder>\n"), 1;
	const bool whole = std::string(argv[1]) == "design";
	auto moves = std::make_shared<anim::Moves>(whole ? anim::readDesign(packed(argv[2])) : anim::read(file(argv[2])));
	if (!whole) anim::withMap(*moves, anim::readMap(file(argv[1])));
	{
		const ULONGLONG t0 = GetTickCount64();
		moves->program = anim::program(*moves);
		if (!moves->program->ok()) return printf("%s\n", moves->program->why.c_str()), 1;
		printf("the shader is made in %llu ms\n", GetTickCount64() - t0);
	}
	const UINT side = moves->design ? moves->design->side : 2048;
	if (!moves->any()) return printf("nothing moves: %s\n", moves->why.c_str()), 1;
	IDXGIFactory1* fac = nullptr;
	CreateDXGIFactory1(__uuidof(IDXGIFactory1), reinterpret_cast<void**>(&fac));
	IDXGIAdapter1* ad = nullptr;
	int bad = 0;
	for (UINT i = 0; fac->EnumAdapters1(i, &ad) == S_OK; i++) {
		DXGI_ADAPTER_DESC1 ds;
		ad->GetDesc1(&ds);
		const bool slow = ds.Flags & DXGI_ADAPTER_FLAG_SOFTWARE;  // Windows' own, without a card: is the picture the same there?
		printf("\n== %ls\n", ds.Description);
		ID3D11Device* dev = nullptr;
		ID3D11DeviceContext* ctx = nullptr;
		const D3D_FEATURE_LEVEL want = D3D_FEATURE_LEVEL_11_0;
		// as the game makes its own: for one thread
		if (FAILED(D3D11CreateDevice(ad, D3D_DRIVER_TYPE_UNKNOWN, nullptr, D3D11_CREATE_DEVICE_SINGLETHREADED, &want, 1, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) { printf("no device\n"); ad->Release(); continue; }
		for (int decals : {1, 6}) {
			std::vector<anim::Want> wants;
			for (int k = 0; k < decals; k++) wants.push_back({"decal" + std::to_string(k), textureLikeTheGames(dev, k && !moves->design ? side / 2 : side, true), moves, true, 0.f});
			// something of a game's in every corner: bound before, and still after
			D3D11_SHADER_RESOURCE_VIEW_DESC sd{};
			sd.Format = DXGI_FORMAT_B8G8R8A8_UNORM_SRGB, sd.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, sd.Texture2D.MipLevels = 1;
			ID3D11ShaderResourceView* sr = nullptr;
			dev->CreateShaderResourceView(wants[0].texture, &sd, &sr);
			auto game = std::make_unique<gamelike::Context>(dev, ctx, sr, decals > 1);
			auto watch = std::make_unique<gamelike::Watch>(ctx);
			anim::Painter p;
			std::vector<std::string> failed;
			const std::string was = anim::stateOf(ctx);
			p.draw(ctx, wants, 1.0, &failed);
			const bool kept = anim::stateOf(ctx) == was, stands = watch->stands(ctx);
			if (!stands) printf("WINDOWS WROTE ITS OWN FUNCTIONS BACK: who looks at the game's drawing is out\n"), bad++;
			ctx->SetPredication(nullptr, FALSE);  // (it would hold for our way back to the processor, too)
			const std::string log = p.takeLog();
			if (!failed.empty()) { printf("%s", log.c_str()); return 1; }
			for (int f = 0; f < (slow ? 3 : decals == 1 ? 600 : 200); f++) {
				p.draw(ctx, wants, f / 240.0, &failed);
				if (f % 4 == 3) ctx->Flush();
			}
			back(dev, ctx, wants[0].texture);  // the card is done
			p.draw(ctx, wants, 0, &failed);
			const auto first = back(dev, ctx, wants[0].texture);
			p.draw(ctx, wants, moves->design ? moves->design->loop * 7.0 : 6 * 28 * 5, &failed);  // whole loops of every effect at speed 100
			// (one of 255 is how a card rounds, no jump)
			const auto again = back(dev, ctx, wants[0].texture);
			// on an empty context, as Windows hands one out, it has to be the same picture, and it has to go on moving
			const double part = moves->design ? moves->design->loop / 3.0 : .5;
			p.draw(ctx, wants, part, &failed);
			const auto byHand = back(dev, ctx, wants[0].texture);
			p.draw(ctx, wants, 0, &failed);
			const bool moved = back(dev, ctx, wants[0].texture) != byHand;
			{
				ID3D11Device1* d1 = nullptr;
				ID3D11DeviceContext1* c1 = nullptr;
				ID3DDeviceContextState *empty = nullptr, *theirs = nullptr;
				const D3D_FEATURE_LEVEL level = dev->GetFeatureLevel();
				if (SUCCEEDED(dev->QueryInterface(__uuidof(ID3D11Device1), reinterpret_cast<void**>(&d1))) && SUCCEEDED(ctx->QueryInterface(__uuidof(ID3D11DeviceContext1), reinterpret_cast<void**>(&c1))) &&
				    SUCCEEDED(d1->CreateDeviceContextState(D3D11_1_CREATE_DEVICE_CONTEXT_STATE_SINGLETHREADED, &level, 1, D3D11_SDK_VERSION, __uuidof(ID3D11Device1), nullptr, &empty))) {
					c1->SwapDeviceContextState(empty, &theirs);
					p.draw(ctx, wants, part, &failed);
					ctx->ClearState();
					c1->SwapDeviceContextState(theirs, nullptr);
					printf("handed to Windows, our place in the game's drawing is %s\n", watch->stands(ctx) ? "kept" : "gone (that was the flicker)");
				}
				for (IUnknown* x : {static_cast<IUnknown*>(d1), static_cast<IUnknown*>(c1), static_cast<IUnknown*>(empty), static_cast<IUnknown*>(theirs)})
					if (x) x->Release();
			}
			const bool same = back(dev, ctx, wants[0].texture) == byHand;
			if (!moved || !same) printf("KEPT BY HAND: %s\n", !same ? "ANOTHER PICTURE" : "IT STANDS STILL"), bad++;
			else printf("kept by hand: the same picture, and it moves\n");
			bool loops = true;
			for (size_t k = 0; k < first.size() && loops; k++) loops = std::abs(static_cast<int>(first[k]) - static_cast<int>(again[k])) <= 2;
			p.draw(ctx, wants, 0, &failed);
			const anim::Times t = p.takeTimes();
			printf("%d decal(s)  graphics card %.3f ms (longest %.3f)  processor %.3f ms (longest %.3f)  state %s  loop %s\n", decals, t.gpuMs, t.gpuWorst, t.cpuMs, t.cpuWorst, kept ? "kept" : "CHANGED", loops ? "closes" : "JUMPS");
			if (decals == 1)
				for (int f = 0; f < 3; f++) {
					p.draw(ctx, wants, moves->design ? f * moves->design->loop / 3.0 : f * .5, &failed);
					const auto px = back(dev, ctx, wants[0].texture);
					if (moves->design) {
						bmp(std::string(argv[3]) + "/card" + std::to_string(i) + "-" + std::to_string(f) + ".bmp", px, side);
						continue;
					}
					char name[600];
					snprintf(name, sizeof name, "%s\\card%u-%d.bgra", argv[3], i, f);
					std::ofstream(name, std::ios::binary).write(reinterpret_cast<const char*>(px.data()), static_cast<std::streamsize>(px.size()));
				}
			// nobody wears the first any more; the others go with the end
			auto less = wants;
			less.erase(less.begin());
			p.draw(ctx, less, 1.0, &failed);
			bool still = *reinterpret_cast<const uint32_t*>(&back(dev, ctx, wants[0].texture)[(side / 2) * side * 4 + side * 2]) == 0xFF14101Eu;
			p.release();
			for (auto& w : wants) {
				const auto px = back(dev, ctx, w.texture);
				for (size_t k = 0; k < px.size() && still; k += 4) still = *reinterpret_cast<const uint32_t*>(&px[k]) == 0xFF14101Eu;
			}
			if (!still) printf("THE STILL PICTURE DID NOT COME BACK\n");
			bad += !kept + !loops + !still + static_cast<int>(failed.size());
			watch.reset(), game.reset();
			sr->Release();
			for (auto& w : wants) w.texture->Release();
		}
		ctx->Release();
		const ULONG left = dev->Release();
		if (left) printf("device references left: %lu\n", left);
		bad += left != 0;
		ad->Release();
	}
	fac->Release();
	printf("\n%s\n", bad ? "SOMETHING IS WRONG" : "all right");
	return bad ? 1 : 0;
}
