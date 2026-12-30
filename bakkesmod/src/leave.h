// Nobody stays for long once a ranked match is decided: the bots leave one after the other, as people do online (the
// core's "insta-leave" command). Whoever lost is gone in a moment, whoever won looks at the podium first. The pure rules:
// who goes, and when. leave_game.cpp takes the cars away.
#pragma once

#include <cstdint>
#include <functional>
#include <string>
#include <vector>

#include "json.h"

namespace rlcc {
namespace leave {

struct Want {
	bool on = false;
	int match = -1;
	std::string said = "left the match";  // the line in the chat, in the hub's language
};
/** the command: { on, match, said } */
Want parse(const Json& cmd);

struct Bot {
	uint64_t id = 0;
	std::string name;
	int team = 0;
};
struct Go {
	uint64_t id = 0;
	std::string name;
	int64_t at = 0;      // ms after the match was decided
	bool won = false;    // these wait for the podium: ms after the match has ended (a goal's replay may come first)
};
/** who leaves when. winner: 0 or 1; roll: 0 to 1, a new one for every call. In the order of their going */
std::vector<Go> plan(const std::vector<Bot>& bots, int winner, const std::function<double()>& roll);

/** is it decided? The match has ended, or somebody scored in overtime. 0 or 1: who won, -1: not decided */
int decided(bool ended, bool overtime, int blue, int orange);

}  // namespace leave
}  // namespace rlcc
