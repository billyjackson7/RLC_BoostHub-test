// Mechanics training: what is on the screen (render thread; also tools/mech_preview.cpp, without the game).
// The look is the menu's in Rocket League (core/plugins/ingame/css/look.css): slate glass, coral for what you do,
// cyan for the perfect run, green and amber and red for how it was. Bahnschrift.
#pragma once

#include "imgui.h"

#include <string>
#include <vector>

#include "mech.h"

namespace rlcc {
namespace mech {

struct P2 {
	float x = 0.f, y = 0.f;
};
/** one face of a car on the screen */
struct Face2 {
	P2 p[4];
	int n = 4;
	float away = 0.f;   // how far away: the far ones first
	float light = 1.f;  // 0..1
	uint8_t part = 0;   // 0 body, 1 glass, 2 wheel, 3 light
};
/** the faces of a car turned to the eye, far to near. `project`: a point of the world to the screen, false: behind it */
template <typename Project>
void carFaces(V3 pos, V3 f, V3 u, V3 eye, float scale, Project project, std::vector<Face2>* out);

/** the car model: corners in the car's frame (uu) */
struct Face3 {
	V3 p[4];
	V3 n;
	uint8_t part;
};
const std::vector<Face3>& carModel();

struct Fonts {
	ImFont* big = nullptr;    // Bahnschrift, about 40 px
	ImFont* text = nullptr;   // Bahnschrift, about 22 px
};

enum class Pad { Xbox, PlayStation, Keys };

/** everything one picture needs: made by the game thread */
struct View {
	bool on = false;
	Trainer t;
	In mine;              // what the player holds
	V3 f{1, 0, 0}, u{0, 0, 1};  // how the car lies, seen from the run's start (forward, right, up)
	int wheels = 4;
	float speed = 0.f;
	int64_t now = 0;      // real time, ms
	bool de = true;
	Pad pad = Pad::Xbox;
	std::string key[4];   // the keys of menu, restart, demo, speed (shown when it is a keyboard)
	std::string jump, roll, boost, throttle;  // what the player has them on
	std::vector<Face2> ghost;
	P2 ghostTag;
	bool ghostShows = false;
	std::vector<P2> way;  // where the ball flies, as dots from near to far
	bool wayGoal = false; // and that is into the goal
	P2 meet;              // where the car meets it
	float meetR = 0.f;    // (0: nothing to show)
	P2 mark;              // over the player's car
	bool markShows = false;
};

/** kept between pictures: what moves softly */
struct Anim {
	float menu = 0.f;
	int step = -1;
	int64_t stepAt = 0;
};

void draw(ImDrawList* dl, const Fonts& fonts, const View& v, Anim& a, float W, float H);

// ------------------------------------------------------------------ the template

template <typename Project>
void carFaces(V3 pos, V3 f, V3 u, V3 eye, float scale, Project project, std::vector<Face2>* out) {
	const V3 r = cross(u, f);  // (the game's axes are left-handed: right = up x forward)
	const auto turn = [&](V3 p) { return V3{f.x * p.x + r.x * p.y + u.x * p.z, f.y * p.x + r.y * p.y + u.y * p.z, f.z * p.x + r.z * p.y + u.z * p.z}; };
	for (const Face3& m : carModel()) {
		Face2 o;
		V3 mid, at[4];
		bool seen = true;
		for (int i = 0; i < 4; i++) {
			const V3 d = turn(m.p[i]);
			at[i] = {pos.x + d.x * scale, pos.y + d.y * scale, pos.z + d.z * scale};
			mid = {mid.x + at[i].x * .25f, mid.y + at[i].y * .25f, mid.z + at[i].z * .25f};
		}
		const V3 n = turn(m.n), to{eye.x - mid.x, eye.y - mid.y, eye.z - mid.z};
		if (dot(n, to) <= 0.f) continue;
		for (int i = 0; i < 4 && seen; i++) seen = project(at[i], &o.p[i]);
		if (!seen) continue;
		o.away = dot(to, to);
		const V3 sun{.35f, -.45f, .82f};
		o.light = .38f + .62f * (.5f + .5f * dot(n, sun));
		o.part = m.part;
		out->push_back(o);
	}
}
/** far to near */
void sortFaces(std::vector<Face2>* faces);

}  // namespace mech
}  // namespace rlcc
