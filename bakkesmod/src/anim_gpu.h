// Decals that move, the graphics card's side. It knows nothing of the game: it gets the game's own context and the
// textures the decals lie in, and draws every decal's picture for this moment right into its texture. So the bench
// (tools/anim_bench.cpp) runs the same code beside the game, on every graphics card of a PC.
//
// The game's drawing is under way when this runs: whatever its context held before, it holds after, kept and put back
// piece by piece (goalfx_kept.h; command lists are not to be had, the game's device is made for one thread).
#pragma once

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

#include "anim.h"

struct ID3D11Device;
struct ID3D11DeviceContext;
struct ID3D11Texture2D;

namespace rlcc {
namespace anim {

/** the shader for the card, made once and on any thread: it takes some 10 ms. "" and why when it cannot be */
struct Program {
	std::vector<uint8_t> vs, ps;
	std::string why;
	bool ok() const { return !vs.empty() && !ps.empty(); }
};
std::shared_ptr<const Program> program();
/** the one for these recipes: only their effects are in it, so the card works out nothing it throws away. Kept */
std::shared_ptr<const Program> program(const Moves& m);
/** the same for a design's own text; kept for as long as somebody holds it */
std::shared_ptr<const Program> program(const Design& d);

struct Times {
	double gpuMs = 0, gpuWorst = 0, cpuMs = 0, cpuWorst = 0;
	uint32_t measured = 0, drawn = 0;  // pictures of the game
	uint32_t decals = 0;               // and of decals in them: who is out of sight is not drawn
};

/** one decal for the next picture */
struct Want {
	std::string key;
	ID3D11Texture2D* texture = nullptr;  // the game's, one that can be drawn into
	std::shared_ptr<const Moves> moves;
	bool draw = true;                    // false: nobody sees it now, it only waits
	float soft = 0.f;                    // how big a point of the screen is on the nearest car that wears it, in car lengths
	// what a design may ask about the car that wears it (boost-pass/art/ranked): all goals (below 0: not known), boost and
	// speed 0..1, goals in this match
	float live[4] = {-1.f, .62f, .35f, 0.f};
};

class Painter {
public:
	Painter() = default;
	Painter(const Painter&) = delete;
	Painter& operator=(const Painter&) = delete;
	~Painter() { release(); }
	/**
	 * The pictures for this moment (seconds, any clock). A decal that is new here is taken as it lies in its texture for
	 * the still one; one that is not among them any more gets that back. `failed`: those that cannot move, they stay still.
	 */
	void draw(ID3D11DeviceContext* ctx, const std::vector<Want>& wants, double seconds, std::vector<std::string>* failed);
	/** every still picture back, and everything let go */
	void release();
	size_t count() const { return pictures_.size(); }
	Times takeTimes();
	const Times& peekTimes() const { return all_; }  // since the start: sums, not averages
	std::string takeLog();

private:
	struct Picture {
		ID3D11Texture2D* target = nullptr;
		void *view = nullptr, *still = nullptr, *stillV = nullptr, *masks = nullptr, *masksV = nullptr, *tile = nullptr, *tileV = nullptr, *cover = nullptr, *coverV = nullptr, *cb = nullptr;
		void* ps = nullptr;                  // a design's own
		void *image[Design::kImages] = {}, *imageV[Design::kImages] = {};
		void* mapV = nullptr;                // in maps_
		std::shared_ptr<const Moves> moves;
		uint32_t w = 0, h = 0;
	};
	bool ready(ID3D11DeviceContext* ctx);
	bool begin(Picture& p, const Want& w);
	void end(Picture& p, bool stillBack);
	void* mapView(const std::shared_ptr<const Map>& m);
	void queriesRead();

	ID3D11Device* dev_ = nullptr;
	ID3D11DeviceContext* ctx_ = nullptr;
	void *vs_ = nullptr, *lin_ = nullptr, *rep_ = nullptr, *blend_ = nullptr, *raster_ = nullptr, *depth_ = nullptr, *box_ = nullptr, *boxV_ = nullptr;
	struct Query {
		void *span = nullptr, *from = nullptr, *to = nullptr;
		bool asked = false;
	} q_[8];
	int qAt_ = 0;
	std::map<std::string, Picture> pictures_;
	struct MapTexture {
		std::shared_ptr<const Map> of;
		void *texture = nullptr, *view = nullptr;
	};
	std::vector<MapTexture> maps_;
	Times t_, all_;
	std::string log_;
	bool broken_ = false;
};

/** everything a context has bound that a game could miss, as text: two of these must be the same (the bench) */
std::string stateOf(ID3D11DeviceContext* c);

}  // namespace anim
}  // namespace rlcc
