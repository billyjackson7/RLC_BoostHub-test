// Moving decals beside the game (anim_gpu.cpp), on every graphics card of this PC: what a picture costs, that the
// context is left as it was found, that a loop ends where it began, that the still picture comes back, and pictures to
// look at or to hold against the editor's.
//   rlcc_anim_bench <car.rlm> <decal.rla> <folder for the pictures>
#include "anim_gpu.h"

#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>

#include <windows.h>
#include <d3d11.h>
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

int main(int argc, char** argv) {
	if (argc < 4) return printf("rlcc_anim_bench <car.rlm> <decal.rla> <folder>\n"), 1;
	auto moves = std::make_shared<anim::Moves>(anim::read(file(argv[2])));
	anim::withMap(*moves, anim::readMap(file(argv[1])));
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
			for (int k = 0; k < decals; k++) wants.push_back({"decal" + std::to_string(k), textureLikeTheGames(dev, 2048, true), moves, true, 0.f});
			// something of a game's: bound before, and still after
			ID3D11Texture2D* scene = textureLikeTheGames(dev, 256, true);
			D3D11_RENDER_TARGET_VIEW_DESC rd{DXGI_FORMAT_B8G8R8A8_UNORM_SRGB, D3D11_RTV_DIMENSION_TEXTURE2D};
			D3D11_SHADER_RESOURCE_VIEW_DESC sd{};
			sd.Format = DXGI_FORMAT_B8G8R8A8_UNORM_SRGB, sd.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, sd.Texture2D.MipLevels = 1;
			ID3D11RenderTargetView* rt = nullptr;
			ID3D11ShaderResourceView* sr = nullptr;
			dev->CreateRenderTargetView(scene, &rd, &rt), dev->CreateShaderResourceView(wants[0].texture, &sd, &sr);
			ctx->OMSetRenderTargets(1, &rt, nullptr), ctx->PSSetShaderResources(3, 1, &sr), ctx->VSSetShaderResources(1, 1, &sr);
			const D3D11_VIEWPORT vp{3, 4, 200, 100, 0, .5f};
			const D3D11_RECT rc{1, 2, 30, 40};
			ctx->RSSetViewports(1, &vp), ctx->RSSetScissorRects(1, &rc), ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP);
			anim::Painter p;
			std::vector<std::string> failed;
			const std::string was = anim::stateOf(ctx);
			p.draw(ctx, wants, 1.0, &failed);
			const bool kept = anim::stateOf(ctx) == was;
			const std::string log = p.takeLog();
			if (!failed.empty()) { printf("%s", log.c_str()); return 1; }
			for (int f = 0; f < (slow ? 3 : decals == 1 ? 600 : 200); f++) {
				p.draw(ctx, wants, f / 240.0, &failed);
				if (f % 4 == 3) ctx->Flush();
			}
			back(dev, ctx, wants[0].texture);  // the card is done
			p.draw(ctx, wants, 0, &failed);
			const auto first = back(dev, ctx, wants[0].texture);
			p.draw(ctx, wants, 6 * 28 * 5, &failed);  // whole loops of every effect at speed 100
			const bool loops = first == back(dev, ctx, wants[0].texture);
			p.draw(ctx, wants, 0, &failed);
			const anim::Times t = p.takeTimes();
			printf("%d decal(s)  graphics card %.3f ms (longest %.3f)  processor %.3f ms (longest %.3f)  state %s  loop %s\n", decals, t.gpuMs, t.gpuWorst, t.cpuMs, t.cpuWorst, kept ? "kept" : "CHANGED", loops ? "closes" : "JUMPS");
			if (decals == 1)
				for (int f = 0; f < 3; f++) {
					p.draw(ctx, wants, f * .5, &failed);
					const auto px = back(dev, ctx, wants[0].texture);
					char name[600];
					snprintf(name, sizeof name, "%s\\card%u-%d.bgra", argv[3], i, f);
					std::ofstream(name, std::ios::binary).write(reinterpret_cast<const char*>(px.data()), static_cast<std::streamsize>(px.size()));
				}
			// nobody wears the first any more; the others go with the end
			auto less = wants;
			less.erase(less.begin());
			p.draw(ctx, less, 1.0, &failed);
			bool still = *reinterpret_cast<const uint32_t*>(&back(dev, ctx, wants[0].texture)[1024 * 2048 * 4 + 4096]) == 0xFF14101Eu;
			p.release();
			for (auto& w : wants) {
				const auto px = back(dev, ctx, w.texture);
				for (size_t k = 0; k < px.size() && still; k += 4) still = *reinterpret_cast<const uint32_t*>(&px[k]) == 0xFF14101Eu;
			}
			if (!still) printf("THE STILL PICTURE DID NOT COME BACK\n");
			bad += !kept + !loops + !still + static_cast<int>(failed.size());
			ctx->ClearState();
			rt->Release(), sr->Release(), scene->Release();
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
