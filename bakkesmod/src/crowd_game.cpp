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
constexpr int64_t kForgetAfterMs = 5 * 60 * 1000;  // no match for this long: the want goes (it was for the hub's)
constexpr int64_t kAgainMs = 2000;                 // told again this often: the player may open the sound settings
constexpr int kSeekMax = 5;                        // looks for the manager, one every kAgainMs
}  // namespace

void RLCareerCore::handleCrowd(const Json& c) {
	crowd_ = crowd::parse(c);
	crowdAt_ = 0;
	crowdGoneSince_ = nowMs();
	logLine(crowd_.on ? "crowd: " + std::to_string(static_cast<int>(crowd_.volume * 100.f + 0.5f)) + " % for match " + std::to_string(crowd_.match) : "crowd: as in Rocket League's settings");
}

/** the game's one sound manager: sought once (a walk through all objects, before the kickoff), kept as long as it is one */
void* RLCareerCore::crowdManager(ServerWrapper sw) {
	if (crowdManager_ && reflect_->className(crowdManager_) == "SoundSettingsManager_TA") return crowdManager_;
	crowdManager_ = nullptr;
	if (sw.IsNull() || crowdSeeks_ >= kSeekMax) return nullptr;
	ArrayWrapper<PriWrapper> pris = sw.GetPRIs();
	if (pris.Count() < 1 || pris.Get(0).IsNull()) return nullptr;  // (not counted: nobody is in the match yet)
	crowdSeeks_++;
	const uobj::ObjectList list = uobj::findObjectList(reinterpret_cast<void*>(sw.memory_address), reinterpret_cast<void*>(pris.Get(0).memory_address));
	if (list.data)
		for (void* o : reflect_->allOf(list, "SoundSettingsManager_TA"))
			if (reflect_->name(o).rfind("Default__", 0) != 0) crowdManager_ = o;
	if (!crowdManager_ && crowdSeeks_ == kSeekMax) logLine("crowd: this Rocket League gives no way to its volume, it stays as it is");
	return crowdManager_;
}

/** back to what the player set in Rocket League */
void RLCareerCore::crowdGiveBack() {
	if (!crowdSet_) return;
	crowdSet_ = false;
	if (!reflect_ || !crowdManager_ || reflect_->className(crowdManager_) != "SoundSettingsManager_TA") return;
	void* save = reflect_->object(crowdManager_, "SoundSave");
	const int off = save ? reflect_->property(save, "CrowdVolume") : -1;
	float own = 0.f;
	if (off < 0 || !uobj::get(save, static_cast<size_t>(off), &own)) {
		uint8_t none[4] = {};
		reflect_->call(crowdManager_, "ApplySoundSettings", none, 0);  // the game's own way, for all of its volumes
		return;
	}
	reflect_->call(crowdManager_, "SetCrowdVolume", &own, sizeof own);
	logLine("crowd: as in Rocket League's settings again");
}

void RLCareerCore::crowdTick(int64_t now) {
	if (!crowd_.on && !crowdSet_) return;
	ServerWrapper sw = crowd_.on && where_ == Where::Offline && !gameWrapper->IsInOnlineGame() ? gameWrapper->GetGameEventAsServer() : ServerWrapper(0);
	if (sw.IsNull()) {
		crowdGiveBack();
		crowdAt_ = 0;
		crowdSeeks_ = 0;
		if (crowdGoneSince_ == 0) crowdGoneSince_ = now;
		if (now - crowdGoneSince_ > kForgetAfterMs) crowd_ = crowd::Want{};
		return;
	}
	crowdGoneSince_ = 0;
	if (now - crowdAt_ < kAgainMs || !uobjReady()) return;
	crowdAt_ = now;
	void* manager = crowdManager(sw);
	if (!manager) return;
	float v = crowd_.volume;
	if (!reflect_->call(manager, "SetCrowdVolume", &v, sizeof v)) return;
	if (!crowdSet_) logLine("crowd: set for this match");
	crowdSet_ = true;
}

}  // namespace rlcc
