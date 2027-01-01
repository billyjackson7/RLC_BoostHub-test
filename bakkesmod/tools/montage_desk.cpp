// The montage editor beside the game: the same desk as in Rocket League (montage/desk.h), over a made-up replay or over
// pictures of a finished film. Somebody's hand is a file of steps: it presses buttons by their names, types, drags,
// takes pictures and films, and asks whether the project is what it should be now.
//
//   montage_desk.exe <folder for what comes out> <steps.txt> [--size 1920x1080] [--en] [--home <folder>]
//
// --home stands for "Documents\BoostHub Montage" and is a folder inside the first one if nothing is said.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <iterator>
#include <sstream>

#include <windows.h>
#include <d3d11.h>
#include <wincodec.h>

#include "imgui.h"
#include "imgui_impl_dx11.h"

#include "../montage/desk.h"
#include "../montage/seen.h"
#include "../montage/place.h"

using namespace montage;
namespace fs = std::filesystem;
namespace {
ID3D11Device* dev = nullptr;
ID3D11DeviceContext* ctx = nullptr;
IWICImagingFactory* wic = nullptr;

bool savePng(const std::wstring& file, const uint8_t* bgra, UINT w, UINT h, UINT pitch) {
	IWICStream* st = nullptr;
	IWICBitmapEncoder* enc = nullptr;
	IWICBitmapFrameEncode* fr = nullptr;
	WICPixelFormatGUID fmt = GUID_WICPixelFormat24bppBGR;
	std::vector<uint8_t> px(size_t(w) * h * 3);
	for (UINT y = 0; y < h; y++)
		for (UINT x = 0; x < w; x++) std::memcpy(&px[(size_t(y) * w + x) * 3], bgra + size_t(y) * pitch + x * 4, 3);
	return SUCCEEDED(wic->CreateStream(&st)) && SUCCEEDED(st->InitializeFromFilename(file.c_str(), GENERIC_WRITE)) && SUCCEEDED(wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &enc)) && SUCCEEDED(enc->Initialize(st, WICBitmapEncoderNoCache)) &&
	       SUCCEEDED(enc->CreateNewFrame(&fr, nullptr)) && SUCCEEDED(fr->Initialize(nullptr)) && SUCCEEDED(fr->SetSize(w, h)) && SUCCEEDED(fr->SetPixelFormat(&fmt)) && SUCCEEDED(fr->WritePixels(h, w * 3, w * 3 * h, px.data())) && SUCCEEDED(fr->Commit()) &&
	       SUCCEEDED(enc->Commit());
}
ID3D11ShaderResourceView* texture(const void* data, UINT w, UINT h, DXGI_FORMAT f) {
	D3D11_TEXTURE2D_DESC c{};
	c.Width = w, c.Height = h, c.MipLevels = c.ArraySize = 1, c.Format = f, c.SampleDesc.Count = 1, c.BindFlags = D3D11_BIND_SHADER_RESOURCE;
	D3D11_SUBRESOURCE_DATA s{data, w * 4, 0};
	ID3D11Texture2D* t = nullptr;
	ID3D11ShaderResourceView* r = nullptr;
	if (SUCCEEDED(dev->CreateTexture2D(&c, &s, &t))) dev->CreateShaderResourceView(t, nullptr, &r), t->Release();
	return r;
}
ID3D11ShaderResourceView* picture(const fs::path& file) {
	IWICBitmapDecoder* dec = nullptr;
	IWICBitmapFrameDecode* fr = nullptr;
	IWICFormatConverter* cv = nullptr;
	UINT w = 0, h = 0;
	if (FAILED(wic->CreateDecoderFromFilename(file.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &dec))) return nullptr;
	dec->GetFrame(0, &fr), wic->CreateFormatConverter(&cv);
	cv->Initialize(fr, GUID_WICPixelFormat32bppBGRA, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom), cv->GetSize(&w, &h);
	std::vector<uint8_t> px(size_t(w) * h * 4);
	cv->CopyPixels(nullptr, w * 4, UINT(px.size()), px.data());
	cv->Release(), fr->Release(), dec->Release();
	return texture(px.data(), w, h, DXGI_FORMAT_B8G8R8A8_UNORM);
}
double ms() {
	static LARGE_INTEGER f{};
	LARGE_INTEGER t;
	if (!f.QuadPart) QueryPerformanceFrequency(&f);
	QueryPerformanceCounter(&t);
	return double(t.QuadPart) * 1000 / double(f.QuadPart);
}
int vk(const std::string& k) {
	static const std::map<std::string, int> names = {{"space", VK_SPACE}, {"enter", VK_RETURN}, {"escape", VK_ESCAPE}, {"delete", VK_DELETE}, {"back", VK_BACK}, {"left", VK_LEFT}, {"right", VK_RIGHT}, {"up", VK_UP}, {"down", VK_DOWN}, {"home", VK_HOME}, {"end", VK_END}, {"tab", VK_TAB}, {"plus", VK_OEM_PLUS}, {"minus", VK_OEM_MINUS}};
	const auto i = names.find(k);
	return i != names.end() ? i->second : std::toupper(static_cast<unsigned char>(k[0]));
}
}  // namespace

/** the desk with a replay that is none: it loads, jumps and plays as the game's does, only at once */
class Bench : public Desk {
public:
	fs::path data;
	bool closed = false;
	int letters = 0;  // fonts that came: the picture of them has to be made anew
	std::vector<std::function<void()>> asked;
	struct Want {
		const char* id;
		std::wstring file;
		int px;
	};
	std::map<std::string, ImFont*> fonts;
	std::vector<std::pair<std::string, Want>> wanted;
	Painter paint;
	ID3D11ShaderResourceView *color = nullptr, *depth = nullptr;
	std::vector<ID3D11ShaderResourceView*> film;  // pictures of a finished film
	float filmFps = 10;
	std::string loading, map;
	float loadTo = 0, clock = 0;
	int wait = 0, jump = 0, still = 0;
	std::vector<std::string> said;

	void begin(const fs::path& home, bool german) {
		home_ = home.u8string(), german_ = german;
		draft_.look.vignette = 0, music_.silent = true;
		paint.cache = (data / "shaders").string(), paint.wait = true;
		fs::create_directories(paint.cache);
	}
	void paintIt(unsigned c) { accent_ = c; }
	Json state() {
		Json j = toJson(film_), u = Json::object();
		u.set("scene", scene_), u.set("t", double(t_)), u.set("onFilm", onFilm_), u.set("playing", playing_), u.set("in", double(in_)), u.set("out", double(out_)), u.set("left", left_), u.set("right", right_), u.set("layer", layer_), u.set("thing", thing_), u.set("file", file_), u.set("now", double(now_));
		u.set("scenes", int(film_.scenes.size())), u.set("length", double(lengthOf(film_))), u.set("said", said_), u.set("bad", saidBad_), u.set("closed", closed), u.set("opened", opened), u.set("paused", wantPause_), u.set("making", make_.on), u.set("want", make_.want), u.set("zoom", double(zoom_)), u.set("map", map), u.set("past", int(past_.size())), u.set("pastAt", int(pastAt_)), u.set("renaming", renaming_);
		u.set("cardMoved", cards_.moved);
		int borrowed = 0;  // scenes that show a picture which is another scene's own
		for (size_t k = 0; k < near_.size() && k < looks1_.size(); k++)
			for (auto& n : near_[k])
				if (n.look != looks1_[k] && std::find(looks1_.begin(), looks1_.end(), n.look) != looks1_.end()) borrowed++;
		u.set("borrowed", borrowed);
		u.set("typing", ImGui::GetIO().WantTextInput);
		j.set("ui", u), j.set("draft", toJson([&] { Project p; p.scenes = {draft_}; return p; }())["scenes"][size_t(0)]);
		return j;
	}
	void project(const std::string& file) { loadProject(file); }
	void fresh() { film_ = Project{}, past_.clear(), pastAt_ = 0, onFilm_ = false, t_ = 0, scene_ = 0; }
	void at(float t) { onFilm_ = true, playing_ = false, settled_ = false, t_ = t, scene_ = std::max(0, sceneOf(film_, t_, nullptr)); }
	void tabs(int left, int right) { left_ = left, right_ = right; }
	void zoom(float z) { zoom_ = z, scroll_ = 0; }
	void open(const std::string& file) { load(file, 0); }
	void film1(bool on, float done) { make_.on = on, make_.all = 1000, make_.next = (long long)(done * 1000); }
	bool idle() { return !listing_.valid() && !soundBusy_ && loading.empty() && asked.empty() && (film_.music.empty() || soundOf_ == film_.music); }

	void log(const std::string& s) override { said.push_back(s); }
	fs::path dataDir() override { return data; }
	void ask(std::function<void()> f) override { asked.push_back(f); }
	void skip(float to) override { now_ = std::max(0.f, std::min(end_, to)), jump = 2; }
	void skipToGoal(size_t i) override {
		if (i < goals_.size()) skip(goals_[i] - 6);
	}
	void load(const std::string& file, float from, const std::string& m = "") override { loading = file, map = m, loadTo = from, wait = 12, loadAt_ = (long long)GetTickCount64(); }
	void leave() override { closed = true; }
	void show(const fs::path& folder) override { opened = folder.filename().string(); }
	std::string opened;
	bool making() const override { return false; }
	bool sees() const override { return true; }
	ImFont* font(const char* name, const wchar_t* file, int px) override {
		const std::string id = name + std::to_string(px);
		const auto i = fonts.find(id);
		if (i != fonts.end()) return i->second;
		fonts[id] = nullptr;
		wanted.push_back({id, {name, file, px}});
		return nullptr;
	}
	/** between two pictures, as BakkesMod does it */
	void newFonts() {
		static const ImWchar ranges[] = {0x0020, 0x00FF, 0x0100, 0x017F, 0x2010, 0x205E, 0x2190, 0x21FF, 0x25A0, 0x25FF, 0x2713, 0x2717, 0};
		for (auto& w : wanted) {
			fs::path f = data / w.second.file;
			fonts[w.first] = ImGui::GetIO().Fonts->AddFontFromFileTTF(f.string().c_str(), float(w.second.px), nullptr, ranges);
		}
		if (!wanted.empty()) ImGui_ImplDX11_InvalidateDeviceObjects();
		wanted.clear();
	}
	void tick(float dt) {
		auto todo = std::move(asked);
		asked.clear();
		for (auto& f : todo) f();
		if (wait > 0 && --wait == 0 && !loading.empty()) {
			file_ = loading, loading.clear(), inReplay_ = true, loadAt_ = 0;
			end_ = 332, goals_ = {41.5f, 96.4f, 169.2f, 236, 304.9f}, goalBy_ = {"Ripple", "Ripple", "Nexto", "Nexto", "Ripple"}, players_ = {"Nexto", "Ripple"}, nearest_ = "Ripple";
			now_ = loadTo;
			View v;
			std::vector<uint32_t> px;
			std::vector<float> dep;
			arena(1280, 720, &v, &px, &dep);
			if (!color) color = texture(px.data(), 1280, 720, DXGI_FORMAT_B8G8R8A8_UNORM), depth = texture(dep.data(), 1280, 720, DXGI_FORMAT_R32_FLOAT);
			views_.assign(1, v);
		}
		if (jump > 0) jump--;
		clock += dt;
		if (!inReplay_) {
			if (onFilm_ && !film_.scenes.empty() && loading.empty()) load(film_.scenes[size_t(scene_)].replay, 0, film_.scenes[size_t(scene_)].map);
			return;
		}
		if (onFilm_ && !film_.scenes.empty()) {
			float u = 0;
			scene_ = std::max(0, sceneOf(film_, t_, &u));
			const Scene& s = film_.scenes[size_t(scene_)];
			if ((file_ != s.replay || map != s.map) && loading.empty()) return load(s.replay, 0, s.map);
			now_ = replayAt(s, u);
			if (!settled_ && ++still > 3) settled_ = true;
			if (settled_) still = 0;
			if (playing_ && settled_) {
				t_ += dt;
				if (t_ >= lengthOf(film_)) t_ = lengthOf(film_) - .001f, playing_ = false;
			}
		} else if (!wantPause_) {
			now_ = now_ + dt;
			if (in_ >= 0 && out_ > in_ && now_ > out_) now_ = in_;
			if (now_ >= end_) now_ = end_, wantPause_ = true;
		}
	}
	bool alive = false;  // while it is filmed, car and ball fly on
	float aliveAt = -1;
	void fly() {
		const float at = std::fmod(now_, 9.f) * .8f;
		if (!alive || !inReplay_ || std::fabs(at - aliveAt) < .02f) return;
		aliveAt = at;
		View v;
		std::vector<uint32_t> px;
		std::vector<float> dep;
		arena(960, 540, &v, &px, &dep, at);
		if (color) color->Release();
		if (depth) depth->Release();
		color = texture(px.data(), 960, 540, DXGI_FORMAT_B8G8R8A8_UNORM), depth = texture(dep.data(), 960, 540, DXGI_FORMAT_R32_FLOAT);
		views_.assign(1, v);
	}
	void look() {
		fly();
		sweepSmall(ctx, paint);
		if (!inReplay_) return placeless(ctx, paint);
		int w = 0, h = 0;
		sizeOf(film_, &w, &h);
		const bool any = onFilm_ && !film_.scenes.empty();
		const float front = std::atan2(views_.back().fwd.y, views_.back().fwd.x) * 57.29578f;
		nextCard(ctx, paint, color, depth, views_.back());
		if (!film.empty() && any) {
			monitor_ = film[size_t(std::max(0.f, std::min(float(film.size() - 1), t_ * filmFps)))];
			if (settled_) remember(ctx, paint, static_cast<ID3D11ShaderResourceView*>(monitor_), t_);
			return;
		}
		Moment m;
		float u = 0;
		const int i = any ? std::max(0, sceneOf(film_, t_, &u)) : 0;
		const Scene& s = any ? film_.scenes[size_t(i)] : draft_;
		m.now = &s, m.u = any ? (!playing_ && u < .03f ? std::min(.6f, lengthOf(s) * .5f) : u) : std::fmod(clock, 4.f), m.clock = any ? t_ : clock;
		m.front = front;
		if (any && i > 0 && s.trans != Cut && u < s.transLen && (playing_ || u > .03f)) m.before = &film_.scenes[size_t(i - 1)], m.uBefore = lengthOf(*m.before), m.t = u / s.transLen;
		paint.draw(ctx, color, depth, views_.back(), m, w * 2 / 3 / 2 * 2, h * 2 / 3 / 2 * 2);
		monitor_ = paint.view();
		if (settled_ && any) remember(ctx, paint, paint.view(), t_);
	}
	void draw() { escape_ = ImGui::IsKeyPressed(VK_ESCAPE, false), ui(); }
	/** the film was seen once: every scene has its pictures */
	void watched(const std::function<void()>& frame) {
		const float was = t_;
		for (float t = 0; t < lengthOf(film_); t += .25f) t_ = t, settled_ = playing_ = onFilm_ = true, smallAt_ = 0, frame();
		t_ = was, settled_ = playing_ = false;
	}
};

int main(int argc, char** argv) {
	std::setvbuf(stdout, nullptr, _IONBF, 0);
	if (argc < 3) return std::printf("montage_desk.exe <folder> <steps.txt> [--size 1920x1080] [--en] [--home <folder>]\n"), 1;
	const fs::path out = fs::u8path(argv[1]);
	fs::path home = out / "home";
	int W = 1920, H = 1080;
	bool german = true;
	unsigned rgb = 0;
	for (int i = 3; i < argc; i++) {
		if (!std::strcmp(argv[i], "--en")) german = false;
		if (!std::strcmp(argv[i], "--accent") && i + 1 < argc) std::sscanf(argv[++i], "#%6x", &rgb);
		if (!std::strcmp(argv[i], "--size") && i + 1 < argc) std::sscanf(argv[++i], "%dx%d", &W, &H);
		if (!std::strcmp(argv[i], "--home") && i + 1 < argc) home = fs::u8path(argv[++i]);
	}
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic));
	if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_HARDWARE, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return std::printf("no graphics card\n"), 1;
	D3D11_TEXTURE2D_DESC td{};
	td.Width = W, td.Height = H, td.MipLevels = td.ArraySize = 1, td.Format = DXGI_FORMAT_B8G8R8A8_UNORM, td.SampleDesc.Count = 1, td.BindFlags = D3D11_BIND_RENDER_TARGET | D3D11_BIND_SHADER_RESOURCE;
	ID3D11Texture2D *rt = nullptr, *staging = nullptr;
	ID3D11RenderTargetView* rtv = nullptr;
	dev->CreateTexture2D(&td, nullptr, &rt), dev->CreateRenderTargetView(rt, nullptr, &rtv);
	td.Usage = D3D11_USAGE_STAGING, td.BindFlags = 0, td.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
	dev->CreateTexture2D(&td, nullptr, &staging);

	ImGui::CreateContext();
	ImGuiIO& io = ImGui::GetIO();
	io.DisplaySize = ImVec2(float(W), float(H)), io.IniFilename = nullptr;
	const int keys[][2] = {{ImGuiKey_Tab, VK_TAB}, {ImGuiKey_LeftArrow, VK_LEFT}, {ImGuiKey_RightArrow, VK_RIGHT}, {ImGuiKey_UpArrow, VK_UP}, {ImGuiKey_DownArrow, VK_DOWN}, {ImGuiKey_Home, VK_HOME}, {ImGuiKey_End, VK_END}, {ImGuiKey_Delete, VK_DELETE}, {ImGuiKey_Backspace, VK_BACK}, {ImGuiKey_Space, VK_SPACE}, {ImGuiKey_Enter, VK_RETURN}, {ImGuiKey_Escape, VK_ESCAPE},
	    {ImGuiKey_A, 'A'}, {ImGuiKey_C, 'C'}, {ImGuiKey_V, 'V'}, {ImGuiKey_X, 'X'}, {ImGuiKey_Y, 'Y'}, {ImGuiKey_Z, 'Z'}};
	for (auto& k : keys) io.KeyMap[k[0]] = k[1];
	io.Fonts->AddFontDefault();
	ImGui_ImplDX11_Init(dev, ctx);
	seenAll() = new std::map<std::string, Seen>;

	Bench room;
	room.data = out / "data";
	fs::create_directories(room.data), fs::create_directories(home);
	room.begin(home, german);
	if (rgb) room.paintIt(0xff000000u | (rgb & 255) << 16 | (rgb & 0xff00) | rgb >> 16);
	Film film;
	bool filming = false;
	double cpu = 0, longest = 0;
	int counted = 0, points = 0, calls = 0;
	ImVec2 mouse(float(W) * .5f, float(H) * .5f);
	const auto frame = [&](float dt = 1 / 60.f) {
		room.tick(dt);
		room.look();
		room.newFonts();
		ImGui_ImplDX11_NewFrame();
		io.DeltaTime = dt, io.MousePos = mouse;
		const double a = ms();
		ImGui::NewFrame();
		room.draw();
		ImGui::Render();
		const double b = ms();
		cpu += b - a, longest = std::max(longest, b - a), counted++;
		const ImDrawData* d = ImGui::GetDrawData();
		points += d->TotalVtxCount;
		for (int i = 0; i < d->CmdListsCount; i++) calls += d->CmdLists[i]->CmdBuffer.Size;
		const float clear[4] = {0, 0, 0, 1};
		ctx->OMSetRenderTargets(1, &rtv, nullptr), ctx->ClearRenderTargetView(rtv, clear);
		D3D11_VIEWPORT vp{0, 0, float(W), float(H), 0, 1};
		ctx->RSSetViewports(1, &vp);
		ImGui_ImplDX11_RenderDrawData(ImGui::GetDrawData());
		if (filming) film.frame(ctx, rt, 1);
		io.MouseWheel = 0;
	};
	const auto rest = [&] {  // until everything that runs beside it is done
		for (int i = 0; i < 400; i++) {
			frame();
			if (i > 3 && room.idle()) break;
			if (!filming) Sleep(5);
		}
	};
	const auto shot = [&](const std::string& name) {
		ctx->CopyResource(staging, rt);
		D3D11_MAPPED_SUBRESOURCE m{};
		if (FAILED(ctx->Map(staging, 0, D3D11_MAP_READ, 0, &m))) return;
		savePng((out / (name + ".png")).wstring(), static_cast<uint8_t*>(m.pData), W, H, m.RowPitch);
		ctx->Unmap(staging, 0);
		std::printf("picture %s\n", name.c_str());
	};
	int good = 0, bad = 0, line = 0;
	const auto fail = [&](const std::string& why) {
		if (bad++ < 25) std::printf("FAILED line %d: %s\n", line, why.c_str());
	};
	/** a name ("top.undo"), a name and a place in it ("scene.0@0.9,0.5") or a place of the screen ("300,400", of 1920 x 1080) */
	const auto place = [&](const std::string& s, ImVec2* p) {
		float x = 0, y = 0;
		if (std::isdigit(static_cast<unsigned char>(s[0])) && std::sscanf(s.c_str(), "%f,%f", &x, &y) == 2) return *p = ImVec2(x * W / 1920, y * H / 1080), true;
		const size_t at = s.find('@');
		const auto i = seenAll()->find(s.substr(0, at));
		if (i == seenAll()->end() || i->second.frame < ImGui::GetFrameCount() - 1) return false;
		x = y = .5f;
		if (at != std::string::npos) std::sscanf(s.c_str() + at + 1, "%f,%f", &x, &y);
		// (scrolled out of sight: the wheel over it brings it back)
		const auto hidden = [&] {
			const Seen& r = i->second;
			const float m = (r.a.y + r.b.y) * .5f;
			return m < r.c.y + 2 ? 1 : m > r.d.y - 2 ? -1 : 0;
		};
		for (int k = 0; k < 90 && hidden(); k++) {
			mouse = ImVec2((i->second.c.x + i->second.d.x) * .5f, (i->second.c.y + i->second.d.y) * .5f), io.MouseWheel = hidden() * .5f;
			frame(), frame();
		}
		const Seen& r = i->second;
		*p = ImVec2(std::floor(r.a.x + (r.b.x - r.a.x) * x), std::floor(r.a.y + (r.b.y - r.a.y) * y));
		return true;
	};
	const auto go = [&](ImVec2 to) {
		const ImVec2 from = mouse;
		const float d = std::hypot(to.x - from.x, to.y - from.y) / H;
		const int n = filming ? std::max(8, int(18 + d * 34)) : 2;
		for (int i = 1; i <= n; i++) {
			const float k = float(i) / n, e = k * k * (3 - 2 * k);
			mouse = ImVec2(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
			frame();
		}
	};
	const auto pause = [&](int n) {
		for (int i = 0; i < n; i++) frame();
	};
	const auto value = [&](const std::string& path, std::string* to) {
		Json j = room.state();
		std::stringstream ss(path);
		for (std::string k; std::getline(ss, k, '.');) j = Json(std::isdigit(static_cast<unsigned char>(k[0])) ? j[size_t(std::atoi(k.c_str()))] : j[k]);
		if (j.isString()) *to = j.str("");
		else *to = j.dump();
	};
	std::ifstream steps(fs::u8path(argv[2]));
	if (!steps) return std::printf("no steps: %s\n", argv[2]), 1;
	std::map<std::string, std::string> kept;
	for (std::string l; std::getline(steps, l);) {
		line++;
		std::stringstream ss(l);
		std::string what, a, b;
		if (!(ss >> what) || what[0] == '#') continue;
		ss >> a;
		std::getline(ss, b);
		while (!b.empty() && (b[0] == ' ' || b[0] == '\t')) b.erase(0, 1);
		while (!b.empty() && (b.back() == '\r' || b.back() == ' ')) b.pop_back();
		ImVec2 p, q;
		if (what == "project") room.project((home / "Projects" / fs::u8path(a + (b.empty() ? "" : " " + b))).u8string()), rest();
		else if (what == "fresh") room.fresh(), pause(2);
		else if (what == "pictures") {  // of the finished film: folder, how many a second
			room.filmFps = float(std::atof(a.c_str()));
			for (int i = 1; fs::exists(fs::u8path(b) / (std::to_string(i) + ".jpg")); i++) room.film.push_back(picture(fs::u8path(b) / (std::to_string(i) + ".jpg")));
			std::printf("%zu pictures of a film\n", room.film.size());
		} else if (what == "at") room.at(float(std::atof(a.c_str()))), rest(), pause(8);
		else if (what == "tabs") room.tabs(std::atoi(a.c_str()), std::atoi(b.c_str())), pause(3);
		else if (what == "zoom") room.zoom(float(std::atof(a.c_str()))), pause(3);
		else if (what == "replay") room.open((home / "Clips" / fs::u8path(a + (b.empty() ? "" : " " + b))).u8string()), rest();
		else if (what == "making") room.film1(std::atof(a.c_str()) >= 0, float(std::atof(a.c_str()))), pause(2);
		else if (what == "watched") room.watched([&] { frame(); });
		else if (what == "rest") rest();
		else if (what == "wait") pause(std::max(1, int(std::atof(a.c_str()) * 60)));
		else if (what == "shot") frame(), shot(a);
		else if (what == "film") {
			std::string why;
			room.alive = true;
			filming = film.start((out / (a + ".mp4")).u8string(), W, H, 60, Sound{}, 0, 1, &why);
			if (!filming) fail(why);
		} else if (what == "cut") {
			filming = false;
			const std::string why = film.finish(ctx);
			why.empty() ? void(std::printf("film done\n")) : fail(why);
		} else if (what == "go" || what == "click" || what == "double" || what == "right") {
			if (!place(a, &p)) {
				fail("not there: " + a);
				continue;
			}
			go(p);
			if (what == "go") continue;
			if (filming) pause(7);
			if (what == "double") pause(20);  // (ImGui takes a click right after another one, somewhere else, for its second)
			const int k = what == "right" ? 1 : 0;
			for (int n = 0; n < (what == "double" ? 2 : 1); n++) io.MouseDown[k] = true, pause(2), io.MouseDown[k] = false, pause(2);
			pause(filming ? 16 : what == "double" ? 6 : 2);
		} else if (what == "drag") {  // from, to
			if (!place(a, &p) || !place(b, &q)) {
				fail("not there: " + a + " or " + b);
				continue;
			}
			go(p);
			io.MouseDown[0] = true, pause(3);
			const ImVec2 was = mouse;
			for (int i = 1, n = filming ? 46 : 8; i <= n; i++) {
				const float k = float(i) / n, e = k * k * (3 - 2 * k);
				mouse = ImVec2(was.x + (q.x - was.x) * e, was.y + (q.y - was.y) * e), frame();
			}
			pause(filming ? 10 : 2), io.MouseDown[0] = false, pause(filming ? 14 : 4);
		} else if (what == "hold") io.MouseDown[0] = a != "0", pause(2);
		else if (what == "wheel") io.MouseWheel = float(std::atof(a.c_str())), pause(3);
		else if (what == "ctrl" || what == "shift") (what == "ctrl" ? io.KeyCtrl : io.KeyShift) = a == "1", frame();
		else if (what == "key") {
			std::string k = a;
			io.KeyCtrl = k.rfind("ctrl+", 0) == 0 ? (k.erase(0, 5), true) : false, io.KeyShift = k.rfind("shift+", 0) == 0 ? (k.erase(0, 6), true) : false;
			const int c = vk(k);
			io.KeysDown[c] = true, pause(2), io.KeysDown[c] = false, pause(2), io.KeyCtrl = io.KeyShift = false, pause(filming ? 14 : 2);
		} else if (what == "type") {
			const std::string text = a + (b.empty() ? "" : " " + b);
			for (char c : text) io.AddInputCharacter(static_cast<unsigned char>(c)), pause(filming ? 5 : 1);
			pause(2);
		} else if (what == "sweep") {
			// every number, colour and point of the page that is open: each changes what it says it does, a right click puts it back
			std::vector<std::string> ids;
			for (auto& i : *seenAll())
				if (i.second.frame >= ImGui::GetFrameCount() - 1) ids.push_back(i.first);
			const auto path = [&](std::string k) {
				for (const char* kind : {"layer", "thing"})
					if (k.rfind(kind, 0) == 0) k = std::string(kind) + "s." + k.substr(std::strlen(kind));
				return "scenes." + a + "." + k;
			};
			const auto look = [&](const std::string& k) {
				std::string v;
				value(path(k), &v);
				return v;
			};
			const auto click = [&](const std::string& id, int button) {
				if (!place(id, &p)) return fail("not there: " + id);
				go(p), io.MouseDown[button] = true, pause(2), io.MouseDown[button] = false, pause(3);
			};
			int n = 0;
			for (auto& id : ids) {
				const std::string kind = id.substr(0, 4), k = id.size() > 4 ? id.substr(4) : "";
				if (kind == "num." && k.find('.') != std::string::npos) {
					const std::string was = look(k);
					click(id + "@0.83,0.5", 0);
					const std::string one = look(k);
					click(id + "@0.21,0.5", 0);
					one != was || look(k) != was ? void(good++) : fail(id + " changes nothing: " + was), n++;
					click(id, 1);
				} else if (kind == "key.") {
					const size_t many = room.state()["scenes"][size_t(std::atoi(a.c_str()))]["tracks"].size();
					click(id, 0);
					const size_t more = room.state()["scenes"][size_t(std::atoi(a.c_str()))]["tracks"].size();
					click(id, 0);
					more == many + 1 && room.state()["scenes"][size_t(std::atoi(a.c_str()))]["tracks"].size() == many ? void(good++) : fail(id + ": no point"), n++;
				} else if (kind == "col." && k.find('.') != std::string::npos) {
					const std::string was = look(k);
					click(id, 0), pause(2);
					if (!place(id + ".pick@0.5,0.3", &p)) fail("no colours: " + id);
					// (another colour every time: the one it has already would be no change)
					const std::string other = std::to_string(.42 + (line * 7 % 13) * .012);
					click(id + ".pick@" + other + ",0.34", 0);
					look(k) != was ? void(good++) : fail(id + " changes nothing"), n++;
					io.KeysDown[VK_ESCAPE] = true, pause(2), io.KeysDown[VK_ESCAPE] = false, pause(2);
				}
			}
			std::printf("line %d: %d values of page %s\n", line, n, b.c_str());
		} else if (what == "keep") {  // a value under a name, for "moved"
			value(a, &kept[a]);
		} else if (what == "moved") {
			std::string is;
			value(a, &is);
			is != kept[a] ? void(good++) : fail(a + " is still " + is);
		} else if (what == "same") {
			std::string is;
			value(a, &is);
			is == kept[a] ? void(good++) : fail(a + " was " + kept[a] + " and is " + is);
		} else if (what == "expect") {
			std::string is;
			value(a, &is);
			char* end = nullptr;
			const double x = std::strtod(is.c_str(), &end), y = std::atof(b.c_str());
			const bool number = end != is.c_str() && !*end;
			(is == b || (number && std::fabs(x - y) < .011)) ? void(good++) : fail(a + " is " + is + ", not " + b);
		} else if (what == "there") place(a, &p) ? void(good++) : fail("not there: " + a);
		else if (what == "gone") !place(a, &p) ? void(good++) : fail("still there: " + a);
		else if (what == "exists") fs::exists(home / fs::u8path(a + (b.empty() ? "" : " " + b))) ? void(good++) : fail("no file " + a + " " + b);
		else if (what == "list") {
			for (auto& s : *seenAll())
				if (s.second.frame >= ImGui::GetFrameCount() - 1) std::printf("  %s %.0f,%.0f %.0f,%.0f\n", s.first.c_str(), s.second.a.x, s.second.a.y, s.second.b.x, s.second.b.y);
		} else if (what == "print") {
			std::string is;
			value(a, &is), std::printf("%s = %s\n", a.c_str(), is.c_str());
		} else if (what == "measure") {
			// (without the book where everything stands: in the game there is none)
			auto* book = seenAll();
			seenAll() = nullptr;
			pause(30);
			cpu = longest = 0, counted = points = calls = 0;
			pause(1500);
			seenAll() = book;
			std::printf("%s: %.3f ms a picture, at most %.2f, %d points, %d calls\n", a.c_str(), cpu / counted, longest, points / counted, calls / counted);
		} else {
			fail("what is " + what);
		}
	}
	std::printf("montage desk: %d passed, %d failed\n", good, bad);
	return bad;
}
