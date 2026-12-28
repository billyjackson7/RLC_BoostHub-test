// Whose match runs? The core's orders for a match (names, MMR, titles, our scoreboard and menu, the match length ...) stay
// in this plugin's memory. When BoostHub is closed and RL Career Hub, or the player, starts a match in the same Rocket
// League, they would go on that one (issue 132). So they are given back once BoostHub is gone:
//   - outside a match: what was for a match goes
//   - a match begins that BoostHub did not start: everything goes, the car's look for free play too
// The match that ran when BoostHub closed (or only restarts) is BoostHub's to its end: nothing changes in it.
//
// The decision only, so the self test can check it; the game side is hubplugin_game.cpp.
#pragma once

#include <cstdint>

namespace rlcc {

/** does the process that wrote something at `at` (ms since 1970) still run, and is it the same one (binds_game.cpp) */
bool processRuns(int pid, double at);

namespace owner {

/** out of the match for less than this is still the same match (the game says "menu" for a moment now and then) */
constexpr int64_t kOutMs = 2000;
/** outside a match: how often it is asked whether BoostHub runs */
constexpr int64_t kAskMs = 1000;

enum class Give { Nothing, Orders, All };

struct Seen {
	bool match = false;       // in a match, offline or online (not free play, training, a replay)
	uintptr_t server = 0;     // its game event (0: still loading)
	bool coop = false;        // a match together is on: it goes on whatever becomes of BoostHub here
	bool armed = false;       // BoostHub armed a match that has not been seen yet
	int64_t now = 0;
};

class Watch {
public:
	/** `gone()`: BoostHub does not run and something of it is still here; asked only when it matters */
	template <class F>
	Give look(const Seen& s, F gone) {
		if (!s.match) {
			if (!outAt_) outAt_ = s.now;
			if (s.now - outAt_ < kOutMs) return Give::Nothing;
			known_ = 0;
			if (s.armed || s.now - askedAt_ < kAskMs) return Give::Nothing;
			askedAt_ = s.now;
			return gone() ? Give::Orders : Give::Nothing;
		}
		if (!s.server) return Give::Nothing;
		const bool same = s.server == known_ && (!outAt_ || s.now - outAt_ < kOutMs);
		outAt_ = 0;
		if (same) return Give::Nothing;
		known_ = s.server;
		return !s.coop && !s.armed && gone() ? Give::All : Give::Nothing;
	}

private:
	uintptr_t known_ = 0;  // the match we are in
	int64_t outAt_ = 0;    // out of it since (0: in it)
	int64_t askedAt_ = 0;
};

}  // namespace owner
}  // namespace rlcc
