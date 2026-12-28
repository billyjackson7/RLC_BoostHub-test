// LAB, not for a release: animated decals in the game, both ways, and what they cost (step 0).
//   to-game { cmd: "lab", op: ... }
#include "imgui.h"

#include "plugin.h"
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

namespace {
struct Arr {
	uint8_t* data = nullptr;
	int32_t count = 0, max = 0;
};
// one time of the measuring (game thread)
struct Measure {
	std::string tag;
	int64_t until = 0, last = 0;
	std::vector<double> ms;
} g_m;

}  // namespace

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
			char b[400];
			std::snprintf(b, sizeof b, "lab measure %s: %.1f fps, picture %.3f ms (middle %.3f), slowest 1%% %.1f fps, %zu pictures; %s", g_m.tag.c_str(), 1000.0 * v.size() / all, all / v.size(), v[v.size() / 2], 1000.0 * n / slow, v.size(), animReport().c_str());
			logLine(b);
		}
	}
}

void RLCareerCore::labAnim(const Json& c) {
	const std::string op = c["op"].str();
	if (op == "console") return cvarManager->executeCommand(c["line"].str(), false), logLine("lab: console " + c["line"].str());
	if (op == "measure") {
		animReport();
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
	if (op == "seen") {
		void* car = reinterpret_cast<void*>(me.memory_address);
		void* world = r.object(car, "WorldInfo");
		float a = 0, b = 0, t = 0;
		const int am = r.property(mesh, "LastRenderTime"), ac = r.property(car, "LastRenderTime"), at = r.property(world, "TimeSeconds");
		if (am > 0) uobj::get(mesh, static_cast<size_t>(am), &a);
		if (ac > 0) uobj::get(car, static_cast<size_t>(ac), &b);
		if (at > 0) uobj::get(world, static_cast<size_t>(at), &t);
		char s[200];
		std::snprintf(s, sizeof s, "lab: seen %d; world %d %.2f, mesh %d %.2f, car %d %.2f", carSeen(car, mesh), at, t, am, a, ac, b);
		return logLine(s);
	}
	if (op == "demo") return me.Demolish(), logLine("lab: demolished");
	if (op == "turn") {
		Rotator q = me.GetRotation();
		q.Yaw = c["yaw"].asInt();
		me.SetRotation(q), me.SetVelocity(Vector(0, 0, 0));
		return;
	}
	logLine("lab: what is " + op);
}

}  // namespace rlcc
