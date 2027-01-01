#include "party.h"

#include <algorithm>
#include <cstdio>

namespace rlcc {
namespace party {

std::string keyOf(const std::string& name) {
	std::string out;
	for (char c : name) {
		const unsigned char u = static_cast<unsigned char>(c);
		if (u >= 0x80 || (u >= '0' && u <= '9') || (u >= 'a' && u <= 'z')) out += c;
		else if (u >= 'A' && u <= 'Z') out += static_cast<char>(u + 32);
	}
	return out;
}

std::vector<Group> parse(const Json& c) {
	std::vector<Group> out;
	const Json& list = c["groups"];
	for (size_t i = 0; i < list.size() && out.size() < 4; i++) {
		Group g;
		g.team = list[i]["team"].asInt(-1);
		if (g.team != 0 && g.team != 1) continue;
		const Json& names = list[i]["names"];
		for (size_t k = 0; k < names.size() && g.names.size() < 12; k++) {
			const std::string n = names[k].str("");
			if (n == "@you") g.you = true;
			else if (n == "@people") g.people = true;
			else if (const std::string key = keyOf(n); !key.empty()) g.names.push_back(key);
		}
		out.push_back(g);
	}
	return out;
}

std::vector<int> assign(const std::vector<Group>& groups, const std::vector<Player>& players) {
	std::vector<int> out(players.size(), -1);
	std::vector<int> count(groups.size(), 0);
	for (size_t i = 0; i < players.size(); i++) {
		const Player& p = players[i];
		for (size_t g = 0; g < groups.size(); g++) {
			const Group& x = groups[g];
			if (x.team != p.team) continue;
			const bool in = (p.you && x.you) || (!p.bot && x.people) || (p.bot && std::find(x.names.begin(), x.names.end(), keyOf(p.name)) != x.names.end());
			if (!in) continue;
			out[i] = static_cast<int>(g);
			count[g]++;
			break;
		}
	}
	for (int& g : out)
		if (g >= 0 && count[static_cast<size_t>(g)] < 2) g = -1;
	return out;
}

std::string idOf(int match, int group) {
	char b[40];
	std::snprintf(b, sizeof b, "b0057%011x%016x", static_cast<unsigned>(match), static_cast<unsigned>(group + 1));
	return b;
}

}  // namespace party
}  // namespace rlcc
