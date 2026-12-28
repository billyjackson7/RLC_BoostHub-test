// Match binds (game thread). The hub's own plugin (rlcareermode, not ours) puts its career buttons on 8 keys when
// the hub arms it for a career match (D-pad up/down/left/right, keyboard 1..4: "8 keys carry only the career's
// buttons this match") and puts your binds back at full time ("your binds are back on the career's keys").
//
// We watch those 8 keys (every 200 ms, getBindStringForKey). While the hub does not hold them, what is on them is
// yours: remembered (also in binds-user.json, for a plugin loaded while the hub holds them). When the hub takes them
// and the core's setting says
//   "own": the 8 keys get your binds back and the keys you chose carry the career's commands (copied from what the
//          hub put on its D-pad, so the team talk comes along),
//   "off": the 8 keys get your binds back, nothing else,
//   "hub": the keyboard's 1..4 keep the hub's buttons.
// In every mode the D-pad gets your binds back (none when they are not known): it is the controller's quick chat
// (testers), and a career button never goes on it.
// If the hub sets its keys again during the match, ours are put again. After the match (full time, leaving the
// match, or no match within 3 minutes of the hub taking the keys) and when the plugin unloads, every key we changed
// gets back what it had, unless you bound it again yourself meanwhile. binds-active.json keeps that record while a
// match runs, so a crash is repaired at the next start.
//
// All of this only for BoostHub (issue 132): we are loaded in every Rocket League, also in one that RL Career Hub
// opened without BoostHub, and there its keys stay as it sets them. Who armed a match and whether BoostHub runs is
// told by two files of the core, armed.json and hub.json (bindsSign, binds::ours). The hub's plugin arms by itself with
// all 8 keys, whatever we did to them before, so nothing of ours stays behind in its matches.
#include "plugin.h"

#include <windows.h>

#include <algorithm>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr int64_t kNoMatchMs = 180000;  // the hub took its keys but no match came: given back after this

fs::path cfgFile(const Mailbox& b) { return b.dir() / L"binds.json"; }
fs::path userFile(const Mailbox& b) { return b.dir() / L"binds-user.json"; }
fs::path recordFile(const Mailbox& b) { return b.dir() / L"binds-active.json"; }
fs::path hubFile(const Mailbox& b) { return b.dir() / L"hub.json"; }
fs::path markFile(const Mailbox& b) { return b.dir() / L"armed.json"; }

Json bindsJson(const binds::Binds& b) {
	Json j = Json::object();
	for (auto& kv : b) j.set(kv.first, kv.second);
	return j;
}
binds::Binds bindsOf(const Json& j) {
	binds::Binds b;
	if (!j.isObject()) return b;
	for (auto& kv : j.entries())
		if (kv.second.isString() && binds::validKey(kv.first)) b[kv.first] = kv.second.str();
	return b;
}
Json readJsonFile(const fs::path& f) {
	auto text = readText(f);
	return text ? Json::parse(*text) : Json();
}
std::string listOf(const std::vector<std::pair<std::string, std::string>>& set) {
	std::string s;
	for (auto& kv : set) s += (s.empty() ? "" : ", ") + kv.first + " = \"" + kv.second + "\"";
	return s.empty() ? "nothing to change" : s;
}
}  // namespace

bool processRuns(int pid, double at) {
	if (pid <= 0) return false;
	HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, static_cast<DWORD>(pid));
	if (!h) return GetLastError() == ERROR_ACCESS_DENIED;  // it is there, started as administrator
	DWORD code = 0;
	FILETIME made{}, x{}, y{}, z{};
	bool runs = GetExitCodeProcess(h, &code) && code == STILL_ACTIVE;
	if (runs && GetProcessTimes(h, &made, &x, &y, &z)) {
		const uint64_t t = (static_cast<uint64_t>(made.dwHighDateTime) << 32) | made.dwLowDateTime;
		const double ms = static_cast<double>(t / 10000) - 11644473600000.0;  // since 1601 -> since 1970
		runs = ms <= at + 2000;
	}
	CloseHandle(h);
	return runs;
}

binds::Binds RLCareerCore::readBinds(const std::vector<std::string>& keys) {
	binds::Binds b;
	for (const std::string& k : keys) b[k] = cvarManager->getBindStringForKey(k);
	return b;
}

void RLCareerCore::applyBinds(const std::vector<std::pair<std::string, std::string>>& set) {
	for (auto& kv : set) {
		if (kv.second.empty()) cvarManager->removeBind(kv.first);
		else cvarManager->setBind(kv.first, kv.second);
	}
}

void RLCareerCore::saveBindsRecord() {
	if (!bdActive_) {
		std::error_code ec;
		fs::remove(recordFile(box_), ec);
		return;
	}
	Json j = Json::object();
	j.set("ours", bindsJson(bdOurs_));
	j.set("restore", bindsJson(binds::recordOf(bdRestore_, bdUser_)));
	j.set("at", static_cast<double>(nowMs()));
	writeTextAtomic(recordFile(box_), j.dump(2));
}

void RLCareerCore::loadMatchBinds() {
	std::string why;
	Json cfg = readJsonFile(cfgFile(box_));
	if (cfg.isObject() && !binds::parse(cfg, &bdCfg_, &why)) logLine("binds: binds.json not read: " + why);
	bdUser_ = bindsOf(readJsonFile(userFile(box_)));
	auto text = readText(gameWrapper->GetBakkesModPath() / L"cfg" / L"binds.cfg");
	if (!text) return;
	// what every start puts on the keys: yours, known before a match can take them
	binds::Binds cfgBinds = binds::fromCfg(*text), all = cfgBinds;
	for (const std::string& k : binds::hubKeys()) all.emplace(k, "");
	bdUser_ = binds::learn(bdUser_, all);
	// or the keys of a match: BakkesMod wrote the file while one ran, and every start brings them back
	if (binds::armedLook(cfgBinds)) bdStale_ = cfgBinds;
}

/** those keys off again, as soon as BakkesMod has set them: no match can be armed that early */
void RLCareerCore::cleanStaleBinds() {
	if (bdStale_.empty() || readBinds(binds::hubKeys()) != bdStale_) return;
	std::vector<std::pair<std::string, std::string>> set;
	for (auto& kv : bdStale_) {
		auto known = bdUser_.find(kv.first);
		set.push_back({kv.first, known == bdUser_.end() ? std::string() : known->second});
	}
	bdStale_.clear();
	applyBinds(set);
	logLine("binds: the keys of a match from last time were still in binds.cfg: put back (" + listOf(set) + ")");
}

/** hub.json: BoostHub runs */
bool RLCareerCore::hubFileAlive() {
	Json hub = readJsonFile(hubFile(box_));
	return hub.isObject() && hub["kind"].str() == "rlcareercore-hub" && processRuns(hub["pid"].asInt(), hub["at"].asNumber());
}

/** what BoostHub says about the match the hub's plugin took its keys for (reads two small files) */
binds::Sign RLCareerCore::bindsSign() {
	binds::Sign s;
	Json hub = readJsonFile(hubFile(box_));
	s.alive = hub.isObject() && hub["kind"].str() == "rlcareercore-hub" && processRuns(hub["pid"].asInt(), hub["at"].asNumber());
	s.marks = hub["marks"].asBool(true);
	Json mark = readJsonFile(markFile(box_));
	if (mark.isObject()) {
		// for one match only: taken, so the next match without BoostHub does not find it
		s.marked = binds::freshMark(mark, nowMs()) && mark["at"].asNumber() != bdMarkAt_;
		bdMarkAt_ = mark["at"].asNumber();
		removeFile(markFile(box_));
	}
	s.coop = coopOn();
	return s;
}

void RLCareerCore::repairMatchBinds() {
	bdReady_ = true;
	// a match that did not end cleanly (Rocket League closed or crashed): its keys back now
	Json rec = readJsonFile(recordFile(box_));
	if (rec.isObject()) {
		binds::Binds ours = bindsOf(rec["ours"]), restore = bindsOf(rec["restore"]);
		std::vector<std::string> keys;
		for (auto& kv : restore) keys.push_back(kv.first);
		std::vector<std::string> notes;
		auto set = binds::planRestore(restore, ours, readBinds(keys), &notes);
		if (binds::armedLook(readBinds(binds::hubKeys()))) {
			// a match was armed in these first seconds: the hub's keys are its (it had ours from before the crash on
			// them, the hub puts those back itself), only the keys you chose go back now
			set.erase(std::remove_if(set.begin(), set.end(), [](const auto& kv) { return binds::isHubKey(kv.first); }), set.end());
		}
		if (bdUser_.empty())
			for (auto& kv : restore)
				if (binds::isHubKey(kv.first)) bdUser_[kv.first] = kv.second;
		applyBinds(set);
		std::error_code ec;
		fs::remove(recordFile(box_), ec);
		logLine("binds: a match's keys were not put back last time: done now (" + listOf(set) + ")");
		for (auto& n : notes) logLine("binds: " + n);
	}
}

void RLCareerCore::handleMatchBinds(const Json& c) {
	binds::Config cfg;
	std::string why;
	if (!binds::parse(c, &cfg, &why)) {
		logLine("binds: match-binds not read: " + why);
		return;
	}
	bool same = binds::toJson(cfg).dump() == binds::toJson(bdCfg_).dump();
	bdCfg_ = cfg;
	writeTextAtomic(cfgFile(box_), binds::toJson(cfg).dump(2));
	if (same) return;
	std::string keys;
	if (cfg.mode == "own")
		for (int a = 0; a < binds::kActions; a++) keys += std::string(" ") + binds::actionKey(a) + "=" + (cfg.key[a].empty() ? "-" : cfg.key[a]);
	logLine("binds: in career matches: " + cfg.mode + keys + (bdActive_ ? " (from the next match on)" : ""));
}

void RLCareerCore::bindsTick() {
	if (!bdReady_) {
		cleanStaleBinds();
		return;
	}
	binds::Binds hub = readBinds(binds::hubKeys());
	const bool holds = binds::hubHolds(hub);
	const int64_t now = nowMs();

	if (!bdActive_) {
		binds::Binds user = binds::learn(bdUser_, hub);  // what is yours on them: remembered
		if (user != bdUser_) {
			bdUser_ = user;
			writeTextAtomic(userFile(box_), bindsJson(user).dump(2));
		}
		if (!holds) {
			bdHubHeld_ = false;
			bdLeft_.clear();
			return;
		}
		// whose are they? Asked when they change, and once a second (BoostHub may open or arm later)
		if (hub == bdLeft_ && now - bdLookedAt_ < 1000) return;
		const binds::Sign sign = bindsSign();
		bdLookedAt_ = now;
		if (!binds::ours(hub, bdUser_, sign, false, false)) {
			if (hub != bdLeft_ && binds::armedLook(hub)) {
				logLine("binds: a match BoostHub did not start: its keys stay as RL Career Hub sets them");
				otherHubArmed();
			}
			bdLeft_ = hub;
			bdHubHeld_ = true;
			return;
		}
		if (!bdHubHeld_ || !bdLeft_.empty()) {
			bdHubHeld_ = true;
			std::string list;
			for (auto& kv : hub) list += " " + kv.first + "=\"" + kv.second + "\"";
			logLine("binds: the hub's plugin took its keys for a match:" + list);
		}
		bdLeft_.clear();
		// ours for this match ("hub" too: the D-pad is always the player's, for quick chat)
		binds::Binds cur = hub;
		for (int a = 0; a < binds::kActions; a++)
			if (!bdCfg_.key[a].empty() && !cur.count(bdCfg_.key[a])) cur[bdCfg_.key[a]] = cvarManager->getBindStringForKey(bdCfg_.key[a]);
		binds::Plan p = binds::planMatch(bdCfg_, bdUser_, cur);
		applyBinds(p.set);
		bdOurs_ = p.ours;
		bdRestore_ = p.restore;
		bdActive_ = true;
		bdMarked_ = sign.marked;
		bdSince_ = now;
		bdSawMatch_ = false;
		bdAgain_ = 0;
		bdSeen_ = readBinds(binds::hubKeys());
		saveBindsRecord();
		logLine("binds: " + bdCfg_.mode + " keys for this match: " + listOf(p.set));
		for (auto& n : p.notes) logLine("binds: " + n);
		return;
	}

	// the hub's plugin changed its keys: for a match of BoostHub again, or one RL Career Hub armed without it
	if (holds && hub != bdSeen_) {
		const binds::Sign sign = bindsSign();
		if (!binds::ours(hub, bdUser_, sign, true, bdMarked_)) {
			leaveMatchBinds();
			return;
		}
		if (sign.marked) {
			bdMarked_ = true;
			bdSince_ = now;  // this match has its own time to load
		}
	}
	bdSeen_ = hub;

	// a match with our keys: when it is over, they go back
	const bool inMatch = where_ == Where::Offline || where_ == Where::Online;
	if (inMatch) bdSawMatch_ = true;
	if (bdSawMatch_ && !inMatch) {
		endMatchBinds("left the match");
		return;
	}
	if (!bdSawMatch_ && now - bdSince_ > kNoMatchMs) {
		endMatchBinds("no match came");
		return;
	}
	if (holds) {  // the hub put its buttons on its keys again: ours again
		binds::Binds cur = hub;
		for (auto& kv : bdOurs_)
			if (!cur.count(kv.first)) cur[kv.first] = cvarManager->getBindStringForKey(kv.first);
		binds::Plan p = binds::planMatch(bdCfg_, bdUser_, cur, bdRestore_);
		// "hub" keeps the hub's 1..4: they hold its buttons all match long, nothing to do unless the D-pad changed
		if (p.set.empty()) return;
		applyBinds(p.set);
		for (auto& kv : p.ours) bdOurs_[kv.first] = kv.second;
		for (auto& kv : p.restore) bdRestore_.emplace(kv.first, kv.second);
		bdSeen_ = readBinds(binds::hubKeys());
		saveBindsRecord();
		if (++bdAgain_ <= 3) logLine("binds: the hub set its keys again: ours again (" + listOf(p.set) + ")");
	}
}

/** our keys were on and RL Career Hub armed a match without BoostHub: its 8 keys are its, only yours go back */
void RLCareerCore::leaveMatchBinds() {
	for (const std::string& k : binds::hubKeys()) bdRestore_.erase(k);
	endMatchBinds("a match BoostHub did not start: the hub's keys stay as it sets them");
	otherHubArmed();
}

/** RL Career Hub armed a match itself: the surest sign that it is not BoostHub's (over a match left open, say). Without
 *  binds of yours on the 8 keys they look like this every day: no sign then (owner.h sees the new match) */
void RLCareerCore::otherHubArmed() {
	bool yours = false;
	for (const std::string& k : binds::hubKeys()) yours = yours || (bdUser_.count(k) && !bdUser_[k].empty());
	if (yours && hubGone()) giveBack(owner::Give::All);
}

void RLCareerCore::endMatchBinds(const char* why) {
	if (!bdActive_) return;
	std::vector<std::string> keys;
	for (auto& kv : bdRestore_) keys.push_back(kv.first);
	std::vector<std::string> notes;
	auto set = binds::planRestore(bdRestore_, bdOurs_, readBinds(keys), &notes);
	applyBinds(set);
	bdActive_ = false;
	bdMarked_ = false;
	bdSeen_.clear();
	bdOurs_.clear();
	bdRestore_.clear();
	saveBindsRecord();
	logLine(std::string("binds: keys put back (") + why + "): " + listOf(set));
	for (auto& n : notes) logLine("binds: " + n);
}

}  // namespace rlcc
