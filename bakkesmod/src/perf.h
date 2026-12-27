// Where the time of a picture goes: every part of ours that runs in each frame is timed, and the log says it once in
// a while (always when the game runs badly). A user's bakkesmod.log then shows what is slow on their PC.
// How even the pictures come (the slowest 1%, the pauses) is counted too: an average hides every stutter.
#pragma once

#include <atomic>
#include <cstdint>
#include <cstdio>
#include <string>

#include <windows.h>

namespace rlcc {
namespace perf {

enum Part { Tick, Scene, Input, Camera, Canvas, Slow200, Render, Stage, Depth, Page, Pad, Lock, Frame, Hud, Names, Parts };
constexpr const char* kNames[Parts] = {"tick", "scene", "input hook", "camera", "canvas", "5x/s", "render", "stage", "depth", "page", "controller", "waiting", "each frame", "hud", "names"};

struct Sum {
	std::atomic<int64_t> all{0}, worst{0};
	std::atomic<uint32_t> times{0};
};
inline Sum g_sum[Parts];
inline std::atomic<int64_t> g_last{0}, g_since{0}, g_worstGap{0}, g_stood{0};
inline std::atomic<uint32_t> g_pictures{0};

/** the times between two pictures, sorted into boxes of a quarter millisecond (the last one: everything longer) */
constexpr int kBoxes = 400;
constexpr double kBoxMs = 0.25, kPauseMs = 50.0;
/** the start of a match, measured on its own, ms */
constexpr int64_t kStartMs = 90000;
struct Spread {
	uint32_t box[kBoxes] = {};
	uint32_t n = 0, pauses = 0;
	void add(double t) {
		if (t < 0 || t >= 1000.0) return;  // a map loads
		int i = static_cast<int>(t / kBoxMs);
		box[i < kBoxes ? i : kBoxes - 1]++, n++;
		if (t >= kPauseMs) pauses++;
	}
	/** the time that this share of the pictures stays under, in ms */
	double at(double share) const {
		uint32_t want = static_cast<uint32_t>(share * n), seen = 0;
		for (int i = 0; i < kBoxes; i++) {
			seen += box[i];
			if (seen > want) return (i + 0.5) * kBoxMs;
		}
		return n ? kBoxes * kBoxMs : 0;
	}
};
inline Spread g_spread;  // game thread only

/** the steps of our five looks a second, one after the other: which one takes the time (game thread only) */
struct StepTime {
	const char* name = nullptr;
	int64_t all = 0, worst = 0;
};
inline StepTime g_steps[48];
inline const char* g_step = nullptr;
inline int64_t g_stepAt = 0;

inline int64_t ticks() {
	LARGE_INTEGER v;
	QueryPerformanceCounter(&v);
	return v.QuadPart;
}
inline double ms(int64_t t) {
	static const double k = [] {
		LARGE_INTEGER f;
		QueryPerformanceFrequency(&f);
		return 1000.0 / static_cast<double>(f.QuadPart);
	}();
	return static_cast<double>(t) * k;
}
inline void most(std::atomic<int64_t>& a, int64_t v) {
	int64_t was = a.load(std::memory_order_relaxed);
	while (was < v && !a.compare_exchange_weak(was, v, std::memory_order_relaxed)) {
	}
}

/** the step that begins now (nullptr: the last one is over); the one before it gets its time */
inline void step(const char* name) {
	const int64_t now = ticks();
	if (g_step)
		for (StepTime& s : g_steps) {
			if (s.name && s.name != g_step) continue;
			s.name = g_step, s.all += now - g_stepAt;
			if (s.worst < now - g_stepAt) s.worst = now - g_stepAt;
			break;
		}
	g_step = name, g_stepAt = now;
}

/** times what stands in its block */
class Scope {
public:
	explicit Scope(Part p) : p_(p), at_(ticks()) {}
	~Scope() {
		const int64_t t = ticks() - at_;
		g_sum[p_].all.fetch_add(t, std::memory_order_relaxed);
		g_sum[p_].times.fetch_add(1, std::memory_order_relaxed);
		most(g_sum[p_].worst, t);
	}
	Scope(const Scope&) = delete;
	Scope& operator=(const Scope&) = delete;

private:
	Part p_;
	int64_t at_;
};

/** once per picture of the game */
inline void picture() {
	const int64_t now = ticks(), was = g_last.exchange(now);
	if (!g_since.load()) g_since = now;
	if (was) most(g_worstGap, now - was), g_spread.add(ms(now - was));
	if (was && ms(now - was) >= 1000.0) g_stood += now - was;  // a map loads: no pictures, but not a slow PC either
	g_pictures++;
}

struct Report {
	double fps = 0, seconds = 0;
	double low = 0;      // pictures a second in the slowest 1%
	double middle = 0;   // the usual picture, ms
	uint32_t pauses = 0; // pictures that took 50 ms and more
	double ours = 0;     // BoostHub's part of a picture on the game's own thread, ms
	double worst = 0;    // its longest single one, ms
	std::string text, steps;
};
/** everything since the last call: pictures per second, and per part its milliseconds in one picture (and the worst call) */
inline Report take() {
	Report r;
	const int64_t now = ticks(), since = g_since.exchange(now);
	const uint32_t n = g_pictures.exchange(0);
	const double gap = ms(g_worstGap.exchange(0));
	r.seconds = since ? ms(now - since) / 1000.0 : 0;
	const double stood = ms(g_stood.exchange(0)) / 1000.0, ran = r.seconds - stood;
	r.fps = ran > 0.5 ? n / ran : 0;
	if (ran <= 0.5) r.seconds = 0;  // nothing to say about it
	const double slow = g_spread.at(.99);
	r.low = slow > 0 ? 1000.0 / slow : 0, r.middle = g_spread.at(.5), r.pauses = g_spread.pauses;
	g_spread = Spread{};
	char b[96];
	std::snprintf(b, sizeof b, "%.0f fps (longest wait %.0f ms), ms per picture:", r.fps, gap);
	r.text = b;
	for (int i = 0; i < Parts; i++) {
		const double all = ms(g_sum[i].all.exchange(0)), worst = ms(g_sum[i].worst.exchange(0));
		g_sum[i].times = 0;
		// (the whole tick, the canvas and the hooks beside it: the other parts stand inside of these)
		if (n && (i == Tick || i == Canvas || i == Hud || i == Names || i == Input || i == Camera)) r.ours += all / n, r.worst = r.worst < worst ? worst : r.worst;
		if (!n || all / n < .005) continue;
		std::snprintf(b, sizeof b, " %s %.2f (%.1f)", kNames[i], all / n, worst);
		r.text += b;
	}
	for (StepTime& s : g_steps) {
		if (s.name && n && (ms(s.all) / n >= .002 || ms(s.worst) >= 2.0)) {
			std::snprintf(b, sizeof b, " %s %.3f (%.1f)", s.name, ms(s.all) / n, ms(s.worst));
			r.steps += b;
		}
		s = StepTime{};
	}
	return r;
}

}  // namespace perf
}  // namespace rlcc
