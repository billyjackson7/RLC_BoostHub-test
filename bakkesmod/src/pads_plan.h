// When pads.cpp looks at which controller again. No Windows here: the self test runs it.
#pragma once

#include <cstdint>

namespace rlcc {
namespace pads {

constexpr int kPlaces = 4;

/** when the places are looked at again: one that is there always, the empty ones now and then, seldom when slow */
struct Plan {
	int64_t next[kPlaces] = {};
	bool due(int place, bool here, int64_t now) const { return here || now >= next[place]; }
	void looked(int place, bool here, double tookMs, int64_t now) {
		if (here) return;
		// a quick answer costs nothing: a controller switched on is there within two seconds
		next[place] = now + (tookMs > 20 ? 15000 : tookMs > 2 ? 6000 : 2000);
	}
};

/** how much a controller is used right now */
enum Use { Rests = 0, Stick = 1, Button = 2 };
inline Use use(uint32_t buttons, int lt, int rt, int lx, int ly, int rx, int ry) {
	if (buttons) return Button;
	const auto away = [](int v) { return v > 16000 || v < -16000; };
	return lt > 90 || rt > 90 || away(lx) || away(ly) || away(rx) || away(ry) ? Stick : Rests;
}

/** Which controller counts when several are there: the one that was used last. Always the first one was wrong: a second
 *  one that only lies there, a receiver without its controller or one that woke up in another place made the real one
 *  dead. A button counts more than a stick, so one whose stick hangs does not keep the others out */
struct Pick {
	int at = -1;
	int of(const bool (&here)[kPlaces], const Use (&use)[kPlaces]) {
		int best = at >= 0 && here[at] ? at : -1;
		for (int i = 0; i < kPlaces; i++)
			if (here[i] && (best < 0 || use[i] > use[best])) best = i;
		return at = best;
	}
};

}  // namespace pads
}  // namespace rlcc
