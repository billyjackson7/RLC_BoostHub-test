// The game's own picture and its depth, taken while the game draws (the thread that draws). Where the depth lies the
// game does not say: what it draws into is looked at, and a copy is taken when it turns away from it for the first time
// with everything in it (firstFull in src/depth.h). Which moment of the camera belongs to a picture is found anew for
// every single one, by what must be there: floor, walls, ball and cars (match()). A car goes some 40 units from one
// picture to the next, one moment too early and half of it is cut off. The answer comes from the graphics card two
// pictures later, so that much later a picture is shown: with its own depth and its own camera.
#pragma once

#include <deque>
#include <string>

#include "depth.h"
#include "gpu.h"

struct ID3D11Texture2D;

namespace montage {

/** what a place of the picture shows, by its depth. Pure */
struct DepthSamples {
	int nx = 96, ny = 54;
	std::vector<float> d;  // nx * ny depths, row by row
};
/** how well a view and a depth fit together (0..1) */
struct Match {
	float good = 0;   // everything together
	float arena = 0;  // of what is seen: floor, walls, ceiling and ball where they must be
	float car = -1;   // how much of the star's car is there, of what one should see (0..1); -1: it is not in the picture
	int used = 0;     // samples that show anything
	int cars = 0;     // samples of the star's car
};
Match match(const View& v, const DepthSamples& s);

/** how far a place is from the arena's floor, walls and ceiling, its bends reckoned in */
float gapTo(V3 p);

/** how far a car's wheels hang out below where they stand on the ground: 0 on the floor, a wall or in a bend, up to 15 in
 *  the air. Pure: from its place and its up */
float wheelsHang(V3 at, V3 up);

class Grab {
public:
	~Grab() { release(); }
	/** once per picture, in ImGui's drawing. views: the newest last. False: nothing to work with yet */
	bool take(ID3D11DeviceContext* ctx, const std::deque<View>& views);
	/** once more when everything of ours is drawn */
	bool hook(ID3D11DeviceContext* ctx);
	ID3D11ShaderResourceView* color() const { return out_ < 0 ? nullptr : shot_[out_].color; }
	ID3D11ShaderResourceView* depth() const { return out_ < 0 || !shot_[out_].deep ? nullptr : shot_[out_].depth.view; }
	/** the view that belongs to this picture */
	View view() const { return view_; }
	std::string takeLog();
	/** the game's drawing is not looked at any more (a replay ended) */
	void stop();
	void release();
	/** writes the next pictures into a folder: colours, depth, camera and cars (tools/montage_preview.cpp reads them) */
	void probe(int pictures, const std::string& folder = "") { probe_ = pictures, dumpTo_ = folder; }

private:
	struct Shot {
		ID3D11Texture2D* pic = nullptr;
		ID3D11ShaderResourceView* color = nullptr;
		rlcc::depth::Plain depth, few;
		rlcc::depth::Small back;
		std::deque<View> views;
		bool deep = false, waits = false;
		long long at = 0;  // which picture
	};
	static constexpr int kShots = 4;
	void find();
	bool gather(ID3D11DeviceContext* ctx, Shot& s);
	void learn();
	void ask(ID3D11DeviceContext* ctx, const rlcc::depth::Part& part, const std::deque<View>& views);
	void choose(ID3D11DeviceContext* ctx);
	bool settle(ID3D11DeviceContext* ctx, Shot& s, bool wait);
	void dump(ID3D11DeviceContext* ctx, const Shot& s);
	void drop();
	void dropShots();
	ID3D11Device* dev_ = nullptr;
	Shot shot_[kShots];
	rlcc::depth::Flat flat_;
	rlcc::depth::Small tries_[rlcc::depth::Flat::kMost];  // every copy of one picture, while the right one is looked for
	std::deque<View> triedViews_;
	bool found_ = false, sure_ = false;
	int out_ = -1, w_ = 0, h_ = 0, format_ = 0, looking_ = 0, probe_ = 0, told_ = 0;
	int delay_ = 1, fall_ = 1, stale_ = 0, empty_ = 0, bad_ = 0;
	float wide_ = 1;
	long long turn_ = 0, nextAt_ = 0, checkAt_ = 0;
	View view_;
	std::string log_, dumpTo_;
};

}  // namespace montage
