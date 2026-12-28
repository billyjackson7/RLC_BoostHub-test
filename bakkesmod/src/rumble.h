// The power-ups of Rumble (ranked's extra mode, issue 130): which one every car holds, for the bots.
//
// RLBot tells a bot when it has a power-up, but not which one: the field is in its protocol, and RLBotServer 1.0.0 leaves
// it empty (seen 2026-12-28). So each bot's relay (core/plugins/bot-tuning/relay/items.py) asks for it, and the plugin
// writes it down:
//
//   relay -> plugin  "rumble-items"  {}          the relay's match has power-ups: from now on, for this one match
//   plugin -> relay  rumble.json     { v, at, cars: [{ name, team, x, y, kind, own, used }] }
//       kind   the class of what the car holds ("SpecialPickup_BallFreeze_TA"), "" for nothing: a class has the same name
//              in every language of the game, the power-up's shown name has not
//       own    the name of the object it was made from, where one class serves two power-ups
//       used   it is at work already (spikes, the power hitter: they last some seconds): nothing left to press
//       x, y   where the car was then: two bots of one name are told apart by it
//
// Only a relay in a Rumble match of BoostHub asks. The plugin looks at the cars of that one match and of no other: with the
// next arena, a match that is left or BoostHub gone it stops by itself, and until somebody asks it does nothing at all.
// Written only when a car got or lost one, by the mailbox's own thread. Only read from the game, nothing is changed.
// Pure rules here, for the self test; the rest is rumble_game.cpp.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "json.h"

namespace rlcc {
namespace rumble {

constexpr int64_t kLookMs = 100;           // how often the cars are looked at
constexpr int64_t kForgetMs = 20 * 1000;   // asked, and no match came: nobody waits for it any more
constexpr int kCars = 8;

struct Car {
	std::string name;
	int team = 0;
	float x = 0.f, y = 0.f;
	std::string kind, own;
	bool used = false;
};

/** the one match it is on for (its game event's address, 0: none now) */
struct Watch {
	bool on = false;
	uintptr_t match = 0;     // the match that asked, 0: not seen yet
	int64_t askedAt = 0;

	void ask(int64_t now) { on = true, match = 0, askedAt = now; }
	void stop() { on = false, match = 0; }
	/** is this match to be looked at now? Anything else than the one that asked ends it */
	bool in(uintptr_t now_, int64_t now) {
		if (!on) return false;
		if (match == 0) {
			if (now_ != 0) match = now_;
			else if (now - askedAt > kForgetMs) stop();
			return match != 0;
		}
		if (now_ != match) stop();
		return on;
	}
};

/** what decides whether the file is written anew: who holds what, not where they are */
inline std::string held(const std::vector<Car>& cars) {
	std::string s;
	for (const Car& c : cars) s += std::to_string(c.team) + c.name + '\n' + c.kind + '\n' + c.own + (c.used ? "\n1\n" : "\n0\n");
	return s;
}

inline Json toJson(const std::vector<Car>& cars, int64_t at) {
	Json list = Json::array();
	for (const Car& c : cars) {
		Json j = Json::object();
		j.set("name", c.name), j.set("team", c.team);
		j.set("x", static_cast<int>(c.x)), j.set("y", static_cast<int>(c.y));
		j.set("kind", c.kind), j.set("own", c.own), j.set("used", c.used);
		list.push(j);
	}
	Json out = Json::object();
	out.set("v", 1), out.set("at", static_cast<double>(at)), out.set("cars", list);
	return out;
}

}  // namespace rumble
}  // namespace rlcc
