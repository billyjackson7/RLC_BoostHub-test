// What lies on the editor's desk: the project, its files, what was done and can be undone, the music.
#include "desk.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>

#include <windows.h>
#include <mmsystem.h>

#include "replay_file.h"
#include "texts.h"

#pragma comment(lib, "winmm.lib")

namespace montage {

namespace fs = std::filesystem;

namespace {
long long now() { return static_cast<long long>(GetTickCount64()); }
const auto wide = wideOf;
const auto utf8 = utf8Of;
const auto plain = plainPath;
}  // namespace

Desk::~Desk() {
	if (soundThread_.joinable()) soundThread_.join();
}

// ---------------------------------------------------------------- music while the editor plays

Music::~Music() {
	{
		std::lock_guard<std::mutex> lk(mx_);
		order_ = 3;
	}
	cv_.notify_all();
	if (th_.joinable()) th_.join();
}
void Music::play(const std::string& file, float from, float volume) {
	if (silent) return;
	{
		std::lock_guard<std::mutex> lk(mx_);
		file_ = file, from_ = from, volume_ = volume, order_ = 1;
		if (!th_.joinable()) th_ = std::thread([this] { run(); });
	}
	cv_.notify_all();
}
void Music::stop() {
	std::lock_guard<std::mutex> lk(mx_);
	if (!th_.joinable()) return;
	order_ = 2;
	cv_.notify_all();
}
void Music::run() {
	std::string loaded;
	for (;;) {
		int order;
		std::string file;
		float from, volume;
		{
			std::unique_lock<std::mutex> lk(mx_);
			cv_.wait(lk, [this] { return order_ != 0; });
			order = order_, order_ = 0, file = file_, from = from_, volume = volume_;
		}
		const auto tell = [](const std::wstring& s) { return mciSendStringW(s.c_str(), nullptr, 0, nullptr); };
		if (order == 1) {
			if (file != loaded) {
				tell(L"close bhmontage");
				loaded = tell(L"open \"" + wide(file) + L"\" type mpegvideo alias bhmontage") == 0 ? file : "";
				tell(L"set bhmontage time format milliseconds");
			}
			if (!loaded.empty()) tell(L"setaudio bhmontage volume to " + std::to_wstring(int(volume * 1000))), tell(L"play bhmontage from " + std::to_wstring(int(std::max(0.f, from) * 1000)));
		} else if (order == 2) {
			tell(L"pause bhmontage");
		} else {
			tell(L"close bhmontage");
			return;
		}
	}
}

// ---------------------------------------------------------------- the project

Scene* Desk::sel() { return film_.scenes.empty() ? nullptr : &film_.scenes[size_t(scene_ = std::max(0, std::min(scene_, int(film_.scenes.size()) - 1)))]; }
float Desk::share() {
	float u = 0;
	const int i = sceneOf(film_, t_, &u);
	return i < 0 ? 0 : std::min(1.f, u / std::max(.01f, lengthOf(film_.scenes[size_t(i)])));
}
void Desk::changed(const char* what) {
	dirty_ = true;
	if (what) what_ = what;
}

void Desk::undo(int by) {
	const int to = int(pastAt_) + by;
	if (to < 0 || to >= int(past_.size())) return;
	pastAt_ = size_t(to);
	film_ = past_[pastAt_];
	t_ = std::max(0.f, std::min(t_, lengthOf(film_) - .001f)), settled_ = false;
	scene_ = std::max(0, sceneOf(film_, t_, nullptr)), dirty_ = false, what_.clear();
	if (film_.scenes.empty()) onFilm_ = playing_ = false;
	save();
}

fs::path Desk::fileFor(const std::string& like) const {
	std::string name;
	for (char c : like) name += std::strchr("\\/:*?\"<>|", c) ? '-' : c;
	return fs::path(wide(home_)) / L"Projects" / wide((name.empty() ? "Montage" : name) + ".json");
}
std::string Desk::freeName(const std::string& like) const {
	std::error_code ec;
	std::string stem = like;
	while (!stem.empty() && std::isdigit(static_cast<unsigned char>(stem.back()))) stem.pop_back();
	while (!stem.empty() && stem.back() == ' ') stem.pop_back();
	if (stem.empty()) stem = "Montage";
	for (int i = 2; i < 1000; i++)
		if (!fs::exists(fileFor(stem + " " + std::to_string(i)), ec)) return stem + " " + std::to_string(i);
	return stem;
}

void Desk::save() {
	// (nothing in it and never was)
	if (film_.scenes.empty() && std::none_of(past_.begin(), past_.end(), [](const Project& p) { return !p.scenes.empty(); })) return;
	std::error_code ec;
	fs::create_directories(fs::path(wide(home_)) / L"Projects", ec);
	// (another project's name: that one would be written over)
	if (std::find(ownNames_.begin(), ownNames_.end(), plain(film_.name)) == ownNames_.end() && fs::exists(fileFor(film_.name), ec)) {
		film_.name = freeName(film_.name);
		if (pastAt_ < past_.size()) past_[pastAt_].name = film_.name;
		say(std::string(L("So heisst schon ein Projekt. Dieses heisst jetzt ", "A project has this name already. This one is now called ")) + film_.name + ".");
	}
	if (savedAs_ != film_.name) listAt_ = 0;
	savedAs_ = film_.name;
	if (ownNames_.empty() || ownNames_.back() != plain(savedAs_)) ownNames_.push_back(plain(savedAs_));
	const fs::path file = fileFor(film_.name), tmp = file.wstring() + L".tmp";
	{
		std::ofstream f(tmp, std::ios::binary);
		f << toJson(film_).dump(1);
		if (!f) return;
	}
	fs::rename(tmp, file, ec);
	savedAt_ = now();
	std::ofstream(dataDir() / "last.txt") << utf8(file.wstring());
}

void Desk::loadProject(const std::string& file) {
	std::ifstream f(wide(file), std::ios::binary);
	const std::string text((std::istreambuf_iterator<char>(f)), {});
	std::string why;
	const Json j = Json::parse(text, &why);
	if (!j.isObject()) return say(std::string(L("Das Projekt kann nicht gelesen werden: ", "The project cannot be read: ")) + file, true);
	film_ = fromJson(j), smallLoad_ = true, savedAs_ = film_.name, ownNames_.assign(1, plain(film_.name));
	past_.assign(1, film_), pastWhat_.assign(1, ""), pastAt_ = 0, dirty_ = false, wordPicked_ = false;
	begun_ = true, t_ = 0, scene_ = 0, settled_ = false, layer_ = thing_ = 0, onFilm_ = !film_.scenes.empty(), playing_ = false;
	readMusic();
	std::ofstream(dataDir() / "last.txt") << file;
}

/** the names the player gave: one file for the editor and for BoostHub's Studio (core/plugins/montage/main.js) */
static Json namesOf(const fs::path& home) {
	std::ifstream f(home / L"names.json", std::ios::binary);
	Json j = f ? Json::parse(std::string((std::istreambuf_iterator<char>(f)), {})) : Json::object();
	return j.isObject() ? j : Json::object();
}

void Desk::rename(const std::string& file, const std::string& name) {
	const fs::path home = wide(home_), to = home / L"names.json", tmp = home / L"names.json.tmp";
	Json j = namesOf(home), names = j["names"].isObject() ? j["names"] : Json::object();
	std::string n = name;
	while (!n.empty() && n.back() == ' ') n.pop_back();
	if (n.empty()) names.erase(plain(file));  // its old name again
	else names.set(plain(file), n);
	j.set("v", 1), j.set("names", names);
	{
		std::ofstream f(tmp, std::ios::binary);
		f << j.dump(1);
		if (!f) return say(L("Der Name konnte nicht gespeichert werden.", "The name could not be kept."), true);
	}
	std::error_code ec;
	fs::rename(tmp, to, ec);
	listAt_ = 0;
	for (ReplayFile& r : replays_)
		if (r.file == file && !n.empty()) r.name = r.own = n;  // seen at once
}

void Desk::listFiles() {
	if (listing_.valid()) {
		if (listing_.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
		Listed l = listing_.get();
		replays_ = std::move(l.replays), pictures_ = std::move(l.pictures), songs_ = std::move(l.songs), projects_ = std::move(l.projects);
	}
	if (listAt_ && now() - listAt_ < 5000) return;
	listAt_ = now();
	if (!heads_) heads_ = std::make_shared<std::map<std::string, std::pair<long long, ReplayFile>>>();
	listing_ = std::async(std::launch::async, [home = fs::path(wide(home_)), heads = heads_] {
		Listed l;
		std::error_code ec;
		for (const wchar_t* d : {L"Pictures", L"Music", L"Projects", L"Films", L"Clips"}) fs::create_directories(home / d, ec);
		const auto list = [&](const fs::path& dir, std::vector<std::string>* to, std::initializer_list<const wchar_t*> kinds) {
			for (fs::recursive_directory_iterator it(dir, fs::directory_options::skip_permission_denied, ec), end; !ec && it != end && to->size() < 500; it.increment(ec)) {
				std::wstring x = it->path().extension().wstring();
				for (auto& c : x) c = wchar_t(::towlower(c));
				for (auto* k : kinds)
					if (x == k) to->push_back(utf8(it->path().wstring()));
			}
			std::sort(to->begin(), to->end());
		};
		list(home / L"Pictures", &l.pictures, {L".png", L".jpg", L".jpeg", L".bmp"});
		list(home / L"Music", &l.songs, {L".mp3", L".wav", L".m4a", L".wma", L".flac"});
		list(home / L"Projects", &l.projects, {L".json"});
		const Json all = namesOf(home);
		const fs::path docs = home.parent_path();
		for (const fs::path& dir : {home / L"Clips", docs / L"RL Career Replays", docs / L"My Games" / L"Rocket League" / L"TAGame" / L"DemosEpic", docs / L"My Games" / L"Rocket League" / L"TAGame" / L"Demos"})
			for (fs::recursive_directory_iterator it(dir, fs::directory_options::skip_permission_denied, ec), end; !ec && it != end && l.replays.size() < 2000; it.increment(ec)) {
				if (it->path().extension() != L".replay") continue;
				std::error_code e2;
				const long long at = (long long)(fs::last_write_time(it->path(), e2).time_since_epoch().count());
				const std::string file = utf8(it->path().wstring());
				auto& known = (*heads)[file];
				if (known.first != at || known.second.file.empty()) {
					ReplayFile r;
					r.file = file, r.name = utf8(it->path().stem().wstring()), r.folder = utf8(it->path().parent_path().filename().wstring()), r.at = at;
					std::string head(65536, 0);
					std::ifstream f(it->path(), std::ios::binary);
					f.read(&head[0], std::streamsize(head.size()));
					head.resize(size_t(std::max<std::streamsize>(0, f.gcount())));
					const ReplayHead h = replayHead(head);
					// "2026-12-31 19-40-10" -> "2026-12-31 19:40"
					std::string day = h.date.substr(0, 16);
					if (day.size() == 16) day[13] = ':';
					if (!h.date.empty()) r.info = day + "   " + std::to_string(h.blue) + ":" + std::to_string(h.orange) + "   " + h.map;
					if (nameless(r.name)) r.name = !h.name.empty() ? h.name : !day.empty() ? day : r.name;
					known = {at, r};
				}
				ReplayFile r = known.second;
				r.own = all["names"][plain(file)].str("");
				if (!r.own.empty()) r.find = r.name + " ", r.name = r.own;
				r.find = plain(r.find + r.name + " " + r.folder + " " + r.info);
				l.replays.push_back(r);
			}
		std::sort(l.replays.begin(), l.replays.end(), [](const ReplayFile& a, const ReplayFile& b) { return a.at > b.at; });
		return l;
	});
}

/** the marked part of the replay (or a few seconds around where it stands) becomes a scene behind the chosen one */
void Desk::addScene() {
	if (file_.empty()) return say(L("Öffne zuerst links ein Replay.", "Open a replay on the left first."), true);
	Scene s = draft_;
	s.replay = file_;
	s.from = in_ >= 0 ? in_ : std::max(0.f, now_ - 2), s.to = out_ > s.from ? out_ : std::min(end_ > 0 ? end_ : 1e9f, s.from + 4);
	s.front = 999;
	if (s.star.empty() && views_.size() && !players_.empty()) s.star = nearest_;
	if (s.cam.mode == Game) s.cam.mode = Chase;
	const int at = film_.scenes.empty() ? 0 : scene_ + 1;
	film_.scenes.insert(film_.scenes.begin() + at, s);
	in_ = out_ = -1;
	scene_ = at, t_ = startOf(film_, at) + .001f, onFilm_ = true, playing_ = false, settled_ = false, wordPicked_ = false;
	changed(L("Szene hinzugefügt", "Scene added"));
}

void Desk::style(const char* id) {
	Scene* s = onFilm_ ? sel() : &draft_;
	if (!s) return;
	for (auto& y : styles())
		if (!std::strcmp(y.id, id)) {
			s->look = y.look;
			if (y.trans != Cut || !std::strcmp(id, "real")) s->trans = y.trans;
			// points of the old look would fight with the new one
			s->tracks.erase(std::remove_if(s->tracks.begin(), s->tracks.end(), [](const Track& t) { return t.path.rfind("look.", 0) == 0; }), s->tracks.end());
		}
	if (onFilm_) changed(L("Stil", "Style"));
}

/** a word or a picture; scene -1: what the next scene will look like. at: the second of the film where it begins */
void Desk::addLayer(int scene, const Layer& y, float at) {
	if (scene >= int(film_.scenes.size())) return;
	Scene& s = scene < 0 ? draft_ : film_.scenes[size_t(scene)];
	if (s.layers.size() >= 6) return say(L("Eine Szene fasst sechs Texte und Bilder.", "A scene holds six words and pictures."), true);
	Layer n = y;
	if (at >= 0 && scene >= 0) n.from = std::max(0.f, std::min(.9f, (at - startOf(film_, scene)) / std::max(.01f, lengthOf(s))));
	s.layers.push_back(n), layer_ = int(s.layers.size()) - 1, right_ = 4;
	if (scene < 0) return;
	scene_ = scene, wordPicked_ = true;
	// (where it can be seen)
	const float start = startOf(film_, scene), len = lengthOf(s), u = (t_ - start) / std::max(.01f, len);
	if (u < n.from || u > n.to) t_ = start + len * std::min(n.to, n.from + .3f * (n.to - n.from)), settled_ = false, onFilm_ = true, playing_ = false;
	changed(y.kind ? L("Bild hinzugefügt", "Picture added") : L("Text hinzugefügt", "Text added"));
}

/** the points of the ones behind it move up by one */
static void moveUp(Scene& s, const char* kind, int gone) {
	std::vector<Track> keep;
	const size_t n = std::strlen(kind);
	for (Track t : s.tracks) {
		if (t.path.rfind(kind, 0) == 0) {
			const int k = std::atoi(t.path.c_str() + n);
			if (k == gone) continue;
			if (k > gone) t.path = kind + std::to_string(k - 1) + t.path.substr(t.path.find('.'));
		}
		keep.push_back(t);
	}
	s.tracks = keep;
}
void Desk::dropLayer(Scene& s, int i) {
	moveUp(s, "layer", i);
	s.layers.erase(s.layers.begin() + i), layer_ = std::max(0, layer_ - (layer_ >= i ? 1 : 0)), wordPicked_ = false, changed(L("Text gelöscht", "Text deleted"));
}
void Desk::dropThing(Scene& s, int i) {
	moveUp(s, "thing", i);
	s.things.erase(s.things.begin() + i), thing_ = std::max(0, thing_ - (thing_ >= i ? 1 : 0)), changed(L("Bauteil gelöscht", "Piece deleted"));
}

/** a piece by its number, or a ready group; v: in front of this view, where it is seen */
std::vector<Thing> thingsOf(const std::string& what, const Look& l, const View* v, float away) {
	std::vector<Thing> all;
	const auto add = [&](Thing t) {
		if (v && t.x == 0 && t.y == 0) t.x = v->eye.x + v->fwd.x * away, t.y = v->eye.y + v->fwd.y * away, t.z = std::max(t.h * .5f, v->eye.z + v->fwd.z * away), t.yaw += std::atan2(v->fwd.y, v->fwd.x) * 57.29578f - 90;
		all.push_back(t);
	};
	if (what.size() == 1) {
		Thing t;
		t.kind = std::max(0, std::min(kThings - 1, what[0] - '0'));
		if (t.kind == Ring) t.w = t.d = t.h = 900, t.thick = .04f, t.stuff = Glow;
		if (t.kind == Pillar) t.w = t.d = 220, t.h = 1500;
		if (t.kind == Gate) t.w = 1000, t.d = 140, t.h = 760, t.stuff = Glow;
		add(t);
	} else if (what == "tunnel") {
		Thing t;
		t.kind = Ring, t.stuff = Glow, t.w = t.d = t.h = 1500, t.thick = .025f, t.copies = 12, t.color = l.c3, t.pulse = .3f;
		if (v) t.stepX = v->fwd.x * 650, t.stepY = v->fwd.y * 650;
		add(t);
	} else if (what == "avenue") {
		for (float x : {-1100.f, 1100.f}) {
			Thing t;
			t.kind = Pillar, t.w = t.d = 240, t.h = 1700, t.z = 850, t.copies = 9, t.stepY = 1100, t.x = x, t.y = -4400, t.color = x < 0 ? l.c2 : l.c3;
			add(t);
		}
	} else if (what == "cubes") {
		for (int i = 0; i < 6; i++) {
			Thing t;
			t.w = t.d = t.h = 240 + i * 60.f, t.x = std::sin(i * 2.1f) * 2600, t.y = std::cos(i * 1.7f) * 3600 + 1, t.z = 500.f + (i * 311) % 1100, t.spin = 20.f + i * 9, t.hover = 90, t.copies = 2, t.stepX = 900, t.stepZ = 260, t.stepYaw = 30, t.color = i % 2 ? l.c2 : l.c3;
			add(t);
		}
	} else if (what == "mirrors") {
		for (int i = 0; i < 4; i++) {
			Thing t;
			t.kind = Sphere, t.stuff = Mirror, t.w = t.d = t.h = 420 + i * 130.f, t.x = std::cos(i * 1.9f) * 2300, t.y = std::sin(i * 1.9f) * 3300 + 1, t.z = 900 + i * 130.f, t.hover = 60, t.color = {.8f, .88f, 1}, t.inner = l.c3;
			add(t);
		}
	}
	return all;
}
void Desk::addThings(const std::string& what) {
	Scene* s = onFilm_ ? sel() : &draft_;
	if (!s) return;
	for (const Thing& t : thingsOf(what, s->look, views_.empty() ? nullptr : &views_.back(), 1500)) {
		if (s->things.size() >= 40) return say(L("Eine Szene fasst vierzig Bauteile.", "A scene holds forty pieces."), true);
		s->things.push_back(t), thing_ = int(s->things.size()) - 1, right_ = 1, changed(L("Bauteil hinzugefügt", "Piece added"));
	}
}

/** every scene ends on the beat nearest to its end: its speed gives way a little */
void Desk::toBeats() {
	float at = 0;
	for (Scene& s : film_.scenes) {
		const float end = at + lengthOf(s) + film_.musicFrom;
		float best = end;
		for (float b : beats_)
			if (b - film_.musicFrom > at + .2f && std::fabs(b - end) < std::fabs(best - end) + (best == end ? 1e9f : 0)) best = b;
		const float want = best - film_.musicFrom - at;
		if (want > .2f && std::fabs(want - lengthOf(s)) < lengthOf(s) * .5f) {
			const float k = lengthOf(s) / want;
			s.speed0 *= k, s.speed1 *= k;
		}
		at += lengthOf(s);
	}
	changed(L("Schnitte auf die Beats", "Cuts on the beats"));
}

void Desk::say(const std::string& s, bool bad) {
	Lock lk(mx_);
	said_ = s, saidBad_ = bad, saidAt_ = now();
	log((bad ? "! " : "") + s);
}

float Desk::beatNow(float t) const {
	const float at = t + film_.musicFrom;
	auto it = std::upper_bound(beats_.begin(), beats_.end(), at);
	if (it == beats_.begin()) return 0;
	return std::exp(-(at - *(it - 1)) * 9.f);
}

void Desk::readMusic() {
	if (film_.music == soundOf_ || soundBusy_) return;
	const std::string file = film_.music;
	if (file.empty()) return void((soundOf_.clear(), sound_ = Sound{}, beats_.clear()));
	if (soundThread_.joinable()) soundThread_.join();
	soundBusy_ = true;
	soundThread_ = std::thread([this, file] {
		std::string why;
		Sound s = loadSound(file, 900, &why);
		std::vector<float> b = beatsOf(s), loud(s.pcm.size() / 960);
		for (size_t i = 0; i < loud.size(); i++)
			for (size_t k = 0; k < 960; k += 4) loud[i] = std::max(loud[i], std::fabs(float(s.pcm[i * 960 + k])) / 32768.f);
		{
			Lock lk(mx_);
			sound_ = std::move(s), beats_ = std::move(b), peaks_ = std::move(loud), soundOf_ = file;
			if (!why.empty()) said_ = why, saidBad_ = true, saidAt_ = now();
		}
		soundBusy_ = false;
	});
}

}  // namespace montage
