#include "imgui.h"

#include "plugin.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <filesystem>
#include <fstream>

#include <windows.h>
#include <d3d11.h>
#include <mmsystem.h>
#include <shellapi.h>
#include <shlobj.h>
#include <wincodec.h>
#undef GetCurrentTime

#include "bakkesmod/utilities/LoadoutUtilities.h"
#include "bakkesmod/wrappers/includes.h"
#include "bakkesmod/wrappers/GameEvent/ReplayDirectorWrapper.h"
#include "bakkesmod/wrappers/GameEvent/ReplaySoccarWrapper.h"
#include "bakkesmod/wrappers/GameObject/ReplayManagerWrapper.h"
#include "bakkesmod/wrappers/GuiManagerWrapper.h"
#include "fonts.h"
#include "perf.h"
#include "replay_file.h"
#include "texts.h"
#include "stage.h"

#pragma comment(lib, "winmm.lib")
#pragma comment(lib, "shell32.lib")

BAKKESMOD_PLUGIN(montage::Montage, "BoostHub Montage", "0.1.0", PERMISSION_ALL)

namespace montage {

namespace fs = std::filesystem;

namespace {
using namespace rlcc;
constexpr float kPi = 3.14159265f;
constexpr size_t kCacheToViewTarget = 0x4c;
constexpr const char* kCameraHook = "Function Engine.Camera.FillCameraCache";
constexpr const char* kKeyHook = "Function TAGame.GameViewportClient_TA.HandleKeyPress";
constexpr const char* kTickHook = "Function Engine.GameViewportClient.Tick";
long long now() { return static_cast<long long>(GetTickCount64()); }
V3 v3(const Vector& v) { return {v.X, v.Y, v.Z}; }
V3 operator-(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
V3 operator+(V3 a, V3 b) { return {a.x + b.x, a.y + b.y, a.z + b.z}; }
V3 operator*(V3 a, float k) { return {a.x * k, a.y * k, a.z * k}; }
bool sound(V3 a) { return std::isfinite(a.x + a.y + a.z) && std::fabs(a.x) + std::fabs(a.y) + std::fabs(a.z) < 1e5f; }
float len(V3 a) { return std::sqrt(a.x * a.x + a.y * a.y + a.z * a.z); }
std::string utf8(const std::wstring& w) {
	const int n = WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), nullptr, 0, nullptr, nullptr);
	std::string s(n, 0);
	WideCharToMultiByte(CP_UTF8, 0, w.data(), int(w.size()), s.data(), n, nullptr, nullptr);
	return s;
}
std::wstring wide(const std::string& s) {
	const int n = MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), nullptr, 0);
	std::wstring w(n, 0);
	MultiByteToWideChar(CP_UTF8, 0, s.data(), int(s.size()), w.data(), n);
	return w;
}
std::string plain(std::string s) {
	for (char& c : s) c = c == '\\' ? '/' : char(std::tolower(static_cast<unsigned char>(c)));
	return s;
}
struct Axes {
	V3 x, y, z;
};
/** Unreal's turn as three axes (forward, right, up) */
Axes axes(const Rotator& r) {
	const float k = kPi / 32768.f, p = r.Pitch * k, y = r.Yaw * k, o = r.Roll * k;
	const float sp = std::sin(p), cp = std::cos(p), sy = std::sin(y), cy = std::cos(y), sr = std::sin(o), cr = std::cos(o);
	return {{cp * cy, cp * sy, sp}, {sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp}, {-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp}};
}
bool samePov(const unsigned char* m, const POV& p) {
	POV q;
	std::memcpy(&q, m, sizeof q);
	return std::fabs(q.location.X - p.location.X) < .5f && std::fabs(q.location.Y - p.location.Y) < .5f && std::fabs(q.location.Z - p.location.Z) < .5f && std::abs(q.rotation.Yaw - p.rotation.Yaw) < 4 &&
	       std::abs(q.rotation.Pitch - p.rotation.Pitch) < 4 && std::fabs(q.FOV - p.FOV) < .1f;
}
bool savePng(const std::string& file, const uint8_t* bgra, UINT w, UINT h, UINT pitch) {
	IWICImagingFactory* wic = nullptr;
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic)))) return false;
	IWICStream* st = nullptr;
	IWICBitmapEncoder* enc = nullptr;
	IWICBitmapFrameEncode* fr = nullptr;
	WICPixelFormatGUID fmt = GUID_WICPixelFormat32bppBGRA;
	return SUCCEEDED(wic->CreateStream(&st)) && SUCCEEDED(st->InitializeFromFilename(std::wstring(file.begin(), file.end()).c_str(), GENERIC_WRITE)) && SUCCEEDED(wic->CreateEncoder(GUID_ContainerFormatPng, nullptr, &enc)) &&
	       SUCCEEDED(enc->Initialize(st, WICBitmapEncoderNoCache)) && SUCCEEDED(enc->CreateNewFrame(&fr, nullptr)) && SUCCEEDED(fr->Initialize(nullptr)) && SUCCEEDED(fr->SetSize(w, h)) && SUCCEEDED(fr->SetPixelFormat(&fmt)) &&
	       SUCCEEDED(fr->WritePixels(h, pitch, pitch * h, const_cast<BYTE*>(bgra))) && SUCCEEDED(fr->Commit()) && SUCCEEDED(enc->Commit());
}
/** how long what stands in its block takes */
struct Timed {
	OwnTime& own;
	const char* what;
	int64_t at = perf::ticks();
	~Timed() { own.add(what, perf::ms(perf::ticks() - at)); }
};
}  // namespace

// ---------------------------------------------------------------- start and end

fs::path Montage::dataDir() { return gameWrapper->GetDataFolder() / "boosthubmontage"; }
void Montage::log(const std::string& s) {
	std::ofstream f(dataDir() / "log.txt", std::ios::app);
	f << now() << " " << s << "\n";
}
void Montage::onLoad() {
	std::error_code ec;
	const fs::path data = gameWrapper->GetDataFolder() / "boosthubmontage";
	fs::create_directories(data / "shaders", ec);
	fs::remove(data / "log.txt", ec);
	paint_.cache = (data / "shaders").string();
	wchar_t* docs = nullptr;
	if (SUCCEEDED(SHGetKnownFolderPath(FOLDERID_Documents, 0, nullptr, &docs))) home_ = utf8((fs::path(docs) / L"BoostHub Montage").wstring());
	CoTaskMemFree(docs);
	// another folder for everything the editor keeps, for a look at a new version without the player's own films and projects
	{
		std::ifstream f(data / "config.json", std::ios::binary);
		const std::string other = Json::parse(std::string((std::istreambuf_iterator<char>(f)), {}))["home"].str("");
		if (!other.empty() && fs::is_directory(wide(other), ec)) home_ = other, log("home: " + other);
	}
	reflect_ = std::make_unique<uobj::Reflect>(
	    [this](int32_t i) {
		    try {
			    return gameWrapper->GetFNameByIndex(i);
		    } catch (...) {
			    return std::string();
		    }
	    },
	    [this](const std::string& s) { return gameWrapper->GetFNameIndexByString(s); });
	draft_.look.vignette = 0;
	// our other plugin (BoostHub's menu in the game) looks at it and stands aside meanwhile
	cvarManager->registerCvar("boosthub_montage_open", "0", "the montage editor is open", false, true, 0, true, 1, false);
	hub_.start(data);
	gameWrapper->HookEvent(kTickHook, [this](std::string) { tick(); });
	gameWrapper->HookEventPost(kCameraHook, [this](std::string) {
		if (!open_) return;
		const Timed t{own_[1], "camera"};
		afterCamera();
	});
	// while an arena loads the window does not keep the keyboard from the game: Escape would open the replay's own menu
	// behind the editor. Only this key is taken: with the others, and with the controller, its camera is flown
	gameWrapper->HookEventWithCaller<ActorWrapper>(kKeyHook, [this](ActorWrapper, void* params, std::string) {
		if (!open_ || !params) return;
		// HandleKeyPress(int ControllerId, name Key, byte EventType, float AmountDepressed, bool bGamepad)
		unsigned char* p = static_cast<unsigned char*>(params);
		const int32_t id = *reinterpret_cast<const int32_t*>(p + 4);
		if (id > 0 && p[12] != 1 && !(*reinterpret_cast<const uint32_t*>(p + 20) & 1) && gameWrapper->GetFNameByIndex(id) == "Escape") std::memset(p + 4, 0, 8);  // the name "None": no key
	});
	commands();
	log("loaded");
}

void Montage::onUnload() {
	gameWrapper->UnhookEvent(kTickHook);
	gameWrapper->UnhookEventPost(kCameraHook);
	gameWrapper->UnhookEvent(kKeyHook);
	hub_.stop();
	open_ = false;
	if (CVarWrapper v = cvarManager->getCvar("boosthub_montage_open")) v.setValue(0);
	{
		Lock lk(mx_);
		save();
		out_file_.cancel();
		setPace(1);
		faceAt_ = 0, gameFace(true);
	}
	music_.stop();
	if (soundThread_.joinable()) soundThread_.join();
	grab_.release();
	releaseSmall();
	paint_.release();
}

void Montage::OnOpen() {
	open_ = true, escSettle_ = true;
	if (CVarWrapper v = cvarManager->getCvar("boosthub_montage_open")) v.setValue(1);
	listAt_ = 0;
	ask([this] {
		// the garage's cars and the language are BoostHub's own
		std::ifstream f(gameWrapper->GetDataFolder() / "rlcareercore" / "presets.json", std::ios::binary);
		const std::string text((std::istreambuf_iterator<char>(f)), {});
		const Json j = Json::parse(text);
		Lock lk(mx_);
		if (j["lang"].isString()) german_ = j["lang"].str("") == "de";
		presets_.clear(), presetIds_.clear();
		for (const Json& p : j["presets"].items()) presets_.push_back(Preset::fromJson(p)), presetIds_.push_back(p["id"].str(""));
		if (film_.scenes.empty() && !begun_) {
			std::ifstream l(gameWrapper->GetDataFolder() / "boosthubmontage" / "last.txt");
			std::string last;
			std::getline(l, last);
			// (its film is there, but the game stays where it is until the player wants to see it)
			if (!last.empty()) loadProject(last), onFilm_ = false;
		}
	});
}
void Montage::OnClose() {
	open_ = false;
	if (CVarWrapper v = cvarManager->getCvar("boosthub_montage_open")) v.setValue(0);
	ask([this] {
		Lock lk(mx_);
		if (make_.on) finishFilm(false, nullptr);
		playing_ = false, onFilm_ = false;
		music_.stop();
		save();
		setPace(1);
		gameFace(true);
		// the drawing is left alone again, last in first out: hung in while our menu puts its own look on top, this file could
		// not leave the game any more, and BoostHub not bring a newer one
		if (!open_) grab_.stop();
	});
}

/** out of the replay into the main menu, where BoostHub (or Rocket League's own menu) waits */
void Montage::leave() {
	ask([this] {
		const bool was = inReplay_;
		cvarManager->executeCommand("togglemenu boosthubmontage", false);
		if (was) gameWrapper->ExecuteUnrealCommand("disconnect");
	});
}

void Montage::show(const fs::path& folder) { ShellExecuteW(nullptr, L"open", folder.c_str(), nullptr, nullptr, SW_SHOWNORMAL); }

/** BakkesMod has one set of fonts for all plugins: a file of ours is asked for once and comes some pictures later */
ImFont* Montage::font(const char* name, const wchar_t* file, int px) {
	const std::string id = std::string(name) + "_" + std::to_string(px);
	const auto it = fonts_.find(id);
	if (it != fonts_.end() && it->second) return it->second;
	GuiManagerWrapper gui = gameWrapper->GetGUIManager();
	if (!gui.memory_address) return nullptr;
	if (it != fonts_.end()) return it->second = gui.GetFont(id);
	// (the table of its letters has to outlive this file: src/fonts.h)
	static const ImWchar* const letters = rlcc::keepRanges({0x0020, 0x00FF, 0x0100, 0x017F, 0x2010, 0x205E, 0x2190, 0x21FF, 0x25A0, 0x25FF, 0x2713, 0x2717});
	const auto [r, f] = gui.LoadFont(id, "../boosthubmontage/" + utf8(file), px, nullptr, letters);
	return fonts_[id] = r == 2 ? f : nullptr;
}

/** done in the next tick, by ourselves: a job handed to BakkesMod could still wait there when this plugin is gone */
void Montage::ask(std::function<void()> f) {
	std::lock_guard<std::mutex> lk(askMx_);
	asked_.push_back(std::move(f));
}

/** what BoostHub wrote for us, found by hub_ beside the game: most of the time one look at a number */
void Montage::news() {
	Watch::News n;
	if (!hub_.take(&n)) return;
	if (n.config) {
		// the key for a clip, as BoostHub's settings have it (config.json)
		const Json& j = n.settings;
		const std::string key = j["clipKey"].str("F8");
		clipSeconds_ = float(j["clipSeconds"].asNumber(20));
		unsigned rgb = 0;
		const std::string accent = j["accent"].str("");
		accent_ = accent.size() == 7 && std::sscanf(accent.c_str(), "#%6x", &rgb) == 1 ? 0xff000000u | (rgb & 255) << 16 | (rgb & 0xff00) | rgb >> 16 : 0;
		// (its number in the game: looked for only when it is another key. BakkesMod goes through all of the game's names for
		// it, 5 to 15 ms on a fast PC: every three seconds, as before, was a stutter)
		if (key != clipName_) clipName_ = key, clipKey_ = key.empty() ? -1 : gameWrapper->GetFNameIndexByString(key);
		const int f = key.size() > 1 && key[0] == 'F' ? atoi(key.c_str() + 1) : 0;
		clipVk_ = f >= 1 && f <= 12 ? VK_F1 + f - 1 : 0;
		hub_.key(clipVk_);
	}
	for (auto& l : n.orders) cvarManager->executeCommand(l, false);
}

void Montage::clipKey() {
	// asked of the game and of Windows: the game does not hear every key (a menu of its own is open, another plugin took it)
	bool down = false;
	if (clipKey_ > 0 && !open_) {
		// (Windows is asked beside the game: it can let whoever asks wait)
		down = gameWrapper->IsKeyPressed(clipKey_) || hub_.down();
	}
	if (down && !clipDown_) clip(clipSeconds_);
	clipDown_ = down;
}

void Montage::commands() {
	const auto on = [this](const char* name, const char* what, std::function<void(const std::vector<std::string>&)> f) {
		cvarManager->registerNotifier(name, [this, f](std::vector<std::string> a) {
			try {
				f(a);
			} catch (const std::exception& e) {
				log(std::string("command: ") + e.what());
			}
		}, what, PERMISSION_ALL);
	};
	on("montage_open", "opens the montage editor", [this](const std::vector<std::string>&) {
		if (!open_) cvarManager->executeCommand("togglemenu boosthubmontage", false);
	});
	on("montage_close", "closes it", [this](const std::vector<std::string>&) {
		if (open_) cvarManager->executeCommand("togglemenu boosthubmontage", false);
	});
	on("montage_probe", "what the game can do in a replay", [this](const std::vector<std::string>& a) {
		if (a.size() > 1 && a[1] == "depth") return grab_.probe(a.size() > 2 ? atoi(a[2].c_str()) : 1, a.size() > 3 ? a[3] : "");
		if (a.size() > 1 && a[1] == "cost") return cost();
		log(probe(a.size() > 1 ? a[1] : ""));
	});
	on("montage_play", "plays a replay: file, second", [this](const std::vector<std::string>& a) {
		if (a.size() < 2) return;
		Lock lk(mx_);
		onFilm_ = false, wantPause_ = false;
		load(a[1], a.size() > 2 ? float(atof(a[2].c_str())) : 0.f);
	});
	on("montage_skip", "to a second", [this](const std::vector<std::string>& a) {
		if (a.size() > 1) skip(float(atof(a[1].c_str())));
	});
	on("montage_trace", "writes down every jump (1)", [this](const std::vector<std::string>& a) { trace_ = a.size() > 1 && a[1] == "1"; });
	on("montage_pause", "the replay stands (1) or runs (0)", [this](const std::vector<std::string>& a) {
		Lock lk(mx_);
		if (a.size() > 1) onFilm_ = false, wantPause_ = a[1] == "1";
	});
	on("montage_goal", "a little before a goal: which one, from 1", [this](const std::vector<std::string>& a) {
		if (a.size() > 1) onFilm_ = false, wantPause_ = false, skipToGoal(size_t(std::max(1, atoi(a[1].c_str())) - 1));
	});
	on("montage_project", "opens a project file", [this](const std::vector<std::string>& a) {
		Lock lk(mx_);
		if (a.size() > 1) loadProject(a[1]), onFilm_ = true, playing_ = false;
	});
	on("montage_at", "the film at a second; play", [this](const std::vector<std::string>& a) {
		Lock lk(mx_);
		if (a.size() > 1) t_ = float(atof(a[1].c_str())), settled_ = false, onFilm_ = true;
		playing_ = a.size() > 2 && a[2] == "play";
	});
	on("montage_film", "makes the film", [this](const std::vector<std::string>&) {
		Lock lk(mx_);
		make_.want = true;
	});
	on("montage_watch", "how things move", [this](const std::vector<std::string>&) { watch_ = 40; });
	on("montage_clip", "keeps the last seconds of free play or a match as a replay: how many", [this](const std::vector<std::string>& a) { clip(a.size() > 1 ? float(atof(a[1].c_str())) : 20.f); });
	on("montage_beats", "finds the beats of a piece of music and writes them down", [this](const std::vector<std::string>& a) {
		if (a.size() < 2) return;
		const std::string file = a[1];
		if (soundThread_.joinable() && !soundBusy_) soundThread_.join();
		if (soundBusy_) return;
		soundBusy_ = true;
		soundThread_ = std::thread([this, file] {
			std::string why;
			const Sound s = loadSound(file, 900, &why);
			Json j = Json::object(), b = Json::array();
			for (float t : beatsOf(s)) b.push(std::round(double(t) * 1000) / 1000);
			j.set("file", file), j.set("seconds", double(s.ok() ? s.seconds() : 0)), j.set("beats", b), j.set("why", why);
			std::ofstream(gameWrapper->GetDataFolder() / "boosthubmontage" / "beats.json", std::ios::binary) << j.dump();
			soundBusy_ = false;
		});
	});
	on("montage_scan", "plays a replay once and writes down where ball and cars are: file, how fast", [this](const std::vector<std::string>& a) {
		if (a.size() < 2) return;
		Lock lk(mx_);
		onFilm_ = playing_ = false, wantPause_ = false, in_ = out_ = -1;
		scan_ = 1, scanPace_ = a.size() > 2 ? std::max(1.f, std::min(6.f, float(atof(a[2].c_str())))) : 3.f, scanFile_ = plain(a[1]);
		load(a[1], 0);
	});
	on("montage_tab", "which page of the editor", [this](const std::vector<std::string>& a) {
		Lock lk(mx_);
		if (a.size() > 1) right_ = atoi(a[1].c_str());
		if (a.size() > 2) left_ = atoi(a[2].c_str());
	});
	on("montage_shot", "the picture as a file", [this](const std::vector<std::string>& a) {
		Lock lk(mx_);
		shotTo_ = a.size() > 1 ? a[1] : "";
	});
}

/** what stands and what the game can do, for finding out */
std::string Montage::probe(const std::string& what) {
	char b[500];
	{
		Lock lk(mx_);
		std::snprintf(b, sizeof b, "open %d, in a replay %d, second %.2f of %.2f, paused %d, pace %.2f, film %d at %.2f scene %d playing %d settled %d, views %zu cars %zu, making %d %lld of %lld, camera %s, file %s", open_ ? 1 : 0, inReplay_ ? 1 : 0, now_, end_, paused_ ? 1 : 0, pace_,
		              onFilm_ ? 1 : 0, t_, scene_, playing_ ? 1 : 0, settled_ ? 1 : 0, views_.size(), views_.empty() ? 0 : views_.back().cars.size(), make_.on ? 1 : 0, make_.next, make_.all, camState_.c_str(), file_.c_str());
		if (what == "state" || what.empty()) return b;
	}
	const auto dump = [&](void* o, const std::string& of) {
		if (!o) return log(of + ": none");
		log(of + ": " + reflect_->name(o) + " (" + reflect_->className(o) + ")");
		void* cls = nullptr;
		uobj::get(o, uobj::kClass, &cls);
		for (int up = 0; cls && up < 5; up++) {
			std::string line = "  " + reflect_->name(cls) + ":";
			void* f = nullptr;
			uobj::get(cls, uobj::kChildren, &f);
			for (int i = 0; f && i < 1500; i++) {
				const std::string kind = reflect_->className(f), n = reflect_->name(f);
				int32_t off = 0;
				uobj::get(f, uobj::kPropOffset, &off);
				if (kind == "Function") line += " " + n + "()";
				else if (what == "all") line += " " + n + "@" + std::to_string(off) + ":" + kind.substr(0, kind.find("Property"));
				void* next = nullptr;
				uobj::get(f, uobj::kNext, &next);
				f = next;
			}
			log(line);
			void* super = nullptr;
			uobj::get(cls, uobj::kSuperField, &super);
			cls = super;
		}
	};
	ReplayServerWrapper r = gameWrapper->GetGameEventAsReplay();
	dump(reinterpret_cast<void*>(r.memory_address), "game");
	if (r.memory_address) {
		ReplayWrapper rep = r.GetReplay();
		dump(reinterpret_cast<void*>(rep.memory_address), "replay");
		if (rep.memory_address) {
			char b[200];
			std::snprintf(b, sizeof b, "frames %d, record fps %.1f, now %d, time %.2f, fps %d, state %d", rep.GetNumFrames(), rep.GetRecordFPS(), r.GetCurrentReplayFrame(), r.GetReplayTimeElapsed(), r.GetReplayFPS(), int(rep.GetReplayState()));
			log(b);
		}
		dump(reflect_->object(reinterpret_cast<void*>(r.memory_address), "WorldInfo"), "world");
	}
	PlayerControllerWrapper pc = gameWrapper->GetPlayerController();
	dump(reinterpret_cast<void*>(pc.memory_address), "player");
	dump(reflect_->object(reinterpret_cast<void*>(pc.memory_address), "myHUD"), "hud");
	CameraWrapper cam = gameWrapper->GetCamera();
	return ("camera state " + (cam.memory_address ? cam.GetCameraState() + " focus " + cam.GetFocusActor() : std::string("none")));
}

/** what single questions to the game and to the disk take on this PC, for a report of stutters: nothing of it runs in every
 *  picture unless it says so */
void Montage::cost() {
	const fs::path dir = gameWrapper->GetDataFolder() / "boosthubmontage";
	const auto time = [&](const char* what, int times, const std::function<void()>& f) {
		double all = 0, worst = 0;
		for (int i = 0; i < times; i++) {
			const int64_t at = perf::ticks();
			f();
			const double ms = perf::ms(perf::ticks() - at);
			all += ms, worst = std::max(worst, ms);
		}
		char b[160];
		std::snprintf(b, sizeof b, "cost: %s: %.4f ms, longest %.4f", what, all / times, worst);
		log(b);
	};
	Watch::News n;
	time("news (every picture)", 1000, [&] { hub_.take(&n); });
	time("in a replay? (every picture)", 1000, [&] { gameWrapper->IsInReplay(); });
	time("key, the game (every picture)", 1000, [&] { gameWrapper->IsKeyPressed(clipKey_); });
	time("key, Windows (every picture)", 1000, [&] { GetAsyncKeyState(clipVk_); });
	time("a key's number", 20, [&] { gameWrapper->GetFNameIndexByString("F8"); });
	time("a key's number, unknown", 5, [&] { gameWrapper->GetFNameIndexByString("BoostHubNoSuchName"); });
	time("a file that is not there", 200, [&] { std::ifstream f(gameWrapper->GetDataFolder() / "boosthubmontage" / "none.txt"); });
	time("a small file", 50, [&] {
		std::ifstream f(dir / "config.json", std::ios::binary);
		Json::parse(std::string((std::istreambuf_iterator<char>(f)), {}));
	});
}

// ---------------------------------------------------------------- the replay

void Montage::gameFace(bool shown) {
	if (shown != faceOff_ && now() - faceAt_ < 1000) return;
	faceAt_ = now();
	CVarWrapper v = cvarManager->getCvar("cl_rendering_scaleform_disabled");
	if (v && (faceOff_ || !shown)) v.setValue(shown ? 0 : 1);
	faceOff_ = !shown;
}

/**
 * The last seconds as a replay of their own. Rocket League records every match and free play anyway (that is where its
 * goal replays come from); here a copy of the end of it is written.
 */
void Montage::clip(float seconds) {
	// BakkesMod's own notes are off for most people ("cl_notifications_enabled_beta" 0): then nothing at all was to be seen
	// after the key. The game's chat always shows it, to this player only
	const auto tell = [this](const char* title, const std::string& text) {
		log(std::string("clip key: ") + title + " / " + text);
		CVarWrapper notes = cvarManager->getCvar("cl_notifications_enabled_beta");
		if (notes && notes.getBoolValue()) gameWrapper->Toast(title, text, "default", 4.f);
		else gameWrapper->LogToChatbox(text, "BOOSTHUB");
	};
	if (gameWrapper->IsInReplay()) return;
	ServerWrapper w = gameWrapper->GetCurrentGameState();
	ReplayDirectorWrapper d = w.IsNull() ? ReplayDirectorWrapper(0) : w.GetReplayDirector();
	ReplaySoccarWrapper r = d.memory_address ? d.GetReplay() : ReplaySoccarWrapper(0);
	if (!r.memory_address || r.GetNumFrames() < 30) return tell("BoostHub Montage", L("Hier gibt es noch nichts zum Speichern.", "There is nothing to keep here yet."));
	seconds = std::max(5.f, std::min(120.f, seconds));
	const float end = r.GetCurrentTime(), from = std::max(0.f, end - seconds);
	// always from the start: a copy cut off in the middle cannot be played ("Channel.Actor is NULL")
	ReplayWrapper c = r.CreateCopy(0);
	if (!c.memory_address) return tell("BoostHub Montage", L("Der Clip konnte nicht gespeichert werden.", "The clip could not be kept."));
	SYSTEMTIME t;
	GetLocalTime(&t);
	char name[80];
	std::snprintf(name, sizeof name, "%s %04d-%02d-%02d %02d.%02d.%02d.replay", gameWrapper->IsInFreeplay() ? "Freeplay" : "Match", t.wYear, t.wMonth, t.wDay, t.wHour, t.wMinute, t.wSecond);
	const fs::path dir = fs::path(wide(home_)) / L"Clips", file = dir / name;
	std::error_code ec;
	fs::create_directories(dir, ec);
	c.ExportReplay(file);
	bool ok = false;
	{
		std::ifstream f(file, std::ios::binary);
		std::string text((std::istreambuf_iterator<char>(f)), {});
		f.close();
		ok = onlyFirstKey(&text);
		matchCar(&text);
		if (ok) std::ofstream(file, std::ios::binary).write(text.data(), std::streamsize(text.size()));
	}
	if (ok) {
		// which part of it is the clip
		Json j = Json::object();
		j.set("from", from), j.set("to", end), j.set("where", gameWrapper->IsInFreeplay() ? "freeplay" : "match"), j.set("map", gameWrapper->GetCurrentMap());
		std::ofstream(file.wstring() + L".json", std::ios::binary) << j.dump();
	}
	log(std::string("clip: ") + (ok ? utf8(file.wstring()) : "not written"));
	listAt_ = 0;
	tell(L("Clip gespeichert", "Clip kept"), ok ? L("Clip gespeichert. Du findest ihn in BoostHub im Studio unter Montage-Editor.", "Clip kept. You find it in BoostHub under Studio, Montage editor.") : L("Der Clip konnte nicht gespeichert werden.", "The clip could not be kept."));
}

void Montage::setPause(bool on) {
	paused_ = gameWrapper->IsPaused();
	// (the game only knows a switch: pressed again before the first press shows, it would undo itself, over and over)
	if (paused_ == on || now() - pauseAt_ < 700) return;
	PlayerControllerWrapper pc = gameWrapper->GetPlayerController();
	if (pc.IsNull()) return;
	uint8_t none[64] = {};
	void* hud = reflect_->object(reinterpret_cast<void*>(pc.memory_address), "myHUD");
	if (hud && reflect_->call(hud, "ReplayPause", none, sizeof none)) pauseAt_ = now();
}

void Montage::setPace(float pace) {
	ReplayServerWrapper r = gameWrapper->GetGameEventAsReplay();
	if (!r.memory_address) return void(pace_ = 1);
	void* w = reflect_->object(reinterpret_cast<void*>(r.memory_address), "WorldInfo");
	if (!w) return;
	float is = 1;
	const int off = reflect_->property(w, "TimeDilation");
	if (off > 0) uobj::get(w, size_t(off), &is);
	if (std::fabs(is - pace) < std::min(.004f, pace * .5f)) return void(pace_ = pace);
	struct {
		float v;
		uint8_t rest[60];
	} a{pace, {}};
	if (reflect_->call(w, "SetTimeDilation", &a, sizeof a)) pace_ = pace;
}

void Montage::skip(float to) {
	if (gameWrapper->IsInReplay()) seek_.to(to);
}

void Montage::skipToGoal(size_t i) {
	// (by its picture: the second is only certain once it has been played)
	if (!gameWrapper->IsInReplay() || i >= goalFrames_.size()) return;
	const int f = std::max(0, goalFrames_[i] - 180);
	seek_.to(secondOf(known_, f), f);
}

/** the jump that is asked for, step by step (seek.h). True: it is under way, nobody else touches pause and pace */
bool Montage::seekStep(int frame, float pace) {
	Seek::Now n;
	n.ms = now(), n.fresh = now() - freshAt_, n.paused = gameWrapper->IsPaused(), n.frame = frame, n.second = now_, n.ended = (end_ > 1 && now_ > end_ - .25f) || (frames_ > 9 && frame >= frames_ - 4) || (n.paused && now_ > end_ - 1);
	const Seek::Do what = seek_.step(n);
	if (trace_ && n.ms - traceAt_ > 90) traceAt_ = n.ms, log("seek: do " + std::to_string(int(what)) + " at " + std::to_string(n.second) + " frame " + std::to_string(n.frame) + (n.paused ? " paused" : "") + " to " + std::to_string(seek_.second()));
	if (what == Seek::Idle) return false;
	setPause(false), setPace(pace);
	if (what == Seek::Run) return true;
	ReplayServerWrapper r = gameWrapper->GetGameEventAsReplay();
	if (!r.memory_address) return true;
	skipAt_ = now(), eyeSet_ = false, lastFrame_ = -1;
	const float to = seek_.second();
	if (what == Seek::Reload) {
		log("a jump to " + std::to_string(to) + " hangs: the replay is loaded anew");
		loadAt_ = 0, load(file_, to, map_);
	} else if (what == Seek::Replay) {
		// (a replay that ran to its end does not jump back, it has to be played anew)
		if (!n.ended) log("a jump to " + std::to_string(to) + " does not come: played anew from there");
		r.StartPlaybackAtTime(to);
	} else if (seek_.frame() >= 0) {
		r.SkipToFrame(seek_.frame());
	} else {
		r.SkipToTime(to);
	}
	return true;
}

/** one replay after the other: asked for while another one still loads, the game goes down */
void Montage::load(const std::string& file, float from, const std::string& map) {
	if (loadAt_ && now() - loadAt_ < 4000) {
		next_ = {file, map, from, true};
		return;
	}
	next_.on = false;
	std::error_code ec;
	if (!fs::exists(wide(file), ec)) return say(std::string(L("Das Replay ist nicht mehr da: ", "The replay is gone: ")) + file, true);
	// (a clip of free play kept by an older version: the game could not play it)
	if (plainPath(file).rfind(plainPath(home_ + "/Clips/"), 0) == 0) {
		std::ifstream f(wide(file), std::ios::binary);
		std::string text((std::istreambuf_iterator<char>(f)), {});
		f.close();
		if (matchCar(&text)) {
			const fs::path to = wide(file), tmp = to.wstring() + L".tmp";
			std::ofstream o(tmp, std::ios::binary);
			o.write(text.data(), std::streamsize(text.size()));
			o.close();
			if (o) fs::rename(tmp, to, ec), log("a clip of free play put right: " + file);
			else fs::remove(tmp, ec);
		}
	}
	loadAt_ = now(), failed_ = false, wasAway_ = false, backAt_ = 0;
	log("load " + file);
	seek_.forget(), stuck_ = Stuck{};
	gameWrapper->GetReplayManagerWrapper().PlayReplayFile(file, map, std::max(0.f, from) * .86f);  // (reckoned with too many pictures a second: rather too early, the jump after it is exact)
	map_ = map, from_ = from;
}

/** the one that had to wait: when the last one stands, or did not come at all */
void Montage::loadNext(bool in) {
	if (!next_.on || now() - loadAt_ < 4000) return;
	if (in ? now() - freshAt_ < Seek::kArena : now() - loadAt_ < 20000) return;
	// (a paused game does not leave its arena)
	if (in && gameWrapper->IsPaused()) return setPause(false);
	const Next n = next_;
	load(n.file, n.from, n.map);
}

/** the seconds of the goals and of the end, by what is known of this replay's pictures */
void Montage::reckon() {
	end_ = secondOf(known_, frames_);
	goals_.clear();
	for (int f : goalFrames_) goals_.push_back(secondOf(known_, f));
}

void Montage::tick() {
	{
		OwnTime& own = own_[open_ ? 1 : 0];
		const std::string line = own.picture(now());
		if (!line.empty()) hub_.note((open_ ? "editor open, " : "editor closed, ") + line);
		always(own);
	}
	if (!open_) return;
	const Timed t{own_[1], "replay"};
	whileOpen();
}

/** in every picture of the game, whether anybody uses the editor or not: nothing here may wait, open a file or look
 *  through the game's objects */
void Montage::always(OwnTime& own) {
	std::vector<std::function<void()>> todo;
	{
		std::lock_guard<std::mutex> lk(askMx_);
		todo.swap(asked_);
	}
	for (auto& f : todo) {
		const Timed t{own, "asked by the editor"};
		try {
			f();
		} catch (const std::exception& e) {
			log(std::string("asked: ") + e.what());
		}
	}
	{
		const Timed t{own, "news"};
		news();
	}
	{
		const Timed t{own, "clip key"};
		clipKey();
	}
	const Timed t{own, "in a replay?"};
	inReplay_ = gameWrapper->IsInReplay();
}

void Montage::whileOpen() {
	const bool in = inReplay_;
	Lock lk(mx_);
	loadNext(in);
	if (!in) {
		seek_.forget();
		state();
		paused_ = false, file_.clear(), views_.clear();
		if (faceOff_) gameFace(true);
		// the game went to the arena and came back into its menu: it cannot play this one
		if (loadAt_ && !failed_) {
			if (!gameWrapper->GetCurrentMap().empty() && _stricmp(gameWrapper->GetCurrentMap().c_str(), "MENU_Main_p")) wasAway_ = true, backAt_ = 0;
			else if (wasAway_ && !backAt_) backAt_ = now();
			if (backAt_ && now() - backAt_ > 4000) failed_ = true, log("the game does not play it");
		}
		if (onFilm_) follow();
		return;
	}
	failed_ = false;
	ReplayServerWrapper r = gameWrapper->GetGameEventAsReplay();
	if (!r.memory_address) return;
	ReplayWrapper p = r.GetReplay();
	if (!p.memory_address) return;
	gameFace(false);
	paused_ = gameWrapper->IsPaused();
	// (its own second only moves with every recorded picture, some 26 a second; the game reckons on in between)
	now_ = p.GetPlaybackTime();
	auto path = p.GetFilePath();
	const std::string file = path.IsNull() ? "" : path.ToString();
	if (file != file_) {
		// (the stadium may be another one than the replay's own: asked of the game, a plugin that just came does not know)
		const std::string own = p.GetMapName(), here = gameWrapper->GetCurrentMap();
		if (_stricmp(own.c_str(), here.c_str()) == 0) map_.clear();
		else if (_stricmp(map_.c_str(), here.c_str()) != 0) map_ = here;
		file_ = file, freshAt_ = now(), dressed_.clear(), origin_.clear(), eyeSet_ = false, seek_.forget();
		{
			std::ifstream f(wide(file), std::ios::binary);
			known_ = replayKeys(std::string((std::istreambuf_iterator<char>(f)), {}));
		}
		const int frames = p.GetNumFrames();
		frames_ = frames, lastFrame_ = -1, goalFrames_.clear(), goalBy_.clear();
		for (auto& g : ReplaySoccarWrapper(p.memory_address).GetGoals()) goalFrames_.push_back(g.frame), goalBy_.push_back(g.player_name);
		reckon();
		// (the game reckons a start by 30 pictures a second, most replays have fewer: it begins too late)
		if (!onFilm_ && !scan_ && from_ > 1) seek_.to(from_);
		from_ = 0;
		std::ifstream part(wide(file + ".json"), std::ios::binary);
		if (part) {
			const Json j = Json::parse(std::string((std::istreambuf_iterator<char>(part)), {}));
			const float from = float(j["from"].asNumber(-1)), to = float(j["to"].asNumber(-1));
			if (to > 1) end_ = to;
			if (!onFilm_ && !scan_ && to > from) in_ = from, out_ = to, from > 1 ? skip(from - .5f) : void();
		}
		char b[160];
		std::snprintf(b, sizeof b, "replay: %d frames, %zu key pictures, %.1f s, %zu goals", frames, known_.size(), end_, goals_.size());
		log(b);
	}
	{
		// while it plays, picture after picture: which one stands at which second
		const int f = p.GetCurrentFrame();
		frame_ = f;
		if (f > lastFrame_ && f < lastFrame_ + 5 && lastFrame_ >= 0 && now() - skipAt_ > 400 && now() - freshAt_ > 1500 && learnSecond(known_, f, now_)) reckon();
		lastFrame_ = f;
	}
	if (make_.want) make_.want = false, startFilm();
	if (onFilm_) {
		follow();
	} else {
		// it never runs into its very end, and a marked part runs round and round
		if (!wantPause_ && !seek_.busy() && now() - skipAt_ > 1200) {
			if (in_ >= 0 && out_ > in_ + .3f && now_ >= std::min(out_ - .05f, end_ - .25f) && now_ < out_ + 1) skip(in_);
			else if (end_ > 2 && now_ >= end_ - .15f) wantPause_ = true;
		}
		const float pace = scan_ == 2 ? scanPace_ : 1;
		// it should run and stands: played anew from where it is
		if (stuck_.look(now(), !wantPause_ && !seek_.busy() && now() - freshAt_ > 4000 && now_ < end_ - .5f, frame_)) log("the replay stands still at " + std::to_string(now_) + ", once more"), seek_.to(now_);
		if (!seekStep(frame_, 1)) setPause(wantPause_), setPace(pace);
	}
	scan();
	state();
	dressCars();
	// a paused game makes no camera view of its own any more, but it draws with the one we write: changes show at once
	// (time standing nearly still instead breaks the game's camera: it divides by it)
	if (paused_) afterCamera();
}

/**
 * The film's own clock is the replay: it runs as fast as the scene wants, and where the film stands is read from it. So
 * words, colours and the car always fit together, however slow the PC is.
 */
void Montage::follow() {
	if (film_.scenes.empty()) return void(playing_ = false);
	float u = 0;
	scene_ = std::max(0, sceneOf(film_, t_, &u));
	const Scene& s = film_.scenes[size_t(scene_)];
	if (!inReplay_ || plain(file_) != plain(s.replay) || map_ != s.map) {
		settled_ = false;
		if (now() - loadAt_ > (inReplay_ ? 4000 : 20000)) load(s.replay, replayAt(s, u), s.map);
		return;
	}
	const float want = replayAt(s, u);
	// an arena that has just loaded comes out of the dark first: stopped too early it would stay dark
	if (now() - freshAt_ < 2600) return void((settled_ = false, setPause(false), setPace(1)));
	if (!settled_ && !seek_.busy()) {
		// there? A jump lands on the picture after it
		if (now_ > want - .1f && now_ < want + .25f && now() - skipAt_ > 60) settled_ = true, tries_ = 0;
		// (a place that was never recorded, right after a goal: what comes next is as near as it gets)
		else if (tries_ > 0 && now_ > want && (now_ < s.to || tries_ > 1)) settled_ = true, tries_ = 0;
		else if (++tries_ < 6) seek_.to(want);
		else log("does not settle: at " + std::to_string(now_) + ", wants " + std::to_string(want)), tries_ = 0, load(s.replay, want, s.map);
	}
	// (slowly, so that the jump's own long picture does not carry it past the place)
	if (!settled_) {
		seek_.busy() && std::fabs(seek_.second() - want) > .05f ? seek_.to(want) : void();
		if (!seekStep(frame_, .2f)) setPause(false), setPace(.2f);
		return;
	}
	if (seekStep(frame_, 1)) return;
	// (after an arena has loaded, car and ball are looked for first)
	if (!playing_ || (!sees_ && now() - freshAt_ < 12000)) return setPause(true), setPace(1);
	setPause(false);
	const float rate = make_.on ? .5f : 1.f;
	if (now_ >= s.to - .004f) {
		const int next = scene_ + 1;
		if (next >= static_cast<int>(film_.scenes.size())) {
			t_ = std::max(0.f, lengthOf(film_) - .001f);
			if (make_.on) make_.end = true;
			else playing_ = false, music_.stop();
			return;
		}
		const Scene& n = film_.scenes[size_t(next)];
		t_ = startOf(film_, next) + .0005f;
		scene_ = next, eyeSet_ = eyeSet_ && plain(n.replay) == plain(s.replay) && n.map == s.map && std::fabs(n.from - s.to) < .05f;
		if (plain(n.replay) != plain(s.replay) || n.map != s.map || std::fabs(n.from - now_) > .15f) settled_ = false;
		return;
	}
	if (now_ < s.from - .3f || now_ > s.to + .3f) return void(settled_ = false);
	const float at = sceneAt(s, now_);
	t_ = startOf(film_, scene_) + at;
	setPace(std::max(.02f, speedAt(s, at) * rate));
}

bool Montage::cameraCache(POV* pov, bool write) {
	CameraWrapper cam = gameWrapper->GetCamera();
	if (cam.IsNull()) return false;
	auto* base = reinterpret_cast<unsigned char*>(cam.memory_address);
	if (camWho_ != cam.memory_address) {
		if (now() - camScanAt_ < 300) return false;
		camScanAt_ = now(), camOff_ = 0;
		const POV p = cam.GetPOV();
		std::vector<unsigned char> mem(0x1000);
		if (uobj::read(base, mem.data(), mem.size()))
			for (size_t o = 0x100; o + kCacheToViewTarget + sizeof(POV) <= mem.size(); o += 4)
				if (samePov(&mem[o], p) && samePov(&mem[o + kCacheToViewTarget], p)) {
					camOff_ = o;
					break;
				}
		if (!camOff_) return false;
		camWho_ = cam.memory_address;
	}
	return write ? uobj::write(base + camOff_, pov, sizeof(POV)) : uobj::read(base + camOff_, pov, sizeof(POV));
}

/** a replay looked through (docs/MONTAGE-EDITOR.md): one line for every picture, for whoever looks for the best moments */
void Montage::scan() {
	if (!scan_ || plain(file_) != scanFile_ || now() - freshAt_ < 300) return;
	const fs::path to = gameWrapper->GetDataFolder() / "boosthubmontage" / "scan.csv";
	if (scan_ == 1) {
		scan_ = 2, scanAt_ = -1;
		scanOut_.open(to.wstring() + L".tmp", std::ios::binary | std::ios::trunc);
		scanOut_ << "# second;ball x,y,z,vx,vy,vz;then for every car: name,team,x,y,z,vx,vy,vz,up x,y,z,boost\n";
	}
	if (now_ > scanAt_ + .012f) {
		scanAt_ = now_;
		ServerWrapper sw = gameWrapper->GetCurrentGameState();
		if (sw.IsNull()) return;
		char b[260];
		BallWrapper ball = sw.GetBall();
		std::string line;
		if (!ball.IsNull()) {
			const Vector p = ball.GetLocation(), v = ball.GetVelocity();
			std::snprintf(b, sizeof b, "%.3f;%.0f,%.0f,%.0f,%.0f,%.0f,%.0f", now_, p.X, p.Y, p.Z, v.X, v.Y, v.Z);
			line = b;
			ArrayWrapper<CarWrapper> cars = sw.GetCars();
			for (int i = 0; i < cars.Count(); i++) {
				CarWrapper c = cars.Get(i);
				if (c.IsNull() || c.GetbHidden()) continue;
				PriWrapper pri = c.GetPRI();
				BoostWrapper boost = c.GetBoostComponent();
				const Vector q = c.GetLocation(), w = c.GetVelocity();
				const Axes x = axes(c.GetRotation());
				std::string name = pri.IsNull() ? "" : pri.GetPlayerName().ToString();
				for (char& k : name) k = k == ',' || k == ';' ? ' ' : k;
				std::snprintf(b, sizeof b, ",%d,%.0f,%.0f,%.0f,%.0f,%.0f,%.0f,%.2f,%.2f,%.2f,%.0f", pri.IsNull() ? 0 : pri.GetTeamNum(), q.X, q.Y, q.Z, w.X, w.Y, w.Z, x.z.x, x.z.y, x.z.z, boost.IsNull() ? 0.f : boost.GetCurrentBoostAmount() * 100);
				line += ";" + name + b;
			}
			scanOut_ << line << "\n";
		}
	}
	if (now_ >= end_ - .4f || wantPause_) {
		scan_ = 0;
		scanOut_.close();
		std::error_code ec;
		fs::rename(to.wstring() + L".tmp", to, ec);
		wantPause_ = true;
		log("scan: finished");
	}
}

/** how things stand, for whoever steers the editor by its files: written when something changed, twice a second at most */
void Montage::state() {
	if (now() - stateAt_ < 500) return;
	stateAt_ = now();
	Json j = Json::object(), goals = Json::array(), players = Json::array();
	const auto num = [](float v) { return std::round(double(v) * 100) / 100; };
	j.set("open", open_.load()), j.set("replay", file_), j.set("second", num(now_)), j.set("end", num(end_)), j.set("map", gameWrapper->GetCurrentMap());
	for (size_t i = 0; i < goals_.size() && inReplay_; i++) {
		Json g = Json::object();
		g.set("second", num(goals_[i])), g.set("player", goalBy_[i]);
		goals.push(g);
	}
	for (auto& p : players_) players.push(p);
	j.set("goals", goals), j.set("players", players);
	j.set("scanning", scan_ != 0), j.set("project", film_.name), j.set("scenes", int(film_.scenes.size())), j.set("length", num(lengthOf(film_))), j.set("at", num(t_)), j.set("ready", !onFilm_ || (settled_ && sees_));
	Json f = Json::object();
	f.set("making", make_.on), f.set("done", make_.all ? num(float(make_.next) / float(make_.all)) : 0.), f.set("file", make_.file);
	j.set("film", f), j.set("said", said_), j.set("bad", saidBad_);
	const std::string text = j.dump(1);
	if (text == stateWas_) return;
	stateWas_ = text;
	const fs::path to = gameWrapper->GetDataFolder() / "boosthubmontage" / "state.json";
	{
		std::ofstream o(to.wstring() + L".tmp", std::ios::binary);
		o << text;
	}
	std::error_code ec;
	fs::rename(to.wstring() + L".tmp", to, ec);
}

/** the scene's own camera; false: the game's stays */
bool Montage::ownCamera(POV* pov, const View& v, float replay) {
	if (!onFilm_ || film_.scenes.empty()) return false;
	float u = 0;
	const int i = std::max(0, sceneOf(film_, t_, &u));
	const Scene s = at(film_.scenes[size_t(i)], std::min(1.f, u / std::max(.01f, lengthOf(film_.scenes[size_t(i)]))));
	const Cam& c = s.cam;
	const auto turn = [](float deg) { return stage::toUnrealAngle(deg); };
	if (c.mode == Keys) {
		if (c.keys.empty()) return false;
		const CamKey k = keyAt(c.keys, replay);
		pov->location = Vector(k.x, k.y, k.z), pov->rotation = Rotator(turn(k.pitch), turn(k.yaw), turn(k.roll)), pov->FOV = k.fov;
		return true;
	}
	if (c.mode != Chase && c.mode != Orbit) return false;
	const Box* car = nullptr;
	for (const Box& b : v.cars)
		if (b.star) car = &b;
	if (!car) return false;
	V3 dir{std::cos(s.front * kPi / 180), std::sin(s.front * kPi / 180), 0};
	V3 look = car->c + V3{0, 0, c.height * .35f};
	if (c.mode == Chase && v.hasBall) {
		V3 to = v.ball - car->c;
		const float flat = std::hypot(to.x, to.y);
		if (flat > 30) dir = {to.x / flat, to.y / flat, 0};
	} else if (c.mode == Chase) {
		const float flat = std::max(.01f, std::hypot(car->x.x, car->x.y));
		dir = {car->x.x / flat, car->x.y / flat, 0};
	}
	const float a = (c.side + c.orbit * u) * kPi / 180;
	dir = {dir.x * std::cos(a) - dir.y * std::sin(a), dir.x * std::sin(a) + dir.y * std::cos(a), 0};
	V3 eye = car->c - dir * c.dist + V3{0, 0, c.height};
	eye = {std::max(-4080.f, std::min(4080.f, eye.x)), std::max(-5900.f, std::min(5900.f, eye.y)), std::max(18.f, std::min(2020.f, eye.z))};
	// it swings after the car: how much time of the replay went by says how far
	const float dt = replay - eyeAt_;
	if (eyeSet_ && dt >= 0 && dt < .3f) {
		const float k = 1 - std::exp(-dt * (3.f + 22.f * (1 - c.stiff) * (1 - c.stiff)) * 1.6f);
		const V3 way = eye - eye_;
		eye = len(way) > 1800 ? eye : eye_ + way * k;
	} else if (eyeSet_ && dt == 0) {
		eye = eye_;
	}
	// (a swing from one side of the car to the other goes round it, never through it)
	{
		const V3 off = eye - car->c;
		const float d = len(off), least = std::max(150.f, c.dist * .7f);
		if (d < least) eye = d > 1 ? car->c + off * (least / d) : car->c - dir * least;
		eye.z = std::max(18.f, eye.z);
	}
	if (!sound(eye)) return eyeSet_ = false;
	eye_ = eye, eyeAt_ = replay, eyeSet_ = true;
	if (c.mode == Chase && v.hasBall) {
		// both in the picture: it looks between car and ball, more at the car when the ball is far away
		const V3 to = v.ball - car->c;
		const float far1 = len(to), k = std::min(.5f, 260.f / std::max(1.f, far1));
		look = car->c + to * k + V3{0, 0, c.height * .2f};
	}
	float pitch = 0, yaw = 0;
	stage::lookAt({eye.x, eye.y, eye.z}, {look.x, look.y, look.z}, &pitch, &yaw);
	pov->location = Vector(eye.x, eye.y, eye.z), pov->rotation = Rotator(turn(pitch + c.angle), turn(yaw), 0), pov->FOV = c.fov;
	return true;
}

void Montage::afterCamera() {
	if (!open_ || !inReplay_) return;
	Lock lk(mx_);
	if (watch_ > 0) {
		watch_--;
		ReplayServerWrapper r = gameWrapper->GetGameEventAsReplay();
		ReplayWrapper q = r.GetReplay();
		ServerWrapper w = gameWrapper->GetCurrentGameState();
		auto cars = w.GetCars();
		char b[260];
		if (cars.Count()) {
			auto c = cars.Get(0);
			auto l = c.GetLocation(), s = c.GetVelocity();
			std::snprintf(b, sizeof b, "watch %.4f acc %.4f play %.4f car %.2f %.2f %.2f v %.0f %.0f %.0f ball %.2f", q.GetCurrentTime(), q.GetAccumulatedDeltaTime(), q.GetPlaybackTime(), l.X, l.Y, l.Z, s.X, s.Y, s.Z, w.GetBall().IsNull() ? 0.f : w.GetBall().GetLocation().X);
			log(b);
		}
	}
	POV p;
	if (!cameraCache(&p, false) || !(p.FOV > 5 && p.FOV < 175)) {
		// a camera nobody can read (it was left broken): only a fresh one helps
		if (!camMissAt_) camMissAt_ = now();
		else if (now() - camMissAt_ > 9000 && !file_.empty()) camMissAt_ = 0, log("the camera cannot be read, once more"), load(file_, std::max(0.f, now_ - 1), map_);
		return;
	}
	camMissAt_ = 0;
	View v;
	ServerWrapper sw = gameWrapper->GetCurrentGameState();
	if (sw.IsNull()) return;
	std::vector<std::string> names;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	std::string star = onFilm_ && !film_.scenes.empty() ? film_.scenes[size_t(std::min<int>(scene_, int(film_.scenes.size()) - 1))].star : draft_.star;
	std::vector<std::string> who;
	for (int i = 0; i < cars.Count() && v.cars.size() < 8; i++) {
		CarWrapper c = cars.Get(i);
		if (c.IsNull() || c.GetbHidden()) continue;
		PriWrapper pri = c.GetPRI();
		const std::string name = pri.IsNull() ? "" : pri.GetPlayerName().ToString();
		const Axes x = axes(c.GetRotation());
		const Vector e = c.GetLocalCollisionExtent(), o = c.GetLocalCollisionOffset(), at = c.GetLocation();
		const stage::V3 h = stage::hitboxHalf({e.X, e.Y, e.Z});
		Box b;
		b.x = x.x, b.y = x.y, b.z = x.z;
		// from the wheels' lowest point to a little over the roof: spoilers and toppers stand out
		// (in the air the wheels hang down further, and nothing is there that could be taken for a part of the car)
		const float hang = wheelsHang(v3(at), x.z), low = -16.2f - hang, high = o.Z + h.z + 13.f, mid = (low + high) * .5f;
		b.hx = h.x + 10, b.hy = h.y + 6 + hang * .6f, b.hz = (high - low) * .5f;
		b.c = v3(at) + x.x * o.X + x.y * o.Y + x.z * mid;
		// (a car that is just being made has no place yet)
		if (!sound(b.c) || !sound(x.x) || !sound(x.z)) continue;
		b.star = !star.empty() && name == star;
		if (x.z.z > .8f && at.Z < 18.6f) {  // (it stands 17 high)
			// upright on the pitch: where its wheels stand, for the grass around them
			VehicleSimWrapper sim = c.GetVehicleSim();
			if (!sim.IsNull()) {
				ArrayWrapper<WheelWrapper> ws = sim.GetWheels();
				for (int k = 0; k < ws.Count() && b.wheels < 4; k++) {
					WheelWrapper w = ws.Get(k);
					if (w.IsNull()) continue;
					const Vector q = w.GetLocalRestPosition();
					const float r = w.GetWheelRadius();
					if (!(r > 4 && r < 40) || std::fabs(q.X) > 150 || std::fabs(q.Y) > 100) continue;
					V3 m = v3(at) + x.x * q.X + x.y * q.Y;
					m.z = std::max(r - 1.5f, at.Z - 17 + r);
					b.wheel[b.wheels] = m, b.wheelR[b.wheels++] = r;
				}
			}
		}
		v.cars.push_back(b), who.push_back(name);
		if (!name.empty()) names.push_back(name);
	}
	if (names.size() >= players_.size() || names.size() >= 2) std::sort(names.begin(), names.end()), players_ = names;
	BallWrapper ball = sw.GetBall();
	if (!ball.IsNull() && !ball.GetbHidden()) v.ball = v3(ball.GetLocation()), v.hasBall = sound(v.ball);
	{
		float best = 1e9f;
		for (size_t i = 0; i < v.cars.size() && v.hasBall; i++)
			if (len(v.cars[i].c - v.ball) < best) best = len(v.cars[i].c - v.ball), nearest_ = who[i];
	}
	if (star.empty() && onFilm_ && !v.cars.empty()) {
		// nobody chosen: whoever is nearest to the ball as the scene begins, and then the same one all along
		if (starScene_ != scene_ || std::find(who.begin(), who.end(), starNow_) == who.end()) {
			float best = 1e9f;
			for (size_t i = 0; i < v.cars.size(); i++) {
				const float d = v.hasBall ? len(v.cars[i].c - v.ball) : len(v.cars[i].c - v3(p.location));
				if (d < best) best = d, starNow_ = who[i];
			}
			if (settled_) starScene_ = scene_;
		}
		for (size_t i = 0; i < v.cars.size(); i++) v.cars[i].star = who[i] == starNow_;
	}
	if (std::none_of(v.cars.begin(), v.cars.end(), [](const Box& b) { return b.star; })) {
		// nobody chosen: the car nearest to the camera
		float best = 1e9f;
		Box* near1 = nullptr;
		for (Box& b : v.cars) {
			const float d = len(b.c - v3(p.location));
			if (d < best) best = d, near1 = &b;
		}
		if (near1) near1->star = true;
	}
	if (ownCamera(&p, v, now_)) cameraCache(&p, true);
	const Axes a = axes(p.rotation);
	v.eye = v3(p.location), v.fwd = a.x, v.right = a.y, v.up = a.z;
	if (onFilm_ && settled_ && frontScene_ != scene_) {
		frontBefore_ = frontScene_ == scene_ - 1 ? front_ : std::atan2(v.fwd.y, v.fwd.x) * 180 / kPi;
		front_ = std::atan2(v.fwd.y, v.fwd.x) * 180 / kPi, frontScene_ = scene_;
	}
	const Vector2 size = gameWrapper->GetScreenSize();
	v.tanX = std::tan(p.FOV * .5f * kPi / 180), v.tanY = v.tanX * float(size.Y) / float(std::max(1, size.X));
	v.replay = now_, v.film = t_, v.scene = scene_, v.settled = !onFilm_ || settled_, v.filming = make_.on, v.fov = p.FOV, v.front = front_, v.frontBefore = frontBefore_;
	if (!sound(v.eye)) {
		// a broken view stays in the game's camera until somebody writes a good one
		p.location = Vector(0, -4000, 500), p.rotation = Rotator(-1500, 16384, 0), p.FOV = 90;
		cameraCache(&p, true);
		return;
	}
	views_.push_back(v);
	while (views_.size() > 8) views_.pop_front();
	std::string l;
	l.swap(drawLog_);
	if (!l.empty()) log(l);
}

/** a car of the garage and any colour on the scene's car: BakkesMod can do that in replays */
void Montage::dressCars() {
	std::string want;
	const Scene* s = onFilm_ && !film_.scenes.empty() ? &film_.scenes[size_t(std::min<int>(scene_, int(film_.scenes.size()) - 1))] : &draft_;
	if (!s->preset.empty() || s->dye) {
		char b[120];
		std::snprintf(b, sizeof b, "|%d|%.2f %.2f %.2f|%.2f %.2f %.2f", s->dye ? 1 : 0, s->dye1.r, s->dye1.g, s->dye1.b, s->dye2.r, s->dye2.g, s->dye2.b);
		want = (s->star.empty() ? starNow_ : s->star) + "|" + s->preset + b;
	}
	ServerWrapper sw = gameWrapper->GetCurrentGameState();
	if (sw.IsNull()) return;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	// a jump makes new cars: they come in their own look again
	if (!want.empty())
		for (int i = 0; i < cars.Count(); i++) want += "/" + std::to_string(cars.Get(i).memory_address & 0xffffff);
	if (want == dressed_) return;
	static std::map<std::string, pluginsdk::Loadout> own;
	if (dressed_.empty() && origin_.empty()) own.clear();
	bool all = cars.Count() > 0;
	for (int i = 0; i < cars.Count(); i++) {
		CarWrapper c = cars.Get(i);
		if (c.IsNull()) continue;
		PriWrapper pri = c.GetPRI();
		if (pri.IsNull()) continue;
		const std::string name = pri.GetPlayerName().ToString();
		const int team = pri.GetTeamNum();
		if (!own.count(name)) {
			auto l = LoadoutUtilities::GetLoadoutFromPri(pri, team == 1 ? 1 : 0);
			if (!l) {
				all = false;
				continue;
			}
			own[name] = *l;
		}
		const bool mine = !want.empty() && name == (s->star.empty() ? starNow_ : s->star);
		if (!mine && !origin_.count(name)) continue;
		pluginsdk::Loadout lo = own[name];
		if (mine) {
			for (size_t k = 0; k < presetIds_.size(); k++) {
				if (presetIds_[k] != s->preset) continue;
				for (auto& it : presets_[k].side(team == 1)) {
					const SlotDef* slot = slotByKey(it.first);
					if (!slot || it.second.id <= 0) continue;
					pluginsdk::ItemData d;
					d.slot = static_cast<pluginsdk::Equipslot>(slot->index), d.product_id = it.second.id;
					if (it.second.paint > 0) {
						pluginsdk::ItemAttribute a;
						a.type = pluginsdk::ItemAttribute::AttributeType::PAINT, a.value = it.second.paint;
						d.attributes.push_back(a);
					}
					lo.items[d.slot] = d;
				}
			}
			if (s->dye) lo.paint_finish.team_color_override = LinearColor(s->dye1.r, s->dye1.g, s->dye1.b, 1.f), lo.paint_finish.custom_color_override = LinearColor(s->dye2.r, s->dye2.g, s->dye2.b, 1.f);
			origin_[name] = "changed";
		} else {
			origin_.erase(name);
		}
		LoadoutUtilities::ForceSetLoadout(pri, lo);
		if (!s->preset.empty() && mine) LoadoutUtilities::SetLoadoutItems(pri, lo.items);
		if (mine && s->dye) {
			pluginsdk::TeamPaint tp;
			tp.team = static_cast<unsigned char>(team == 1 ? 1 : 0);
			if (!lo.paint_finish.team_paint) lo.paint_finish.team_paint = tp;
			LoadoutUtilities::SetLoadoutPaintFinishColors(c, lo.paint_finish);
		}
	}
	if (all) dressed_ = want, log("cars: " + (want.empty() ? std::string("their own again") : want));
}

// ---------------------------------------------------------------- the film

void Montage::startFilm() {
	if (make_.on || film_.scenes.empty()) return;
	if (!film_.music.empty() && soundOf_ != film_.music) return void((readMusic(), make_.want = true));
	std::error_code ec;
	const fs::path dir = fs::path(wide(home_)) / L"Films";
	fs::create_directories(dir, ec);
	std::string name;
	for (char c : film_.name) name += std::strchr("\\/:*?\"<>|", c) ? '-' : c;
	if (name.empty()) name = "Montage";
	fs::path file;
	for (int i = 1; i < 1000; i++) {
		file = dir / wide(name + (i > 1 ? " " + std::to_string(i) : "") + ".mp4");
		if (!fs::exists(file, ec)) break;
	}
	int w = 0, h = 0;
	sizeOf(film_, &w, &h);
	std::string why;
	if (!out_file_.start(utf8(file.wstring()), w, h, film_.fps, sound_, film_.musicFrom, film_.musicVolume, &why)) return say(std::string(L("Der Film kann nicht aufgenommen werden: ", "The film cannot be made: ")) + why, true);
	make_ = Making{};
	make_.on = true, make_.file = utf8(file.wstring()), make_.all = (long long)(lengthOf(film_) * film_.fps), make_.began = now();
	music_.stop();
	t_ = 0, scene_ = 0, settled_ = false, onFilm_ = true, playing_ = true, eyeSet_ = false;
	log("film: " + make_.file);
}

/** on the thread that draws: the last pictures still lie on the graphics card */
void Montage::finishFilm(bool good, void* ctx) {
	if (!make_.on) return;
	make_.on = make_.end = false, playing_ = false;
	if (!good) {
		out_file_.cancel();
		return say(L("Die Aufnahme wurde abgebrochen.", "The recording was stopped."), true);
	}
	const long long frames = out_file_.frames();
	const std::string why = out_file_.finish(static_cast<ID3D11DeviceContext*>(ctx));
	char b[80];
	std::snprintf(b, sizeof b, " (%lld, %.0f s)", frames, float(now() - make_.began) / 1000.f);
	log(std::string("film: finished") + b + " " + why);
	if (why.empty()) say(std::string(L("Fertig: ", "Done: ")) + make_.file);
	else say(why, true);
}

// ---------------------------------------------------------------- the picture

void Montage::SetImGuiContext(uintptr_t ctx) { ImGui::SetCurrentContext(reinterpret_cast<ImGuiContext*>(ctx)); }
bool Montage::ShouldBlockInput() { return open_ && !guard_; }

void Montage::draw(void* c) {
	auto* ctx = static_cast<ID3D11DeviceContext*>(c);
	Lock lk(mx_);
	// (closed since this picture was put together: looked at now, the game's drawing would be looked at for ever)
	if (!open_) return;
	if (make_.on && make_.end && (!make_.why.empty() || ++make_.tail > 6)) {
		// (the last pictures are still on their way through grab_; and where the replay has none, right after a goal, the
		// last one stays: the film is as long as its music)
		const long long rest = make_.all - make_.next;
		if (make_.why.empty() && make_.next > 0 && rest > 0 && rest < film_.fps * 12 && paint_.texture()) out_file_.frame(ctx, paint_.texture(), int(rest)), make_.next = make_.all;
		finishFilm(make_.why.empty(), ctx);
	}
	if (!make_.on) sweepSmall(ctx, paint_);
	if (!inReplay_) return placeless(ctx, paint_);
	if (views_.empty()) return;
	if (grab_.take(ctx, views_)) {
		const View v = grab_.view();
		if (!make_.on && grab_.depth()) nextCard(ctx, paint_, grab_.color(), grab_.depth(), v);
		const float dt = ImGui::GetIO().DeltaTime;
		clock_ += paused_ && !onFilm_ ? 0 : dt;
		int w = 0, h = 0;
		sizeOf(film_, &w, &h);
		Moment m;
		Scene plainOne = draft_;
		if (onFilm_ && !film_.scenes.empty()) {
			float u = 0;
			const int i = std::max(0, sceneOf(film_, v.film, &u));
			const Scene& s = film_.scenes[size_t(i)];
			m.front = v.front, m.frontBefore = v.frontBefore;
			m.now = &s, m.u = u, m.clock = v.film, m.beat = beatNow(v.film);
			// (and its words, which have yet to come in)
			if (!playing_ && !make_.on && u < .03f) m.u = std::min(.6f, lengthOf(s) * .5f);
			// (stopped right at its beginning a scene shows itself: whoever just changed it wants to see it, not the one before)
			if (i > 0 && s.trans != Cut && u < s.transLen && (playing_ || make_.on || u > .03f)) {
				const Scene& b = film_.scenes[size_t(i - 1)];
				m.before = &b, m.uBefore = lengthOf(b), m.t = u / s.transLen;
			}
			// ---- into the file: every picture of the film that has become due. A jump of the replay is not in it
			paint_.wait = make_.on;
			const bool past = make_.on && (v.replay > s.to + .06f || v.replay < s.from - .3f);  // behind a gap of the replay, or not there yet
			if (!past && paint_.draw(ctx, grab_.color(), grab_.depth(), v, m, w, h) && make_.on && v.filming && v.settled && settled_ && (sees_ || now() - freshAt_ > 12000)) {
				const long long due = std::min(make_.all, (long long)(v.film * film_.fps) + 1);
				if (trace_ && due > make_.next) {
					char b[120];
					std::snprintf(b, sizeof b, "picture %lld to %lld: scene %d, replay %.3f, film %.3f, eye %.0f %.0f %.0f\n", make_.next, due - 1, i, v.replay, v.film, v.eye.x, v.eye.y, v.eye.z);
					drawLog_ += b;
				}
				if (due > make_.next && due - make_.next < film_.fps * 2) out_file_.frame(ctx, paint_.texture(), int(due - make_.next)), make_.next = due;
			}
		} else {
			paint_.wait = false;
			m.front = std::atan2(v.fwd.y, v.fwd.x) * 57.29578f;
			m.now = &plainOne, m.u = std::fmod(clock_, std::max(.1f, lengthOf(plainOne))), m.clock = clock_;
			paint_.draw(ctx, grab_.color(), grab_.depth(), v, m, w, h);
		}
		if (!make_.on) paint_.prepare(ctx);
		shot(ctx);
		grab_.hook(ctx);
		monitor_ = paint_.view();
		if (v.settled && settled_ && grab_.depth() && !paint_.making()) remember(ctx, paint_, paint_.view(), v.film);
		sees_ = grab_.depth() != nullptr;
	}
	const std::string l = grab_.takeLog() + paint_.takeLog();
	if (!l.empty()) drawLog_ += l;
}

void Montage::shot(void* c) {
	std::string file;
	{
		Lock lk(mx_);
		file.swap(shotTo_);
	}
	if (file.empty() || !paint_.texture()) return;
	auto* ctx = static_cast<ID3D11DeviceContext*>(c);
	ID3D11Device* dev = nullptr;
	ctx->GetDevice(&dev);
	D3D11_TEXTURE2D_DESC d{};
	paint_.texture()->GetDesc(&d);
	const UINT w = d.Width, h = d.Height;
	d.Usage = D3D11_USAGE_STAGING, d.BindFlags = 0, d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
	ID3D11Texture2D* back = nullptr;
	if (SUCCEEDED(dev->CreateTexture2D(&d, nullptr, &back))) {
		ctx->CopyResource(back, paint_.texture());
		D3D11_MAPPED_SUBRESOURCE q{};
		if (SUCCEEDED(ctx->Map(back, 0, D3D11_MAP_READ, 0, &q))) savePng(file, static_cast<uint8_t*>(q.pData), w, h, q.RowPitch), ctx->Unmap(back, 0);
		back->Release();
	}
	dev->Release();
}

void Montage::Render() {
	if (!open_) return;
	ImDrawList* dl = ImGui::GetBackgroundDrawList();
	dl->AddCallback([](const ImDrawList*, const ImDrawCmd* c) {
		auto* self = static_cast<Montage*>(c->UserCallbackData);
		ID3D11Device* dev = nullptr;
		static_cast<ID3D11ShaderResourceView*>(ImGui::GetIO().Fonts->TexID)->GetDevice(&dev);
		ID3D11DeviceContext* ctx = nullptr;
		if (dev) dev->GetImmediateContext(&ctx), dev->Release();
		if (ctx) self->draw(ctx), ctx->Release();
	}, this);
	// (ImGui leaves a list out that has nothing but a call in it)
	dl->AddRectFilled(ImVec2(0, 0), ImVec2(1, 1), IM_COL32(0, 0, 0, 1));
	Lock lk(mx_);
	// ---- Escape by a way of its own: once a press, and taken out of ImGui before BakkesMod looks at it
	ImGuiIO& io = ImGui::GetIO();
	const int k = ImGui::GetKeyIndex(ImGuiKey_Escape);
	DWORD pid = 0;
	if (HWND front = GetForegroundWindow()) GetWindowThreadProcessId(front, &pid);
	const SHORT esc = GetAsyncKeyState(VK_ESCAPE);
	if (escSettle_.exchange(false)) esc_.settle((esc & 0x8000) != 0, now()), escLate_ = false;
	const auto said = esc_.frame(escLate_.exchange(false) || (k >= 0 && io.KeysDown[k]), (esc & 0x8000) != 0, (esc & 1) != 0, pid == GetCurrentProcessId(), now());
	escape_ = said == menukeys::Esc::Down || said == menukeys::Esc::Tap;
	ui();
	escape_ = false;
	if (k >= 0) io.KeysDown[k] = false;
}

bool Montage::keepsEscape() {
	if (!ImGui::GetCurrentContext()) return false;
	const int k = ImGui::GetKeyIndex(ImGuiKey_Escape);
	ImGuiIO& io = ImGui::GetIO();
	if (k < 0 || !io.KeysDown[k]) return false;
	io.KeysDown[k] = false, escLate_ = true;
	return true;
}

}  // namespace montage
