// A goal explosion that is looked at behind our menu (goalfx_game.cpp): which one, when its next round begins and when it
// is over. The parts without the game, for the self test.
//
// The hub sends { look: "rk-3-5" } and says it again every few seconds as long as its page is there; another one begins at
// once, "" ends it. So it is over, too, when the page went away without a word.
#pragma once

#include <cmath>
#include <cstdint>
#include <string>

#include "goalfx.h"

namespace rlcc {
namespace goalfx {

/** is the goal in the picture? the camera flies there first */
inline bool sees(V3 eye, V3 fwd, V3 at) {
	const V3 to = at - eye;
	const float away = std::sqrt(dot(to, to));
	return away < 1.f || dot(to, fwd) / away > .8f;
}

class Look {
public:
	static constexpr int64_t kKeep = 12000, kRest = 1400, kSteady = 200;  // without a word; between two rounds; the camera stands

	/** once: one round, then it is over (the button "See it in Rocket League") */
	void order(const std::string& kind, int64_t now, bool once = false) {
		if (kind != kind_ || once) next_ = 0, seen_ = 0;
		kind_ = kind, till_ = now + kKeep, once_ = once;
	}
	bool on() const { return !kind_.empty(); }
	const std::string& kind() const { return kind_; }

	enum class Do { Nothing, Start, End };
	/** every frame. menu: our menu with its arena is there; ready: the explosion can be drawn; view: the goal is seen */
	Do tick(int64_t now, bool menu, bool ready, bool view) {
		if (!on()) return Do::Nothing;
		if (!menu || now > till_ || (once_ && next_ && now >= next_ - kRest)) return kind_.clear(), Do::End;
		if (!view) return seen_ = 0, Do::Nothing;
		if (!seen_) seen_ = now;
		if (!ready || now - seen_ < kSteady || now < next_) return Do::Nothing;
		next_ = now + static_cast<int64_t>(kEnd * 1000) + kRest;
		if (once_) till_ = now + kKeep;
		return Do::Start;
	}

private:
	std::string kind_;
	int64_t till_ = 0, next_ = 0, seen_ = 0;
	bool once_ = false;
};

}  // namespace goalfx
}  // namespace rlcc
