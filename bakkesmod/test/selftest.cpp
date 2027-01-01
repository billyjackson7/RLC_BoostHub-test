// Self test of the plugin's parts that need no game: the item mod code, presets, JSON, the file protocol,
// the item list, the showroom stage's math, where the match notices go. Run by scripts\build-bakkesmod.cmd after every build; exits with 1 when something fails.
//
//   rlcc_selftest                 run the checks
//   rlcc_selftest --print-codes   print the codes of the fixed setups below (to check them with another decoder)
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <chrono>
#include <string>
#include <thread>
#include <vector>

#include "mech.h"
#include "catalog.h"
#include "forfeit.h"
#include "kickoff.h"
#include "notices.h"
#include "board.h"
#include "botnames.h"
#include "stream.h"
#include "panels.h"
#include "match_length.h"
#include "crowd.h"
#include "rumble.h"
#include "overtime.h"
#include "coop.h"
#include "report.h"
#include "next_match.h"
#include "uobj.h"
#include "gamemenu.h"
#include "quick_chat.h"
#include "quick_words.h"
#include "titlefx.h"
#include "wraps.h"
#include "binds.h"
#include "owner.h"
#include "photos.h"
#include "anthem.h"
#include "json.h"
#include "loadout_code.h"
#include "local-portrait.h"
#include "keys.h"
#include "menukeys.h"
#define NOMINMAX
#include "perf.h"
#include <d3d11_1.h>
#undef near  // windows.h
#undef far
#include "caster.h"
#include "ingame.h"
#include "pads_plan.h"
#include "preset.h"
#include "protocol.h"
#include "scene.h"
#include "still_rule.h"
#include "stage.h"
#include "depth.h"
#include "hook_order.h"
#include "game_like.h"
#undef near  // windows.h
#undef far
#include "util.h"
#include "freeze.h"
#include "anim.h"
#include "anim_gpu.h"
#include "itemshow.h"
#include "goalfx_look.h"
#include "moves.h"
#include "leave.h"
#include "party.h"
#include "postmatch.h"

#include <process.h>

using namespace rlcc;

static int failed = 0, passed = 0;
#define CHECK(cond)                                                              \
	do {                                                                         \
		if (cond) passed++;                                                      \
		else {                                                                   \
			failed++;                                                            \
			std::printf("FAIL %s:%d  %s\n", __FILE__, __LINE__, #cond);          \
		}                                                                        \
	} while (0)

// fixed setups; their codes were checked against an independent decoder of the same format
static LoadoutCode sampleSame() {
	LoadoutCode c;
	c.blue.items[0] = {23, 0};     // Octane
	c.blue.items[1] = {1924, 0};   // a decal
	c.blue.items[2] = {376, 12};   // wheels, Titanium White
	c.blue.items[3] = {32, 0};     // boost
	c.blue.items[7] = {266, 0};    // paint finish
	c.blue.items[12] = {541, 0};   // accent finish
	return c;
}
static LoadoutCode sampleTeams() {
	LoadoutCode c = sampleSame();
	c.blue.hasColors = true;
	c.blue.primary = {0x24, 0x63, 0xc9};
	c.blue.accent = {229, 180, 83};
	CodeTeam o = c.blue;
	o.items[3] = {4773, 10};
	o.primary = {0xe8, 0x76, 0x1e};
	o.wheelTeam = 5;
	c.orange = o;
	return c;
}

// the codes of the samples: the same bytes another, independent encoder of this format writes for them
static const char* kSameCode = "hAU1DVwACIQHBF5AZoAAOAoBWIcAAA==";
static const char* kTeamsCode = "hA3CDFwACIQHBF5AZoAAOAoBWIeAJGPJ5bRTgIELAIHwgMALyIxSicpRCMA6BES38yinnSoA";

static void testCode() {
	std::vector<uint8_t> bytes = {0, 1, 2, 250, 251, 255, 7};
	for (size_t n = 0; n <= bytes.size(); n++) {
		std::vector<uint8_t> b(bytes.begin(), bytes.begin() + static_cast<long>(n));
		auto back = base64Decode(base64Encode(b));
		CHECK(back && *back == b);
	}
	CHECK(base64Encode({'M', 'a', 'n'}) == "TWFu");

	for (const LoadoutCode& c : {sampleSame(), sampleTeams()}) {
		std::string code = encodeLoadout(c);
		CHECK(!code.empty());
		auto d = decodeLoadout(code);
		CHECK(d.has_value());
		if (!d) continue;
		CHECK(d->version == kCodeVersion);
		CHECK(d->blue == c.blue);
		CHECK(d->orange.has_value() == c.orange.has_value());
		if (d->orange && c.orange) CHECK(*d->orange == *c.orange);
		// one changed byte: the check byte catches it
		auto raw = *base64Decode(code);
		raw[raw.size() - 1] ^= 0x10;
		CHECK(!decodeLoadout(base64Encode(raw)).has_value());
	}
	if (std::strlen(kSameCode)) CHECK(encodeLoadout(sampleSame()) == kSameCode);
	if (std::strlen(kTeamsCode)) CHECK(encodeLoadout(sampleTeams()) == kTeamsCode);

	// at most 15 items; ids up to 65535
	LoadoutCode many;
	for (int k = 0; k < 15; k++) many.blue.items[k] = {100 + k, 0};
	CHECK(!encodeLoadout(many).empty());
	many.blue.items[20] = {9, 0};
	CHECK(encodeLoadout(many).empty());
	LoadoutCode big;
	big.blue.items[2] = {65535, 18};
	auto d = decodeLoadout(encodeLoadout(big));
	CHECK(d && d->blue.items[2].id == 65535 && d->blue.items[2].paint == 18);
	CHECK(!decodeLoadout("not a code").has_value());
	CHECK(!decodeLoadout("").has_value());
}

/**
 * The mechanics training (mech.h). The recorded perfect runs are the car here: what comes out of the judge, the step by step
 * mode, the coach and the menu. (Real physics: scripts/mechanics/drive.py.)
 */
namespace mechtest {
using namespace rlcc::mech;
/** one run of the recorded car; `late`: the cancel comes that much later, `stick`: 0 leaves it in the middle for the flip */
static void drive(Trainer& t, int64_t& now, float late = 0.f, float stick = 1.f, float side = 0.f) {
	In go;
	go.throttle = t.current().move == Move::Half ? -1.f : 1.f, go.boost = true;
	now += 3000;
	t.frame(now, go);
	now += 1000;
	t.frame(now, go);
	float flip = -1.f, met = -1.f, shot = -1.f;
	V3 ball = t.spot().ball, fly{};
	bool up = false, kicked = false;
	for (int i = 0; i < 700 && t.phase() == Phase::Run; i++) {
		const float at = i / 120.f;
		Frame f, n;
		ghostAt(t.spot().track, at, t.side(), &f), ghostAt(t.spot().track, at + 1 / 60.f, t.side(), &n);
		Look l;
		l.pos = f.pos, l.f = f.f, l.u = f.u, l.r = cross(f.u, f.f), l.wheels = f.pos.z < 24.f && f.u.z > .9f ? 4 : 0;
		// (the record is in the frame of its start: the lesson asks for the way in the world)
		const float a = t.spot().yaw / 57.29578f, c = std::cos(a), s = std::sin(a);
		const auto world = [&](V3 v) { return V3{v.x * c - v.y * s, v.x * s + v.y * c, v.z}; };
		l.vel = world({(n.pos.x - f.pos.x) * 60.f, (n.pos.y - f.pos.y) * 60.f, (n.pos.z - f.pos.z) * 60.f});
		l.f = world(l.f), l.u = world(l.u), l.r = world(l.r);
		const V3 p = world(f.pos);
		l.pos = {t.spot().pos.x + p.x, t.spot().pos.y + p.y, f.pos.z};
		const bool wall = std::fabs(l.pos.x) > 4000.f && std::fabs(l.u.x) > .9f;
		if (wall) l.wheels = 4;
		// a ball that hangs, or flies as gravity wants it, and is kicked a little by the flip
		if (t.ballHeld(false)) ball = t.spot().ball;
		if (V3 to; t.takeThrow(&to)) fly = to, up = true;
		if (up) ball = {ball.x + fly.x / 120.f, ball.y + fly.y / 120.f, ball.z + fly.z / 120.f}, fly.z -= 650.f / 120.f;
		const float gap = std::sqrt((l.pos.x - ball.x) * (l.pos.x - ball.x) + (l.pos.y - ball.y) * (l.pos.y - ball.y) + (l.pos.z - ball.z) * (l.pos.z - ball.z));
		if (up && met < 0.f && gap < 118.f) met = at;
		if (up && shot < 0.f && met >= 0.f && f.in.jump && at > met + .1f) shot = at;
		if (up && shot >= 0.f && at > shot + .08f && !kicked) fly = goodShot(ball, {fly.x, fly.y, fly.z + 200.f}), kicked = true;
		l.touch = met >= 0.f && at < met + .05f ? 4 : l.wheels;
		l.ball = ball, l.ballVel = fly;
		l.hit = t.spot().ballIs == BallIs::Plays ? std::hypot(l.pos.x - ball.x, l.pos.y - ball.y) < 200.f : t.spot().ballIs == BallIs::Hangs && gap < 190.f;
		In in = f.in;
		if (flip < 0.f && in.jump && std::fabs(in.pitch) > .3f) flip = at;
		if (t.current().move == Move::Aerial && side != 0.f && t.judge().at() == Second) in.pitch = 1.f;  // (does not let go)
		if (t.current().move == Move::Reset && stick == 0.f) in.jump = false;                            // (never flips)
		if (t.current().move == Move::Wall && stick == 0.f) in.boost = false;                             // (never boosts)
		else if (flip >= 0.f && stick == 0.f) in.pitch = in.yaw = in.roll = 0.f;
		if (flip >= 0.f && side != 0.f && at - flip < .04f) in.yaw = side;
		if (flip >= 0.f && late > 0.f && at - flip < late && at - flip >= .03f) {
			Frame w;
			ghostAt(t.spot().track, flip + .005f, t.side(), &w);
			in.pitch = w.in.pitch, in.yaw = w.in.yaw, in.roll = 0.f;
		}
		t.step(l, in);
		now += 8;
		t.frame(now, in);
	}
}
}  // namespace mechtest

static void testMech() {
	using namespace rlcc::mech;
	using mechtest::drive;
	int64_t now = 100000;
	const auto fresh = [&](const char* id, Mode m) {
		Trainer t;
		t.settings.mode = m, t.settings.wait = 3;
		t.start(lessonById(id), now);
		return t;
	};
	CHECK(lessonById("half-1") == 0 && lessonById("speed-4") == 7 && lessonById("reset-4") == kLessons - 1 && lessonById("x") == -1);
	// the perfect runs are clean, to both sides, and they have a time
	for (int side : {1, -1})
		for (const char* id : {"half-1", "half-2", "half-3", "speed-1", "speed-2", "speed-3", "air-1", "air-2", "air-3", "air-4", "wall-1", "wall-2", "wall-3", "wall-4", "reset-2", "reset-3"}) {
			Trainer t = fresh(id, Mode::Full);
			t.settings.side = side;
			t.key(Key::Restart, now);
			drive(t, now);
			const Verdict& v = t.last().v;
			if (!v.clean) std::printf("mech: %s side %d: fault %d, grades %d%d%d%d%d%d%d\n", id, side, int(v.fault), int(v.grade[0]), int(v.grade[1]), int(v.grade[2]), int(v.grade[3]), int(v.grade[4]), int(v.grade[5]), int(v.grade[6]));
			CHECK(t.last().any && v.clean);
			CHECK((v.time > 0.f) == (t.current().par > 0.f));
			CHECK(t.progress(t.index()).clean == 1 && t.progress(t.index()).row == 1);
		}
	// what goes wrong is told by its cause
	{
		Trainer t = fresh("half-1", Mode::Full);
		drive(t, now, .7f);
		CHECK(t.last().v.fault == Fault::NoCancel || t.last().v.fault == Fault::CancelLate);
		t.key(Key::Restart, now), drive(t, now, 0.f, 0.f);
		CHECK(t.last().v.fault == Fault::DoubleJump && t.last().v.where == Flip);
		t.key(Key::Restart, now), drive(t, now, 0.f, 1.f, 1.f);
		CHECK(t.last().v.fault == Fault::FlipCrooked && t.last().v.was > 32.f);
		for (int i = 0; i < 3; i++) t.key(Key::Restart, now), drive(t, now, 0.f, 0.f);
		CHECK(t.sameFault() == 3 && t.tried() == 6 && t.cleaned() == 0);
		t = fresh("speed-1", Mode::Full);
		drive(t, now, .22f);
		CHECK(t.last().v.fault == Fault::CancelLate && t.last().v.was > .15f);
		for (int f = 1; f < int(Fault::kFaults); f++)
			for (Move m : {Move::Half, Move::Speed, Move::Aerial, Move::Wall, Move::Reset})
				for (bool de : {true, false}) CHECK(!faultWords(Fault(f), m, 1, de).title.empty() && !faultWords(Fault(f), m, 1, de).tip.empty());
	}
	// in the air
	{
		// the goal: where a ball ends up that nobody touches any more, and a shot that is drawn to it
		float x = 0.f;
		CHECK(intoGoal({0, 3000, 300}, {0, 1800, 300}, &x) && std::fabs(x) < 1.f);
		CHECK(!intoGoal({-3000, 3000, 300}, {0, 1800, 300}, &x) && x < -2900.f);
		CHECK(!intoGoal({0, 3000, 300}, {0, -900, 300}, &x) && x > 9000.f);
		for (const V3 b : {V3{-3300, 900, 1200}, V3{3100, 1500, 900}, V3{-2000, 2500, 400}})
			for (const V3 v : {V3{300, 900, 100}, V3{-500, 700, 400}, V3{0, 0, 0}}) CHECK(intoGoal(b, goodShot(b, v), nullptr));
		Trainer t = fresh("air-1", Mode::Full);
		drive(t, now, 0.f, 1.f, 1.f);
		CHECK(t.last().v.fault == Fault::Backflip && t.last().v.where == Second);
		t = fresh("wall-2", Mode::Full);
		drive(t, now, 0.f, 0.f);
		CHECK(t.last().v.fault == Fault::BoostLate && t.last().v.where == Fly);
		t = fresh("reset-3", Mode::Full);
		drive(t, now, 0.f, 0.f);
		CHECK(t.last().v.fault == Fault::NoShot && t.last().v.where == Shot);
	}
	// every lesson: its steps, what to say at each, four of them for every move, a place where it can start
	for (int i = 0; i < kLessons; i++) {
		const Lesson& l = lesson(i);
		CHECK(l.move == static_cast<Move>(i / kPerMove) && lessonById(l.id) == i);
		CHECK(stepsOf(l).size() >= 3 && stepsOf(l).front() == Go && asks(l, stepsOf(l).back()));
		for (const Step s : stepsOf(l))
			for (bool de : {true, false}) CHECK(!promptWords(l, s, 1, de).title.empty() && !promptWords(l, s, -1, de).tip.empty());
		for (int n = 0; n < 5; n++)
			for (int side : {1, -1}) {
				const Spot s = spotFor(l, side, n);
				Frame f;
				CHECK(ghostAt(s.track, .1f, 1, &f) && std::fabs(s.pos.x) < 4050.f && std::fabs(s.pos.y) < 5000.f && s.pos.z > 0.f && s.ball.z < 1900.f && std::fabs(s.ball.x) <= 4003.f);
			}
	}
	// the ball: it hangs until it is hit, or until the car is off the wall
	{
		Trainer t = fresh("air-3", Mode::Full);
		CHECK(t.ballHeld(false) && !t.ballHeld(true));
		t = fresh("reset-4", Mode::Full);
		CHECK(!t.ballHeld(false));  // it rolls from the go on
		t = fresh("half-1", Mode::Full);
		CHECK(t.ballHeld(true));
		t = fresh("speed-3", Mode::Full);
		CHECK(!t.ballHeld(false));
	}
	// the coach's help in the air gets less with every stage, and there is none at full speed, in the demo or step by step
	{
		Trainer t = fresh("reset-2", Mode::Coach);
		const int i = lessonById("reset-2");
		float was = 1.f;
		for (int stage = 1; stage < 4; stage++) {
			t.progress(i).stage = stage;
			CHECK(t.help() < was && (t.help() > 0.f) == (stage < 3));
			was = t.help();
		}
		t.progress(i).stage = 0;
		CHECK(t.help() == 0.f);
		t.settings.mode = Mode::Slow;
		CHECK(t.help() == 0.f);
	}
	// the setup: too soon is no jump off the wall, and a ball that is not followed is told
	{
		Trainer t = fresh("reset-1", Mode::Full);
		In gas;
		gas.throttle = 1.f;
		now += 1000, t.frame(now, gas);
		Look l;
		l.f = {-.8f, .6f, 0.f}, l.u = {0, 0, 1}, l.r = cross(l.u, l.f), l.pos = t.spot().pos, l.ball = t.spot().ball, l.ballVel = t.spot().ballVel;
		for (int i = 0; i < 60; i++) t.step(l, gas);
		In jump = gas;
		jump.jump = true;
		t.step(l, jump);
		CHECK(t.judge().verdict().fault == Fault::JumpLow);
		t = fresh("reset-1", Mode::Full);
		now += 1000, t.frame(now, gas);
		l.pos.y -= 900.f;
		for (int i = 0; i < 200; i++) t.step(l, gas);
		CHECK(t.judge().verdict().fault == Fault::NoPush);
	}
	// the fast aerial step by step: the jump has to be held, and the second one only counts with the stick let go
	{
		Trainer t = fresh("air-3", Mode::Steps);
		In gas;
		gas.throttle = 1.f;
		now += 1000, t.frame(now, gas);
		Look l;
		l.f = {0, 1, 0}, l.r = cross(l.u = {0, 0, 1}, l.f), l.ball = t.spot().ball;
		const auto until = [&](In hold) {
			for (int i = 0; i < 200 && !t.waits(); i++) t.step(l, hold), now += 8, t.frame(now, hold);
			return t.waits() ? t.now() : kSteps;
		};
		CHECK(until(gas) == Jump);
		In up = gas;
		up.jump = true, up.pitch = 1.f;
		t.frame(now += 16, up);
		CHECK(t.waits());  // no boost yet
		up.boost = true;
		t.frame(now += 16, up);
		CHECK(!t.waits());
		for (int i = 0; i < 4; i++) t.step(l, up);
		CHECK(until(gas) == Jump);  // let go too soon: it stands again
		t.frame(now += 16, up);
		l.wheels = l.touch = 0;
		CHECK(until(up) == Second);
		In again = up;
		again.jump = false;
		t.frame(now += 16, again), again.jump = true, t.frame(now += 16, again);
		CHECK(t.waits());  // the stick is still back
		again.pitch = 0.f, again.jump = false, t.frame(now += 16, again), again.jump = true, t.frame(now += 16, again);
		CHECK(!t.waits());
		In none = gas;
		CHECK(until(none) == Fly);
		none.boost = true;
		t.frame(now += 16, none);
		CHECK(!t.waits() && t.want().stick);  // and the ring says where the ball is
	}
	// step by step: the world stands until the right thing is done, and only then goes on
	{
		Trainer t = fresh("half-2", Mode::Steps);
		In in;
		in.throttle = -1.f;
		now += 1000, t.frame(now, in);
		CHECK(t.phase() == Phase::Run && t.guided());
		Look l;
		l.f = {0, -1, 0}, l.r = cross(l.u = {0, 0, 1}, l.f);
		const auto until = [&](In hold) {
			for (int i = 0; i < 200 && !t.waits(); i++) t.step(l, hold), now += 8, t.frame(now, hold);
			return t.waits() ? t.now() : kSteps;
		};
		CHECK(until(in) == Jump && t.pace() == 0.f);
		for (int i = 0; i < 50; i++) now += 16, t.frame(now, in);
		CHECK(t.waits());  // nothing pressed: it stands
		In jump = in;
		jump.jump = true;
		t.frame(now += 16, jump);
		CHECK(!t.waits() && t.pace() > 0.f);
		CHECK(t.step(l, in).jump);  // the jump is held long enough, whatever the thumb does
		l.wheels = 0;
		CHECK(until(in) == Flip);
		t.frame(now += 16, in), t.frame(now += 16, jump);
		CHECK(t.waits());  // a jump without the stick is no flip
		In flip = jump;
		flip.pitch = 1.f, flip.jump = false;
		t.frame(now += 16, flip), flip.jump = true, t.frame(now += 16, flip);
		CHECK(!t.waits());
		flip.jump = false;
		CHECK(until(flip) == Cancel);
		In cancel;
		cancel.pitch = -1.f;
		t.frame(now += 16, cancel);
		CHECK(!t.waits());
		CHECK(until(cancel) == Roll);
		In roll = cancel;
		roll.roll = -1.f;
		t.frame(now += 16, roll);
		CHECK(!t.waits() && t.driver().side() == -1);
		for (int i = 0; i < 5; i++) t.step(l, roll);
		CHECK(until(cancel) == Roll);  // let go in the middle: it stands again
	}
	// the coach: a stage after enough clean ones, back after too many misses, the next lesson at the end
	{
		Trainer t = fresh("half-1", Mode::Coach);
		t.settings.wait = 0;
		CHECK(t.guided());
		t.progress(0).stage = 1;
		t.key(Key::Restart, now);
		drive(t, now);
		CHECK(t.pace() <= 1.f && t.progress(0).stage == 1 && t.progress(0).won == 1);
		drive(t, now);
		CHECK(t.progress(0).stage == 2 && t.stageUp());
		for (int i = 0; i < 4; i++) drive(t, now, 0.f, 0.f);
		CHECK(t.progress(0).stage == 1 && t.stageDown());
		t.progress(0).stage = 3, t.progress(0).won = 2;
		drive(t, now);
		CHECK(t.progress(0).stage == 4 && t.lessonDone());
		now += 5000, t.frame(now, In{});
		CHECK(t.index() == 1 && t.guided());
	}
	// the demo drives itself and counts for nothing
	{
		Trainer t = fresh("speed-2", Mode::Full);
		CHECK(t.key(Key::Demo, now) && t.demo());
		drive(t, now);
		CHECK(t.tried() == 0 && !t.last().any);
	}
	// the menu, what is kept, and a file that is broken
	{
		Trainer t = fresh("half-3", Mode::Full);
		drive(t, now);
		t.key(Key::Menu, now);
		CHECK(t.menu() && t.pace() == 0.f && t.row() == 2);
		t.key(Key::TabRight, now), t.key(Key::Right, now);
		CHECK(t.settings.mode == Mode::Coach);
		t.key(Key::TabLeft, now);
		Trainer o = t;
		o.key(Key::Left, now);
		CHECK(o.shelf() == kMoves - 1 && o.row() == 2);
		o.key(Key::Right, now), o.key(Key::Right, now);
		CHECK(o.shelf() == 1);
		o.key(Key::Ok, now);
		CHECK(o.index() == 6 && !o.menu());
		t.key(Key::Up, now), t.key(Key::Up, now), t.key(Key::Up, now);
		CHECK(t.row() == kPerMove);
		t.key(Key::Ok, now);
		CHECK(t.leaving() && !t.leaving());
		Trainer u;
		u.read(Json::parse(t.json().dump()));
		CHECK(u.index() == 2 && u.progress(2).tries == 1 && u.progress(2).best == t.progress(2).best && u.settings.mode == Mode::Coach);
		u.read(Json::parse("{\"settings\":{\"mode\":99,\"slow\":-5,\"wait\":\"x\"},\"progress\":{\"half-1\":{\"stage\":77,\"best\":900,\"tries\":-3}}}"));
		CHECK(u.settings.mode == Mode::Full && u.settings.slow == 10 && u.progress(0).stage == kStages && u.progress(0).best == 0.f && u.progress(0).tries == 0);
		Json told;
		CHECK(t.takeResult(&told) && told["lesson"].str() == "half-3" && told["clean"].asBool() && !t.takeResult(&told));
	}
}

static void testJson() {
	std::string err;
	Json j = Json::parse(u8"{\"a\":[1,2.5,-3e2,true,null],\"s\":\"R\\u00e4der \\\"x\\\"\\n\",\"o\":{}}", &err);
	CHECK(err.empty());
	CHECK(j["a"].size() == 5 && j["a"][1].asNumber() == 2.5 && j["a"][2].asInt() == -300 && j["a"][3].asBool() && j["a"][4].isNull());
	CHECK(j["s"].str() == u8"Räder \"x\"\n");
	CHECK(Json::parse(j.dump()).dump() == j.dump());
	CHECK(Json::parse("{\"a\":1,}").isNull());
	CHECK(Json::parse("\xEF\xBB\xBF{\"bom\":1}")["bom"].asInt() == 1);
	Json o = Json::object();
	o.set("z", 1);
	o.set("a", 2);
	CHECK(o.dump() == "{\"z\":1,\"a\":2}");
}

static void testPreset() {
	const char* raw = R"({"name":"  Mein   Auto  ","items":{"body":{"id":23,"paint":0},"wheels":{"id":376,"paint":12},"finish":{"id":266,"paint":5},
		"decal":{"id":500,"paint":0}},"orange":{"wheels":{"id":376,"paint":12},"boost":{"id":0},"engine":{"id":0},"decal":{"id":0}},
		"colors":{"blue":"#2463C9","accent":"nope"}})";
	Preset p = Preset::fromJson(Json::parse(raw));
	CHECK(p.name == "Mein Auto");
	CHECK(p.items.size() == 4 && p.items["finish"].paint == 0);  // finishes are not painted
	CHECK(p.orange.size() == 1 && p.orange.count("decal") && p.orange["decal"].id == 0);  // same-as-blue and own-without-blue dropped
	CHECK(p.colors.size() == 1 && p.colors["blue"] == "#2463c9");
	CHECK(Preset::fromJson(p.toJson()) == p);
	{
		// decals of the player's own: orange goes along until it has its own, and both come back out of the file
		Preset w = p;
		w.setWrap(false, "c2c66644334eafe4");
		CHECK(w.wrapOf(true) == "c2c66644334eafe4" && !w.wrapOrange);
		w.setWrap(true, "");
		CHECK(w.wrapOf(true).empty() && w.wrapOf(false) == "c2c66644334eafe4" && !(w == p));
		CHECK(Preset::fromJson(w.toJson()) == w);
		w.setWrap(true, "c2c66644334eafe4");
		CHECK(!w.wrapOrange);
		CHECK(Preset::fromJson(Json::parse(R"({"name":"x","wrap":{"blue":"..\\evil"}})")).wrap.empty());
	}
	auto orangeSide = p.side(true);
	CHECK(!orangeSide.count("decal") && orangeSide.count("wheels"));

	Preset q;
	q.setItem("boost", false, PresetItem{32, 0});
	q.setItem("boost", true, PresetItem{4773, 3});
	CHECK(q.side(true)["boost"].id == 4773 && q.side(false)["boost"].id == 32);
	q.setItem("boost", true, PresetItem{32, 0});  // the same as blue: no orange change left
	CHECK(q.orange.empty());

	// the look on a team: own items stay where the preset leaves a slot free; decals that do not fit go
	CodeTeam own;
	own.items[1] = {700, 0};  // own decal, for every car
	own.items[4] = {11, 0};   // own antenna
	DecalFits fits = [](int decal, int body) { return decal == 700 || (decal == 500 && body == 23); };
	CodeTeam t = teamLook(p, false, own, 403, fits);
	CHECK(t.items[0].id == 23 && t.items[1].id == 500 && t.items[4].id == 11 && t.items[2].paint == 12);
	CHECK(t.hasColors && t.primary[0] == 0x24 && t.accent[0] == 229);
	Preset noBody = p;
	noBody.items.erase("body");
	CodeTeam t2 = teamLook(noBody, false, own, 403, fits);  // a Dominus: the Octane decal does not fit, own one stays
	CHECK(t2.items[1].id == 700);
	CodeTeam t3 = teamLook(p, true, own, 403, fits);  // orange: "your own" decal
	CHECK(t3.items[1].id == 700 && !t3.hasColors);  // orange: no orange colour and no accent, so your own colours
	CodeTeam full;
	for (int k = 0; k < 19; k++) full.items[k] = {900 + k, 0};
	CodeTeam t4 = teamLook(p, false, full, 0, nullptr);
	CHECK(t4.items.size() == 15 && t4.items[0].id == 23 && t4.items[2].id == 376);
	CHECK(!encodeLoadout(LoadoutCode{4, t4, std::nullopt}).empty());
}

static void testDecalBodies() {
	auto body = [](size_t i, int id, const char* label, const char* asset) {
		DecalBodyInput x;
		x.index = i, x.id = id, x.label = label, x.asset = asset;
		return x;
	};
	auto decal = [](size_t i, int id, const char* label, const char* asset, std::vector<int> bodies = {}) {
		DecalBodyInput x;
		x.index = i, x.id = id, x.decal = true, x.label = label, x.asset = asset, x.bodies = std::move(bodies);
		return x;
	};
	std::vector<DecalBodyInput> all = {
	    body(0, 23, "Octane", "Body_Octane"),
	    body(1, 403, "Dominus", "Body_MuscleCar"),
	    body(2, 4770, "Dominus", "Body_MuscleCar"),
	    body(3, 11336, "Dominus: Neon", "body_musclecar_neon"),
	    body(4, 402, "Takumi", "Body_Import"),
	    decal(5, 302, "Octane: Flammen", "Skin_Octane_Flames"),                // the name and the package
	    decal(6, 1047, "Takumi: Anubis", "body_import_premium_skins"),         // the name alone
	    decal(7, 7860, "Sweat Vet", "skin_musclecar_gamez"),                   // the package alone
	    decal(8, 6287, "Dominus: Green Bay Packers", "skin_musclecar_gb", {403, 4770, 11336}),  // the game says it
	    decal(9, 1684, "20XX", "skin_quantize"),                               // every car
	    decal(10, 9760, "Fire God: Multichrom", "skin_charred"),               // a colon, but no car of that name
	    decal(11, 504, "Dominus: Flammen", "Skin_MuscleCar_Flames"),
	};
	auto got = decalBodies(all);
	CHECK(got.size() == 4);
	CHECK(got[5] == std::vector<int>{23});
	CHECK(got[6] == std::vector<int>{402});
	CHECK((got[7] == std::vector<int>{403, 4770, 11336}));   // the twins that share the Dominus' decals
	CHECK((got[11] == std::vector<int>{403, 4770, 11336}));
	CHECK(!got.count(8) && !got.count(9) && !got.count(10));
}

static void testProtocol() {
	CHECK(queueName(1700000000123LL, 7) == "1700000000123-0007.json");
	CHECK(queueName(5, 1) < queueName(10, 0));
	Json c = Json::parse(R"({"v":1,"kind":"rlcareercore-command","cmd":"preview","preset":{}})");
	std::string why;
	CHECK(validCommand(c, &why));
	CHECK(!validCommand(Json::parse(R"({"v":99,"kind":"rlcareercore-command","cmd":"x"})"), &why) && why.find("newer") != std::string::npos);
	CHECK(!validCommand(Json::parse(R"({"v":1,"kind":"other","cmd":"x"})"), &why));

	fs::path dir = fs::temp_directory_path() / ("rlcc-selftest-" + std::to_string(nowMs()));
	Mailbox box(dir);
	fs::create_directories(box.inbox());
	writeTextAtomic(box.inbox() / L"0000000000002-0000.json", R"({"v":1,"kind":"rlcareercore-command","cmd":"second"})");
	writeTextAtomic(box.inbox() / L"0000000000001-0000.json", R"({"v":1,"kind":"rlcareercore-command","cmd":"first"})");
	writeTextAtomic(box.inbox() / L"0000000000003-0000.json", "{broken");
	{
		std::ofstream half(box.inbox() / L"0000000000000-0000.json.tmp");
		half << "{";
	}
	std::vector<std::string> bad;
	auto cmds = box.takeCommands(&bad);
	CHECK(cmds.size() == 2 && cmds[0]["cmd"].str() == "first" && cmds[1]["cmd"].str() == "second");
	CHECK(bad.size() == 1);
	CHECK(box.takeCommands().empty());
	// two games on one PC: a command for another process stays for it, one for ours (or for none) is taken
	box.setPid(1111);
	writeTextAtomic(box.inbox() / L"0000000000004-0000.json", R"({"v":1,"kind":"rlcareercore-command","cmd":"theirs","pid":2222})");
	writeTextAtomic(box.inbox() / L"0000000000005-0000.json", R"({"v":1,"kind":"rlcareercore-command","cmd":"ours","pid":1111})");
	{
		auto mine = box.takeCommands();
		CHECK(mine.size() == 1 && mine[0]["cmd"].str() == "ours");
		CHECK(fs::exists(box.inbox() / L"0000000000004-0000.json"));
		box.setPid(2222);
		auto theirs = box.takeCommands();
		CHECK(theirs.size() == 1 && theirs[0]["cmd"].str() == "theirs");
		// another game's command from long ago: that game is gone, it does not lie there for ever
		box.setPid(1111);
		const std::string old = std::to_string(static_cast<long long>(nowMs() - kForeignMaxMs - 1000));
		writeTextAtomic(box.inbox() / L"0000000000006-0000.json", "{\"v\":1,\"kind\":\"rlcareercore-command\",\"cmd\":\"stale\",\"pid\":3333,\"at\":" + old + "}");
		writeTextAtomic(box.inbox() / L"0000000000007-0000.json", "{\"v\":1,\"kind\":\"rlcareercore-command\",\"cmd\":\"fresh\",\"pid\":3333,\"at\":" + std::to_string(static_cast<long long>(nowMs())) + "}");
		CHECK(box.takeCommands().empty());
		CHECK(!fs::exists(box.inbox() / L"0000000000006-0000.json"));
		CHECK(fs::exists(box.inbox() / L"0000000000007-0000.json"));
		removeFile(box.inbox() / L"0000000000007-0000.json");
	}
	{  // on its own thread: the same commands in the same order, written files whole, and nothing lost at the end
		box.start();
		for (int i = 0; i < 20; i++)
			writeTextAtomic(box.inbox() / fromUtf8("00000000001" + std::to_string(10 + i) + "-0000.json"), "{\"v\":1,\"kind\":\"rlcareercore-command\",\"cmd\":\"c" + std::to_string(i) + "\"}");
		std::vector<std::string> seen;
		for (int k = 0; k < 200 && seen.size() < 20; k++) {
			for (const Json& c : box.takeCommands()) seen.push_back(c["cmd"].str());
			std::this_thread::sleep_for(std::chrono::milliseconds(10));
		}
		bool order = seen.size() == 20;
		for (size_t i = 0; order && i < seen.size(); i++) order = seen[i] == "c" + std::to_string(i);
		CHECK(order);
		for (int i = 0; i < 50; i++) CHECK(box.writeStatus(Json::parse("{\"n\":" + std::to_string(i) + "}")));
		writeTextAtomic(box.inbox() / L"0000000000200-0000.json", R"({"v":1,"kind":"rlcareercore-command","cmd":"late"})");
		std::this_thread::sleep_for(std::chrono::milliseconds(400));  // read by the thread, taken by nobody
		box.stop();
		auto text = readText(box.statusFile());
		CHECK(text && Json::parse(*text)["n"].asInt() == 49);
		auto left = box.takeCommands();
		CHECK(left.size() == 1 && left[0]["cmd"].str() == "late");
	}
	{  // empty places for controllers: looked at again soon when that is quick, seldom when it takes long
		pads::Plan p;
		CHECK(p.due(0, false, 1000));
		p.looked(0, false, 0.02, 1000);
		CHECK(!p.due(0, false, 2900) && p.due(0, false, 3000) && p.due(0, true, 1001));
		p.looked(1, false, 85, 1000);
		CHECK(!p.due(1, false, 15000) && p.due(1, false, 16000));
	}
	CHECK(box.sendEvent("saved", Json::parse(R"({"index":2})")));
	int events = 0;
	for (auto& e : fs::directory_iterator(box.outbox())) {
		Json j = Json::parse(*readText(e.path()));
		CHECK(j["kind"].str() == "rlcareercore-event" && j["event"].str() == "saved" && j["index"].asInt() == 2 && j["v"].asInt() == kProtocol);
		events++;
	}
	CHECK(events == 1);
	std::error_code ec;
	fs::remove_all(dir, ec);
}

/** The menu in front: every key and button is its own (menukeys.h) */
static void testMenuKeys() {
	using namespace menukeys;
	// what BakkesMod does in every picture with our window: draw, then look at Escape, then close (bakkesmod.dll, seen in its
	// code and in bakkesmod.log). `keep`: what ingameKeepsEscape() does
	struct Bakkes {
		bool key = false, open = true;
		void look(bool menu, bool editor) {
			if (!open) return;
			if (key && overlay(editor, menu, key)) key = false, open = false;
			else if (menu && !editor) key = false;
		}
	};
	{  // one press, held for a while: one step back, and the window stays
		Bakkes bm;
		Esc esc;
		int downs = 0, ups = 0;
		for (int64_t t = 1000; t < 3000; t += 7) {
			const bool held = t >= 1100 && t < 2100;
			// Windows says it once, and again and again after half a second
			if (held && (t - 1100 < 7 || (t > 1600 && (t - 1600) % 35 < 7))) bm.key = true;
			if (!held) bm.key = false;
			const Esc::What w = esc.frame(bm.key, held, false, true, t);
			bm.key = false;  // ingameInput
			if (held && t % 21 == 0) bm.key = true;  // it comes right between our look and BakkesMod's
			downs += w == Esc::Down || w == Esc::Tap, ups += w == Esc::Up || w == Esc::Tap;
			bm.look(true, false);
		}
		CHECK(bm.open && downs == 1 && ups == 1);
	}
	{  // shorter than a picture, and twice in a row
		Esc esc;
		CHECK(esc.frame(false, false, true, true, 100) == Esc::Tap);
		CHECK(esc.frame(false, false, false, true, 116) == Esc::Nothing);
		CHECK(esc.frame(true, true, true, true, 300) == Esc::Down);
		CHECK(esc.frame(false, false, false, true, 340) == Esc::Nothing);
		CHECK(esc.frame(true, false, false, true, 345) == Esc::Nothing);  // a repeat that was still on its way
		CHECK(esc.frame(false, false, false, true, 400) == Esc::Up);
		CHECK(esc.frame(true, true, false, true, 420) == Esc::Down);
	}
	{  // the press that closed what stood before the menu does not go back in the menu too; another program's is not ours
		Esc esc;
		esc.settle(true, 100);
		CHECK(esc.frame(true, true, false, true, 110) == Esc::Nothing);
		CHECK(esc.frame(false, false, false, true, 170) == Esc::Up);
		CHECK(esc.frame(false, true, true, false, 200) == Esc::Nothing);
		CHECK(esc.frame(true, true, false, true, 300) == Esc::Down && esc.frame(true, true, false, false, 310) == Esc::Up);
	}
	// the car editor is still closed with Escape; without an Escape the menu has the mouse
	CHECK(overlay(true, false, true) && overlay(true, true, true) && overlay(false, true, false) && !overlay(false, true, true) && !overlay(false, false, false));

	CHECK(kind("Escape", false) == Key::Escape && kind("XboxTypeS_Start", true) == Key::Pad && kind("F", false) == Key::Other && kind("F2", false) == Key::Function);
	for (const char* k : {"Escape", "Tab", "T", "W", "Enter", "XboxTypeS_Start", "XboxTypeS_A"}) {
		const Key what = kind(k, k[0] == 'X');
		CHECK(take(true, what, 0) && take(true, what, 2) && !take(true, what, 1) && !take(false, what, 0));
	}
	CHECK(!take(true, kind("F2", false), 0));

	{  // text: the characters that come are taken, and made from the keys only where none ever comes
		Typing t;
		t.down('H', 100);
		t.down('I', 110);
		CHECK(!t.due(150) && t.due(160) == 'H' && !t.due(165) && t.due(170) == 'I' && !t.due(900));
		t.down('A', 1000);
		t.came();
		CHECK(!t.due(2000));
		t.down('B', 2000);
		CHECK(!t.due(3000));  // for good
		CHECK(Typing::writes('A', false, false) && Typing::writes(0xBA, false, false) && Typing::writes('Q', true, true) && !Typing::writes('V', true, false) && !Typing::writes('B', false, true));
		for (const int k : {0x08, 0x0D, 0x1B, 0x25, 0x2E, 0x70, 0x10}) CHECK(!Typing::writes(k, false, false));
	}

	// the controllers
	CHECK(button("XboxTypeS_A") == 0x1000 && button("XboxTypeS_DPad_Left") == 4 && button("XboxTypeS_LeftTrigger") == kLT && button("Gamepad_LeftStick_Up") == kUp && !button("Escape"));
	{  // an Xbox controller: read by us for good
		Source s;
		for (int64_t t = 0; t < 2000; t += 10) {
			const bool b = t >= 500 && t < 600;
			if (t == 520) s.heard(t);
			CHECK(s.mode(true, true, b, t) == Source::Xbox);
		}
		CHECK(s.mode(false, true, false, 2000) == Source::Away);
	}
	{  // one that only lies there, and another in the hands: the page reads; the Xbox one is used after all: back
		Source s;
		s.heard(1000);
		CHECK(s.mode(true, true, false, 1000) == Source::Xbox && s.mode(true, true, false, 1100) == Source::Xbox);
		CHECK(s.mode(true, true, false, 1160) == Source::Page && s.mode(true, true, false, 9000) == Source::Page);
		CHECK(s.mode(true, true, true, 9010) == Source::Xbox && s.mode(true, true, false, 9020) == Source::Xbox);
	}
	{  // none of XInput's at all
		Source s;
		CHECK(s.mode(true, false, false, 10) == Source::Page);
		s.heard(20);
		CHECK(s.mode(true, false, false, 400) == Source::Page && s.mode(true, true, false, 500) == Source::Xbox);
	}
	{  // several Xbox controllers: the one that was used last, never simply the first
		using pads::Use;
		pads::Pick p;
		const bool two[4] = {true, false, true, false}, later[4] = {false, false, true, false}, none[4] = {};
		const Use rest[4] = {}, third[4] = {pads::Rests, pads::Rests, pads::Button, pads::Rests}, hangs[4] = {pads::Stick, pads::Rests, pads::Button, pads::Rests}, first[4] = {pads::Button, pads::Rests, pads::Button, pads::Rests};
		CHECK(p.of(two, rest) == 0 && p.of(two, third) == 2 && p.of(two, rest) == 2 && p.of(two, first) == 2);
		CHECK(p.of(later, rest) == 2 && p.of(none, rest) == -1);
		pads::Pick q;
		const Use stick[4] = {pads::Stick};
		CHECK(q.of(two, stick) == 0 && q.of(two, hangs) == 2);
		CHECK(pads::use(0, 0, 0, 3000, -7000, 0, 0) == pads::Rests && pads::use(0, 0, 0, 0, 20000, 0, 0) == pads::Stick && pads::use(1, 0, 0, 0, 0, 0, 0) == pads::Button);
	}
}

static void testCatalog() {
	const char* raw = R"({"kind":"rlcareercore-items","build":"b1","products":[
		{"id":23,"slot":0,"label":"Octane","quality":1,"thumb":"Body_Octane_T_SF"},
		{"id":403,"slot":0,"label":"Dominus"},
		{"id":500,"slot":1,"label":"Flames","bodies":[23]},
		{"id":700,"slot":1,"label":"Stripes"},
		{"id":701,"slot":1,"label":"(Alpha Reward) Gold Stripes"},
		{"id":801,"slot":7,"label":"Matte"},
		{"id":802,"slot":12,"label":"Pearlescent"},
		{"id":999,"slot":1,"label":"Blueprint","blueprint":true},
		{"id":1000,"slot":30,"label":"A banner"}],
		"paints":[{"id":1,"label":"Crimson","hex":"#c41e2a"}]})";
	auto c = Catalog::fromJson(Json::parse(raw));
	CHECK(c->size() == 9);
	CHECK(c->list("decal").size() == 3);  // not the blueprint
	CHECK(c->list("decal")[0]->label == "Flames" && c->list("decal")[1]->label.find("Gold") != std::string::npos);  // "(Alpha Reward)" sorts under G
	CHECK(c->list("finish").size() == 2);
	CHECK(c->decalFits(500, 23) && !c->decalFits(500, 403) && c->decalFits(700, 403) && !c->decalFits(500, 0));
	CHECK(c->byId(23)->thumb == "Body_Octane_T_SF");
	CHECK(c->paints().size() == 1);
	CHECK(foldForSearch(u8"Fennec (Away) Räder ß") == "fennec away rader ss");
	CHECK(safeFileStem("Wheel_Crypt_T_SF/../x") == "Wheel_Crypt_T_SFx");
	CHECK(listOfProductSlot(12) == "finish" && listOfProductSlot(30).empty());
}

static bool approx(float a, float b, float eps = 1e-3f) { return std::fabs(a - b) <= eps; }

static void testStage() {
	using namespace stage;
	// angles and limits
	CHECK(approx(wrapDeg(-30.f), 330.f) && approx(wrapDeg(725.f), 5.f) && wrapDeg(360.f) == 0.f);
	CHECK(toUnrealAngle(90.f) == 16384 && toUnrealAngle(-90.f) == -16384 && toUnrealAngle(180.f) == -32768 && toUnrealAngle(450.f) == 16384);
	CHECK(clampElevation(-5.f) == kMinElevation && clampElevation(90.f) == kMaxElevation && clampElevation(12.f) == 12.f);
	CHECK(clampZoom(0.1f) == kMinZoom && clampZoom(9.f) == kMaxZoom && clampZoom(1.f) == 1.f);

	// the hitbox: the game's full size is halved, a half size stays, nothing known = an Octane
	V3 oct = hitboxHalf({118.f, 84.2f, 36.2f});
	CHECK(approx(oct.x, 59.f, 0.01f) && approx(oct.y, 42.1f, 0.01f) && approx(oct.z, 18.1f, 0.01f));
	CHECK(approx(hitboxHalf({64.4f, 42.f, 14.7f}).x, 64.4f));
	CHECK(approx(hitboxHalf({0.f, 0.f, 0.f}).x, 59.f));
	// the platform holds the turning box with room to spare; a bigger car gets a bigger one
	float r = platformRadius(oct);
	CHECK(r > std::hypot(oct.x, oct.y + 2.f) * 1.1f && r < 140.f);
	CHECK(platformRadius({65.f, 44.f, 18.f}) > r);
	const auto& rr = platformRadii();
	CHECK(std::is_sorted(rr.begin(), rr.end()) && rr.back() == kGlowOuter);
	for (float want : {kRimInner, 1.f, 0.715f, 0.725f, 0.93f})
		CHECK(std::find(rr.begin(), rr.end(), want) != rr.end());

	// framing: no panel = the middle; a panel from 56 % on: the middle of the 44 % left of it
	CHECK(approx(freeCenterNdc(1.f), 0.f));
	CHECK(approx(freeCenterNdc(0.44f), -0.56f));
	const float T = std::tan(27.5f * kPi / 180.f);
	float sh = framingShift(freeCenterNdc(0.44f), T);
	CHECK(sh > 0.f);                                // turned right: the car moves left
	CHECK(approx(std::tan(-sh) / T, -0.56f));        // and lands where it should (pinhole)
	// whatever the game's FOV rule is, the measured spot leads to it (here an ultrawide's wider view)
	float est = T;
	for (int i = 0; i < 80; i++) {
		float s2 = framingShift(-0.56f, est);
		est = updateTanHalf(est, s2, std::tan(-s2) / 0.75f);
	}
	CHECK(approx(est, 0.75f, 0.01f));
	CHECK(updateTanHalf(0.5f, 0.f, -0.5f) == 0.5f && updateTanHalf(0.5f, 0.3f, 0.4f) == 0.5f && updateTanHalf(0.5f, 0.3f, -9.f) == 0.5f);

	// distance: the platform takes kFill of the free width; zoom and less room move the camera
	float d = stageDistance(95.f, 60.f, T, 9.f / 16.f, 0.44f, 1.f);
	CHECK(approx(95.f / (d * T), kFill * 0.44f, 0.005f));
	CHECK(stageDistance(95.f, 60.f, T, 9.f / 16.f, 0.44f, 1.5f) > d && stageDistance(95.f, 60.f, T, 9.f / 16.f, 0.44f, 0.6f) < d);
	CHECK(stageDistance(95.f, 60.f, T, 9.f / 16.f, 0.30f, 1.f) > d);
	CHECK(stageDistance(95.f, 60.f, T, 10.f / 16.f, 0.42f, 1.f) > 0.f);  // 16:10
	float ultra = stageDistance(95.f, 60.f, T, 1440.f / 3440.f, 0.53f, 1.f);  // 21:9: the height decides
	CHECK(ultra * T * (1440.f / 3440.f) * 0.62f >= 60.f * 0.5f + 95.f * 0.3f - 0.01f);
	CHECK(95.f / (ultra * T) <= kFill * 0.53f + 1e-4f);

	// the camera: from the middle of the pitch, above the car, looking at it
	V3 t{0.f, -2300.f, 25.f};
	V3 eye = orbitPoint(t, 90.f, 9.f, 500.f);
	CHECK(approx(eye.x, 0.f, 0.01f) && approx(eye.y, -2300.f + 500.f * std::cos(9.f * kPi / 180.f), 0.05f) && eye.z > t.z);
	float pitch = 0, yaw = 0;
	lookAt(eye, t, &pitch, &yaw);
	CHECK(approx(pitch, -9.f, 0.01f) && approx(wrapDeg(yaw), 270.f, 0.01f));
	// the game rounds the direction: the car stands still in the picture all the same, also while the view breathes and
	// the width of the screen is measured from that very picture (it used to tremble with every picture, without end)
	{
		const V3 car{600.f, -2400.f, 17.f};
		const float real = .84f, asp = 9.f / 16.f;
		float est2 = .8f, px = 0.f, py = 0.f, step = 0.f, held = 0.f;
		int turned = 0;
		for (int i = 0; i < 1200; i++) {
			const float s3 = framingShift(.24f, est2), az = 60.f + std::sin(i * .004f) * 1.1f + i * .0145f;  // it breathes and goes round
			const View v = viewOf(car, az, 6.f + std::sin(i * .005f) * .5f, 300.f, s3 * 180.f / kPi, 7.f);
			// (the game's table of sines has an entry for every fourth step)
			const double a = (v.pitch >> 2) * 4 * kPi / 32768.0, b = (v.yaw >> 2) * 4 * kPi / 32768.0, x = car.x - v.eye.x, y = car.y - v.eye.y, z = car.z - v.eye.z;
			const double ahead = x * std::cos(a) * std::cos(b) + y * std::cos(a) * std::sin(b) + z * std::sin(a), right = -x * std::sin(b) + y * std::cos(b);
			const double up = -x * std::sin(a) * std::cos(b) - y * std::sin(a) * std::sin(b) + z * std::cos(a);
			const float nx = static_cast<float>(right / ahead / real), ny = static_cast<float>(up / ahead / real / asp);
			const float was = est2;
			est2 = updateTanHalf(est2, s3, nx);
			const float moved = std::max(std::fabs(nx - px) * 960.f, std::fabs(ny - py) * 540.f);
			px = nx, py = ny;
			if (i < 200) continue;
			if (i == 200) held = est2;
			step = std::max(step, moved);
			if (est2 != was) turned++;
		}
		CHECK(turned == 0 && approx(held, real, .005f) && approx(px, .24f, .003f));
		CHECK(step < .02f);  // pixels of a full HD picture, from one to the next
	}
	V2 tv = turn({10.f, 0.f}, 90.f);
	CHECK(approx(tv.x, 0.f) && approx(tv.y, 10.f));

	// the car's shape: wheels standing on the floor, the body inside the hitbox and never down to the floor
	auto wheels = defaultWheels({13.9f, 0.f, 20.8f}, oct);
	CHECK(wheels.size() == 4 && approx(wheels[0].x, 51.1f, 0.5f) && approx(wheels[2].x, -33.3f, 0.5f));
	auto box = carShape({0.f, 0.f, 17.f}, 0.f, {13.9f, 0.f, 20.8f}, oct, wheels, 0.f);
	CHECK(box.size() == 4 * 12 + 3 * 8);
	std::vector<int> parts;
	carShape({0.f, 0.f, 17.f}, 0.f, {13.9f, 0.f, 20.8f}, oct, wheels, 0.f, &parts);
	CHECK(parts == std::vector<int>({12, 12, 12, 12, 24}));
	float x0 = 1e9f, x1 = -1e9f, z0 = 1e9f, z1 = -1e9f, y1 = -1e9f;
	for (auto& c : box) x0 = std::min(x0, c.x), x1 = std::max(x1, c.x), z0 = std::min(z0, c.z), z1 = std::max(z1, c.z), y1 = std::max(y1, c.y);
	CHECK(approx(z0, 0.f, 0.01f) && approx(z1, 17.f + 20.8f + 18.1f, 0.01f));  // the wheels touch the floor
	CHECK(x1 < 13.9f + 59.f * 1.04f && x0 > 13.9f - 59.f * 1.04f - 4.f && y1 < 42.1f + 0.01f);  // about the hitbox
	for (auto& c : box)                                                                         // near the floor: only the tyres
		if (c.z < 8.f) CHECK(c.x < 51.1f + 12.6f && c.x > -33.3f - 15.1f);
	auto turned = carShape({0.f, 0.f, 17.f}, 90.f, {13.9f, 0.f, 20.8f}, oct, wheels, 0.f);
	float ty = -1e9f;
	for (auto& c : turned) ty = std::max(ty, c.y);
	CHECK(ty > 60.f && ty < 13.9f + 59.f * 1.04f);  // turned right: the nose points to +y

	// the car's outline on screen, and what is outside it
	auto hull = convexHull({{0, 0}, {10, 0}, {10, 10}, {0, 10}, {5, 5}, {2, 8}});
	CHECK(hull.size() == 4);
	CHECK(approx(hullDistance(hull, {5, 5}), -5.f) && approx(hullDistance(hull, {15, 5}), 5.f) && approx(hullDistance(hull, {13, 14}), 5.f));
	auto poly = [](std::initializer_list<V2> pts) {
		Poly p;
		for (V2 q : pts) {
			CV v;
			v.p = q;
			v.c[3] = 1.f;
			p.push_back(v);
		}
		return p;
	};
	float total = 0;
	for (auto& piece : outsideHull(poly({{-10, -10}, {30, -10}, {30, 30}, {-10, 30}}), hull)) total += polyArea(piece);
	CHECK(approx(total, 1600.f - 100.f, 0.05f));  // the car's square cut out of a bigger one, nothing lost or doubled
	CHECK(outsideHull(poly({{2, 2}, {8, 2}, {5, 8}}), hull).empty());  // behind the car: hidden
	{  // two parts (a wheel, the body): what lies between them stays
		std::vector<std::vector<V2>> parts{hull, convexHull({{20, 0}, {30, 0}, {30, 10}, {20, 10}})};
		float sum = 0;
		for (auto& piece : outsideHulls(poly({{0, 0}, {30, 0}, {30, 10}, {0, 10}}), parts)) sum += polyArea(piece);
		CHECK(approx(sum, 100.f, 0.01f));  // 300 minus the two 10 x 10 parts
		CHECK(outsideHulls(poly({{50, 50}, {60, 50}, {55, 60}}), parts).size() == 1);
	}
	auto far = outsideHull(poly({{50, 50}, {60, 50}, {55, 60}}), hull);
	CHECK(far.size() == 1 && approx(polyArea(far[0]), 50.f));
	total = 0;
	for (auto& piece : outsideHull(poly({{5, 2}, {15, 2}, {15, 8}, {5, 8}}), hull)) total += polyArea(piece);
	CHECK(approx(total, 30.f, 0.01f));  // half of it in front of the car's edge
	// colours run on along a cut
	Poly band = poly({{0, 0}, {10, 0}, {10, 1}, {0, 1}});
	band[1].c[0] = band[2].c[0] = 1.f;
	Poly right = clipHalfPlane(band, {5, -1}, {5, 5}, false);  // keeps x >= 5
	CHECK(right.size() == 4 && approx(polyArea(right), 5.f));
	bool half = false;
	for (auto& v : right)
		if (approx(v.p.x, 5.f)) half = approx(v.c[0], 0.5f);
	CHECK(half);

	// the dim: clear in the middle, full strength outside, soft between
	CHECK(vignetteAlpha(0.f, 0.5f) == 0.f && approx(vignetteAlpha(1.f, 0.5f), 0.5f) && vignetteAlpha(0.5f, 0.5f) > 0.f && vignetteAlpha(0.5f, 0.5f) < 0.5f);
	CHECK(vignetteAlpha(2.f, 0.5f) == vignetteAlpha(1.f, 0.5f) && vignetteAlpha(1.f, 3.f) == 1.f);
}

// the game's depth as one plain picture, on Windows' own software graphics card: with edge smoothing (several samples per
// pixel), and when the game only draws into a part of its texture
static void testDepthFlat() {
	using namespace depth;
	ID3D11Device* dev = nullptr;
	ID3D11DeviceContext* ctx = nullptr;
	if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return;
	for (UINT samples : {1u, 4u}) {
		D3D11_TEXTURE2D_DESC d{};
		d.Width = 64, d.Height = 32, d.MipLevels = d.ArraySize = 1, d.Format = DXGI_FORMAT_R24G8_TYPELESS, d.SampleDesc.Count = samples, d.BindFlags = D3D11_BIND_DEPTH_STENCIL;
		ID3D11Texture2D *game = nullptr, *copy = nullptr;
		CHECK(SUCCEEDED(dev->CreateTexture2D(&d, nullptr, &game)));
		D3D11_DEPTH_STENCIL_VIEW_DESC v{};
		v.Format = DXGI_FORMAT_D24_UNORM_S8_UINT, v.ViewDimension = samples > 1 ? D3D11_DSV_DIMENSION_TEXTURE2DMS : D3D11_DSV_DIMENSION_TEXTURE2D;
		ID3D11DepthStencilView* dsv = nullptr;
		CHECK(SUCCEEDED(dev->CreateDepthStencilView(game, &v, &dsv)));
		ctx->ClearDepthStencilView(dsv, D3D11_CLEAR_DEPTH, .75f, 0);
		ID3D11ShaderResourceView* view = nullptr;
		CHECK(copyLike(dev, game, &copy, &view));
		ctx->CopyResource(copy, game);
		Plain to;
		Flat flat;
		Small back;
		std::vector<float> out;
		CHECK(to.make(dev, 16, 8) && flat.lay(ctx, &view, 1, {0, 0, .5f, .5f}, to) && back.ask(ctx, to) && back.fetch(ctx, true, &out) == 1);
		CHECK(out.size() == 128 && std::fabs(out[0] - .75f) < 1e-4f && std::fabs(out[127] - .75f) < 1e-4f);
		CHECK(flat.takeLog().empty());
		to.drop(), back.drop(), flat.release();
		view->Release(), copy->Release(), dsv->Release(), game->Release();
	}
	ctx->Release(), dev->Release();
}

// a decal that moves is drawn in the middle of the game's picture: the context is as it was to the last corner, who looks at
// the game's drawing still stands there, and the picture is the same as on an empty context
static void testDecalLeavesNothing() {
	ID3D11Device* dev = nullptr;
	ID3D11DeviceContext* ctx = nullptr;
	if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return;
	const auto moves = gamelike::decal();
	CHECK(moves->any() && moves->program->ok());
	for (const bool writes : {false, true}) {
		ID3D11Texture2D* t = gamelike::decalTexture(dev, 64);
		ID3D11ShaderResourceView* sr = gamelike::decalView(dev, t);
		anim::Painter clean, painter;
		std::vector<std::string> still;
		const std::vector<anim::Want> wants(1, gamelike::worn("one", t, moves));
		ctx->ClearState();
		clean.draw(ctx, wants, .25, &still);
		const auto want = gamelike::pixels(dev, ctx, t);
		clean.draw(ctx, wants, .75, &still);
		const auto other = gamelike::pixels(dev, ctx, t);
		CHECK(still.empty() && want != other);
		clean.release();
		{
			gamelike::Context game(dev, ctx, sr, writes);
			const gamelike::Watch watch(ctx);
			const std::string was = anim::stateOf(ctx);
			painter.draw(ctx, wants, .75, &still);
			CHECK(anim::stateOf(ctx) == was);
			painter.draw(ctx, wants, .25, &still);
			CHECK(anim::stateOf(ctx) == was && still.empty());
			CHECK(watch.stands(ctx));
			CHECK(!hook::Aside::on(ctx));
			ctx->SetPredication(nullptr, FALSE);  // (it would hold for the way back to the processor, too)
			CHECK(gamelike::pixels(dev, ctx, t) == want);
		}
		painter.release();
		sr->Release(), t->Release();
	}
	{
		const hook::Aside one(ctx);
		{
			const hook::Aside two(ctx);
			CHECK(hook::Aside::on(ctx));
		}
		CHECK(hook::Aside::on(ctx));
	}
	CHECK(!hook::Aside::on(ctx));
	ctx->Release();
	CHECK(dev->Release() == 0);  // nothing of the game's is held on to
}

// a goal explosion is drawn in the moment the HUD begins. That moment is found in every picture, wherever in it the decals
// are drawn (one picture in so many it was not: the explosion flickered, and lay over the score)
static int g_huds = 0;
static void testHudMoment() {
	ID3D11Device* dev = nullptr;
	ID3D11DeviceContext* ctx = nullptr;
	if (FAILED(D3D11CreateDevice(nullptr, D3D_DRIVER_TYPE_WARP, nullptr, 0, nullptr, 0, D3D11_SDK_VERSION, &dev, nullptr, &ctx))) return;
	{
		gamelike::Pictures game(dev, ctx);
		ID3D11Texture2D* t[3];
		std::vector<anim::Want> wants;
		const auto moves = gamelike::decal();
		for (int i = 0; i < 3; i++) t[i] = gamelike::decalTexture(dev, 64), wants.push_back(gamelike::worn(std::to_string(i).c_str(), t[i], moves));
		ID3D11ShaderResourceView* any = gamelike::decalView(dev, t[0]);
		anim::Painter painter;
		std::vector<std::string> still;
		depth::Mask mask;
		const auto next = [&] { return mask.whole(any, static_cast<float>(game.w), static_cast<float>(game.h), game.screen, [](void*) { g_huds++; }); };
		for (int i = 0; i < 4; i++) game.draw(-1, {}), next();
		bool every = true, deep = true;
		std::vector<float> plain;
		for (int at = -1; at < game.steps(); at++) {
			g_huds = 0;
			game.draw(at, [&] { painter.draw(ctx, wants, at * .1 + .2, &still); });
			every = every && g_huds == 1 && mask.asked();
			// and what it gets to see is the same as without them
			const std::vector<float> now = gamelike::depths(dev, ctx, static_cast<ID3D11ShaderResourceView*>(mask.view()));
			if (at < 0) plain = now;
			deep = deep && !now.empty() && now == plain;
			next();
		}
		CHECK(every);
		CHECK(deep);
		CHECK(still.empty());
		mask.release(), painter.release();
		any->Release();
		for (auto* x : t) x->Release();
	}
	ctx->ClearState();
	ctx->Release();
	CHECK(dev->Release() == 0);
}

// what stands in front of the platform: the floor's plane, the game's depth numbers found among other things
static void testDepth() {
	using namespace depth;
	const Point three[3] = {{100, 700, .001f}, {1500, 720, .0011f}, {800, 1000, .004f}};
	const Floor fl = floorOf(three, 150.f);
	CHECK(fl.ok);
	for (const Point& p : three) CHECK(std::fabs(invAt(fl, p.x, p.y) - p.inv) < 1e-6f);
	const Point line[3] = {{0, 0, .001f}, {100, 100, .002f}, {200, 200, .003f}};
	CHECK(!floorOf(line, 150.f).ok);
	CHECK(!floorOf(three, 0.f).ok);
	// Rocket League's own: 0.999 - 9.99 / distance
	auto deep = [](float inv) { return .999f - 9.99f * inv; };
	auto at = [&](float inv, float high) { return deep(inv / (1.f - high / 150.f)); };  // the same ray meets something `high` above the floor
	std::vector<Sample> flat, grass, none;
	for (int i = 0; i < 400; i++) {
		const float inv = .0009f + .000012f * i;
		flat.push_back({inv, at(inv, i % 5 == 0 ? 20.f + i % 60 : 0.f)});  // every fifth: the car
		grass.push_back({inv, at(inv, i % 7 == 0 ? 30.f : (i * 37 % 100) / 100.f * 6.f)});
		none.push_back({inv, 1.f});
	}
	const Scale s = fit(flat, 150.f);
	CHECK(s.ok && std::fabs(s.zFar - .999f) < 1e-4f && std::fabs(s.zNear + 9.99f) < .05f && s.share > .75f);
	CHECK(std::fabs(heightOf(s, at(.003f, 12.f), .003f, 150.f) - 12.f) < .3f);
	CHECK(heightOf(s, 1.f, .003f, 150.f) < 0.f);  // the sky
	const Scale g = fit(grass, 150.f);  // blades everywhere: still the same numbers
	CHECK(!g.ok || (g.zFar == .999f && g.zNear == -9.99f));
	CHECK(!fit(none, 150.f).ok);  // an emptied buffer
	CHECK(!fit({}, 150.f).ok);
	// a depth without the car shows the floor best of all, and is still the wrong one
	std::vector<Sample> car, noCar;
	for (int i = 0; i < 40; i++) car.push_back({.003f, at(.003f, 8.f + i)}), noCar.push_back({.003f, at(.003f, i % 10 ? 0.f : 7.f)});
	CHECK(standing(s, car, 150.f) == 1.f && standing(s, noCar, 150.f) < .2f && standing(s, {}, 150.f) < 0.f && standing(Scale{}, car, 150.f) < 0.f);
	// the copies of a picture as measured in a replay: car not whole, whole four times, drawn once more at the end
	CHECK(firstFull({.98f, 1, 1, 1, 1, 1}, {.76f, 1, 1, 1, 1, .87f}) == 1);
	CHECK(firstFull({1, 1, 1}, {.98f, 1, .8f}) == 1 && firstFull({1, 1}, {1, .8f}) == 0);
	CHECK(firstFull({.9f, .5f, -1}, {.1f, .9f, -1}) == -1 && firstFull({-1, -1}, {-1, -1}) == -1 && firstFull({}, {}) == -1);
	CHECK(firstFull({.8f, .8f, .8f}, {-1, -1, -1}) == 1 && firstFull({-1, .8f, -1}, {-1, -1, -1}) == 1);  // no car to look for: not the very first
	const std::vector<Spot> box = {{100, 100}, {300, 100}, {300, 200}, {100, 200}}, back = {{100, 200}, {300, 200}, {300, 100}, {100, 100}};
	CHECK(inside(box, 200, 150, 10) && inside(back, 200, 150, 10) && !inside(box, 105, 150, 10) && !inside(box, 50, 150, 10) && !inside({}, 1, 1, 0));
	// the part of its texture the game draws into
	Part p;
	CHECK(partOf(0, 0, 960, 540, 1920, 1080, 16.f / 9, &p) && std::fabs(p.w - .5f) < 1e-4f && std::fabs(p.h - .5f) < 1e-4f);
	CHECK(!partOf(0, 0, 512, 512, 1920, 1080, 16.f / 9, &p) && !partOf(0, 0, 480, 270, 1920, 1080, 16.f / 9, &p) && !partOf(0, 0, 3840, 2160, 1920, 1080, 16.f / 9, &p));
	int copy = 0, view = 0;
	CHECK(formats(44, &copy, &view) && copy == 44 && formats(45, &copy, &view) && copy == 44 && !formats(28, &copy, &view));
}

static void testForfeit() {
	using namespace forfeit;
	// the command as the core sends it
	std::string err;
	Json c = Json::parse(R"({"v":1,"kind":"rlcareercore-command","at":1,"cmd":"forfeit-profile","match":7,
		"teams":{"orange":{"names":["nory","Kai"],"tolerance":2,"perGoal":0.2,"timeWeight":0.5,"seed":123456789012},"blue":null}})", &err);
	CHECK(err.empty() && validCommand(c, nullptr));
	Profile p;
	std::string why;
	CHECK(parse(c, &p, &why));
	CHECK(p.match == 7 && !p.team[0].on && p.team[1].on && p.any());
	CHECK(p.team[1].names.size() == 2 && p.team[1].names[0] == "nory");
	CHECK(approx(p.team[1].tolerance, 2.f) && approx(p.team[1].perGoal, 0.2f) && approx(p.team[1].timeWeight, 0.5f) && p.team[1].seed == 123456789012ull);
	Profile cleared;
	CHECK(parse(Json::parse(R"({"cmd":"forfeit-profile","match":7,"teams":{}})"), &cleared, nullptr) && !cleared.any());
	CHECK(parse(Json::parse(R"({"cmd":"forfeit-profile","teams":{"blue":{"perGoal":5,"timeWeight":-1}}})"), &cleared, nullptr));
	CHECK(cleared.team[0].on && cleared.team[0].perGoal == 1.f && cleared.team[0].timeWeight == 0.f && cleared.match == -1);
	CHECK(!parse(Json::parse(R"({"cmd":"forfeit-profile"})"), &cleared, &why) && !why.empty());
	CHECK(!parse(Json::parse(R"({"cmd":"forfeit-profile","teams":{"orange":"yes"}})"), &cleared, nullptr));
	// the user may give up: "you" with the names (the user first), no dice for blue
	Profile you;
	CHECK(parse(Json::parse(R"({"cmd":"forfeit-profile","match":9,"teams":{"orange":null},"you":{"names":["Me","Mate"]}})"), &you, nullptr));
	CHECK(you.you && you.any() && !you.team[0].on && you.youNames.size() == 2 && you.youNames[0] == "Me");
	CHECK(chance(5, you.team[0], 1.f) == 0.f);
	CHECK(youLine(1, true) == "Du gibst auf" && youLine(2, false) == "Your team forfeits" && !offerLine(true).empty());
	CHECK(!p.you);  // no "you": the user can not give up

	{  // whose match is it: the profile of a series' first game must outlive the arena from before (issue 84)
		Watch w;
		CHECK(!w.gone(1000) && !w.gone(1000 + kWaitMs * 2));  // sent early, Rocket League still starts: it waits
		CHECK(w.see(0xF1, 2000) && w.on);                     // free play on its way out, "offline" for a moment
		CHECK(!w.see(0xF1, 2200));
		CHECK(!w.gone(17000) && !w.on);                       // gone after a long load: the profile stays
		CHECK(!w.gone(18000));
		CHECK(w.see(0xA1, 20000) && !w.see(0xA1, 20200));     // the match
		w.kickedOff();
		CHECK(w.gone(21000));                                 // left after its kickoff: the profile goes with it
		w = {};
		CHECK(w.see(0xF1, 1000) && w.see(0xA1, 1200) && !w.begun);  // straight from one to the other: a new start
		w.kickedOff();
		CHECK(w.see(0xA2, 1400) && !w.begun);
		w = {};
		w.kickedOff();                                        // a countdown nobody watches says nothing
		CHECK(!w.begun);
		int64_t t = 1000;
		w.see(0xB1, t);
		for (int i = 0; i < 49; i++) w.see(0xB1, t += 200);
		CHECK(!w.begun);
		w.see(0xB1, t += 200);
		CHECK(w.begun && w.gone(t));                          // loaded into a running match: 10 s in it are enough
		w = {};
		w.see(0xF1, 1000);
		CHECK(!w.gone(1200) && !w.gone(1200 + kWaitMs - 1) && w.gone(1200 + kWaitMs));  // no match came
	}

	// how much of the match is played
	CHECK(approx(elapsedFraction(150.f, 150.f, false), 0.5f) && elapsedFraction(300.f, 0.f, true) == 1.f && elapsedFraction(0.f, 0.f, false) == 0.f);
	// the chance: from `tolerance` goals behind, more per goal and later
	const Team& o = p.team[1];
	CHECK(chance(0, o, 1.f) == 0.f && chance(-2, o, 1.f) == 0.f);   // not behind
	CHECK(chance(1, o, 1.f) == 0.f);                                 // (1 - 2 + 1) = 0: not yet
	CHECK(approx(chance(2, o, 0.f), 0.2f) && approx(chance(2, o, 0.5f), 0.25f) && approx(chance(3, o, 1.f), 0.6f));
	CHECK(chance(9, o, 1.f) == kMaxChance);                          // never certain
	CHECK(chance(5, p.team[0], 1.f) == 0.f);                         // no profile: never
	// the dice: the same for the same seed and roll, in [0, 1), about even
	CHECK(roll(42, 0) == roll(42, 0) && roll(42, 0) != roll(42, 1) && roll(42, 0) != roll(43, 0));
	double sum = 0, lo = 1, hi = 0;
	for (int i = 0; i < 20000; i++) {
		double r = roll(o.seed, i);
		sum += r, lo = std::min(lo, r), hi = std::max(hi, r);
	}
	CHECK(lo >= 0.0 && hi < 1.0 && std::fabs(sum / 20000 - 0.5) < 0.01);
	int under = 0;  // a chance of 0.25 comes up about a quarter of the time
	for (int i = 0; i < 20000; i++) under += roll(99, i) < 0.25 ? 1 : 0;
	CHECK(std::abs(under - 5000) < 300);
	// the notice's words
	Team one;
	one.names = {"nory"};
	CHECK(giveUpLine(one, 1, true) == "nory gibt auf" && giveUpLine(one, 1, false) == "nory forfeits");
	CHECK(giveUpLine(o, 1, true) == "Team Orange gibt auf" && giveUpLine(o, 0, false) == "Team Blue forfeits");
	CHECK(voteLine(1, 1, 2, true) == "Team Orange: Aufgabe 1/2" && voteLine(0, 2, 3, false) == "Team Blue: forfeit 2/3");
}

static void testKickoff() {
	using namespace kickoff;
	std::string err, why;
	Json c = Json::parse(R"({"v":1,"kind":"rlcareercore-command","at":1,"cmd":"hold-kickoff","match":12,"on":true,"release":"focus+input","timeout":300})", &err);
	CHECK(err.empty() && validCommand(c, nullptr));
	Hold h;
	CHECK(parse(c, &h, &why) && why.empty());
	CHECK(h.on && h.match == 12 && h.release == "focus+input" && h.timeoutS == 300 && h.lang == -1);
	CHECK(parse(Json::parse(R"({"cmd":"hold-kickoff","match":12,"on":false})"), &h, &why) && !h.on && h.match == 12);
	CHECK(!parse(Json::parse(R"({"cmd":"hold-kickoff","match":12})"), &h, &why) && !why.empty());  // on is required
	why.clear();
	CHECK(parse(Json::parse(R"({"cmd":"hold-kickoff","on":true,"timeout":1,"release":"input","lang":"en"})"), &h, &why));
	CHECK(h.timeoutS == kMinTimeoutS && h.release == "focus+input" && !why.empty() && h.lang == 0 && h.match == -1);
	CHECK(parse(Json::parse(R"({"cmd":"hold-kickoff","on":true,"timeout":99999,"lang":"de"})"), &h, &why) && h.timeoutS == kMaxTimeoutS && h.lang == 1);
	CHECK(parse(Json::parse(R"({"cmd":"hold-kickoff","on":true})"), &h, &why) && h.timeoutS == kDefaultTimeoutS);
	// the words (German with "ss", never the sharp s)
	CHECK(readyLine(true) == "Bereit? Drück eine Taste" && readyLine(false) == "Ready? Press any button");
	CHECK(startsInLine(272, true) == "Startet von selbst in 4:32" && startsInLine(5, false) == "Starts by itself in 0:05");
	CHECK(startsInLine(-3, false) == "Starts by itself in 0:00");
	// when a press counts
	{
		// the bots: a press waits until every started bot is ready, at least the grace, at most kBotWaitMs
		BotWait b;
		b.reset(100000);
		CHECK(!b.pending() && b.started() == 0);
		CHECK(!b.start(7, 100000 - kBotStaleMs - 1));  // from before the hold: another match
		CHECK(b.start(7, 101000) && !b.start(7, 101200));
		CHECK(b.start(8, 101100) && b.started() == 2 && b.pending());
		CHECK(!releaseAfterPress(b, 100000, 0, 110000));                 // no press yet
		CHECK(!releaseAfterPress(b, 100000, 102000, 103000));            // pressed, bots loading
		CHECK(b.ready(7, 104000) && !b.ready(7, 104100) && b.pending());
		CHECK(b.ready(8, 105000) && !b.pending() && b.readyCount() == 2);
		CHECK(releaseAfterPress(b, 100000, 102000, 105100));             // all ready: go
		BotWait none;
		none.reset(100000);
		CHECK(!releaseAfterPress(none, 100000, 100200, 100500));         // no relay yet: the grace first
		CHECK(releaseAfterPress(none, 100000, 100200, 100000 + kBotGraceMs));  // Psyonix bots: nothing to wait for
		BotWait stuck;
		stuck.reset(100000);
		stuck.start(9, 100500);
		CHECK(!releaseAfterPress(stuck, 100000, 102000, 102000 + kBotWaitMs - 1));
		CHECK(releaseAfterPress(stuck, 100000, 102000, 102000 + kBotWaitMs));  // never longer than that
		CHECK(kBotWaitMs > 30000);                                       // SeerV6: about 30 s on a slow disk
		CHECK(!startWithoutBots(0, 200000));                             // nothing pressed yet
		CHECK(!startWithoutBots(102000, 102000 + kBotSkipMs - 1));       // a double press is not "without them"
		CHECK(startWithoutBots(102000, 102000 + kBotSkipMs));
		BotWait late;
		late.reset(100000);
		CHECK(late.ready(4, 103000) && late.started() == 1 && !late.pending());  // a ready without its start counts
		CHECK(botsLine(1, 3, false) == "Bots loading \xe2\x80\xa6 1/3");
		CHECK(botsLine(2, 2, true) == "Bots laden \xe2\x80\xa6 2/2");
		// a 1-minute game is a 5-minute one with its clock set to 1:00: at its first kickoff it has not been played
		CHECK(playedSeconds(false, 0.f, 300.f, 60.f, 60) == 0.f);
		CHECK(playedSeconds(false, 0.f, 300.f, 45.f, 60) == 15.f);
		CHECK(playedSeconds(false, 0.f, 300.f, 300.f, 60) == 0.f);   // the clock not set yet
		CHECK(playedSeconds(false, 0.f, 300.f, 60.f, 0) == 240.f);   // the game's own 5 minutes, 4 played
		CHECK(playedSeconds(false, 0.f, 300.f, 290.f, 600) == 10.f); // a longer want is not a short clock
		CHECK(playedSeconds(true, 33.f, 300.f, 0.f, 60) == 33.f);    // unlimited time: the game's own count
	}
	PressWatch w;
	std::vector<bool> none(8, false), alt = none, key = none, both = none;
	alt[0] = true;
	key[3] = true;
	both[0] = both[3] = true;
	CHECK(!w.update(false, 0, key));      // not in front: nothing counts
	CHECK(!w.update(true, 100, alt));     // Alt+Tab brought it in front, Alt still held
	CHECK(!w.update(true, 200, both));    // a press in the first 0.3 s: the click or the switch
	CHECK(!w.settled(399) && w.settled(400));
	CHECK(!w.update(true, 450, both));    // held from before: no new press
	CHECK(!w.update(true, 500, none));
	CHECK(w.update(true, 550, key));      // down now: ready
	CHECK(!w.update(true, 600, key));     // still held: once
	CHECK(!w.update(false, 700, none) && !w.settled(700));
	CHECK(!w.update(true, 800, none) && !w.update(true, 900, key));  // back in front: settles again first
	CHECK(!w.update(true, 1150, none) && w.update(true, 1200, key));
	w.reset();
	CHECK(!w.update(true, 5000, key) && !w.update(true, 5400, key));  // first frame only reads
}

static void testBotNames() {
	using namespace botnames;
	const std::vector<std::pair<std::string,std::string>> clan = {{"slipz","[AGG] slipz"}};
	CHECK(chatSender("[AGG] slipz", clan, false) == "slipz");
	CHECK(chatSender("[TEAM] [AGG] slipz", clan, false) == "[TEAM] slipz");
	CHECK(chatSender("[TEAM] slipz", clan, true) == "[TEAM] [AGG] slipz");
	CHECK(chatSender("[AGG] slipz", clan, true) == "[AGG] slipz");
	CHECK(chatSender("[ABC] other", clan, false) == "[ABC] other");
	// the lines with the MMR: found by the name in the game, only sound ones taken
	const auto lines = boardNames(Json::parse("{\"list\":[{\"name\":\"slipz\",\"shown\":\"[1650] [GG] slipz\"},"
	                                          "{\"name\":\"K\xC3\xA9rian\",\"shown\":\"[2103] K\xC3\xA9rian\"},"
	                                          "{\"name\":\"other\",\"shown\":\"[1] somebody\"},{\"name\":\"x\",\"shown\":\"x\"},{\"name\":\"\",\"shown\":\"[1] \"}]}"));
	CHECK(lines.size() == 2);
	CHECK(boardName(lines, "slipz") && boardName(lines, "slipz")->shown == "[1650] [GG] slipz");
	CHECK(boardName(lines, "Kerian") == &lines[1]);  // as the game has it: plain letters
	CHECK(!boardName(lines, "[1650] [GG] slipz") && !boardName(lines, "") && !boardName(lines, "nobody"));
	CHECK(boardNames(Json::parse("{\"list\":[]}")).empty() && boardNames(Json::parse("{}")).empty());
	// the user's row carries the clan tag in the game, the list has the name without it
	const std::vector<std::pair<std::string, std::string>> clans = {{"slipz", "[GG] slipz"}, {"Zen", "[XX] Zen"}};
	CHECK(boardName(lines, "[GG] slipz", clans) == &lines[0] && boardName(lines, "slipz", clans) == &lines[0]);
	CHECK(!boardName(lines, "[GG] slipz", {}) && !boardName(lines, "[XX] Zen", clans) && !boardName(lines, "", clans));
	// the settings of RL Career Hub's plugin in BakkesMod's config
	const auto cfg = settingNames("cl_x \"1\" //a\r\nrlcareer_photos \"1\" //Career players' photos\nrlcareer_match_args \"?a b\"\nxrlcareer_no \"1\"\nrlcareer_broken\n", "rlcareer_");
	CHECK(cfg.size() == 2 && cfg[0] == "rlcareer_photos" && cfg[1] == "rlcareer_match_args");
	CHECK(settingNames("", "rlcareer_").empty());
	// accents to ASCII, other characters out, spaces tidied
	CHECK(plain("K\xC3\xA9rian") == "Kerian");
	CHECK(plain("Stra\xC3\x9F" "e") == "Strasse");
	CHECK(plain("\xC5\x81ukasz \xC5\xBB") == "Lukasz Z");
	CHECK(plain("  a\xE2\x98\x85  b ") == "a b");
	CHECK(plain("\xE6\x97\xA5\xE6\x9C\xAC").empty());
	CHECK(plain("snuckon") == "snuckon");
	// how the game shows "Kérian" set byte by byte: U+FFC3 U+FFA9
	CHECK(asGameReads("K\xC3\xA9rian") == "K\xEF\xBF\x83\xEF\xBE\xA9rian");
	CHECK(asGameReads("abc") == "abc");
	// the user's own name: written again only when it is really another one
	CHECK(carries("ikwy", "ikwy") && carries(asGameReads("K\xC3\xA9rian"), "K\xC3\xA9rian"));
	CHECK(carries("0123456789012345678901234567890X", "0123456789012345678901234567890XYZ"));
	CHECK(!carries("", "ikwy") && !carries("SomeEpicName", "ikwy") && !carries("ikwy", "[GG] ikwy") && !carries("ikw", "ikwy"));

	const std::vector<std::string> mine = {"Hyderr", "Gramma"};
	const std::vector<std::string> theirs = {"snuckon", "K\xC3\xA9rian", "Thyyder"};
	// the test match: mates and opponents mixed up, a broken name, one bot with Rocket League's own name
	std::vector<Bot> bots = {{0, "snuckon"}, {0, "Gramma"}, {1, "Hyderr"}, {1, asGameReads("K\xC3\xA9rian")}, {1, "Slider"}};
	std::vector<Rename> r = plan(bots, 0, mine, theirs);
	std::vector<std::string> now;
	for (const Bot& b : bots) now.push_back(b.name);
	bool clash = false;
	for (const Rename& x : r) {
		now[x.bot] = x.name;
		for (size_t i = 0; i < now.size(); i++)
			for (size_t k = i + 1; k < now.size(); k++)
				if (now[i] == now[k]) clash = true;
	}
	CHECK(!clash);  // never two bots with one name, not even for a moment
	CHECK(now[0] == "Hyderr" && now[1] == "Gramma");
	CHECK(now[3] == "Kerian");
	CHECK((now[2] == "snuckon" && now[4] == "Thyyder") || (now[2] == "Thyyder" && now[4] == "snuckon"));
	// right already: nothing to do
	std::vector<Bot> fine = {{0, "Hyderr"}, {0, "Gramma"}, {1, "snuckon"}, {1, "Kerian"}, {1, "Thyyder"}};
	CHECK(plan(fine, 0, mine, theirs).empty());
	// the user on orange: the sides turn
	std::vector<Bot> flip = {{1, "Hyderr"}, {1, "Gramma"}, {0, "snuckon"}, {0, "Kerian"}, {0, "Thyyder"}};
	CHECK(plan(flip, 1, mine, theirs).empty());
	// a straight swap between two bots goes over a passing name
	std::vector<Bot> ring = {{0, "snuckon"}, {1, "Hyderr"}};
	std::vector<Rename> rr = plan(ring, 0, {"Hyderr"}, {"snuckon"});
	std::vector<std::string> rn = {"snuckon", "Hyderr"};
	bool rclash = false;
	for (const Rename& x : rr) {
		rn[x.bot] = x.name;
		if (rn[0] == rn[1]) rclash = true;
	}
	CHECK(!rclash && rn[0] == "Hyderr" && rn[1] == "snuckon" && rr.size() == 3);
	// a crew role behind the name or a clan tag in front: everybody keeps their own, whatever order they stand in
	CHECK(bare("Paskii | Tester") == "Paskii" && bare("[ONL] Nachitow") == "Nachitow" && bare("[GG] a | b | Tester") == "a | b");
	CHECK(bare("Zen") == "Zen" && bare("[Zen]") == "[Zen]" && bare("[GG] ") == "[GG] " && bare(" | x") == " | x" && bare("").empty());
	const auto after = [](const std::vector<Bot>& b, const std::vector<std::string>& a, const std::vector<std::string>& o) {
		std::vector<std::string> n;
		for (const Bot& x : b) n.push_back(x.name);
		for (const Rename& x : plan(b, 0, a, o)) n[x.bot] = x.name;
		return n;
	};
	using Names = std::vector<std::string>;
	CHECK(after({{1, "ShadowTV | Tester"}, {1, "KineticYT | Tester"}}, {}, {"KineticYT", "ShadowTV"}) == Names({"ShadowTV", "KineticYT"}));
	CHECK(after({{0, "Silas | Tester"}, {0, "Nachitow | Tester"}, {0, "Baz | Tester"}}, {"Nachitow", "Baz", "Silas"}, {}) == Names({"Silas", "Nachitow", "Baz"}));
	CHECK(after({{1, "Nachitow"}, {1, "Baz"}}, {}, {"[ONL] Baz", "[ONL] Nachitow"}) == Names({"[ONL] Nachitow", "[ONL] Baz"}));
	CHECK(after({{0, asGameReads("K\xC3\xA9rian | Tester")}, {0, "Baz | Tester"}}, {"Baz", "K\xC3\xA9rian"}, {}) == Names({"Kerian", "Baz"}));
	CHECK(after({{0, "Slider"}, {0, "Baz | Tester"}}, {"Baz", "Silas"}, {}) == Names({"Silas", "Baz"}));  // the others still get what is free
	// more bots than names: the rest keep theirs; no team of the user: nothing
	CHECK(plan({{0, "A"}, {0, "B"}}, 0, {"Hyderr"}, {}).size() == 1);
	CHECK(plan(bots, -1, mine, theirs).empty());
}

static void testRumble() {
	using namespace rumble;
	std::vector<Car> cars = {{"J\xC3\xB6sh.", 1, 100.4f, -2000.f, "SpecialPickup_BallFreeze_TA", "Freeze"}, {"Nico", 0, 0.f, 0.f, "", ""}};
	const std::string was = held(cars);
	cars[0].x = 900.f, cars[1].y = -77.f;
	CHECK(held(cars) == was);              // driving about is no reason to write
	cars[1].kind = "SpecialPickup_Swapper_TA";
	CHECK(held(cars) != was);
	const std::string has = held(cars);
	cars[1].used = true;
	CHECK(held(cars) != has);
	const Json j = Json::parse(toJson(cars, 1798440000123LL).dump());
	CHECK(j["cars"].size() == 2 && j["at"].asNumber() == 1798440000123.0);
	CHECK(j["cars"][size_t(0)]["name"].asString() == "J\xC3\xB6sh." && j["cars"][size_t(0)]["x"].asInt() == 900);
	CHECK(j["cars"][size_t(1)]["kind"].asString() == "SpecialPickup_Swapper_TA" && j["cars"][size_t(1)]["team"].asInt(-1) == 0);
	CHECK(held({}).empty());
	// only the match that asked, and nothing before anybody did
	Watch w;
	CHECK(!w.in(0x100, 1000));
	w.ask(1000);
	CHECK(!w.in(0, 1500) && w.on);              // the match is still loading
	CHECK(w.in(0x100, 2000) && w.in(0x100, 900000));
	CHECK(!w.in(0x200, 900100) && !w.on);       // the next one, whatever it is
	CHECK(!w.in(0x100, 900200));
	w.ask(1000), w.in(0x100, 1100);
	CHECK(!w.in(0, 1200) && !w.on);             // left for the menu
	w.ask(1000);
	CHECK(!w.in(0, 1000 + kForgetMs + 1) && !w.on);  // no match came
	w.ask(1000), w.in(0x100, 1100), w.stop();
	CHECK(!w.in(0x100, 1200));
}

static void testCrowd() {
	using namespace crowd;
	Want w = parse(Json::parse(R"({"cmd":"crowd","match":614,"volume":150})"));
	CHECK(w.on && w.volume == 1.5f && w.match == 614);
	CHECK(parse(Json::parse(R"({"match":3,"volume":0})")).on);         // silent is an order too
	CHECK(!parse(Json::parse(R"({"match":3,"volume":-1})")).on);       // as in Rocket League
	CHECK(!parse(Json::parse(R"({"match":3})")).on);
	CHECK(!parse(Json::parse(R"({"volume":"loud"})")).on);
	CHECK(parse(Json::parse(R"({"volume":100000})")).volume == kMax);
	// a goal or the end: never louder than the game itself can be; without an order as the player set it
	Want loud = parse(Json::parse(R"({"volume":200})"));
	CHECK(target(loud, 0.75f, false) == 2.f && target(loud, 0.75f, true) == kLoudMax);
	Want soft = parse(Json::parse(R"({"volume":50})"));
	CHECK(target(soft, 0.75f, true) == 0.5f);
	CHECK(target(Want{}, 0.75f, true) == 0.75f && target(Want{}, 0.f, false) == 0.f);
	// faded: up slowly, out of the way of a cheer within a tenth of a second, and it arrives
	float v = 0.75f;
	int ms = 0;
	for (; v < 2.f && ms < 10000; ms += 50) {
		const float to = fade(v, 2.f, false, 50);
		CHECK(to > v && to - v < 0.05f);
		v = to;
	}
	CHECK(v == 2.f && ms > 1000 && ms < 2500);
	for (ms = 0; v > 1.f && ms < 1000; ms += 50) v = fade(v, 1.f, true, 50);
	CHECK(v == 1.f && ms <= 100);
	CHECK(fade(1.f, 0.f, false, 50) > 0.9f);       // silent elsewhere: faded too
	CHECK(fade(1.f, 2.f, false, 60000) < 1.2f);    // a long pause between two looks is no jump
}

// the user's own name: readable in the game, and still found by everything that looks a player up by name
static void testOwnName() {
	using namespace botnames;
	const std::string warden = "W\xC3\xA2rd\xC3\xAAn";
	// plain names go into the game as before
	for (const char* n : {"ikwy", "[GG] ikwy", " a  b ", "0123456789012345678901234567890123456789", ""}) CHECK(gameName(n) == n);
	// accents, with and without a clan tag; nothing readable: Rocket League's own name stays
	CHECK(gameName(warden) == "Warden" && gameName("[GG] " + warden) == "[GG] Warden");
	CHECK(gameName("\xE6\x97\xA5\xE6\x9C\xAC").empty() && gameName("[GG] \xE6\x97\xA5\xE6\x9C\xAC").empty());
	// the broken form from before is not the name: it is written once more, and then no more
	CHECK(!carries(asGameReads(warden), gameName(warden)) && carries("Warden", gameName(warden)));
	// 32 characters: letters, not bytes, and never half a letter
	const std::string full = std::string(31, 'a') + "\xC3\xA9";
	CHECK(firstChars(full, 32) == full && firstChars(full + "x", 32) == full && firstChars("ikwy", 32) == "ikwy");
	CHECK(firstChars(std::string(40, 'a'), 32) == std::string(32, 'a') && gameName(full) == std::string(31, 'a') + "e");
	const std::string tagged = "[GG] " + full;  // the game cuts it
	CHECK(carries(gameName(tagged).substr(0, 32), gameName(tagged)));
	// found by the name the game has now: the MMR line, the chat, titles and decals
	const auto lines = boardNames(Json::parse("{\"list\":[{\"name\":\"" + warden + "\",\"shown\":\"[1650] [GG] " + warden + "\"},{\"name\":\"" + full + "\",\"shown\":\"[1] " + full + "\"}]}"));
	const std::vector<std::pair<std::string, std::string>> clans = {{warden, "[GG] " + warden}, {full, tagged}};
	CHECK(lines.size() == 2);
	CHECK(boardName(lines, gameName(warden)) == &lines[0] && boardName(lines, gameName("[GG] " + warden), clans) == &lines[0]);
	CHECK(boardName(lines, gameName(full)) == &lines[1] && boardName(lines, gameName(tagged).substr(0, 32), clans) == &lines[1]);
	CHECK(chatSender(gameName("[GG] " + warden), clans, false) == warden);
	CHECK(chatSender(gameName(tagged).substr(0, 32), clans, false) == full);
	CHECK(titlefx::keyOf(gameName(warden)) == titlefx::keyOf(plain(warden)));
	// a guest's own line: only a name with other letters changes, and only what is shown
	CHECK(guestLine("ikwy", "Career").empty() && guestLine("", "Career").empty());
	CHECK(guestLine(warden, "Career") == "Warden");
	CHECK(guestLine("We\xCC\x81n", "Career") == "Wen");                   // the accent as a character of its own
	CHECK(guestLine("W\xCE\x9Brd\xCE\x9En", warden) == "Warden");         // Greek letters for A and E: the career's name
	CHECK(guestLine("W\xCE\x9Brd\xCE\x9En", "") == "Wrdn");
	CHECK(guestLine(asGameReads(warden), warden) == "Warden");
	CHECK(guestLine("\xE6\x97\xA5\xE6\x9C\xAC", "").empty());
}

// RL Career Hub's pictures on a guest's scoreboard: off, and back as the player had them
static void testPhotos() {
	struct Pc {  // what stays when Rocket League closes: the setting (saved or not) and our file
		std::string cvar = "1";
		std::optional<std::string> file;
		void run(photos::Switch& s, bool guest, int64_t now) {
			if (!s.begun()) s.begin(file, now);
			const photos::Step st = s.look(guest, cvar, now);
			if (st.keep) file = st.keep;
			if (st.set) cvar = *st.set;
			if (st.forget) file.reset();
		}
	};
	{  // the host and every match alone: nothing happens
		Pc pc;
		photos::Switch s;
		for (int t = 0; t < 20000; t += 100) pc.run(s, false, t);
		CHECK(pc.cvar == "1" && !pc.file && !s.leave(pc.cvar));
	}
	{  // a guest's match and after it, twice; another plugin turns them on in between
		Pc pc;
		photos::Switch s;
		for (int k = 0; k < 2; k++) {
			pc.run(s, true, 100);
			CHECK(pc.cvar == "0" && pc.file == "1");
			pc.cvar = "1";
			pc.run(s, true, 200);
			CHECK(pc.cvar == "0" && pc.file == "1");
			pc.run(s, false, 300);
			CHECK(pc.cvar == "1" && !pc.file);
		}
	}
	{  // the player has them off: they stay off
		Pc pc;
		pc.cvar = "0";
		photos::Switch s;
		pc.run(s, true, 100);
		CHECK(!pc.file && !s.leave(pc.cvar));
		pc.run(s, false, 200);
		CHECK(pc.cvar == "0" && !pc.file);
	}
	for (const bool saved : {true, false})  // a crash in the match: BakkesMod had saved the "0", or not
		for (const bool late : {true, false}) {  // and reads what it saved after or before our first look
			Pc pc;
			photos::Switch before, after;
			pc.run(before, true, 100);
			const std::string config = saved ? "0" : "1";
			pc.cvar = late ? "1" : config;
			pc.run(after, false, 1000);
			CHECK(pc.file == "1");
			if (late) pc.cvar = config;
			pc.run(after, false, 1100);
			CHECK(pc.cvar == "1");
			pc.run(after, false, 1000 + photos::kSettleMs);
			CHECK(pc.cvar == "1" && !pc.file);
			pc.cvar = "0";  // from here on it is the player's again
			pc.run(after, false, 20000);
			CHECK(pc.cvar == "0" && !pc.file);
		}
	{  // after a crash straight into the next match of a friend
		Pc pc;
		photos::Switch before, after;
		pc.run(before, true, 100);
		pc.run(after, true, 1000);
		CHECK(pc.cvar == "0" && pc.file == "1");
		pc.run(after, false, 90000);
		CHECK(pc.cvar == "1" && !pc.file);
	}
	{  // our plugin goes in the match: back at once, the file stays for a "0" that was saved
		Pc pc;
		photos::Switch s, next;
		pc.run(s, true, 100);
		CHECK(s.leave(pc.cvar) == "1" && pc.file == "1");
		pc.run(next, false, 1000);
		CHECK(pc.cvar == "1");
	}
}

static void testMatchLength() {
	using namespace matchlen;
	Want w = parse(Json::parse(R"({"cmd":"match-length","seconds":120,"match":614})"));
	CHECK(w.seconds == 120 && w.match == 614);
	CHECK(parse(Json::parse(R"({"seconds":0})")).seconds == 0);
	CHECK(parse(Json::parse(R"({"seconds":10})")).seconds == 0);    // too short: off
	CHECK(parse(Json::parse(R"({"seconds":300})")).seconds == 0);   // 5 minutes is the game's own
	CHECK(parse(Json::parse("[1]")).seconds == 0);
	// only at the start of a game
	CHECK(shouldApply(120, 300, 300, false, false));
	CHECK(shouldApply(60, 296, 300, false, false));        // the countdown has begun: still the start
	CHECK(!shouldApply(120, 250, 300, false, false));      // under way
	CHECK(!shouldApply(120, 120, 300, false, false));      // set already
	CHECK(!shouldApply(120, 300, 300, true, false));       // overtime
	CHECK(!shouldApply(120, 300, 300, false, true));       // over
	CHECK(!shouldApply(0, 300, 300, false, false));        // off
}

static void testOvertime() {
	using namespace overtime;
	Clock c;
	Look l;
	auto at = [&](int ms, int secs, bool inPlay) {
		l.now += ms, l.secs = secs, l.inPlay = inPlay;
		return seconds(c, l);
	};
	auto play = [&](int ms, int secs) {
		float v = 0.f;
		for (int i = 0; i < ms; i += 200) v = at(200, secs, true);
		return v;
	};
	auto near2 = [](float a, float b) { return std::fabs(a - b) < 0.01f; };
	l.now = 1000;

	// the host: the game time played since overtime was first seen, whatever the game clock says
	l.played = 312.4f;
	CHECK(at(200, 0, false) == 0.f && c.source == Source::None);
	l.overtime = true;
	CHECK(at(200, 0, false) == 0.f && c.source == Source::Host);
	l.played = 375.9f;
	CHECK(near2(at(200, 99, false), 63.5f));
	l.played = 300.f;
	CHECK(at(200, 99, true) == 0.f);  // never negative

	// a guest: the played time stands still, the game clock counts up from 1 at the first touch
	c = Clock{}, l = Look{}, l.now = 1000, l.guest = true;
	CHECK(at(200, 1, true) == 0.f);
	l.overtime = true;
	CHECK(at(200, 1, false) == 0.f);   // what was left of normal time
	CHECK(at(4000, 0, false) == 0.f && c.source == Source::None);  // the countdown
	CHECK(at(200, 1, true) == 0.f && c.source == Source::Game);
	CHECK(at(1000, 2, true) == 1.f && at(1000, 3, true) == 2.f);
	CHECK(play(10000, 3) == 2.f);      // paused or a replay: the host's clock stands, so does ours
	CHECK(at(9000, 0, false) == 2.f && at(200, 9, true) == 8.f);  // out and in again: held until the clock is there
	l.ended = true;
	CHECK(at(200, 9, false) == 8.f);
	// the second overtime in a series: from 0 again, also when the time between them was not seen
	l.ended = false;
	CHECK(at(200, 0, false) == 0.f && c.source == Source::None && !c.said);
	CHECK(at(200, 1, true) == 0.f && at(1000, 2, true) == 1.f);
	l.overtime = false;
	CHECK(at(200, 300, true) == 0.f && c.source == Source::None && c.secs == -1);
	l.overtime = true;
	CHECK(at(200, 0, false) == 0.f && at(200, 1, true) == 0.f);

	// joined during overtime: the right time at once, no jump at the next second
	c = Clock{};
	CHECK(at(200, 38, true) == 37.f && c.source == Source::None);
	CHECK(static_cast<int>(play(800, 38)) == 37);
	CHECK(at(200, 39, true) == 38.f && c.source == Source::Game);

	// a guest whose game clock never moves: counted here, only while the ball is in play
	c = Clock{};
	CHECK(at(200, 0, false) == 0.f && at(3000, 0, false) == 0.f);  // the countdown
	CHECK(near2(play(4000, 0), 4.f) && c.source == Source::None);
	CHECK(near2(play(2000, 0), 6.f) && c.source == Source::Local);
	for (int i = 0; i < 100; i++) at(200, 0, false);               // a pause or a replay of 20 s
	CHECK(near2(at(200, 0, false), 6.f) && near2(play(1000, 0), 7.f));
	CHECK(near2(at(30000, 0, true), 8.f));                          // away for 30 s: no jump
	CHECK(near2(at(-5000, 0, true), 8.f));                          // the PC's clock set back
	l.ended = true;
	CHECK(near2(at(200, 0, true), 8.f));                            // over
	l.ended = false;
	CHECK(at(200, 0, false) == 0.f && near2(play(1000, 0), 1.f));   // the next one from 0
}

static void testPanels() {
	using namespace panels;
	std::string why;
	Set s;
	CHECK(parse(Json::parse(R"({"cmd":"panels","feed":true,"panels":[
		{"id":"a/x","title":"Boost","color":"#ff7054","position":"bottom-left","x":80,"y":-3,"size":"large","where":"matches","box":false,
		 "lines":[{"text":"Pads","value":"12","color":"#000000","size":"small"},{"bar":7},{"text":""},"no"]},
		{"id":"a/empty"},
		{"id":"b/y","title":"B","position":"nowhere"}]})"), &s, &why));
	CHECK(s.feed && s.list.size() == 2 && !why.empty());  // an empty panel is left out, an unknown spot is told
	const Panel& a = s.list[0];
	CHECK(a.color == 0xFF7054u && a.pos == notices::Pos::BottomLeft && a.dx == 50 && a.dy == -3 && a.scale == 1.2f && a.matches && !a.box);
	CHECK(a.lines.size() == 2 && a.lines[0].value == "12" && a.lines[0].color != 0 && a.lines[0].scale == 0.8f && a.lines[0].bar < 0.f && a.lines[1].bar == 1.f);
	CHECK(s.list[1].pos == notices::Pos::TopRight && s.list[1].box && !s.list[1].matches && s.list[1].color == 0);
	CHECK(!parse(Json::parse("[1]"), &s, &why));
	CHECK(parse(Json::parse(R"({"cmd":"panels"})"), &s, &why) && s.list.empty() && !s.feed);
	// where they show: never in another online match (neither a match of the hub's nor practice)
	Panel p;
	CHECK(shows(p, true, false) && shows(p, false, true) && !shows(p, false, false));
	p.matches = true;
	CHECK(shows(p, true, false) && !shows(p, false, true));
	// two at one spot stack, one that was moved stands alone and stays on the screen
	float used[notices::kPositions] = {};
	Panel q;
	const notices::Spot one = place(q, 1920.f, 1080.f, 300.f, 100.f, used);
	const notices::Spot two = place(q, 1920.f, 1080.f, 300.f, 100.f, used);
	CHECK(two.x == one.x && two.y >= one.y + 100.f);
	q.dx = 50;
	q.dy = -50;
	const notices::Spot moved = place(q, 1920.f, 1080.f, 300.f, 100.f, used);
	CHECK(moved.x == 1620.f && moved.y == 0.f);
}

static void testStream() {
	using namespace stream;
	std::string err, why;
	Json c = Json::parse(R"({"cmd":"stream","on":true,"title":"Ranked mit Chat","viewers":1234,"lines":[{"id":1,"name":"zenFan","text":"LETS GO","kind":"goalFor"},{"id":2,"name":"","text":"x folgt jetzt","kind":"follow"},{"id":3,"name":"a","text":"","kind":"chat"}],"overlay":{"position":"middle-right","size":"large","viewers":false,"chat":true,"lines":40,"seconds":2,"where":"matches"}})", &err);
	CHECK(err.empty());
	Profile p;
	CHECK(parse(c, &p, &why) && why.empty());
	CHECK(p.on && p.title == "Ranked mit Chat" && p.viewers == 1234);
	CHECK(p.lines.size() == 2 && p.lines[0].id == 1 && p.lines[0].name == "zenFan" && p.lines[1].kind == "follow");  // an empty line is dropped
	CHECK(p.pos == notices::Pos::MiddleRight && p.scale == 1.2f && !p.showViewers && p.showChat);
	CHECK(p.maxLines == 10 && p.lineSeconds == 5 && p.where == Where::Matches);  // held inside their limits
	CHECK(parse(Json::parse(R"({"cmd":"stream","on":false,"title":"x"})"), &p, &why) && !p.on && p.title.empty());
	CHECK(!parse(Json::parse("[1]"), &p, &why));
	why.clear();
	CHECK(parse(Json::parse(R"({"on":true,"overlay":{"position":"nowhere"}})"), &p, &why) && p.on && p.pos == notices::Pos::TopLeft && !why.empty());
	// moved from its spot: held inside the limits, never off the screen
	CHECK(parse(Json::parse(R"({"on":true,"overlay":{"position":"bottom-left","x":10,"y":-20}})"), &p, &why) && p.dx == 10 && p.dy == -20);
	{
		const notices::Spot from = notices::place(p.pos, 1920.f, 1080.f, 400.f, 200.f);
		const notices::Spot to = place(p, 1920.f, 1080.f, 400.f, 200.f);
		CHECK(to.x == from.x + 192.f && to.y == from.y - 216.f);
		p.dx = -50;
		p.dy = 50;
		const notices::Spot edge = place(p, 1920.f, 1080.f, 400.f, 200.f);
		CHECK(edge.x == 0.f && edge.y == 880.f);
	}
	CHECK(parse(Json::parse(R"({"on":true,"overlay":{"x":900,"y":-900}})"), &p, &why) && p.dx == 50 && p.dy == -50);
	CHECK(parse(Json::parse(R"({"on":true,"overlay":{"position":"top-right"}})"), &p, &why) && p.dx == 0 && p.dy == 0);
	// texts and colours
	CHECK(viewersText(950, true) == "950" && viewersText(1234, true) == "1'234" && viewersText(1234, false) == "1,234");
	CHECK(viewersText(12345, false) == "12.3K" && viewersText(10000, false) == "10K" && viewersText(2500000, false) == "2.5M" && viewersText(-5, false) == "0");
	CHECK(nameColor("ikwy") == nameColor("ikwy"));
	CHECK(scaleOf("small") == 0.85f && scaleOf("medium") == 1.f && scaleOf("?") == 1.f);
	CHECK(lineAlpha(0, 10) == 1.f && lineAlpha(9000, 10) > 0.f && lineAlpha(9000, 10) < 1.f && lineAlpha(10000, 10) == 0.f && lineAlpha(-1, 10) == 1.f);
	CHECK(cut("abc", 5) == "abc" && cut("abcdef", 3) == "abc\xE2\x80\xA6" && cut("a\xC3\xA4" "b", 2) == "a\xE2\x80\xA6");  // never inside the ä
	// the score event
	Score sc;
	sc.my = 2;
	sc.their = 1;
	sc.ot = true;
	Json e = scoreEvent(sc, true);
	CHECK(e["my"].asInt() == 2 && e["their"].asInt() == 1 && e["ot"].asBool() && e["start"].asBool() && !e.has("ended") && !e.has("guest"));
	sc.guest = true;
	CHECK(scoreEvent(sc, true)["guest"].asBool());
	sc.guest = false;
	// where it shows: the hub's matches (a co-op match joined as a friend counts as one), free play and training unless only matches
	CHECK(shows(Where::All, true, false) && shows(Where::Matches, true, false));
	CHECK(shows(Where::All, false, true) && !shows(Where::Matches, false, true));
	CHECK(!shows(Where::All, false, false) && !shows(Where::Matches, false, false));  // another online match, the menu
	Score other = sc;
	other.ended = true;
	CHECK(other != sc && sc == sc);
}

static void testBoard() {
	using namespace board;
	// the command: design, teams, series, competition
	std::string err, why;
	Json c = Json::parse(R"({"cmd":"board","design":"pro","match":614,"blue":{"name":"Team Vitality","tag":"VIT","color":"#fae100","color2":"#101010","logo":"TeamVitality.png"},"orange":{"name":"Karmine Corp","color":"#0af","logo":"../evil.png"},"series":{"game":3,"bestOf":5,"blue":2,"orange":0},"event":"Open 3","round":"Gruppenphase"})", &err);
	CHECK(err.empty());
	Profile p;
	CHECK(parse(c, &p, &why) && why.empty());
	CHECK(p.on && p.design == Design::Pro && p.match == 614);
	CHECK(p.team[0].name == "Team Vitality" && p.team[0].tag == "VIT" && p.team[0].hasColor && p.team[0].color == 0xFAE100u && p.team[0].color2 == 0x101010u);
	CHECK(p.team[0].logo == "TeamVitality.png");
	CHECK(p.team[1].logo.empty());  // a path that leaves the folder is not opened
	CHECK(p.team[1].tag == "KC" && p.team[1].color == 0x00AAFFu);
	CHECK(p.game == 3 && p.bestOf == 5 && p.wins[0] == 2 && p.wins[1] == 0);
	CHECK(eventLine(p) == "OPEN 3  //  GRUPPENPHASE  //  BO5");
	// off, unknown and broken
	CHECK(parse(Json::parse(R"({"cmd":"board","design":"off"})"), &p, &why) && !p.on && p.hubLine);
	CHECK(parse(Json::parse(R"({"cmd":"board","design":"off","hubLine":false})"), &p, &why) && !p.on && !p.hubLine);
	why.clear();
	CHECK(parse(Json::parse(R"({"cmd":"board","design":"fancy"})"), &p, &why) && !p.on && !why.empty());
	CHECK(!parse(Json::parse("[1]"), &p, &why));
	// a series score that cannot be: held inside the series
	CHECK(parse(Json::parse(R"({"design":"cyber","series":{"game":9,"bestOf":3,"blue":5,"orange":-1}})"), &p, &why));
	CHECK(p.game == 3 && p.wins[0] == 1 && p.wins[1] == 0 && p.design == Design::Cyber);
	Design d;
	CHECK(fromName("minimal", &d) && d == Design::Minimal && std::string(name(Design::Cyber)) == "cyber" && !fromName("x", &d));
	// texts
	CHECK(clock(202, false) == "3:22" && clock(5, false) == "0:05" && clock(65, true) == "+1:05" && clock(-3, false) == "0:00");
	CHECK(gameLine(4, 7, false) == "GAME 4 / BO7" && gameLine(1, 3, true) == "SPIEL 1 / BO3" && gameLine(1, 1, false).empty());
	CHECK(winsNeeded(7) == 4 && winsNeeded(5) == 3 && winsNeeded(3) == 2 && winsNeeded(1) == 0);
	CHECK(upper("Gruppenphase \xC3\xA4\xC3\xB6\xC3\xBC") == "GRUPPENPHASE \xC3\x84\xC3\x96\xC3\x9C");
	CHECK(tagOf("Team Vitality", "") == "TV" && tagOf("Gentle Mates", "m8") == "M8" && tagOf("Furia", "") == "FUR" && tagOf("x", "TOOLONGTAG") == "TOOLO");
	Profile q;
	q.event = "RLCS";
	CHECK(eventLine(q) == "RLCS");
	uint32_t col = 0;
	CHECK(parseColor("#FAE100", &col) && col == 0xFAE100u && !parseColor("fae100", &col) && !parseColor("#ggg", &col));
	CHECK(textOn(0xFAE100u) == 0x111317u && textOn(0x101010u) == 0xFFFFFFu);
	{
		float fx = 0.f, fy = 0.f;
		fitAspect(200.f, 100.f, &fx, &fy);
		CHECK(fx == 1.f && fy == 0.5f);
		fitAspect(50.f, 100.f, &fx, &fy);
		CHECK(fx == 0.5f && fy == 1.f);
		fitAspect(0.f, 0.f, &fx, &fy);
		CHECK(fx == 1.f && fy == 1.f);
	}
	CHECK(shade(0x808080u, 1.f) == 0xFFFFFFu && shade(0x808080u, -1.f) == 0u && shade(0x123456u, 0.f) == 0x123456u);
	CHECK(distance(0x000000u, 0x000000u) == 0.f && distance(0xFF0000u, 0x00FF00u) > 300.f);
	// sizes: on the screen at 16:9, 21:9, 4:3; the opaque middle covers the game's own scorebug at every size
	for (Design dd : {Design::Pro, Design::Minimal, Design::Cyber})
		for (float sh : {720.f, 1080.f, 1440.f, 2160.f})
			for (float ar : {16.f / 9.f, 21.f / 9.f, 4.f / 3.f, 16.f / 10.f})
				for (int ev = 0; ev < 2; ev++) {
					const float sw = std::round(sh * ar);
					Size z = size(dd, sw, sh, ev == 1, ev == 1);
					CHECK(z.width > 0.f && z.width <= sw);
					CHECK(z.centreW >= kNativeW * sh - 1.f && z.centreW < z.width);
					CHECK(z.mainTop + z.mainH >= kNativeH * sh);
					CHECK(z.height < 0.16f * sh);
				}
	CHECK(size(Design::Off, 1920.f, 1080.f, true, true).width == 0.f);
}

static void testNotices() {
	using namespace notices;
	// the command: one of eight spots, an unknown or missing one is top centre (and said)
	std::string err, why;
	Json c = Json::parse(R"({"v":1,"kind":"rlcareercore-command","at":1,"cmd":"notices","position":"bottom-right"})", &err);
	CHECK(err.empty() && validCommand(c, nullptr));
	CHECK(parse(c, &why) == Pos::BottomRight && why.empty());
	CHECK(parse(Json::parse(R"({"cmd":"notices","position":"top-center"})"), &why) == Pos::TopCenter && why.empty());
	CHECK(parse(Json::parse(R"({"cmd":"notices","position":"middle-center"})"), &why) == kDefault && !why.empty());
	why.clear();
	CHECK(parse(Json::parse(R"({"cmd":"notices","position":3})"), &why) == Pos::TopCenter && !why.empty());
	why.clear();
	CHECK(parse(Json::parse(R"({"cmd":"notices"})"), &why) == Pos::TopCenter && !why.empty());
	CHECK(kDefault == Pos::TopCenter && std::string(name(kDefault)) == "top-center");
	const char* all[] = {"top-left", "top-center", "top-right", "middle-left", "middle-right", "bottom-left", "bottom-center", "bottom-right"};
	for (int i = 0; i < kPositions; i++) {
		Pos p = Pos::TopCenter;
		CHECK(fromName(all[i], &p) && static_cast<int>(p) == i && std::string(name(p)) == all[i]);
	}
	Pos keep = Pos::BottomLeft;
	CHECK(!fromName("center", &keep) && !fromName("", &keep) && !fromName("Top-Left", &keep) && keep == Pos::BottomLeft);
	CHECK(align(Pos::TopLeft) == -1 && align(Pos::MiddleLeft) == -1 && align(Pos::BottomLeft) == -1);
	CHECK(align(Pos::TopRight) == 1 && align(Pos::MiddleRight) == 1 && align(Pos::BottomRight) == 1);
	CHECK(align(Pos::TopCenter) == 0 && align(Pos::BottomCenter) == 0);

	// top centre: centred, just under the scoreboard, the same share of the height at 1080p, 1440p and 4K
	Spot s = place(Pos::TopCenter, 1920, 1080, 400, 120);
	CHECK(s.x == 760 && s.y == 124);
	const float heights[] = {1080.f, 1440.f, 2160.f};
	for (float h : heights) {
		const float w = h * 16.f / 9.f;
		Spot t = place(Pos::TopCenter, w, h, 400.f * h / 1080.f, 120.f * h / 1080.f);
		CHECK(t.y == std::round(h * kUnderScoreboard) && t.y / h > 0.1f && t.y / h < 0.13f);
		CHECK(std::fabs(t.x + 200.f * h / 1080.f - w * 0.5f) <= 1.f);
	}
	CHECK(place(Pos::TopCenter, 2560, 1080, 400, 120).x == 1080);  // 21:9: still the middle
	// the other spots: a little off the edges; bottom right above the boost meter
	s = place(Pos::TopLeft, 1920, 1080, 400, 120);
	CHECK(s.x == 38 && s.y == 38);
	s = place(Pos::TopRight, 1920, 1080, 400, 120);
	CHECK(s.x == 1482 && s.y == 38);
	s = place(Pos::MiddleLeft, 1920, 1080, 400, 120);
	CHECK(s.x == 38 && s.y == 480);
	s = place(Pos::MiddleRight, 1920, 1080, 400, 120);
	CHECK(s.x == 1482 && s.y == 480);
	s = place(Pos::BottomLeft, 1920, 1080, 400, 120);
	CHECK(s.x == 38 && s.y == 922);
	s = place(Pos::BottomCenter, 1920, 1080, 400, 120);
	CHECK(s.x == 760 && s.y == 922);
	s = place(Pos::BottomRight, 1920, 1080, 400, 120);
	CHECK(s.x == 1482 && s.y == 636 && s.y + 120 <= 1080 * (1.f - kAboveBoost) + 1);
	// two at once: the second under the first (above it at the bottom)
	CHECK(gap(1080) == 13);
	CHECK(place(Pos::TopCenter, 1920, 1080, 400, 120, 133).y == 257);
	CHECK(place(Pos::BottomCenter, 1920, 1080, 400, 120, 133).y == 789);
	CHECK(place(Pos::MiddleRight, 1920, 1080, 400, 120, 133).y == 613);
	// never off the screen
	s = place(Pos::TopRight, 300, 200, 400, 50);
	CHECK(s.x == 0 && s.y >= 0);
	s = place(Pos::BottomCenter, 1920, 1080, 400, 120, 5000);
	CHECK(s.y == 0);
	s = place(Pos::TopCenter, 1920, 1080, 400, 120, 5000);
	CHECK(s.y == 960);
	s = place(Pos::TopLeft, 0, 0, 0, 0);
	CHECK(s.x == 0 && s.y == 0);
}

static void testBinds() {
	using namespace binds;
	// what is on the 8 keys before the hub takes them (as in a real binds.cfg) and what the hub puts there
	Binds user = {{"XboxTypeS_DPad_Up", "default_up"},     {"XboxTypeS_DPad_Down", "default_down"}, {"XboxTypeS_DPad_Left", "default_left;"},
	              {"XboxTypeS_DPad_Right", "default_right;"}, {"One", "default_down"},                {"Two", "default_left"},
	              {"Three", "default_right"},                  {"Four", "default_up"}};
	Binds hub = {{"XboxTypeS_DPad_Up", "rlcareer_tactic up"},
	             {"XboxTypeS_DPad_Down", "rlcareer_tactic down"},
	             {"XboxTypeS_DPad_Left", "rlcareer_talk next; rlcareer_kickoff left"},
	             {"XboxTypeS_DPad_Right", "rlcareer_talk motivate; rlcareer_kickoff right;"},
	             {"One", "rlcareer_tactic up"},
	             {"Two", "rlcareer_tactic down"},
	             {"Three", "rlcareer_talk motivate; rlcareer_kickoff left"},
	             {"Four", "rlcareer_talk next; rlcareer_kickoff right"}};
	CHECK(hubKeys().size() == 8 && isHubKey("One") && !isHubKey("F5"));
	CHECK(!hubHolds(user) && hubHolds(hub));
	CHECK(isCareerBind("rlcareer_kickoff left") && !isCareerBind("togglemenu rlcareermode") && !isCareerBind(""));
	// an action takes the hub's D-pad bind (with its team talk), else the plain command
	CHECK(actionCommand(TacticUp, hub) == "rlcareer_tactic up");
	CHECK(actionCommand(KickoffRight, hub) == "rlcareer_talk motivate; rlcareer_kickoff right");
	CHECK(actionCommand(KickoffLeft, user) == "rlcareer_kickoff left" && actionCommand(TacticDown, {}) == "rlcareer_tactic down");

	// the command from the core
	std::string why;
	Config c;
	CHECK(parse(Json::parse(R"({"cmd":"match-binds","mode":"own","keys":{"tacticUp":"XboxTypeS_LeftThumbStick","tacticDown":"F5","kickoffLeft":"","kickoffRight":"Six"}})"), &c, &why));
	CHECK(c.mode == "own" && c.key[TacticUp] == "XboxTypeS_LeftThumbStick" && c.key[TacticDown] == "F5" && c.key[KickoffLeft].empty() && c.key[KickoffRight] == "Six");
	Config back;
	CHECK(parse(toJson(c), &back, &why) && back.key[KickoffRight] == "Six");
	CHECK(!parse(Json::parse(R"({"mode":"mine","keys":{}})"), &c, &why) && !why.empty());
	CHECK(!parse(Json::parse(R"({"mode":"own","keys":{"tacticUp":"F5; quit"}})"), &c, &why));
	CHECK(parse(Json::parse(R"({"mode":"off"})"), &c, &why) && c.mode == "off" && c.key[0].empty());

	// "hub": the keyboard's 1..4 stay the hub's; the D-pad is always yours (quick chat: testers)
	Config hubMode;
	{
		Plan hp = planMatch(hubMode, user, hub);
		CHECK(hp.set.size() == 4 && !hp.ours.count("One") && hp.ours["XboxTypeS_DPad_Up"] == user["XboxTypeS_DPad_Up"]);
		for (auto& kv : hp.set) CHECK(kv.first.rfind("XboxTypeS_DPad_", 0) == 0);
		// your binds not known: the D-pad unbound (Rocket League's own quick chat)
		Plan hu = planMatch(hubMode, {}, hub);
		CHECK(hu.ours.size() == 4 && hu.ours["XboxTypeS_DPad_Left"].empty() && !hu.ours.count("Three"));
	}

	// "off": the 8 keys back to yours, nothing else; after the match nothing more to do (the hub puts back the same)
	Config off;
	off.mode = "off";
	Plan p = planMatch(off, user, hub);
	CHECK(p.set.size() == 8 && p.ours == user && p.restore == user);
	Binds after = hub;
	for (auto& kv : p.set) after[kv.first] = kv.second;
	CHECK(after == user && !hubHolds(after));
	CHECK(planRestore(p.restore, p.ours, after).empty());

	// "own": your keys carry the career's commands, the 8 keys yours again
	Config own;
	own.mode = "own";
	own.key[TacticUp] = "XboxTypeS_LeftThumbStick";
	own.key[TacticDown] = "F5";
	own.key[KickoffLeft] = "F7";
	own.key[KickoffRight] = "F7";  // two on one key: both
	Binds now = hub;
	now["XboxTypeS_LeftThumbStick"] = "";
	now["F5"] = "my_macro";
	now["F7"] = "";
	p = planMatch(own, user, now);
	CHECK(p.set.size() == 8 + 3);
	CHECK(p.ours["XboxTypeS_LeftThumbStick"] == "rlcareer_tactic up" && p.ours["F5"] == "rlcareer_tactic down");
	CHECK(p.ours["F7"] == "rlcareer_talk next; rlcareer_kickoff left; rlcareer_talk motivate; rlcareer_kickoff right");
	CHECK(p.restore["F5"] == "my_macro" && p.restore["XboxTypeS_LeftThumbStick"].empty() && p.restore["One"] == "default_down");
	CHECK(!p.notes.empty());  // F7 carries two
	for (auto& kv : p.set) now[kv.first] = kv.second;
	// the hub sets its keys again mid-match: only those change again, the first "before" stays
	Binds again = now;
	for (auto& kv : hub) again[kv.first] = kv.second;
	Plan p2 = planMatch(own, user, again, p.restore);
	CHECK(p2.set.size() == 8 && p2.restore["F5"] == "my_macro");
	// full time: the hub put its keys back itself; ours go back, the unbound one is unbound again
	Binds end = now;
	for (auto& kv : user) end[kv.first] = kv.second;
	auto r = planRestore(p.restore, p.ours, end);
	CHECK(r.size() == 3);
	Binds done = end;
	for (auto& kv : r) done[kv.first] = kv.second;
	CHECK(done["F5"] == "my_macro" && done["XboxTypeS_LeftThumbStick"].empty() && done["F7"].empty() && done["One"] == "default_down");
	// a key you bound again yourself during the match stays as you made it
	end["F5"] = "something_new";
	std::vector<std::string> notes;
	r = planRestore(p.restore, p.ours, end, &notes);
	CHECK(r.size() == 2 && notes.size() == 1);
	// the hub never put its keys back (a crash): they get yours
	Binds crashed = now;
	for (auto& kv : hub) crashed[kv.first] = kv.second;
	r = planRestore(p.restore, p.ours, crashed);
	CHECK(r.size() == 8 + 3);

	// a hub key chosen for an action: it carries only that
	Config onHub;
	onHub.mode = "own";
	onHub.key[TacticUp] = "One";
	p = planMatch(onHub, user, hub);
	CHECK(p.ours["One"] == "rlcareer_tactic up" && p.restore["One"] == "default_down" && p.set.size() == 7);
	// your binds from before are not known (Rocket League was closed in a match, the hub's stayed in binds.cfg): the hub's
	// commands go off 1..4 and the D-pad, what was beside them stays, and they do not come back after the match either
	// (every quick chat on 1..4 also changed the tactic: poggerinho)
	CHECK(withoutCareer("rlcareer_tactic up").empty() && withoutCareer("default_up; rlcareer_talk next; rlcareer_kickoff right;") == "default_up");
	CHECK(withoutCareer("default_left;") == "default_left;" && withoutCareer("").empty());
	{
		Binds stuck = hub;
		stuck["Four"] = "default_up; rlcareer_talk next; rlcareer_kickoff right";
		stuck["XboxTypeS_LeftThumbStick"] = "", stuck["F5"] = "my_macro", stuck["F7"] = "";
		p = planMatch(own, {}, stuck);
		CHECK(p.ours.count("One") && p.ours["One"].empty() && p.ours["Four"] == "default_up" && p.ours["XboxTypeS_DPad_Down"].empty() && !p.notes.empty());
		CHECK(p.ours["F5"] == "rlcareer_tactic down" && p.restore["F5"] == "my_macro");
		for (auto& kv : p.set) stuck[kv.first] = kv.second;
		CHECK(!hubHolds(stuck));
		for (auto& kv : planRestore(p.restore, p.ours, stuck)) stuck[kv.first] = kv.second;
		CHECK(!hubHolds(stuck) && stuck["F5"] == "my_macro" && stuck["Four"] == "default_up");  // from now on they are known
		// a key without the hub's commands is left alone
		p = planMatch(own, {}, now);
		CHECK(!p.ours.count("One") && p.ours.count("F5"));
	}
	// a D-pad key chosen for an action (an older setting): it stays yours, the action has no key
	Config onPad;
	onPad.mode = "own";
	onPad.key[TacticUp] = "XboxTypeS_DPad_Up";
	p = planMatch(onPad, user, hub);
	CHECK(p.ours["XboxTypeS_DPad_Up"] == user["XboxTypeS_DPad_Up"] && !p.notes.empty());

	// ---- whose match is it (issue 132): the plugin is there in RL Career Hub without BoostHub too
	// the everyday state: the hub's commands beside your binds, a few seconds after its plugin is loaded, in any arena
	Binds everyday = user;
	for (auto& kv : hub) everyday[kv.first] += (everyday[kv.first].back() == ';' ? " " : "; ") + kv.second;
	CHECK(armedLook(hub) && !armedLook(everyday) && !armedLook(user) && !armedLook({}));
	{
		Binds step = user;  // it comes in steps: tactics first
		step["One"] = "default_down; rlcareer_tactic up";
		CHECK(!armedLook(step) && hubHolds(step));
		Binds seven = hub;
		seven["Four"] = "";
		CHECK(!armedLook(seven));
	}
	Sign none, alive, marked, coop, old;
	alive.alive = true;
	marked.alive = marked.marked = true;
	coop.alive = coop.coop = true;
	old.alive = true, old.marks = false;
	// RL Career Hub on its own: never, neither its matches nor the everyday state
	CHECK(!ours(hub, user, none, false, false) && !ours(everyday, user, none, false, false));
	// a match BoostHub armed; also when it was closed or crashed right after, and when it is armed again
	CHECK(ours(hub, user, marked, false, false) && ours(hub, user, marked, true, true) && ours(hub, user, marked, true, false));
	Sign gone;
	gone.marked = true;
	CHECK(ours(hub, user, gone, false, false));
	// the hub's plugin sets its keys again in a match of BoostHub
	CHECK(ours(hub, user, alive, true, true) && ours(everyday, user, alive, true, true));
	// BoostHub closed while its match runs: the keys stay as they are for it
	CHECK(ours(everyday, user, none, true, true));
	// both hubs are open and the other one armed the match: not ours, also with our keys on in the everyday state
	CHECK(!ours(hub, user, alive, false, false) && !ours(hub, user, alive, true, false));
	// BoostHub closed, RL Career Hub opened in the same Rocket League: its match is its own, whatever we still had on
	CHECK(!ours(hub, user, none, true, false) && !ours(hub, user, none, true, true));
	// the everyday state while BoostHub runs: the keys are kept yours, as always (a friend's match is never armed)
	CHECK(ours(everyday, user, alive, false, false) && ours(hub, user, coop, false, false));
	coop.alive = false;
	CHECK(!ours(hub, user, coop, false, false));
	// a RL Career Hub in which we cannot see the arming: as before, while BoostHub runs
	CHECK(ours(hub, user, old, false, false));
	old.alive = false;
	CHECK(!ours(hub, user, old, false, false));
	{
		// nothing of yours on the 8 keys: the everyday state looks like an armed match, a running BoostHub decides
		Binds bare;
		for (const std::string& k : hubKeys()) bare[k] = "";
		CHECK(ours(hub, bare, alive, false, false) && !ours(hub, bare, none, false, false));
		CHECK(!ours(hub, {}, alive, false, false));  // not known is not the same as nothing
	}

	// what is yours is learned beside the hub's commands, and never forgotten while a match has the keys
	CHECK(learn({}, user) == user);
	{
		Binds l = learn({}, everyday);
		CHECK(l.size() == 8 && l["One"] == "default_down" && l["XboxTypeS_DPad_Up"] == "default_up" && !hubHolds(l));
	}
	CHECK(learn(user, hub) == user && learn({}, hub).empty());
	{
		Binds changed = user;
		changed["One"] = "my_macro", changed["Two"] = "";
		CHECK(learn(user, changed) == changed);
	}
	// after a match in which "One" was yours the plan gives it back, although the plugin never saw it free
	p = planMatch(own, learn({}, everyday), hub);
	CHECK(p.ours["One"] == "default_down" && p.restore["XboxTypeS_DPad_Up"] == "default_up");

	// the mark of a match counts for a few minutes, a file from yesterday does not
	const Json mark = Json::parse(R"({"v":1,"kind":"rlcareercore-armed","at":1000000})");
	CHECK(freshMark(mark, 1000000) && freshMark(mark, 1000000 + kMarkMs) && !freshMark(mark, 1000001 + kMarkMs));
	CHECK(freshMark(mark, 999000) && !freshMark(mark, 900000));
	CHECK(!freshMark(Json(), 0) && !freshMark(Json::parse(R"({"kind":"rlcareercore-hub","at":1000000})"), 1000000));

	// binds.cfg written while a match ran: its keys come back with every start
	{
		std::string cfg = "//Warning: rewritten\r\nbind F2 \"togglemenu settings\"\r\nbinding One \"x\"\n";
		for (auto& kv : hub) cfg += "bind " + kv.first + " \"" + kv.second + "\"\r\n";
		CHECK(fromCfg(cfg) == hub && armedLook(fromCfg(cfg)));
		CHECK(fromCfg("bind One \"default_down; rlcareer_tactic up\"").size() == 1 && fromCfg("").empty() && fromCfg("bind One").empty());
	}
	// the record for a crash holds all 8 keys: with "hub" its buttons stay on 1..4 in the match, and go off them then
	{
		Plan hp = planMatch(hubMode, user, hub);
		Binds rec = recordOf(hp.restore, user), crash = hub;
		CHECK(rec == user && recordOf(hp.restore, {}) == hp.restore);
		for (auto& kv : hp.set) crash[kv.first] = kv.second;
		for (auto& kv : planRestore(rec, hp.ours, crash)) crash[kv.first] = kv.second;
		CHECK(crash == user);
	}
}


// BoostHub is closed and somebody else's match comes: its orders go (issue 132); its own match keeps them
static void testOwner() {
	using namespace owner;
	struct Rig {
		Watch w;
		Seen s;
		bool runs = true, held = true;  // BoostHub runs; an order of it is still here
		int asked = 0, orders = 0, all = 0;
		/** so long in this state, looked at every 200 ms as in the game */
		void go(int ms) {
			for (int t = 0; t < ms; t += 200) {
				s.now += 200;
				const Give g = w.look(s, [&] { return ++asked, held && !runs; });
				if (g == Give::Orders) orders++, held = false;
				if (g == Give::All) all++, held = false;
			}
		}
		void out(int ms) { s.match = false, s.server = 0, go(ms); }
		void in(uintptr_t server, int ms) { s.match = true, s.server = server, go(ms); }
		bool kept() const { return !orders && !all && held; }
		Rig() { s.now = 1000000; }
	};
	{  // BoostHub's own series, with the menu between the games or without: nothing goes, and it is asked once a match
		Rig r;
		r.out(5000), r.in(1, 60000);
		const int before = r.asked;
		r.in(1, 60000);
		CHECK(r.asked == before);
		r.in(2, 60000), r.out(3000), r.in(3, 60000), r.out(60000);
		CHECK(r.kept());
	}
	{  // it restarts, or closes, during its own match: all stays to the end of it, also when the game says "menu" for a moment
		Rig r;
		r.out(5000), r.in(1, 60000), r.runs = false, r.in(1, 200000), r.out(1000), r.in(1, 60000);
		CHECK(r.kept());
		r.runs = true, r.in(1, 60000), r.out(60000), r.in(2, 60000);
		CHECK(r.kept());  // back again before the match was over
	}
	{  // closed in its match, then the match is left: the orders go, once
		Rig r;
		r.out(5000), r.in(1, 60000), r.runs = false, r.in(1, 60000), r.out(1800);
		CHECK(r.kept());
		r.out(60000);
		CHECK(r.orders == 1 && r.all == 0);
		r.held = true, r.in(1, 200);  // (its look for free play is still there) the next match, at the same address
		CHECK(r.all == 1);
	}
	{  // the match of the other hub comes right over the one that was left open: everything goes at its first look
		Rig r;
		r.out(5000), r.in(1, 60000), r.runs = false, r.in(1, 60000), r.in(0, 3000);
		CHECK(r.kept());
		r.in(2, 200);
		CHECK(r.all == 1 && r.orders == 0);
	}
	{  // the game stood still while it loaded: the same address, but not the same match
		Rig r;
		r.in(1, 60000), r.runs = false, r.out(200), r.s.now += 20000, r.in(1, 200);
		CHECK(r.all == 1);
	}
	{  // BoostHub armed a match and closed before it was there: that one is its own
		Rig r;
		r.out(5000), r.s.armed = true, r.runs = false, r.out(30000), r.in(1, 1000), r.s.armed = false, r.in(1, 60000);
		CHECK(r.kept());
	}
	{  // a match together is never armed, and its lobby starts new games by itself: it stays as it is
		Rig r;
		r.out(5000), r.s.coop = true, r.in(1, 60000), r.runs = false, r.in(1, 60000), r.in(2, 60000);
		CHECK(r.kept());
		r.s.coop = false, r.out(60000);
		CHECK(r.orders == 1);
	}
	{  // orders of last time read when RL Career Hub opens Rocket League: gone before its first match
		Rig r;
		r.runs = false, r.out(4000);
		CHECK(r.orders == 1);
	}
	{  // outside a match it is asked once a second, not five times
		Rig r;
		r.out(12000);
		CHECK(r.asked >= 9 && r.asked <= 11 && r.kept());
	}
}

static void testCoop() {
	using namespace coop;
	Order o;
	std::string why;
	CHECK(parse(Json::parse(R"({"cmd":"coop","action":"host","match":7,"teamSize":2,"humans":2})"), &o, &why));
	CHECK(o.action == "host" && o.match == 7 && o.teamSize == 2 && o.humans == 2 && o.map == "Stadium_P");
	CHECK(hostCommand(o) == "open Stadium_P?Playtest?game=TAGame.GameInfo_Soccar_TA?GameTags=PlayerCount4?NumPublicConnections=4?NumOpenPublicConnections=4?Lan?Password=" + password(o) + "?GamePassword=" + password(o) + "?Listen");
	CHECK(hostCommand(o).find("BotsNone") == std::string::npos);  // that tag makes bots stand still
	CHECK(parse(Json::parse(R"({"action":"host","teamSize":3,"humans":9,"tags":"BotsHard"})"), &o, &why) && o.humans == 3);
	CHECK(hostCommand(o).find("GameTags=PlayerCount6,BotsHard?") != std::string::npos);
	CHECK(!parse(Json::parse(R"({"action":"host","tags":"A?Listen"})"), &o, &why));  // no second option smuggled in
	CHECK(!parse(Json::parse(R"({"action":"host","map":"Stadium_P?x"})"), &o, &why));
	CHECK(!parse(Json::parse(R"({"action":"host","teamSize":4})"), &o, &why));
	// the start: a lobby that waits goes to 0:0, one in which a goal has fallen goes on, a match being played is left alone
	{
		Order s;
		CHECK(parse(Json::parse(R"({"action":"start","match":7,"seconds":300,"keep":true})"), &s, &why) && s.how == "reset" && s.keep);
		CHECK(startHow(s, "listening", 0, 0) == "reset" && startHow(s, "listening", 1, 0) == "kept" && startHow(s, "listening", 0, 2) == "kept");
		CHECK(startHow(s, "playing", 0, 0).empty() && startHow(s, "playing", 1, 0).empty() && startHow(s, "ended", 3, 1).empty() && startHow(s, "wait", 0, 0).empty());
		CHECK(parse(Json::parse(R"({"action":"start","match":7})"), &s, &why) && !s.keep && startHow(s, "listening", 1, 0) == "reset");  // an older hub
		// the clock counts from when everybody was in: what it ran while the host waited is not the match's
		CHECK(keptSeconds(420, 300, 260) == 380 && keptSeconds(300, 300, 300) == 300 && keptSeconds(60, 205, 200) == 55 && keptSeconds(300, 90, 80) == 290);
		CHECK(keptSeconds(60, 300, 200) == 10 && keptSeconds(300, -1, 120) == 300 && keptSeconds(300, 100, 200) == 300);
		CHECK(startHow(s, "listening", 1, 0, true) == "reset");
		s.keep = true;
		CHECK(startHow(s, "listening", 1, 0, true) == "reset" && startHow(s, "listening", 1, 0, false) == "kept");  // in overtime or over
	}
	// after the end: into our own free play (seconds), 0 stays, at most 5 minutes; the map name kept to a safe one
	CHECK(parse(Json::parse(R"({"action":"host","freeplay":10})"), &o, &why) && o.freeplayS == 10);
	CHECK(parse(Json::parse(R"({"action":"join","freeplay":9999})"), &o, &why) && o.freeplayS == 300);
	CHECK(parse(Json::parse(R"({"action":"join","freeplay":-3})"), &o, &why) && o.freeplayS == 0);
	CHECK(parse(Json::parse(R"({"action":"host"})"), &o, &why) && o.freeplayS == 0);
	CHECK(safeMapName("Stadium_P") && !safeMapName("Stadium_P?Game=x") && !safeMapName(""));
	CHECK(!parse(Json::parse(R"({"action":"dance"})"), &o, &why) && why == "unknown action");
	CHECK(parse(Json::parse(R"({"action":"join","port":7777})"), &o, &why) && joinCommand(o).rfind("start 127.0.0.1:7777/?Lan?Password=boosthub0?BoostHub=", 0) == 0);
	// the game wants the password it has saved: ours is exchanged for it, a wrong one never is
	CHECK(loginOptions(L"?Lan?Password=boosthub42?BoostHub=0000?Name=Player", L"boosthub42", L"my own one") == L"?Lan?Password=my own one?Name=Player");
	CHECK(loginOptions(L"?Lan?Password=boosthub42", L"boosthub42", L"abc") == L"?Lan?Password=abc");
	CHECK(loginOptions(L"?Lan?Password=boosthub421?Name=P", L"boosthub42", L"abc").empty());
	CHECK(loginOptions(L"?Lan?Name=P", L"boosthub42", L"abc").empty() && loginOptions(L"?Lan?Password=boosthub42", L"boosthub42", L"").empty());
	CHECK(loginOptions(L"?Lan?Password=boosthub42", L"boosthub42", L"a?b").empty());
	// the lobby's own next game: none of the rules the player saved for private matches
	CHECK(hasTag("PlayerCount4,UnlimitedJumps", "UnlimitedJumps") && hasTag("UnlimitedJumps", "UnlimitedJumps") && !hasTag("", "UnlimitedJumps") && !hasTag("UnlimitedJumpsX,A", "UnlimitedJumps") && !hasTag("A,,B", ""));
	CHECK(ownRules(L"Stadium_P?Game=X?Lan?Listen?GameTags=UnlimitedJumps,PlayerCount2", L"") == L"Stadium_P?Game=X?Lan?Listen?GameTags=PlayerCount2");
	CHECK(ownRules(L"M?Lan?GameTags=Max1,PlayerCount4,UnlimitedBooster?Listen", L"") == L"M?Lan?GameTags=PlayerCount4?Listen");
	CHECK(ownRules(L"M?Lan?GameTags=BotsHard,Max1,PlayerCount4", L"BotsHard,Foo") == L"M?Lan?GameTags=BotsHard,PlayerCount4");
	// a fun match: the host's chosen mutators stay in the lobby's next game, the saved ones still go
	CHECK(ownRules(L"M?Lan?GameTags=UnlimitedJumps,Max1,PlayerCount4,LowGravity?Listen", L"LowGravity,BoostMultiplier2x") == L"M?Lan?GameTags=PlayerCount4,LowGravity?Listen");
	// unlimited jumps: off in a lobby of ours, on only by our own tag; alone only by the core's word; else hands off
	CHECK(jumpsWanted(true, "", false) == 0 && jumpsWanted(true, "", true) == 0 && jumpsWanted(true, "LowGravity", false) == 0);
	CHECK(jumpsWanted(true, "LowGravity,UnlimitedJumps", false) == 1 && jumpsWanted(false, "", true) == 1);
	CHECK(jumpsWanted(false, "", false) == -1 && jumpsWanted(false, "UnlimitedJumps", false) == -1);
	{
		Order m;
		CHECK(parse(Json::parse(R"({"action":"host","match":7,"teamSize":2,"tags":"UnlimitedBooster,LowGravity"})"), &m, &why));
		CHECK(hostCommand(m).find("?GameTags=PlayerCount4,UnlimitedBooster,LowGravity?") != std::string::npos);
	}
	CHECK(ownRules(L"M?Lan?GameTags=Max1?Listen", L"") == L"M?Lan?GameTags=?Listen");
	CHECK(ownRules(L"M?Lan?GameTags=PlayerCount4?Listen", L"").empty() && ownRules(L"M?Lan?Listen", L"").empty() && ownRules(L"", L"").empty());
	{
		// host and friend: the same password from the same match
		Order h, j;
		CHECK(parse(Json::parse(R"({"action":"host","match":42,"teamSize":3})"), &h, &why));
		CHECK(parse(Json::parse(R"({"action":"join","match":42,"port":7777})"), &j, &why));
		CHECK(hostCommand(h).find("?Password=boosthub42?") != std::string::npos && joinCommand(j).find("?Password=boosthub42") != std::string::npos);
	}
	CHECK(!parse(Json::parse(R"({"action":"join","port":80})"), &o, &why));
	CHECK(parse(Json::parse(R"({"action":"start","match":7,"how":"nonsense","seconds":10})"), &o, &why) && o.how == "reset" && o.seconds == 30);
	CHECK(parse(Json::parse(R"({"action":"start","how":"round"})"), &o, &why) && o.how == "round" && o.seconds == 300);
	CHECK(canTravel("menu") && canTravel("freeplay") && !canTravel("online") && !canTravel("offline-match"));
	// the humans go to blue while it has room; bots stay where RLBot put them
	std::vector<Line> ls = {{"ikwy", 0, false}, {"quin", 1, false}, {"Nexto", 1, true}};
	auto mv = humansToBlue(ls, 2);
	CHECK(mv.size() == 1 && mv[0] == 1);
	ls[1].team = 0;
	CHECK(humansToBlue(ls, 2).empty());
	std::vector<Line> three = {{"a", 1, false}, {"b", 1, false}, {"c", 1, false}};
	CHECK(humansToBlue(three, 2).size() == 2);
	// a friend at the other club plays orange on purpose: the first orange human stays, a second one goes to blue
	std::vector<Line> rivals = {{"host", 0, false}, {"rival", 1, false}, {"mate", 1, false}, {"Bot", 1, true}};
	auto mr = humansToBlue(rivals, 3, 1);
	CHECK(mr.size() == 1 && mr[0] == 2);
	CHECK(humansToBlue(rivals, 3, 2).empty());
	{
		Order h, j;
		CHECK(parse(Json::parse(R"({"action":"host","match":5,"teamSize":3,"humans":3,"orangeHumans":1})"), &h, &why) && h.orangeHumans == 1 && h.humans == 3);
		CHECK(parse(Json::parse(R"({"action":"host","teamSize":2,"humans":2,"orangeHumans":5})"), &h, &why) && h.orangeHumans == 1);  // never the host
		CHECK(parse(Json::parse(R"({"action":"host","teamSize":2,"humans":4,"orangeHumans":1})"), &h, &why) && h.humans == 3);  // 2 on blue + 1
		CHECK(parse(Json::parse(R"({"action":"join","port":7777,"team":1})"), &j, &why) && j.team == 1);
		CHECK(parse(Json::parse(R"({"action":"join","port":7777,"team":7})"), &j, &why) && j.team == 0);
	}
	Count c = count(ls);
	CHECK(c.humans == 2 && c.bots == 1);
	Json r = result(7, 3, 2, true, ls);
	CHECK(r["match"].asInt() == 7 && r["blue"].asInt() == 3 && r["orange"].asInt() == 2 && r["overtime"].asBool());
	CHECK(r["players"].size() == 3 && r["players"][size_t(2)]["bot"].asBool() && r["players"][size_t(0)]["name"].str() == "ikwy");
}

static void testReport() {
	using namespace report;
	// blue at its own goal (y -5000) is row 0; orange at its own goal (y +5000) is row 0 too (the field turned)
	CHECK(Heat::cell(0.f, -5000.f, 0) / kCols == 0);
	CHECK(Heat::cell(0.f, 5000.f, 1) / kCols == 0);
	CHECK(Heat::cell(0.f, 5000.f, 0) / kCols == kRows - 1);
	CHECK(Heat::cell(-4096.f, 0.f, 0) % kCols == 0 && Heat::cell(4095.f, 0.f, 0) % kCols == kCols - 1);
	CHECK(Heat::cell(99999.f, -99999.f, 0) == kCols - 1);  // off the field: the nearest cell
	Heat h;
	Sample a;
	a.x = 0.f;
	a.y = -4000.f;
	a.speed = 2300.f;
	a.ground = false;
	a.boost = 50.f;
	Sample b;
	b.x = 0.f;
	b.y = 4000.f;
	b.speed = 1000.f;
	b.ground = true;
	b.boost = 100.f;
	h.add(a, 0);
	h.add(b, 0);
	Json j = h.toJson();
	CHECK(j["samples"].asInt() == 2 && j["avgSpeed"].asInt() == 1650 && j["supersonicPct"].asInt() == 50 && j["airPct"].asInt() == 50);
	CHECK(j["boostAvg"].asInt() == 75 && j["thirds"][static_cast<size_t>(0)].asInt() == 50 && j["thirds"][static_cast<size_t>(2)].asInt() == 50);
	CHECK(j["grid"].size() == static_cast<size_t>(kCols * kRows));
	h.clear();
	CHECK(h.samples() == 0 && h.toJson()["boostAvg"].asInt() == -1);
}

static void testNextMatch() {
	using namespace nextmatch;
	State st = parse(Json::parse(R"({"cmd":"next-match","stage":"offer","title":"RANKED 2V2","head":"WIN 3:1 · +9 MMR","sub":"Champion II","mode":2})"));
	CHECK(st.stage == Stage::Offer && st.mode == 2 && st.title == "RANKED 2V2" && st.head == "WIN 3:1 · +9 MMR");
	CHECK(parse(Json::parse(R"({"stage":"search","waitMs":7000,"mode":3})")).waitMs == 7000);
	CHECK(parse(Json::parse(R"({"stage":"search","waitMs":-5})")).waitMs == 0);
	CHECK(parse(Json::parse(R"({"stage":"found","mode":9})")).mode == 0);   // no such mode
	// a co-op friend's notice: the result and "waiting for the host", no hold
	CHECK(parse(Json::parse(R"({"stage":"wait","head":"WIN 3:1","sub":"Waiting for ikwy","mode":2})")).stage == Stage::Wait);
	CHECK(std::string(name(Stage::Wait)) == "wait");
	CHECK(parse(Json::parse(R"({"stage":"nope","title":"x"})")).stage == Stage::Off);
	CHECK(parse(Json::parse(R"({"stage":"off"})")).title.empty());
	CHECK(parse(Json::parse("[1]")).stage == Stage::Off);
	// long texts are cut, never inside a UTF-8 character
	std::string longText(78, 'a');
	longText += "\xc3\xa4\xc3\xa4";  // "ää": 4 bytes, the cut falls inside the second one
	State cut = parse(Json::parse(std::string(R"({"stage":"offer","head":")") + longText + "\"}"));
	CHECK(cut.head.size() == 80 && cut.head.substr(78) == "\xc3\xa4");
	// the hold
	CHECK(holdFrac(0, 5000) == 0.f && holdFrac(1000, 900) == 0.f);
	CHECK(holdFrac(1000, 1000 + kHoldMs / 2) > 0.49f && holdFrac(1000, 1000 + kHoldMs / 2) < 0.51f);
	CHECK(holdFrac(1000, 1000 + kHoldMs * 3) == 1.f);
	CHECK(clock(0) == "0:00" && clock(7400) == "0:07" && clock(65000) == "1:05" && clock(-3) == "0:00");
	CHECK(std::string(name(Stage::Asked)) == "asked" && holdLine(true).find("F") != std::string::npos);
	// in free play another key: Square/X is the powerslide there
	CHECK(holdLine(true, true).find("Tab") != std::string::npos && holdLine(false, true).find("Square") == std::string::npos);
	// the keys the player chose name themselves
	CHECK(holdLine(false, false, "Triangle (Y) or G") == "Hold Triangle (Y) or G to search again");
	CHECK(holdLine(true, false, "") == holdLine(true));
}

static void testCaster() {
	using namespace caster;
	bool on = false;
	std::vector<Line> lines;
	std::string why;
	CHECK(parse(Json::parse(R"({"on":true,"lines":[{"id":3,"who":"pbp","name":"Kommentar","text":"F\u00fchrung!\nJa"},{"id":4,"who":"color","name":"Experte","text":"Stark."},{"id":0,"text":"x"},{"id":5,"text":""}]})"), &on, &lines, &why));
	CHECK(on && lines.size() == 2 && lines[0].text == "F\xc3\xbchrung! Ja" && !lines[0].color && lines[1].color && !why.empty());
	CHECK(!parse(Json::parse("[1]"), &on, &lines, &why));
	// a long text is cut at a whole letter
	std::string longText(170, 'a');
	longText += "\xc3\xbc\xc3\xbc\xc3\xbc\xc3\xbc\xc3\xbc\xc3\xbc";
	Json j = Json::object();
	Json arr = Json::array();
	Json l = Json::object();
	l.set("id", 9);
	l.set("text", longText);
	arr.push(l);
	j.set("on", true);
	j.set("lines", arr);
	CHECK(parse(j, &on, &lines, &why) && lines.size() == 1 && lines[0].text.size() <= kTextMax && (static_cast<unsigned char>(lines[0].text.back()) & 0xC0) != 0xC0);
	// the queue: two at once, the third waits and starts when one is over; a number seen before is skipped
	Captions c;
	std::vector<Line> in(3);
	for (int i = 0; i < 3; i++) in[i].id = i + 1, in[i].text = "Line " + std::to_string(i + 1);
	in[1].text = "Line 2, a longer one";  // it stays when the first is over
	add(c, in);
	tick(c, 1000);
	CHECK(c.shown.size() == 2 && c.waiting.size() == 1 && c.shown[0].id == 1 && c.shown[0].until == 1000 + durationMs("Line 1"));
	add(c, std::vector<Line>{in[1]});
	CHECK(c.waiting.size() == 1);
	tick(c, 1000 + durationMs("Line 1"));
	CHECK(c.shown.size() == 2 && c.shown[1].id == 3 && c.waiting.empty());
	CHECK(alpha(c.shown[1], c.shown[1].from) == 0.f && alpha(c.shown[1], c.shown[1].from + 150) > 0.4f && alpha(c.shown[1], c.shown[1].from + 1000) == 1.f);
	CHECK(durationMs(std::string(1000, 'x')) == 9000 && durationMs("") == 4000);
	clear(c);
	CHECK(c.shown.empty() && c.waiting.empty());
	// the clock: 60 and 30 once, never in overtime, nothing before the first look
	Clock k;
	CHECK(clockMark(k, 75, false) == 0 && clockMark(k, 61, false) == 0 && clockMark(k, 60, false) == 60 && clockMark(k, 59, false) == 0);
	CHECK(clockMark(k, 31, false) == 0 && clockMark(k, 30, false) == 30 && clockMark(k, 10, false) == 0 && clockMark(k, 70, false) == 0 && clockMark(k, 50, false) == 0);
	Clock k2;
	k2.last = 45;
	CHECK(clockMark(k2, 29, false) == 30 && clockMark(k2, 0, false) == 0);
	Clock k3;
	k3.last = 90;
	CHECK(clockMark(k3, 50, true) == 0);
	// credits within 3 s
	CHECK(creditFor({"ikwy", 1000}, 3500) == "ikwy" && creditFor({"ikwy", 1000}, 4500).empty() && creditFor({}, 10).empty());
	// the events
	Json g = goalEvent(true, "ikwy", "Mate", 74, false, 2, 1);
	CHECK(g["type"].str() == "goal" && g["my"].asBool(false) && g["player"].str() == "ikwy" && g["assister"].str() == "Mate" && g["left"].asInt(0) == 74 && g["score"][size_t(0)].asInt(-1) == 2 && g["score"][size_t(1)].asInt(-1) == 1);
	Json g2 = goalEvent(false, "", "x", -1, true, 0, 3);
	CHECK(!g2.has("player") && g2["assister"].str() == "x" && !g2.has("left") && g2["ot"].asBool(false));
	CHECK(!goalEvent(true, "a", "a", 3, false, 1, 0).has("assister"));
	CHECK(playerEvent("epic-save", false, "Bot")["my"].asBool(true) == false && clockEvent(30)["left"].asInt(0) == 30 && endEvent(true, 3, 2)["ot"].asBool(false));
	CHECK(!g.has("you") || !g["you"].asBool(true));
	CHECK(goalEvent(true, "Epic name", "", 9, false, 1, 0, true)["you"].asBool(false) && playerEvent("save", true, "x", true)["you"].asBool(false));
	{
		// the players' numbers: only what is new, a late or restarted one counts from then on
		std::vector<Counts> seen;
		Counts a, b;
		a.id = 1, a.name = "me", a.team = 0, a.you = true, a.goals = 2;
		b.id = 2, b.name = "bot", b.team = 1;
		CHECK(newStats(seen, {a, b}).empty());
		a.goals = 3, b.saves = 1, b.demos = 2;
		const auto d = newStats(seen, {a, b});
		CHECK(d.size() == 4 && d[0].kind == "goal" && d[0].you && d[0].name == "me" && d[1].kind == "save" && !d[1].you && d[1].team == 1 && d[3].kind == "demo");
		CHECK(newStats(seen, {a, b}).empty());
		a.goals = 0;
		CHECK(newStats(seen, {a, b}).empty());
		a.goals = 1;
		CHECK(newStats(seen, {a, b}).size() == 1);
	}
	CHECK(statKind("StatEvent_Goal_TA") == "goal" && statKind("AerialGoal") == "goal" && statKind("OwnGoal").empty() && statKind("Assist") == "assist" &&
	      statKind("EpicSave") == "epic-save" && statKind("Save") == "save" && statKind("Demolish") == "demo" && statKind("Shot").empty());
}

static void testPerf() {
	// 99 even pictures and a stutter: the average looks fine, the slowest 1% tells
	perf::Spread s;
	for (int i = 0; i < 990; i++) s.add(8.0);
	for (int i = 0; i < 20; i++) s.add(40.0);
	s.add(60.0), s.add(5000.0);
	CHECK(s.n == 1011 && s.pauses == 1);
	CHECK(s.at(.5) > 7.9 && s.at(.5) < 8.4 && s.at(.99) > 39.9 && s.at(.99) < 40.4);
	CHECK(perf::Spread{}.at(.99) == 0);
	perf::take();
	perf::step("one"), perf::step("two"), perf::step("one"), perf::step(nullptr);
	CHECK(std::string(perf::g_steps[0].name) == "one" && std::string(perf::g_steps[1].name) == "two" && !perf::g_steps[2].name);
	perf::take();
	CHECK(!perf::g_steps[0].name);
}

static void testKeys() {
	using namespace keys;
	const Config d = defaults();
	CHECK(d.pad[Search] == "XboxTypeS_X" && d.kb[Search] == "F" && d.pad[SearchFree] == "XboxTypeS_Back" && d.kb[SearchFree] == "Tab");
	CHECK(d.kb[Forfeit] == "F" && label(d, Forfeit, false) == "Square (X) or F");
	Config c;
	std::string why;
	CHECK(parse(Json::parse(R"({"pad":{"search":"XboxTypeS_Y","forfeit":"bad name!"},"kb":{"search":"G"},"label":{"en":{"search":"Triangle (Y) or G"},"de":{"search":"x\ny"}}})"), &c, &why));
	CHECK(c.pad[Search] == "XboxTypeS_Y" && c.kb[Search] == "G" && c.pad[Forfeit] == "XboxTypeS_X");
	CHECK(label(c, Search, false) == "Triangle (Y) or G" && label(c, Search, true) == d.labelDe[Search]);
	CHECK(!why.empty());
	CHECK(!parse(Json::parse("[1]"), &c, &why));
	Config back;
	CHECK(parse(toJson(c), &back, &why) && toJson(back).dump() == toJson(c).dump());
	CHECK(validKey("NumPadOne") && !validKey("") && !validKey("a b") && !validKey(std::string(41, 'A')));
	CHECK(forfeit::offerLine(false, "Circle (B) or H") == "Hold Circle (B) or H" && forfeit::offerLine(true, "") == forfeit::offerLine(true));
}

static void testUObj() {
	using namespace uobj;
	// the game's name table, in small: index -> name
	std::vector<std::string> names = {"None", "Class", "Function", "IntProperty", "StrProperty", "GFxShell_TA", "GFxShell_X",
	                                  "SetGamePaused", "DataStore", "HandleTopMenuChange", "Thing", "Title"};
	auto nameOf = [&](int32_t i) { return i >= 0 && i < static_cast<int32_t>(names.size()) ? names[static_cast<size_t>(i)] : std::string(); };
	auto indexOf = [&](const std::string& n) {
		for (size_t i = 0; i < names.size(); i++)
			if (names[i] == n) return static_cast<int32_t>(i);
		return -1;
	};
	// objects as the engine lays them out (only the bytes that matter)
	struct Blob {
		alignas(8) uint8_t b[0x200] = {};
		void name(int32_t i) { std::memcpy(b + kName, &i, 4); }
		void cls(const Blob* c) { std::memcpy(b + kClass, &c, 8); }
		void next(const Blob* n) { std::memcpy(b + kNext, &n, 8); }
		void super(const Blob* s) { std::memcpy(b + kSuperField, &s, 8); }
		void children(const Blob* c) { std::memcpy(b + kChildren, &c, 8); }
		void offset(int32_t o) { std::memcpy(b + kPropOffset, &o, 4); }
		void parms(uint16_t n) { std::memcpy(b + kFuncParmsSize, &n, 2); }
	};
	static Blob fnClass, intProp, strProp, parent, child, fSet, pStore, fTop, obj;
	fnClass.name(2), intProp.name(3), strProp.name(4);
	// parent class GFxShell_X: SetGamePaused (function), DataStore (property at 0xD0)
	parent.name(6);
	fSet.name(7), fSet.cls(&fnClass), fSet.parms(4);
	pStore.name(8), pStore.cls(&intProp), pStore.offset(0xD0);
	fSet.next(&pStore);
	parent.children(&fSet);
	// child class GFxShell_TA: HandleTopMenuChange, then up to the parent
	child.name(5), child.super(&parent);
	fTop.name(9), fTop.cls(&fnClass), fTop.parms(0x18);
	child.children(&fTop);
	obj.name(10), obj.cls(&child);
	int calls = 0;
	void* lastFn = nullptr;
	Reflect r(nameOf, indexOf, [&](void*, void* fn, void*) { calls++, lastFn = fn; });
	CHECK(r.className(&obj) == "GFxShell_TA");
	CHECK(r.isA(&obj, "GFxShell_X") && r.isA(&obj, "GFxShell_TA") && !r.isA(&obj, "Thing"));
	CHECK(r.function(&obj, "HandleTopMenuChange") == &fTop);
	CHECK(r.function(&obj, "SetGamePaused") == &fSet);  // from the parent class
	CHECK(r.function(&obj, "DataStore") == nullptr);    // a property is no function
	CHECK(r.function(&obj, "Title") == nullptr && r.function(&obj, "NoSuchName") == nullptr);
	CHECK(r.property(&obj, "DataStore") == 0xD0 && r.property(&obj, "SetGamePaused") == -1);
	uint8_t params[0x20] = {};
	CHECK(r.call(&obj, "SetGamePaused", params, 4) && calls == 1 && lastFn == &fSet);
	CHECK(!r.call(&obj, "HandleTopMenuChange", params, 8));  // the block is smaller than the function's parameters
	CHECK(!r.call(&obj, "Nope", params, sizeof params) && calls == 1);
	// a pointer property and an FString property
	void* store = &parent;
	std::memcpy(obj.b + 0xD0, &store, 8);
	CHECK(r.object(&obj, "DataStore") == &parent);
	// a yes/no property: the bit its mask names, and nothing guessed when the mask makes no sense
	{
		names.push_back("BoolProperty"), names.push_back("bUnlimitedJumps");
		static Blob boolProp, pJumps, carCls, car;
		boolProp.name(12), pJumps.name(13), pJumps.cls(&boolProp), pJumps.offset(0x150);
		auto mask = [&](uint64_t m) { std::memcpy(pJumps.b + kBoolMask, &m, 8); };
		auto bits = [&](uint32_t v) { std::memcpy(car.b + 0x150, &v, 4); };
		carCls.name(10), carCls.children(&pJumps), car.name(11), car.cls(&carCls);
		mask(4), bits(0x905);  // as read in the game: on
		CHECK(r.flag(&car, "bUnlimitedJumps") == 1);
		bits(0x901);  // off, its neighbours still on
		CHECK(r.flag(&car, "bUnlimitedJumps") == 0);
		{  // set: its own bit, the neighbours stay
			uint32_t now = 0;
			CHECK(r.setFlag(&car, "bUnlimitedJumps", true) && r.flag(&car, "bUnlimitedJumps") == 1);
			std::memcpy(&now, car.b + 0x150, 4);
			CHECK(now == 0x905);
			CHECK(r.setFlag(&car, "bUnlimitedJumps", false) && r.setFlag(&car, "bUnlimitedJumps", false));
			std::memcpy(&now, car.b + 0x150, 4);
			CHECK(now == 0x901 && !r.setFlag(&obj, "NoSuchName", true) && !r.setFlag(nullptr, "bUnlimitedJumps", true));
		}
		// (the bit is looked up once per class: another mask means another game, so another Reflect)
		auto fresh = [&] { return Reflect(nameOf, indexOf, [](void*, void*, void*) {}); };
		mask(0x80000000ull), bits(0x80000000u);
		CHECK(fresh().flag(&car, "bUnlimitedJumps") == 1);
		for (uint64_t bad : {0ull, 6ull, 0x100000000ull}) {
			mask(bad);
			Reflect other = fresh();
			CHECK(other.flag(&car, "bUnlimitedJumps") == -1 && other.flag(&car, "bUnlimitedJumps") == -1);
		}
		mask(4);
		CHECK(r.flag(&obj, "DataStore") == -1 && r.flag(&obj, "NoSuchName") == -1 && r.flag(nullptr, "bUnlimitedJumps") == -1);
	}
	// broken memory: no crash, nothing found
	CHECK(r.className(reinterpret_cast<void*>(0x10)).empty());
	CHECK(!r.isA(nullptr, "GFxShell_TA") && r.function(reinterpret_cast<void*>(0x20), "SetGamePaused") == nullptr);
	uint32_t v = 0;
	CHECK(!read(reinterpret_cast<void*>(0x30), &v, 4));
	// the second look finds what the first one found: same class name, another object of it; other classes stay apart
	static Blob twin, other, obj2, obj3;
	twin.name(5), twin.super(&parent), twin.children(&fTop);  // the same class, loaded again at another place
	other.name(10), other.children(&pStore);
	obj2.cls(&twin), obj3.cls(&other);
	CHECK(r.property(&obj2, "DataStore") == 0xD0 && r.function(&obj2, "SetGamePaused") == &fSet);
	CHECK(r.function(&obj3, "SetGamePaused") == nullptr && r.property(&obj3, "DataStore") == 0xD0);
	{
		// a look that was done before: no string is built for it (it was 3 before, for every field of every picture)
		const auto t0 = std::chrono::steady_clock::now();
		int sum = 0;
		for (int i = 0; i < 200000; i++) sum += r.property(&obj, "DataStore");
		const double fast = std::chrono::duration<double, std::nano>(std::chrono::steady_clock::now() - t0).count() / 200000;
		const auto t1 = std::chrono::steady_clock::now();
		std::unordered_map<std::string, int> old;
		old["GFxShell_TA.DataStore"] = 0xD0;
		for (int i = 0; i < 200000; i++) {
			const std::string key = r.className(&obj) + "." + std::string("DataStore");
			sum -= old.find(key)->second;
		}
		const double slow = std::chrono::duration<double, std::nano>(std::chrono::steady_clock::now() - t1).count() / 200000;
		printf("  a field looked up again: %.0f ns, with strings %.0f ns\n", fast, slow);
		CHECK(sum == 0);
	}
	// a string for one call
	TempString ts(L"PAUSE");
	uint8_t raw[16];
	ts.fill(raw);
	int32_t count = 0;
	std::memcpy(&count, raw + 8, 4);
	CHECK(count == 6);
}

static void testGameMenu() {
	using namespace gamemenu;
	Profile ranked;
	ranked.on = true, ranked.canSearch = true, ranked.canForfeit = true;
	// the pause: forfeit only while behind
	auto pause = items(Context::Pause, ranked, false, false);
	CHECK(pause.size() == 4 && pause[0].action == Action::Resume && pause[2].action == Action::Stats && pause[3].action == Action::Forfeit && !pause[3].enabled);
	CHECK(items(Context::Pause, ranked, true, false)[3].enabled);
	Profile career;
	career.on = true;
	CHECK(items(Context::Pause, career, true, false).size() == 3);  // no forfeit without the profile's yes
	// "Set result" and "Sim the rest": only when the hub offers them, before the forfeit
	{
		Profile p2 = ranked;
		p2.canSetResult = p2.canSimRest = true;
		auto l2 = items(Context::Pause, p2, false, false);
		CHECK(l2.size() == 6 && l2[3].action == Action::SetResult && l2[4].action == Action::SimRest && l2[5].action == Action::Forfeit);
		CHECK(items(Context::Post, p2, false, false).size() == 3);
		Snap sn;
		sn.score[0] = 1, sn.score[1] = 1, sn.secs = 95, sn.myTeam = 0;
		auto pl = [](const char* n, int t, int g, int as, int sv, bool me) { Player p; p.name = n, p.team = t, p.goals = g, p.assists = as, p.saves = sv, p.shots = g, p.me = me, p.bot = !me; return p; };
		sn.players = {pl("Zen", 1, 1, 0, 2, false), pl("ikwy", 0, 1, 0, 1, true), pl("Vatira", 0, 0, 1, 0, false), pl("rise", 1, 0, 1, 0, false)};
		ResultEdit e = editFrom(sn);
		CHECK(e.rows.size() == 4 && e.rows[0].name == "ikwy" && e.rows[0].me && e.rows[2].team == 1 && e.lines() == 7);
		CHECK(editWhy(e) == "draw");
		// a goal of a player raises the score, which never goes below its players' goals
		e.line = 1, e.col = 0;
		editStep(e, 1), editStep(e, 1);
		CHECK(e.rows[0].v[0] == 3 && e.score[0] == 3 && editWhy(e).empty());
		e.line = 0, e.col = 0;
		editStep(e, -1);
		CHECK(e.score[0] == 3);
		editStep(e, 1);
		CHECK(e.score[0] == 4);
		// never more assists than goals; with fewer goals the assists go too
		e.line = 2, e.col = 1;
		for (int i = 0; i < 9; i++) editStep(e, 1);
		CHECK(e.rows[1].v[1] == 4);
		e.line = 0, e.col = 0, editStep(e, -1);
		CHECK(e.score[0] == 3 && e.rows[1].v[1] == 3);
		e.line = 4, e.col = 2, editSet(e, 7);
		CHECK(e.rows[3].v[2] == 7);
		editStep(e, -1), e.col = 0, editStep(e, -1);
		CHECK(e.rows[3].v[2] == 6 && e.rows[3].v[0] == 0);
		// through the values: the column stays where the line has it
		e.line = 1, e.col = 2;
		editMove(e, 0, -1);
		CHECK(e.line == 0 && e.col == 1);
		editMove(e, 1, 0), editMove(e, 0, -1);
		CHECK(e.line == 0 && e.col == 1);
		for (int i = 0; i < 9; i++) editMove(e, 0, 1);
		CHECK(e.line == e.applyLine() && e.col == 0);
		editMove(e, 0, -1), editStep(e, 1);
		CHECK(e.ot);
		{
			// one click, told twice: the mouse and the game, in either order; two quick ones are two
			gamemenu::Clicks c;
			CHECK(c.one(true, false, 1000) && !c.one(false, true, 1016) && !c.one(false, true, 1090));
			CHECK(c.one(true, false, 1200) && !c.one(false, true, 1210));
			gamemenu::Clicks g;
			CHECK(g.one(false, true, 1000) && !g.one(true, false, 1016) && g.one(true, false, 1300));
			gamemenu::Clicks only;  // the mouse never reaches us
			CHECK(only.one(false, true, 1000) && only.one(false, true, 1200) && only.one(false, true, 1400));
			CHECK(!only.one(false, false, 1500));
		}
		{
			// numbers that cannot be (issue 134): your own goals are not yours to assist, a team's assists are its goals
			Snap full;
			full.score[0] = 4, full.score[1] = 1, full.myTeam = 0;
			full.players = {pl("tt", 0, 4, 0, 0, true), pl("Zekey", 0, 0, 2, 0, false), pl("mildpork", 0, 0, 2, 0, false), pl("Catalysm", 1, 1, 0, 0, false), pl("Kevin", 1, 0, 0, 0, false)};
			ResultEdit x = editFrom(full);
			x.line = 1, x.col = 1;
			editSet(x, 5);
			CHECK(x.rows[0].v[1] == 0 && x.score[0] == 4);  // all four are theirs
			x.line = 0, x.col = 0, editSet(x, 6);
			x.line = 1, x.col = 1, editSet(x, 5);
			CHECK(x.rows[0].v[1] == 2 && x.rows[0].v[0] == 4 && x.score[0] == 6);
			// one more for a mate: the other mate's give way, the user's stay
			x.line = 2, editSet(x, 4);
			CHECK(x.rows[1].v[1] == 4 && x.rows[2].v[1] == 0 && x.rows[0].v[1] == 2);
			x.line = 3, editSet(x, 1);
			CHECK(x.rows[2].v[1] == 1 && x.rows[1].v[1] == 3 && x.rows[0].v[1] == 2);
			// another goal of the user: the score grows with it, their assists stay; the score cannot take them away
			x.line = 1, x.col = 0, editStep(x, 1);
			CHECK(x.rows[0].v[0] == 5 && x.rows[0].v[1] == 2 && x.score[0] == 7);
			x.line = 0, x.col = 0, editSet(x, 1);
			CHECK(x.score[0] == 7);
			// twenty saves are twenty shots of the other side next to its goal, and none that were there are lost
			x.line = 1, x.col = 2, editSet(x, 20);
			auto shots = editShots(x);
			CHECK(shots.size() == 5 && shots[0] == 5 && shots[3] + shots[4] == 21 && shots[3] == 11 && shots[4] == 10);
			x.rows[4].shots = 30;
			CHECK(editShots(x)[4] == 30 && editShots(x)[3] == 1);
			// the other side's saves: shots of the user's mates, not of the user; alone they are all theirs
			x.line = 4, x.col = 2, editSet(x, 5);
			shots = editShots(x);
			CHECK(shots[0] == 5 && shots[1] == 3 && shots[2] == 2);
			Json sent = resultEvent(7, x, 0);
			CHECK(sent["players"].items()[1]["shots"].asInt() == 3 && sent["players"].items()[0]["shots"].asInt() == 5);
			Snap duel;
			duel.players = {pl("me", 0, 1, 0, 0, true), pl("x", 1, 0, 0, 3, false)};
			duel.score[0] = 1;
			CHECK(editShots(editFrom(duel))[0] == 4);
		}
		{
			ResultEdit more = e;
			const int had = openGoals(more);
			more.score[0] += 2;
			CHECK(openGoals(more) == had + 2);
		}
		Json j = resultEvent(41, e, 0);
		CHECK(j["match"].asInt() == 41 && j["action"].str() == "set" && j["score"].items()[0].asInt() == 3 && j["score"].items()[1].asInt() == 1 && j["overtime"].asBool() && j["players"].size() == 4);
		CHECK(j["players"].items()[0]["me"].asBool() && j["players"].items()[0]["goals"].asInt() == 3 && j["players"].items()[0]["shots"].asInt() == 3);
		Json sim = simEvent(41, sn);
		CHECK(sim["action"].str() == "sim" && sim["seconds"].asInt() == 95 && sim["players"].size() == 4 && sim["score"].items()[0].asInt() == 1);
		State es;
		open(es, Context::Pause, "MidGameMenuMovie", 100);
		es.edit = true, es.asked = 5, es.said = "draw";
		close(es);
		CHECK(!es.edit && !es.asked && es.said.empty());
		CHECK(!whyText("draw", true).empty() && !whyText("something", false).empty() && whyText("", false).empty());
	}
	// after the match: search again (ranked), hub, settings
	auto post = items(Context::Post, ranked, false, false);
	CHECK(post.size() == 3 && post[0].action == Action::SearchAgain && post[1].action == Action::ToHub);
	CHECK(!items(Context::Post, ranked, false, true)[0].enabled);  // searching: not twice
	CHECK(items(Context::Post, career, false, false)[0].action == Action::ToHub);

	State s;
	// the pause opens before Rocket League says its pause menu is on top: the menu before ("RootMenuMovie", from the
	// main menu) is no root, the next top change sets it (Rocket League's names, from a tester's log)
	open(s, Context::Pause, "RootMenuMovie", 900);
	CHECK(visible(s) && s.root.empty());
	topChanged(s, "MidGameMenuMovie", 950);
	CHECK(s.root == "MidGameMenuMovie" && visible(s));
	open(s, Context::Pause, "MidGameMenuMovie", 1000);
	CHECK(visible(s) && takesInput(s) && s.root == "MidGameMenuMovie" && s.page == Page::Result && !s.stats);
	move(s, pause, 1), move(s, pause, 1);
	CHECK(s.focus == 2 && pick(s, pause) == Action::Stats);
	move(s, pause, 1);  // the forfeit is disabled: stays on the stats
	CHECK(s.focus == 2);
	move(s, pause, -1), move(s, pause, -1), move(s, pause, -1);
	CHECK(s.focus == 0 && pick(s, pause) == Action::Resume);
	page(s, 1), page(s, 1);
	CHECK(s.page == Page::Analysis);
	page(s, 1), page(s, 1);
	CHECK(s.page == Page::Result);
	page(s, -1);
	CHECK(s.page == Page::Highlights);
	s.stats = true;
	open(s, Context::Pause, "MidGameMenuMovie", 1500);  // opened again: the rows, not the stats
	CHECK(!s.stats && s.page == Page::Result);
	// the end screen's player: the user first, LT / RT round
	CHECK(shownPlayer(s, 4, 2) == 2 && shownPlayer(s, 4, -1) == 0 && shownPlayer(s, 0, 0) == -1);
	pickPlayer(s, 4, 2, 1);
	CHECK(s.who == 3);
	pickPlayer(s, 4, 2, 1);
	CHECK(s.who == 0);
	pickPlayer(s, 4, 2, -1);
	CHECK(s.who == 3 && shownPlayer(s, 4, 2) == 3);
	CHECK(shownPlayer(s, 2, 0) == 0);  // a player gone (fewer now): the user again
	open(s, Context::Post, "", 1600);
	s.hidden = true;
	CHECK(visible(s) && !takesInput(s));
	topChanged(s, "OptionsMenuMovie", 1610);
	topChanged(s, "EndGameMenuMovie", 1650);
	CHECK(!takesInput(s));
	s.hidden = false;
	CHECK(takesInput(s));
	s.hidden = true;
	open(s, Context::Post, "", 1600);
	CHECK(!s.hidden && takesInput(s));
	CHECK(s.who == -1);
	open(s, Context::Pause, "MidGameMenuMovie", 1700);
	// settings: ours steps aside, Rocket League's menus have the screen, back at the root: ours again
	away(s, 2000);
	CHECK(!visible(s) && !takesInput(s));
	CHECK(!topChanged(s, "SettingsMenu", 2100) && !visible(s));
	CHECK(!topChanged(s, "VideoSettings", 2200));
	CHECK(topChanged(s, "MidGameMenuMovie", 2300) && visible(s));
	// Rocket League's menu closes (resumed there): ours closes
	topChanged(s, "None", 2400);
	CHECK(s.shown == Shown::Closed && s.ctx == Context::None);
	// opened before any menu change: the first top is the root
	open(s, Context::Post, "", 5000);
	topChanged(s, "PostGameMenu", 5100);
	CHECK(s.root == "PostGameMenu" && visible(s));
	resuming(s, 6000);
	CHECK(!takesInput(s));
	// Rocket League's own menu taken away: ours stays when its stack goes empty; the settings put it back, and ours
	// comes back with it (not in the same moment it is put back)
	CHECK(coversMenu(Context::Pause, "MidGameMenuMovie") && coversMenu(Context::Post, "EndGameMenuMovie"));
	CHECK(!coversMenu(Context::Pause, "EndGameMenuMovie") && !coversMenu(Context::Post, "MidGameMenuMovie") && !coversMenu(Context::Pause, "OptionsMenuMovie"));
	{
		State o;
		open(o, Context::Pause, "MidGameMenuMovie", 10000);
		o.own = true;
		CHECK(!topChanged(o, "None", 10010) && visible(o));  // ours took it away: stays
		away(o, 10100);
		o.own = false;
		CHECK(!topChanged(o, "MidGameMenuMovie", 10110) && !visible(o));  // put back for the settings: not yet ours
		CHECK(!topChanged(o, "OptionsMenuMovie", 10500));
		CHECK(topChanged(o, "MidGameMenuMovie", 11000) && visible(o));  // back from the settings: ours again
		topChanged(o, "None", 11500);  // resumed in Rocket League's own menu: ours closes
		CHECK(o.shown == Shown::Closed && !o.own);
	}
	{
		// the Escape that opened the pause is no "resume" (it closed by itself again and again: poggerinho), however long
		// it is held and whenever ImGui hears of it; the next press is, once
		State o;
		open(o, Context::Pause, "MidGameMenuMovie", 1000);
		CHECK(!escape(o, true, true, 1000) && !escape(o, true, false, 1016) && !escape(o, true, true, 1600));
		CHECK(!escape(o, false, false, 1700) && escape(o, true, true, 1800));
		CHECK(!escape(o, true, false, 1816));
		// a tap already up again, heard a frame late
		open(o, Context::Pause, "MidGameMenuMovie", 3000);
		CHECK(!escape(o, false, false, 3000) && !escape(o, false, true, 3040) && !escape(o, false, false, 3200) && escape(o, false, true, 3300));
		// back from the settings with Escape: ours stays
		away(o, 4000);
		CHECK(topChanged(o, "MidGameMenuMovie", 5000) && !escape(o, true, true, 5010) && !escape(o, false, false, 5200) && escape(o, true, true, 5300));
		// the forfeit key: only a press that began in the pause
		open(o, Context::Pause, "MidGameMenuMovie", 6000);
		CHECK(!forfeitHeld(o, true) && !forfeitHeld(o, true) && !forfeitHeld(o, false) && forfeitHeld(o, true) && forfeitHeld(o, true));
		CHECK(pauseUses("XboxTypeS_A") && pauseUses("XboxTypeS_Start") && pauseUses("Up") && !pauseUses("XboxTypeS_X") && !pauseUses("F") && !pauseUses("XboxTypeS_LeftShoulder"));
	}
	// the controller through Rocket League: Xbox names for every controller (a PlayStation Cross is "XboxTypeS_A")
	CHECK(buttonOf("XboxTypeS_A") == Btn::A && buttonOf("XboxTypeS_B") == Btn::B && buttonOf("XboxTypeS_Start") == Btn::Start);
	CHECK(buttonOf("XboxTypeS_DPad_Up") == Btn::Up && buttonOf("Gamepad_LeftStick_Down") == Btn::Down && buttonOf("XboxTypeS_DPad_Right") == Btn::Right);
	CHECK(buttonOf("XboxTypeS_LeftShoulder") == Btn::LB && buttonOf("XboxTypeS_RightTrigger") == Btn::RT);
	CHECK(buttonOf("Escape") == Btn::None && buttonOf("Enter") == Btn::None && buttonOf("LeftMouseButton") == Btn::None && buttonOf("") == Btn::None);
	CHECK(isStick("Gamepad_LeftStick_Up") && !isStick("XboxTypeS_DPad_Up"));
	// the seconds played: the clock counts down, overtime on
	CHECK(played(300, 300, false, 0.f) == 0.f && played(300, 75, false, 0.f) == 225.f && played(300, 0, true, 42.f) == 342.f && played(300, 400, false, 0.f) == 0.f);
	{
		// the goals from the score: one mark per goal more than before, none for what was there at the first look
		std::vector<Mark> gm;
		std::map<std::string, int> seen;
		std::vector<Player> ps(2);
		ps[0].name = "ikwy", ps[0].team = 0, ps[0].goals = 1;  // a goal before the plugin looked
		ps[1].name = "Sypical", ps[1].team = 1, ps[1].goals = 0;
		std::map<std::string, Counts> counts;
        std::vector<Mark> moments;
        scoreDetails(moments,counts,ps,10.f,0);
        addMark(moments,{Stat::Goal,0,0,0,"Alex",25.f});
        ps[0].assists=1;
        ps[1].saves=1;
        scoreDetails(moments,counts,ps,25.f,104);
        scoreDetails(moments,counts,ps,25.2f,0);
        CHECK(moments.size()==2 && moments[0].speed==104 && moments[0].assist=="ikwy");
        CHECK(moments[1].stat==Stat::Save && moments[1].who=="Sypical");
        scoreGoals(gm, seen, ps, 30.f);
		CHECK(gm.empty());
		ps[0].goals = 2;
		scoreGoals(gm, seen, ps, 61.f);
		CHECK(gm.size() == 1 && gm[0].stat == Stat::Goal && gm[0].who == "ikwy" && gm[0].team == 0 && gm[0].t == 61.f);
		scoreGoals(gm, seen, ps, 62.f);
		CHECK(gm.size() == 1);  // the same score: nothing new
		// the game's stat event marked it already (same player, a moment before): not twice
		addMark(gm, {Stat::Goal, 1, 0.f, -5100.f, "Sypical", 120.f});
		ps[1].goals = 1;
		scoreGoals(gm, seen, ps, 121.f);
		CHECK(gm.size() == 2);
		// two goals between two looks: both
		ps[1].goals = 3;
		scoreGoals(gm, seen, ps, 200.f);
		CHECK(gm.size() == 4 && gm[3].who == "Sypical");
		// a new match under the same names (fewer goals): counted from there
		ps[0].goals = 0, ps[1].goals = 0;
		scoreGoals(gm, seen, ps, 5.f);
		CHECK(gm.size() == 4 && seen["ikwy"] == 0);
	}
	// stat events
	CHECK(statOf("Goal") == Stat::Goal && statOf("AerialGoal") == Stat::Goal && statOf("OwnGoal") == Stat::None);
	CHECK(statOf("EpicSave") == Stat::Save && statOf("Shot") == Stat::Shot && statOf("Assist") == Stat::None && statOf("Demolish") == Stat::None);
	std::vector<Mark> marks;
	addMark(marks, {Stat::Shot, 0, 100.f, 2000.f, "ikwy", 30.f});
	addMark(marks, {Stat::Shot, 1, -50.f, -1500.f, "jstn", 31.f});
	addMark(marks, {Stat::Goal, 0, 120.f, 5100.f, "ikwy", 31.5f});  // the shot before it becomes the goal
	CHECK(marks.size() == 2 && marks[0].who == "jstn" && marks[1].stat == Stat::Goal);
	addMark(marks, {Stat::Goal, 1, 0.f, -5100.f, "jstn", 90.f});  // a goal long after the shot: both stay
	CHECK(marks.size() == 3);
	addMark(marks, {Stat::None, 0, 0.f, 0.f, "x", 1.f});
	CHECK(marks.size() == 3);
	for (int i = 0; i < 300; i++) addMark(marks, {Stat::Save, 0, 0.f, 0.f, "k", 100.f + i});
	CHECK(marks.size() == kMaxMarks);
	CHECK(label(Action::SearchAgain, false) == "Next match" && pageLabel(Page::Analysis, false) == "Analysis" && pageLabel(Page::Result, true) == "Ergebnis");
	CHECK(!sublabel(Action::Stats, true).empty() && !sublabel(Action::Resume, false).empty());
	// where on the goal: a blue shot straight at orange's goal from the middle, a ball going away, a goal as it is
	float gx = 0.f, gz = 0.f;
	CHECK(goalPoint(0, 0.f, 3000.f, 200.f, 0.f, 2000.f, 600.f, false, gx, gz) && std::fabs(gx) < 1.f && gz > 400.f && gz < 550.f);
	CHECK(!goalPoint(0, 0.f, 3000.f, 200.f, 0.f, -2000.f, 0.f, false, gx, gz));
	CHECK(goalPoint(1, 400.f, -3000.f, 100.f, 0.f, -2500.f, 0.f, false, gx, gz) && gx < -390.f);  // orange's left is +x
	CHECK(goalPoint(0, -500.f, 5150.f, 300.f, 0.f, 0.f, 0.f, true, gx, gz) && gx == -500.f && gz == 300.f);
	// the user's numbers from the samples (every 0.2 s): kilometres, km/h, boost used, air time
	report::Heat h;
	report::Sample a1;
	a1.speed = 1000.f, a1.boost = 100.f, a1.ground = true;
	h.add(a1, 0);
	a1.boost = 93.f, a1.ground = false;
	h.add(a1, 0);
	a1.boost = 100.f;  // a pad: no use
	h.add(a1, 0);
	a1.boost = 33.f;   // a reset: no use either
	h.add(a1, 0);
	a1.boost = 30.f, a1.ground = true;
	h.add(a1, 0);
	CHECK(std::fabs(h.boostUsed() - 10.f) < 0.01f && std::fabs(h.airSecs() - 0.6f) < 0.01f);
	CHECK(std::fabs(h.kmh() - 36.f) < 0.01f && std::fabs(h.km() - 0.01f) < 0.0001f);
}

static void testStill() {
	using namespace still;
	const auto run = [](Slow& s, int64_t from, int64_t ms, int fps) {
		bool slow = s.slow();
		for (int64_t t = 0; t < ms; t += 1000 / fps) slow = s.frame(from + t);
		return slow;
	};
	Slow fast, slow, once, away;
	fast.restart(0), slow.restart(0), once.restart(0), away.restart(0);
	CHECK(!run(fast, 0, 60000, 62));
	CHECK(!run(slow, 0, 13000, 15) && run(slow, 13000, 8000, 15));
	CHECK(run(slow, 30000, 9000, 200));  // known once, it stays: with the picture it is fast
	CHECK(!run(once, 0, 9000, 4) && !run(once, 9000, 40000, 62));  // the arena still loads
	for (int64_t t = 10000; t < 60000; t += 100) {
		away.pause(t);
		CHECK(!away.slow());
	}
	// 5 s of loading in between, twice, and 110 pictures a second otherwise (a user's log): not slow
	Slow told;
	told.restart(0), told.known();
	CHECK(told.slow() && told.frame(5));
	Slow loads;
	loads.restart(0);
	for (int k = 0; k < 4; k++) CHECK(!run(loads, 10000 + k * 9000, 4000, 110));
	CHECK(on(Always, false) && !on(Never, true) && on(Auto, true) && !on(Auto, false));

	Stage st;
	CHECK(st.draw(false, false) == Stage::Live && !st.away());
	CHECK(st.draw(true, false) == Stage::Take && st.away());
	CHECK(st.draw(true, true) == Stage::Held && st.away());
	// something moves: the camera is back first, the picture goes when the arena is on the screen again
	CHECK(st.draw(false, true) == Stage::Held && !st.away());
	int held = 0;
	while (held < 20 && st.draw(false, true) == Stage::Held) held++;
	CHECK(held == Stage::kWakeFrames - 1 && !st.away());
	CHECK(st.draw(true, true) == Stage::Take);
	// the picture could not be taken, or has another size now
	CHECK(st.draw(true, false) == Stage::Live && !st.away());
	st.draw(true, false), st.reset();
	CHECK(!st.away());
}

static void testTitleFx() {
	using namespace titlefx;
	auto list = parse(Json::parse(R"({"cmd":"title-fx","list":[{"key":"@you","text":"RLCS WORLD CHAMPION","fx":"glitch","color":"#e5b453","glow":"#8a5a10"},
	  {"key":"Atow.","text":"Grand Champion","fx":"fire"},{"key":"x","text":"t","fx":"nope"},{"key":"y","text":"","fx":"pulse"}]})"));
	CHECK(list.size() == 2 && list[0].key == "@you" && list[0].fx == Effect::Glitch && list[0].color == 0xe5b453 && list[0].glow == 0x8a5a10);
	CHECK(list[1].key == "atow" && list[1].color == 0xffffff);  // the name as a key
	CHECK(parse(Json::parse(R"({"on":false,"list":[{"key":"@you","text":"a","fx":"fire"}]})")).empty());
	// "hold": a title without an effect, only held in place (its own text and colour every frame)
	auto held = parse(Json::parse(R"({"list":[{"key":"zen","text":"RLCS 2026 PARIS MAJOR CHAMPION","fx":"hold","color":"#e5b453"},{"key":"x","text":"t"}]})"));
	CHECK(held.size() == 1 && held[0].fx == Effect::None && held[0].key == "zen");
	CHECK(frame(held[0], 0).text == "RLCS 2026 PARIS MAJOR CHAMPION" && frame(held[0], 777).color == 0xe5b453 && frame(held[0], 1234).text == frame(held[0], 0).text);
	// glitch: calm most of the time, broken letters in its burst
	Wear g = list[0];
	CHECK(frame(g, 1000, 0).text == g.text && frame(g, 1000, 0).color == g.color);
	bool broke = false;
	for (int64_t ms = 0; ms < 260; ms += 15) broke = broke || frame(g, ms, 0).text != g.text;
	CHECK(broke);
	for (int64_t ms = 0; ms < 260; ms += 15) CHECK(frame(g, ms, 0).text.size() == g.text.size());  // the length stays
	// fire, frost, rainbow: the colour moves, the text stays
	Wear f{"@you", "ON FIRE", Effect::Fire, 0xffffff, 0};
	CHECK(frame(f, 0).color != frame(f, 450).color && frame(f, 300).text == "ON FIRE");
	Wear r{"@you", "RGB", Effect::Rainbow, 0xffffff, 0};
	CHECK(frame(r, 0).color != frame(r, 1000).color);
	// the typewriter types and then shows it whole
	Wear tw{"@you", "CHAMPION", Effect::Typewriter, 0xffffff, 0};
	CHECK(frame(tw, 100).text.size() < 5 && frame(tw, 5000).text == "CHAMPION");
	// pulse: its own colour towards white and back
	Wear p{"@you", "X", Effect::Pulse, 0x2f6fe0, 0};
	CHECK(frame(p, 0).color != frame(p, 400).color);
	CHECK(keyOf("Atow. #1") == "atow1" && gameColor(0xe5b453) == 0xe5b453);
	CHECK(std::string(effectName(effectOf("eternal"))) == "eternal");
	// a title written already: again when Rocket League put its own back
	const std::string want = "RLCS 2026 WORLD CHAMPIONSHIP CONTENDER";
	CHECK(again(want, "SEASON 1 VETERAN", 100, true, false));                          // the user's: the one equipped there
	CHECK(!again(want, "", 2900, true, false) && again(want, "", 3000, true, false));  // a bot's (none): now and then
	CHECK(again(want, "", 250, true, true));                                          // but at once on an open scoreboard
	CHECK(!again(want, want, 900, false, true) && again(want, want, 1000, false, true));  // an effect moves by itself
	// a rank's emblem in a title: never its braces, and the id for Rocket League's own setter
	auto em = parse(Json::parse(R"({"list":[{"key":"zen","text":"S11 {Legend} TOURNAMENT WINNER","fx":"hold","id":"AutoTour_11_SuperSonicLegend_2"}]})"));
	CHECK(em.size() == 1 && em[0].text == "S11 TOURNAMENT WINNER" && em[0].id == "AutoTour_11_SuperSonicLegend_2");
	CHECK(withoutTokens("{champ} WINNER") == "WINNER" && withoutTokens("WINNER {diamond}") == "WINNER" && withoutTokens("A {b") == "A" && withoutTokens("PLAIN") == "PLAIN");
	CHECK(nameParts("AutoTour_11_SuperSonicLegend_2").base == "AutoTour_11_SuperSonicLegend" && nameParts("AutoTour_11_SuperSonicLegend_2").number == 3);
	CHECK(nameParts("Season1GrandChampion").number == 0 && nameParts("S_07").base == "S_07" && nameParts("S_0").number == 1 && nameParts("X_").base == "X_");
}

static void testWraps() {
	const std::string a(20, 'a'), b(20, 'b');
	const Json one = Json::parse("{\"blue\":{\"hash\":\"" + a + "\",\"file\":\"C:\\\\x\\\\a.rlw\",\"body\":23},\"orange\":null}");
	const wraps::Pair p = wraps::read(one);
	CHECK(p.any() && p.side[0].body == 23 && p.side[0].file == "C:\\x\\a.rlw" && p.side[1].hash.empty());
	CHECK(p.key() == a + "|");
	CHECK(!wraps::read(Json()).any() && wraps::read(Json()).key().empty());
	CHECK(!wraps::read(Json::parse("{\"blue\":{\"hash\":\"../../x\",\"file\":\"x\",\"body\":23}}")).any());
	const Json list = Json::parse(R"([{"name":"zen","also":"zen","code":"AAAA"},{"name":"K\u00e9rian","also":"K\u00e9rian","code":"BBBB"},{"name":"ikwy | Developer","also":"ikwy","code":"CCCC"},{"name":"","also":"","code":"DDDD"},{"name":"nothing"}])");
	const auto looks = wraps::readLooks(list);
	CHECK(looks.size() == 3);
	auto code = [&](const char* name) { const wraps::Look* l = wraps::find(looks, name); return l ? l->code : std::string(); };
	CHECK(code("zen") == "AAAA" && code("[VIT] zen") == "AAAA" && code("ZEN") == "AAAA");
	CHECK(code("zenith").empty() && code("Zen1").empty() && code("").empty());
	{
		// no decal at all, beside the code: per team; whoever does not send it changes nothing
		const wraps::Pair none = wraps::read(Json(), Json::parse("{\"blue\":true}"));
		CHECK(none.plain(0) && !none.plain(1) && !none.any() && none.bareKey() == "b" && none.key().empty());
		CHECK(!wraps::read(Json()).plain(0) && wraps::read(Json()).bareKey().empty());
		CHECK(!wraps::read(Json(), Json::parse("[1]")).plain(0) && !none.same(wraps::Pair{}, 0) && none.same(wraps::Pair{}, 1));
		const auto bare = wraps::readLooks(Json::parse(R"([{"name":"zen","code":"AAAA","bare":{"blue":true,"orange":true}},{"name":"exo","code":"AAAA"}])"));
		CHECK(bare.size() == 2 && bare[0].wrap.bareKey() == "bo" && bare[1].wrap.bareKey().empty());
		// the editor in Rocket League gives it back as it came
		const Preset p = Preset::fromJson(Json::parse(R"({"name":"x","items":{},"wrap":{"blue":"none","orange":""}})"));
		CHECK(p.wrapOf(false) == kNoDecal && p.wrapOf(true).empty() && Preset::fromJson(p.toJson()) == p);
	}
	{
		// the exact colours of a team mate's or friend's code, a team each; none named: the car keeps its own
		LoadoutCode c;
		c.blue.items[0] = CodeItem{4284, 0};
		c.blue.hasColors = true;
		c.blue.primary = {196, 30, 42}, c.blue.accent = {142, 229, 63};
		c.orange = c.blue;
		c.orange->primary = {0, 255, 51};
		LoadoutCode plain;
		plain.blue.items[0] = CodeItem{23, 0};
		const auto worn = wraps::readLooks(Json::parse("[{\"name\":\"zen\",\"code\":\"" + encodeLoadout(c) + "\"},{\"name\":\"exo\",\"code\":\"" + encodeLoadout(plain) + "\"},{\"name\":\"odd\",\"code\":\"AAAA\"}]"));
		CHECK(worn.size() == 3);
		const wraps::Colours &b = worn[0].colours[0], &o = worn[0].colours[1];
		CHECK(b.on && o.on && b.team[0] == 196 / 255.f && b.team[1] == 30 / 255.f && b.team[2] == 42 / 255.f && b.team[3] == 1.f);
		CHECK(o.team[0] == 0.f && o.team[1] == 1.f && b.custom[1] == 229 / 255.f && o.custom[1] == b.custom[1]);
		CHECK(!worn[1].colours[0].on && !worn[1].colours[1].on);
	}
	CHECK(code("Kerian") == "BBBB" && code("ikwy | Developer") == "CCCC" && code("GG ikwy") == "CCCC");
	std::vector<uint8_t> f(wraps::kHead + static_cast<size_t>(wraps::kSide) * wraps::kSide * 4);
	CHECK(!wraps::whole(f));
	const uint32_t side = wraps::kSide;
	memcpy(f.data(), "RLW1", 4), memcpy(f.data() + 4, &side, 4), memcpy(f.data() + 8, &side, 4);
	CHECK(wraps::whole(f));
	// the car's own skin: left half paint, right half glass; the decal red everywhere but see-through at the bottom
	const size_t n = static_cast<size_t>(side) * side;
	for (size_t i = 0; i < n; i++) {
		uint8_t* q = f.data() + wraps::kHead + i * 4;
		q[0] = 0, q[1] = 0, q[2] = 200, q[3] = i / side < side / 2 ? 255 : 0;
	}
	wraps::Skin skin;
	skin.colour.w = skin.colour.h = skin.mask.w = skin.mask.h = 256;
	skin.colour.bytes.assign(256 * 256 * 4, 20);
	skin.mask.bytes.assign(256 * 256 * 4, 0);
	for (size_t i = 0; i < 256 * 256; i++) skin.mask.bytes[i * 4 + 2] = i % 256 < 128 ? 255 : 10;
	auto at = [&](const std::vector<uint8_t>& v, size_t x, size_t y, int c) { return static_cast<int>(v[(y * side + x) * 4 + static_cast<size_t>(c)]); };
	const wraps::Pixels p1 = wraps::compose(f, &skin, false), p2 = wraps::compose(f, &skin, true), p3 = wraps::compose(f, nullptr, false);
	CHECK(p1.ok && at(p1.colour, 100, 100, 2) == 200 && at(p1.mask, 100, 100, 2) == 0);      // on the paint: the decal
	CHECK(at(p1.colour, 1900, 100, 2) == 20 && at(p1.mask, 1900, 100, 2) == 10);              // the glass stays
	CHECK(at(p1.colour, 100, 1900, 2) == 20 && at(p1.mask, 100, 1900, 2) == 255);             // see-through: the car's paint
	CHECK(at(p2.colour, 1900, 100, 2) == 200 && at(p2.mask, 1900, 100, 2) == 0);              // over the glass when asked to
	CHECK(p3.ok && at(p3.mask, 1900, 1900, 2) == 255 && at(p3.colour, 1900, 100, 2) == 200);  // no skin known
	CHECK(!wraps::blank(skin.colour) && !wraps::blank(skin.mask));
	{
		wraps::Raw early = skin.colour;  // made by the game, not filled yet
		early.bytes.assign(early.bytes.size(), 0);
		CHECK(wraps::blank(early));
		early.bytes[0] = 7;
		CHECK(wraps::blank(early));
		CHECK(wraps::blank(wraps::Raw{}));
		// why it must not be used: every decal would be black, windows and all
		wraps::Skin none{early, skin.mask};
		none.colour.bytes[0] = 0;
		none.mask.bytes.assign(none.mask.bytes.size(), 0);
		const wraps::Pixels black = wraps::compose(f, &none, false);
		CHECK(at(black.colour, 100, 100, 2) == 0 && at(black.mask, 100, 100, 2) == 0);
	}
	wraps::Raw dxt;  // one DXT1 block, red and blue in turns; then as DXT5 with half of it see-through
	dxt.w = dxt.h = 4, dxt.kind = 1;
	dxt.bytes = {0x00, 0xF8, 0x1F, 0x00, 0x44, 0x44, 0x44, 0x44};
	const auto u = wraps::unpack(dxt);
	CHECK(u.size() == n * 4 && u[2] == 255 && u[0] == 0 && u[u.size() - 4] == 255);
	dxt.bytes.pop_back();
	CHECK(wraps::unpack(dxt).empty());
	f.pop_back();
	CHECK(!wraps::whole(f));
	CHECK(!wraps::compose(f, &skin, false).ok);
}

/** decals that move: the recipe file, its limits, the car's map (core side: test/car-presets-decal-anim.test.js) */
static void testMovingDecals() {
	const auto file = [](const std::string& json, uint32_t side, std::vector<uint8_t> masks) {
		std::vector<uint8_t> f(12);
		const uint32_t n = static_cast<uint32_t>(json.size());
		memcpy(f.data(), "RLA1", 4), memcpy(f.data() + 4, &side, 4), memcpy(f.data() + 8, &n, 4);
		f.insert(f.end(), json.begin(), json.end());
		f.insert(f.end(), masks.begin(), masks.end());
		return f;
	};
	std::vector<uint8_t> masks(64 * 64 * 4);
	for (size_t i = 3; i < masks.size(); i += 4) masks[i] = 255;
	masks[(10 * 64 + 20) * 4 + 2] = 255, masks[(30 * 64 + 5) * 4 + 1] = 9;  // the first track at 20, 10, the second at 5, 30
	const std::string two = R"({"v":1,"tracks":[{"fx":"flow","speed":50,"dir":"up","scale":200,"strength":40,"phase":0.25,"colours":["#ff0000","#00ff00","#0000ff"],"loop":6},{"fx":"pulse"}]})";
	anim::Moves m = anim::read(file(two, 64, masks));
	CHECK(m.any() && m.why.empty() && m.tracks.size() == 2);
	CHECK(m.box[0] == 5 && m.box[1] == 10 && m.box[2] == 21 && m.box[3] == 31);
	const anim::Track& a = m.tracks[0];
	CHECK(a.fx == 1 && a.shape && a.scale == 2.f && a.strength == .4f && a.dir == 2.f && a.colours[1][1] == 1.f && a.colours[2][2] == 1.f);
	CHECK(a.at(0) == .25f && std::fabs(a.at(3) - .5f) < 1e-6f && std::fabs(a.at(12.0 * 1e6 + 3) - .5f) < 1e-5f && a.at(-1) >= 0.f && a.at(-1) < 1.f);
	CHECK(m.tracks[1].fx == 2 && !m.tracks[1].shape && m.tracks[1].loop == 2.8f && std::fabs(m.tracks[1].strength - .7f) < 1e-6f);

	// whatever it says: within the limits, and nothing flashes more than three times a second
	const anim::Moves wild = anim::read(file(R"({"tracks":[{"fx":"pulse","speed":1e30,"loop":0,"strength":-4,"phase":"x","colours":[5]},{"fx":"rm -rf"},{"fx":"flow","dir":"down","scale":0},{"fx":"flow"}]})", 64, masks));
	CHECK(wild.tracks.size() == 3 && wild.tracks[1].fx == 0 && wild.tracks[2].dir == 3.f && wild.tracks[2].scale == .25f);
	CHECK(2 * wild.tracks[0].speed / 100 / wild.tracks[0].loop <= 3.f && wild.tracks[0].strength == 0.f && wild.tracks[0].colours[0][0] == 1.f);

	// no shape of the car: only what needs none moves
	anim::Moves flat = m;
	anim::withMap(flat, nullptr);
	CHECK(flat.any() && flat.tracks[0].fx == 0 && flat.tracks[1].fx == 2);
	anim::Moves none = anim::read(file(R"({"tracks":[{"fx":"flow"}]})", 64, masks));
	anim::withMap(none, nullptr);
	CHECK(!none.any() && !none.why.empty());

	for (const auto& bad : {std::vector<uint8_t>(), std::vector<uint8_t>(12), file("{", 64, masks), file("[]", 64, masks), file(R"({"tracks":[]})", 64, masks), file(R"({"tracks":[{"fx":"new"}]})", 64, masks), file(two, 65, masks), file(two, 0xFFFFFFFF, masks)}) {
		const anim::Moves x = anim::read(bad);
		CHECK(!x.any() && !x.why.empty());
	}
	CHECK(!anim::read(file(two, 64, std::vector<uint8_t>(64 * 64 * 4))).any());

	std::vector<uint8_t> map(12 + 64 * 64 * 8);
	const uint32_t side = 64;
	memcpy(map.data(), "RLM1", 4), memcpy(map.data() + 4, &side, 4), memcpy(map.data() + 8, &side, 4);
	CHECK(anim::readMap(map) && anim::readMap(map)->side == 64);
	map.pop_back();
	CHECK(!anim::readMap(map) && !anim::readMap({}));

	// the same noise as the editor's (decal-fx.js): FNV-1a over its bytes
	uint32_t h = 2166136261u;
	for (uint16_t v : anim::noiseBox())
		for (uint32_t b : {v & 255u, static_cast<uint32_t>(v >> 8)}) h = (h ^ b) * 16777619u;
	CHECK(h == 946281788u);

	// the shader both sides share, with the words of this one; and a design's own text
	const auto shader = anim::program();
	CHECK(shader->ok());
	if (!shader->ok()) std::printf("%s\n", shader->why.c_str());
	anim::Design d;
	d.text = "vec3 design(vec2 uv, float at, float soft) { float v = 0.0; for (int i = 0; i < 3; i++) v += fxNoise(vec3(uv * float(i + 1) * 8.0, at)); return mix(fxMap0(uv).rgb, fxPoint4(uv).rgb + fxWrap2(uv * 3.0).rgb, v / 3.0 + 0.0 * fxAngle(uv.y, uv.x) * soft); }";
	CHECK(anim::program(d)->ok());
	d.text = "vec3 design(vec2 uv, float at, float soft) { return nothing; }";
	CHECK(!anim::program(d)->ok() && anim::program(d)->why.find("nothing") != std::string::npos);

	// a design's file: its head, its text, its pictures, nothing missing and nothing behind
	const auto design = [](const std::string& head, const std::string& text, size_t bytes) {
		std::vector<uint8_t> f{'R', 'L', 'D', '1'};
		for (const std::string* s : {&head, &text}) {
			const uint32_t n = static_cast<uint32_t>(s->size());
			f.insert(f.end(), reinterpret_cast<const uint8_t*>(&n), reinterpret_cast<const uint8_t*>(&n) + 4);
			f.insert(f.end(), s->begin(), s->end());
		}
		f.resize(f.size() + bytes);
		return f;
	};
	const std::string head = R"({"v":1,"side":1024,"loop":5,"maps":[{"side":512,"kind":"rgba16"},{"side":512,"kind":"rgba8"}]})";
	const size_t both = 512 * 512 * 12;
	anim::Moves own = anim::readDesign(design(head, "x", both));
	CHECK(own.any() && own.design->side == 1024 && own.design->images.size() == 2 && own.design->images[0].bytes1 == 8 && own.design->images[1].bytes1 == 4 && std::fabs(own.design->at(12.5) - .5f) < 1e-6f);
	anim::withMap(own, nullptr);
	CHECK(own.any());
	for (const auto& bad : {design(head, "x", both - 1), design(head, "x", both + 1), design(head, "", both), design("{}", "x", 0), std::vector<uint8_t>{'R', 'L', 'D', '1', 255, 255, 255, 255, 0, 0, 0, 0, 0}}) CHECK(!anim::readDesign(bad).any());

	// the player's own picture as a tile stands behind the masks
	std::vector<uint8_t> more = masks;
	more.resize(masks.size() + 256 * 256 * 4, 7);
	const anim::Moves tiled = anim::read(file(R"({"tile":256,"tracks":[{"fx":"pattern","tile":"picture","dir":"grow"}]})", 64, more));
	CHECK(tiled.any() && tiled.tileSide == 256 && tiled.tile.size() == 256 * 256 * 4 && tiled.tracks[0].tile == 5 && tiled.tracks[0].dir == 5.f);
	CHECK(!anim::read(file(R"({"tile":512,"tracks":[{"fx":"pattern"}]})", 64, more)).any());
	// the colours that wander do so everywhere at once on a car without a shape
	anim::Moves wander = anim::read(file(R"({"tracks":[{"fx":"shift"}]})", 64, masks));
	anim::withMap(wander, nullptr);
	CHECK(wander.any() && wander.tracks[0].whole);

	// what a PC can bear: twice in a row too much is one step down, one bad moment is none
	anim::Budget b;
	CHECK(!b.hear(9, 100) && !b.hear(9, 300) && !b.hear(1, 300) && !b.hear(9, 300) && b.level() == 0);
	CHECK(b.hear(9, 300) && b.level() == 1 && !b.hear(9, 300) && b.hear(9, 300) && b.level() == 2);
	b.hear(9, 300), b.hear(9, 300), b.hear(9, 300), b.hear(9, 300);
	CHECK(b.level() == 3);

	const std::vector<uint8_t> four{0, 0, 0, 0, 4, 8, 12, 255, 4, 8, 12, 255, 8, 16, 24, 255};
	CHECK(wraps::halved(four, 2).size() == 4 && wraps::halved(four, 2)[1] == 8 && wraps::halved(four, 3) == four);

	// a look names the two files; without them the decal stands still, as before
	const wraps::Pair p = wraps::read(Json::parse(R"({"blue":{"hash":"0123456789abcdef0123","file":"a","body":23,"anim":"b","map":"c"},"orange":{"hash":"0123456789abcdef0123","file":"a","body":23}})"));
	CHECK(p.side[0].anim == "b" && p.side[0].map == "c" && p.side[1].anim.empty() && p.side[0].key() != p.side[1].key() && !(p.side[0] == p.side[1]) && p.key() == "0123456789abcdef0123|0123456789abcdef0123");
	wraps::Skin skin;
	skin.mask.w = skin.mask.h = 4, skin.mask.bytes.assign(4 * 4 * 4, 0);
	CHECK(wraps::paintOf(&skin, false).size() == 1024 * 1024 && wraps::paintOf(&skin, false)[5000] == 0 && wraps::paintOf(&skin, true).empty() && wraps::paintOf(nullptr, false).empty());
	skin.mask.bytes.assign(4 * 4 * 4, 255);
	CHECK(wraps::paintOf(&skin, false)[5000] == 255);
}

static void testAnthem() {
	using namespace anthem;
	const std::string key = "abcdef0123456789abcd";
	const Song s = read(Json::parse("{\"key\":\"" + key + "\",\"file\":\"C:\\\\x.bnk\"}"));
	CHECK(s.on() && s.file == "C:\\x.bnk");
	CHECK(!read(Json::parse("{\"key\":\"../x\",\"file\":\"a\"}")).on() && !read(Json()).on());
	// the names and numbers of anthem-bank.js (test/goal-music.test.js has the same ones)
	CHECK(startEvent(key, Piece::Goal) == "Play_BoostHub_Anthem_abcdef0123456789abcd_Goal");
	CHECK(idOf("BoostHub_Anthem_" + key) == 2922346044u);
	CHECK(who("team") == Who::Team && who("all") == Who::All && who("x") == Who::Mine);
	CHECK(plays(Who::Mine, true, true) && !plays(Who::Mine, false, true) && plays(Who::Team, false, true) && !plays(Who::Team, false, false) && plays(Who::All, false, false));
	// a bank: every part says how long it is, and it is this song's
	std::vector<uint8_t> b(64, 0);
	const uint32_t version = 150, id = 2922346044u, len = 56;
	std::memcpy(b.data(), "BKHD", 4), std::memcpy(b.data() + 4, &len, 4), std::memcpy(b.data() + 8, &version, 4), std::memcpy(b.data() + 12, &id, 4);
	CHECK(ours(b, key) && !ours(b, "00000000000000000000"));
	b.pop_back();
	CHECK(!ours(b, key));
}

static void testLeave() {
	using namespace leave;
	Want w = parse(Json::parse(R"({"cmd":"insta-leave","on":true,"match":614,"said":"hat das Match verlassen"})"));
	CHECK(w.on && w.match == 614 && w.said == "hat das Match verlassen");
	CHECK(!parse(Json::parse("{}")).on);
	// not before it is decided: level in overtime, ahead in normal time
	CHECK(decided(false, false, 3, 1) == -1 && decided(false, true, 2, 2) == -1 && decided(true, false, -1, 0) == -1);
	CHECK(decided(true, false, 3, 1) == 0 && decided(true, false, 1, 3) == 1 && decided(false, true, 2, 3) == 1);
	const std::vector<Bot> bots = {{1, "a", 0}, {2, "b", 1}, {3, "c", 1}, {4, "d", 1}};
	int k = 0;
	// whoever lost goes at once, the winner's bot after the podium
	const std::vector<Go> list = plan(bots, 0, [&k] { return (k++ % 2) ? 0.5 : 0.1; });
	CHECK(list.size() == 4 && list.back().id == 1 && list.back().at >= 13000 && list.back().won && list.front().at < 2600);
	for (size_t i = 1; i < list.size(); i++) CHECK(list[i - 1].at <= list[i].at && !list[i - 1].won);
	// some of the winners stay, every loser goes
	const std::vector<Go> late = plan(bots, 0, [] { return 0.9; });
	CHECK(late.size() == 3);
	for (const Go& g : late) CHECK(g.id != 1 && g.at >= 3200 && g.at < 8000);
	CHECK(plan(bots, -1, [] { return 0.0; }).empty() && plan({}, 1, [] { return 0.0; }).empty());
}

static void testParty() {
	using namespace party;
	const std::vector<Group> g = parse(Json::parse(R"({"cmd":"party","match":7,"groups":[{"team":0,"names":["@you","Zen"]},{"team":1,"names":["[GG] Atow.","Vatira"]},{"team":5,"names":["x"]}]})"));
	CHECK(g.size() == 2 && g[0].you && !g[0].people && g[1].names.size() == 2);
	std::vector<Player> p = {{"slipz", 0, false, true}, {"zen", 0, true, false}, {"GG Atow", 1, true, false}, {"Vatira", 1, true, false}, {"Rise", 1, true, false}};
	CHECK((assign(g, p) == std::vector<int>{0, 0, 1, 1, -1}));
	// the mate is not there: nobody is in a party with himself
	p[1].name = "somebody else";
	CHECK((assign(g, p) == std::vector<int>{-1, -1, 1, 1, -1}));
	// with friends: everybody who is a person on that team, never a bot of the same name on the other side
	const std::vector<Group> f = parse(Json::parse(R"({"groups":[{"team":0,"names":["@people"]}]})"));
	CHECK((assign(f, {{"a", 0, false, true}, {"b", 0, false, false}, {"c", 0, true, false}, {"d", 1, false, false}}) == std::vector<int>{0, 0, -1, -1}));
	CHECK(keyOf("Aztr\xc3\xb8 9") == "aztr\xc3\xb8" "9" && idOf(7, 0) != idOf(7, 1) && idOf(7, 0).size() == 32);
	CHECK(parse(Json::parse("{}")).empty() && assign({}, p) == std::vector<int>(5, -1));
}

static void testPostmatch() {
	using namespace postmatch;
	const Json j = Json::parse(R"({"move":"up","before":{"name":"Champion III","div":"IV","logo":"bh-a.png","color":"#a46bff"},"after":{"name":"Grand Champion I","div":"I","logo":"../x.png","color":"red"},"reward":{"level":{"name":"Champion"},"next":"Grand Champion","before":2,"after":3,"of":10}})");
	Progress p = parse(j);
	CHECK(p.on && p.move == Move::Up && p.before.color == 0xa46bff && p.before.logo == "bh-a.png" && p.after.logo.empty() && p.reward.on && !p.reward.reached);
	CHECK(!parse(Json::parse("{}")).on && !parse(Json()).on);
	// first the reward with its new win, then the rank; the old one before the new one
	View v = at(p, 1000);
	CHECK(v.reward == 1.f && v.fill > 0.f && v.fill < 1.f && v.rank == 0.f);
	v = at(p, 3100);
	CHECK(v.reward == 0.f && v.rank > 0.f && !v.after);
	const int64_t len = length(p);
	v = at(p, len + 10);
	CHECK(v.after && v.k == 1.f && v.rank == 1.f && v.flash == 0.f && len > 4000 && len < 6000);
	bool flashed = false, turned = false;
	for (int64_t t = 0; t < len; t += 16) {
		const View w = at(p, t);
		if (w.flash > .5f) flashed = true;
		CHECK(!(turned && !w.after));  // never back to the old rank
		turned = turned || w.after;
	}
	CHECK(flashed && turned);
	// nothing changed, a placement match: it stands at once
	p.move = Move::Same, p.reward.on = false;
	CHECK(at(p, 400).after && at(p, 400).k == 1.f);
	p.move = Move::DivDown;
	CHECK(!at(p, 100).after && at(p, 2000).after && at(p, 900).flash == 0.f);
	// a reward level reached: the new one stands after a moment
	p.reward.on = p.reward.reached = true, p.reward.up.name = "Grand Champion";
	CHECK(!at(p, 1000).levelUp && at(p, 1600).levelUp && at(p, 1600).flash > .5f);
	CHECK(overshoot(0.f) < .001f && overshoot(1.f) > .999f && overshoot(.6f) > 1.f);
	// "Free play" only with Rocket League's look after a ranked match
	gamemenu::Profile pr;
	pr.canSearch = true;
	auto has = [&] { bool f = false; for (const auto& i : gamemenu::items(gamemenu::Context::Post, pr, false, true)) f = f || i.action == gamemenu::Action::FreePlay; return f; };
	CHECK(!has());
	pr.report.rl = true;
	CHECK(has());
	pr.canSearch = false;
	CHECK(!has());
}

static void testMoves() {
	using namespace moves;
	Watch w;
	Look l;
	l.car = true, l.round = true, l.bz = 93.f;
	std::string got;
	int64_t t = 1000;
	auto go = [&](int64_t ms, bool practice = false) {
		l.now = t += ms;
		std::string s;
		for (const Move& m : w.look(l, practice)) s += (s.empty() ? "" : " ") + m.type;
		return s;
	};
	auto touch = [&] { w.touch(t + 1); };
	CHECK(go(0).empty() && go(30).empty());
	// high in the air: once a flight; the third touch of the same flight is an air dribble
	l.ground = false, l.cz = 700.f, l.gap = 150.f;
	go(30);
	touch();
	CHECK(go(30) == "aerial");
	go(200), touch();
	CHECK(go(30).empty());
	go(200), touch();
	CHECK(go(30) == "air-dribble");
	go(200), touch();
	CHECK(go(30).empty());
	// the flip is gone and comes back at the ball; far from it, or on the ground, it is no reset
	l.flip = false, go(100), go(100);
	l.flip = true;
	CHECK(go(30) == "flip-reset");
	l.flip = false, go(2000), l.gap = 900.f, l.flip = true;
	CHECK(go(30).empty());
	l.flip = false, go(100), l.ground = true, l.flip = true, l.cz = 17.f;
	CHECK(go(30).empty());
	// a touch on the floor that sends the ball off hard; one that only keeps it fast is none
	l.gap = 120.f, l.vx = 200.f, go(500), touch(), go(20), l.vx = 3100.f;
	CHECK(go(60) == "big-shot");
	go(400), touch(), go(20);
	CHECK(go(60).empty());
	l.vx = 0.f, go(500);
	// the post: at their goal and back; our own goal, the net and the wall are none
	l.vy = 2500.f, l.by = 4980.f, l.bx = 880.f, l.bz = 200.f, go(30);
	l.vy = -900.f;
	CHECK(go(30) == "post");
	go(2000), l.vy = 2500.f, l.bx = 0.f, l.bz = 640.f, go(30), l.vy = -600.f;
	CHECK(go(30) == "post");
	go(2000), l.vy = 2500.f, l.bx = 2600.f, l.bz = 300.f, go(30), l.vy = -900.f;
	CHECK(go(30).empty());
	go(2000), l.vy = -2500.f, l.by = -4980.f, l.bx = 880.f, l.bz = 200.f, go(30), l.vy = 900.f;
	CHECK(go(30).empty());
	l.vy = 0.f, l.by = 0.f, go(30);
	// blown up: once, and only while the ball is in play
	l.car = false;
	CHECK(go(30).empty() && go(200) == "demoed" && go(200).empty());
	l.car = true, go(30), l.round = false, go(30), l.car = false;
	CHECK(go(30).empty() && go(400).empty());
	l.car = true, l.round = true;
	CHECK(go(30) == "round");
	// free play: no rounds, nobody is blown up
	Watch f;
	Look p;
	p.round = true, p.car = true, p.now = 1;
	f.look(p, true);
	p.car = false, p.now = 1000, f.look(p, true), p.now = 2000;
	CHECK(f.look(p, true).empty());
	const Json e = event({"big-shot", 111.6f}, true);
	CHECK(e["type"].str() == "big-shot" && e["kph"].asInt() == 112 && e["practice"].asBool());
	CHECK(!event({"post", 0.f}, false).has("practice"));
}

static void testStreamPieces() {
	using namespace stream;
	const auto p = pieces("what a goal :KEKW: :e_1f525:  12:30 :a b: ::");
	CHECK(p.size() == 9);
	CHECK(!p[0].pic && p[3].pic && p[3].text == "KEKW" && p[4].pic && p[4].text == "e_1f525");
	CHECK(!p[5].pic && p[5].text == "12:30" && !p[6].pic && !p[7].pic && !p[8].pic);
	CHECK(!pieces(":../x:")[0].pic && !pieces(":a.b:")[0].pic);  // never a way out of the folder
	CHECK(pieces("").empty() && pieces("   ").empty());
	float w = 0, h = 0;
	const auto s = layout({40.f, 40.f, 40.f}, 30.f, 120.f, 5.f, 20.f, &w, &h);
	CHECK(s.size() == 3 && s[0].x == 30.f && s[1].x == 75.f && s[2].x == 0.f && s[2].y == 20.f && h == 40.f && w <= 120.f);
	const auto one = layout({500.f}, 30.f, 120.f, 5.f, 20.f, &w, &h);  // a word longer than the row stays in it
	CHECK(one[0].y == 0.f && h == 20.f);
	const Json g = caster::goalEvent(true, "A", "B", 100, false, 1, 0, false, true, 131);
	CHECK(g["assisterYou"].asBool() && g["kph"].asInt() == 131);
	CHECK(!caster::goalEvent(true, "A", "A", 100, false, 1, 0, true, true, 0).has("assisterYou"));
}

static void testItemShow() {
	using namespace itemshow;
	CHECK(what("goal") == What::Goal && what("trail") == What::Trail && what("wheels") == What::None && what("") == What::None);
	CHECK(!at(What::None, 500).boost && at(What::Goal, -5).round == 0);
	// each goes round after round
	for (What w : {What::Goal, What::Boost, What::Trail, What::Engine, What::Anthem}) {
		CHECK(roundMs(w) > 2000);
		CHECK(at(w, roundMs(w) - 1).round == 0 && at(w, roundMs(w)).round == 1);
		for (int t = 0; t < roundMs(w); t += 10) {
			const Now n = at(w, t);
			CHECK(n.dip >= 0.f && n.dip <= 1.f && n.throttle >= 0.f && n.throttle <= 1.f && n.bench >= 0.f && n.bench <= kBenchSpeed);
			CHECK(n.run == (w == What::Trail));
		}
	}
	CHECK(at(What::Boost, 1000).boost && !at(What::Boost, 3000).boost);
	CHECK(at(What::Engine, 1500).bench > 800.f && at(What::Engine, 5000).bench == 0.f && at(What::Engine, 1500).move.along == 0.f);
	// a trail: fast enough for it all the way, inside the arena (it starts at y -2700 and drives up the pitch), black while it goes back
	CHECK(at(What::Trail, 1000).move.speed > 2200.f && at(What::Trail, 1000).dip == 0.f);
	CHECK(at(What::Trail, 0).dip == 1.f && at(What::Trail, roundMs(What::Trail) - 1).dip == 1.f);
	CHECK(kRunFrom > -2300.f && kRunFrom + kRunSpeed * kRunMs / 1000.f < 6500.f);
}

int main(int argc, char** argv) {
	if (argc > 1 && std::string(argv[1]) == "--print-codes") {
		std::printf("%s\n%s\n", encodeLoadout(sampleSame()).c_str(), encodeLoadout(sampleTeams()).c_str());
		return 0;
	}
	if (argc > 1 && std::string(argv[1]) == "--exit-while-watching") {
		// (no error report of Windows' for a test that fails)
		_set_abort_behavior(0, _WRITE_ABORT_MSG | _CALL_REPORTFAULT);
		freeze::start(std::filesystem::temp_directory_path(), nullptr, 12000);
		return 0;  // as Rocket League closes: nobody stops the watcher
	}
	// the watcher still runs as the program ends: that must not end it with an error (it did, each time Rocket League closed)
	CHECK(_spawnl(_P_WAIT, _pgmptr, "rlcc_selftest", "--exit-while-watching", nullptr) == 0);
	testCode();
	testMech();
	testJson();
	testPreset();
	testDecalBodies();
	testProtocol();
	testMenuKeys();
	testCatalog();
	testStage();
	testForfeit();
	testKickoff();
	testNotices();
	testBoard();
	testStream();
	testPanels();
	testMatchLength();
	testCrowd();
	testRumble();
	testOvertime();
	testBotNames();
	testOwnName();
	testPhotos();
	testWraps();
	testMovingDecals();
	{
		for (auto code : {"int","rus","deu","fra","esn","ita","ptb","pol","jpn","kor","trk"})
			CHECK(quickWords(code).size() == 25);
		CHECK(quickWords("int")[6] == "Thanks!");
		rlcc::QuickChat q;
		q.slots[6] = 6;
		q.teams[0] = true;
		CHECK(q.press(0, 0).id == -1);
		CHECK(q.press(1, 3000).id == -1);
		CHECK(q.press(2, 3100).id == 6);
		q.press(0, 3200);
		CHECK(q.press(2, 3300).team);
		q.press(1, 3400);
		CHECK(!q.press(1, 3500).blocked);
		q.press(1, 3600);
		CHECK(q.press(1, 3700).warn);
		q.press(1, 6600);
		CHECK(q.press(1, 6699).blocked);
		q.post = true;
		q.press(0, 6700);
		auto gg = q.press(0, 6800);
		CHECK(gg.id == 16 && !gg.blocked && !gg.team);
	}
	{  // when a match's quick chat settings go, and when they wait for their match
		rlcc::QuickChat q;
		CHECK(!q.keepAfterLeaving());  // none
		q.token = "a";
		q.kickedOff();
		q.kickedOff();                 // after a goal
		CHECK(!q.keepAfterLeaving());  // the match left was theirs
		q = {};
		q.token = "b";                 // "search again": sent on the last match's end screen
		q.press(1, 1000);
		CHECK(q.keepAfterLeaving() && q.group == -1 && q.token == "b");
		q.kickedOff();
		CHECK(!q.keepAfterLeaving());
		q = {};
		q.token = "c";                 // a series: the same token again after its first game
		q.repeated();                  // twice before the kickoff changes nothing
		q.kickedOff();
		q.post = true;
		q.repeated();
		CHECK(q.keepAfterLeaving() && !q.post);
		q.kickedOff();
		CHECK(!q.keepAfterLeaving());
		q = {};
		q.token = "d";                 // the next game came without the menu in between
		q.kickedOff();
		q.post = true;
		q.repeated();
		q.kickedOff();
		CHECK(!q.post && !q.keepAfterLeaving());
	}
	testBinds();
	testOwner();
	testCoop();
	testReport();
	testNextMatch();
	testPerf();
	testKeys();
	testCaster();
	testUObj();
	testGameMenu();
	testTitleFx();
	testItemShow();
	testMoves();
	testLeave();
	testParty();
	testPostmatch();
	testStreamPieces();
	testAnthem();
	testStill();
	{  // the scene behind the menu: the car stands, drives off or drives in, and never slides
		using namespace scene;
		Pose a, side = a, b;
		side.yaw -= 40, side.front += 40;  // the camera goes around the same car
		b.x = 0, b.y = 1500;
		CHECK(sameSpot(a, side) && !sameSpot(a, b));
		Director d;
		d.start(a);
		CHECK(d.at(1000).move.along == 0 && d.at(1000).dip == 0);
		d.shot(side, 1000, 1000, false);
		auto f = d.at(1500);
		CHECK(!f.cut && f.dip == 0 && f.move.along == 0 && f.pose.yaw < a.yaw && f.pose.yaw > side.yaw);
		// another place: not one step of the way between them, and only seen in the dark
		d.shot(b, 3000, 1000, false);
		bool cut = false, between = false;
		for (int t = 3000; t < 3700; t += 7) {
			f = d.at(t);
			if (f.cut) {
				cut = true;
				CHECK(f.dip > .9f);
			}
			between = between || !(f.pose.y == a.y || f.pose.y == b.y) || f.move.along != 0;
		}
		CHECK(cut && !between && f.dip == 0 && f.pose.y == b.y);
		// Play: off with the boost, in at the next place, there without a jump
		d.go(5000);
		d.shot(a, 5010, 1000, false);
		float along = 0;
		bool jump = false, boost = false;
		cut = false;
		for (int t = 5000; t < 7300; t += 8) {
			f = d.at(t);
			if (f.cut) {
				cut = true, along = f.move.along;
				CHECK(along < -400 && f.dip > .9f);
			}
			jump = jump || f.move.along < along - .01f || f.move.along - along > 30;
			boost = boost || f.move.boost;
			along = f.move.along;
		}
		CHECK(cut && boost && !jump && f.move.along == 0 && f.move.speed == 0 && !f.move.boost && f.dip == 0 && f.pose.y == a.y);
		// off and nothing follows: it comes back on its own
		d.go(9000);
		CHECK(d.at(9500).move.along > 100 && d.at(10500).move.along > 900 && d.at(10500).dip == 0);
		for (int t = 10500; t < 16000; t += 50) f = d.at(t);
		CHECK(f.move.along == 0 && f.dip == 0 && f.pose.y == a.y);
		// a second wish in the dark counts, the first is forgotten
		d.shot(b, 20000, 1000, true);
		d.shot(side, 20050, 1000, false);
		for (int t = 20050; t < 21000; t += 10) f = d.at(t);
		CHECK(f.pose.y == side.y && f.move.along == 0);
		Pose wall;
		wall.x = 0, wall.y = -4200, wall.yaw = 0, wall.front = 0;  // nose to the middle, its back to the goal
		CHECK(runUp(wall) > 300 && runUp(wall) < 500 && runUp(a) <= 1000);
	}
	{  // the hub inside Rocket League: a picture part that does not fit its page is never taken
		ingame::FrameHead f{ingame::kMagic, 0, 0, 1920, 1080, 1920, 1080, 1, 0.0};
		CHECK(sizeof f == 40 && ingame::validHead(f));
		auto bad = [&](auto change) {
			ingame::FrameHead g = f;
			change(g);
			return !ingame::validHead(g);
		};
		CHECK(bad([](auto& g) { g.magic = 1; }));
		CHECK(bad([](auto& g) { g.x = 1; }));
		CHECK(bad([](auto& g) { g.h = 0; }));
		CHECK(bad([](auto& g) { g.w = g.pageW = 5000; }));
		CHECK(bad([](auto& g) { g.w = 10, g.x = 0xFFFFFFFFu; }));
		f.magic = ingame::kTexture;
		CHECK(ingame::validHead(f));
	}
	{
		auto b = parseMenuBinds("bind F2 \"togglemenu settings\"\n  bind F6 \"togglemenu console2; \"\r\nbind W \"togglemenu x\"\nbind F3 \"say hi\"\nbind F13 \"togglemenu y\"\n");
		CHECK(b.size() == 2 && b[0].vk == 0x71 && b[0].command == "togglemenu settings" && b[1].vk == 0x75 && b[1].command == "togglemenu console2");
		CHECK(parseMenuBinds("").size() == 2);  // no file: BakkesMod's defaults
	}
	{
		// your picture on the scoreboard: only in the white frame of your row, never on a white banner
		const int w = 260, h = 864;
		std::vector<uint32_t> px;
		auto fill = [&](int x0, int y0, int x1, int y1, uint32_t col) {
			for (int y = y0; y < y1; ++y)
				for (int x = x0; x < x1; ++x) px[y * w + x] = col;
		};
		auto find = [&] { return findPortrait(px.data(), w, h, 34, 63); };
		px.assign(w * h, 0xFF101010);
		CHECK(find().side == 0);
		fill(200, 0, 246, 44, 0xFFEEEAE6);  // the goal banner's white part at the top
		CHECK(find().side == 0);
		fill(83, 495, 128, 540, 0xFFF07030);  // the opponent's row: an orange frame
		CHECK(find().side == 0);
		fill(83, 373, 128, 418, 0xFFFFFFFF);  // your row
		fill(86, 376, 125, 415, 0xFF102080);
		const PortraitBox b = find();
		CHECK(b.side >= 38 && b.side <= 42 && b.x >= 83 && b.x <= 87 && b.y == 375);
		fill(b.x, b.y, b.x + b.side, b.y + b.side, 0xFF806040);  // the picture is drawn: the frame is still found there
		CHECK(find().x == b.x && find().y == b.y);
	}
	testDepth();
	testDepthFlat();
	testDecalLeavesNothing();
	testHudMoment();
	{
		// a goal explosion behind the menu: begins when the goal is seen, again and again, another one at once, over without a word
		using goalfx::Look;
		using Do = goalfx::Look::Do;
		CHECK(goalfx::sees({0, 1000, 200}, {0, 1, 0}, {0, 5200, 200}) && !goalfx::sees({0, 1000, 200}, {1, 0, 0}, {0, 5200, 200}) && !goalfx::sees({0, 1000, 200}, {0, -1, 0}, {0, 5200, 200}));
		Look l;
		CHECK(!l.on() && l.tick(5, true, true, true) == Do::Nothing);
		l.order("rk-3-0", 1000);
		CHECK(l.tick(1000, true, true, false) == Do::Nothing && l.tick(1500, true, true, true) == Do::Nothing);  // the camera is on its way, then just there
		CHECK(l.tick(1720, true, false, true) == Do::Nothing && l.tick(1730, true, true, true) == Do::Start);      // its shaders are made
		CHECK(l.tick(1740, true, true, true) == Do::Nothing);
		const int64_t round = static_cast<int64_t>(goalfx::kEnd * 1000) + Look::kRest;
		l.order("rk-3-0", 5000);  // said again: it goes on as it is
		CHECK(l.tick(1730 + round - 1, true, true, true) == Do::Nothing && l.tick(1730 + round, true, true, true) == Do::Start);
		l.order("rk-3-1", 7500);  // the next rank: now, not after the round
		CHECK(l.tick(7500, true, true, true) == Do::Nothing && l.tick(7700, true, true, true) == Do::Start && l.kind() == "rk-3-1");
		CHECK(l.tick(7500 + Look::kKeep + 1, true, true, true) == Do::End && !l.on());  // the page went away without a word
		l.order("rk-3-1", 30000);
		CHECK(l.tick(30010, false, true, true) == Do::End && !l.on());  // the menu is gone
		l.order("rk-3-1", 40000), l.order("", 40100);
		CHECK(!l.on());
		l.order("boosthub", 50000, true);  // the button: one round
		CHECK(l.tick(50000, true, true, true) == Do::Nothing && l.tick(50300, true, true, true) == Do::Start);
		CHECK(l.tick(50300 + round - Look::kRest - 1, true, true, true) == Do::Nothing && l.tick(50300 + round - Look::kRest, true, true, true) == Do::End);
	}
	{  // two hooks on one function: only who is not called any more goes in anew
		const int ours = 0, other = 0;
		CHECK(!hook::needed(&ours, &ours, true, false, false) && hook::needed(&other, &ours, false, false, false));
		CHECK(!hook::needed(&other, &ours, true, true, false) && hook::needed(&other, &ours, true, false, false));
		CHECK(hook::needed(&other, &ours, true, true, true));  // Windows' own is back, in the middle of a picture
	}
	{
		// the game stands still: which part of ours it was in, and a picture of its threads
		namespace fz = rlcc::freeze;
		CHECK(fz::text(14.2, nullptr, "", nullptr, 0) == "Rocket League has stood still for 14 s: the game in its own code, drawing in its own code, our lock free");
		CHECK(fz::text(12, "a command", "board", "our drawing", 1) == "Rocket League has stood still for 12 s: the game in a command, last command board, drawing in our drawing, our lock held");
		const auto dir = std::filesystem::temp_directory_path() / ("rlcc-freeze-" + std::to_string(std::rand()));
		std::filesystem::create_directories(dir);
		std::recursive_mutex mx;
		auto read = [&] { return rlcc::readText(dir / L"freeze.txt").value_or(""); };
		auto wait = [&](const char* what) {
			for (int i = 0; i < 100 && read().find(what) == std::string::npos; i++) std::this_thread::sleep_for(std::chrono::milliseconds(50));
			return read().find(what) != std::string::npos;
		};
		fz::start(dir, &mx, 240);
		std::this_thread::sleep_for(std::chrono::milliseconds(500));
		CHECK(read().empty());  // no tick yet: the game is not there, nothing stands still
		fz::tick();
		{
			fz::Step a(fz::Game, "tick");
			fz::Step b(fz::Game, "a command", "board");
			std::lock_guard<std::recursive_mutex> lk(mx);
			CHECK(wait("the game in a command, last command board, drawing in its own code, our lock held"));
		}
		CHECK(fz::g_place[fz::Game].part.load() == nullptr);
		fz::tick();
		CHECK(wait("it went on after"));
		fz::stop();
		std::error_code ec;
		CHECK(std::filesystem::file_size(dir / L"freeze.dmp", ec) > 10000);
		// the game closes: its drawing thread has ended, and only then is it no freeze (issue 228)
		CHECK(fz::closing(12.3, true) == "Rocket League is closing: its drawing has ended, the last tick was 12 s ago");
		CHECK(fz::closing(13, false) == "Rocket League is closing: its window is gone, the last tick was 13 s ago");
		std::filesystem::remove(dir / L"freeze.dmp", ec);
		std::filesystem::remove(dir / L"freeze.txt", ec);
		std::atomic<bool> draws{true};
		std::thread drawing([&] {
			{ fz::Step d(fz::Draw, "our drawing"); }
			while (draws) std::this_thread::sleep_for(std::chrono::milliseconds(5));
		});
		fz::start(dir, &mx, 240);
		fz::tick();
		CHECK(wait("has stood still"));  // still there: a freeze, as before
		fz::tick();
		CHECK(wait("it went on after"));
		std::filesystem::remove(dir / L"freeze.dmp", ec);
		draws = false;
		drawing.join();
		fz::tick();
		CHECK(wait("Rocket League is closing"));
		fz::stop();
		CHECK(read().find("stood still") == std::string::npos);
		CHECK(!std::filesystem::exists(dir / L"freeze.dmp", ec));
		CHECK(std::filesystem::file_size(dir / L"closing.dmp", ec) > 10000);
		fz::g_place[fz::Draw].thread = 0;
		// our drawing never ran (no menu, nothing of ours on the screen): the window tells. Far beside the screen, never in front
		HWND win = CreateWindowExW(WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE, L"STATIC", L"", WS_POPUP, -30000, -30000, 640, 400, nullptr, nullptr, GetModuleHandleW(nullptr), nullptr);
		CHECK(win != nullptr);
		ShowWindow(win, SW_SHOWNOACTIVATE);
		std::filesystem::remove(dir / L"freeze.txt", ec);
		std::filesystem::remove(dir / L"closing.dmp", ec);
		fz::start(dir, &mx, 240);
		for (int i = 0; i < 6; i++) fz::tick(), std::this_thread::sleep_for(std::chrono::milliseconds(30));
		CHECK(wait("has stood still"));  // it hangs: the window is still there
		CHECK(read().find("is closing") == std::string::npos);
		fz::tick();
		CHECK(wait("it went on after"));
		std::filesystem::remove(dir / L"freeze.dmp", ec);
		DestroyWindow(win);
		CHECK(wait("its window is gone"));
		fz::stop();
		CHECK(read().find("stood still") == std::string::npos);
		CHECK(!std::filesystem::exists(dir / L"freeze.dmp", ec));
		CHECK(std::filesystem::file_size(dir / L"closing.dmp", ec) > 10000);
		std::filesystem::remove_all(dir, ec);
	}
	std::printf("rlcc_selftest: %d passed, %d failed\n", passed, failed);
	return failed ? 1 : 0;
}
