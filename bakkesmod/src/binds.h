// Match binds: the hub's own plugin (rlcareermode) puts its career buttons on 8 keys for every career match, from
// the moment it is armed until full time: the controller's D-pad and the keyboard's 1..4 then carry only
// "rlcareer_tactic up|down", "rlcareer_talk next|motivate" and "rlcareer_kickoff left|right" (quick chat is gone).
// With "own keys" our plugin gives those 8 keys back to what you had on them before and puts the career's commands
// on keys you chose; with "off" it only gives them back. Everything is put back after the match.
//
// Pure logic here (what to set, what to put back), so the self test can check it; the game side is binds_game.cpp.
#pragma once

#include <map>
#include <string>
#include <utility>
#include <vector>

#include "json.h"

namespace rlcc {
namespace binds {

/** key name -> its bind ("" = nothing bound) */
using Binds = std::map<std::string, std::string>;

/** the 8 keys the hub's plugin takes for a career match */
const std::vector<std::string>& hubKeys();
bool isHubKey(const std::string& key);

/** a bind made by the hub's plugin for a match (one of its match commands in it) */
bool isCareerBind(const std::string& bind);
/** a bind without the hub's match commands: what is left of it is the player's ("default_up; rlcareer_tactic up" ->
 *  "default_up", "rlcareer_tactic up" -> "") */
std::string withoutCareer(const std::string& bind);
/** the hub's plugin holds its keys now (any of them carries a career bind) */
bool hubHolds(const Binds& now);
/** the keys as an armed match has them: all 8 carry career commands and nothing else. (About 13 s after it is loaded
 *  the hub's plugin also adds its commands beside your binds, "default_up; rlcareer_tactic up": that is no match.) */
bool armedLook(const Binds& now);
/** what is known to be yours on the hub's keys after a look at them outside a match of ours: a key without career
 *  commands as it is, one with something beside them that rest, one with nothing else as it was known before */
Binds learn(const Binds& user, const Binds& now);
/** the hub's keys in a binds.cfg (lines like `bind One "default_down"`); a key that is not in it is left out */
Binds fromCfg(const std::string& bindsCfg);

// ---- whose match is it? Our plugin is loaded in every Rocket League, also when RL Career Hub runs without BoostHub.
// Its keys are only ours to change when BoostHub started the match. The core tells us in two files:
//   hub.json    while BoostHub runs: its process, so a crashed one does not count
//   armed.json  written right before BoostHub arms the hub's plugin for a match; taken (deleted) once we see the keys

/** how long armed.json counts: a slow PC loads the match in this time; one that was never taken is of no use later */
constexpr int64_t kMarkMs = 180000;
/** armed.json: BoostHub arms a match now */
bool freshMark(const Json& j, int64_t now);

struct Sign {
	bool alive = false;   // BoostHub runs (hub.json and its process)
	bool marks = true;    // it can say when it arms a match (a RL Career Hub without the place to hook: false)
	bool marked = false;  // it has just armed one (armed.json)
	bool coop = false;    // a match together is on: BoostHub's own, the hub's plugin is never armed for it
};
/** may we change the hub's keys now? `user`: what is known to be yours on them, `active`: ours are on already,
 *  `marked`: for a match BoostHub armed. Without any binds of yours on the 8 keys the everyday state looks like an armed
 *  match: a running BoostHub decides then. */
bool ours(const Binds& now, const Binds& user, const Sign& s, bool active, bool marked);

enum Action { TacticUp = 0, TacticDown, KickoffLeft, KickoffRight, kActions };
/** the config key of an action: tacticUp, tacticDown, kickoffLeft, kickoffRight */
const char* actionKey(int action);
/** the hub's key whose commands an action takes over: D-pad up, down, left, right */
const char* actionHubKey(int action);
/** what an action runs: what the hub put on its D-pad key for it (so its team talk comes along), else the
 *  plain command ("rlcareer_tactic up", ... "rlcareer_kickoff right") */
std::string actionCommand(int action, const Binds& now);

struct Config {
	std::string mode = "hub";  // "hub": as the hub does it (nothing changes), "own": own keys, "off": keys given back
	std::string key[kActions];  // per action a key name ("" = none)
};
/** reads a "match-binds" command (or the saved file): mode and keys { tacticUp, tacticDown, kickoffLeft,
 *  kickoffRight }; a key name is letters, digits and "_" only */
bool parse(const Json& j, Config* out, std::string* why);
Json toJson(const Config& c);
/** a key name we accept ("" too: none) */
bool validKey(const std::string& k);

struct Plan {
	std::vector<std::pair<std::string, std::string>> set;  // key, bind ("" = unbind), only what differs from now
	Binds ours;                                              // every key we want and its bind
	Binds restore;                                           // what each of those keys gets back after the match
	std::vector<std::string> notes;                          // for the log
};

/** the hub has taken its keys: what we change. `user` is what was on the hub's keys before it took them (empty
 *  if not known, e.g. Rocket League was closed in a match and the hub's buttons stayed in binds.cfg: then a key keeps
 *  what is on it beside the hub's commands, and never gets those back), `now` the binds now (the hub's keys and the chosen keys),
 *  `keep` what the keys get back from an earlier plan of this match (it wins: the first "before" is the right one). */
Plan planMatch(const Config& c, const Binds& user, const Binds& now, const Binds& keep = {});

/** what the record on the disk puts back after a crash: `restore`, and your binds on the hub's keys we did not touch
 *  (with "hub" its buttons are on 1..4, and nobody is left to take them off) */
Binds recordOf(const Binds& restore, const Binds& user);

/** after the match: back to `restore`, but only keys that still carry our bind or a career bind (a key you bound
 *  again yourself meanwhile stays as you made it). */
std::vector<std::pair<std::string, std::string>> planRestore(const Binds& restore, const Binds& ours, const Binds& now,
                                                             std::vector<std::string>* notes = nullptr);

}  // namespace binds
}  // namespace rlcc
