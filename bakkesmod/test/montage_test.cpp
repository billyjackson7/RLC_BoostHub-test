// The montage editor without the game: projects, points, cuts, replay files, beats. Ends with the number of failures.
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>

#include "../montage/film.h"
#include "../montage/grab.h"
#include "../montage/model.h"
#include "../montage/replay_file.h"
#include "../montage/seek.h"
#include "../montage/watch.h"
#include "perf.h"
#include "game_like.h"

using namespace montage;
static int passed = 0, failed = 0;
#define OK(x) ((x) ? void(passed++) : void((failed++, std::printf("FAILED %s:%d %s\n", __FILE__, __LINE__, #x))))
static bool near1(float a, float b, float e = .01f) { return std::fabs(a - b) < e; }

int main() {
	{  // a scene's time: speed runs evenly from one to the other, both ways
		Scene s;
		s.from = 10, s.to = 14, s.speed0 = .5f, s.speed1 = 1.5f;
		OK(near1(lengthOf(s), 4)), OK(near1(replayAt(s, 0), 10)), OK(near1(replayAt(s, 4), 14)), OK(near1(speedAt(s, 2), 1));
		for (float u : {.3f, 1.7f, 3.6f}) OK(near1(sceneAt(s, replayAt(s, u)), u));
	}
	{  // a cut changes nothing of what is seen
		Project p;
		Scene s;
		s.from = 5, s.to = 9, s.speed0 = 1, s.speed1 = .5f;
		Layer l;
		l.from = .1f, l.to = .3f;
		s.layers.push_back(l);
		toggleKey(s, "look.light", 0);
		const float dark[3] = {.2f};
		change(s, "look.light", 1, dark);
		p.scenes = {s};
		const float all = lengthOf(p), at1 = all * .5f;
		OK(split(p, 0, at1)), OK(p.scenes.size() == 2), OK(near1(lengthOf(p), all)), OK(near1(p.scenes[0].to, p.scenes[1].from));
		OK(p.scenes[0].layers.size() == 1 && p.scenes[1].layers.empty());
		OK(near1(at(p.scenes[0], 1).look.light, at(p.scenes[1], 0).look.light)), OK(near1(at(p.scenes[1], 1).look.light, .2f));
		OK(near1(at(p.scenes[0], .5f).look.light, at(s, .25f).look.light, .08f));
		OK(!split(p, 0, .01f)), OK(!split(p, 7, 1));
		float u = 0;
		OK(sceneOf(p, at1 + .2f, &u) == 1 && near1(u, .2f)), OK(sceneOf(Project{}, 0, &u) == -1);
		// the start of every scene belongs to it, whatever the lengths add up to
		Project many;
		for (int i = 0; i < 60; i++) {
			Scene c;
			c.from = 100.3f + i * 7.13f, c.to = c.from + .31f + (i % 7) * .173f, c.speed0 = .1f + (i % 11) * .093f, c.speed1 = .9f - (i % 5) * .17f;
			many.scenes.push_back(c);
		}
		bool starts = true;
		for (int i = 0; i < 60; i++) starts = starts && sceneOf(many, startOf(many, i), &u) == i && u < .001f;
		OK(starts);
	}
	{  // points: any number and colour, one and the same place only once, the last one gives its value back
		Scene s;
		float v[3] = {.7f};
		OK(read(s, "look.sat", v) == 1 && near1(v[0], 1)), OK(read(s, "look.c1", v) == 3), OK(read(s, "look.nothing", v) == 0), OK(read(s, "thing4.x", v) == 0), OK(read(s, "look", v) == 0);
		toggleKey(s, "cam.dist", .2f), toggleKey(s, "cam.dist", .8f);
		OK(trackOf(s, "cam.dist") && trackOf(s, "cam.dist")->points.size() == 2);
		const float far1[3] = {900};
		change(s, "cam.dist", .8f, far1);
		OK(trackOf(s, "cam.dist")->points.size() == 2), OK(near1(at(s, .8f).cam.dist, 900)), OK(at(s, .5f).cam.dist > 300 && at(s, .5f).cam.dist < 900);
		toggleKey(s, "cam.dist", .2f), toggleKey(s, "cam.dist", .8f);
		OK(!trackOf(s, "cam.dist")), OK(near1(s.cam.dist, 900));
	}
	{  // kept and read again; a file from anywhere breaks nothing
		Project p;
		p.name = "Test \"1\"";
		Scene s;
		s.replay = "C:/a b/ö.replay", s.map = "Park_P", s.dye = true;
		s.things.resize(3), s.things[1].copies = 7;
		s.cam.keys.resize(2), s.cam.keys[1].at = 3;
		s.layers.resize(2);
		toggleKey(s, "thing1.color", .5f);
		p.scenes = {s, s};
		const std::string text = toJson(p).dump(1);
		const Project q = fromJson(Json::parse(text));
		OK(toJson(q).dump(1) == text), OK(q.scenes[1].things[1].copies == 7), OK(q.scenes[0].tracks.size() == 1), OK(q.scenes[0].replay == s.replay);
		const Project bad = fromJson(Json::parse(R"({"height":-5,"fps":1e9,"scenes":[{"from":-1e30,"to":"x","speed0":0,"trans":99,"look":{"world":-7,"dive0":1e20},"layers":[{"place":44}],"things":[{"copies":100000}],"tracks":[{"path":"look.nope","points":[[0,1]]},{"path":7}]},5]})"));
		OK(bad.fps == 120), OK(bad.scenes.size() == 2), OK(bad.scenes[0].look.world == Real), OK(bad.scenes[0].things[0].copies == 40), OK(bad.scenes[0].tracks.empty()), OK(std::isfinite(lengthOf(bad)));
		int w = 0, h = 0;
		sizeOf(bad, &w, &h), OK(w > 0 && h > 0 && w % 2 == 0);
	}
	{  // the camera's flight: through its points, the short way round
		std::vector<CamKey> k(3);
		k[0].at = 0, k[1].at = 1, k[2].at = 2, k[1].x = 100, k[2].x = 200, k[0].yaw = 170, k[1].yaw = -170, k[2].yaw = -150;
		OK(near1(keyAt(k, 1).x, 100)), OK(std::fabs(std::remainder(keyAt(k, .5f).yaw - 180, 360.f)) < 6), OK(near1(keyAt(k, 9).x, 200)), OK(near1(keyAt({}, 1).fov, 90));
	}
	{  // a replay file with three key pictures: only the first stays, sizes and checksum fit again
		std::string body, file;
		const auto i32 = [](std::string* s, int v) { s->append(reinterpret_cast<char*>(&v), 4); };
		i32(&body, 1), i32(&body, 4), body += std::string("map\0", 4), i32(&body, 3);
		for (int i = 0; i < 3; i++) {
			float t = 2.f + i * 10;
			body.append(reinterpret_cast<char*>(&t), 4), i32(&body, i * 260), i32(&body, i * 999);
		}
		body += "what happened";
		const std::string head = "head";
		i32(&file, 4), i32(&file, int(replayCrc(head.data(), 4))), file += head, i32(&file, int(body.size())), i32(&file, int(replayCrc(body.data(), body.size()))), file += body;
		OK(replayKeys(file).size() == 3), OK(replayKeys(file)[1] == std::make_pair(260, 12.f));
		std::string cut = file;
		OK(onlyFirstKey(&cut)), OK(cut.size() == file.size() - 24), OK(replayKeys(cut).size() == 1), OK(cut.substr(cut.size() - 13) == "what happened");
		int size = 0;
		unsigned crc = 0;
		std::memcpy(&size, &cut[12], 4), std::memcpy(&crc, &cut[16], 4);
		OK(size == int(cut.size() - 20)), OK(crc == replayCrc(&cut[20], cut.size() - 20));
		for (std::string bad : {std::string(), std::string("abc"), file.substr(0, 30), std::string(60, '\x7f')}) OK(replayKeys(bad).empty()), OK(!onlyFirstKey(&bad));
		OK(replayCrc("", 0) == ~0x10340dfeu);
		// a clip of free play: its own car, which no replay knows, becomes a match's
		const auto entry = [&](std::string* s, const std::string& name) { i32(s, int(name.size()) + 1), *s += name + '\0'; };
		std::string play = body.substr(0, body.size() - 13), good = play, whole;
		entry(&play, "TAGame.Car_Freeplay_TA"), entry(&play, "Mutators.Mutators.Mutators.FreePlay:CarArchetype"), play += "what happened";
		entry(&good, "TAGame.Car_Freeplay_TA"), entry(&good, "Archetypes.Car.Car_Default"), good += "what happened";
		i32(&whole, 4), i32(&whole, int(replayCrc(head.data(), 4))), whole += head, i32(&whole, int(play.size())), i32(&whole, int(replayCrc(play.data(), play.size()))), whole += play;
		OK(matchCar(&whole)), OK(whole.substr(20) == good);
		std::memcpy(&size, &whole[12], 4), std::memcpy(&crc, &whole[16], 4);
		OK(size == int(good.size())), OK(crc == replayCrc(good.data(), good.size()));
		const std::string once = whole;
		OK(!matchCar(&whole)), OK(whole == once), OK(!matchCar(&file));
		for (std::string bad : {std::string(), std::string("abc"), std::string(60, '\x7f')}) OK(!matchCar(&bad));
	}
	{
		// the wheels hang down in the air, and only there
		OK(wheelsHang({0, 0, 17}, {0, 0, 1}) == 0), OK(wheelsHang({0, 0, 900}, {0, 0, 1}) == 15), OK(wheelsHang({4079, 0, 900}, {-1, 0, 0}) == 0);
		OK(wheelsHang({0, 5103, 900}, {0, -1, 0}) == 0), OK(wheelsHang({4002, 0, 94}, {-.7f, 0, .7f}) == 0), OK(wheelsHang({0, 0, 30}, {0, 0, 1}) > 5 && wheelsHang({0, 0, 30}, {0, 0, 1}) < 12);
	}
	{
		// which picture of a replay stands at which second: reckoned at first, then as seen
		std::vector<std::pair<int, float>> k;
		OK(near1(secondOf(k, 260), 10)), OK(!learnSecond(k, 260, 10.05f)), OK(learnSecond(k, 260, 12)), OK(near1(secondOf(k, 286), 13)), OK(near1(secondOf(k, 234), 11));
		OK(learnSecond(k, 520, 30)), OK(near1(secondOf(k, 390), 21)), OK(!learnSecond(k, 390, 21));
		OK(learnSecond(k, 400, 40)), OK(k.size() == 2 && near1(secondOf(k, 400), 40)), OK(!learnSecond(k, -1, 3));
	}
	{  // what a replay says about itself
		std::string d(8, 0);
		const auto i32 = [&](int v) { d.append(reinterpret_cast<char*>(&v), 4); };
		const auto str = [&](const std::string& s) { i32(int(s.size()) + 1), d += s, d += char(0); };
		const auto num = [&](const char* k, int v) { str(k), str("IntProperty"), i32(4), i32(0), i32(v); };
		i32(868), i32(34), i32(12), str("TAGame.Replay_Soccar_TA");
		num("TeamSize", 2), num("Team1Score", 3);
		str("bFlag"), str("BoolProperty"), i32(0), i32(0), d += char(1);
		str("Kind"), str("ByteProperty"), i32(8), i32(0), str("OnlinePlatform"), str("abc");
		str("Goals"), str("ArrayProperty"), i32(5), i32(0), d += "12345";
		str("ReplayName"), str("StrProperty"), i32(4 + 12), i32(0), i32(-6), d += std::string("T\0o\0r\0 \0\xfc\0\0\0", 12);
		str("Date"), str("StrProperty"), i32(24), i32(0), str("2026-12-31 19-40-10"), str("None");
		const ReplayHead h = replayHead(d);
		OK(h.ok), OK(h.size == 2 && h.blue == 0 && h.orange == 3), OK(h.name == "Tor \xc3\xbc"), OK(h.date == "2026-12-31 19-40-10");
		for (size_t n = 0; n < d.size(); n += 7) OK(!replayHead(d.substr(0, n)).ok);
		OK(nameless("ECCA0D894BFC6C84AB872BA150006647")), OK(!nameless("Ripple vs Nexto")), OK(!nameless(""));
	}
	{  // a jump in a replay: never while it is paused, never two at once, and the way out when the game hangs
		Seek k;
		Seek::Now n;
		n.ms = 100000, n.second = 24, n.frame = 600, n.paused = true;
		OK(k.step(n) == Seek::Idle && !k.busy());
		k.to(32);
		OK(k.step(n) == Seek::Run), n.ms += 50, OK(k.step(n) == Seek::Run);
		n.paused = false, n.ms += 50;
		OK(k.step(n) == Seek::Jump && k.second() == 32 && k.frame() < 0);
		k.to(40), k.to(50);  // dragged along: only the newest counts, and only after this one
		n.ms += 30, OK(k.step(n) == Seek::Run);
		n.second = 32, n.frame = 830, n.ms += 40, k.step(n), n.frame++, n.ms += 40;
		OK(k.step(n) == Seek::Run);
		n.ms += Seek::kSettle + 1, OK(k.step(n) == Seek::Run), OK(k.step(n) == Seek::Jump && k.second() == 50);
		// it does not come: played anew, loaded anew, then given up
		n.ms += Seek::kLand + 1, OK(k.step(n) == Seek::Replay && k.second() == 50);
		n.ms += Seek::kLand + 1, OK(k.step(n) == Seek::Reload && k.second() == 50);
		n.ms += Seek::kLand + 1, OK(k.step(n) == Seek::Run);
		n.ms += Seek::kReload, OK(k.step(n) == Seek::Idle && !k.busy());
		// into the gap after a goal: it lands behind it, and that is that
		n.second = 15, n.frame = 330, k.to(23), OK(k.step(n) == Seek::Jump);
		n.second = 29.2f, n.frame = 498, n.ms += 40, k.step(n);
		for (int i = 0; i < 6; i++) n.frame++, n.second += .04f, n.ms += 40, k.step(n);
		n.ms += Seek::kSettle + 1, k.step(n), OK(!k.busy());
		// a fresh arena is left alone first; a goal is found by its picture
		k.to(10, 260), n.fresh = 200, OK(k.step(n) == Seek::Run), n.fresh = 5000, OK(k.step(n) == Seek::Jump && k.frame() == 260);
		k.forget(), OK(!k.busy());
		n.paused = n.ended = true, k.to(5), OK(k.step(n) == Seek::Replay && k.second() == 5), k.forget(), n.paused = n.ended = false;
		Stuck s;
		OK(!s.look(0, true, 5)), OK(!s.look(2000, true, 5)), OK(s.look(3100, true, 5)), OK(!s.look(3200, true, 5)), OK(!s.look(9000, true, 6)), OK(!s.look(19000, false, 6)), OK(!s.look(19100, true, 6));
	}
	{  // how far from the arena: floor, wall, the bend between them, a goal
		OK(near1(gapTo({0, 0, 17}), 17)), OK(near1(gapTo({4000, 0, 1000}), 96)), OK(gapTo({4096 - 75, 0, 75}) < 3), OK(gapTo({0, 0, 1000}) > 900), OK(gapTo({0, 5500, 100}) > 90);
	}
	{  // which depth belongs to which view: the right one fits, one from elsewhere does not
		View v;
		v.eye = {0, -3000, 400}, v.fwd = {0, 1, 0}, v.right = {-1, 0, 0}, v.up = {0, 0, 1}, v.hasBall = true, v.ball = {0, -2000, 300};
		DepthSamples s;
		for (int j = 0; j < s.ny; j++)
			for (int i = 0; i < s.nx; i++) {
				const float y = (1 - (j + .5f) / s.ny * 2) * v.tanY, z = y < 0 ? 400 / -y : 8120;  // the floor, else the wall behind the goal
				s.d.push_back(v.far_ + v.near_ / std::min(z, 8120.f));
			}
		View other = v;
		other.eye.z = 900;
		OK(match(v, s).arena > .8f), OK(match(other, s).arena < .7f), OK(match(v, s).good > match(other, s).good + .2f), OK(match(v, DepthSamples{}).used == 0);
		// a car flies by, seen from beside it: one moment too early and its box stands beside it. The floor cannot tell
		Box b;
		b.c = {0, -2500, 420}, b.star = true, b.x = {1, 0, 0}, b.y = {0, 1, 0};
		v.cars = {b};
		for (int j = 0; j < s.ny; j++)
			for (int i = 0; i < s.nx; i++) {
				const float x = ((i + .5f) / s.nx * 2 - 1) * v.tanX, y = (1 - (j + .5f) / s.ny * 2) * v.tanY, z = 470;
				if (std::fabs(-x * z) < 58 && std::fabs(400 + y * z - 420) < 17) s.d[size_t(j) * s.nx + i] = v.far_ + v.near_ / z;
			}
		View late = v;
		late.cars[0].c.x += 38;
		OK(match(v, s).car > .9f), OK(match(v, s).good > match(late, s).good + .05f), OK(std::fabs(match(v, s).arena - match(late, s).arena) < .02f);
		View without = v;
		without.cars[0].c = {900, -2500, 420};
		OK(match(without, s).car < .3f);
	}
	{  // a decal of BoostHub's that moves is drawn somewhere in the picture, by the other DLL: the depth stays the same
		ID3D11Device* dev = nullptr;
		ID3D11DeviceContext* ctx = nullptr;
		if (SUCCEEDED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) {
			gamelike::Pictures game(dev, ctx);
			ID3D11Texture2D* t = gamelike::decalTexture(dev, 64);
			rlcc::anim::Painter painter;
			std::vector<std::string> none;
			Grab grab;
			const std::vector<rlcc::anim::Want> wants(1, gamelike::worn("one", t, gamelike::decal()));
			std::deque<View> views(1);
			const auto depthNow = [&](int at) {
				// (the one that is shown is some pictures old)
				for (int i = 0; i < 6; i++) game.draw(at, [&] { painter.draw(ctx, wants, i * .1, &none); }), grab.take(ctx, views);
				return gamelike::depths(dev, ctx, grab.depth());
			};
			depthNow(-1);
			const auto plain = depthNow(-1);
			OK(!plain.empty());
			bool same = true;
			for (int at = 0; at < game.steps(); at++) same = same && depthNow(at) == plain;
			OK(same), OK(none.empty());
			// the editor closed: the game's drawing is its own again, nothing of it is held on to, and it comes back
			const auto held = [](IUnknown* x) { return x->AddRef(), x->Release(); };
			ID3D11Resource* deep = nullptr;
			game.depth->GetResource(&deep);
			void** table = *reinterpret_cast<void***>(ctx);
			void* const ours = table[33];
			const auto with = held(deep), withScreen = held(game.screen);
			grab.stop();
			OK(table[33] != ours), OK(held(deep) < with), OK(held(game.screen) <= withScreen), OK(!grab.color() && !grab.depth());
			const auto closed = held(deep);
			for (int i = 0; i < 6; i++) game.draw(-1, [] {});
			OK(held(deep) == closed);
			// closed in the very picture in which the depth is looked for
			grab.take(ctx, views), grab.stop();
			for (int i = 0; i < 6; i++) game.draw(-1, [] {});
			OK(held(deep) == closed);
			bool again = false;
			for (int i = 0; i < 300 && !again; i++) again = depthNow(-1) == plain, Sleep(10);
			OK(again);
			grab.release();
			OK(held(deep) == closed);
			deep->Release();
			painter.release(), t->Release();
		}
		if (ctx) ctx->Release(), dev->Release();
	}
	{  // what BoostHub writes is found beside the game, once, and the game's thread never waits for it
		namespace fs = std::filesystem;
		std::error_code ec;
		const fs::path dir = fs::temp_directory_path() / ("boosthub-montage-watch-" + std::to_string(GetCurrentProcessId()));
		fs::create_directories(dir, ec);
		const auto put = [&](const char* name, const std::string& text) {
			std::ofstream(dir / "x.tmp", std::ios::binary) << text;
			fs::rename(dir / "x.tmp", dir / name, ec);
		};
		const auto next = [](Watch& w, int ms) {
			Watch::News n;
			for (int i = 0; i < ms / 10; i++) {
				if (w.take(&n)) break;
				Sleep(10);
			}
			return n;
		};
		Watch w;
		Watch::News n;
		OK(!w.take(&n));
		put("do.txt", "montage_open\nquit\nmontage_play \"C:/a b.replay\"\n");
		w.start(dir);
		// (no settings yet: the defaults come, once; the orders with them or right after)
		bool config = false;
		std::vector<std::string> orders;
		for (int i = 0; i < 3 && (!config || orders.empty()); i++) n = next(w, 3000), config = config || n.config, orders.insert(orders.end(), n.orders.begin(), n.orders.end());
		OK(config), OK(orders.size() == 2 && orders[0] == "montage_open" && orders[1] == "montage_play \"C:/a b.replay\""), OK(!fs::exists(dir / "do.txt"));
		OK(!next(w, 600).config), OK(!w.take(&n));
		put("config.json", R"({"clipKey":"F7","clipSeconds":30})");
		n = next(w, 6000);
		OK(n.config && n.settings["clipKey"].str("") == "F7" && n.settings["clipSeconds"].asNumber(0) == 30);
		put("config.json", "{\"clipKey\":\"F");  // half written: what was known stays
		n = next(w, 4000);
		OK(!n.config && n.orders.empty());
		put("config.json", R"({"clipKey":"","clipSeconds":30})");
		n = next(w, 6000);
		OK(n.config && n.settings["clipKey"].isString() && n.settings["clipKey"].str("F8").empty());
		put("do.txt", "nothing of ours\n");
		OK(next(w, 800).orders.empty());
		for (int i = 0; i < 100 && fs::exists(dir / "do.txt"); i++) Sleep(50);
		OK(!fs::exists(dir / "do.txt"));
		w.note("one line");
		std::string line;
		for (int i = 0; i < 100 && line.empty(); i++) {
			Sleep(50);
			std::ifstream f(dir / "log.txt");
			std::getline(f, line);
		}
		OK(line.find(" one line") != std::string::npos);
		// what it costs in a picture while nothing is new, against what it cost before (said, for the report)
		const auto time = [](int times, const std::function<void()>& f) {
			const int64_t at = rlcc::perf::ticks();
			for (int i = 0; i < times; i++) f();
			return rlcc::perf::ms(rlcc::perf::ticks() - at) / times;
		};
		const double now1 = time(100000, [&] { w.take(&n); });
		const double before = time(500, [&] { std::ifstream f(dir / "do.txt"); });
		const double settings = time(200, [&] {
			std::ifstream f(dir / "config.json", std::ios::binary);
			Json::parse(std::string((std::istreambuf_iterator<char>(f)), {}));
		});
		std::printf("montage: a look for news %.5f ms; before: a file that is not there %.3f ms, the settings %.3f ms\n", now1, before, settings);
		OK(now1 < .01);
		// (no key is pressed here: that it is heard is seen in the game)
		OK(!w.down()), w.key(VK_F8), OK(time(100000, [&] { w.down(); }) < .01);
		w.stop(), w.stop();
		put("do.txt", "montage_open\n"), Sleep(500);
		OK(fs::exists(dir / "do.txt")), OK(!w.take(&n));
		w.start(dir), n = next(w, 3000);
		OK(n.config || !n.orders.empty());
		w.stop();
		fs::remove_all(dir, ec);
	}
	{  // how long our own work takes: said once, and then only when a picture was slow
		OwnTime o;
		std::vector<std::string> said;
		const auto run = [&](long long from, long long to, double slow) {
			for (long long t = from; t < to; t += 10) {
				const std::string l = o.picture(t);
				if (!l.empty()) said.push_back(l);
				o.add("tick", .01), o.add("camera", .02);
				if (slow > 0 && t == from + 500) o.add("clip", slow);
			}
		};
		run(0, 59990, 0), OK(said.empty());
		run(60000, 130000, 0), OK(said.size() == 1 && said[0].rfind("own work: 0.030 ms", 0) == 0);
		run(130000, 400000, 0), OK(said.size() == 1);
		run(400000, 530000, 12.5);
		OK(said.size() == 2 && said[1].rfind("own work slow: ", 0) == 0 && said[1].find("longest 12.5 ms (clip), 1 of ") != std::string::npos);
	}
	{  // beats: two a second are found, silence has none
		Sound s;
		s.pcm.resize(48000 * 12);
		OK(beatsOf(s).empty());
		for (size_t i = 0; i < s.pcm.size() / 2; i++) {
			const double b = std::fmod(double(i) / 48000, .5);
			s.pcm[i * 2] = s.pcm[i * 2 + 1] = short(18000 * std::exp(-b * 14) * std::sin(2 * 3.14159 * 60 * b));
		}
		const auto b = beatsOf(s);
		OK(b.size() >= 10 && b.size() <= 12);
		for (float t : b) OK(std::fabs(std::remainder(t, .5f)) < .03f);
	}
	for (auto& y : styles()) {
		Project p;
		p.scenes.resize(1), p.scenes[0].look = y.look;
		const Look was = y.look;
		tidy(p);
		OK(p.scenes[0].look.world == was.world && near1(p.scenes[0].look.dive1, was.dive1) && near1(p.scenes[0].look.rim, was.rim));
	}
	std::printf("montage: %d passed, %d failed\n", passed, failed);
	return failed;
}
