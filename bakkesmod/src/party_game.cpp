// The party emblem (party.h), the game's side: players who queued together get the same party leader, an account nobody
// has, and Rocket League draws its emblem beside their names. Only where this Rocket League is the server (the hub's
// offline matches and the lobby of a co-op match; the friends' games hear it from there), never online.
#include "plugin.h"
#include "util.h"

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr int64_t kLookMs = 1000;
constexpr int64_t kForgetMs = 10 * 60 * 1000;  // no match for this long: the wish goes
constexpr int kMaxTries = 30;                   // a player whose party does not stay is left alone
}  // namespace

void RLCareerCore::handleParty(const Json& c) {
	party_ = party::parse(c);
	partyMatch_ = c["match"].asInt(0);
	partyTries_.clear();
	partyAt_ = 0;
	partySeen_ = nowMs();
	if (!party_.empty()) logLine("party: " + std::to_string(party_.size()) + " in match " + std::to_string(partyMatch_));
}

void RLCareerCore::partyTick(int64_t now) {
	if (party_.empty() || now - partyAt_ < kLookMs) return;
	partyAt_ = now;
	ServerWrapper sw = where_ == Where::Offline && !gameWrapper->IsInOnlineGame() ? gameWrapper->GetGameEventAsServer() : ServerWrapper(0);
	if (sw.IsNull()) {
		partyTries_.clear();
		if (now - partySeen_ > kForgetMs) party_.clear();
		return;
	}
	partySeen_ = now;
	ArrayWrapper<PriWrapper> pris = sw.GetPRIs();
	std::vector<party::Player> players;
	std::vector<int> at;
	for (int i = 0; i < pris.Count(); i++) {
		PriWrapper p = pris.Get(i);
		if (p.IsNull() || p.IsSpectator()) continue;
		UnrealStringWrapper n = p.GetPlayerName();
		players.push_back({n.IsNull() ? "" : toUtf8(n.ToWideString()), p.GetTeamNum(), p.GetbBot() != 0, p.IsLocalPlayerPRI()});
		at.push_back(i);
	}
	const std::vector<int> in = party::assign(party_, players);
	for (size_t k = 0; k < in.size(); k++) {
		if (in[k] < 0) continue;
		PriWrapper p = pris.Get(at[k]);
		const std::string id = party::idOf(partyMatch_, in[k]);
		if (p.GetPartyLeaderID().GetEpicAccountID() == id) continue;
		int& tries = partyTries_[static_cast<uint64_t>(p.memory_address)];
		if (tries >= kMaxTries) continue;
		if (++tries == kMaxTries) logLine("party: " + players[k].name + " does not keep it");
		p.SetPartyLeader(UniqueIDWrapper::FromEpicAccountID(id, 0, OnlinePlatform_Epic, 0));
		// (not UpdatePartyStatus: that one asks the online service, and takes the party away again)
		p.OnPartyLeaderChanged();
	}
}

}  // namespace rlcc
