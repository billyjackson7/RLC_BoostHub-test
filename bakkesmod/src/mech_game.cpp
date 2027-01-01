// Mechanics training, the game's side (mech.h has the lessons and the judge, mech_draw.h the picture): free play only.
//
// Every step of the physics (Car_TA.SetVehicleInput, before the step) the trainer gets the car and the player's controls
// and says what goes into the car: the player's own, those of the demo, or in the step by step mode the right ones, as
// long as the player holds the right thing. When it is the player's turn the world stands still (mechPace), and the
// controls are read from the player's controller object instead.
// Everything that is changed is given back at the end: the time, the boost, the ball's place.
//
// The core's command "mechanics": { on, lesson, settings, progress } ; its event "mechanics": what a run was, and the
// whole state (settings and progress), which is kept in mechanics.json here too, so it also works without the hub.
#include "imgui.h"

#include "plugin.h"
#include "fonts.h"
#include "pads.h"
#include "util.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "bakkesmod/wrappers/GuiManagerWrapper.h"
#include "bakkesmod/wrappers/AIControllerWrapper.h"
#include "bakkesmod/wrappers/ControllerWrapper.h"
#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

using Lock = std::lock_guard<std::recursive_mutex>;

namespace {
constexpr float kUnit = 182.0444f;     // a degree in the game's angles
constexpr float kBeside = 230.f;       // the perfect run's car: this far to the right
constexpr int64_t kComesMs = 90000;    // free play was asked for: how long it may take to load

mech::V3 v3(const Vector& v) { return {v.X, v.Y, v.Z}; }
Vector vec(mech::V3 v) { return Vector(v.x, v.y, v.z); }

/** the axes of a rotation as the game has them */
void axes(const Rotator& r, mech::V3* f, mech::V3* right, mech::V3* u) {
	const float k = 3.14159265f / 32768.f, sp = std::sin(r.Pitch * k), cp = std::cos(r.Pitch * k), sy = std::sin(r.Yaw * k), cy = std::cos(r.Yaw * k), sr = std::sin(r.Roll * k), cr = std::cos(r.Roll * k);
	*f = {cp * cy, cp * sy, sp};
	*right = {sr * sp * cy - cr * sy, sr * sp * sy + cr * cy, -sr * cp};
	*u = {-(cr * sp * cy + sr * sy), cy * sr - cr * sp * sy, cr * cp};
}

/** and back: nose and roof as the game turns a car */
Rotator rotation(mech::V3 f, mech::V3 u) {
	const mech::V3 r = mech::cross(u, f);
	const float k = 32768.f / 3.14159265f;
	return Rotator(static_cast<int>(std::asin(std::max(-1.f, std::min(1.f, f.z))) * k), static_cast<int>(std::atan2(f.y, f.x) * k), static_cast<int>(std::atan2(-r.z, u.z) * k));
}

mech::In from(const ControllerInput& c) {
	mech::In in;
	in.throttle = c.Throttle, in.steer = c.Steer, in.pitch = c.Pitch, in.yaw = c.Yaw, in.roll = c.Roll;
	in.jump = c.Jump, in.boost = c.ActivateBoost || c.HoldingBoost, in.slide = c.Handbrake;
	return in;
}
void into(const mech::In& in, ControllerInput* c) {
	c->Throttle = in.throttle, c->Steer = in.steer, c->Pitch = in.pitch, c->Yaw = in.yaw, c->Roll = in.roll;
	// the flip's direction has places of its own: forward is +, and the side is whatever turns it, yaw or roll
	const float side = std::fabs(in.yaw) > std::fabs(in.roll) ? in.yaw : in.roll;
	c->DodgeForward = -in.pitch, c->DodgeStrafe = side;
	c->Jump = in.jump, c->ActivateBoost = in.boost, c->HoldingBoost = in.boost, c->Handbrake = in.slide;
}

const char* const kPadKeys[] = {"XboxTypeS_DPad_Up", "XboxTypeS_DPad_Left", "XboxTypeS_DPad_Down", "XboxTypeS_DPad_Right"};
const char* const kKbKeys[] = {"Up", "Left", "Down", "Right"};
/** a key of the game as a button says it */
std::string shortKey(const std::string& k, bool ps, bool de) {
	static const struct {
		const char *key, *xbox, *ps;
	} list[] = {{"XboxTypeS_A", "A", "X"},           {"XboxTypeS_B", "B", "O"},           {"XboxTypeS_X", "X", "\xE2\x96\xA1"},     {"XboxTypeS_Y", "Y", "\xE2\x96\xB3"},
	            {"XboxTypeS_LeftShoulder", "LB", "L1"}, {"XboxTypeS_RightShoulder", "RB", "R1"}, {"XboxTypeS_LeftTrigger", "LT", "L2"}, {"XboxTypeS_RightTrigger", "RT", "R2"},
	            {"XboxTypeS_LeftTriggerAxis", "LT", "L2"}, {"XboxTypeS_RightTriggerAxis", "RT", "R2"}, {"XboxTypeS_LeftThumbStick", "L3", "L3"}, {"XboxTypeS_RightThumbStick", "R3", "R3"}};
	for (const auto& l : list)
		if (k == l.key) return ps ? l.ps : l.xbox;
	static const struct {
		const char *key, *de, *en;
	} kb[] = {{"Up", "Hoch", "Up"},
	          {"Down", "Runter", "Down"},
	          {"Left", "Links", "Left"},
	          {"Right", "Rechts", "Right"},
	          {"LeftMouseButton", "Maus L", "Mouse L"},
	          {"RightMouseButton", "Maus R", "Mouse R"},
	          {"LeftShift", "Shift", "Shift"},
	          {"LeftControl", "Strg", "Ctrl"},
	          {"SpaceBar", "Leer", "Space"}};
	for (const auto& l : kb)
		if (k == l.key) return de ? l.de : l.en;
	return k.size() > 6 ? std::string() : k;
}
}  // namespace

// ------------------------------------------------------------------ on and off

void RLCareerCore::mechLoad() {
	if (auto text = readText(box_.dir() / L"mechanics.json")) {
		const Json j = Json::parse(*text);
		if (j.isObject()) mech_.read(j);
	}
	cvarManager->registerNotifier(
	    "rlcc_train",
	    [this](std::vector<std::string> args) {
		    const std::string a = args.size() > 1 ? args[1] : "";
		    if (a == "off") return mechStop("console");
		    if (a == "robot") return void(mechRobot_ = args.size() > 2 ? std::atoi(args[2].c_str()) : 1);
		    if (a == "key" && args.size() > 2) return void(mech_.key(static_cast<mech::Key>(std::atoi(args[2].c_str())), nowMs()));
		    if (a == "mode" && args.size() > 2) return void(mech_.settings.mode = static_cast<mech::Mode>(std::max(0, std::min(mech::kModes - 1, std::atoi(args[2].c_str())))));
		    if (a == "log") return void(mechLog_ = !mechLog_);
		    if (a == "hands") {
			    PlayerControllerWrapper me = gameWrapper->GetPlayerController();
			    if (args.size() > 2 && !me.IsNull()) me.ToggleJump(args[2] == "1"), me.ToggleBoost(args[2] == "1");
			    const mech::In in = mechHands();
			    char b[160];
			    std::snprintf(b, sizeof b, "mechanics: hands throttle %.2f steer %.2f pitch %.2f yaw %.2f roll %.2f jump %d boost %d slide %d, pace %.2f", in.throttle, in.steer, in.pitch, in.yaw, in.roll, in.jump, in.boost, in.slide, mechPaceIs_);
			    logLine(b);
			    CarWrapper c = gameWrapper->GetLocalCar();
			    if (!c.IsNull()) {
				    const Vector l = c.GetLocation(), g = mechGhost_ ? CarWrapper(mechGhost_.load()).GetLocation() : Vector(0, 0, 0);
				    std::snprintf(b, sizeof b, "mechanics: car %.0f %.0f %.0f, ghost %.0f %.0f %.0f, run %.3f, steps %d, twice %d", l.X, l.Y, l.Z, g.X, g.Y, g.Z, mech_.runTime(), mechSteps_, mechTwice_);
				    logLine(b);
			    }
			    return;
		    }
		    const int l = mech::lessonById(a);
		    mechStart(l < 0 ? mech_.index() : l);
	    },
	    "BoostHub: mechanics training in free play [half-1 .. half-4, speed-, air-, wall-, reset-, off]", PERMISSION_ALL);
}

void RLCareerCore::handleMechanics(const Json& c) {
	// a test from outside: the console command, nothing else
	if (const std::string run = c["run"].str(""); run.rfind("rlcc_train", 0) == 0 && run.find_first_of(";\"\n") == std::string::npos) return cvarManager->executeCommand(run, false);
	if (c["state"].isObject()) {
		// another PC, or a fresh BakkesMod: what the hub kept (never over what is here)
		bool any = false;
		for (int i = 0; i < mech::kLessons; i++) any = any || mech_.progress(i).tries > 0;
		if (!any && !mech_.on()) mech_.read(c["state"]), mechSave();
	}
	if (c["keys"].isObject()) {
		for (int i = 0; i < 4; i++) {
			static const char* const names[] = {"menu", "restart", "demo", "speed"};
			const std::string p = c["keys"]["pad"][names[i]].str(""), k = c["keys"]["kb"][names[i]].str("");
			if (keys::validKey(p)) mechPad_[i] = p;
			if (keys::validKey(k)) mechKb_[i] = k;
		}
		mechKeyIds_.clear();
	}
	if (c["settings"].isObject()) mech_.settings.read(c["settings"]), mechSave();
	if (!c.has("on")) return;
	if (!c["on"].asBool()) return mechStop("the hub asked");
	const int l = mech::lessonById(c["lesson"].str(""));
	mechStart(l < 0 ? mech_.index() : l);
}

/** now, or as soon as free play is there (the menu steps aside by itself) */
void RLCareerCore::mechStart(int lesson) {
	mechWant_ = lesson;
	mechWantAt_ = nowMs();
	mechOpened_ = false;
	if (!mech_.on()) mechBack_ = false;
}

void RLCareerCore::mechStop(const char* why) {
	mechWant_ = -1;
	if (!mech_.on()) return;
	mechSave();
	mech_.stop();
	mechGhostAway();
	mechGhostTries_ = 0;
	mechPace(1.f);
	mechPaceIs_ = 1.f;
	{
		Lock lk(mx_);
		mechView_ = mech::View{};
	}
	mechOn_ = false;
	updateInputHook();
	if (where_ == Where::Freeplay) {
		CarWrapper car = gameWrapper->GetLocalCar();
		if (!car.IsNull()) {
			BoostWrapper b = car.GetBoostComponent();
			if (!b.IsNull()) b.SetCurrentBoostAmount(1.f);
		}
	}
	logLine(std::string("mechanics: off, ") + why);
	Json e = Json::object();
	e.set("off", true);
	e.set("state", mech_.json());
	box_.sendEvent("mechanics", e);
	if (mechBack_ && igFree_) igFreeAsk_ = 0;  // the menu comes back
	mechBack_ = false;
	closeNoticeWindowIfDone();
}

void RLCareerCore::mechSave() { writeTextAtomic(box_.dir() / L"mechanics.json", mech_.json().dump()); }

// ------------------------------------------------------------------ the game's time

/**
 * 0: the world stands. The game never makes a picture shorter than half a thousandth of a second, so next to no time is still
 * a sixth of the speed at 360 pictures a second (measured 2027-01-01): instead only the player's controller goes on
 * (WorldInfo.bPlayersOnly), cars, ball and physics do not move at all, and the buttons are still heard.
 */
void RLCareerCore::mechPace(float pace) {
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	if (sw.IsNull() || !uobjReady()) return;
	void* w = reflect_->object(reinterpret_cast<void*>(sw.memory_address), "WorldInfo");
	if (!w) return;
	const bool stands = pace <= 0.f;
	for (const char* f : {"bPlayersOnly", "bPlayersOnlyPending"})
		if (reflect_->flag(w, f) == (stands ? 0 : 1)) reflect_->setFlag(w, f, stands);
	if (stands) return;
	float is = 1.f;
	const int off = reflect_->property(w, "TimeDilation");
	if (off > 0) uobj::get(w, static_cast<size_t>(off), &is);
	if (std::fabs(is - pace) < pace * .02f) return;
	struct {
		float v;
		uint8_t rest[60];
	} a{pace, {}};
	reflect_->call(w, "SetTimeDilation", &a, sizeof a);
}

// ------------------------------------------------------------------ what the player holds

mech::In RLCareerCore::mechHands() {
	if (mechRobot_) return mechRobotHands();
	PlayerControllerWrapper pc = gameWrapper->GetPlayerController();
	if (pc.IsNull()) return mech::In{};
	return from(pc.GetVehicleInput());
}

/** for a test without hands: 1 does what is asked at once (too early, mostly), 2 drives the recorded run */
mech::In RLCareerCore::mechRobotHands() {
	mech::In in;
	const mech::Want w = mech_.want();
	if (mechRobot_ == 2 && !mech_.guided() && mech_.phase() == mech::Phase::Run) {
		mech::Frame g;
		mech::ghostAt(mech_.spot().track, mech_.runTime(), mech_.settings.side, &g);
		return g.in;
	}
	const int64_t t = nowMs();
	const bool half = mech_.current().move == mech::Move::Half;
	in.throttle = w.back || (half && mech_.phase() == mech::Phase::Ready) ? -1.f : 1.f, in.boost = mech_.current().move == mech::Move::Speed || w.boost;
	if (w.step != mechRobotStep_) mechRobotStep_ = w.step, mechRobotAt_ = t;
	if (mech_.phase() == mech::Phase::Ready || (mech_.waits() && t - mechRobotAt_ < 700)) return in;
	if (w.stick) in.pitch = -w.y, in.yaw = w.roll ? 0.f : w.x, in.roll = w.roll ? w.x : 0.f;
	if (w.jump) in.jump = w.keeps || t / 60 % 2 == 0;
	return in;
}

// ------------------------------------------------------------------ every picture

void RLCareerCore::mechFrame(int64_t now) {
	if (mechWant_ >= 0) {
		if (now - mechWantAt_ > kComesMs) mechWant_ = -1, logLine("mechanics: free play did not come");
		// the hub's menu stands in free play: it steps aside, and is back when the training ends
		else if (igOn_ && igMine_ && !igFree_ && where_ == Where::Freeplay) mechBack_ = true, igFreeAsk_ = 1;
		// Rocket League's main menu: free play opens (the hub's menu opens its own by itself)
		else if (where_ == Where::Menu && !igWant_ && !mechOpened_ && now - mechWantAt_ > 300) {
			mechOpened_ = true;
			gameWrapper->ExecuteUnrealCommand("start EuroStadium_P?Game=TAGame.GameInfo_Tutorial_TA?GameTags=Freeplay");
		} else if (where_ == Where::Freeplay && !igOn_ && !showroom_ && !ed_.open && now - freeplayAt_ > 900 && !gameWrapper->GetLocalCar().IsNull()) {
			const int l = mechWant_;
			mechWant_ = -1;
			mech_.start(l, now);
			mechOn_ = true;
			mechCar_ = 0;
			mechPhys_ = -1.f;
			mechBinds();
			updateInputHook();
			logLine(std::string("mechanics: on, ") + mech_.current().id);
		}
	}
	if (!mech_.on()) return;
	if (where_ != Where::Freeplay) return mechStop("free play is over");
	if (igOn_ || showroom_ || ed_.open) return mechStop("something else is in front");
	CarWrapper car = gameWrapper->GetLocalCar();
	if (car.IsNull()) return;
	if (mech_.leaving()) return mechStop("the player ended it");
	if (car.memory_address != mechCar_) {
		// another car (a look was put on, the player reset free play): from the start
		if (mechCar_) mech_.pick(mech_.index(), now);
		mechCar_ = car.memory_address;
	}
	const mech::In mine = mechHands();
	const bool ran = mech_.phase() == mech::Phase::Run;
	mech_.frame(now, mine);
	if (mechLog_ && ran && mech_.phase() == mech::Phase::Result) {
		const mech::Verdict& r = mech_.judge().verdict();
		char b[160];
		std::snprintf(b, sizeof b, "mech result %s%s: %s %d at %d, time %.2f, %s", mech_.current().id, mech_.demo() ? " demo" : "", r.goal ? "clean goal" : r.clean ? "clean" : "fault", static_cast<int>(r.fault), static_cast<int>(r.where), r.time, lang_de() ? "de" : "en");
		cvarManager->log(b);
	}
	mechGhostCar(now);
	mechGhostHold();
	if (mech_.phase() == mech::Phase::Ready) mechPlace(car);
	const float pace = mech_.pace();
	mechPace(pace);
	mechPaceIs_ = pace;
	Json told;
	if (mech_.takeResult(&told)) {
		mechSave();
		box_.sendEvent("mechanics", told);
		fpTouches_++;  // counts as real training for the day's blocks (training_game.cpp)
	}
	// our window has to be open for the drawing; loading and the player's own menus close it
	if (now - mechWindowAt_ > 700) mechWindowAt_ = now, showNoticeWindow();
	mechShow(car, mine, now);
}

/** the car on its spot, still, on its wheels (or in the air, where the lesson begins there); the ball where it belongs */
void RLCareerCore::mechPlace(CarWrapper& car) {
	const mech::Spot& s = mech_.spot();
	const bool fresh = mech_.takePlace();
	if (fresh) {
		mechHit_ = false;
		DodgeComponentWrapper d = car.GetDodgeComponent();
		if (!d.IsNull() && d.GetbActive()) d.SetActive(0);
		BoostWrapper b = car.GetBoostComponent();
		if (!b.IsNull()) b.SetCurrentBoostAmount(s.boost / 100.f);  // (a kickoff before this one left less)
	}
	Vector at = vec(s.pos);
	if (!fresh && !s.air) at.Z = std::max(14.f, std::min(24.f, car.GetLocation().Z));  // (the springs find their height)
	car.SetLocation(at);
	car.SetRotation(s.air ? rotation(s.f, s.u) : Rotator(0, static_cast<int>(s.yaw * kUnit), 0));
	car.SetVelocity(Vector(0, 0, fresh || s.air ? 0.f : std::min(0.f, car.GetVelocity().Z)));
	car.SetAngularVelocity(Vector(0, 0, 0), false);
	mechBall(true);
}

void RLCareerCore::mechBall(bool place) {
	const mech::Spot& s = mech_.spot();
	mech::V3 push;
	const bool thrown = !place && mech_.takeThrow(&push);
	if (!place && !thrown && !mech_.ballHeld(mechHit_)) return;
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	BallWrapper ball = sw.IsNull() ? BallWrapper(0) : sw.GetBall();
	if (ball.IsNull()) return;
	if (!thrown) ball.SetLocation(vec(s.ball));
	ball.SetVelocity(thrown ? vec(push) : Vector(0, 0, 0));
	ball.SetAngularVelocity(Vector(0, 0, 0), false);
}

// ------------------------------------------------------------------ the perfect run as a car

/** false: nothing to show now */
bool RLCareerCore::mechGhostNow(mech::V3* at, mech::V3* f, mech::V3* u, mech::V3* vel) {
	if (!mech_.on() || !mech_.settings.ghost || mech_.demo()) return false;
	const mech::Phase ph = mech_.phase();
	const float t = ph == mech::Phase::Run ? mech_.runTime() : ph == mech::Phase::Ready ? 0.f : mech_.runTime() + static_cast<float>(nowMs() - mech_.since()) / 1000.f;
	mech::Frame g, n;
	if (!mech::ghostAt(mech_.spot().track, t, mech_.side(), &g)) return false;
	mech::ghostAt(mech_.spot().track, t + .02f, mech_.side(), &n);
	const mech::Spot& s = mech_.spot();
	const float a = s.yaw * 3.14159265f / 180.f, c = std::cos(a), k = std::sin(a);
	const auto world = [&](mech::V3 q) { return mech::V3{q.x * c - q.y * k, q.x * k + q.y * c, q.z}; };
	const bool own = s.beside.y != 0.f;
	mech::V3 p = world({g.pos.x, g.pos.y + (own ? 0.f : kBeside), g.pos.z});
	if (own) {
		// along the wall before it, not in it; from the jump on it moves over to the side, or it would be right in front
		const float x = std::max(0.f, std::min(1.f, (t - mech::ghostJumps(s.track)) / .45f)), k = x * x * (3.f - 2.f * x);
		p.x += s.beside.x + (s.besideAir.x - s.beside.x) * k, p.y += s.beside.y + (s.besideAir.y - s.beside.y) * k;
	}
	*at = {p.x + s.pos.x, p.y + s.pos.y, p.z};
	*f = world(g.f), *u = world(g.u);
	*vel = ph == mech::Phase::Run && !mech_.waits() ? world({(n.pos.x - g.pos.x) * 50.f, (n.pos.y - g.pos.y) * 50.f, (n.pos.z - g.pos.z) * 50.f}) : mech::V3{};
	return true;
}

void RLCareerCore::mechGhostCar(int64_t now) {
	const bool want = mech_.settings.ghost;
	if (!want) return mechGhostAway();
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	CarWrapper me = gameWrapper->GetLocalCar();
	if (sw.IsNull() || me.IsNull()) return;
	// is it (still) there? one is enough: a second one (from before the plugin was loaded anew) goes
	uintptr_t found = 0;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	for (int i = 0; i < cars.Count(); i++) {
		CarWrapper c = cars.Get(i);
		if (c.IsNull() || c.memory_address == me.memory_address) continue;
		PriWrapper p = c.GetPRI();
		if (p.IsNull() || !p.GetbBot()) continue;
		const std::string name = p.GetPlayerName().ToString();
		if (name != "PERFEKT" && name != "PERFECT") continue;
		if (!found || c.memory_address == mechGhost_) std::swap(found, c.memory_address);
		if (!c.memory_address || now - mechGhostAt_ < 500) continue;
		ControllerWrapper who(c.GetAIController().memory_address);
		if (who.memory_address) mechGhostAt_ = now, sw.RemovePlayer(who);
	}
	if (found != mechGhost_) {
		mechGhost_ = found;
		if (found) {
			CarWrapper g(found);
			mechGhostHid_ = false;
			mechGhostTint_ = 0, mechGhostTintAt_ = now;
			PrimitiveComponentWrapper box = g.GetCollisionComponent();
			if (uobjReady() && box.memory_address) {
				// nobody runs into it, and it into nobody
				uint32_t off[4] = {0, 0, 0, 0};
				reflect_->call(reinterpret_cast<void*>(box.memory_address), "SetBlockRigidBody", off, sizeof off);
			}
			logLine("mechanics: the perfect run has a car");
		}
	}
	// its colour: the car's parts come a moment later and bring their own, so it is said again a few times
	if (found && mechGhostTint_ < 12 && now >= mechGhostTintAt_) {
		mechGhostTint_++, mechGhostTintAt_ = now + (mechGhostTint_ < 6 ? 250 : 1000);
		CarWrapper(found).SetCarColor(LinearColor(.02f, .62f, .85f, 1.f), LinearColor(.35f, .9f, 1.f, 1.f));
	}
	if (!found && mechGhostTries_ < 3 && now - mechGhostAt_ > 2500) {
		mechGhostAt_ = now, mechGhostTries_++;
		sw.SpawnBot(me.GetLoadoutBody(), lang_de() ? "PERFEKT" : "PERFECT");
	}
}

void RLCareerCore::mechGhostHold() {
	if (!mechGhost_) return;
	CarWrapper g(mechGhost_.load());
	mech::V3 at, f, u, v;
	if (!mechGhostNow(&at, &f, &u, &v)) {
		// out of sight: under the roof (under the pitch the game takes a car away and makes a new one)
		if (!mechGhostHid_) g.SetHidden2(1), mechGhostHid_ = true;
		g.SetLocation(Vector(0, 4700, 1850)), g.SetVelocity(Vector(0, 0, 0));
		return;
	}
	if (mechGhostHid_) g.SetHidden2(0), mechGhostHid_ = false;
	g.SetLocation(vec(at));
	g.SetRotation(rotation(f, u));
	g.SetVelocity(vec(v));
	g.SetAngularVelocity(Vector(0, 0, 0), false);
}

void RLCareerCore::mechGhostAway() {
	const uintptr_t was = mechGhost_.exchange(0);
	if (!was || where_ != Where::Freeplay) return;
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	if (sw.IsNull()) return;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	for (int i = 0; i < cars.Count(); i++) {
		CarWrapper c = cars.Get(i);
		if (c.IsNull() || c.memory_address != was) continue;
		ControllerWrapper who(c.GetAIController().memory_address);
		if (who.memory_address) sw.RemovePlayer(who);
		else c.Destroy();
		logLine("mechanics: the perfect run's car is gone");
		return;
	}
}

// ------------------------------------------------------------------ every step of the physics

/** `in`: the controls of this step, the player's; what the car shall do is written over them */
void RLCareerCore::mechInput(CarWrapper& car, ControllerInput* in) {
	const mech::In mine = mechRobot_ ? mechRobotHands() : from(*in);
	const bool was = mechHeld_;
	mechHeld_ = mech_.held();
	if (mechHeld_ || mech_.menu() || mech_.waits()) {
		std::memset(in, 0, sizeof *in);
		if (mechHeld_) mechPlace(car);
		return;
	}
	if (was) {
		// off it goes, as fast as the lesson starts
		const mech::Spot& s = mech_.spot();
		const float a = s.yaw * 3.14159265f / 180.f;
		car.SetVelocity(s.air ? vec(s.vel) : Vector(std::cos(a) * s.speed, std::sin(a) * s.speed, 0.f));
		mechPhys_ = -1.f;
	}
	mech::Look k;
	const float at = car.GetPhysicsTime();
	k.dt = mechPhys_ >= 0.f && at > mechPhys_ && at - mechPhys_ < .05f ? at - mechPhys_ : 1.f / 120.f;
	if (mechPhys_ >= 0.f && at == mechPhys_) mechTwice_++;
	mechPhys_ = at, mechSteps_++;
	k.pos = v3(car.GetLocation()), k.vel = v3(car.GetVelocity()), k.w = v3(car.GetAngularVelocity());
	axes(car.GetRotation(), &k.f, &k.r, &k.u);
	k.wheels = car.GetNumWheelWorldContacts();
	k.touch = std::max(k.wheels, car.GetNumWheelContacts());
	k.hit = mechHit_;
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	BallWrapper ball = sw.IsNull() ? BallWrapper(0) : sw.GetBall();
	k.ball = ball.IsNull() ? mech_.spot().ball : v3(ball.GetLocation());
	if (!ball.IsNull()) k.ballVel = v3(ball.GetVelocity());
	const mech::In out = mech_.step(k, mine);
	into(out, in);
	mechOut_ = out;
	mechBall(false);
	if (mech_.spot().boost < 99.f) {
		BoostWrapper b = car.GetBoostComponent();
		if (!b.IsNull()) b.SetCurrentBoostAmount(mech_.boostLeft() / 100.f);
	}
	if (mech_.waits()) {
		mechPace(0.f);  // at once: not one step more
		std::memset(in, 0, sizeof *in);
	}
	if (mechLog_ && mech_.phase() == mech::Phase::Run) {
		char b[420];
		const mech::Marks& m = mech_.judge().marks();
		std::snprintf(b, sizeof b, "mech %.3f dt %.4f pos %.0f %.0f %.0f v %.0f %.0f %.0f f %.2f %.2f %.2f u %.2f w %d %d hit %d ball %.0f %.0f %.0f bv %.0f %.0f %.0f in %.1f p%.1f y%.1f r%.1f j%d b%d | raw p%.1f y%.1f r%.1f | j %.2f f %.2f c %.2f r %.2f l %.2f 2 %.2f t %.2f b %.2f x %.2f s %.2f", mech_.runTime(), k.dt, k.pos.x, k.pos.y, k.pos.z,
		              k.vel.x, k.vel.y, k.vel.z, k.f.x, k.f.y, k.f.z, k.u.z, k.wheels, k.touch, k.hit, k.ball.x, k.ball.y, k.ball.z, k.ballVel.x, k.ballVel.y, k.ballVel.z, out.throttle, out.pitch, out.yaw, out.roll, out.jump, out.boost, mine.pitch, mine.yaw, mine.roll, m.jump, m.flip, m.cancel, m.roll, m.land, m.second, m.turn, m.fly, m.touch, m.shot);
		cvarManager->log(b);
	}
}

// ------------------------------------------------------------------ buttons

/** what the player has the car's controls on, for the signs on the screen */
void RLCareerCore::mechBinds() {
	SettingsWrapper st = gameWrapper->GetSettings();
	const auto find = [](const std::vector<std::pair<std::string, std::string>>& list, std::initializer_list<const char*> names) {
		for (const char* n : names)
			for (const auto& [key, action] : list)
				if (action == n && !key.empty() && key != "None") return key;
		return std::string();
	};
	const auto pad = st.GetAllGamepadBindings(), kb = st.GetAllPCBindings();
	// Rocket League's own free play shots (a ball in front, a pass ...) are off meanwhile, its reset starts a new run
	mechReset_.clear(), mechBlocked_.clear();
	for (const auto& l : {pad, kb})
		for (const auto& [key, action] : l) {
			if (key.empty() || key == "None") continue;
			if (action == "ResetTraining") mechReset_.push_back(key);
			else if (action.rfind("Freeplay", 0) == 0 || action.rfind("FastFreeplay", 0) == 0 || action == "TutorialHelper") mechBlocked_.push_back(key);
		}
	mechKeyIds_.clear();
	mechBind_[0][0] = find(pad, {"Jump"}), mechBind_[1][0] = find(kb, {"Jump"});
	mechBind_[0][1] = find(pad, {"ToggleRoll", "RollRight", "RollLeft"}), mechBind_[1][1] = find(kb, {"ToggleRoll", "RollRight", "RollLeft"});
	mechBind_[0][2] = find(pad, {"Boost"}), mechBind_[1][2] = find(kb, {"Boost"});
	mechBind_[0][3] = find(pad, {"ThrottleForward"}), mechBind_[1][3] = find(kb, {"ThrottleForward"});
	mechBind_[0][4] = find(pad, {"ThrottleReverse"}), mechBind_[1][4] = find(kb, {"ThrottleReverse"});
}

/** a key goes down in the game; true: it was ours */
bool RLCareerCore::mechKey(void* params) {
	if (!mech_.on() || !params) return false;
	// HandleKeyPress(int ControllerId, name Key, byte EventType, float AmountDepressed, bool bGamepad)
	unsigned char* p = static_cast<unsigned char*>(params);
	const int name = *reinterpret_cast<const int32_t*>(p + 4);
	const bool pad = *reinterpret_cast<const uint32_t*>(p + 20) & 1;
	if (mechKeyIds_.empty()) {
		const auto id = [this](const std::string& s) { return gameWrapper->GetFNameIndexByString(s); };
		using mech::Key;
		const Key own[] = {Key::Menu, Key::Restart, Key::Demo, Key::Tempo};
		for (int i = 0; i < 4; i++) {
			mechKeyIds_.push_back({id(mechPad_[i].empty() ? kPadKeys[i] : mechPad_[i]), false, own[i]});
			mechKeyIds_.push_back({id(mechKb_[i].empty() ? kKbKeys[i] : mechKb_[i]), false, own[i]});
		}
		for (const std::string& k : mechReset_) mechKeyIds_.push_back({id(k), false, Key::Restart});
		// (a button that drives the car stays what it is)
		for (const std::string& k : mechBlocked_) {
			bool drives = false;
			for (const auto& list : mechBind_)
				for (const std::string& b : list) drives = drives || b == k;
			if (!drives) mechKeyIds_.push_back({id(k), false, Key::kKeys});
		}
		// while the menu is open
		const std::pair<const char*, Key> menu[] = {{"XboxTypeS_DPad_Up", Key::Up}, {"XboxTypeS_DPad_Down", Key::Down}, {"XboxTypeS_DPad_Left", Key::Left}, {"XboxTypeS_DPad_Right", Key::Right},
		                                            {"XboxTypeS_A", Key::Ok}, {"XboxTypeS_B", Key::Back}, {"XboxTypeS_Start", Key::Back}, {"XboxTypeS_LeftShoulder", Key::TabLeft}, {"XboxTypeS_RightShoulder", Key::TabRight},
		                                            {"Up", Key::Up}, {"Down", Key::Down}, {"Left", Key::Left}, {"Right", Key::Right}, {"W", Key::Up}, {"S", Key::Down}, {"A", Key::Left}, {"D", Key::Right},
		                                            {"Enter", Key::Ok}, {"SpaceBar", Key::Ok}, {"BackSpace", Key::Back}, {"Escape", Key::Back}, {"Q", Key::TabLeft}, {"E", Key::TabRight}, {"Tab", Key::TabRight}};
		for (const auto& [n, k] : menu) mechKeyIds_.push_back({id(n), true, k});
	}
	const int type = p[12];
	if (type == 0) mechPadUsed_ = pad;
	for (const MechKey& k : mechKeyIds_) {
		if (k.id != name || k.menu != mech_.menu()) continue;
		// pressed, or held on a list
		const bool list = k.key == mech::Key::Up || k.key == mech::Key::Down || k.key == mech::Key::Left || k.key == mech::Key::Right;
		if (k.key != mech::Key::kKeys && (type == 0 || (type == 2 && k.menu && list))) mech_.key(k.key, nowMs());
		if (type == 0 && k.key != mech::Key::Up && k.key != mech::Key::Down) mechSave();
		if (type != 1) std::memset(p + 4, 0, 8);  // "None": the game does nothing with it
		return true;
	}
	if (mech_.menu() && type != 1) std::memset(p + 4, 0, 8);
	return mech_.menu();
}

// ------------------------------------------------------------------ the picture

/** what the drawing needs, from the game's thread */
void RLCareerCore::mechShow(CarWrapper& car, const mech::In& mine, int64_t now) {
	mech::View v;
	v.on = true;
	v.t = mech_;
	v.mine = mech_.demo() ? mechOut_ : mine;
	v.now = now, v.de = lang_de();
	v.wheels = car.GetNumWheelWorldContacts();
	const pads::Now all = pads::read();
	v.pad = !mechPadUsed_ ? mech::Pad::Keys : all.known && all.first() >= 0 ? mech::Pad::Xbox : mech::Pad::PlayStation;
	const bool ps = v.pad == mech::Pad::PlayStation, kb = v.pad == mech::Pad::Keys;
	for (int i = 0; i < 4; i++) v.key[i] = shortKey(mechKb_[i].empty() ? kKbKeys[i] : mechKb_[i], ps, v.de);
	const bool back = mech_.want().back;
	const auto& b = mechBind_[kb ? 1 : 0];
	v.jump = shortKey(b[0], ps, v.de), v.roll = shortKey(b[1], ps, v.de), v.boost = shortKey(b[2], ps, v.de), v.throttle = shortKey(b[back ? 4 : 3], ps, v.de);
	// the car as seen from the start of the run
	mech::V3 f, r, u;
	axes(car.GetRotation(), &f, &r, &u);
	const float a = mech_.spot().yaw * 3.14159265f / 180.f, c = std::cos(a), s = std::sin(a);
	const auto local = [&](mech::V3 q) { return mech::V3{q.x * c + q.y * s, -q.x * s + q.y * c, q.z}; };
	v.f = local(f), v.u = local(u);
	const Vector vel = car.GetVelocity();
	v.speed = std::sqrt(vel.X * vel.X + vel.Y * vel.Y + vel.Z * vel.Z);
	{
		Lock lk(mx_);
		v.ghost.swap(mechView_.ghost);
		v.ghostTag = mechView_.ghostTag, v.ghostShows = mechView_.ghostShows;
		v.way.swap(mechView_.way), v.wayGoal = mechView_.wayGoal, v.meet = mechView_.meet, v.meetR = mechView_.meetR;
		mechView_ = std::move(v);
	}
}

/** the perfect run beside the car, on the screen (the canvas knows where a point of the world is) */
void RLCareerCore::mechCanvas(CanvasWrapper canvas) {
	if (!mech_.on()) return;
	std::vector<mech::Face2> faces;
	mech::P2 tag;
	bool shows = false;
	CameraWrapper cam = gameWrapper->GetCamera();
	mech::V3 at, gf, gu, gv;
	if (!mech_.menu() && !cam.IsNull() && mechGhostNow(&at, &gf, &gu, &gv)) {
		const Vector e = cam.GetLocation();
		const mech::V3 eye = v3(e);
		mech::V3 look, right, up;
		axes(cam.GetRotation(), &look, &right, &up);
		float top = 1e9f, mid = 0.f;
		mech::carFaces(at, gf, gu, eye, 1.f,
		               [&](mech::V3 q, mech::P2* o) {
			               const mech::V3 d{q.x - eye.x, q.y - eye.y, q.z - eye.z};
			               if (mech::dot(d, look) < 30.f) return false;
			               const Vector2F p = canvas.ProjectF(vec(q));
			               *o = {p.X, p.Y};
			               return true;
		               },
		               &faces);
		mech::sortFaces(&faces);
		for (const mech::Face2& q : faces) top = std::min(top, std::min(q.p[0].y, q.p[2].y)), mid += q.p[0].x;
		shows = faces.size() > 8;
		if (shows) tag = {mid / static_cast<float>(faces.size()), top};
		if (mechGhost_) faces.clear(), shows = false;  // the real car is there, with its name over it
	}
	// where the ball flies: for the flip reset, from the setup to the goal
	std::vector<mech::P2> way;
	bool in = false;
	mech::P2 meet;
	float meetR = 0.f;
	if (!mech_.menu() && !cam.IsNull() && mech_.current().move == mech::Move::Reset && (mech_.phase() == mech::Phase::Run || mech_.phase() == mech::Phase::Result)) {
		ServerWrapper sw = gameWrapper->GetGameEventAsServer();
		BallWrapper ball = sw.IsNull() ? BallWrapper(0) : sw.GetBall();
		const mech::V3 eye = v3(cam.GetLocation());
		mech::V3 look, right, up;
		axes(cam.GetRotation(), &look, &right, &up);
		const auto seen = [&](mech::V3 q, mech::P2* o) {
			if (mech::dot({q.x - eye.x, q.y - eye.y, q.z - eye.z}, look) < 30.f) return false;
			const Vector2F p = canvas.ProjectF(vec(q));
			*o = {p.X, p.Y};
			return true;
		};
		const mech::Marks& m = mech_.judge().marks();
		if (!ball.IsNull() && (mech_.spot().air || m.push >= 0.f) && ball.GetLocation().Z > 120.f) {
			const mech::V3 b = v3(ball.GetLocation()), w = v3(ball.GetVelocity());
			in = mech::intoGoal(b, w, nullptr);
			for (float t = .12f; t < 3.6f; t += .12f) {
				const mech::V3 q{b.x + w.x * t, b.y + w.y * t, b.z + w.z * t - 325.f * t * t};
				mech::P2 o;
				if (q.z < 93.f || q.y > 5120.f || std::fabs(q.x) > 4000.f) break;
				if (seen(q, &o)) way.push_back(o);
			}
			const mech::Pilot& pilot = mech_.demo() || mech_.guided() ? mech_.driver().pilot() : mech_.pilot();
			if (const float t = pilot.left(); mech_.phase() == mech::Phase::Run && m.touch < 0.f && t > .15f && t < 2.5f) {
				const mech::V3 q{b.x + w.x * t, b.y + w.y * t, b.z + w.z * t - 325.f * t * t};
				mech::P2 o;
				if (seen(q, &meet) && seen({q.x + up.x * 95.f, q.y + up.y * 95.f, q.z + up.z * 95.f}, &o)) meetR = std::hypot(o.x - meet.x, o.y - meet.y);
			}
		}
	}
	Lock lk(mx_);
	mechView_.way.swap(way), mechView_.wayGoal = in, mechView_.meet = meet, mechView_.meetR = meetR;
	mechView_.ghost.swap(faces);
	mechView_.ghostTag = tag, mechView_.ghostShows = shows;
}

/** render thread, under mx_ */
void RLCareerCore::renderMech() {
	if (!mechView_.on) return;
	if (!mechFontsAsked_) {
		mechFontsAsked_ = true;
		const fs::path dir = box_.dir() / L"fonts", to = dir / L"bahnschrift.ttf";
		std::error_code ec;
		fs::create_directories(dir, ec);
		wchar_t win[MAX_PATH] = {0};
		GetWindowsDirectoryW(win, MAX_PATH);
		if (!fs::exists(to, ec)) fs::copy_file(fs::path(win) / L"Fonts" / L"bahnschrift.ttf", to, ec);
		const float s = std::max(.6f, ImGui::GetIO().DisplaySize.y / 1080.f);
		GuiManagerWrapper gui = gameWrapper->GetGUIManager();
		static const ImWchar* const ranges = keepRanges({0x0020, 0x00FF, 0x0100, 0x017F, 0x2010, 0x205E, 0x25A0, 0x25FF});
		if (gui.memory_address && fs::exists(to, ec)) {
			mechFontPx_ = static_cast<int>(s * 100.f);
			auto [r1, f1] = gui.LoadFont("rlcc_mech_text_" + std::to_string(mechFontPx_), "../rlcareercore/fonts/bahnschrift.ttf", static_cast<int>(std::round(23.f * s)), nullptr, ranges);
			auto [r2, f2] = gui.LoadFont("rlcc_mech_big_" + std::to_string(mechFontPx_), "../rlcareercore/fonts/bahnschrift.ttf", static_cast<int>(std::round(40.f * s)), nullptr, ranges);
			if (r1 == 2) mechFonts_.text = f1;
			if (r2 == 2) mechFonts_.big = f2;
		}
	}
	GuiManagerWrapper gui = gameWrapper->GetGUIManager();
	if (gui.memory_address && mechFontPx_) {
		if (!mechFonts_.text) mechFonts_.text = gui.GetFont("rlcc_mech_text_" + std::to_string(mechFontPx_));
		if (!mechFonts_.big) mechFonts_.big = gui.GetFont("rlcc_mech_big_" + std::to_string(mechFontPx_));
	}
	mech::Fonts f = mechFonts_;
	if (!f.text) f.text = fontBody_ ? fontBody_ : ImGui::GetFont();
	if (!f.big) f.big = fontBig_ ? fontBig_ : f.text;
	mech::View& v = mechView_;
	v.now = nowMs();
	mech::draw(ImGui::GetBackgroundDrawList(), f, v, mechAnim_, ImGui::GetIO().DisplaySize.x, ImGui::GetIO().DisplaySize.y);
}

}  // namespace rlcc
