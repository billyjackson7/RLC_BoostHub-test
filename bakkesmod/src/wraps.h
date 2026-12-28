// Decals of the player's own on the cars: the parts without the game (wraps_game.cpp paints them on, the self test
// checks these).
//
// The core sends a decal with the look it belongs to ("preview", "free-look", "match-look", "crew-look"):
//   "wrap": { "blue": { "hash": "<20 hex>", "file": "C:\\...\\<hash>.rlw", "body": 23, "finish": true? } | null, "orange": ... }
// The file is the picture as Rocket League's textures take it: "RLW1", uint32 width, height, then 4 bytes a pixel
// (blue, green, red, how solid). It only goes on the car it was made for (body).
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "anim.h"
#include "json.h"

namespace rlcc {
namespace wraps {

struct Ref {
	std::string hash, file;  // file: UTF-8
	std::string anim, map;   // one that moves: its recipe and the car's map (anim.h); "" none
	std::string design;      // or one of our own designs (anim.h); "" none
	bool halfSize = false;      // worked out in half the size: somebody else's car (set in the game, wrapFor)
	bool moves() const { return !anim.empty() || !design.empty(); }
	int body = 0;
	bool all = false;        // over the windows and black parts too
	bool finish = false;     // it shines like the car's accent finish; its colours stay (compose)
	bool operator==(const Ref& o) const { return hash == o.hash && body == o.body && all == o.all && finish == o.finish && anim == o.anim && design == o.design && map == o.map && halfSize == o.halfSize; }
	/** what its finished textures are kept under: they hold parts of the car's own skin, so each car has its own */
	std::string key() const { return hash + "/" + std::to_string(body) + (all ? "a" : "") + (finish ? "f" : "") + (moves() ? halfSize ? "s" : "m" : ""); }
};
struct Pair {
	Ref side[2];  // blue, orange
	/** no decal at all on this team, not even the one of the player's own car: beside the code ("bare": { "blue": true }),
	 *  which cannot say it (an item mod code has no item 0) */
	bool bare[2] = {false, false};
	/** Rocket League's decal is off on this team: for one of the player's own, or for none */
	bool plain(int team) const { return bare[team] || !side[team].hash.empty(); }
	bool same(const Pair& o, int team) const { return side[team] == o.side[team] && bare[team] == o.bare[team]; }
	/** as the core writes it (car-presets/bm.js bareKey): "b", "o", "bo", "" for neither */
	std::string bareKey() const { return std::string(bare[0] ? "b" : "") + (bare[1] ? "o" : ""); }
	bool any() const { return !side[0].hash.empty() || !side[1].hash.empty(); }
	/** as the core writes it (car-presets/bm.js wrapKey): "<hash>|<hash>", "" for none */
	std::string key() const;
};
Pair read(const Json& wrap, const Json& bare = Json());

/** the car's two colours exactly, as the game takes them (red, green, blue, 1); a player's list only holds swatches */
struct Colours {
	bool on = false;
	float team[4] = {0.f, 0.f, 0.f, 1.f}, custom[4] = {0.f, 0.f, 0.f, 1.f};
};
/** somebody else's look: a team mate's (a bot) or a friend's */
struct Look {
	std::string key, also;  // the name's letters and digits; another name they may carry
	std::string code;       // the item mod code ("": only the decal)
	Pair wrap;
	Colours colours[2];     // on blue, on orange: from the code
};
std::vector<Look> readLooks(const Json& list);
/** the look of the player with this name (UTF-8), or nullptr: the name itself, else a name that holds theirs
 *  ("ikwy | Developer", "[VIT] zen") */
const Look* find(const std::vector<Look>& list, const std::string& name);

/** a decal's two textures as the game takes them */
struct Pixels {
	std::vector<uint8_t> colour, mask;
	std::shared_ptr<anim::Moves> moves;  // what moves on it, nullptr for a still one
	int colourSide = 2048, maskSide = 2048;
	bool finish = false;  // it has the accent finish: the accent colour of this car's skin has to be white (paintCar)
	bool ok = false;
};

/** a texture as it lies on the graphics card: 0 BGRA, 1 DXT1, 2 RGBA, 3 DXT3, 5 DXT5 */
struct Raw {
	uint32_t w = 0, h = 0, kind = 0;
	std::vector<uint8_t> bytes;
};
/** nothing is in it (yet): the game makes a texture first and fills it a moment later */
bool blank(const Raw& t);
/** the skin a car has without a decal: where it is not painted (windows, black parts) shows on the first one */
struct Skin {
	Raw colour, mask;
};

constexpr int kSide = 2048;
constexpr size_t kHead = 12;
/** is this a picture file of ours, whole? */
bool whole(const std::vector<uint8_t>& file);
/** a texture's pixels, blue first, brought to kSide x kSide; empty when it is none we can read */
std::vector<uint8_t> unpack(const Raw& t);
/**
 * A decal's file and the car's own skin into the two textures. The game paints the car where the mask is red and shows
 * the colours elsewhere. So: solid places of the decal are not painted and show its colours; see-through ones have the
 * car's own mask and colours; and what is no paint on the car (windows, black parts) stays as it is, unless `all`.
 * Without a skin (it could not be read) everything see-through is painted.
 *
 * `finish`: the solid places are paint too, in the accent colour (the mask's alpha), as the game's own decals are, so
 * the accent finish acts on them. The game multiplies the paint's colour with the picture's: with a white accent
 * colour the decal keeps its own. Not on a car that has accent places without a decal: they would turn white.
 */
Pixels compose(const std::vector<uint8_t>& file, const Skin* skin, bool all, bool finish = false);
/** has this car accent colour on its paint without any decal? */
bool ownAccent(const Skin* skin);
/** a picture in half the size (4 bytes a point) */
std::vector<uint8_t> halved(const std::vector<uint8_t>& px, int side);
/** where the car is paint, 1024 x 1024, by the same rule: only there anything moves; empty: everywhere */
std::vector<uint8_t> paintOf(const Skin* skin, bool all);

}  // namespace wraps
}  // namespace rlcc
