// Animated decals, the graphics card's side (step 0: the lab). Knows nothing of the game: it gets the game's own
// context and the texture a decal lies in, and draws the decal's picture for this moment into it. So the bench
// (tools/anim_bench.cpp) runs the same code beside the game, on every graphics card of the PC.
//
// The game's drawing is under way when this runs: whatever the context held before, it holds after (Keep).
#pragma once

#include <cstdint>
#include <string>
#include <vector>

struct ID3D11Device;
struct ID3D11DeviceContext;
struct ID3D11Texture2D;

namespace rlcc {
namespace anim {

/** how the game's state is kept: a command list of our own that puts it back, or a state of our own swapped in */
enum class Keep { List, Swap };

/** for every point of the picture its place on the car: "RLM1", width, height, 4 half floats a point */
struct CarMap {
	uint32_t side = 0;
	std::vector<uint16_t> half;
	bool read(const std::vector<uint8_t>& file);
};

struct Setup {
	int side = 0;            // as big as the texture (set by begin)
	Keep keep = Keep::List;
	bool straight = false;   // drawn into the texture itself, where the game made it so that it can be; else copied
	float loop = 6.f;        // seconds until everything is where it was
	int copies = 1;          // the bench: how many decals
};

struct Times {
	double gpuMs = 0, gpuWorst = 0, cpuMs = 0, cpuWorst = 0;
	uint32_t n = 0, drawn = 0;  // measured on the card, drawn
};

class Painter {
public:
	~Painter() { release(); }
	/** a decal that moves from now on: `target` as it is now is its still picture. false: it cannot be (log()) */
	bool begin(ID3D11DeviceContext* ctx, ID3D11Texture2D* target, const CarMap& car, const std::vector<uint8_t>& cover, uint32_t coverSide, const Setup& how);
	/** the picture for this moment (seconds; anything, it wraps itself) */
	bool draw(double seconds);
	/** the still picture back into the texture, and everything let go */
	void end();
	void release();
	bool on() const { return target_ != nullptr; }
	ID3D11Texture2D* target() const { return target_; }
	Times takeTimes();
	std::string takeLog();

private:
	bool shaders();
	void commands(ID3D11DeviceContext* c, float at);
	void queriesRead();

	ID3D11Device* dev_ = nullptr;
	ID3D11DeviceContext *ctx_ = nullptr, *own_ = nullptr;
	ID3D11Texture2D *target_ = nullptr, *made_ = nullptr;
	void *view_ = nullptr, *still_ = nullptr, *stillV_ = nullptr, *car_ = nullptr, *carV_ = nullptr, *cover_ = nullptr, *coverV_ = nullptr, *box_ = nullptr, *boxV_ = nullptr, *rep_ = nullptr;
	void *vs_ = nullptr, *ps_ = nullptr, *cb_ = nullptr, *lin_ = nullptr, *blend_ = nullptr, *raster_ = nullptr, *depth_ = nullptr;
	void *ctx1_ = nullptr, *state_ = nullptr;
	struct Query {
		void *span = nullptr, *from = nullptr, *to = nullptr;
		bool asked = false;
	} q_[8];
	int qAt_ = 0;
	Setup how_;
	uint32_t w_ = 0, h_ = 0;
	Times t_;
	std::string log_;
};

/** everything a context has bound that a game could miss, as text: two of these must be the same (the bench) */
std::string stateOf(ID3D11DeviceContext* c);

}  // namespace anim
}  // namespace rlcc
