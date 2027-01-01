// After a ranked match, as Rocket League shows it (idea and pictures: slipz): the season reward level with its wins,
// then the rank with its division, and what happened to it. Pure rules: what the hub sends, and what stands on the screen
// at a moment. ranked_rl.inl draws it.
#pragma once

#include <cstdint>
#include <string>

#include "json.h"

namespace rlcc {
namespace postmatch {

struct Rank {
	std::string name, div, logo;  // "Champion I", "II" ("" without divisions), a picture in data\rlcareercore\board
	uint32_t color = 0xc8ccd4;
};
struct Reward {
	bool on = false;
	Rank level, up;               // the level before the match; the one it reached (reached only)
	std::string next;             // the rank that has to be reached for the next level, "" at the top
	int before = 0, after = 0, of = 10;
	bool reached = false, maxed = false;
};
enum class Move { Same, DivUp, DivDown, Up, Down, Placing, Placed };
struct Progress {
	bool on = false;
	Move move = Move::Same;
	Rank before, after;
	int played = 0, of = 10;      // placement matches
	Reward reward;
};
/** the report's "progress"; anything missing: off. moves: "same", "div-up", "div-down", "up", "down", "placing", "placed" */
Progress parse(const Json& c);

/** what stands there `ms` after it began */
struct View {
	float reward = 0.f, rank = 0.f;  // how much of each is to be seen (they cross over)
	float fill = 0.f;                // the segment this win adds, 0..1
	bool levelUp = false;            // the new reward level stands already
	float flash = 0.f;               // 1 at the moment of a new level or rank, gone after a moment
	bool after = false;              // the new rank / division stands
	float k = 0.f;                   // the way through the change of the rank, 0..1 (1: at rest)
};
View at(const Progress& p, int64_t ms);
/** how long all of it takes until nothing moves any more */
int64_t length(const Progress& p);

/** a motion that goes a little too far and comes back */
float overshoot(float k);

}  // namespace postmatch
}  // namespace rlcc
