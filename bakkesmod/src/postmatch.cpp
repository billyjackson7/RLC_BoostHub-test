#include "postmatch.h"

#include <algorithm>
#include <cstdlib>

namespace rlcc {
namespace postmatch {

namespace {
constexpr int64_t kIn = 350, kCross = 400;
int64_t rewardMs(const Reward& r) { return !r.on ? 0 : r.reached ? 3400 : r.after > r.before ? 2600 : 1600; }
/** the old rank stands this long before it changes */
int64_t holdMs(Move m) { return m == Move::Up || m == Move::Down || m == Move::Placed ? 600 : 450; }
int64_t changeMs(Move m) { return m == Move::Up || m == Move::Placed ? 1500 : m == Move::Down ? 1100 : m == Move::Same || m == Move::Placing ? 0 : 650; }
float part(int64_t t, int64_t from, int64_t len) { return len <= 0 ? (t >= from ? 1.f : 0.f) : std::clamp(static_cast<float>(t - from) / static_cast<float>(len), 0.f, 1.f); }

Rank rankOf(const Json& c) {
	Rank r;
	r.name = c["name"].str("").substr(0, 40);
	r.div = c["div"].str("").substr(0, 8);
	const std::string logo = c["logo"].str("");
	if (logo.size() < 80 && logo.rfind("bh-", 0) == 0 && logo.find_first_not_of("abcdefghijklmnopqrstuvwxyz0123456789-.") == std::string::npos) r.logo = logo;
	const std::string col = c["color"].str("");
	if (col.size() == 7 && col[0] == '#') r.color = static_cast<uint32_t>(std::strtoul(col.c_str() + 1, nullptr, 16));
	return r;
}
}  // namespace

Progress parse(const Json& c) {
	Progress p;
	if (!c.isObject()) return p;
	const std::string m = c["move"].str("same");
	p.move = m == "div-up" ? Move::DivUp : m == "div-down" ? Move::DivDown : m == "up" ? Move::Up : m == "down" ? Move::Down : m == "placing" ? Move::Placing : m == "placed" ? Move::Placed : Move::Same;
	p.before = rankOf(c["before"]);
	p.after = rankOf(c["after"]);
	p.played = c["played"].asInt(0);
	p.of = std::max(1, c["of"].asInt(10));
	p.on = !p.after.name.empty();
	const Json& r = c["reward"];
	if (r.isObject()) {
		p.reward.level = rankOf(r["level"]);
		p.reward.up = rankOf(r["up"]);
		p.reward.next = r["next"].str("").substr(0, 40);
		p.reward.of = std::clamp(r["of"].asInt(10), 1, 20);
		p.reward.before = std::clamp(r["before"].asInt(0), 0, p.reward.of);
		p.reward.after = std::clamp(r["after"].asInt(0), 0, p.reward.of);
		p.reward.reached = r["reached"].asBool(false) && !p.reward.up.name.empty();
		p.reward.maxed = r["maxed"].asBool(false);
		p.reward.on = p.on && !p.reward.level.name.empty();
	}
	return p;
}

View at(const Progress& p, int64_t ms) {
	View v;
	if (!p.on || ms < 0) return v;
	const int64_t first = rewardMs(p.reward);
	if (first) {
		v.reward = std::min(part(ms, 0, kIn), 1.f - part(ms, first, kCross));
		v.fill = p.reward.after > p.reward.before ? part(ms, 700, 450) : 0.f;
		if (p.reward.reached) {
			v.levelUp = ms >= 1500;
			v.flash = v.levelUp ? 1.f - part(ms, 1500, 700) : 0.f;
		}
	}
	const int64_t t = ms - (first ? first + kCross / 2 : 0);
	if (t < 0) return v;
	v.rank = part(t, 0, kIn);
	const int64_t hold = holdMs(p.move), change = changeMs(p.move);
	if (!change) {
		v.after = true;
		v.k = 1.f;
		return v;
	}
	v.k = part(t, hold, change);
	// a promotion charges first, then the new emblem bursts in; everything else changes in the middle
	const float turn = p.move == Move::Up || p.move == Move::Placed ? 0.3f : 0.4f;
	v.after = v.k >= turn;
	if (v.after && (p.move == Move::Up || p.move == Move::Placed)) v.flash = std::max(0.f, 1.f - (v.k - turn) / 0.25f);
	return v;
}

int64_t length(const Progress& p) {
	if (!p.on) return 0;
	const int64_t first = rewardMs(p.reward);
	return (first ? first + kCross / 2 : 0) + std::max(kIn, holdMs(p.move) + changeMs(p.move));
}

float overshoot(float k) {
	k = std::clamp(k, 0.f, 1.f);
	const float c = 1.9f, x = k - 1.f;
	return 1.f + (c + 1.f) * x * x * x + c * x * x;
}

}  // namespace postmatch
}  // namespace rlcc
