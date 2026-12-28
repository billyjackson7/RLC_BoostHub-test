// The power-ups of Rumble (rumble.h), the game's side: the "rumble-items" command and, on the game thread from tick(),
// a look at what every car holds.
#include "plugin.h"
#include "rumble.h"
#include "util.h"

#include "bakkesmod/wrappers/GameObject/RumbleComponent/RumblePickupComponentWrapper.h"
#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

void RLCareerCore::handleRumbleItems(const Json&) {
	if (!rumble_.on) logLine("rumble: the bots ask what every car holds");
	// (five relays ask one after the other: the match stays the one they are in)
	const uintptr_t was = rumble_.on ? rumble_.match : 0;
	rumble_.ask(nowMs());
	rumble_.match = was;
	rumbleHeld_ = "?";  // the file is written anew for whoever has just asked
}

void RLCareerCore::rumbleTick(int64_t now) {
	if (!rumble_.on || now - rumbleAt_ < rumble::kLookMs) return;
	rumbleAt_ = now;
	ServerWrapper sw = where_ == Where::Offline && !gameWrapper->IsInOnlineGame() ? gameWrapper->GetGameEventAsServer() : ServerWrapper(0);
	if (!rumble_.in(sw.IsNull() ? 0 : sw.memory_address, now) || !uobjReady()) return;
	std::vector<rumble::Car> all;
	// somebody may leave, be demolished or be put back after a goal at any time: a car without a player, a name or a
	// power-up is one that holds nothing, or none at all
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	if (cars.IsNull()) return;
	for (int i = 0; i < cars.Count() && i < rumble::kCars; i++) {
		CarWrapper c = cars.Get(i);
		if (c.IsNull()) continue;
		PriWrapper p = c.GetPRI();
		if (p.IsNull()) continue;
		rumble::Car x;
		UnrealStringWrapper n = p.GetPlayerName();
		if (!n.IsNull()) x.name = n.ToString();
		x.team = p.GetTeamNum();
		const Vector at = c.GetLocation();
		x.x = at.X, x.y = at.Y;
		RumblePickupComponentWrapper item = c.GetAttachedPickup();
		if (!item.IsNull()) {
			x.used = item.GetbHasActivated() != 0;
			if (void* o = reinterpret_cast<void*>(item.memory_address)) {
				x.kind = reflect_->className(o);
				if (void* from = reflect_->object(o, "ObjectArchetype")) x.own = reflect_->name(from);
			}
		}
		all.push_back(std::move(x));
	}
	const std::string held = rumble::held(all);
	if (held == rumbleHeld_) return;
	rumbleHeld_ = held;
	box_.writeRumble(rumble::toJson(all, now));  // the mailbox's thread writes, the picture does not wait
}

}  // namespace rlcc
