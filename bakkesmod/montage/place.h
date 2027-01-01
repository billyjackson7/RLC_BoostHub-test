// A made-up arena with a ball (and a car), drawn with its depth by the processor: the library's cards stand on it while
// no replay is open, and the pictures without the game are made with it (tools/montage_preview.cpp, montage_desk.cpp).
#pragma once

#include <algorithm>
#include <cmath>
#include <cstdint>
#include <vector>

#include "gpu.h"

namespace montage {

inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 norm(V3 a) { const float l = std::sqrt(dot(a, a)); return {a.x / l, a.y / l, a.z / l}; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }

/** the picture and its depth, seconds `at` after its start (car and ball fly on) */
inline void arena(int W, int H, View* to, std::vector<uint32_t>* color, std::vector<float>* depth, float at = 0, bool withCar = true) {
	View& v = *to;
	std::vector<uint32_t>& px = *color;
	std::vector<float>& dep = *depth;
	v = View{};
	v.tanX = std::tan(50 * 3.14159f / 180), v.tanY = v.tanX * H / W;
	Box car;
	car.c = {-300, 500 + at * 60, 420 + at * 20};
	car.x = norm({.25f + std::sin(at) * .1f, 1, .45f}), car.y = norm(cross({0, 0, 1}, car.x)), car.z = cross(car.x, car.y);
	if (car.z.z < 0) car.z = {-car.z.x, -car.z.y, -car.z.z};
	car.star = true;
	if (withCar) v.cars = {car};
	v.hasBall = true, v.ball = {-210 + at * 12, 800 + at * 70, 700 + std::sin(at) * 30};
	v.eye = {-330, 190 + at * 62, 500 + at * 18};
	v.fwd = norm({.15f, 1, .12f}), v.right = norm(cross({0, 0, 1}, v.fwd)), v.up = cross(v.fwd, v.right);
	v.right = {-v.right.x, -v.right.y, 0};
	if (v.up.z < 0) v.up = {-v.up.x, -v.up.y, -v.up.z};
	px.assign(size_t(W) * H, 0), dep.assign(size_t(W) * H, 0);
	for (int y = 0; y < H; y++)
		for (int x = 0; x < W; x++) {
			const float nx = (x + .5f) / W * 2 - 1, ny = 1 - (y + .5f) / H * 2;
			const V3 d{v.fwd.x + v.right.x * nx * v.tanX + v.up.x * ny * v.tanY, v.fwd.y + v.right.y * nx * v.tanX + v.up.y * ny * v.tanY, v.fwd.z + v.right.z * nx * v.tanX + v.up.z * ny * v.tanY};
			float best = 1e6f;
			// the night over the arena, its lamps, people on the stands
			const float up1 = d.z / std::sqrt(dot(d, d));
			V3 col{.03f + .05f * std::max(0.f, .5f - up1), .045f + .07f * std::max(0.f, .5f - up1), .1f + .16f * std::max(0.f, .5f - up1)};
			const auto noise = [](float a, float b) { const float q = std::sin(a * 127.1f + b * 311.7f) * 43758.5453f; return q - std::floor(q); };
			const auto plane = [&](V3 n, float at, int kind) {
				const float k = (at - dot(v.eye, n)) / dot(d, n);
				if (k <= 0 || k >= best) return;
				const V3 p{v.eye.x + d.x * k, v.eye.y + d.y * k, v.eye.z + d.z * k};
				if (std::fabs(p.x) > 4100 || std::fabs(p.y) > 5130 || p.z < -1 || p.z > 2050) return;
				best = k;
				const bool line = std::fmod(std::fabs(p.x), 1024.f) < 14 || std::fmod(std::fabs(p.y), 1024.f) < 14;
				if (kind == 0) {
					const bool wide = std::fabs(p.x) < 10 || std::fabs(p.y) < 10 || (std::fabs(std::hypot(p.x, p.y) - 1000) < 12);
					const float mow = std::fmod(std::fabs(p.y), 1024.f) < 512 ? 1.f : .82f, grain = .9f + .2f * noise(std::floor(p.x / 9), std::floor(p.y / 9)), dim = std::max(.35f, 1 - std::hypot(p.x - v.eye.x, p.y - v.eye.y) / 9000);
					col = line || wide ? V3{.75f * dim, .82f * dim, .78f * dim} : V3{.07f * mow * grain * dim, .25f * mow * grain * dim, .1f * mow * grain * dim};
				} else {
					// rows of people in the light of the pitch, a band of light over the boards
					const float along = kind == 1 ? p.y : p.x, h1 = p.z;
					if (h1 < 190) col = V3{.07f, .08f, .11f};
					else if (h1 < 215) col = kind == 1 ? V3{.25f, .55f, 1} : V3{1, .55f, .2f};
					else {
						const float who = noise(std::floor(along / 42), std::floor(h1 / 46)), fall = std::max(.12f, 1 - h1 / 2300);
						const V3 team = along > 0 ? V3{.5f, .26f, .1f} : V3{.1f, .24f, .55f};
						const float l = (.25f + .75f * who) * fall * (std::fmod(h1, 46.f) < 30 ? 1.f : .35f);
						col = V3{team.x * l, team.y * l, team.z * l};
					}
				}
			};
			plane({0, 0, 1}, 0, 0), plane({1, 0, 0}, 4096, 1), plane({1, 0, 0}, -4096, 1), plane({0, 1, 0}, 5120, 2), plane({0, 0, 1}, 2044, 1);
			{  // the ball
				const V3 o{v.eye.x - v.ball.x, v.eye.y - v.ball.y, v.eye.z - v.ball.z};
				const float a = dot(d, d), b = dot(o, d), c = dot(o, o) - 92 * 92, q = b * b - a * c;
				if (q > 0) {
					const float k = (-b - std::sqrt(q)) / a;
					if (k > 0 && k < best) {
						best = k;
						const V3 n = norm({o.x + d.x * k, o.y + d.y * k, o.z + d.z * k});
						const float l = .25f + .6f * std::max(0.f, n.z) + (std::fmod(std::fabs(n.x * 5 + n.z * 3), 1.f) < .12f ? .25f : 0);
						col = {l, l * .97f, l * .9f};
					}
				}
			}
			if (withCar) {
				// the car: boxes and round wheels in its own measure (ahead, right, up), lit from above
				struct Part {
					V3 at, half, c;
					bool round;
				};
				static const Part parts[] = {
				    {{0, 0, -5}, {56, 35, 6}, {.05f, .32f, .95f}, false}, {{30, 0, 1}, {27, 30, 3.5f}, {.07f, .38f, 1}, false}, {{-30, 0, 3}, {24, 32, 6}, {.05f, .3f, .9f}, false}, {{-8, 0, 10}, {23, 22, 7}, {.03f, .04f, .07f}, false}, {{-10, 0, 16}, {15, 19, 2}, {.07f, .38f, 1}, false},
				    {{-50, 0, 17}, {6, 36, 1.8f}, {.03f, .03f, .05f}, false}, {{-48, 24, 11}, {3, 2, 6}, {.03f, .03f, .05f}, false}, {{-48, -24, 11}, {3, 2, 6}, {.03f, .03f, .05f}, false}, {{-56.5f, 20, -1}, {1, 9, 2.5f}, {1, .15f, .1f}, false}, {{-56.5f, -20, -1}, {1, 9, 2.5f}, {1, .15f, .1f}, false},
				    {{-57, 0, -5}, {2, 9, 4}, {.9f, .95f, 1}, false}, {{34, 36, -9}, {14, 6, 14}, {.035f, .035f, .04f}, true}, {{34, -36, -9}, {14, 6, 14}, {.035f, .035f, .04f}, true}, {{-34, 37, -8}, {16, 7, 16}, {.035f, .035f, .04f}, true}, {{-34, -37, -8}, {16, 7, 16}, {.035f, .035f, .04f}, true}};
				const V3 o{v.eye.x - car.c.x, v.eye.y - car.c.y, v.eye.z - car.c.z};
				const V3 O{dot(o, car.x), dot(o, car.y), dot(o, car.z)}, D{dot(d, car.x), dot(d, car.y), dot(d, car.z)};
				for (const Part& q : parts) {
					const float a0[3] = {O.x - q.at.x, O.y - q.at.y, O.z - q.at.z}, b0[3] = {D.x, D.y, D.z}, h[3] = {q.half.x, q.half.y, q.half.z};
					V3 n{};
					float k = 1e9f;
					if (q.round) {
						float a = 0, b = 0, c = -1;
						for (int i = 0; i < 3; i++) a += b0[i] * b0[i] / (h[i] * h[i]), b += a0[i] * b0[i] / (h[i] * h[i]), c += a0[i] * a0[i] / (h[i] * h[i]);
						const float w = b * b - a * c;
						if (w <= 0) continue;
						k = (-b - std::sqrt(w)) / a, n = norm({(a0[0] + b0[0] * k) / (h[0] * h[0]), (a0[1] + b0[1] * k) / (h[1] * h[1]), (a0[2] + b0[2] * k) / (h[2] * h[2])});
					} else {
						float lo = 0, hi = 1e9f;
						int ax = 0;
						for (int i = 0; i < 3; i++) {
							float a = (-h[i] - a0[i]) / b0[i], b = (h[i] - a0[i]) / b0[i];
							if (a > b) std::swap(a, b);
							if (a > lo) lo = a, ax = i;
							hi = std::min(hi, b);
						}
						if (lo >= hi || lo <= 0) continue;
						k = lo;
						(ax == 0 ? n.x : ax == 1 ? n.y : n.z) = b0[ax] > 0 ? -1.f : 1.f;
					}
					if (k <= 0 || k >= best) continue;
					best = k;
					const float l = .4f + .5f * std::max(0.f, n.z) + .25f * std::max(0.f, -n.x) + .2f * std::fabs(n.y), shine = std::pow(std::max(0.f, n.z), 6.f) * .12f;
					col = {q.c.x * l + shine, q.c.y * l + shine, q.c.z * l + shine};
				}
			}
			dep[y * W + x] = best > 9e5f ? .999f : .999f - 9.99f / best;
			const auto b = [](float f) { return uint32_t(std::max(0.f, std::min(1.f, f)) * 255); };
			px[y * W + x] = 255u << 24 | b(col.x) << 16 | b(col.y) << 8 | b(col.z);
		}
}

}  // namespace montage
