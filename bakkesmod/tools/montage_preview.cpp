// The montage editor's pictures without the game: a made-up arena with a car and a ball, drawn with its depth by the
// processor, then every world, change and skin as a PNG. montage_preview.exe <folder> [name of one]
// Or real pictures of the game (console: montage_probe depth 5 <folder>): montage_preview.exe <folder> <f1.txt> ...
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <functional>
#include <iterator>
#include <vector>

#include <windows.h>
#include <d3d11.h>
#include <wincodec.h>

#include "../montage/film.h"
#include "../montage/gpu.h"
#include "../montage/place.h"

using namespace montage;
namespace {
IWICImagingFactory* wic = nullptr;
bool savePng(const std::wstring& file, const uint8_t* bgra, UINT w, UINT h, UINT pitch) {
	IWICStream* st = nullptr;
	IWICBitmapEncoder* enc = nullptr;
	IWICBitmapFrameEncode* fr = nullptr;
	WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA;
	return SUCCEEDED(wic->CreateStream(&st)) && SUCCEEDED(st->InitializeFromFilename(file.c_str(), GENERIC_WRITE)) && SUCCEEDED(wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &enc)) && SUCCEEDED(enc->Initialize(st, WICBitmapEncoderNoCache)) &&
	       SUCCEEDED(enc->CreateNewFrame(&fr, nullptr)) && SUCCEEDED(fr->Initialize(nullptr)) && SUCCEEDED(fr->SetSize(w, h)) && SUCCEEDED(fr->SetPixelFormat(&fmt)) && SUCCEEDED(fr->WritePixels(h, pitch, pitch * h, const_cast<BYTE*>(bgra))) &&
	       SUCCEEDED(fr->Commit()) && SUCCEEDED(enc->Commit());
}
}  // namespace

int main(int argc, char** argv) {
	std::setvbuf(stdout, nullptr, _IONBF, 0);
	const std::string dir = argc > 1 ? argv[1] : ".";
	std::string only = argc > 2 ? argv[2] : "";
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic));
	ID3D11Device* dev = nullptr;
	ID3D11DeviceContext* ctx = nullptr;
	if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return 1;
	if (argc > 2 && std::strstr(argv[2], ".txt")) {
		Painter pic;
		pic.wait = true, pic.cache = dir;
		for (int a = 2; a < argc; a++) {
			const std::string base = std::string(argv[a]).substr(0, std::strlen(argv[a]) - 4), folder = base.substr(0, base.find_last_of("\\/")), name = folder.substr(folder.find_last_of("\\/") + 1) + "-" + base.substr(folder.size() + 1);
			std::ifstream f(argv[a]);
			int w = 0, h = 0, format = 0, dw = 0, dh = 0, delay = 0;
			View v;
			size_t cars = 0;
			const auto v3 = [&f](V3& p) { f >> p.x >> p.y >> p.z; };
			f >> w >> h >> format >> dw >> dh >> delay;
			v3(v.eye), v3(v.fwd), v3(v.right), v3(v.up), f >> v.tanX >> v.tanY >> v.hasBall, v3(v.ball), f >> cars;
			for (size_t i = 0; i < cars && f; i++) {
				Box b;
				v3(b.c), v3(b.x), v3(b.y), v3(b.z), f >> b.hx >> b.hy >> b.hz >> b.star >> b.wheels;
				for (int k = 0; k < 4; k++) v3(b.wheel[k]), f >> b.wheelR[k];
				v.cars.push_back(b);
			}
			const auto raw = [&](const std::string& file, int tw, int th, DXGI_FORMAT fm) {
				std::ifstream in(file, std::ios::binary);
				const std::string d((std::istreambuf_iterator<char>(in)), {});
				ID3D11Texture2D* t = nullptr;
				ID3D11ShaderResourceView* r = nullptr;
				if (d.size() < size_t(tw) * th * 4) return r;
				D3D11_TEXTURE2D_DESC c{};
				c.Width = tw, c.Height = th, c.MipLevels = c.ArraySize = 1, c.Format = fm, c.SampleDesc.Count = 1, c.BindFlags = D3D11_BIND_SHADER_RESOURCE;
				D3D11_SUBRESOURCE_DATA s{d.data(), UINT(tw) * 4, 0};
				if (SUCCEEDED(dev->CreateTexture2D(&c, &s, &t))) dev->CreateShaderResourceView(t, nullptr, &r), t->Release();
				return r;
			};
			ID3D11ShaderResourceView *color = raw(base + ".color", w, h, DXGI_FORMAT(format)), *depth = raw(base + ".depth", dw, dh, DXGI_FORMAT_R32_FLOAT);
			for (const char* id : {"real", "white"}) {
				Scene s;
				s.front = std::atan2(v.fwd.y, v.fwd.x) * 57.29578f;
				for (auto& y : styles())
					if (!std::strcmp(y.id, id)) s.look = y.look;
				s.look.zoom0 = s.look.zoom1 = 1, s.look.shake = 0, s.look.allCars = true;
				Moment m;
				m.now = &s, m.u = 1, m.clock = 1;
				if (!color || !pic.draw(ctx, color, depth, v, m, w, h)) {
					std::printf("%s %s: nothing %s\n", name.c_str(), id, pic.takeLog().c_str());
					continue;
				}
				D3D11_TEXTURE2D_DESC c{};
				pic.texture()->GetDesc(&c);
				c.Usage = D3D11_USAGE_STAGING, c.BindFlags = 0, c.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
				ID3D11Texture2D* back = nullptr;
				dev->CreateTexture2D(&c, nullptr, &back);
				ctx->CopyResource(back, pic.texture());
				D3D11_MAPPED_SUBRESOURCE q{};
				ctx->Map(back, 0, D3D11_MAP_READ, 0, &q);
				const std::string to = dir + "\\" + name + "-" + id + ".png";
				savePng(std::wstring(to.begin(), to.end()), static_cast<uint8_t*>(q.pData), c.Width, c.Height, q.RowPitch);
				ctx->Unmap(back, 0), back->Release();
				std::printf("%s\n", to.c_str());
			}
			if (color) color->Release();
			if (depth) depth->Release();
		}
		return 0;
	}
	const int W = 1920, H = 1080;
	View v;
	std::vector<uint32_t> px;
	std::vector<float> dep;
	arena(W, H, &v, &px, &dep);
	const auto tex = [&](const void* data, DXGI_FORMAT f) {
		D3D11_TEXTURE2D_DESC c{};
		c.Width = W, c.Height = H, c.MipLevels = c.ArraySize = 1, c.Format = f, c.SampleDesc.Count = 1, c.BindFlags = D3D11_BIND_SHADER_RESOURCE;
		D3D11_SUBRESOURCE_DATA s{data, UINT(W) * 4, 0};
		ID3D11Texture2D* t = nullptr;
		ID3D11ShaderResourceView* r = nullptr;
		dev->CreateTexture2D(&c, &s, &t), dev->CreateShaderResourceView(t, nullptr, &r);
		return r;
	};
	ID3D11ShaderResourceView *color = tex(px.data(), DXGI_FORMAT_B8G8R8A8_UNORM), *depth = tex(dep.data(), DXGI_FORMAT_R32_FLOAT);
	Painter pic;
	pic.wait = true;
	int failed = 0;
	const auto shot = [&](const std::string& name, const Moment& m, int w, int h) {
		if (!only.empty() && name.find(only) == std::string::npos) return;
		LARGE_INTEGER f, a, b;
		QueryPerformanceFrequency(&f);
		LARGE_INTEGER c0;
		QueryPerformanceCounter(&c0);
		pic.draw(ctx, color, depth, v, m, w, h);
		QueryPerformanceCounter(&a);
		std::printf("(%.0f ms to make) ", double(a.QuadPart - c0.QuadPart) * 1000 / double(f.QuadPart));
		ID3D11ShaderResourceView* s = nullptr;
		for (int i = 0; i < 5; i++) s = pic.draw(ctx, color, depth, v, m, w, h);
		D3D11_TEXTURE2D_DESC c{};
		if (!s) {
			failed++;
			std::printf("%s: nothing: %s\n", name.c_str(), pic.takeLog().c_str());
			return;
		}
		pic.texture()->GetDesc(&c);
		c.Usage = D3D11_USAGE_STAGING, c.BindFlags = 0, c.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
		ID3D11Texture2D* back = nullptr;
		dev->CreateTexture2D(&c, nullptr, &back);
		ctx->CopyResource(back, pic.texture());
		D3D11_MAPPED_SUBRESOURCE q{};
		ctx->Map(back, 0, D3D11_MAP_READ, 0, &q);
		QueryPerformanceCounter(&b);
		savePng(std::wstring(dir.begin(), dir.end()) + L"\\" + std::wstring(name.begin(), name.end()) + L".png", static_cast<uint8_t*>(q.pData), w, h, q.RowPitch);
		ctx->Unmap(back, 0), back->Release();
		std::printf("%-12s %.2f ms %s\n", name.c_str(), double(b.QuadPart - a.QuadPart) * 1000 / double(f.QuadPart) / 5, pic.takeLog().c_str());
	};
	const auto scene = [&](const char* id, const char* word) {
		Scene s;
		s.front = std::atan2(v.fwd.y, v.fwd.x) * 57.29578f;
		for (auto& y : styles())
			if (!std::strcmp(y.id, id)) s.look = y.look, s.trans = y.trans;
		if (*word) {
			Layer l;
			l.text = word, l.size = .9f, l.y = -.12f, l.edge = s.look.rimColor, l.font = "Impact";
			s.layers.push_back(l);
		}
		return s;
	};
	if (only.size() > 5 && only.substr(only.size() - 5) == ".json") {  // the scenes of a project
		std::ifstream f(only, std::ios::binary);
		const Project p = fromJson(rlcc::Json::parse(std::string((std::istreambuf_iterator<char>(f)), {})));
		only.clear();
		int i = 0;
		for (const Scene& s : p.scenes) {
			Moment m;
			m.now = &s, m.u = lengthOf(s) * .5f, m.clock = 2, m.front = std::atan2(v.fwd.y, v.fwd.x) * 57.29578f;
			std::printf("%zu things, %zu tracks ", s.things.size(), s.tracks.size());
			shot("p-" + std::to_string(i++), m, 720, 1280);
		}
		return failed;
	}
	const char* words[] = {"PEAK", "WON'T", "TITANIUM", "FALL", "", "YOU", "AIM", "WHAT", "STARS", "RETRO", "FIRE", "ICE", "GLITCH", "RIDE"};
	int i = 0;
	for (auto& y : styles()) {
		const Scene s = scene(y.id, words[i++ % 14]);
		Moment m;
		m.now = &s, m.u = 1.7f, m.clock = 3.1f;
		shot(std::string("w-") + y.id, m, 720, 1280);
	}
	const Scene a = scene("dive", ""), b = scene("space", "YOU");
	for (int t = 1; t < 7; t++) {
		Moment m;
		Scene n = b;
		n.trans = Portal;
		m.before = &a, m.now = &n, m.uBefore = 3.8f, m.u = .3f, m.t = t / 7.f, m.clock = 5 + t * .1f;
		shot("t-portal" + std::to_string(t), m, 720, 1280);
	}
	{  // a world of the player's own
		Scene s = scene("room", "BUILD");
		s.look.floor = true;
		const auto add = [&](int kind, int stuff, float x, float y, float z, float w, float d, float h, Rgb c, std::function<void(Thing&)> more = {}) {
			Thing t;
			t.kind = kind, t.stuff = stuff, t.x = x, t.y = y, t.z = z, t.w = w, t.d = d, t.h = h, t.color = c;
			if (more) more(t);
			s.things.push_back(t);
		};
		add(Ring, NeonEdges, 0, 2600, 900, 1500, 1500, 1500, {1, .2f, .8f}, [](Thing& t) { t.copies = 5, t.stepY = 700, t.stepZ = 90, t.grow = .12f, t.yaw = 0, t.thick = .03f; });
		add(Pillar, Mirror, -1500, 1800, 700, 260, 260, 1400, {.6f, .8f, 1}, [](Thing& t) { t.copies = 4, t.stepY = 900; });
		add(Cube, NeonEdges, 1300, 1700, 500, 420, 420, 420, {.1f, .9f, 1}, [](Thing& t) { t.copies = 4, t.stepY = 800, t.stepZ = 220, t.stepYaw = 25; });
		add(Sphere, NeonEdges, 700, 3400, 1500, 700, 700, 700, {1, .7f, .2f});
		add(Gate, Glow, -500, 1500, 350, 900, 120, 700, {.3f, 1, .5f});
		Moment m;
		m.now = &s, m.u = 1.7f, m.clock = 3.1f;
		shot("own", m, 720, 1280);
		s.look = Look{};
		shot("own-real", m, 1280, 720);
	}
	for (int k = Paint; k < SkinPicture; k++) {
		Scene s = scene("dark", "");
		s.look.skin = s.look.ballSkin = k, s.look.s1 = s.look.b1 = {.1f, .6f, 1}, s.look.s2 = s.look.b2 = {1, .3f, .8f}, s.look.carSat = 1;
		Moment m;
		m.now = &s, m.u = 1, m.clock = 2;
		shot("s-" + std::to_string(k), m, 720, 720);
	}
	if (only == "film") {  // two seconds with a made-up beat: is it a file others can play?
		Sound snd;
		snd.pcm.resize(48000 * 8 * 2);
		for (size_t i = 0; i < snd.pcm.size() / 2; i++) {
			const double s = double(i) / 48000, b = std::fmod(s, .5);
			snd.pcm[i * 2] = snd.pcm[i * 2 + 1] = short(18000 * std::exp(-b * 14) * std::sin(2 * 3.14159 * 60 * b) + 900 * std::sin(s * 2800));
		}
		std::string line;
		for (float b : beatsOf(snd)) line += std::to_string(b).substr(0, 5) + " ";
		std::printf("beats: %s\n", line.c_str());
		Film film;
		std::string why;
		if (!film.start(dir + "\\film.mp4", 1080, 1920, 60, snd, 0, .9f, &why)) return std::printf("film: %s\n", why.c_str()), 1;
		const Scene a1 = scene("dive", "FLY");
		Scene b1 = scene("room", "RIDE");
		b1.trans = Portal;
		LARGE_INTEGER f, t0, t1;
		QueryPerformanceFrequency(&f), QueryPerformanceCounter(&t0);
		for (int i = 0; i < 180; i++) {
			Moment m;
			m.clock = i / 60.f;
			if (i < 70) m.now = &a1, m.u = i / 60.f * 2;
			else m.before = &a1, m.now = &b1, m.uBefore = 70 / 30.f, m.u = (i - 70) / 60.f, m.t = std::min(1.f, (i - 70) / 45.f);
			pic.draw(ctx, color, depth, v, m, 1080, 1920);
			film.frame(ctx, pic.texture(), 1);
		}
		why = film.finish(ctx);
		QueryPerformanceCounter(&t1);
		std::printf("film: %s %.1f s for 3 s\n", why.empty() ? "ok" : why.c_str(), double(t1.QuadPart - t0.QuadPart) / double(f.QuadPart));
		failed += !why.empty();
	}
	return failed;
}
