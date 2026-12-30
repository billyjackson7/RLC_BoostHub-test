// An item of the shop or the garage in motion: what stands on the car is seen there anyway, but a goal explosion, a
// boost, a trail, an engine and an anthem do nothing on a car that stands still. The parts without the game
// (itemshow_game.cpp does it in the arena, the self test checks these).
//
// The menu sends it over the picture's own line (ingame_game.cpp):
//   { "t": "item", "what": "goal" | "boost" | "trail" | "engine" | "anthem" | "", "id": 1903 }
// It goes on, again and again, until another one or "" comes. id: Rocket League's product, "what" waits until the
// player's car has really got it (the look comes on another way, and the game loads its parts a moment later).
#pragma once

#include <cstdint>
#include <string>

#include "scene.h"

namespace rlcc {
namespace itemshow {

enum class What { None, Goal, Boost, Trail, Engine, Anthem };
What what(const std::string& s);

struct Order {
	What what = What::None;
	int id = 0;
	bool operator==(const Order& o) const { return what == o.what && id == o.id; }
};

/** one round of each, in milliseconds */
int roundMs(What w);
/** what is due in this moment of the show */
struct Now {
	int round = 0;             // which one it is, from 0
	int sinceMs = 0;           // this round runs since
	bool boost = false;
	float throttle = 0;
	float bench = 0;           // the wheels turn this fast while the car stands
	bool run = false;          // the car drives (move) instead of standing
	scene::Move move;
	float dip = 0;             // the blink in which the car goes back to its start
};
/** `ms` since the item was there */
Now at(What w, int64_t ms);

constexpr float kRunFrom = -1500.f, kRunSpeed = 2300.f;  // the trail shows from 2200 on
constexpr int kRunMs = 2900;
constexpr float kBenchSpeed = 1900.f;

}  // namespace itemshow
}  // namespace rlcc
