// Mechanics training: half flip, speed flip kickoff, fast aerial, wall aerial and flip reset, step by step, in free play.
//
// This is all of it that needs no game: the lessons, the perfect driver (demo, and the hand that helps in the step by
// step mode), what the player did and what was wrong with it, the coach who makes it faster, the menu. The game's side
// (mech_game.cpp) hands in every step of the physics and does what comes back; mech_draw.cpp draws it.
//
// The numbers (when to cancel, how far to the side) come from RocketSim, the physics of Rocket League rebuilt:
// scripts/mechanics/ searches the best runs and measures what every mistake costs. The same scripts drive this code
// through tools/mech_sim.cpp, so demo and judge are tried on thousands of runs without the game.
#pragma once

#include <cstdint>
#include <map>
#include <string>
#include <vector>

#include "json.h"

namespace rlcc {
namespace mech {

struct V3 {
	float x = 0.f, y = 0.f, z = 0.f;
};
inline float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
inline V3 cross(V3 a, V3 b) { return {a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x}; }

/** the controls of one step, as Rocket League has them: pitch 1 = stick back, yaw and roll 1 = right */
struct In {
	float throttle = 0.f, steer = 0.f, pitch = 0.f, yaw = 0.f, roll = 0.f;
	bool jump = false, boost = false, slide = false;
};

/** the car before a step of the physics */
struct Look {
	float dt = 1.f / 120.f;
	V3 pos, vel, w;   // w: turn in rad/s
	V3 f, r, u;       // forward, right, up
	int wheels = 4;   // on the ground (or a wall)
	int touch = 4;    // on anything, also on the ball: three of them give the flip back
	V3 ball, ballVel;
	bool hit = false;  // the ball was touched
};

enum class Move { Half, Speed, Aerial, Wall, Reset };
constexpr int kMoves = 5, kPerMove = 4;  // every move has four lessons
/** Second: the second jump, stick in the middle; Turn: roll in the air; Fly: boost to the ball; Touch: wheels on the ball; Shot: the flip it gave;
    Push: the ball up the wall; Brake: a moment off the throttle, so that the ball gets away */
enum Step { Go = 0, Jump, Flip, Cancel, Roll, Land, Ball, Second, Turn, Fly, Touch, Shot, Push, Brake, kSteps };
/** how far a lesson goes */
enum class Goal { Cancel, Land, Speed, Ball, Second, Height, Upright, Nose, Touch, Carry };
/** where it starts. Carry: behind a ball that rolls to the side wall; Follow: just off the wall, the ball flies to the goal; Under: on the roof, just below it */
enum class Place { Reverse, ReverseBall, Straight, Diagonal, AnyKickoff, Runway, AnyRunway, Side, AnySide, Carry, Follow, Under };
enum class Mode { Coach, Steps, Slow, Moves, Full };
constexpr int kModes = 5;

struct Lesson {
	const char* id;
	Move move;
	Goal goal;
	Place place;
	const char *de, *en;      // its name
	const char *deSub, *enSub;  // what it is about, one line
	float par;                // a very good time at full speed, seconds (0: no clock)
};
constexpr int kLessons = kMoves * kPerMove;
const Lesson& lesson(int i);
/** -1: there is none with this id */
int lessonById(const std::string& id);
/** the steps a lesson asks for, in their order */
const std::vector<Step>& stepsOf(const Lesson& l);
bool asks(const Lesson& l, Step s);
std::string moveName(Move m, bool de);

/** the ball: lies out of the way, is played as it lies, hangs until it is hit, has a speed from the go on */
enum class BallIs { Away, Plays, Hangs, Flies };

/** a place to start from */
struct Spot {
	V3 pos;
	float yaw = 0.f;    // degrees
	float speed = 0.f;  // along the nose (minus: backwards)
	bool air = false;   // it begins in the air: then `vel` counts, and how the car lies: nose `f`, roof `u`
	V3 vel, f{1, 0, 0}, u{0, 0, 1};
	V3 ball, ballVel;
	BallIs ballIs = BallIs::Away;
	V3 beside, besideAir;  // up the side wall: where the perfect run's car is, seen from the player's, on the wall and in the air (0: to the right of it)
	float boost = 100.f;
	int side = 0;       // the flip's side is given (-1 left, 1 right)
	int track = 0;      // which recorded run fits (ghost)
};
/** `n`: which one of five (the places with Any), `side`: the player's side for the rest */
Spot spotFor(const Lesson& l, int side, int n);

enum class Grade : uint8_t { None, Good, Ok, Bad };
enum class Fault {
	None,
	NoBoost,      // speed flip without boost
	NoJump,
	JumpLate,
	NoFlip,       // jumped, and no second jump
	DoubleJump,   // the stick was in the middle
	FlipLate,
	FlipCrooked,  // half flip: not straight back
	FlipStraight, // speed flip: nearly a front flip
	FlipSide,     // speed flip: nearly a side flip
	NoCancel,
	CancelEarly,
	CancelLate,
	LetGo,        // the cancel was not held
	NoRoll,
	RollLate,
	RollWrong,    // to the other side than the flip
	Roof,
	Crooked,      // landed across the way
	TooSlow,
	MissedBall,
	JumpShort,    // fast aerial: the first jump was only tapped
	NoSecond,     // no second jump
	SecondLate,
	Backflip,     // the stick was still held at the second jump
	FlatNose,     // the nose did not come up
	BoostLate,
	TooLow,
	JumpLow,      // wall: jumped before the car was up there
	JumpHigh,
	NoTurn,       // did not come round in the air
	TurnLate,
	TurnWrong,
	NoseOff,      // boosted, but not to the ball
	NoPush,       // the setup: the ball was not taken up the wall
	PushHard,
	PushSoft,
	TooClose,     // jumped with the ball right in front: no room to turn
	TooFar,
	WideShot,     // the flip hit the ball, and not to the goal
	BodyTouch,    // flip reset: the ball was touched, and not with the wheels
	NoReset,      // it was not touched at all
	FlipEarly,    // the flip came before the wheels were on the ball, or with them still on it
	NoShot,
	ShotLate,
	ShotCrooked,
	kFaults
};
/** what the card says after a miss: { what it was, what to do } */
struct Words {
	std::string title, tip;
};
Words faultWords(Fault f, Move m, int side, bool de);

/** what happened in a run; times in seconds since the go, -1: not (yet) */
struct Marks {
	float jump = -1.f, flip = -1.f, cancel = -1.f, roll = -1.f, land = -1.f, end = -1.f;
	float angle = 0.f;      // of the flip: 0 forward, 90 right, 180 back
	float cancelHeld = 0.f; // share of the time the cancel was held
	float off = 0.f;        // degrees the car stood across after landing
	float top = 0.f;        // the fastest it was
	float second = -1.f, turn = -1.f, fly = -1.f, touch = -1.f, shot = -1.f, push = -1.f, brake = -1.f;
	float hold = 0.f;       // fast aerial: how long the first jump was held
	float nose = 0.f;       // degrees the nose was up a quarter of a second after the second jump
	float high = 0.f;       // the highest it was
};
/** where a mark should be, seconds after the one before it */
struct Window {
	float from, to;      // good
	float okFrom, okTo;  // passes
};
Window windowOf(Move m, Step s);

struct Verdict {
	bool over = false, clean = false;
	Fault fault = Fault::None;
	Step where = Go;      // the step the fault belongs to
	Grade grade[kSteps] = {};
	float time = 0.f;     // the run's own clock (0: none)
	bool goal = false;    // the ball flies into the goal
	float was = -1.f;     // the value of the faulty step (seconds or degrees), for the ruler on the card; -1: none
};

/** what the player has to do now (the prompt and the rings on the stick) */
struct Want {
	Step step = Go;
	bool stick = false;      // the stick has a place
	float x = 0.f, y = 0.f;  // it: right, forward (as the thumb moves it)
	bool jump = false, roll = false, throttle = false, back = false, boost = false;
	int rollSide = 0;        // 0: either
	bool keeps = false;      // the jump is held, not tapped
	bool middle = false;     // the stick has to be let go
};
Want wantOf(const Lesson& l, Step s, int side);
/** does the input do it? `pressed`: jump went down just now */
bool doesIt(const Want& w, const In& in, bool pressed);
Words promptWords(const Lesson& l, Step s, int side, bool de);

/** what the way to the ball in the air is made of (found in RocketSim: scripts/mechanics/reset.py) */
struct Tune {
	float aim = 400.f;      // the nose points this far beside the goal's middle: the ball already flies that way
	float off = 15.f, under = 90.f;  // where the car is when the wheels touch: behind and below the ball
	float closer = 365.f;   // how fast it comes up to it
	float flat = 1.f, rest = .8f, soon = 200.f;
	float lo = 45.f, hi = 110.f, reach = 180.f, up = 0.f;  // the flip: the ball is this far before the nose, and no further away
	int wait = 20, brake = 18, room = 18, jump = 16;  // steps: from the touch to the flip at the earliest; the brake; from the ball leaving to the jump; how long that is held
	float start = -1700.f;  // where the ball begins, along the pitch
	float pull = 1500.f;     // how hard a ball that is helped along is pushed at most (uu/s2; gravity is 650)
	float pop = 118.f, lead = 70.f;  // where a ball that is helped along waits for the flip: this far over the wheels' side of the car, and before its middle
	float carry[3] = {370.f, 880.f, 1160.f};  // the ball off the wall after a good setup: away from it, along it, up
};
Tune& tune();
/** does the ball go in, if nobody touches it? *x: how far beside the middle it passes the line (9999: never gets there) */
bool intoGoal(V3 pos, V3 vel, float* x);
/** the ball's speed after a good setup on this side: along the wall, off it, up, and so to the goal */
V3 goodCarry(int side);
/** a shot like this one, but into the goal */
V3 goodShot(V3 ball, V3 vel);
/** was the ball just taken up the wall? */
bool carried(const Look& now);

/**
 * From the wall to the wheels on a flying ball, and the flip: one burn of boost, then flown without, on the roof and with
 * the nose to the goal. It knows what has to be done from any place, so it drives the demo and helps the player.
 */
class Pilot {
public:
	/** `air`: how long the car is off the wall already; `met`: the ball comes to meet it, so it keeps to its first plan; `hand`: a player flies, later and less exactly */
	void begin(float air = 0.f, bool met = false, bool hand = false) { *this = Pilot{}, air_ = air, met_ = met, hand_ = hand; }
	/** until the wheels are on the ball */
	In fly(const Look& now);
	/** then; `flip`: it is the moment */
	In ride(const Look& now, bool* flip);
	bool coasts() const { return coast_; }
	/** did the car really boost in this step? (the player's hand may be slower) */
	void boosted(bool on) { boosted_ = on; }
	/** seconds to the ball, and how long it still boosts */
	float left() const { return left_; }
	float burn() const { return burn_; }
	V3 meet() const { return meet_; }
	V3 nose() const { return nose_; }
	/** where the boost pushes */
	V3 to() const { return to_; }

private:
	void plan(const Look& now, float least);
	bool have_ = false, coast_ = false, met_ = false, hand_ = false, boosted_ = false;
	int n_ = 0, rides_ = 0;
	float left_ = 0.f, burn_ = 0.f, air_ = 0.f;
	V3 to_{0, 0, 1}, nose_{0, 1, 0}, meet_;
};

/** the ball's speed a moment later, when it comes to meet a car that flies like this (help: 0 not at all, 1 as far as it can) */
V3 goodFlight(const Look& now, const Pilot& way, float help);

/** the hand that always does it right */
class Driver {
public:
	void begin(const Lesson& l, const Spot& s, int side);
	/** the input for this step; `hold`: the run stands still, nothing goes on */
	In next(const Look& now);
	Step at() const { return at_; }
	/** the next call of next() begins a new step */
	bool fresh() const { return n_ == 0; }
	/** the jump has to be held now (fast aerial) */
	bool holds() const;
	int side() const { return side_; }
	void side(int s) { side_ = s; }
	const Pilot& pilot() const { return pilot_; }

private:
	void go(Step s) { at_ = s, n_ = 0; }
	In fly(const Look& now);
	Move move_ = Move::Half;
	Goal goal_ = Goal::Land;
	Place place_ = Place::Reverse;
	V3 way_{1, 0, 0};
	bool ball_ = false;
	int side_ = 1, run_ = 20;
	Step at_ = Go;
	int n_ = 0, air_ = 0, down_ = 0;
	Pilot pilot_;
};

/** watches a run and says what it was */
class Judge {
public:
	void begin(const Lesson& l, const Spot& s, int side);
	/** before each step of the physics, with the input that goes into it */
	void step(const Look& now, const In& in);
	/** stopped from outside (the player asked for a new one) */
	const Verdict& verdict() const { return v_; }
	const Marks& marks() const { return m_; }
	/** the flip has just hit the ball */
	bool struck() const { return m_.shot >= 0.f && hitFor_ > 0.f; }
	Step at() const { return at_; }
	float t() const { return t_; }
	int side() const { return side_; }

private:
	void miss(Fault f, Step s, float was = -1.f);
	void aerial(const Look& now, const In& in, bool press);
	void wall(const Look& now, const In& in, bool press);
	void reset(const Look& now, const In& in, bool press);
	bool wallJump(const Look& now, bool press);
	bool carry(const Look& now, const In& in, bool press);
	bool toBall(const Look& now, float since);
	Pilot pilot_;
	void grade(Step s, Grade g) { v_.grade[s] = g; }
	void finish();
	Lesson l_{};
	V3 way_{1, 0, 0}, ball0_{};
	int side_ = 1;
	Marks m_;
	Verdict v_;
	Step at_ = Go;
	float t_ = 0.f, held_ = 0.f, boosted_ = 0.f, down_ = 0.f, flat_ = 0.f, tail_ = 0.f, near_ = 1e9f, aimed_ = 0.f, wrong_ = 0.f, hitFor_ = 0.f;
	V3 dir_{1, 0, 0}, flew_{};
	bool was_ = false;    // jump was down
	bool ended_ = false;  // what counts is over, the run goes on for a moment
	bool weighed_ = false;  // the setup's push has been looked at
};

/** how far the player is with a lesson */
struct Progress {
	int stage = 0;    // the coach: 0 step by step, 1 slow, 2 faster, 3 full speed, 4 done
	int won = 0;      // clean ones in this stage
	int lost = 0;     // misses in a row
	int tries = 0, clean = 0, row = 0, bestRow = 0;
	float best = 0.f;  // seconds at full speed (0: none)
};
constexpr int kStages = 4;
/** clean runs a stage needs */
int needed(int stage);
float stagePace(int stage);

struct Settings {
	Mode mode = Mode::Coach;
	int slow = 35;        // percent, for Steps, Slow and Moves
	int side = 1;
	int wait = 1;         // after a run: 0 at once, 1 a moment, 2 longer, 3 by button
	bool ghost = true;
	bool inputs = true;   // the stick and the lean, bottom left
	Json json() const;
	void read(const Json& j);
};

enum class Key { Menu, Restart, Demo, Tempo, Up, Down, Left, Right, Ok, Back, TabLeft, TabRight, kKeys };
enum class Phase { Off, Ready, Run, Result };

/** the whole training: the game's side calls frame() for each picture and step() for each step of the physics */
class Trainer {
public:
	void start(int lesson, int64_t now);
	void stop() { phase_ = Phase::Off, menu_ = false, demo_ = false; }
	bool on() const { return phase_ != Phase::Off; }
	void pick(int lesson, int64_t now);
	/** for the tools: another place and speed for the ball of this run */
	void moveBall(V3 to, V3 vel) { spot_.ball = to, spot_.ballVel = vel, judge_.begin(current(), spot_, settings.side); }

	/** each picture: real time. `mine`: what the player holds (also while the game stands still) */
	void frame(int64_t now, const In& mine);
	/** each step of the physics: the controls that go into the car. `mine`: the player's */
	In step(const Look& now, const In& mine);
	/** the car belongs on its spot, held still, until the run begins */
	bool held() const { return phase_ == Phase::Ready; }
	/** a new place has to be taken (once) */
	bool takePlace() {
		const bool p = place_;
		place_ = false;
		return p;
	}
	const Spot& spot() const { return spot_; }
	/** the ball is kept where the spot has it */
	bool ballHeld(bool hit) const;
	/** how much of the flying the coach takes over, 0 to 1: less with every stage, nothing at full speed */
	float help() const;
	const Pilot& pilot() const { return pilot_; }
	/** it is let go with this speed (once) */
	bool takeThrow(V3* vel) {
		const bool t = throw_;
		throw_ = false;
		*vel = thrown_;
		return t;
	}
	/** how fast the game runs: 0 stands still */
	float pace() const;

	/** a button; false: not ours now, the game gets it */
	bool key(Key k, int64_t now);

	// what the drawing needs
	Phase phase() const { return phase_; }
	bool menu() const { return menu_; }
	bool demo() const { return demo_; }
	bool waits() const { return phase_ == Phase::Run && frozen_; }
	int index() const { return lesson_; }
	const Lesson& current() const { return lesson(lesson_); }
	const Judge& judge() const { return judge_; }
	const Driver& driver() const { return driver_; }
	Mode mode() const { return settings.mode; }
	bool guided() const;
	int side() const;
	Step now() const;
	Want want() const;
	int64_t since() const { return at_; }  // the phase began
	float runTime() const { return run_; } // the run's seconds
	int sameFault() const { return same_; }
	/** the last run of the player's own in this lesson: it stays on the screen while the next one is driven */
	struct Last {
		bool any = false;
		Verdict v;
		int side = 1;
		int64_t at = 0;
	};
	const Last& last() const { return lastRun_; }
	bool stageUp() const { return up_; }
	bool stageDown() const { return downed_; }
	bool lessonDone() const { return done_; }
	int tried() const { return tried_; }
	int cleaned() const { return cleaned_; }
	Progress& progress(int i) { return progress_[i]; }
	const Progress& progress(int i) const { return progress_[i]; }
	int tab() const { return tab_; }
	int row() const { return row_; }          // in the lessons: 0 to 3, 4 is the end
	int shelf() const { return shelf_; }      // the move the menu shows
	bool leaving() {
		const bool l = leave_;
		leave_ = false;
		return l;
	}
	/** the last run, told once (for the hub); false: none */
	bool takeResult(Json* out);

	Settings settings;
	Json json() const;
	void read(const Json& j);

private:
	void ready(int64_t now);
	void result(int64_t now);
	void count(int64_t now);
	bool menuKey(Key k, int64_t now);
	void menuStick(const In& in, int64_t now);
	bool goes(const In& in) const;
	bool eitherSide() const;

	Phase phase_ = Phase::Off;
	int lesson_ = 0;
	Spot spot_;
	Judge judge_;
	Driver driver_;
	Progress progress_[kLessons];
	int64_t at_ = 0;
	bool place_ = false, demo_ = false, demoNext_ = false, frozen_ = false, menu_ = false, leave_ = false;
	bool jumpWas_ = false, pressed_ = false;
	bool up_ = false, downed_ = false, done_ = false, told_ = true;
	bool throw_ = false, thrownYet_ = false, hints_ = false, calmed_ = false;
	V3 thrown_;
	float hintX_ = 0.f, hintY_ = 0.f;
	bool hintBoost_ = false;
	Pilot pilot_;
	In assist(const Look& now, const In& mine);
	int shelf_ = 0;
	int tab_ = 0, row_ = 0, tried_ = 0, cleaned_ = 0, same_ = 0, kick_ = 0;
	int stick_ = 0;
	int64_t stickAt_ = 0;
	Fault last_ = Fault::None;
	Last lastRun_;
	float run_ = 0.f, boost_ = 100.f;
	unsigned pads_ = 0;
	uint32_t dice_ = 12345;

public:
	float boostLeft() const { return boost_; }
};

/** rows of the menu's settings */
enum class Option { Mode, Slow, Side, Wait, Ghost, Inputs, kOptions };
std::string modeName(Mode m, bool de);
std::string optionName(Option o, bool de);
std::string optionValue(const Settings& s, Option o, bool de);
/** the line under a choice */
std::string optionHint(const Settings& s, Option o, bool de);
void optionTurn(Settings& s, Option o, int by);

/** a recorded perfect run, in the frame of its start (forward, right, up) */
struct Frame {
	V3 pos, f, u;
	In in;
};
/** false: after its end (the last picture is given). `side` -1 mirrors it */
bool ghostAt(int track, float t, int side, Frame* out);
/** when it jumps the first time, in seconds */
float ghostJumps(int track);

}  // namespace mech
}  // namespace rlcc
