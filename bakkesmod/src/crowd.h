// The crowd of Rocket League's arenas in the hub's matches (core plugin crowd, issue 128). The game has a crowd of its
// own in every offline match: a murmur, louder at chances, cheers at goals, match point, overtime and the end. The
// core's "crowd" command says how loud it is in the next matches; nothing is played by us.
//
//   core -> plugin  "crowd"  { match, volume }   volume: percent of the loudest the game's own slider gives (0 .. 200);
//                                                missing or below 0: as the player set it in Rocket League
//
// The volume is only told to the running game: what the player has saved in Rocket League's settings is never written,
// and it counts again as soon as the match is left or BoostHub is gone. A goal lifts the crowd by 13 to 18 dB on its
// own (measured 2026-12-28), so at a goal and at the end of a match ours is never louder than the game's own slider can
// make it: only the murmur may be. Every change is faded. Pure rules here, for the self test; the rest is crowd_game.cpp.
#pragma once

#include <algorithm>
#include <cstdint>

#include "json.h"

namespace rlcc {
namespace crowd {

constexpr float kMax = 2.f;          // the murmur: 6 dB over the game's own loudest
constexpr float kLoudMax = 1.f;      // goals and the end: the game's own loudest
constexpr int64_t kLoudMs = 9000;    // a goal's cheer
constexpr float kPerSecond = 0.75f;  // the fade: from silent to the game's own loudest in 1.3 s
constexpr float kDuckPerSecond = 12.f;  // out of the way of a cheer: at once, but without a click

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

/** how loud it has to be now; `own`: what the player set in Rocket League */
inline float target(const Want& w, float own, bool loud) {
	if (!w.on) return own;
	return loud ? std::min(w.volume, kLoudMax) : w.volume;
}

/** the next step of the fade after `ms` */
inline float fade(float now, float to, bool loud, int64_t ms) {
	const float per = loud && to < now ? kDuckPerSecond : kPerSecond;
	const float d = per * static_cast<float>(std::max<int64_t>(0, std::min<int64_t>(ms, 200))) / 1000.f;
	return to > now ? std::min(to, now + d) : std::max(to, now - d);
}

}  // namespace crowd
}  // namespace rlcc
