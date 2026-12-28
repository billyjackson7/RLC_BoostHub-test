// LAB, not for a release: animated decals in the game, both ways, and what they cost (step 0).
//   to-game { cmd: "lab", op: ... }
#include "imgui.h"

#include "plugin.h"
#include "anim_gpu.h"
#include "perf.h"
#include "util.h"

#include <algorithm>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <mutex>

#include "bakkesmod/wrappers/includes.h"

#include <windows.h>
#include <d3d11.h>

namespace rlcc {

void picturesEach(void (*fn)(void*));  // pictures_game.cpp
void picturesKeep();
std::string picturesHow();

namespace {
struct Arr {
	uint8_t* data = nullptr;
	int32_t count = 0, max = 0;
};
struct Lab {
	std::mutex mx;
	bool want = false, stop = false, fresh = false;
	ID3D11Texture2D* tex = nullptr;  // holds a reference
	anim::CarMap car;
	std::vector<uint8_t> cover;
	uint32_t coverSide = 0;
	anim::Setup how;
	std::string log;
	anim::Times times;
	bool check = false;
};
Lab g_lab;
anim::Painter* g_painter = nullptr;  // on the thread that draws
std::atomic<uint32_t> g_token{0};
std::atomic<double> g_now{0};
bool g_resolve = false;

// one time of the measuring (game thread)
struct Measure {
	std::string tag;
	int64_t until = 0, last = 0;
	std::vector<double> ms;
} g_m;

/** on the thread that draws, many times a picture */
void each(void* context) {
	static uint32_t last = 0;
	static bool inside = false;
	const uint32_t now = g_token.load(std::memory_order_acquire);
	if (inside || now == last) return;
	last = now, inside = true;
	auto* ctx = static_cast<ID3D11DeviceContext*>(context);
	{
		std::lock_guard<std::mutex> lk(g_lab.mx);
		if (g_lab.stop) {
			if (g_painter) g_painter->end();
			g_lab.stop = false;
		}
		if (g_lab.want && g_lab.fresh && g_lab.tex) {
			g_lab.fresh = false;
			if (!g_painter) g_painter = new anim::Painter();
			g_painter->end();
			if (!g_painter->begin(ctx, g_lab.tex, g_lab.car, g_lab.cover, g_lab.coverSide, g_lab.how)) g_lab.want = false;
			g_lab.log += g_painter->takeLog() + "\n";
			g_lab.check = true;
		}
	}
	if (g_painter && g_painter->on()) {
		const bool check = g_lab.check;
		const std::string was = check ? anim::stateOf(ctx) : std::string();
		g_painter->draw(g_now.load());
		if (check) {
			const std::string is = anim::stateOf(ctx);
			std::lock_guard<std::mutex> lk(g_lab.mx);
			g_lab.check = false;
			g_lab.log += is == was ? "the game's state is as it was\n" : "THE GAME'S STATE CHANGED\n";
		}
	}
	inside = false;
	picturesKeep();  // what we did can bring the runtime's own functions back
}
double seconds() { return perf::ms(perf::ticks()) / 1000.0; }
}  // namespace

bool RLCareerCore::labResolve() { return g_resolve; }

void RLCareerCore::labFrame() {
	const int64_t t = perf::ticks();
	if (g_m.until) {
		if (g_m.last) g_m.ms.push_back(perf::ms(t - g_m.last));
		g_m.last = t;
		if (nowMs() > g_m.until && g_m.ms.size() > 10) {
			g_m.until = 0;
			auto v = g_m.ms;
			std::sort(v.begin(), v.end());
			double all = 0, slow = 0;
			for (double x : v) all += x;
			const size_t n = std::max<size_t>(1, v.size() / 100);
			for (size_t i = v.size() - n; i < v.size(); i++) slow += v[i];
			anim::Times ti;
			if (g_painter && g_painter->on()) ti = g_painter->takeTimes();
			char b[400];
			std::snprintf(b, sizeof b, "lab measure %s: %.1f fps, picture %.3f ms (middle %.3f), slowest 1%% %.1f fps, graphics card %.3f ms (worst %.2f), processor %.3f ms (worst %.2f), %zu pictures, %u drawn, hook %s", g_m.tag.c_str(), 1000.0 * v.size() / all, all / v.size(),
			              v[v.size() / 2], 1000.0 * n / slow, ti.gpuMs, ti.gpuWorst, ti.cpuMs, ti.cpuWorst, v.size(), ti.drawn, picturesHow().c_str());
			logLine(b);
		}
	}
	bool want;
	std::string log;
	{
		std::lock_guard<std::mutex> lk(g_lab.mx);
		want = g_lab.want, log.swap(g_lab.log);
	}
	size_t at = 0;
	while (at < log.size()) {
		const size_t to = std::min(log.find('\n', at), log.size());
		if (to > at) logLine("lab: " + log.substr(at, to - at));
		at = to + 1;
	}
	if (!want && !(g_painter && g_painter->on())) return;
	g_now = seconds();
	picturesKeep();
	g_token.fetch_add(1, std::memory_order_release);
	static int64_t next = 0;
	if (nowMs() < next) return;
	next = nowMs() + 200;
	// is the texture on the card still the same one? (alt-tab, another resolution)
	for (auto& kv : wrapPics_) {
		if (!kv.second.colour || !alive(kv.second.colour)) continue;
		auto* t2 = static_cast<ID3D11Texture2D*>(d3dOf(kv.second.colour));
		if (!t2) return;
		std::lock_guard<std::mutex> lk(g_lab.mx);
		if (t2 != g_lab.tex && g_lab.want) {
			logLine(g_lab.tex ? "lab: the game made the texture anew" : "lab: the texture is found");
			if (g_lab.tex) g_lab.tex->Release();
			g_lab.tex = t2, g_lab.fresh = true;
		} else t2->Release();
		return;
	}
}

void RLCareerCore::labStop() {
	{
		std::lock_guard<std::mutex> lk(g_lab.mx);
		g_lab.want = false, g_lab.stop = true;
	}
	g_token.fetch_add(1);
	Sleep(120);  // the thread that draws puts the still picture back
	picturesEach(nullptr);
	Sleep(60);
	delete g_painter;
	g_painter = nullptr;
	if (g_lab.tex) g_lab.tex->Release(), g_lab.tex = nullptr;
}

void RLCareerCore::labAnim(const Json& c) {
	const std::string op = c["op"].str();
	if (op == "console") return cvarManager->executeCommand(c["line"].str(), false), logLine("lab: console " + c["line"].str());
	if (op == "measure") {
		if (g_painter && g_painter->on()) g_painter->takeTimes();
		picturesHow();
		g_m = Measure{};
		g_m.tag = c["tag"].str();
		g_m.until = nowMs() + c["ms"].asInt(5000);
		return;
	}
	if (!uobjReady()) return logLine("lab: no reflection");
	auto& r = *reflect_;
	const auto outer = [](void* o) {
		void* x = nullptr;
		return o && uobj::get(o, uobj::kOuter, &x) ? x : nullptr;
	};
	const auto nm = [&](void* o) { return o ? r.className(o) + " " + r.name(outer(o)) + "." + r.name(o) : std::string("-"); };
	CarWrapper me = gameWrapper->GetLocalCar();
	if (op == "anim") {  // { on, map, keep: list | swap, straight, copies, loop }
		if (!c["on"].asBool()) {
			std::lock_guard<std::mutex> lk(g_lab.mx);
			g_lab.want = false, g_lab.stop = true;
			return logLine("lab: animation off");
		}
		std::ifstream in(fromUtf8(c["map"].str()), std::ios::binary);
		const std::vector<uint8_t> f((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
		const int body = me.IsNull() ? 0 : me.GetLoadoutBody();
		const auto sk = wrapSkins_.find(body);
		std::vector<uint8_t> mask;
		if (sk != wrapSkins_.end() && sk->second.skin) mask = wraps::unpack(sk->second.skin->mask);
		std::lock_guard<std::mutex> lk(g_lab.mx);
		if (!g_lab.car.read(f)) return logLine("lab: no map in " + c["map"].str());
		g_lab.coverSide = 1024;
		g_lab.cover.assign(1024 * 1024, 255);
		if (!mask.empty())
			for (size_t y = 0; y < 1024; y++)
				for (size_t x = 0; x < 1024; x++) {
					int sum = 0;
					for (size_t k = 0; k < 4; k++) sum += mask[((y * 2 + k / 2) * 2048 + x * 2 + (k & 1)) * 4 + 2];
					g_lab.cover[y * 1024 + x] = static_cast<uint8_t>(std::max(0, std::min(255, (sum / 4 - 96) * 4)));
				}
		g_lab.how = anim::Setup{};
		g_lab.how.keep = c["keep"].str() == "swap" ? anim::Keep::Swap : anim::Keep::List;
		g_lab.how.straight = c["straight"].asBool();
		g_lab.how.copies = std::max(1, std::min(12, c["copies"].asInt(1)));
		g_lab.how.loop = static_cast<float>(c["loop"].asNumber(6));
		g_lab.want = true, g_lab.stop = false, g_lab.fresh = g_lab.tex != nullptr;
		picturesEach(&each);
		return logLine("lab: animation on, car " + std::to_string(body) + (mask.empty() ? " (no skin: over everything)" : ""));
	}
	if (op == "resolve") return g_resolve = c["on"].asBool(), wrapsForget(nowMs(), true), wrapCars_.clear(), logLine("lab: textures are made again");
	if (me.IsNull()) return logLine("lab: no car");
	void* mesh = r.object(reinterpret_cast<void*>(me.memory_address), "CarMesh");
	void* skin = skinOf(mesh);
	if (op == "mats") {
		logLine("lab: body " + nm(r.object(mesh, "BodyAsset")) + " decal " + nm(r.object(mesh, "SkinAsset")));
		void* p = skin;
		for (int up = 0; p && up < 8; up++, p = r.object(p, "Parent")) {
			std::string line = "lab: " + std::string(up ? "< " : "") + nm(p);
			for (const auto& [prop, size] : {std::pair<const char*, int>{"TextureParameterValues", 32}, {"ScalarParameterValues", 28}, {"VectorParameterValues", 40}}) {
				Arr t;
				const int off = r.property(p, prop);
				if (off <= 0 || !uobj::get(p, static_cast<size_t>(off), &t) || t.count <= 0 || t.count > 200) continue;
				line += "\n   lab " + std::string(prop) + ":";
				for (int k = 0; k < t.count; k++) {
					uint8_t v[40] = {};
					uobj::FName n;
					uobj::read(t.data + k * size, v, static_cast<size_t>(size));
					memcpy(&n, v, 8);
					line += " " + gameWrapper->GetFNameByIndex(n.index) + "=";
					char b[100];
					float q[4];
					void* tex = nullptr;
					memcpy(q, v + 8, 16), memcpy(&tex, v + 8, 8);
					if (size == 32) line += r.name(tex);
					else std::snprintf(b, sizeof b, size == 28 ? "%.3f" : "%.3f/%.3f/%.3f/%.3f", q[0], q[1], q[2], q[3]), line += b;
				}
			}
			logLine(line);
		}
		return;
	}
	const auto find = [&](const std::string& cls, const std::string& name) -> void* {
		const uobj::ObjectList all = freshList({});
		for (void* o : r.allOf(all, cls))
			if (r.name(o) == name) return o;
		return nullptr;
	};
	if (op == "list") {
		int n = 0;
		for (void* o : r.allOf(freshList({}), c["cls"].str()))
			if (r.name(o).find(c["has"].str()) != std::string::npos && n++ < 60) logLine("lab: " + nm(o));
		return logLine("lab: " + std::to_string(n) + " of them");
	}
	if (op == "parent") {  // the car's own material under another one: { mic }
		void* to = find("MaterialInstanceConstant", c["mic"].str());
		if (!to) return logLine("lab: " + c["mic"].str() + " is not loaded");
		uint8_t p[16] = {};
		memcpy(p, &to, 8);
		return logLine("lab: " + nm(skin) + " under " + nm(to) + (r.call(skin, "SetParent", p, sizeof p) ? "" : " FAILED"));
	}
	if (op == "set") {  // { param, value: number | [r, g, b, a] | "colour" | "mask" | "<texture's name>" }
		const uobj::FName n = gameName(c["param"].str().c_str());
		uint8_t p[32] = {};
		memcpy(p, &n, 8);
		const Json& v = c["value"];
		bool ok = false;
		if (v.isNumber()) {
			const float f = static_cast<float>(v.asNumber(0));
			memcpy(p + 8, &f, 4);
			ok = r.call(skin, "SetScalarParameterValue", p, sizeof p);
		} else if (v.isArray()) {
			for (size_t k = 0; k < 4 && k < v.size(); k++) {
				const float f = static_cast<float>(v[k].asNumber(0));
				memcpy(p + 8 + k * 4, &f, 4);
			}
			ok = r.call(skin, "SetVectorParameterValue", p, sizeof p);
		} else {
			void* tex = nullptr;
			for (auto& kv : wrapPics_)
				if (kv.second.colour && v.str() == "colour") tex = kv.second.colour;
				else if (kv.second.mask && v.str() == "mask") tex = kv.second.mask;
			if (!tex) tex = find("Texture2D", v.str());
			if (!tex) return logLine("lab: no texture " + v.str());
			memcpy(p + 8, &tex, 8);
			ok = r.call(skin, "SetTextureParameterValue", p, sizeof p);
		}
		return logLine("lab: " + c["param"].str() + (ok ? " set" : " FAILED"));
	}
	if (op == "turn") {
		Rotator q = me.GetRotation();
		q.Yaw = c["yaw"].asInt();
		me.SetRotation(q), me.SetVelocity(Vector(0, 0, 0));
		return;
	}
	logLine("lab: what is " + op);
}

}  // namespace rlcc
