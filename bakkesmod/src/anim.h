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

struct Program;                          // anim_gpu.h

constexpr int kTracks = 3;

struct Track {
	int fx = 0;                          // the number in the shader (decal-fx.js EFFECTS)
	int tile = 0;                        // a pattern's: 5 is the player's own picture
	bool whole = false;                  // no shape: the same all over the car
	bool shape = false;                  // it needs the car's map
	float speed = 100.f, loop = 6.f;     // percent, seconds
	float scale = 1.f, strength = 1.f;
	float phase = 0.f;
	float dir = 0.f;                     // 0 to the tail, 1 to the nose, 2 up, 3 down; patterns: 4 turn, 5 grow
	float colours[3][3] = {};
	/** where in its loop it is, 0..1: the same way as decal-fx.js phase() */
	float at(double seconds) const;
};

struct Map {
	uint32_t side = 0;
	std::vector<uint16_t> place;         // 4 a point, 0..65535 for 0..2
};

/** a whole design of BoostHub's own: a shader's text and the pictures it reads (core side: decal-designs.js) */
struct Design {
	static constexpr size_t kImages = 5;
	struct Image {
		uint32_t side = 0;
		uint32_t bytes1 = 4;             // of one point: 1, 2, 4 (8 bits a number) or 8 (four of 16)
		std::vector<uint8_t> bytes;
	};
	uint32_t side = 1024;                // it is drawn this big
	float loop = 6.f;
	std::vector<Image> images;           // kImages at most
	std::string text;
	float at(double seconds) const;
};

/** all a decal needs to move: recipes and where they show, or a design */
struct Moves {
	std::shared_ptr<const Design> design;
	std::shared_ptr<const Program> program;  // its shader, made where the files are read (anim_gpu.h)
	std::vector<Track> tracks;
	uint32_t side = 0;                   // of the masks
	std::vector<uint8_t> masks;          // blue first; red, green, blue: the first, second, third track
	uint32_t tileSide = 0;               // the player's own picture as a tile, red first; 0: none
	std::vector<uint8_t> tile;
	std::shared_ptr<const Map> map;      // nullptr: none
	std::vector<uint8_t> cover;          // where the car is paint at all (windows and black parts are not): one byte a point
	uint32_t coverSide = 0;
	int box[4] = {0, 0, 0, 0};           // the piece of the masks where anything moves: left, top, right, bottom
	std::string why;                     // what is wrong with it, for the log ("" nothing)
	bool any() const { return design || (!tracks.empty() && box[2] > box[0]); }
};

/** a recipe file; why says what is wrong with it */
Moves read(const std::vector<uint8_t>& file);
/** a design's file */
Moves readDesign(const std::vector<uint8_t>& file);
/** the car's map, or nullptr when the file is none */
std::shared_ptr<const Map> readMap(const std::vector<uint8_t>& file);
/** takes out what cannot move without a map */
void withMap(Moves& m, std::shared_ptr<const Map> map);

/**
 * What moving decals may cost on this PC. Every few seconds it hears what the graphics card needed for them; twice in a
 * row over the limit and it goes one step down, for as long as the game is open:
 *   0 as they are   1 the others' stand still   2 the player's own is worked out smaller, too   3 all stand still
 */
class Budget {
public:
	static constexpr double kMost = 2.0;          // ms a picture, all of them together
	static constexpr uint32_t kPictures = 200;    // fewer say nothing
	/** true when it went a step down now */
	bool hear(double gpuMs, uint32_t pictures) {
		if (pictures < kPictures) return false;
		over_ = gpuMs > kMost ? over_ + 1 : 0;
		if (over_ < 2 || level_ >= 3) return false;
		over_ = 0, level_++;
		return true;
	}
	int level() const { return level_; }

private:
	int over_ = 0, level_ = 0;
};

/** the noise the effects are made of, 64 x 64 x 64: the same numbers as decal-fx.js noiseBox() */
std::vector<uint16_t> noiseBox();

}  // namespace anim
}  // namespace rlcc
