// The crowd in the hub's matches (crowd.h), the game's side: the "crowd" command and, on the game thread from tick(),
// the volume of Rocket League's own crowd.
//
// Rocket League's parts used (found by name, uobj.h; read and measured in the game on 2026-12-28):
//   SoundSettingsManager_TA.SetCrowdVolume(float NewValue)   how loud the crowd is from now on; saves nothing
//   SoundSettingsManager_TA.SoundSave -> SoundSettingsSave_TA.CrowdVolume   what the player set, only read
#include "plugin.h"
#include "crowd.h"
#include "util.h"

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr const char* kManager = "SoundSettingsManager_TA";
constexpr int64_t kForgetAfterMs = 5 * 60 * 1000;  // no match for this long: the want goes (it was for the hub's)
constexpr int64_t kStepMs = 50;                    // a step of the fade
constexpr int64_t kAgainMs = 2000;                 // told again this often (the player may open the sound settings), and
                                                   // how often the manager is sought and BoostHub looked for
constexpr int kSeekMax = 5;
}  // namespace

void RLCareerCore::handleCrowd(const Json& c) {
	crowd_ = crowd::parse(c);
	crowdGoneSince_ = nowMs();
	logLine(crowd_.on ? "crowd: " + std::to_string(static_cast<int>(crowd_.volume * 100.f + 0.5f)) + " % for match " + std::to_string(crowd_.match) : "crowd: as in Rocket League's settings");
}

/** the game's one sound manager: sought at most a few times (a walk through all objects), kept as long as it is one */
bool RLCareerCore::crowdManager(ServerWrapper sw, int64_t now) {
	if (crowdManager_ && reflect_->className(crowdManager_) == kManager) return true;
	crowdManager_ = nullptr;
	if (crowdSeeks_ >= kSeekMax || now - crowdSeekAt_ < kAgainMs) return false;
	ArrayWrapper<PriWrapper> pris = sw.GetPRIs();
	if (pris.Count() < 1 || pris.Get(0).IsNull()) return false;  // (not counted: nobody is in the match yet)
	crowdSeekAt_ = now;
	crowdSeeks_++;
	const uobj::ObjectList list = uobj::findObjectList(reinterpret_cast<void*>(sw.memory_address), reinterpret_cast<void*>(pris.Get(0).memory_address));
	if (list.data)
		for (void* o : reflect_->allOf(list, kManager))
			if (reflect_->name(o).rfind("Default__", 0) != 0) crowdManager_ = o;
	if (!crowdManager_ && crowdSeeks_ == kSeekMax) logLine("crowd: this Rocket League gives no way to its volume, it stays as it is");
	else if (crowdManager_) logLine("crowd: the game's volume found in " + std::to_string(nowMs() - now) + " ms");
	return crowdManager_ != nullptr;
}

/** what the player set in Rocket League; below 0 when it cannot be read (then nothing is changed: it could not be put back) */
float RLCareerCore::crowdOwn() {
	void* save = reflect_->object(crowdManager_, "SoundSave");
	const int off = save ? reflect_->property(save, "CrowdVolume") : -1;
	float own = -1.f;
	if (off < 0 || !uobj::get(save, static_cast<size_t>(off), &own) || !(own >= 0.f && own <= 1.f)) return -1.f;
	return own;
}

/** back to what the player set, at once: the match is left or the plugin goes */
void RLCareerCore::crowdGiveBack() {
	if (!crowdSet_) return;
	crowdSet_ = false;
	if (!reflect_ || !crowdManager_ || reflect_->className(crowdManager_) != kManager) return;
	float own = crowdOwn();
	if (own < 0.f) own = crowdOwn_;
	if (reflect_->call(crowdManager_, "SetCrowdVolume", &own, sizeof own)) logLine("crowd: as in Rocket League's settings again");
}

void RLCareerCore::crowdTick(int64_t now) {
	if (!crowd_.on && !crowdSet_) return;
	ServerWrapper sw = where_ == Where::Offline && !gameWrapper->IsInOnlineGame() ? gameWrapper->GetGameEventAsServer() : ServerWrapper(0);
	if (sw.IsNull()) {
		crowdGiveBack();
		crowdSeeks_ = 0;
		crowdScore_ = -1;
		if (crowdGoneSince_ == 0) crowdGoneSince_ = now;
		if (now - crowdGoneSince_ > kForgetAfterMs) crowd_ = crowd::Want{};
		return;
	}
	crowdGoneSince_ = 0;
	const int64_t past = now - crowdAt_;
	if (past < kStepMs || !uobjReady()) return;
	crowdAt_ = now;
	if (!crowdManager(sw, now)) return;
	const float own = crowdOwn();
	if (own < 0.f) return crowdGiveBack();
	crowdOwn_ = own;
	if (crowd_.on && now - crowdAskedAt_ >= kAgainMs) {
		crowdAskedAt_ = now;
		if (hubGone()) crowd_ = crowd::Want{}, logLine("crowd: BoostHub is closed");
	}

	// a cheer: ours makes room before it is there
	int score[2] = {0, 0};
	if (readScores(sw, score)) {
		const int sum = score[0] + score[1];
		if (crowdScore_ >= 0 && sum > crowdScore_) crowdLoudUntil_ = now + crowd::kLoudMs;
		crowdScore_ = sum;
	}
	const bool loud = now < crowdLoudUntil_ || sw.GetbMatchEnded() != 0;

	if (!crowdSet_) crowdNow_ = own;
	float v = crowd::fade(crowdNow_, crowd::target(crowd_, own, loud), loud, past);
	if (crowdSet_ && v == crowdNow_ && now - crowdToldAt_ < kAgainMs) return;
	if (!reflect_->call(crowdManager_, "SetCrowdVolume", &v, sizeof v)) return;
	if (!crowdSet_) logLine("crowd: from " + std::to_string(static_cast<int>(own * 100.f + 0.5f)) + " % for this match");
	crowdNow_ = v;
	crowdToldAt_ = now;
	crowdSet_ = true;
	if (!crowd_.on && v == own) crowdSet_ = false, logLine("crowd: as in Rocket League's settings again");
}

}  // namespace rlcc
