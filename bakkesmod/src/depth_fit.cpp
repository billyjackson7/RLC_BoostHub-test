// The numbers behind depth.h: needs no Windows and no graphics card (the self test runs it).
#include "depth.h"

#include <algorithm>
#include <cmath>

namespace rlcc {
namespace depth {

Floor floorOf(const Point (&p)[3], float eye) {
	Floor f;
	const double x1 = p[1].x - p[0].x, y1 = p[1].y - p[0].y, z1 = p[1].inv - p[0].inv;
	const double x2 = p[2].x - p[0].x, y2 = p[2].y - p[0].y, z2 = p[2].inv - p[0].inv;
	const double det = x1 * y2 - x2 * y1;
	if (!(std::fabs(det) > 400.) || !(eye > 1.f)) return f;  // the three stand (nearly) in one line on the screen
	const double a = (z1 * y2 - z2 * y1) / det, b = (x1 * z2 - x2 * z1) / det;
	f.a = static_cast<float>(a), f.b = static_cast<float>(b);
	f.c = static_cast<float>(p[0].inv - a * p[0].x - b * p[0].y);
	f.eye = eye;
	f.ok = std::isfinite(f.a) && std::isfinite(f.b) && std::isfinite(f.c);
	return f;
}

float heightOf(const Scale& s, float depth, float inv, float eye) {
	const float iz = (depth - s.zFar) / s.zNear;
	return iz <= 1e-9f ? -1e9f : eye * (1.f - inv / iz);
}

float standing(const Scale& s, const std::vector<Sample>& body, float eye) {
	if (!s.ok || body.size() < 12) return -1.f;
	size_t n = 0;
	for (const Sample& b : body) {
		const float iz = (b.depth - s.zFar) / s.zNear;
		if (iz > 1.f / 3000.f && heightOf(s, b.depth, b.inv, eye) > 5.f) n++;
	}
	return static_cast<float>(n) / static_cast<float>(body.size());
}

bool inside(const std::vector<Spot>& o, float x, float y, float in) {
	const size_t n = o.size();
	if (n < 3) return false;
	int way = 0;
	for (size_t i = 0; i < n; i++) {
		const Spot &a = o[i], &b = o[(i + 1) % n];
		const float dx = b.x - a.x, dy = b.y - a.y, len = std::hypot(dx, dy);
		if (len < 1e-3f) continue;
		const float d = (dx * (y - a.y) - dy * (x - a.x)) / len;
		if (std::fabs(d) < in) return false;
		const int side = d > 0 ? 1 : -1;
		if (way && side != way) return false;
		way = side;
	}
	return way != 0;
}

int firstFull(const std::vector<float>& arena, const std::vector<float>& car) {
	const size_t n = std::min(arena.size(), car.size());
	float mostA = 0, mostC = -1;
	for (size_t i = 0; i < n; i++) mostA = std::max(mostA, arena[i]), mostC = std::max(mostC, car[i]);
	if (mostA <= 0) return -1;
	// (the very first one hardly ever has all of a car, and a few samples do not always show it)
	for (size_t i = 1; i < n; i++)
		if (arena[i] >= mostA * .9f && (mostC <= 0 || car[i] >= mostC * .96f)) return static_cast<int>(i);
	return arena[0] >= mostA * .9f && (mostC <= 0 || car[0] >= mostC * .96f) ? 0 : -1;
}

Scale fit(const std::vector<Sample>& s, float eye) {
	Scale best;
	const size_t n = s.size();
	if (n < 60) return best;
	size_t most = 0;
	uint32_t r = 12345;
	auto roll = [&r, n] { return static_cast<size_t>((r = r * 1664525u + 1013904223u) >> 8) % n; };
	auto agree = [eye](const Scale& c, const Sample& x) { return std::fabs(heightOf(c, x.depth, x.inv, eye)) < 1.5f; };
	for (int i = 0; i < 260; i++) {
		const Sample &a = s[roll()], &b = s[roll()];
		if (std::fabs(a.inv - b.inv) < 1e-5f) continue;
		Scale c;
		c.zNear = (a.depth - b.depth) / (a.inv - b.inv);
		c.zFar = a.depth - c.zNear * a.inv;
		// far away is 1 (or 0 when it is turned around); the picture begins a few units in front of the camera
		if (!(std::fabs(c.zNear) > .5f && std::fabs(c.zNear) < 200.f) || !(std::fabs(c.zFar) < .02f || std::fabs(c.zFar - 1.f) < .02f)) continue;
		size_t k = 0;
		for (const Sample& x : s) k += agree(c, x) ? 1 : 0;
		if (k > most) most = k, best = c;
	}
	if (!most) return best;
	// and once more through all that agree
	double sx = 0, sy = 0, sxx = 0, sxy = 0, m = 0;
	for (const Sample& x : s)
		if (agree(best, x)) sx += x.inv, sy += x.depth, sxx += double(x.inv) * x.inv, sxy += double(x.inv) * x.depth, m += 1;
	const double det = m * sxx - sx * sx;
	if (det > 1e-12) {
		best.zNear = static_cast<float>((m * sxy - sx * sy) / det);
		best.zFar = static_cast<float>((sy - best.zNear * sx) / m);
	}
	// Rocket League's own numbers are always these. Between blades of grass they only come out roughly, and the floor
	// would lie somewhere in the middle of the grass
	if (std::fabs(best.zFar - .999f) < .0025f && std::fabs(best.zNear + 9.99f) < 3.5f) best.zFar = .999f, best.zNear = -9.99f;
	best.share = static_cast<float>(most) / static_cast<float>(n);
	best.ok = most >= 40 && best.share >= .2f;
	return best;
}

}  // namespace depth
}  // namespace rlcc
