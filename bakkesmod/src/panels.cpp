#include "panels.h"

#include <algorithm>
#include <cmath>

#include "preset.h"
#include "stream.h"

namespace rlcc {
namespace panels {

namespace {
constexpr int kMaxMove = 50;  // percent of the screen, as in the core (kernel/rocket-league.js)

uint32_t colorOf(const Json& v) {
	if (!v.isString()) return 0;
	const auto c = hexToRgb(v.str());
	if (!c) return 0;
	const uint32_t rgb = (static_cast<uint32_t>((*c)[0]) << 16) | (static_cast<uint32_t>((*c)[1]) << 8) | static_cast<uint32_t>((*c)[2]);
	return rgb ? rgb : 0x010101u;  // black is a colour too, 0 means none
}

int percent(const Json& v) { return std::max(-kMaxMove, std::min(kMaxMove, v.asInt(0))); }
}  // namespace

bool parse(const Json& cmd, Set* out, std::string* why) {
	if (!cmd.isObject()) {
		if (why) *why = "not an object";
		return false;
	}
	Set s;
	s.feed = cmd["feed"].isBool() && cmd["feed"].asBool();
	const Json& list = cmd["panels"];
	if (list.isArray()) {
		for (const Json& j : list.items()) {
			if (s.list.size() >= kMaxPanels) break;
			if (!j.isObject()) continue;
			Panel p;
			p.id = stream::cut(j["id"].str(), 120);
			p.title = stream::cut(j["title"].str(), 240);
			p.color = colorOf(j["color"]);
			if (j["position"].isString() && !notices::fromName(j["position"].str(), &p.pos) && why) *why = "position \"" + j["position"].str() + "\" unknown: top-right";
			p.dx = percent(j["x"]);
			p.dy = percent(j["y"]);
			p.scale = stream::scaleOf(j["size"].str("medium"));
			p.matches = j["where"].str() == "matches";
			p.box = !(j["box"].isBool() && !j["box"].asBool());
			if (j["lines"].isArray()) {
				for (const Json& l : j["lines"].items()) {
					if (p.lines.size() >= kMaxLines) break;
					if (!l.isObject()) continue;
					Line x;
					x.text = stream::cut(l["text"].str(), 480);
					x.value = stream::cut(l["value"].str(), 160);
					x.color = colorOf(l["color"]);
					const std::string size = l["size"].str("medium");
					x.scale = size == "small" ? 0.8f : size == "large" ? 1.5f : 1.f;
					if (l["bar"].isNumber()) x.bar = std::max(0.f, std::min(1.f, static_cast<float>(l["bar"].asNumber(0.0))));
					if (x.text.empty() && x.value.empty() && x.bar < 0.f) continue;
					p.lines.push_back(x);
				}
			}
			if (!p.empty()) s.list.push_back(p);
		}
	}
	*out = s;
	return true;
}

bool shows(const Panel& p, bool match, bool practice) { return match || (practice && !p.matches); }

notices::Spot place(const Panel& p, float sw, float sh, float w, float h, float used[notices::kPositions]) {
	const bool moved = p.dx != 0 || p.dy != 0;
	float& before = used[static_cast<int>(p.pos)];
	notices::Spot s = notices::place(p.pos, sw, sh, w, h, moved ? 0.f : before);
	if (!moved) {
		before += h + notices::gap(sh);
		return s;
	}
	s.x = std::round(std::max(0.f, std::min(s.x + sw * p.dx / 100.f, sw - w)));
	s.y = std::round(std::max(0.f, std::min(s.y + sh * p.dy / 100.f, sh - h)));
	return s;
}

}  // namespace panels
}  // namespace rlcc
