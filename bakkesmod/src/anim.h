// Decals that move: the parts without the game and without the graphics card (the self test checks these).
//
// The core sends a decal that moves with two more files in its look (wraps.h):
//   "anim": "...\<hash>.rla"   its recipes and where they show (core/plugins/car-presets/decal-map.js)
//   "map":  "...\car-23-....rlm"   for every point of the picture its place on the car; missing where Rocket League
//                              keeps the shape to itself: then only what needs no shape moves
// A recipe is an effect's name out of our own list and numbers. Whatever a file says, they are put within their limits
// here once more; nothing in it is ever run. What the effects do stands in decal-fx.js, the same text the editor uses.
#pragma once

#include <cstdint>
#include <memory>
#include <string>
#include <vector>

namespace rlcc {
namespace anim {

constexpr int kTracks = 3;

struct Track {
	int fx = 0;                          // the number in the shader: 1 flow, 2 pulse
	bool shape = false;                  // it needs the car's map
	float speed = 100.f, loop = 6.f;     // percent, seconds
	float scale = 1.f, strength = 1.f;
	float phase = 0.f;
	float dir = 0.f;                     // 0 to the tail, 1 to the nose, 2 up, 3 down
	float colours[3][3] = {};
	/** where in its loop it is, 0..1: the same way as decal-fx.js phase() */
	float at(double seconds) const;
};

struct Map {
	uint32_t side = 0;
	std::vector<uint16_t> place;         // 4 a point, 0..65535 for 0..2
};

/** all a decal needs to move */
struct Moves {
	std::vector<Track> tracks;
	uint32_t side = 0;                   // of the masks
	std::vector<uint8_t> masks;          // blue first; red, green, blue: the first, second, third track
	std::shared_ptr<const Map> map;      // nullptr: none
	std::vector<uint8_t> cover;          // where the car is paint at all (windows and black parts are not): one byte a point
	uint32_t coverSide = 0;
	int box[4] = {0, 0, 0, 0};           // the piece of the masks where anything moves: left, top, right, bottom
	std::string why;                     // what is wrong with it, for the log ("" nothing)
	bool any() const { return !tracks.empty() && box[2] > box[0]; }
};

/** a recipe file; why says what is wrong with it */
Moves read(const std::vector<uint8_t>& file);
/** the car's map, or nullptr when the file is none */
std::shared_ptr<const Map> readMap(const std::vector<uint8_t>& file);
/** takes out what cannot move without a map */
void withMap(Moves& m, std::shared_ptr<const Map> map);

/** the noise the effects are made of, 64 x 64 x 64: the same numbers as decal-fx.js noiseBox() */
std::vector<uint16_t> noiseBox();

}  // namespace anim
}  // namespace rlcc
