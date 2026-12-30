// Songs of the players' own as their player anthem: the parts without the game (anthem_game.cpp plays them, the self
// test checks these).
//
// The core sends a song with the look it belongs to ("free-look", "match-look", "crew-look"), beside the decal:
//   "song": { "key": "<20 hex>", "file": "C:\\...\\<key>.bnk" }
// The file is a sound bank as Rocket League's sound system loads it, made by core/plugins/car-presets/anthem-bank.js.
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
