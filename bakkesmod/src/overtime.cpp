#include "overtime.h"

#include <algorithm>

namespace rlcc {
namespace overtime {

namespace {
float fromGame(int secs) { return static_cast<float>(std::max(0, secs - 1)); }
}  // namespace

float seconds(Clock& c, const Look& l) {
	if (!l.overtime || (l.guest && c.ended && !l.ended)) c = Clock{};
	if (!l.overtime) return 0.f;
	c.ended = l.ended;
	if (!l.guest) {
		c.source = Source::Host;
		if (c.base < 0.f) c.base = l.played;
		return std::max(0.f, l.played - c.base);
	}

	const int64_t step = c.last ? std::clamp<int64_t>(l.now - c.last, 0, kMaxStepMs) : 0;
	c.last = l.now;
	if (c.source == Source::Game) {
		if (l.secs > 0) c.secs = l.secs;  // 0: joined again and not received yet
		return fromGame(c.secs);
	}
	if (c.secs >= 0 && l.secs > c.secs) {
		c.source = Source::Game;
		c.secs = l.secs;
		return fromGame(c.secs);
	}
	if (c.secs != l.secs) {  // the first look, or what was left of normal time went away
		c.secs = l.secs;
		c.start = fromGame(l.secs);
		c.counted = 0.f;
	}
	if (l.inPlay && !l.ended) c.counted += static_cast<float>(step) / 1000.f;
	if (c.counted >= kLocalAfter) c.source = Source::Local;
	return c.start + c.counted;
}

const char* name(Source s) {
	switch (s) {
		case Source::Host: return "the game time played (this PC runs the match)";
		case Source::Game: return "the game clock sent by the host";
		case Source::Local: return "counted here (the game clock does not move)";
		default: return "not known (over before the clock moved)";
	}
}

}  // namespace overtime
}  // namespace rlcc
