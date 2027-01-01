// Pictures of the mechanics training without Rocket League: mech_draw.cpp over a screenshot.
//   rlcc_mech_preview <folder for the PNGs> [background picture] [en] [width] [height]
#define RLCC_PREVIEW_NO_MAIN
#include <windows.h>

#include <d3d11.h>
#include <wincodec.h>

#include <cmath>
#include <cstdio>
#include <cwchar>
#include <string>
#include <vector>

#include "imgui.h"
#include "imgui_impl_dx11.h"
#include "mech_draw.h"

using namespace rlcc::mech;

namespace {
ID3D11Device* dev;
ID3D11DeviceContext* ctx;
IWICImagingFactory* wic;

bool load(const std::wstring& file, std::vector<uint8_t>& px, UINT& w, UINT& h) {
	IWICBitmapDecoder* d = nullptr;
	IWICBitmapFrameDecode* f = nullptr;
	IWICFormatConverter* c = nullptr;
	if (FAILED(wic->CreateDecoderFromFilename(file.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnDemand, &d)) || FAILED(d->GetFrame(0, &f)) || FAILED(wic->CreateFormatConverter(&c))) return false;
	if (FAILED(c->Initialize(f, GUID_WICPixelFormat32bppRGBA, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom))) return false;
	c->GetSize(&w, &h);
	px.resize(size_t(w) * h * 4);
	return SUCCEEDED(c->CopyPixels(nullptr, w * 4, UINT(px.size()), px.data()));
}
bool save(const std::wstring& file, const uint8_t* rgba, UINT w, UINT h, UINT pitch) {
	IWICStream* st = nullptr;
	IWICBitmapEncoder* enc = nullptr;
	IWICBitmapFrameEncode* fr = nullptr;
	WICPixelFormatGUID fmt = GUID_WICPixelFormat24bppBGR;
	std::vector<uint8_t> px(size_t(w) * h * 3);  // without the alpha the drawing left in it
	for (UINT y = 0; y < h; y++)
		for (UINT x = 0; x < w; x++)
			for (int c = 0; c < 3; c++) px[(size_t(y) * w + x) * 3 + c] = rgba[size_t(y) * pitch + x * 4 + 2 - c];
	return SUCCEEDED(wic->CreateStream(&st)) && SUCCEEDED(st->InitializeFromFilename(file.c_str(), GENERIC_WRITE)) && SUCCEEDED(wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &enc)) &&
	       SUCCEEDED(enc->Initialize(st, WICBitmapEncoderNoCache)) && SUCCEEDED(enc->CreateNewFrame(&fr, nullptr)) && SUCCEEDED(fr->Initialize(nullptr)) && SUCCEEDED(fr->SetSize(w, h)) &&
	       SUCCEEDED(fr->SetPixelFormat(&fmt)) && SUCCEEDED(fr->WritePixels(h, w * 3, UINT(px.size()), px.data())) && SUCCEEDED(fr->Commit()) && SUCCEEDED(enc->Commit());
}

/** a run up to `secs`, or its end, with the recorded perfect run as the car; `late`: the cancel comes that much later */
void play(Trainer& t, float secs, float late, int64_t* now, View* v) {
	In go;
	go.throttle = t.current().move == Move::Half ? -1.f : 1.f, go.boost = true;
	*now += 1000;
	t.frame(*now, go);
	for (int i = 0; i < int(secs * 120); i++) {
		Frame f, c;
		const bool more = ghostAt(t.spot().track, i / 120.f, t.side(), &f);
		ghostAt(t.spot().track, i / 120.f - late, t.side(), &c);
		Look l;
		l.pos = f.pos, l.f = f.f, l.u = f.u, l.r = cross(f.u, f.f);
		l.wheels = f.pos.z < 24.f && f.u.z > .9f ? 4 : 0;
		In in = f.in;
		if (late > 0.f && std::fabs(c.in.pitch - f.in.pitch) > .2f) in.pitch = c.in.pitch, in.roll = c.in.roll;
		v->mine = in, v->f = f.f, v->u = f.u, v->wheels = l.wheels;
		t.step(l, in);
		*now += 8;
		t.frame(*now, in);
		if (t.phase() == Phase::Result || !more) break;
	}
}
/** the perfect run at this moment, where the lesson has it in the world */
Look worldAt(const Trainer& t, float at, Frame* f) {
	ghostAt(t.spot().track, at, t.side(), f);
	const float a = t.spot().yaw * 3.14159265f / 180.f, c = std::cos(a), s = std::sin(a);
	const auto world = [&](V3 q) { return V3{q.x * c - q.y * s, q.x * s + q.y * c, q.z}; };
	Look l;
	const V3 p = world(f->pos);
	l.pos = {t.spot().pos.x + p.x, t.spot().pos.y + p.y, f->pos.z}, l.f = world(f->f), l.u = world(f->u), l.r = cross(l.u, l.f);
	Frame n;
	ghostAt(t.spot().track, at + .02f, t.side(), &n);
	const V3 v = world({(n.pos.x - f->pos.x) * 50.f, (n.pos.y - f->pos.y) * 50.f, (n.pos.z - f->pos.z) * 50.f});
	l.vel = v, l.ball = t.spot().ball;
	if (t.current().move == Move::Reset) l.ball = {l.pos.x, l.pos.y, l.pos.z + 130.f};
	const bool wall = std::fabs(l.pos.x) > 4000.f && std::fabs(l.u.x) > .9f;
	l.wheels = l.touch = (f->pos.z < 24.f && f->u.z > .9f) || wall ? 4 : 0;
	return l;
}
/** step by step up to the moment the world stands before `step` (t is on that lesson already) */
void standAt(Trainer& t, Step step, int64_t* now, View* v) {
	for (int i = 0; i < 1500; i++) {
		const Want w = t.want();
		In in;
		in.throttle = 1.f, in.boost = w.boost && !(t.now() == step && step == Fly);
		if (t.now() != step) {
			if (w.stick) in.pitch = -w.y, in.yaw = w.roll ? 0.f : w.x, in.roll = w.roll ? w.x : 0.f;
			if (w.jump) in.jump = w.keeps || i % 6 < 3;
		}
		t.frame(*now += 8, in);
		Frame f;
		Look l = worldAt(t, t.runTime(), &f);
		if (t.now() == Touch && t.runTime() > 1.7f) l.touch = 4;  // (the ball is there then)
		if (!t.waits() && t.phase() == Phase::Run) t.step(l, in);
		v->f = f.f, v->u = f.u, v->wheels = l.wheels, v->mine = in;
		if (t.waits() && t.now() == step) return;
	}
	std::fprintf(stderr, "never stood at %d (is at %d, phase %d)\n", int(step), int(t.now()), int(t.phase()));
}
}  // namespace

int wmain(int argc, wchar_t** argv) {
	const std::wstring out = argc > 1 ? argv[1] : L".", bg = argc > 2 ? argv[2] : L"";
	const bool de = !(argc > 3 && std::wstring(argv[3]) == L"en");
	const UINT W = argc > 4 ? _wtoi(argv[4]) : 1920, H = argc > 5 ? _wtoi(argv[5]) : 1080;
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic));
	if (!wic || FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return std::fprintf(stderr, "no D3D11 device\n"), 1;
	D3D11_TEXTURE2D_DESC td{};
	td.Width = W, td.Height = H, td.MipLevels = td.ArraySize = 1, td.Format = DXGI_FORMAT_R8G8B8A8_UNORM, td.SampleDesc.Count = 1, td.BindFlags = D3D11_BIND_RENDER_TARGET;
	ID3D11Texture2D *rt = nullptr, *back = nullptr;
	dev->CreateTexture2D(&td, nullptr, &rt);
	ID3D11RenderTargetView* rtv = nullptr;
	dev->CreateRenderTargetView(rt, nullptr, &rtv);
	td.Usage = D3D11_USAGE_STAGING, td.BindFlags = 0, td.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
	dev->CreateTexture2D(&td, nullptr, &back);
	ImGui::CreateContext();
	ImGuiIO& io = ImGui::GetIO();
	io.DisplaySize = ImVec2(float(W), float(H)), io.IniFilename = nullptr;
	const float s = H / 1080.f;
	Fonts fonts;
	fonts.text = io.Fonts->AddFontFromFileTTF("C:\\Windows\\Fonts\\bahnschrift.ttf", std::round(23.f * s));
	fonts.big = io.Fonts->AddFontFromFileTTF("C:\\Windows\\Fonts\\bahnschrift.ttf", std::round(40.f * s));
	ImGui_ImplDX11_Init(dev, ctx);
	ID3D11ShaderResourceView* pic = nullptr;
	std::vector<uint8_t> px;
	UINT bw = 0, bh = 0;
	if (!bg.empty() && load(bg, px, bw, bh)) {
		D3D11_TEXTURE2D_DESC d{};
		d.Width = bw, d.Height = bh, d.MipLevels = d.ArraySize = 1, d.Format = DXGI_FORMAT_R8G8B8A8_UNORM, d.SampleDesc.Count = 1, d.BindFlags = D3D11_BIND_SHADER_RESOURCE;
		D3D11_SUBRESOURCE_DATA sd{px.data(), bw * 4, 0};
		ID3D11Texture2D* x = nullptr;
		dev->CreateTexture2D(&d, &sd, &x);
		dev->CreateShaderResourceView(x, nullptr, &pic);
	}
	const wchar_t* names[] = {L"ready", L"jump", L"waits", L"roll", L"clean", L"late", L"demo", L"menu", L"settings", L"kickoff", L"menu-aerial", L"menu-wall", L"menu-reset", L"aerial", L"second", L"wall", L"fly", L"touch", L"shot", L"backflip"};
	for (int n = 0; n < 20; n++) {
		View v;
		Anim an;
		int64_t now = 100000;
		v.on = true, v.de = de;
		v.pad = n == 9 ? Pad::Keys : Pad::PlayStation;
		const char* ks[] = {"Hoch", "Links", "Runter", "Rechts"};
		for (int i = 0; i < 4; i++) v.key[i] = ks[i];
		v.jump = "X", v.roll = "L1", v.boost = "O", v.throttle = "R2";
		Trainer& t = v.t;
		for (int i = 0; i < 3; i++) t.progress(i).stage = 4 - i, t.progress(i).tries = 24 - i * 5, t.progress(i).clean = 15 - i * 4, t.progress(i).bestRow = 6 - i;
		t.progress(2).best = 1.21f, t.progress(2).won = 1;
		t.settings.mode = n == 2 ? Mode::Steps : n == 4 ? Mode::Full : Mode::Coach;
		for (int i = 8; i < 14; i++) t.progress(i).stage = 13 - i, t.progress(i).tries = 20, t.progress(i).clean = 9;
		t.start(n == 9 ? 6 : n == 2 ? 3 : n == 10 || n == 19 ? 8 : n == 11 ? 14 : n == 12 ? 19 : n == 13 || n == 14 ? 10 : n == 15 || n == 16 ? 14 : n > 16 ? n : 2, now);
		if (n >= 10 && n <= 12) t.key(Key::Menu, now);
		if (n >= 13 && n <= 18) {
			static const Step at[] = {Jump, Second, Turn, Fly, Shot, Shot};
			t.settings.mode = Mode::Steps;
			t.key(Key::Restart, now);
			if (n == 17) {
				standAt(t, Turn, &now, &v);
				v.meet = {W * .5f, H * .34f}, v.meetR = H * .06f;
			} else {
				standAt(t, at[n - 13], &now, &v);
			}
		}
		if (n == 19) {
			t.settings.mode = Mode::Full;
			t.key(Key::Restart, now);
			for (int i = 0; i < 400 && t.phase() != Phase::Result; i++) {
				Frame f;
				const Look l = worldAt(t, t.runTime(), &f);
				In in = f.in;
				if (t.judge().at() == Second) in.pitch = 1.f;
				if (t.phase() == Phase::Ready) in.throttle = 1.f;
				t.frame(now += 8, in);
				t.step(l, in), v.f = f.f, v.u = f.u, v.wheels = l.wheels, v.mine = in;
			}
			now += 400;
		}
		if (n == 1) play(t, .3f, 0.f, &now, &v);
		if (n == 2) {
			// stands still at the cancel, on its roof
			In go;
			go.throttle = -1.f;
			t.frame(now += 1000, go);
			for (int i = 0; i < 400 && !(t.waits() && t.now() == Cancel); i++) {
				Frame f;
				ghostAt(0, std::min(.56f, i / 120.f), 1, &f);
				Look l;
				l.f = f.f, l.u = f.u, l.r = cross(f.u, f.f), l.pos = f.pos, l.wheels = f.pos.z < 22.f ? 4 : 0;
				In in;
				in.throttle = -1.f;
				if (t.now() <= Flip && i % 3 == 0) in.jump = true;
				if (t.now() == Flip) in.pitch = 1.f;
				t.frame(now += 8, in);
				if (!t.waits()) t.step(l, in);
				v.f = f.f, v.u = f.u, v.wheels = l.wheels, v.mine = in;
			}
		}
		if (n == 3) play(t, .78f, 0.f, &now, &v);
		if (n == 4) play(t, 9.f, 0.f, &now, &v), now += 400;
		if (n == 5) {
			for (int k = 0; k < 3; k++) {
				if (k) now += 5000, t.frame(now, In{});
				play(t, 9.f, .22f, &now, &v);
			}
			now += 400;
		}
		if (n == 6) t.key(Key::Demo, now), play(t, .5f, 0.f, &now, &v);
		if (n == 7) t.key(Key::Menu, now);
		if (n == 8) t.key(Key::Menu, now), t.key(Key::TabRight, now), t.key(Key::Down, now);
		if (n == 9) play(t, .55f, 0.f, &now, &v);
		if (n == 1 || n == 3 || n == 6 || n == 9) {
			// the perfect car beside the player's
			Frame f;
			ghostAt(t.spot().track, t.runTime(), t.side(), &f);
			const V3 eye{-600, 0, 210};
			carFaces({60, 330, f.pos.z}, f.f, f.u, eye, 1.f, [&](V3 q, P2* o) {
				const float deep = q.x - eye.x;
				*o = {W * .5f + (q.y - eye.y) / deep * W * .5f, H * .62f - (q.z - eye.z + 60.f) / deep * W * .5f};
				return deep > 10.f;
			}, &v.ghost);
			sortFaces(&v.ghost);
			float topY = 1e9f, mx = 0;
			for (const Face2& q : v.ghost) topY = std::min(topY, q.p[0].y), mx += q.p[0].x / v.ghost.size();
			v.ghostTag = {mx, topY}, v.ghostShows = true;
		}
		if (n == 17 || n == 18)  // the way of the ball, as the game would show it
			for (int i = 0; i < 16; i++) v.way.push_back({W * (.42f + .011f * i), H * (.42f - .018f * i + .0011f * i * i)}), v.wayGoal = n == 18;
		v.now = now;
		for (int frame = 0; frame < 20; frame++) {
			ImGui_ImplDX11_NewFrame();
			io.DeltaTime = 1.f / 60.f;
			ImGui::NewFrame();
			ImDrawList* dl = ImGui::GetForegroundDrawList();
			if (pic) dl->AddImage(pic, ImVec2(0, 0), io.DisplaySize);
			else dl->AddRectFilledMultiColor(ImVec2(0, 0), io.DisplaySize, IM_COL32(70, 120, 200, 255), IM_COL32(70, 120, 200, 255), IM_COL32(120, 100, 90, 255), IM_COL32(120, 100, 90, 255));
			v.now += 16;
			draw(dl, fonts, v, an, float(W), float(H));
			ImGui::Render();
			const float black[4] = {0, 0, 0, 1};
			ctx->ClearRenderTargetView(rtv, black);
			ctx->OMSetRenderTargets(1, &rtv, nullptr);
			D3D11_VIEWPORT vp{0, 0, float(W), float(H), 0, 1};
			ctx->RSSetViewports(1, &vp);
			ImGui_ImplDX11_RenderDrawData(ImGui::GetDrawData());
		}
		ctx->CopyResource(back, rt);
		D3D11_MAPPED_SUBRESOURCE m;
		if (SUCCEEDED(ctx->Map(back, 0, D3D11_MAP_READ, 0, &m))) {
			save(out + L"\\mech-" + names[n] + L".png", static_cast<uint8_t*>(m.pData), W, H, m.RowPitch);
			ctx->Unmap(back, 0);
		}
	}
	return 0;
}
