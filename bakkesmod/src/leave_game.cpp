// The bots leave a decided match (leave.h), the game's side: their cars go, one after the other, and the chat says it.
// Their line on the scoreboard stays: the result, the match report and the hub count every player as before. Only where
// this Rocket League is the server (the hub's offline matches and the lobby of a co-op match), and never a person.
#include "plugin.h"
#include "util.h"

#include <random>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr int64_t kForgetMs = 10 * 60 * 1000;  // no match for this long: the wish goes (it was for the hub's)
}  // namespace

void RLCareerCore::handleLeave(const Json& c) {
	leave_ = leave::parse(c);
	leaveGo_.clear();
	leaveServer_ = 0;
	leaveSeen_ = nowMs();
	if (leave_.on) logLine("leave: the bots go once match " + std::to_string(leave_.match) + " is decided");
}

void RLCareerCore::leaveTick(int64_t now) {
	if (!leave_.on) return;
	ServerWrapper sw = where_ == Where::Offline && !gameWrapper->IsInOnlineGame() ? gameWrapper->GetGameEventAsServer() : ServerWrapper(0);
	if (sw.IsNull()) {
		leaveGo_.clear();
		leaveServer_ = 0;
		if (now - leaveSeen_ > kForgetMs) leave_ = leave::Want{};
		return;
	}
	leaveSeen_ = now;
	const uintptr_t addr = static_cast<uintptr_t>(sw.memory_address);
	int score[2] = {-1, -1};
	readScores(sw, score);
	const int won = leave::decided(sw.GetbMatchEnded() != 0, sw.GetbOverTime() != 0, score[0], score[1]);
	if (won < 0) {
		if (addr != leaveServer_) leaveGo_.clear();
		leaveServer_ = 0;  // the next decision counts again (the lobby plays on)
		return;
	}
	ArrayWrapper<PriWrapper> pris = sw.GetPRIs();
	if (leaveServer_ != addr) {
		leaveServer_ = addr;
		leaveAt_ = now;
		leaveEnd_ = 0;
		std::vector<leave::Bot> bots;
		for (int i = 0; i < pris.Count(); i++) {
			PriWrapper p = pris.Get(i);
			if (p.IsNull() || !p.GetbBot() || p.IsSpectator() || p.IsLocalPlayerPRI()) continue;
			const int team = p.GetTeamNum();
			if (team != 0 && team != 1) continue;
			UnrealStringWrapper n = p.GetPlayerName();
			bots.push_back({static_cast<uint64_t>(p.memory_address), n.IsNull() ? "" : toUtf8(n.ToWideString()), team});
		}
		static std::mt19937 dice{std::random_device{}()};
		leaveGo_ = leave::plan(bots, won, [] { return std::uniform_real_distribution<double>(0.0, 1.0)(dice); });
		logLine("leave: decided " + std::to_string(score[0]) + ":" + std::to_string(score[1]) + ", " + std::to_string(leaveGo_.size()) + " of " + std::to_string(bots.size()) + " bots go");
	}
	if (!leaveEnd_ && sw.GetbMatchEnded()) leaveEnd_ = now;
	const auto due = [&](const leave::Go& g) { return g.won ? leaveEnd_ && now - leaveEnd_ >= g.at : now - leaveAt_ >= g.at; };
	while (!leaveGo_.empty() && due(leaveGo_.front())) {
		const leave::Go g = leaveGo_.front();
		leaveGo_.erase(leaveGo_.begin());
		for (int i = 0; i < pris.Count(); i++) {
			PriWrapper p = pris.Get(i);
			if (p.IsNull() || static_cast<uint64_t>(p.memory_address) != g.id || !p.GetbBot()) continue;
			CarWrapper car = p.GetCar();
			if (!car.IsNull()) car.Destroy();
			gameWrapper->LogToChatbox(leave_.said, g.name);
			break;
		}
	}
}

}  // namespace rlcc
