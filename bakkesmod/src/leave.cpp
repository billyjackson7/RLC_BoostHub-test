#include "leave.h"

#include <algorithm>

namespace rlcc {
namespace leave {

Want parse(const Json& c) {
	Want w;
	w.on = c["on"].asBool(false);
	w.match = c["match"].asInt(-1);
	const std::string said = c["said"].str("");
	if (!said.empty() && said.size() <= 60) w.said = said;
	return w;
}

std::vector<Go> plan(const std::vector<Bot>& bots, int winner, const std::function<double()>& roll) {
	std::vector<Go> out;
	if (winner != 0 && winner != 1) return out;
	for (const Bot& b : bots) {
		const double who = roll(), when = roll();
		if (b.team != winner) {
			// lost: most are gone before the ball is out of the net, the others do not wait for the podium either
			const bool now = who < 0.75;
			out.push_back({b.id, b.name, static_cast<int64_t>(now ? 350 + when * 2200 : 3200 + when * 4300), false});
		} else if (who < 0.55) {
			// won: the podium first. Some stay until everybody is gone
			out.push_back({b.id, b.name, static_cast<int64_t>(13000 + when * 9000), true});
		}
	}
	std::sort(out.begin(), out.end(), [](const Go& a, const Go& b) { return a.won != b.won ? !a.won : a.at < b.at; });
	return out;
}

int decided(bool ended, bool overtime, int blue, int orange) {
	if (blue < 0 || orange < 0 || blue == orange) return -1;
	return ended || overtime ? (blue > orange ? 0 : 1) : -1;
}

}  // namespace leave
}  // namespace rlcc
