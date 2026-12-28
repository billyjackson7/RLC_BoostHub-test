// LAB: animated decals beside the game (anim_gpu.cpp), on every graphics card of this PC: what one picture costs, that
// the context is left as it was found, that a loop ends where it began, and pictures to look at.
//   rlcc_anim_bench <octane.map> <folder for the pictures>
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
	if (argc < 3) return printf("rlcc_anim_bench <map> <folder>\n"), 1;
	anim::CarMap car;
	if (!car.read(file(argv[1]))) return printf("no map\n"), 1;
	std::vector<uint8_t> cover(static_cast<size_t>(car.side) * car.side);
	for (size_t i = 0; i < cover.size(); i++) cover[i] = car.half[i * 4 + 3] ? 255 : 0;
	IDXGIFactory1* fac = nullptr;
	CreateDXGIFactory1(__uuidof(IDXGIFactory1), reinterpret_cast<void**>(&fac));
	IDXGIAdapter1* ad = nullptr;
	int bad = 0;
	for (UINT i = 0; fac->EnumAdapters1(i, &ad) == S_OK; i++) {
		DXGI_ADAPTER_DESC1 ds;
		ad->GetDesc1(&ds);
		if (ds.Flags & DXGI_ADAPTER_FLAG_SOFTWARE) { ad->Release(); continue; }
		printf("\n== %ls\n", ds.Description);
		ID3D11Device* dev = nullptr;
		ID3D11DeviceContext* ctx = nullptr;
		const D3D_FEATURE_LEVEL want = D3D_FEATURE_LEVEL_11_0;
		if (FAILED(D3D11CreateDevice(ad, D3D_DRIVER_TYPE_UNKNOWN, nullptr, 0, &want, 1, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) { printf("no device\n"); ad->Release(); continue; }
		for (UINT side : {2048u, 1024u, 512u})
			for (int way = 0; way < 4; way++) {  // command list / swapped state, copied / straight
				if (side != 2048 && way != 0 && way != 1) continue;
				for (int copies : {1, 6}) {
					anim::Setup how;
					how.keep = way & 2 ? anim::Keep::Swap : anim::Keep::List;
					how.straight = way & 1;
					how.copies = copies;
					ID3D11Texture2D* t = textureLikeTheGames(dev, side, how.straight);
					// something of a game's: bound before, and still after
					ID3D11Texture2D* scene = textureLikeTheGames(dev, 256, true);
					D3D11_RENDER_TARGET_VIEW_DESC rd{DXGI_FORMAT_B8G8R8A8_UNORM_SRGB, D3D11_RTV_DIMENSION_TEXTURE2D};
					D3D11_SHADER_RESOURCE_VIEW_DESC sd{};
					sd.Format = DXGI_FORMAT_B8G8R8A8_UNORM_SRGB, sd.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, sd.Texture2D.MipLevels = 1;
					ID3D11RenderTargetView* rt = nullptr;
					ID3D11ShaderResourceView* sr = nullptr;
					dev->CreateRenderTargetView(scene, &rd, &rt), dev->CreateShaderResourceView(t, &sd, &sr);
					ctx->OMSetRenderTargets(1, &rt, nullptr), ctx->PSSetShaderResources(3, 1, &sr), ctx->VSSetShaderResources(1, 1, &sr);
					const D3D11_VIEWPORT vp{3, 4, 200, 100, 0, .5f};
					const D3D11_RECT rc{1, 2, 30, 40};
					ctx->RSSetViewports(1, &vp), ctx->RSSetScissorRects(1, &rc), ctx->IASetPrimitiveTopology(D3D11_PRIMITIVE_TOPOLOGY_TRIANGLESTRIP);
					anim::Painter p;
					const bool ok = p.begin(ctx, t, car, cover, car.side, how);
					const std::string log = p.takeLog();
					if (!ok) { printf("%s\n", log.c_str()); return 1; }
					const std::string was = anim::stateOf(ctx);
					p.draw(1.0);
					const bool kept = anim::stateOf(ctx) == was;
					bad += !kept;
					for (int f = 0; f < (copies == 1 ? 500 : 150); f++) {
						p.draw(f / 240.0);
						if (f % 4 == 3) ctx->Flush();
					}
					back(dev, ctx, t);  // the card is done
					p.draw(0);
					const auto first = back(dev, ctx, t);
					p.draw(static_cast<double>(how.loop) * 1000);
					const auto again = back(dev, ctx, t);
					const bool loops = first == again;
					bad += !loops;
					p.draw(0);
					const anim::Times ti = p.takeTimes();
					printf("%4u  %-4s %-8s x%d  graphics card %.3f ms (worst %.3f)  processor %.3f ms (worst %.3f)  state %s  loop %s\n", side, way & 2 ? "swap" : "list", way & 1 ? "straight" : "copied", copies, ti.gpuMs, ti.gpuWorst, ti.cpuMs, ti.cpuWorst,
					       kept ? "kept" : "CHANGED", loops ? "closes" : "JUMPS");
					if (side == 2048 && way == 0 && copies == 1 && i == 0)
						for (int f = 0; f < 3; f++) {
							p.draw(f * .25);
							const auto px = back(dev, ctx, t);
							char name[600];
							snprintf(name, sizeof name, "%s\\bench%d.bgra", argv[2], f);
							std::ofstream(name, std::ios::binary).write(reinterpret_cast<const char*>(px.data()), static_cast<std::streamsize>(px.size()));
						}
					p.end();
					const auto end = back(dev, ctx, t);
					if (*reinterpret_cast<const uint32_t*>(end.data()) != 0xFF14101Eu) bad++, printf("the still picture did not come back\n");
					ctx->ClearState();
					rt->Release(), sr->Release(), scene->Release(), t->Release();
				}
			}
		ctx->Release();
		const ULONG left = dev->Release();
		printf("device references left: %lu\n", left);
		bad += left != 0;
		ad->Release();
	}
	fac->Release();
	printf("\n%s\n", bad ? "SOMETHING IS WRONG" : "all right");
	return bad ? 1 : 0;
}
