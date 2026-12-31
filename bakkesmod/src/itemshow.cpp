#include "itemshow.h"

#include <algorithm>
#include <cmath>

namespace rlcc {
namespace itemshow {

What what(const std::string& s) {
	if (s == "goal") return What::Goal;
	if (s == "boost") return What::Boost;
	if (s == "trail") return What::Trail;
	if (s == "engine") return What::Engine;
	if (s == "anthem") return What::Anthem;
	return What::None;
}

int roundMs(What w) {
	switch (w) {
	case What::Goal: return 4400;
	case What::Boost: return 3600;
	case What::Trail: return kRunMs + 400;
	case What::Engine: return 5200;
	case What::Anthem: return 20000;
	default: return 0;
	}
}

Now at(What w, int64_t ms) {
	Now n;
	const int all = roundMs(w);
	if (all <= 0 || ms < 0) return n;
	n.round = static_cast<int>(ms / all);
	const int t = n.sinceMs = static_cast<int>(ms % all);
	if (w == What::Boost) n.boost = t < 2500;
	if (w == What::Engine) {
		// on the spot, as on a test bench: the wheels turn as fast as the car would be, and the engine follows them
		constexpr int kOff = 3000, kStand = 4000;
		n.throttle = t >= 200 && t < kOff ? 1.f : 0.f;
		n.bench = t < 200 ? 0.f : t < kOff ? kBenchSpeed * std::sqrt(static_cast<float>(t - 200) / (kOff - 200)) : t < kStand ? kBenchSpeed * static_cast<float>(kStand - t) / (kStand - kOff) : 0.f;
	}
	if (w == What::Trail) {
		constexpr int kIn = 200, kOut = 220;
		const int end = kRunMs + 220;
		if (t < kRunMs) {
			n.run = true;
			n.move = {kRunFrom + kRunSpeed * static_cast<float>(t) / 1000.f, kRunSpeed, 1.f, false};
		} else {
			// at the end of its way it stands: a car that jumps back with its trail on draws a line over the whole arena
			n.run = true;
			n.move = {kRunFrom + kRunSpeed * kRunMs / 1000.f, 0.f, 0.f, false};
		}
		if (t < kIn) n.dip = 1.f - static_cast<float>(t) / kIn;
		if (t >= end - kOut) n.dip = std::min(1.f, static_cast<float>(t - (end - kOut)) / kOut);
		if (t >= end) n.move = {kRunFrom, 0.f, 0.f, false};
	}
	return n;
}

}  // namespace itemshow
}  // namespace rlcc
