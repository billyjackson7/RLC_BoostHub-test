// An item in motion behind the menu (itemshow.h), the game's side.
#include "imgui.h"

#include "plugin.h"

#include <cmath>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

void RLCareerCore::itemShow(const Json& c) {
	itemshow::Order o;
	o.what = itemshow::what(c["what"].str(""));
	o.id = c["id"].asInt();
	if (o == show_) return;
	itemShowStop();
	show_ = o;
	showAsked_ = nowMs();
}

/** the asset the player's car brought along for this slot: is it the product that is looked at? */
void* RLCareerCore::showAsset(const char* slot) {
	PriWrapper pri = localPri();
	if (pri.IsNull() || !uobjReady()) return nullptr;
	void* asset = reflect_->object(reinterpret_cast<void*>(pri.memory_address), slot);
	if (!asset) return nullptr;
	uint8_t ret[16] = {};
	void* product = nullptr;
	if (!reflect_->call(asset, "GetProduct", ret, sizeof ret)) return nullptr;
	memcpy(&product, ret, sizeof product);
	if (!product) return nullptr;
	return ProductWrapper(reinterpret_cast<uintptr_t>(product)).GetID() == show_.id ? asset : nullptr;
}

void RLCareerCore::itemShowStop() {
	cueStop(250);
	if (showNow_.run) showCut_ = nowMs();
	show_ = itemshow::Order{};
	showNow_ = itemshow::Now{};
	showAt_ = showWorn_ = 0;
	showRound_ = -1;
}

/** the goal the camera looks at: the ball goes off there as after a goal of the player's, with everything the game does */
void RLCareerCore::showGoal() {
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	if (sw.IsNull()) return;
	BallWrapper ball = sw.GetBall();
	ArrayWrapper<GoalWrapper> goals = sw.GetGoals();
	GoalWrapper best(0);
	float most = -2.f;
	for (int i = 0; i < goals.Count(); i++) {
		GoalWrapper g = goals.Get(i);
		if (g.IsNull()) continue;
		const Vector at = g.GetWorldCenter();
		const float x = at.X - igEye_.x, y = at.Y - igEye_.y, len = std::max(1.f, std::sqrt(x * x + y * y));
		const float dot = (x * igFwd_.x + y * igFwd_.y) / len;
		if (dot > most) most = dot, best = g;
	}
	if (ball.IsNull() || best.IsNull()) return;
	Vector at = best.GetWorldFrontCenter();
	at.Z = 160.f;
	ball.Explode(best, at, localPri());
}

/** every frame of the scene; the order waits for the camera, the car's new parts and the game that loads them */
void RLCareerCore::itemShowTick(int64_t now) {
	using itemshow::What;
	if (show_.what == What::None) return;
	if (!showAt_) {
		if (!igDirector_.still(now, 0)) return;  // the camera is on its way there
		void* asset = nullptr;
		if (show_.what == What::Goal) asset = showAsset("PlayerGoalExplosion");
		else if (show_.what == What::Anthem) asset = showAsset("PlayerMusicStinger");
		else {
			// on the car that stands there, and a moment for the game to load it; a look that never comes does not end it
			const size_t slot = show_.what == What::Boost ? 3 : show_.what == What::Engine ? 13 : 14;
			const std::vector<int32_t>& ids = liveWorn_.ids[0];
			if (!liveWorn_.on || slot >= ids.size() || ids[slot] != show_.id) showWorn_ = 0;
			else if (!showWorn_) showWorn_ = now;
			asset = (showWorn_ && now - showWorn_ > 600) || now - showAsked_ > 5000 ? this : nullptr;
		}
		if (!asset) return;
		showAt_ = now;
	}
	showNow_ = itemshow::at(show_.what, now - showAt_);
	igMoves(600);
	if (showNow_.round == showRound_) return;
	showRound_ = showNow_.round;
	if (show_.what == What::Goal) showGoal();
	if (show_.what == What::Anthem) {
		void* asset = showAsset("PlayerMusicStinger");
		void* cue = asset ? reflect_->object(asset, "GoalScoredStinger") : nullptr;
		if (!cuePlay(cue)) logLine("item show: this anthem makes no sound (" + std::to_string(show_.id) + ")");
	}
}

}  // namespace rlcc
