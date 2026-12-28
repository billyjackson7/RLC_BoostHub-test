// The crowd of Rocket League's arenas in the hub's matches (core plugin crowd, issue 128). The game has a crowd of its
// own in every offline match: a murmur, louder at chances, cheers at goals, match point, overtime and the end. The
// core's "crowd" command says how loud it is in the next matches; nothing is played by us.
//
//   core -> plugin  "crowd"  { match, volume }   volume: percent of the loudest the game's own slider gives (0 .. 300);
//                                                missing or below 0: as the player set it in Rocket League
//
// The volume is only told to the running game: what the player has saved in Rocket League's settings is never written,
// and it counts again as soon as the match is left. Pure rules here, for the self test; the rest is crowd_game.cpp.
#pragma once

#include <algorithm>

#include "json.h"

namespace rlcc {
namespace crowd {

constexpr float kMax = 3.f;  // about 10 dB over the game's own loudest (measured 2026-12-28)

struct Want {
	bool on = false;
	float volume = 0.f;  // 1: the game's own slider at its end
	int match = -1;      // the hub's fixture id
};

inline Want parse(const Json& c) {
	Want w;
	w.match = c["match"].asInt(-1);
	const int v = c["volume"].asInt(-1);
	if (v < 0) return w;
	w.on = true;
	w.volume = std::min(kMax, static_cast<float>(v) / 100.f);
	return w;
}

}  // namespace crowd
}  // namespace rlcc
