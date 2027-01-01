// BoostHub's own goal explosion in the game (goalfx.h draws it). A goal of the user's in free play, in a match this PC
// hosts or in a friend's: the ball falls into the hole, and the game's own explosion of this goal stays unseen. Off
// unless switched on (rlcc_goalfx), and never on Rocket League's servers. And behind our menu, in the goal the camera looks
// at, as long as the menu shows one (goalfx_look.h): only the picture, nothing in the arena moves for it.
#include "imgui.h"

#include "goalfx.h"
#include "plugin.h"
#include "util.h"

#include <chrono>
#include <cmath>
#include <cstring>

#include <windows.h>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
using Lock = std::lock_guard<std::recursive_mutex>;
constexpr float kUnreal = 3.14159265f / 32768.f;
constexpr int64_t kKeepMs = 8000;  // the pictures it is made of are given back so long after the last one
goalfx::V3 v3(Vector v) { return {v.X, v.Y, v.Z}; }

// what the thread that draws has in hand (goalfx::Painter lives on that thread alone)
struct Draw {
	goalfx::Painter painter;
	std::shared_ptr<const goalfx::Program> program;
	int64_t last = 0;
	std::string log;
	depth::Mask* mask = nullptr;
	void* screen = nullptr;  // the texture the screen shows
	bool late = false;       // the callback is asked to draw
} g_draw;
std::atomic<bool> g_stop{false}, g_stopped{false};

// the newest picture of the show, from the game's thread
std::mutex g_mx;
goalfx::Frame g_frame;
bool g_show = false;

/** on the thread that draws, into what the context draws into now */
void drawGoalFx(ID3D11DeviceContext* ctx) {
	if (g_stop || !g_draw.program || !g_draw.late) return;
	goalfx::Frame f;
	{
		std::lock_guard<std::mutex> lk(g_mx);
		if (!g_show) return;
		f = g_frame;
	}
	f.depth = g_draw.mask ? static_cast<ID3D11ShaderResourceView*>(g_draw.mask->view()) : nullptr;
	g_draw.painter.draw(ctx, *g_draw.program, f);
	g_draw.log += g_draw.painter.takeLog();
}
}  // namespace

bool RLCareerCore::goalFxHere() const { return where_ == Where::Freeplay || menuHere(); }

void RLCareerCore::goalFxLoad() {
	g_stop = false, g_stopped = false;
	cvarManager->registerCvar("rlcc_goalfx_kind", "boosthub", "BoostHub: which goal explosion: boosthub, or rk-<season>-<rank 0 to 7>", true);
	cvarManager->registerCvar("rlcc_goalfx", "0", "BoostHub: BoostHub's own explosion after your goals (free play, offline matches, with friends)", true, true, 0, true, 1);
	cvarManager->registerCvar("rlcc_goalfx_light", "0", "BoostHub: the goal explosion asks less of the graphics card", true, true, 0, true, 1);
	cvarManager->registerNotifier("rlcc_goalfx_test", [this](std::vector<std::string>) {
		if (!goalFxHere()) return logLine("rlcc_goalfx_test: only in free play or an offline match");
		CameraWrapper cam = gameWrapper->GetCamera();
		if (cam.IsNull()) return;
		const float yaw = cam.GetRotation().Yaw * kUnreal;
		goalFxStart({0, std::sin(yaw) < 0 ? -5200.f : 5200.f, 200.f}, "a test");
	}, "BoostHub: BoostHub's goal explosion in the goal you look at", PERMISSION_OFFLINE);

	// Explode(Goal, where, scorer): the ball is still where it went in
	gameWrapper->HookEventWithCaller<ActorWrapper>("Function TAGame.Ball_TA.Explode", [this](ActorWrapper ball, void* params, std::string) {
		fxMine_ = false;
		if (!goalFxOn() || igOn_ || ball.IsNull() || !params || !uobjReady()) return;
		void* pri = nullptr;
		for (size_t at = 0; at < 64 && !pri; at += 8) {
			void* o = nullptr;
			if (uobj::read(static_cast<uint8_t*>(params) + at, &o, sizeof o) && o && reflect_->isA(o, "PRI_TA")) pri = o;
		}
		PriWrapper me = localPri(), by(reinterpret_cast<uintptr_t>(pri));
		if (me.IsNull() || (pri ? me.memory_address != by.memory_address : where_ != Where::Freeplay)) return;
		fxMine_ = true;
		goalFxStart(v3(ball.GetLocation()), "a goal");
	});
	gameWrapper->HookEventWithCallerPost<ActorWrapper>("Function TAGame.Ball_TA.Explode", [this](ActorWrapper ball, void*, std::string) {
		if (fxMine_) goalFxQuiet(ball);
		fxMine_ = false;
	});
}

/** which show: "boosthub" or "rk-7-2" (season 7, gold); once: only to look at, the worn one comes back after it */
void RLCareerCore::goalFxPick(const std::string& kind, bool once) {
	int show = 0, rank = 0;
	if (sscanf_s(kind.c_str(), "rk-%d-%d", &show, &rank) != 2 || !goalfx::hasShow(show) || rank < 0 || rank > 7) show = rank = 0;
	CVarWrapper worn = cvarManager->getCvar("rlcc_goalfx_kind");
	if (once && fxBack_.empty()) fxBack_ = worn ? worn.getStringValue() : "boosthub";
	if (!once && worn) fxBack_.clear(), worn.setValue(show ? kind : std::string("boosthub"));
	if (show == fxShowNo_ && rank == fxRank_) return;
	fxShowNo_ = show, fxRank_ = rank, fxSince_ = 0;
	Lock lk(mx_);
	fxProgram_.reset();  // (one that is being made goes on beside the game: goalFxReady keeps them all)
}

void RLCareerCore::handleGoalFx(const Json& c) {
	if (c.has("pick")) goalFxPick(c["pick"].asString(), c["show"].asBool());
	if (c.has("pick") && !c["show"].asBool() && fxSee_.on() && c["pick"].asString() != fxSee_.kind()) goalFxPick(fxSee_.kind(), true);  // another one is worn now, the menu still looks at this one
	if (c.has("on")) cvarManager->getCvar("rlcc_goalfx").setValue(c["on"].asBool() ? 1 : 0);
	if (c.has("light")) cvarManager->getCvar("rlcc_goalfx_light").setValue(c["light"].asBool() ? 1 : 0);
	if (c.has("look")) goalFxSee(c["look"].asString(), false);
	if (c["show"].asBool() && igOn_) goalFxSee(c.has("pick") ? c["pick"].asString() : std::string("boosthub"), true);
	else if (c["show"].asBool()) fxLook_ = 1;
	if (c["test"].asBool()) cvarManager->executeCommand("rlcc_goalfx_test", false);
	if (where_ == Where::Freeplay && (c["aim"].asBool() || c["shoot"].asBool() || c["inside"].asBool())) {  // a real goal to look at: the car before the goal, the ball flies in
		ServerWrapper sw = gameWrapper->GetGameEventAsServer();
		BallWrapper ball = sw.IsNull() ? BallWrapper(0) : sw.GetBall();
		CarWrapper car = gameWrapper->GetLocalCar();
		if (c["aim"].asBool() && !car.IsNull()) car.SetLocation(Vector(-560.f, 700.f, 17.f)), car.SetRotation(Rotator(0, 15400, 0)), car.SetVelocity(Vector(90.f, 1000.f, 0));  // it rolls: the camera goes behind it
		if (c["inside"].asBool() && !car.IsNull()) car.SetLocation(Vector(0.f, fxAt_.y < 0 ? -4700.f : 4700.f, 17.f)), car.SetRotation(Rotator(0, fxAt_.y < 0 ? 16384 : -16384, 0)), car.SetVelocity(Vector(0.f, 0.f, 0.f));  // in the goal the bomb falls into
		if (c["shoot"].asBool() && !ball.IsNull()) ball.SetLocation(Vector(150.f, 4200.f, 260.f)), ball.SetVelocity(Vector(0.f, 2600.f, 160.f));
	}
}

bool RLCareerCore::goalFxOn() {
	CVarWrapper c = cvarManager->getCvar("rlcc_goalfx");
	return c && c.getBoolValue() && goalFxHere();
}

/** the shaders, beside the game: they take a second or two, once. Nobody waits for them: who goes through the ranks is on the next one already */
void RLCareerCore::goalFxReady() {
	static bool first = true;
	if (first && !fxShowNo_ && fxBack_.empty()) {  // Rocket League was opened again: the one that was worn
		first = false;
		CVarWrapper worn = cvarManager->getCvar("rlcc_goalfx_kind");
		if (worn) goalFxPick(worn.getStringValue(), false);
	}
	if (fxMaking_.valid()) {
		if (fxMaking_.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
		const auto made = fxMaking_.get();
		std::string why;
		if (!goalfx::good(*made, &why)) logLine("goal explosion: " + why);
		fxMade_[fxMakingKey_] = made;
	}
	const int want = fxShowNo_ * 8 + fxRank_;
	if (!fxProgram_) {
		const auto it = fxMade_.find(want);
		if (it != fxMade_.end()) {
			Lock lk(mx_);
			fxProgram_ = it->second;
		}
	}
	int next = fxProgram_ ? -1 : want;
	// while one is looked at, its neighbours: the next press shows them at once
	if (next < 0 && fxSee_.on() && fxShowNo_)
		for (int r : {fxRank_ + 1, fxRank_ - 1})
			if (next < 0 && r >= 0 && r < 8 && !fxMade_.count(fxShowNo_ * 8 + r)) next = fxShowNo_ * 8 + r;
	if (next < 0) return;
	fxMakingKey_ = next;
	fxMaking_ = std::async(std::launch::async, [show = next / 8, rank = next % 8] { return goalfx::program(show, rank); });
}

void RLCareerCore::goalFxStart(goalfx::V3 ball, const char* why) {
	goalFxReady();
	if (!fxLetters_) fxLetters_ = std::make_shared<goalfx::Letters>(goalfx::letters(L"BOOSTHUB", 5));
	Lock lk(mx_);
	fxHit_ = false;
	fxAt_ = goalfx::centre(ball), fxPlaced_ = false;
	fxSeed_ = static_cast<float>(nowMs() % 977) * .013f;
	CVarWrapper light = cvarManager->getCvar("rlcc_goalfx_light");
	fxLight_ = light && light.getBoolValue();
	fxSince_ = nowMs();
	if (why) logLine(std::string("goal explosion: ours, after ") + why);
}

/** the menu looks at one ("" at none any more): it goes off in the goal before the camera, again and again, behind the menu */
void RLCareerCore::goalFxSee(const std::string& kind, bool once) {
	if (kind == fxSee_.kind() && !once) return fxSee_.order(kind, nowMs());
	if (kind.empty() && !fxSee_.on()) return;
	if (!kind.empty()) goalFxPick(kind, true), logLine("goal explosion: the menu looks at " + kind);
	fxSee_.order(kind, nowMs(), once);
	fxSince_ = 0;
	if (kind.empty() && !fxBack_.empty()) goalFxPick(std::string(fxBack_), false);  // the one that is worn
}

/** every frame, before the picture's camera is taken: does a round begin behind the menu? */
void RLCareerCore::goalFxSeeTick(int64_t now) {
	const bool menu = igOn_ && igScene_ && where_ == Where::Freeplay;
	// (said once a picture, never "no" in between: the thread that draws looks at it at any moment)
	if (!fxSee_.on()) return void(fxBehind_ = false);
	igMoves(900);  // the background does not stand still as a picture meanwhile
	goalFxReady();
	const goalfx::V3 goal{0.f, igFwd_.y < 0 ? -5200.f : 5200.f, 200.f};
	const bool stands = menu && showroom_ && !igAway_ && dist_ > 0.f;
	const bool view = stands && igDirector_.still(now, 0) && goalfx::sees({igEye_.x, igEye_.y, igEye_.z}, {igFwd_.x, igFwd_.y, igFwd_.z}, goal);
	const auto what = fxSee_.tick(now, menu, fxProgram_ && goalfx::good(*fxProgram_), view);
	if (what == goalfx::Look::Do::End) {
		fxBehind_ = false, fxSince_ = 0;
		if (!fxBack_.empty()) goalFxPick(std::string(fxBack_), false);
		return;
	}
	if (fxSince_ && !view) fxSince_ = 0;  // the camera goes somewhere else
	if (what == goalfx::Look::Do::Start) goalFxStart(goal, nullptr);
	fxBehind_ = stands;
}

/** every frame, from the canvas: the camera this very picture is drawn with */
void RLCareerCore::goalFxCanvas() {
	const int64_t now = nowMs();
	goalFxSeeTick(now);
	if (fxMaking_.valid()) goalFxReady();
	const bool behind = fxBehind_;
	bool on = fxSince_ && now - fxSince_ < static_cast<int64_t>(goalfx::kEnd * 1000), near_ = on;
	if (fxSince_ && (!on || !goalFxHere() || (igOn_ && !behind))) fxSince_ = 0, on = false;
	if (behind) near_ = true;  // the arena's depth is known before the first round
	else if (!on && goalFxOn()) {
		goalFxReady();
		// the arena's depth is looked for while the ball comes near a goal, so it is known when it goes in
		ServerWrapper sw = where_ == Where::Freeplay || where_ == Where::Offline ? gameWrapper->GetGameEventAsServer() : gameWrapper->GetCurrentGameState();
		BallWrapper ball = sw.IsNull() ? BallWrapper(0) : sw.GetBall();
		near_ = !ball.IsNull() && std::fabs(ball.GetLocation().Y) > 2600.f;
	}
	CameraWrapper cam = near_ ? gameWrapper->GetCamera() : CameraWrapper(0);
	goalfx::Frame::Body bodies[12];
	int count = 0;
	if (on) {
		ServerWrapper sw = where_ == Where::Freeplay || where_ == Where::Offline ? gameWrapper->GetGameEventAsServer() : gameWrapper->GetCurrentGameState();
		if (!sw.IsNull()) {
			ArrayWrapper<CarWrapper> cars = sw.GetCars();
			for (int i = 0; i < cars.Count() && count < 10; i++) {
				CarWrapper c = cars.Get(i);
				if (!c.IsNull()) bodies[count++] = {v3(c.GetLocation()), 125.f};
			}
			BallWrapper ball = sw.GetBall();
			if (!ball.IsNull() && !behind && now - fxSince_ > 3000) bodies[count++] = {v3(ball.GetLocation()), 110.f};
		}
	}
	Lock lk(mx_);
	fxNear_ = near_ && !cam.IsNull(), fxShow_ = fxNear_ && on;
	if (!fxShow_) {
		std::lock_guard<std::mutex> own(g_mx);
		g_show = false;
	}
	if (!fxNear_) return;
	const Vector2 size = gameWrapper->GetScreenSize();
	const float w = static_cast<float>(size.X), h = static_cast<float>(size.Y);
	if (behind) {
		// the menu's own view: it stands only in the camera's cache (showroom.cpp, writeCameraCache), the wrapper does not know it
		fxCam_ = goalfx::camera({igEye_.x, igEye_.y, igEye_.z}, std::asin(std::max(-1.f, std::min(1.f, igFwd_.z))), std::atan2(igFwd_.y, igFwd_.x), 0.f, 2.f * std::atan(tanHalf_), w, h);
	} else {
		const Rotator r = cam.GetRotation();
		fxCam_ = goalfx::camera(v3(cam.GetLocation()), r.Pitch * kUnreal, r.Yaw * kUnreal, r.Roll * kUnreal, cam.GetFOV() * 3.14159265f / 180.f, w, h);
	}
	if (on && !fxShowNo_ && now - fxSince_ > static_cast<int64_t>(goalfx::kNova * 1000)) {
		const goalfx::Place p = goalfx::place(fxCam_, fxAt_, fxLetters_ ? fxLetters_->aspect() : 1.f);
		fxPlace_ = fxPlaced_ ? goalfx::follow(fxPlace_, p, static_cast<float>(now - fxPlaceAt_) / 1000.f) : p;
		fxPlaced_ = true, fxPlaceAt_ = now;
	}
	if (!fxShow_) return;
	std::lock_guard<std::mutex> own(g_mx);
	g_frame.t = static_cast<float>(now - fxSince_) / 1000.f, g_frame.seed = fxSeed_, g_frame.cam = fxCam_, g_frame.at = fxAt_, g_frame.name = fxPlace_;
	g_frame.letters = fxPlaced_ ? fxLetters_ : nullptr;
	g_frame.quality = fxLight_ ? 0 : 1;
	if (fxShowNo_) goalfx::wear(&g_frame, fxRank_);
	else if (g_frame.rank >= 0) {
		const goalfx::Frame own;
		std::copy(own.hot, own.hot + 3, g_frame.hot), std::copy(own.mid, own.mid + 3, g_frame.mid), std::copy(own.deep, own.deep + 3, g_frame.deep), g_frame.rank = -1;
	}
	std::copy(bodies, bodies + 12, g_frame.bodies), g_frame.count = count;
	g_show = true;
}

/** "See it in Rocket League" from the hub's own window while the player is in free play: once, in the goal ahead */
void RLCareerCore::goalFxLook(int64_t now) {
	if (fxLook_ == 1) {
		cvarManager->executeCommand("rlcc_goalfx_test", false);
		fxLook_ = 2, fxLookAt_ = now + static_cast<int64_t>(goalfx::kEnd * 1000) + 500;
	} else if (fxLook_ == 2 && now >= fxLookAt_) {
		fxLook_ = 0;
		if (!fxBack_.empty() && !fxSee_.on()) goalFxPick(std::string(fxBack_), false);
	}
}

/** the bomb of season 10: whoever stands in the goal is blown to bits. Only where this PC plays the match itself */
void RLCareerCore::goalFxDemo() {
	if (where_ != Where::Freeplay && where_ != Where::Offline) return;
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	if (sw.IsNull()) return;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	int n = 0;
	for (int i = 0; i < cars.Count(); i++) {
		CarWrapper c = cars.Get(i);
		if (c.IsNull()) continue;
		const Vector at = c.GetLocation();
		if (std::fabs(at.X) < 1150.f && std::fabs(at.Y) > 4250.f && (at.Y < 0) == (fxAt_.y < 0) && at.Z < 900.f) c.Demolish(), n++;
	}
	if (n) logLine("goal explosion: the bomb took " + std::to_string(n) + " car(s) with it");
}

void RLCareerCore::goalFxTick(int64_t now) {
	goalFxLook(now);
	if (fxShowNo_ == 10 && fxSince_ && !fxHit_ && !fxSee_.on() && now - fxSince_ > static_cast<int64_t>(goalfx::novaAt(10) * 1000)) fxHit_ = true, goalFxDemo();
	bool want, over;
	{
		Lock lk(mx_);
		want = fxNear_ && !ed_.menuOpen && fxOpens_ < 6 && now - fxOpenAt_ > 1000;
		over = !fxNear_ && !fxHolds_ && fxOpens_;
		if (want) fxOpens_++, fxOpenAt_ = now;
		if (over) fxOpens_ = 0;
	}
	if (want) showNoticeWindow();
	else if (over) closeNoticeWindowIfDone();
}

/** render thread, under mx_, before everything else of ours */
void RLCareerCore::renderGoalFx() {
	const int64_t now = nowMs();
	if (g_stop) {
		if (!g_stopped) g_draw.painter.release(), g_draw.program.reset(), g_stopped = true;
		return;
	}
	if (!g_draw.log.empty()) logLine(g_draw.log), g_draw.log.clear();
	if (!fxNear_ && !fxShow_) {
		if (g_draw.last && now - g_draw.last > kKeepMs) {
			double mean = 0, worst = 0;
			if (g_draw.painter.takeTimes(&mean, &worst)) {
				char b[96];
				snprintf(b, sizeof b, "goal explosion: %.2f ms a picture on the graphics card, %.2f at most", mean, worst);
				logLine(b);
			}
			g_draw.painter.release(), g_draw.last = 0, fxHolds_ = false;
			if (!showroom_ || igMask_.wholes()) igMask_.release();
		}
		return;
	}
	ImGuiIO& io = ImGui::GetIO();
	g_draw.last = now, fxHolds_ = true;
	g_draw.program = fxProgram_;
	const bool behind = fxBehind_;  // our menu is drawn later in this picture, over it
	g_draw.mask = behind || (!showroom_ && !igOn_) ? &igMask_ : nullptr;
	if (behind || !showroom_) {
		// this picture's HUD began without us (another way the game draws it): then over it, better than not at all
		const bool late = fxShow_ && fxProgram_ && !(g_draw.mask && igMask_.asked());
		if (late || !g_draw.screen) {
			ImDrawList* dl = ImGui::GetBackgroundDrawList();
			dl->AddRectFilled(ImVec2(0, 0), ImVec2(1, 1), 0x01000000);  // ImGui leaves a list out that has nothing but a call
			dl->AddCallback([](const ImDrawList*, const ImDrawCmd*) {
				ID3D11DeviceContext* ctx = nullptr;
				if (auto* v = static_cast<ID3D11ShaderResourceView*>(ImGui::GetIO().Fonts->TexID)) goalfx::contextOf(v, &ctx);
				if (!ctx) return;
				g_draw.screen = goalfx::targetOf(ctx);
				drawGoalFx(ctx);
				goalfx::letGo(ctx);
			}, nullptr);
		}
		g_draw.late = late;
	}
	if (g_draw.mask) {
		igMask_.whole(io.Fonts->TexID, io.DisplaySize.x, io.DisplaySize.y, g_draw.screen, [](void* ctx) { g_draw.late = true, drawGoalFx(static_cast<ID3D11DeviceContext*>(ctx)); });
		const std::string said = igMask_.takeLog();
		if (!said.empty()) logLine(said);
	}
}

void RLCareerCore::goalFxUnload() {
	g_stop = true;
	for (int i = 0; i < 30 && !g_stopped; i++) Sleep(10);  // the thread that draws gives its things back itself
	if (fxMaking_.valid()) fxMaking_.wait();
}

/** the game's own explosion of this goal: unseen and unheard */
void RLCareerCore::goalFxQuiet(ActorWrapper ball) {
	void* fx = reflect_->object(reinterpret_cast<void*>(ball.memory_address), "Explosion");
	if (!fx) return;
	// an Explosion_X: it has a way to be silent of its own, and the effect is an actor beside it
	uint8_t none[64] = {};
	reflect_->call(fx, "MuteExplosion", none, sizeof none);
	if (void* actor = reflect_->object(fx, "FXActor")) {
		FXActorWrapper a(reinterpret_cast<uintptr_t>(actor));
		a.StopAllEffects();
		a.SetHidden2(true);
	} else {
		logLine("goal explosion: the game's has no effect yet");
	}
}

}  // namespace rlcc
