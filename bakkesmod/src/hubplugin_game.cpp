// RL Career Hub's plugin once more (game thread): it keeps every picture it has loaded (the scoreboard's photos, the
// banners of the goal replay) by the player's name until Rocket League closes. In ranked everybody has a profile
// picture, in a club's match their face: whoever was seen with one kept it in the other (seen 2026-12-26). Its pictures
// go only with the plugin itself, so the core asks for "hub-pictures" before a match in which somebody needs another
// one than last time, and the plugin is loaded anew.
//
// Loaded anew it starts with its settings at their defaults, not with the player's (checked: rlcareer_scorebug,
// rlcareer_match_card, rlcareer_titles ... went back). So every rlcareer_ setting of BakkesMod's config.cfg is read
// before, and put back once it is there again.
#include "plugin.h"
#include "util.h"

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr const char* kPhotos = "rlcareer_photos";  // its pictures on the scoreboard (on/off)
constexpr const char* kReplayPhoto = "rlcareer_replay_photo";  // the scorer's in the goal replay
constexpr const char* kProbe = kPhotos;             // there while the plugin is loaded
constexpr int64_t kBackMs = 400, kGiveUpMs = 8000;
}  // namespace

void RLCareerCore::handleHubPictures() {
	if (hubAgainAt_) return;  // on its way already
	if (cvarManager->getCvar(kProbe).IsNull()) return logLine("hub pictures: RL Career Hub's plugin is not loaded");
	const auto config = readText(gameWrapper->GetBakkesModPath() / L"cfg" / L"config.cfg");
	hubSettings_.clear();
	for (const std::string& name : settingNames(config ? *config : std::string(), "rlcareer_")) {
		CVarWrapper c = cvarManager->getCvar(name);
		if (!c.IsNull()) hubSettings_.emplace_back(name, c.getStringValue());
	}
	if (hubSettings_.empty()) return logLine("hub pictures: its settings could not be read, left as it is");
	hubAgainAt_ = nowMs();
	cvarManager->executeCommand("plugin reload rlcareermode", false);
}

/** the settings go back as soon as the plugin has made them again */
void RLCareerCore::hubPicturesTick(int64_t now) {
	if (!hubAgainAt_ || now - hubAgainAt_ < kBackMs) return;
	if (cvarManager->getCvar(kProbe).IsNull()) {
		if (now - hubAgainAt_ > kGiveUpMs) hubAgainAt_ = 0, logLine("hub pictures: RL Career Hub's plugin did not come back");
		return;
	}
	int put = 0;
	for (const auto& s : hubSettings_) {
		CVarWrapper c = cvarManager->getCvar(s.first);
		if (!c.IsNull() && c.getStringValue() != s.second) c.setValue(s.second), put++;
	}
	logLine("hub pictures: RL Career Hub's plugin loaded anew, " + std::to_string(put) + " of " + std::to_string(hubSettings_.size()) + " settings put back");
	hubAgainAt_ = 0;
	hubSettings_.clear();
}

// ------------------------------------------------------------------ BoostHub is gone: its orders too (owner.h)

bool RLCareerCore::hubOrders() const {
	return gm_.on || !careerName_.empty() || !careerAvatar_.empty() || !clanNames_.empty() || !qc_.token.empty() || board_.on || hubLineOff_ || tnOn_ || bnOn_ ||
	       !boardNames_.empty() || !tfxWear_.empty() || ml_.seconds > 0 || funJumps_ || ff_.any() || kh_.on || khHolding_ || matchLook_ || !crewLooks_[0].empty() ||
	       !crewLooks_[1].empty() || nm_.stage != nextmatch::Stage::Off || casterOn_ || igWant_ || igMatch_ || crowd_.on;
}

/** two signs, so a file that could not be written never makes a running BoostHub look gone */
bool RLCareerCore::hubGone() {
	{
		std::lock_guard<std::recursive_mutex> lk(mx_);
		if (!hubOrders() && freeLook_.empty()) return false;
	}
	if (hubPid_ && processRuns(hubPid_, hubPidAt_)) return false;
	return !hubFileAlive();
}

void RLCareerCore::matchOwner() {
	owner::Seen s;
	const Where w = where();
	s.match = w == Where::Offline || w == Where::Online;
	if (s.match) {
		ServerWrapper sw = w == Where::Offline ? gameWrapper->GetGameEventAsServer() : gameWrapper->GetOnlineGame();
		if (!sw.IsNull()) s.server = static_cast<uintptr_t>(sw.memory_address);
		s.coop = coopOn() || coopDone(sw);
	}
	s.armed = bdActive_ && bdMarked_ && !bdSawMatch_;
	s.now = nowMs();
	const owner::Give g = owner_.look(s, [this] { return hubGone(); });
	if (g != owner::Give::Nothing) giveBack(g);
}

void RLCareerCore::giveBack(owner::Give what) {
	const Json off = Json::object();
	bool menu, orders;
	{
		std::lock_guard<std::recursive_mutex> lk(mx_);
		orders = hubOrders();
		menu = gm_.on || !careerName_.empty() || !careerAvatar_.empty() || !clanNames_.empty() || !qc_.token.empty();
		careerName_.clear();  // (before the menu's "off", which puts the name on once more)
	}
	if (orders) {
		logLine(what == owner::Give::All ? "BoostHub is closed and this match is not its: names, scoreboard, menu and all the rest are the game's again"
		                                 : "BoostHub is closed: what it had ordered for its matches goes");
		if (menu) handleGameMenu(off);  // the pause and end menu, the clan tags, your picture, the quick chat
		endBoard("BoostHub is closed");
		hubLineOff_ = false;  // RL Career Hub's score line: boardTick gives it back now
		if (tnOn_) handleTeamNames(off);
		if (bnOn_) handleBotNames(off);
		if (!boardNames_.empty()) handleBoardNames(off);
		if (!tfxWear_.empty()) handleTitleFx(off);
		ml_ = matchlen::Want{};
		funJumps_ = false;
		rumble_.stop();
		crowd_ = crowd::Want{};  // crowdTick gives the player's volume back
		clearForfeit("BoostHub is closed");
		clearKickoffHold("BoostHub is closed");
		matchLook_.reset();
		if (!crewLooks_[0].empty()) handleCrewLook(off);
		if (!crewLooks_[1].empty()) {
			Json friends = Json::object();
			friends.set("from", "friends");
			handleCrewLook(friends);
		}
		if (nm_.stage != nextmatch::Stage::Off) handleNextMatch(off);
		if (casterOn_) handleCaster(off);
		if (igWant_ || igMatch_) {  // only after a crash: a BoostHub that closes says so itself
			Json ig = Json::object();
			ig.set("on", false);
			ig.set("match", false);
			handleIngame(ig);
		}
	}
	if (what == owner::Give::All && !freeLook_.empty()) {
		freeLook(off);
		logLine("BoostHub is closed: your own car in free play too");
	}
}

// ------------------------------------------------------------------ its pictures on a guest's scoreboard (photos.h)

/** the user's own choice: no profile pictures in any match (the core's ranked setting "pictures") */
void RLCareerCore::handleProfilePictures(const Json& c) {
	const bool off = !c["on"].asBool(true);
	if (off != picturesOff_) logLine(off ? "profile pictures: off, as the player wants it" : "profile pictures: on");
	picturesOff_ = off, picturesRead_ = true;
	// kept for the next Rocket League: a friend's match may start before the core has said anything
	const fs::path file = box_.dir() / L"pictures-off.txt";
	if (off) writeTextAtomic(file, "1");
	else removeFile(file);
}

void RLCareerCore::hubPhotosTick(int64_t now) {
	if (hubAgainAt_) return;  // it is being loaded anew: its settings come back first
	if (!picturesRead_) picturesRead_ = true, picturesOff_ = readText(box_.dir() / L"pictures-off.txt").has_value();
	const auto one = [&](photos::Switch& sw, const char* name, const wchar_t* file, bool hide) {
		CVarWrapper cv = cvarManager->getCvar(name);
		if (cv.IsNull()) return;
		const fs::path keep = box_.dir() / file;
		if (!sw.begun()) sw.begin(readText(keep), now);
		const photos::Step s = sw.look(hide, cv.getStringValue(), now);
		if (s.keep) writeTextAtomic(keep, *s.keep);
		if (s.set) {
			cv.setValue(*s.set);
			logLine(std::string(name) + (*s.set != "0" ? ": as it was (" + *s.set + ")" : picturesOff_ ? ": off" : ": off in a friend's match, RL Career Hub's plugin draws them on the names there"));
		}
		if (s.forget) removeFile(keep);
	};
	// (coopGuestServer_ stays until the match is left: the scoreboard after the end counts too)
	one(hubPhotos_, kPhotos, L"photos-was.txt", picturesOff_ || coopGuestServer_ != 0);
	one(hubReplayPhoto_, kReplayPhoto, L"replay-photo-was.txt", picturesOff_);
}

void RLCareerCore::hubPhotosLeave() {
	if (hubAgainAt_) return;  // (the file is there: the next start puts it back)
	const auto one = [&](const photos::Switch& sw, const char* name) {
		CVarWrapper cv = cvarManager->getCvar(name);
		if (cv.IsNull()) return;
		if (const auto was = sw.leave(cv.getStringValue())) cv.setValue(*was);
	};
	one(hubPhotos_, kPhotos);
	one(hubReplayPhoto_, kReplayPhoto);
}

}  // namespace rlcc
