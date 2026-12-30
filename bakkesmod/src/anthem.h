// A song of the player's own after a goal, like Rocket League's player anthems: the parts without the game
// (anthem_game.cpp plays it, the self test checks these).
//
// The core (plugin goal-music) sends the song as the command "goal-music":
//   { "song": { "key": "<20 hex>", "file": "C:\\...\\<key>.bnk" }, "who": "mine" | "team" | "all", "test": true }
// Without a song there is none. The file is a sound bank as Rocket League's sound system loads it, made by core/plugins/car-presets/anthem-bank.js.
// Its events are named after the key alone, so the names here must stay those of names_() there.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "json.h"

namespace rlcc {
namespace anthem {

struct Song {
	std::string key, file;  // file: UTF-8
	bool on() const { return !key.empty(); }
	bool operator==(const Song& o) const { return key == o.key && file == o.file; }
};
/** what the core sent, or nothing */
Song read(const Json& j);

/** whose goals play it */
enum class Who { Mine, Team, All };
Who who(const std::string& s);
/** is this goal one of them? mine: the user scored it; team: the user's team did (false for somebody who watches) */
inline bool plays(Who w, bool mine, bool team) { return w == Who::All || mine || (w == Who::Team && team); }

/** the pieces a player anthem of the game has */
enum class Piece { Goal, Save, Mvp };
std::string startEvent(const std::string& key, Piece piece);
std::string stopEvent(const std::string& key);
/** the number the sound system knows a name by (FNV-1, lower case) */
uint32_t idOf(const std::string& name);

/** is this a bank of ours, whole, for this song and for a sound system that reads the same format? */
bool ours(const std::vector<uint8_t>& bank, const std::string& key);

}  // namespace anthem
}  // namespace rlcc
