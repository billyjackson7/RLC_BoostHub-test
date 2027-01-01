// What stands in front of the showroom's platform (the car editor in free play; the menu has none), taken from the game's
// own picture. The platform is drawn over the finished
// picture (ImGui); with the depth the game kept for every pixel, each of its pixels knows whether something stands
// above the floor there (the car, whatever its shape, or the ball) and stays away from it.
//
// Where the depth is, the game does not say: while the platform shows, every "draw into this" of the graphics card's
// context is looked at (depth.cpp). Without a depth that fits the floor (another graphics setting, a card that hides
// it) the caller keeps its old way: the car's outline guessed from its hitbox.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "depth_flat.h"

namespace rlcc {
namespace depth {

/** the floor as the camera sees it: 1 / distance is a plane over the screen. a*x + b*y + c, x and y in pixels */
struct Floor {
	bool ok = false;
	float a = 0, b = 0, c = 0;
	float eye = 0;  // the camera's height above the floor
};
/** three points of the floor on the screen, each with 1 / its distance */
struct Point {
	float x = 0, y = 0, inv = 0;
};
Floor floorOf(const Point (&p)[3], float eye);
inline float invAt(const Floor& f, float x, float y) { return f.a * x + f.b * y + f.c; }

/** how the game turns a distance into a depth: depth = zFar + zNear / distance (Windows has "near" and "far" for itself) */
struct Scale {
	bool ok = false;
	float zFar = 0, zNear = 0;
	float share = 0;  // of the samples that agree
};
struct Sample {
	float inv = 0, depth = 0;
};
/** found from floor pixels (the car, the walls and the ball are among the samples: the most that agree win) */
Scale fit(const std::vector<Sample>& s, float eye);
/** how high above the floor something at this depth is */
float heightOf(const Scale& s, float depth, float inv, float eye);
/** how much of the car is in it (0..1): samples from inside the car's body on the screen; -1: too few to say. A depth
 *  that shows the floor but no car was taken before the car was drawn: the platform would lie over the car */
float standing(const Scale& s, const std::vector<Sample>& body, float eye);

/** one point of the screen, in pixels */
struct Spot {
	float x = 0, y = 0;
};
/** well inside a convex outline (any way round), at least `in` pixels from its edge */
bool inside(const std::vector<Spot>& outline, float x, float y, float in);

/**
 * For the montage editor (grab.cpp), which keeps one copy: which of a picture's copies to stay with. The game turns away from its depth several times: after the first time parts of
 * the car are still missing; then everything is there; what comes later depends on the shadows and lights of the moment, so
 * the turns are not the same in every picture; and the last time car and ball are drawn once more, nearer than they are.
 * So: the first one that shows as much as any other. arena, car: how much of each a copy shows, -1: nothing to say.
 * -1: none is good. Pure
 */
int firstFull(const std::vector<float>& arena, const std::vector<float>& car);

class Mask {
public:
	~Mask() { release(); }
	/** render thread, once per picture: true when the depth can be asked. w, h: the screen; `anyTexture` a texture ImGui
	 *  uses (the graphics card comes from it); floor: the pitch, where the platform lies */
	bool ready(void* anyTexture, float w, float h, const Floor& floor, const std::vector<Spot>& car = {});
	/**
	 * For who draws over the whole picture (goalfx_game.cpp), render thread, once per picture instead of ready(): `before`
	 * is called when the game's own picture is done and its HUD begins, drawing into `screen` (a texture, only compared).
	 * False: no depth found yet
	 */
	bool whole(void* anyTexture, float w, float h, void* screen, void (*before)(void* context));
	/** the arena's depth of this picture (ID3D11ShaderResourceView), nullptr: none. In `before`, or after it never came */
	void* view() const { return flatOk_ ? plain_.view : nullptr; }
	void flattenNow() { flatten(); }  // depth.cpp's own, before `before`
	/** is it still asked for whole() pictures? then nobody has gone back to ready() since */
	bool wholes() const { return whole_; }
	/** was `before` called in this picture? */
	bool asked() const;
	/** while it is drawn, before and after what must stay behind the car */
	void bind();
	void unbind();
	/** something to say, once */
	std::string takeLog();
	void release();
	/** the plugin goes: released, and the thread that draws cannot take it up again */
	void close() { closed_ = true, release(); }

private:
	bool shader();
	bool device(void* anyTexture, float w, float h);
	void flatten();
	void find();
	bool layAll();
	bool gather();
	void check(const Floor& floor, const std::vector<Spot>& car);
	void learn();
	void lost();
	void drop();

	void *dev_ = nullptr, *ctx_ = nullptr;             // ID3D11Device, its context
	void *ps_ = nullptr, *cb_ = nullptr;               // our pixel shader and its numbers
	void* tex_ = nullptr;                              // the game's depth
	void *oldPs_ = nullptr, *oldSrv_ = nullptr, *oldCb_ = nullptr;
	Flat flat_;
	Plain plain_, few_;                                // this picture's depth, and a handful of it for the processor
	Small back_;
	Scale scale_;
	float w_ = 0, h_ = 0;
	bool closed_ = false, found_ = false;
	bool looking_ = false, noShader_ = false, said_ = false;
	bool whole_ = false, flatOk_ = false;
	Floor askedFloor_;
	std::vector<Spot> askedCar_;
	int empty_ = 0, bad_ = 0, lostTimes_ = 0;
	int64_t nextFind_ = 0, nextCheck_ = 0, since_ = 0;
	std::string log_;
};

}  // namespace depth
}  // namespace rlcc
