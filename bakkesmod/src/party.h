// Who queued together (the core's "party" command): Rocket League's own party emblem beside their names on the scoreboard,
// as online. The pure part: which player belongs to which party. party_game.cpp puts it on the players.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "json.h"

namespace rlcc {
namespace party {

struct Group {
	int team = 0;
	bool you = false;     // "@you": the player at this PC
	bool people = false;  // "@people": every person on this team (played with friends)
	std::vector<std::string> names;  // as keyOf makes them
};
/** the command: { match, groups: [{ team, names }] }; at most four parties with six names each */
std::vector<Group> parse(const Json& cmd);

/** a name as it is compared: letters and digits, small; letters of other alphabets stay as they are */
std::string keyOf(const std::string& name);

struct Player {
	std::string name;
	int team = 0;
	bool bot = false, you = false;
};
/** the party of every player, by its place in the list of groups; -1: none. Somebody alone in a party has none */
std::vector<int> assign(const std::vector<Group>& groups, const std::vector<Player>& players);

/** the id a party gets (an account nobody has): the same for its players, another one for every other party */
std::string idOf(int match, int group);

}  // namespace party
}  // namespace rlcc
