// Decals that move, in the game: which of them are worn by a car somebody sees, and the way to the thread that draws.
//
// wraps_game.cpp puts a decal on the cars as it always did: its still picture. For one that moves, the texture with the
// colours is one the graphics card can draw into, and here it gets its picture anew for every picture of the game
// (anim_gpu.cpp). Material and pointers stay as they are. Whatever goes wrong ends with the still picture and one line in
// the log.
//
// Our place in the game's drawing is a function it calls many times a picture (pictures_game.cpp); the first call after
// a new picture began does the work, all others go through.
#include "imgui.h"

#include "plugin.h"
#include "anim_gpu.h"
#include "perf.h"
#include "util.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <mutex>

#include "bakkesmod/wrappers/includes.h"

#include <windows.h>
#include <d3d11.h>

namespace rlcc {

void picturesEach(void (*fn)(void*));  // pictures_game.cpp
void picturesKeep();

namespace {
constexpr int64_t kSettleMs = 120;     // a fresh texture gets its pixels a moment after it is there
constexpr float kCarLong = 130.f;      // a car is about so long: only for how fine a line can be from afar

struct Shared {
	std::mutex mx;                     // held while the decals are drawn, too: no texture goes away under it
	std::vector<anim::Want> wants;
	std::vector<std::string> failed;
	std::string log;
	anim::Times times;
	bool stop = false;
	anim::Painter painter;             // only the thread that draws touches it, and the last step of unloading
} g;
std::atomic<uint32_t> g_picture{0};
std::atomic<double> g_seconds{0};
bool g_on = false;                     // game thread: ours is in the game's drawing

void each(void* context) {
	static uint32_t last = 0;
	static bool inside = false;        // what we draw calls the same function again
	const uint32_t now = g_picture.load(std::memory_order_acquire);
	if (inside || now == last) return;
	last = now, inside = true;
	{
		std::lock_guard<std::mutex> lk(g.mx);
		if (g.stop) g.painter.release(), g.stop = false;
		else g.painter.draw(static_cast<ID3D11DeviceContext*>(context), g.wants, g_seconds.load(), &g.failed);
		g.log += g.painter.takeLog();
	}
	inside = false;
	picturesKeep();  // the game's runtime puts its own functions back, once a picture at least
}
}  // namespace

/** is this car in the picture? The game notes when it drew a thing last */
bool RLCareerCore::carSeen(void* car, void* mesh) {
	void* world = reflect_->object(car, "WorldInfo");
	const int clock = world ? reflect_->property(world, "TimeSeconds") : -1;
	float now = 0.f, last = 0.f;
	if (clock <= 0 || !uobj::get(world, static_cast<size_t>(clock), &now)) return true;
	for (void* o : {mesh, car}) {
		const int at = reflect_->property(o, "LastRenderTime");
		if (at > 0 && uobj::get(o, static_cast<size_t>(at), &last) && last > 0.f) return now - last < .25f;
	}
	return true;  // this Rocket League does not say: then it is
}

/** the hub's "live-numbers": how many goals the player has scored in all ({ goals }; below 0: nobody knows) */
void RLCareerCore::handleLiveNumbers(const Json& c) { animGoals_ = c.has("goals") ? c["goals"].asInt(-1) : -1; }

/**
 * What a decal may show of the car that wears it: its boost, its speed, its goals in this match, and of the player's own
 * all goals. The hub counts a match when it is over, so until then this match's goals come on top of what it said before it.
 */
void RLCareerCore::animLive(CarWrapper& car, float* live) {
	BoostWrapper boost = car.GetBoostComponent();
	live[1] = boost.IsNull() ? 0.f : std::max(0.f, std::min(1.f, boost.GetCurrentBoostAmount()));
	const Vector v = car.GetVelocity();
	live[2] = std::max(0.f, std::min(1.f, std::sqrt(v.X * v.X + v.Y * v.Y + v.Z * v.Z) / 2200.f));
	PriWrapper pri = car.GetPRI(), me = localPri();
	const int scored = pri.IsNull() ? 0 : std::max(0, pri.GetMatchGoals());
	live[3] = static_cast<float>(scored);
	live[0] = -1.f;
	if (pri.IsNull() || me.IsNull() || me.memory_address != pri.memory_address || animGoals_ < 0) return;
	if (where_ != Where::Offline || !scored || animBefore_ < 0) animBefore_ = animGoals_;
	live[0] = static_cast<float>(where_ == Where::Offline ? std::max(animGoals_, animBefore_ + scored) : animGoals_);
}

/** once a picture, after wrapsFrame: what moves in the next one */
void RLCareerCore::animFrame(int64_t now) {
	if (animOut_ && now > animOut_) animOut_ = 0, picturesEach(nullptr);
	bool any = false;
	for (const auto& kv : wrapPics_) any = any || kv.second.moves;
	if (!any && !g_on) return;

	const bool look = now >= animLookAt_;  // the textures behind them are looked at again five times a second
	if (look) animLookAt_ = now + 200;
	std::vector<anim::Want> wants;
	std::vector<ID3D11Texture2D*> gone;
	CameraWrapper cam = gameWrapper->GetCamera();
	const bool eye = !cam.IsNull();
	const Vector from = eye ? cam.GetLocation() : Vector(0, 0, 0);
	const Vector2 screen = gameWrapper->GetScreenSize();
	const float point = eye && screen.X > 0 ? 2.f * std::tan(std::max(20.f, std::min(140.f, cam.GetFOV())) * 3.14159265f / 360.f) / static_cast<float>(screen.X) / kCarLong : 0.f;
	for (auto& [key, pic] : wrapPics_) {
		if (!pic.moves) continue;
		if (!pic.colour || now - pic.madeAt < kSettleMs) continue;
		if (look || !pic.d3d) {
			auto* t = alive(pic.colour) ? static_cast<ID3D11Texture2D*>(d3dOf(pic.colour)) : nullptr;
			if (t && t != pic.d3d) {
				if (pic.d3d) logLine("BoostHub: Rocket League made the texture of a decal that moves anew");
				gone.push_back(static_cast<ID3D11Texture2D*>(pic.d3d)), pic.d3d = t;
			} else if (t) t->Release();
		}
		if (!pic.d3d) continue;
		anim::Want w;
		w.key = key, w.texture = static_cast<ID3D11Texture2D*>(pic.d3d), w.moves = pic.moves, w.draw = false;
		float nearest = 1e9f;
		for (const auto& [address, car] : wrapCars_) {
			if (car.wears != key || car.seenAt != now) continue;  // (seenAt: it is in the arena in this very picture)
			CarWrapper c(address);
			if (!carSeen(reinterpret_cast<void*>(address), car.mesh)) continue;
			w.draw = true;
			const Vector at = c.GetLocation();
			const float x = at.X - from.X, y = at.Y - from.Y, z = at.Z - from.Z;
			const float away = std::sqrt(x * x + y * y + z * z);
			if (away < nearest) nearest = away, animLive(c, w.live);
		}
		w.soft = eye && nearest < 1e8f ? point * nearest : 0.f;
		wants.push_back(std::move(w));
	}

	std::string log;
	std::vector<std::string> failed;
	const bool idle = wants.empty();
	{
		std::lock_guard<std::mutex> lk(g.mx);
		g.wants = std::move(wants);
		log.swap(g.log), failed.swap(g.failed);
	}
	for (ID3D11Texture2D* t : gone)
		if (t) t->Release();
	for (const std::string& key : failed) {
		const auto it = wrapPics_.find(key);
		if (it != wrapPics_.end()) it->second.moves.reset();  // the still picture from now on
	}
	for (size_t at = 0; at < log.size();) {
		const size_t to = std::min(log.find('\n', at), log.size());
		if (to > at) logLine("BoostHub: " + log.substr(at, to - at));
		at = to + 1;
	}
	g_seconds = perf::ms(perf::ticks()) / 1000.0;
	if (!idle) animUsedAt_ = now, animCost(now);
	if (!g_on) {
		if (idle) return;
		g_on = true, animOut_ = 0;
		picturesEach(&each);
	} else if (idle && now - animUsedAt_ > 3000) {
		return animStop();  // the game's drawing is its own again
	}
	g_picture.fetch_add(1, std::memory_order_release);
	picturesKeep();
}

/**
 * The player's own car gets the whole picture, the others' half of each side: a quarter of the work, and they are seen
 * from afar. A decal the player wears, too, is worked out once. On a PC that cannot keep up it goes down step by step.
 */
wraps::Ref RLCareerCore::animRef(const wraps::Ref& ref, bool mine) {
	wraps::Ref r = ref;
	const int level = animBudget_.level();
	if (level >= 3 || (level >= 1 && !mine)) {
		r.anim.clear(), r.map.clear(), r.design.clear();
		return r;
	}
	r.halfSize = level >= 2;
	if (mine || r.halfSize) return r;
	const auto whole = wrapPics_.find(r.key());
	if (whole == wrapPics_.end() || whole->second.failed || nowMs() - whole->second.usedAt > 2000) r.halfSize = true;
	return r;
}

/** what they need on this PC: too much twice in a row, and it is less from now on; the hub says it once */
void RLCareerCore::animCost(int64_t now) {
	if (now < animCostAt_) return;
	animCostAt_ = now + 5000;
	anim::Times t;
	{
		std::lock_guard<std::mutex> lk(g.mx);
		t = g.painter.peekTimes();
	}
	const uint32_t n = t.measured - std::min(t.measured, animSeen_);
	const double ms = n ? (t.gpuMs - animSpent_) / n : 0;
	animSeen_ = t.measured, animSpent_ = t.gpuMs;
	if (!animBudget_.hear(ms, n)) return;
	const int level = animBudget_.level();
	char b[200];
	std::snprintf(b, sizeof b, "BoostHub: decals that move take %.1f ms a picture on this graphics card: %s", ms, level == 1 ? "the others' stand still now" : level == 2 ? "yours is worked out smaller now" : "all stand still now");
	logLine(b);
	for (auto& kv : wrapCars_) kv.second.mesh = nullptr;  // everybody's is looked at again
	Json p = Json::object();
	p.set("level", level);
	box_.sendEvent("decals-slow", p);
}

/** a decal goes back to the game (wrapsForget): nothing draws into its texture any more */
void RLCareerCore::animDrop(WrapPic& pic) {
	pic.moves.reset();
	if (!pic.d3d) return;
	auto* t = static_cast<ID3D11Texture2D*>(pic.d3d);
	pic.d3d = nullptr;
	{
		std::lock_guard<std::mutex> lk(g.mx);
		g.wants.erase(std::remove_if(g.wants.begin(), g.wants.end(), [t](const anim::Want& w) { return w.texture == t; }), g.wants.end());
	}
	t->Release();  // (the painter holds one of its own until its next picture)
}

/** out of the game's drawing, with every still picture back */
void RLCareerCore::animStop() {
	if (!g_on && !(unloading_ && animOut_)) return;
	g_on = false;
	{
		std::lock_guard<std::mutex> lk(g.mx);
		g.wants.clear();
		g.stop = true;
	}
	g_picture.fetch_add(1, std::memory_order_release);
	picturesKeep();
	if (!unloading_) {
		animOut_ = nowMs() + 500;  // the thread that draws does it with its next picture, then animFrame takes us out
		return;
	}
	Sleep(120);
	picturesEach(nullptr);
	Sleep(60);  // a call that is on its way through ours
	std::lock_guard<std::mutex> lk(g.mx);
	g.painter.release();
}

/** how long the graphics card takes for them, for the log; "" while nothing moves */
std::string RLCareerCore::animReport() {
	anim::Times t;
	size_t n;
	{
		std::lock_guard<std::mutex> lk(g.mx);
		t = g.painter.takeTimes(), n = g.painter.count();
	}
	if (!t.drawn) return "";
	char b[200];
	std::snprintf(b, sizeof b, "%zu decal(s) move, %.1f of them in sight, drawn %u times: graphics card %.3f ms a picture (longest %.2f), processor %.3f ms (%.2f)", n, static_cast<double>(t.decals) / t.drawn, t.drawn, t.gpuMs, t.gpuWorst, t.cpuMs, t.cpuWorst);
	return b;
}

}  // namespace rlcc
