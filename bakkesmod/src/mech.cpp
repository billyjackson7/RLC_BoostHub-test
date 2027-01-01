#include "mech.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

namespace rlcc {
namespace mech {

namespace {
constexpr float kPi = 3.14159265f, kDeg = 180.f / kPi;
constexpr int kJumpTicks = 7, kGapTicks = 4;  // the perfect driver: how long it holds the jump, and lets go
constexpr int kHalfCancel = 36, kSpeedCancel = 5;
constexpr float kFlipReach = 1.25f;           // the second jump works this long after the first
constexpr float kPressed = .5f, kReadyMs = 350.f;
constexpr float kSpot = 17.f;                 // a car's height on its wheels
constexpr float kGravity = 650.f, kBoost = 1040.f;  // what pulls down, and what boost and throttle push in the air (uu/s2)
constexpr int kLongJump = 24, kLongGap = 4;   // fast aerial: the first jump is held this long (the longest the game pays), then let go
constexpr int kWallJump = 10;
constexpr float kLeaveWall = 470.f;           // the perfect driver jumps at this height
constexpr float kGoalLine = 5120.f, kGoalHalf = 800.f, kGoalHigh = 560.f;  // (what a whole ball fits through)

float clamp(float v, float a = -1.f, float b = 1.f) { return std::max(a, std::min(b, v)); }
V3 flat(V3 v) {
	const float n = std::max(1e-4f, std::sqrt(v.x * v.x + v.y * v.y));
	return {v.x / n, v.y / n, 0.f};
}
V3 yawDir(float deg) { return {std::cos(deg / kDeg), std::sin(deg / kDeg), 0.f}; }
/** degrees `d` is off `way`, to the right of it +, seen from above */
float across(V3 way, V3 d) {
	d = flat(d);
	return std::atan2(way.x * d.y - way.y * d.x, way.x * d.x + way.y * d.y) * kDeg;
}

/** the input that brings a car in the air flat on its wheels, nose along `way` */
void level(const Look& s, V3 way, In* in) {
	const float x = dot(way, s.f), y = dot(way, s.r);
	const float wp = -dot(s.w, s.r), wy = dot(s.w, s.u), wr = -dot(s.w, s.f);
	const float yaw = std::atan2(y, x), pitch = std::atan2(-s.f.z, std::sqrt(s.f.x * s.f.x + s.f.y * s.f.y)), roll = std::atan2(s.r.z, s.u.z);
	in->pitch = clamp(4.f * pitch - .75f * wp), in->yaw = clamp(4.f * yaw - .75f * wy), in->roll = clamp(4.f * roll - .75f * wr);
}
/** the input that turns the nose to `fd` and the roof to `ud`, the short way */
void turnTo(const Look& s, V3 fd, V3 ud, In* in) {
	const float n = std::max(1e-4f, std::sqrt(dot(fd, fd)));
	fd = {fd.x / n, fd.y / n, fd.z / n};
	const float wp = -dot(s.w, s.r), wy = dot(s.w, s.u), wr = -dot(s.w, s.f);
	const float a = std::acos(clamp(dot(fd, s.f))), x = dot(fd, s.u), y = dot(fd, s.r), side = std::max(1e-4f, std::sqrt(x * x + y * y));
	const float roll = std::atan2(dot(ud, s.r), dot(ud, s.u));
	in->pitch = clamp(4.f * a * x / side - .75f * wp), in->yaw = clamp(4.f * a * y / side - .75f * wy), in->roll = clamp(4.f * roll - .75f * wr);
}
/** the push (uu/s2) that brings the car to `to` as soon as its boost can */
V3 pushTo(const Look& s, V3 to) {
	V3 n{};
	for (float t = .15f; t < 3.2f; t += .05f) {
		const float k = 2.f / (t * t);
		n = {k * (to.x - s.pos.x - s.vel.x * t), k * (to.y - s.pos.y - s.vel.y * t), k * (to.z - s.pos.z - s.vel.z * t) + kGravity};
		if (dot(n, n) <= kBoost * kBoost) break;
	}
	return n;
}
float long3(V3 v) { return std::sqrt(dot(v, v)); }
float gap3(V3 a, V3 b) { return long3({a.x - b.x, a.y - b.y, a.z - b.z}); }
/** how far apart two directions are, in degrees */
float between(V3 a, V3 b) { return std::acos(clamp(dot(a, b) / std::max(1e-4f, long3(a) * long3(b)))) * kDeg; }
float steerTo(const Look& s, V3 way) { return clamp(4.f * std::atan2(dot(way, s.r), dot(way, s.f))); }

/** straight on along `way`, also through the curve and up the side wall */
float steerUp(const Look& s, V3 way) {
	const float k = way.x < 0.f ? -1.f : 1.f;
	const V3 d{k * s.u.z * std::fabs(way.x), way.y, -k * s.u.x * std::fabs(way.x)};
	return clamp(4.f * std::atan2(dot(d, s.r), dot(d, s.f)));
}

const Lesson kList[kLessons] = {
    {"half-1", Move::Half, Goal::Cancel, Place::Reverse, "Abbrechen", "The cancel", "Backflip, und auf dem Rücken den Stick nach vorne", "Backflip, and on the roof the stick forward", 0.f},
    {"half-2", Move::Half, Goal::Land, Place::Reverse, "Umdrehen", "Roll over", "Abbrechen und mit Air Roll auf die Räder", "Cancel, and air roll onto the wheels", 0.f},
    {"half-3", Move::Half, Goal::Speed, Place::Reverse, "Weiterfahren", "Drive away", "Der ganze Half Flip, mit Tempo heraus", "The whole half flip, out of it with speed", 1.25f},
    {"half-4", Move::Half, Goal::Ball, Place::ReverseBall, "Zurück zum Ball", "Back to the ball", "Der Ball liegt hinter dir", "The ball is behind you", 1.9f},
    {"speed-1", Move::Speed, Goal::Cancel, Place::Straight, "Schräg und zurück", "Diagonal and back", "Schräger Flip, sofort abbrechen", "A diagonal flip, cancelled at once", 0.f},
    {"speed-2", Move::Speed, Goal::Land, Place::Straight, "Der Speed Flip", "The speed flip", "Dazu Air Roll, gerade landen", "Air roll with it, land straight", 0.f},
    {"speed-3", Move::Speed, Goal::Ball, Place::Diagonal, "Kickoff schräg", "Diagonal kickoff", "Mit dem Speed Flip an den Ball", "To the ball with a speed flip", 2.02f},
    {"speed-4", Move::Speed, Goal::Ball, Place::AnyKickoff, "Alle Kickoffs", "Every kickoff", "Jede Startposition, wie im Spiel", "Every start position, as in a match", 2.35f},
    {"air-1", Move::Aerial, Goal::Second, Place::Runway, "Zwei Sprünge", "Two jumps", "Nase hoch, loslassen, noch einmal springen", "Nose up, let go, jump again", 0.f},
    {"air-2", Move::Aerial, Goal::Height, Place::Runway, "Mit Boost hoch", "Up with boost", "Boost vom ersten Sprung an", "Boost from the first jump on", 1.05f},
    {"air-3", Move::Aerial, Goal::Ball, Place::Runway, "Hoch zum Ball", "Up to the ball", "Der Ball wartet in der Luft", "The ball waits in the air", 1.6f},
    {"air-4", Move::Aerial, Goal::Ball, Place::AnyRunway, "Jede Höhe", "Every height", "Der Ball hängt jedes Mal woanders", "The ball hangs somewhere else every time", 1.9f},
    {"wall-1", Move::Wall, Goal::Upright, Place::Side, "Von der Wand", "Off the wall", "Schräg die Wand hoch, abspringen, aufrecht drehen", "Up the wall at an angle, jump off, roll upright", 0.f},
    {"wall-2", Move::Wall, Goal::Nose, Place::Side, "Nase zum Ball", "Nose to the ball", "Nach dem Absprung mit Boost auf den Ball zielen", "After the jump, aim at the ball with boost", 0.f},
    {"wall-3", Move::Wall, Goal::Ball, Place::Side, "Wand-Aerial", "Wall aerial", "Von der Seitenwand an den Ball", "From the side wall to the ball", 2.2f},
    {"wall-4", Move::Wall, Goal::Ball, Place::AnySide, "Beide Wände", "Both walls", "Links, rechts, hoch und weit", "Left, right, high and far", 2.4f},
    {"reset-1", Move::Reset, Goal::Carry, Place::Carry, "Das Setup", "The setup", "Den Ball die Wand hochschieben, kurz bremsen, abspringen", "Push the ball up the wall, brake for a moment, jump off", 0.f},
    {"reset-2", Move::Reset, Goal::Touch, Place::Follow, "Unter den Ball", "Below the ball", "Umdrehen, mit Boost hinterher, alle vier Räder an den Ball", "Turn over, boost after it, all four wheels on the ball", 0.f},
    {"reset-3", Move::Reset, Goal::Ball, Place::Under, "Flip ins Tor", "Flip it in", "Vier Räder am Ball, dann mit dem neuen Flip ins Tor", "Four wheels on the ball, then the new flip puts it in", 1.3f},
    {"reset-4", Move::Reset, Goal::Ball, Place::Carry, "Der Flip Reset", "The flip reset", "Vom Setup an der Wand bis ins Tor", "From the setup on the wall into the goal", 3.6f},
};

/** boost pads on the ways of a kickoff (12 each): the lesson keeps its own count, free play's boost never ends */
const V3 kPads[] = {{0, -4240, 70}, {-1788, -2300, 70}, {1788, -2300, 70}, {0, -2816, 70}, {-940, -3308, 70}, {940, -3308, 70}, {0, -1024, 70}, {-1024, 0, 70}, {1024, 0, 70}};

float sideOf(const In& in) { return std::fabs(in.yaw) > std::fabs(in.roll) ? in.yaw : in.roll; }
Grade by(const Window& w, float v) { return v >= w.from && v <= w.to ? Grade::Good : v >= w.okFrom && v <= w.okTo ? Grade::Ok : Grade::Bad; }
std::string num(float v, int digits, bool de) {
	char b[32];
	std::snprintf(b, sizeof b, "%.*f", digits, v);
	std::string s = b;
	if (de) std::replace(s.begin(), s.end(), '.', ',');
	return s;
}
}  // namespace

const Lesson& lesson(int i) { return kList[std::max(0, std::min(kLessons - 1, i))]; }
int lessonById(const std::string& id) {
	for (int i = 0; i < kLessons; i++)
		if (id == kList[i].id) return i;
	return -1;
}
namespace {
std::vector<Step> makeSteps(const Lesson& l) {
	std::vector<Step> s;
	switch (l.move) {
	case Move::Half:
	case Move::Speed:
		s = {Go, Jump, Flip, Cancel};
		if (l.goal != Goal::Cancel) s.push_back(Roll), s.push_back(Land);
		if (l.goal == Goal::Ball) s.push_back(Ball);
		break;
	case Move::Aerial:
		s = {Go, Jump, Second};
		if (l.goal != Goal::Second) s.push_back(Fly);
		if (l.goal == Goal::Ball) s.push_back(Ball);
		break;
	case Move::Wall:
		s = {Go, Jump, Turn};
		if (l.goal != Goal::Upright) s.push_back(Fly);
		if (l.goal == Goal::Ball) s.push_back(Ball);
		break;
	case Move::Reset:
		s = {Go};
		if (l.place == Place::Carry) s.push_back(Push), s.push_back(Brake), s.push_back(Jump);
		if (l.goal == Goal::Carry) break;
		if (l.place != Place::Under) s.push_back(Turn), s.push_back(Fly);
		s.push_back(Touch);
		if (l.goal == Goal::Ball) s.push_back(Shot), s.push_back(Ball);
		break;
	}
	return s;
}
}  // namespace
const std::vector<Step>& stepsOf(const Lesson& l) {
	static const std::vector<std::vector<Step>> all = [] {
		std::vector<std::vector<Step>> out;
		for (const Lesson& x : kList) out.push_back(makeSteps(x));
		return out;
	}();
	return all[static_cast<size_t>(std::max(0, lessonById(l.id)))];
}
bool asks(const Lesson& l, Step s) {
	const std::vector<Step>& all = stepsOf(l);
	return std::find(all.begin(), all.end(), s) != all.end();
}
std::string moveName(Move m, bool de) {
	switch (m) {
	case Move::Half: return "HALF FLIP";
	case Move::Speed: return "SPEED FLIP";
	case Move::Aerial: return "FAST AERIAL";
	case Move::Wall: return de ? "WAND-AERIAL" : "WALL AERIAL";
	default: return "FLIP RESET";
	}
}

Spot spotFor(const Lesson& l, int side, int n) {
	Spot s;
	s.side = 0;
	s.ball = {-3300.f, -4300.f, 93.f};
	const int of = ((n % 5) + 5) % 5;
	switch (l.place) {
	case Place::Reverse:
	case Place::ReverseBall:
		// backwards up the pitch, the nose to the own goal: the half flip turns it round
		s.pos = {0.f, -2600.f, kSpot}, s.yaw = -90.f, s.speed = -800.f, s.track = 0;
		if (l.place == Place::ReverseBall) s.ball = {0.f, 300.f, 93.f}, s.ballIs = BallIs::Plays;
		break;
	case Place::Straight: s.pos = {0.f, -4300.f, kSpot}, s.yaw = 90.f, s.speed = 500.f, s.track = 1; break;
	case Place::Diagonal:
	case Place::AnyKickoff: {
		const int k = l.place == Place::Diagonal ? (side < 0 ? 1 : 0) : of;
		s.ball = {0.f, 0.f, 93.f}, s.ballIs = BallIs::Plays, s.boost = 33.3f;
		if (k < 2) s.pos = {k ? 2048.f : -2048.f, -2560.f, kSpot}, s.yaw = k ? 135.f : 45.f, s.side = k ? -1 : 1, s.track = 2;
		else if (k < 4) s.pos = {k == 3 ? 256.f : -256.f, -3840.f, kSpot}, s.yaw = 90.f, s.track = 3;
		else s.pos = {0.f, -4608.f, kSpot}, s.yaw = 90.f, s.track = 4;
		break;
	}
	case Place::Runway:
	case Place::AnyRunway: {
		// a ball that hangs in the air in front of the car
		static const V3 balls[] = {{0.f, -1400.f, 620.f}, {250.f, -700.f, 740.f}, {0.f, -550.f, 1050.f}, {-260.f, -300.f, 660.f}, {-420.f, 50.f, 880.f}};
		s.pos = {0.f, -3000.f, kSpot}, s.yaw = 90.f, s.speed = 1000.f, s.side = 1;
		s.ballIs = BallIs::Hangs;
		if (l.place == Place::Runway) s.ball = {0.f, -750.f, 850.f}, s.track = 5;
		else s.ball = balls[of], s.track = 6 + of;
		break;
	}
	case Place::Side:
	case Place::AnySide: {
		// up the side wall, half along it: then an air roll alone brings the wheels down (straight up it only turns the
		// car round its nose). Looking at the other goal the right wall is at -x
		static const V3 balls[] = {{3350.f, 1450.f, 1350.f}, {3000.f, 1500.f, 1550.f}, {3000.f, 1600.f, 1200.f}, {2800.f, 1500.f, 1400.f}, {3200.f, 1300.f, 1550.f}};
		const bool any = l.place == Place::AnySide;
		s.side = any ? (of % 2 ? -1 : 1) : side < 0 ? -1 : 1;
		const float k = s.side > 0 ? -1.f : 1.f;
		const V3 b = any ? balls[of] : V3{3100.f, 1500.f, 1350.f};
		s.pos = {k * 3560.f, -1300.f, kSpot}, s.yaw = s.side > 0 ? 130.f : 50.f, s.speed = 1550.f;
		s.ball = {k * b.x, b.y, b.z}, s.ballIs = BallIs::Hangs;
		s.beside = {0.f, 240.f, 0.f}, s.besideAir = {-k * 230.f, 50.f, 0.f};
		s.track = any ? 12 + of : 11;
		break;
	}
	case Place::Carry:
	case Place::Follow:
	case Place::Under: {
		// the ball rolls half along to the side wall, the car is right behind it; or later in the same run. The goal is at +y
		s.side = side < 0 ? -1 : 1;
		const float k = s.side > 0 ? -1.f : 1.f;
		const auto at = [k](float x, float y, float z) { return V3{-k * x, y, z}; };  // (the numbers are those of the right wall)
		s.yaw = s.side > 0 ? 144.f : 36.f;
		s.ballIs = BallIs::Flies, s.besideAir = {k * -230.f, 60.f, 0.f};
		if (l.place == Place::Carry) {
			const float y = tune().start;
			s.pos = at(-2902.f, y - 147.f, kSpot), s.speed = 1600.f;
			s.ball = at(-3100.f, y, 93.f), s.ballVel = at(-1133.f, 823.f, 0.f);
			s.beside = {0.f, 250.f, 0.f}, s.track = 19;
			break;
		}
		s.air = true;
		s.beside = s.besideAir;
		if (l.place == Place::Follow) {
			s.pos = at(-4020.f, -769.f, 394.f), s.vel = at(446.f, 458.f, 539.f), s.f = at(.04f, .58f, .814f), s.u = at(1.f, .014f, -.059f);
			s.ball = at(-3906.f, -605.f, 657.f), s.ballVel = at(302.f, 934.f, 923.f), s.track = 18;
		} else {
			// on the roof already, and as fast as the ball but for the last bit upwards
			const float meet = .8f, off = 50.f, closer = tune().closer;
			s.f = at(.68f, .733f, 0.f), s.u = {0.f, 0.f, -1.f};
			s.ball = at(-3505.f, 440.f, 1330.f), s.ballVel = at(340.f, 1000.f, 330.f), s.track = 17;
			s.pos = {s.ball.x - s.f.x * off, s.ball.y - s.f.y * off, s.ball.z - tune().under - closer * meet}, s.vel = {s.ballVel.x, s.ballVel.y, s.ballVel.z + closer};
		}
		break;
	}
	}
	return s;
}

// ------------------------------------------------------------------ what to do

Want wantOf(const Lesson& l, Step s, int side) {
	Want w;
	w.step = s;
	const Move m = l.move;
	const bool half = m == Move::Half, air = m != Move::Half && m != Move::Speed;
	const float sx = static_cast<float>(side < 0 ? -1 : 1);
	if (air) {
		switch (s) {
		case Go: w.throttle = true; break;
		case Push: w.throttle = true; break;
		case Brake: w.back = true; break;
		case Jump:
			w.jump = w.throttle = true;
			// the fast aerial: the jump is held, and the stick with it
			if (m == Move::Aerial) w.stick = w.keeps = true, w.y = -1.f, w.boost = l.goal != Goal::Second;
			break;
		case Second: w.jump = true, w.middle = true, w.boost = l.goal != Goal::Second; break;
		case Turn:
			// (the reset turns the other way than the aerial: the short way onto the roof)
			if (m == Move::Reset) w.stick = w.roll = w.boost = true, w.rollSide = side < 0 ? 1 : -1, w.x = -sx;
			else w.stick = w.roll = true, w.rollSide = side < 0 ? -1 : 1, w.x = sx;
			break;
		case Fly: w.boost = true; break;
		case Shot: w.jump = w.stick = true, w.y = 1.f; break;
		case Ball: w.boost = m != Move::Reset; break;
		default: break;
		}
		return w;
	}
	switch (s) {
	case Go: w.back = half, w.throttle = !half, w.boost = !half; break;
	case Jump: w.jump = true, w.back = half, w.throttle = !half, w.boost = !half; break;
	case Flip:
		w.jump = w.stick = true;
		if (half) w.x = 0.f, w.y = -1.f;
		else w.x = .64f * sx, w.y = .77f, w.boost = w.throttle = true;
		break;
	case Cancel: w.stick = true, w.y = half ? 1.f : -1.f, w.boost = w.throttle = !half; break;
	case Roll:
		w.stick = w.roll = true, w.rollSide = half ? 0 : side < 0 ? -1 : 1;
		w.x = .7f * sx, w.y = half ? .7f : -.7f, w.boost = w.throttle = !half;
		break;
	case Land:
	case Ball: w.throttle = w.boost = true; break;
	default: break;
	}
	return w;
}

bool doesIt(const Want& w, const In& in, bool pressed) {
	switch (w.step) {
	case Brake: return in.throttle < -.3f || in.slide;
	case Push: return in.throttle > .3f;
	case Go: return w.back ? in.throttle < -.3f : in.throttle > .3f && (in.boost || !w.boost);
	case Jump: return w.keeps ? in.jump && in.pitch > .3f && (in.boost || !w.boost) : pressed;
	case Second: return pressed && std::fabs(in.pitch) < .35f && std::fabs(sideOf(in)) < .35f;
	case Turn: return w.roll ? (w.rollSide ? in.roll * static_cast<float>(w.rollSide) > .25f : std::fabs(in.roll) > .25f) : in.pitch > .5f;
	case Fly: return in.boost;
	case Shot: return pressed && in.pitch < -.5f && std::fabs(sideOf(in)) < .6f;
	case Flip: {
		if (!pressed) return false;
		const float side = sideOf(in);
		if (w.y < 0.f) return in.pitch > .5f && std::fabs(side) < .55f;
		return in.pitch < -.3f && side * w.x > .15f;
	}
	case Cancel: return w.y > 0.f ? in.pitch < -.5f : in.pitch > .5f;
	case Roll: {
		// the stick stays where the cancel put it; with a button for air roll left or right the side comes from there
		const bool held = w.y > 0.f ? in.pitch < -.2f : in.pitch > .2f;
		return held && (w.rollSide ? in.roll * static_cast<float>(w.rollSide) > .25f : std::fabs(in.roll) > .25f);
	}
	case Land: return in.throttle > .3f;
	case Ball: return !w.throttle || in.throttle > .3f;
	default: return true;
	}
}

Words promptWords(const Lesson& l, Step s, int side, bool de) {
	const bool half = l.move == Move::Half, right = side >= 0, wall = l.move == Move::Wall, carry = l.place == Place::Carry, reset = l.move == Move::Reset;
	if (l.move == Move::Aerial || wall || l.move == Move::Reset) {
		switch (s) {
		case Go:
			if (carry) return de ? Words{"GAS", "Halten und gerade hinter dem Ball bleiben"} : Words{"THROTTLE", "Hold it and stay right behind the ball"};
			if (wall) return de ? Words{"GAS, DIE WAND HOCH", "Halten, dann geht es los"} : Words{"THROTTLE, UP THE WALL", "Hold it and it starts"};
			return de ? Words{"GAS", "Halten, dann geht es los"} : Words{"THROTTLE", "Hold it and it starts"};
		case Push: return de ? Words{"BALL HOCHSCHIEBEN", "Gas halten, der Ball rollt vor dir die Wand hoch"} : Words{"PUSH THE BALL UP", "Hold the throttle, the ball rolls up the wall before you"};
		case Brake: return de ? Words{"KURZ BREMSEN", "Dann löst sich der Ball und du hast Platz"} : Words{"BRAKE FOR A MOMENT", "Then the ball gets away and you have room"};
		case Jump:
			if (wall || carry) return de ? Words{"SPRINGEN", "Weg von der Wand"} : Words{"JUMP", "Away from the wall"};
			if (l.goal == Goal::Second) return de ? Words{"STICK ZURÜCK + SPRINGEN", "Beides kurz halten, die Nase kommt hoch"} : Words{"STICK BACK + JUMP", "Hold both for a moment, the nose comes up"};
			return de ? Words{"STICK ZURÜCK + SPRINGEN + BOOST", "Alle drei halten, die Nase kommt hoch"} : Words{"STICK BACK + JUMP + BOOST", "Hold all three, the nose comes up"};
		case Second: return de ? Words{"STICK LOSLASSEN + SPRINGEN", "Stick in die Mitte, sonst wird es ein Backflip"} : Words{"LET GO OF THE STICK + JUMP", "Stick in the middle, or it is a backflip"};
		case Turn:
			if (reset) {
				if (de) return {right ? "AIR ROLL LINKS + BOOST" : "AIR ROLL RECHTS + BOOST", "Bis das Dach nach unten zeigt"};
				return {right ? "AIR ROLL LEFT + BOOST" : "AIR ROLL RIGHT + BOOST", "Until the roof points down"};
			}
			if (wall) {
				if (de) return {right ? "AIR ROLL RECHTS" : "AIR ROLL LINKS", "Bis die Räder unten sind"};
				return {right ? "AIR ROLL RIGHT" : "AIR ROLL LEFT", "Until the wheels are down"};
			}
			return {};
		case Fly:
			if (reset) return de ? Words{"BOOST", "Dem Ring folgen, unter den Ball"} : Words{"BOOST", "Follow the ring, get below the ball"};
			return de ? Words{"BOOST", l.goal == Goal::Height ? "Nase steil nach oben" : "Nase auf den Ball"} : Words{"BOOST", l.goal == Goal::Height ? "Nose steeply up" : "Nose to the ball"};
		case Touch: return de ? Words{"BOOST LOSLASSEN", "Dach nach unten, alle vier Räder an den Ball"} : Words{"LET GO OF BOOST", "Roof down, all four wheels on the ball"};
		case Shot: return de ? Words{"STICK NACH VORNE + SPRINGEN", "Du hast wieder einen Flip: ab ins Tor"} : Words{"STICK FORWARD + JUMP", "You have a flip again: into the goal"};
		case Ball:
			if (l.move == Move::Reset) return de ? Words{"SCHUSS", "Stick vorne lassen"} : Words{"SHOT", "Keep the stick forward"};
			return de ? Words{"AN DEN BALL", "Nase auf den Ball, Boost halten"} : Words{"TO THE BALL", "Nose to the ball, hold boost"};
		default: return {};
		}
	}
	switch (s) {
	case Go:
		if (half) return de ? Words{"RÜCKWÄRTS FAHREN", "Bremse halten, dann geht es los"} : Words{"DRIVE BACKWARDS", "Hold the brake and it starts"};
		return de ? Words{"GAS + BOOST", "Beides halten, dann geht es los"} : Words{"THROTTLE + BOOST", "Hold both and it starts"};
	case Jump: return de ? Words{"SPRINGEN", "Nur kurz antippen"} : Words{"JUMP", "A short tap"};
	case Flip:
		if (half) return de ? Words{"STICK ZURÜCK + SPRINGEN", "Gerade nach hinten"} : Words{"STICK BACK + JUMP", "Straight back"};
		if (de) return {right ? "SCHRÄG RECHTS + SPRINGEN" : "SCHRÄG LINKS + SPRINGEN", "Stick nach vorne und zur Seite"};
		return {right ? "DIAGONAL RIGHT + JUMP" : "DIAGONAL LEFT + JUMP", "Stick forward and to the side"};
	case Cancel:
		if (half) return de ? Words{"STICK NACH VORNE", "Sobald das Auto auf dem Rücken liegt"} : Words{"STICK FORWARD", "As soon as the car is on its roof"};
		return de ? Words{"STICK GANZ ZURÜCK", "Sofort nach dem Flip, und halten"} : Words{"STICK ALL THE WAY BACK", "Right after the flip, and hold"};
	case Roll:
		if (half) return de ? Words{"AIR ROLL", "Stick vorne lassen, drehen bis die Räder unten sind"} : Words{"AIR ROLL", "Keep the stick forward, turn until the wheels are down"};
		if (de) return {right ? "AIR ROLL RECHTS" : "AIR ROLL LINKS", "Stick hinten halten"};
		return {right ? "AIR ROLL RIGHT" : "AIR ROLL LEFT", "Keep the stick back"};
	case Land: return de ? Words{"GAS + BOOST", "Gerade landen und weiter"} : Words{"THROTTLE + BOOST", "Land straight and go"};
	case Ball: return de ? Words{"AN DEN BALL", "Mitte treffen"} : Words{"TO THE BALL", "Hit the middle"};
	default: return {};
	}
}

Words faultWords(Fault f, Move m, int side, bool de) {
	const bool half = m == Move::Half;
	(void)side;
	if (m == Move::Aerial || m == Move::Wall || m == Move::Reset) {
		const bool air = m == Move::Aerial, reset = m == Move::Reset;
		switch (f) {
		case Fault::NoJump: return air ? (de ? Words{"Kein Sprung", "Stick zurück und Sprung, beides zusammen halten."} : Words{"No jump", "Stick back and jump, hold both together."}) : (de ? Words{"Nicht abgesprungen", "Spring ab, sobald das Auto ganz an der Wand ist."} : Words{"Did not jump off", "Jump as soon as the whole car is on the wall."});
		case Fault::MissedBall: return reset ? (de ? Words{"Flip ging daneben", "Flip früher, solange der Ball noch nah ist."} : Words{"The flip missed", "Flip earlier, while the ball is still close."}) : (de ? Words{"Ball verfehlt", "Zieh die Nase auf den Ball und lass den Boost an."} : Words{"Missed the ball", "Pull the nose to the ball and keep boosting."});
		default: break;
		}
	}
	switch (f) {
	case Fault::JumpShort: return de ? Words{"Sprung zu kurz", "Halte den ersten Sprung gedrückt, er trägt dich dann viel höher."} : Words{"Jump too short", "Hold the first jump, it carries you much higher."};
	case Fault::NoSecond: return de ? Words{"Kein zweiter Sprung", "Lass Sprung kurz los und drück ihn gleich noch einmal."} : Words{"No second jump", "Let go of jump for a moment and press it again at once."};
	case Fault::SecondLate: return de ? Words{"Zweiter Sprung zu spät", "Er kommt sofort, wenn du den ersten loslässt."} : Words{"Second jump too late", "It comes the moment you let go of the first."};
	case Fault::Backflip: return de ? Words{"Backflip statt Sprung", "Lass den Stick los, bevor du zum zweiten Mal springst."} : Words{"A backflip, not a jump", "Let go of the stick before you jump again."};
	case Fault::FlatNose: return de ? Words{"Nase blieb unten", "Zieh den Stick schon beim ersten Sprung zurück."} : Words{"The nose stayed down", "Pull the stick back with the first jump already."};
	case Fault::BoostLate:
		if (m == Move::Reset) return de ? Words{"Kein Boost", "Boost gleich nach dem Absprung, sonst fliegt der Ball davon."} : Words{"No boost", "Boost right after the jump, or the ball flies away."};
		if (m == Move::Wall) return de ? Words{"Kein Boost", "Boost, sobald die Nase auf den Ball zeigt."} : Words{"No boost", "Boost as soon as the nose points at the ball."};
		return de ? Words{"Zu spät geboostet", "Halte Boost vom ersten Sprung an."} : Words{"Boost came too late", "Hold boost from the first jump on."};
	case Fault::TooLow: return de ? Words{"Nicht hoch genug", "Nase steiler nach oben und Boost halten."} : Words{"Not high enough", "Nose up more steeply, and hold boost."};
	case Fault::JumpLow: return de ? Words{"Zu früh gesprungen", "Warte, bis das ganze Auto an der Wand ist."} : Words{"Jumped too early", "Wait until the whole car is on the wall."};
	case Fault::JumpHigh: return de ? Words{"Zu spät gesprungen", "Spring tiefer ab, kurz nach der Rundung."} : Words{"Jumped too late", "Jump off lower, right after the curve."};
	case Fault::NoTurn:
		if (m == Move::Reset) return de ? Words{"Räder nicht oben", "Dreh weiter, bis das Dach nach unten zeigt."} : Words{"Wheels not on top", "Keep turning until the roof points down."};
		return de ? Words{"Nicht gedreht", "Halte Air Roll, bis die Räder unten sind."} : Words{"Did not roll", "Hold air roll until the wheels are down."};
	case Fault::TurnLate:
		if (m == Move::Reset) return de ? Words{"Zu langsam gedreht", "Air Roll gleich nach dem Absprung, mit Boost."} : Words{"Turned too slowly", "Air roll right after the jump, with boost."};
		return de ? Words{"Zu langsam gedreht", "Air Roll gleich nach dem Absprung."} : Words{"Rolled too slowly", "Air roll right after the jump."};
	case Fault::TurnWrong: return de ? Words{"Falsch herum gedreht", "Dreh von der Wand weg, das ist der kurze Weg."} : Words{"Rolled the wrong way", "Roll away from the wall, that is the short way."};
	case Fault::NoseOff: return de ? Words{"Nase nicht am Ball", "Erst zielen, dann boosten."} : Words{"Nose not on the ball", "Aim first, then boost."};
	case Fault::NoPush: return de ? Words{"Ball nicht mitgenommen", "Fahr gerade hinter dem Ball her, bis er die Wand hochrollt."} : Words{"The ball stayed behind", "Drive straight behind the ball until it rolls up the wall."};
	case Fault::PushHard: return de ? Words{"Zu hart getroffen", "Ohne Boost, und etwas später an den Ball."} : Words{"Hit too hard", "No boost, and get to the ball a little later."};
	case Fault::PushSoft: return de ? Words{"Zu sanft geschoben", "Bleib am Gas, bis der Ball deutlich vor dir die Wand hochgeht."} : Words{"Pushed too softly", "Stay on the throttle until the ball clearly goes up the wall."};
	case Fault::TooClose: return de ? Words{"Zu dicht am Ball", "Brems kurz, bevor du abspringst. Du brauchst Platz zum Umdrehen."} : Words{"Too close to the ball", "Brake for a moment before you jump. You need room to turn over."};
	case Fault::TooFar: return de ? Words{"Zu weit weg", "Spring gleich ab, nachdem der Ball sich gelöst hat."} : Words{"Too far away", "Jump off right after the ball has left."};
	case Fault::WideShot: return de ? Words{"Am Tor vorbei", "Dreh die Nase vor dem Flip zum Tor."} : Words{"Wide of the goal", "Turn the nose to the goal before you flip."};
	case Fault::BodyTouch: return de ? Words{"Nicht mit den Rädern", "Das Dach zeigt nach unten, alle vier Räder berühren den Ball."} : Words{"Not with the wheels", "The roof points down, all four wheels touch the ball."};
	case Fault::NoReset: return de ? Words{"Ball nicht berührt", "Folge dem Ring: unter den Ball, dann den Boost loslassen."} : Words{"Did not touch the ball", "Follow the ring: below the ball, then let go of boost."};
	case Fault::FlipEarly: return de ? Words{"Zu früh gedrückt", "Warte, bis die Räder den Ball berührt haben und wieder frei sind."} : Words{"Pressed too early", "Wait until the wheels have touched the ball and are free again."};
	case Fault::NoShot: return de ? Words{"Flip nicht benutzt", "Nach der Berührung Stick nach vorne und Sprung."} : Words{"Flip not used", "After the touch, stick forward and jump."};
	case Fault::ShotLate: return de ? Words{"Zu spät geflippt", "Flip gleich nach der Berührung, der Ball fliegt sonst weg."} : Words{"Flipped too late", "Flip right after the touch, or the ball is gone."};
	case Fault::ShotCrooked: return de ? Words{"Flip war schief", "Drück den Stick gerade nach vorne."} : Words{"The flip was crooked", "Push the stick straight forward."};
	case Fault::NoBoost: return de ? Words{"Kein Boost", "Halte Boost vom Start bis zum Ball."} : Words{"No boost", "Hold boost from the start to the ball."};
	case Fault::NoJump: return de ? Words{"Kein Sprung", "Kurz nach dem Losfahren Sprung antippen."} : Words{"No jump", "Tap jump shortly after you set off."};
	case Fault::JumpLate: return de ? Words{"Zu spät gesprungen", "Spring früher, etwa eine halbe Sekunde nach dem Start."} : Words{"Jumped too late", "Jump earlier, about half a second after the start."};
	case Fault::NoFlip: return de ? Words{"Kein Flip", "In der Luft noch einmal Sprung drücken, mit dem Stick zur Seite des Flips."} : Words{"No flip", "Press jump again in the air, with the stick held."};
	case Fault::DoubleJump: return de ? Words{"Stick nicht gedrückt", "Das war ein Doppelsprung. Erst den Stick, dann Sprung."} : Words{"Stick not pushed", "That was a double jump. First the stick, then jump."};
	case Fault::FlipLate: return de ? Words{"Zu lange gewartet", "Der zweite Sprung kommt direkt nach dem ersten."} : Words{"Waited too long", "The second jump comes right after the first."};
	case Fault::FlipCrooked: return de ? Words{"Flip war schief", "Zieh den Stick gerade nach hinten."} : Words{"The flip was crooked", "Pull the stick straight back."};
	case Fault::FlipStraight: return de ? Words{"Zu gerade", "Stick weiter zur Seite, zwischen vorne und schräg."} : Words{"Too straight", "Stick further to the side, between forward and diagonal."};
	case Fault::FlipSide: return de ? Words{"Zu weit zur Seite", "Stick mehr nach vorne, sonst wird es ein Seitflip."} : Words{"Too far to the side", "Stick more forward, or it is a side flip."};
	case Fault::NoCancel:
		if (half) return de ? Words{"Nicht abgebrochen", "Auf dem Rücken den Stick nach vorne drücken."} : Words{"Not cancelled", "On the roof, push the stick forward."};
		return de ? Words{"Nicht abgebrochen", "Nach dem Flip den Stick sofort ganz zurück."} : Words{"Not cancelled", "After the flip, stick all the way back at once."};
	case Fault::CancelEarly: return de ? Words{"Zu früh abgebrochen", "Warte, bis das Auto auf dem Rücken liegt."} : Words{"Cancelled too early", "Wait until the car is on its roof."};
	case Fault::CancelLate:
		if (half) return de ? Words{"Zu spät abgebrochen", "Stick nach vorne, sobald du auf dem Rücken liegst."} : Words{"Cancelled too late", "Stick forward as soon as you are on the roof."};
		return de ? Words{"Zu spät abgebrochen", "Flip und Stick zurück sind eine Bewegung."} : Words{"Cancelled too late", "Flip and stick back are one move."};
	case Fault::LetGo:
		if (half) return de ? Words{"Stick losgelassen", "Halte ihn vorne, bis das Auto gerade liegt."} : Words{"Let go of the stick", "Hold it forward until the car is level."};
		return de ? Words{"Stick losgelassen", "Halte ihn hinten, bis du fast landest."} : Words{"Let go of the stick", "Hold it back until you nearly land."};
	case Fault::NoRoll: return de ? Words{"Kein Air Roll", "Halte Air Roll und lenk zur Seite."} : Words{"No air roll", "Hold air roll and steer to the side."};
	case Fault::RollLate: return de ? Words{"Zu spät gedreht", "Air Roll gleich mit dem Abbrechen halten."} : Words{"Rolled too late", "Hold air roll together with the cancel."};
	case Fault::RollWrong: return de ? Words{"Falsch herum gedreht", "Dreh zur selben Seite wie der Flip."} : Words{"Rolled the wrong way", "Roll to the same side as the flip."};
	case Fault::Roof: return de ? Words{"Auf dem Dach gelandet", half ? "Länger drehen, bis die Räder unten sind." : "Stick ganz zurück und Air Roll bis zur Landung."} : Words{"Landed on the roof", half ? "Keep rolling until the wheels are down." : "Stick all the way back, air roll until you land."};
	case Fault::Crooked: return de ? Words{"Schief gelandet", "Zieh die Nase vor der Landung gerade."} : Words{"Landed crooked", "Pull the nose straight before you land."};
	case Fault::TooSlow: return de ? Words{"Zu langsam heraus", "Nach der Landung sofort Gas und Boost."} : Words{"Too slow out of it", "Throttle and boost as soon as you land."};
	case Fault::MissedBall: return de ? Words{"Ball verfehlt", "Nach der Landung auf die Mitte lenken."} : Words{"Missed the ball", "After landing, steer for the middle."};
	default: return {};
	}
}

Window windowOf(Move m, Step s) {
	const bool half = m == Move::Half;
	if (m == Move::Reset && s == Jump) return {.08f, .26f, .04f, .45f};   // after the ball has left
	if (m == Move::Aerial && s == Jump) return {.15f, .32f, .09f, .6f};  // how long it is held
	switch (s) {
	case Second: return {.16f, .36f, .08f, .6f};  // after the first
	case Fly: return {.0f, .2f, .0f, .45f};       // the boost, after the second jump (wall: after the turn)
	case Push: return {.0f, 9.f, .0f, 9.f};
	case Turn: return m == Move::Wall ? Window{.0f, .9f, .0f, 1.3f} : Window{.0f, .75f, .0f, 1.1f};
	case Shot: return {.06f, .6f, .03f, 1.f};    // after the wheels were on the ball
	case Jump: return half ? Window{.0f, 1.2f, .0f, 2.f} : Window{.2f, .65f, .1f, .95f};  // after the go
	case Flip: return {.04f, .26f, .02f, .42f};                                          // after the jump
	case Cancel: return half ? Window{.26f, .42f, .2f, .48f} : Window{.0f, .09f, .0f, .15f};  // after the flip
	case Roll: return half ? Window{.0f, .46f, .0f, .56f} : Window{.0f, .36f, .0f, .5f};
	default: return {0.f, 9.f, 0.f, 9.f};
	}
}

// ------------------------------------------------------------------ the perfect driver

void Driver::begin(const Lesson& l, const Spot& s, int side) {
	move_ = l.move, goal_ = l.goal, place_ = l.place, ball_ = s.ballIs == BallIs::Plays;
	const V3 nose = yawDir(s.yaw);
	way_ = l.move == Move::Half ? V3{-nose.x, -nose.y, 0.f} : nose;
	side_ = s.side ? s.side : side < 0 ? -1 : 1;
	run_ = l.move == Move::Half ? 20 : l.move == Move::Aerial ? 20 : l.move == Move::Reset && s.air ? 6 : s.speed > 100.f ? 26 : 44;
	air_ = down_ = 0;
	pilot_.begin(l.place == Place::Under ? 1.f : .15f, true);
	go(Go);
}

Tune& tune() {
	static Tune t;
	return t;
}

/** where the nose belongs when the wheels touch a ball that flies like this, `t` seconds from now */
static V3 noseTo(V3 b, V3 v, float t) { return flat({(b.x < 0.f ? tune().aim : -tune().aim) - (b.x + v.x * t), kGoalLine - (b.y + v.y * t), 0.f}); }

bool intoGoal(V3 p, V3 v, float* x) {
	if (x) *x = 9999.f;
	const float dt = 1.f / 60.f;
	for (float t = 0.f; t < 4.5f; t += dt) {
		v.z -= kGravity * dt;
		p = {p.x + v.x * dt, p.y + v.y * dt, p.z + v.z * dt};
		if (p.z < 93.f && v.z < 0.f) p.z = 93.f, v = {v.x * .97f, v.y * .97f, v.z * -.6f};
		if (p.z > 1950.f && v.z > 0.f) v.z *= -.6f;
		if (std::fabs(p.x) > 4000.f) return false;
		if (p.y > kGoalLine) {
			if (x) *x = p.x;
			return std::fabs(p.x) < kGoalHalf && p.z < kGoalHigh;
		}
	}
	return false;
}
V3 goodCarry(int side) {
	const float* c = tune().carry;
	return {side < 0 ? -c[0] : c[0], c[1], c[2]};
}
V3 goodFlight(const Look& now, const Pilot& way, float help) {
	const Tune& k = tune();
	const float t = std::max(.1f, way.left()), b = std::max(0.f, std::min(t, way.burn()));
	// what the rest of the boost still does to the car: its way until then, its speed
	const float far = kBoost * (b * t - b * b * .5f), fast = kBoost * b;
	const V3 g = way.nose(), n = way.to();
	const auto push = [&](float want, float r, float u, float last, float ni) { return 6.f * (want + ni * far - r) / (t * t) - (4.f * u + 2.f * (last + ni * fast)) / t; };
	// the even push that brings the ball over the wheels in this time, as fast sideways as the car, and the last bit downwards to it
	const V3 a{push(g.x * k.off, now.ball.x - now.pos.x, now.ballVel.x - now.vel.x, 0.f, n.x), push(g.y * k.off, now.ball.y - now.pos.y, now.ballVel.y - now.vel.y, 0.f, n.y),
	           push(k.under, now.ball.z - now.pos.z, now.ballVel.z - now.vel.z, -k.closer, n.z)};
	const float h = help * std::min(1.f, k.pull / std::max(1.f, long3(a))) * now.dt;
	return {now.ballVel.x + a.x * h, now.ballVel.y + a.y * h, now.ballVel.z + a.z * h};
}
V3 goodShot(V3 b, V3 v) {
	float x = 0.f;
	if (intoGoal(b, v, &x)) return v;
	const float to = std::fabs(x) > 9000.f ? 0.f : std::max(-450.f, std::min(450.f, x)), dx = to - b.x, dy = kGoalLine - b.y, far = std::sqrt(dx * dx + dy * dy);
	const float speed = std::max(1350.f, std::sqrt(v.x * v.x + v.y * v.y)), t = far / speed;
	return {dx / t, dy / t, std::min(900.f, (280.f - b.z) / t + kGravity * t * .5f)};
}
bool carried(const Look& now) { return std::fabs(now.u.x) > .5f && std::fabs(now.ball.x) > 3850.f && now.ballVel.x * (now.ball.x < 0.f ? 1.f : -1.f) > 120.f && gap3(now.pos, now.ball) < 300.f; }

/** seen from the ball, which falls as the car does: there is no gravity in it. A burn in one direction, then nothing */
void Pilot::plan(const Look& now, float least) {
	const Tune& k = tune();
	float best = 1e9f;
	const V3 w{now.vel.x - now.ballVel.x, now.vel.y - now.ballVel.y, now.vel.z - now.ballVel.z};
	for (float t = least; t < 2.3f; t += .03f) {
		const V3 b{now.ball.x + now.ballVel.x * t, now.ball.y + now.ballVel.y * t, now.ball.z + now.ballVel.z * t - kGravity * t * t * .5f};
		const V3 g = noseTo(now.ball, now.ballVel, t);
		const V3 d{now.ball.x - g.x * k.off - now.pos.x - w.x * t, now.ball.y - g.y * k.off - now.pos.y - w.y * t, now.ball.z - k.under - now.pos.z - w.z * t};
		const float far = long3(d), q = t * t - 2.f * far / kBoost;
		if (q < 0.f) continue;
		const float burn = t - std::sqrt(q);
		const V3 n{d.x / std::max(1.f, far), d.y / std::max(1.f, far), d.z / std::max(1.f, far)};
		const V3 v{w.x + n.x * kBoost * burn, w.y + n.y * kBoost * burn, w.z + n.z * kBoost * burn};
		const float cost = std::sqrt(v.x * v.x + v.y * v.y) * k.flat + std::fabs(v.z - k.closer) + std::max(0.f, burn - t + k.rest) * 3000.f + t * k.soon + (b.z < 260.f ? 2000.f : 0.f);
		if (cost < best) best = cost, left_ = t, burn_ = burn, to_ = n, nose_ = g, meet_ = b, have_ = true;
	}
}

In Pilot::fly(const Look& now) {
	In in;
	if (long3(now.ballVel) < 1.f) return in;  // (the ball gets its speed with the first step)
	const Tune& k = tune();
	const float over = now.ball.z - now.pos.z - k.under, up = now.vel.z - now.ballVel.z;
	if (n_ == 0 && air_ >= 1.f) have_ = coast_ = true, nose_ = flat(now.f), left_ = over / std::max(60.f, up);  // (it is there already, only the last bit is left)
	if (!coast_) {
		if (met_ ? n_ == 0 : n_ % 4 == 0) plan(now, std::max(.3f, .95f - air_));
		else left_ -= now.dt, burn_ -= boosted_ || !hand_ ? now.dt : 0.f;
		if (n_ > 20 && have_ && (burn_ <= .04f || left_ <= (hand_ && met_ ? .45f : k.rest + .06f))) coast_ = true;
	}
	if (coast_) burn_ = 0.f, left_ = hand_ && !met_ && up > 60.f ? std::max(0.f, std::min(2.f, over / up)) : std::max(hand_ ? .12f : 0.f, left_ - now.dt);
	n_++, air_ += now.dt;
	if (!have_) return in;
	if (!coast_) {
		// the nose where the boost has to push, the wheels to the ball
		turnTo(now, to_, {now.pos.x - now.ball.x, now.pos.y - now.ball.y, now.pos.z - now.ball.z}, &in);
		// (off the wall both ways round look nearly as long: it is always the one the player is told)
		if (now.u.z > -.15f) in.roll = now.ball.x < 0.f ? -1.f : 1.f;
		in.boost = dot(to_, now.f) > .9f;
	} else {
		turnTo(now, nose_, {0, 0, -1}, &in);
	}
	boosted_ = in.boost;
	return in;
}

In Pilot::ride(const Look& now, bool* flip) {
	const Tune& k = tune();
	In in;
	const V3 rel{now.ball.x - now.pos.x, now.ball.y - now.pos.y, now.ball.z - now.pos.z};
	const float ahead = dot(rel, nose_), faster = (now.vel.x - now.ballVel.x) * nose_.x + (now.vel.y - now.ballVel.y) * nose_.y;
	*flip = rides_ >= k.wait && (now.touch == 0 || (now.touch < 3 && rides_ > 45)) && ((ahead >= k.lo && ahead <= k.hi && long3(rel) < k.reach) || rides_ > 60);
	rides_++;
	const V3 n{nose_.x, nose_.y, k.up};
	turnTo(now, n, {-nose_.x * k.up, -nose_.y * k.up, -1.f}, &in);
	in.boost = dot(n, now.f) / long3(n) > .9f && ((ahead > k.hi - 20.f && faster < 90.f) || now.vel.z - now.ballVel.z < -40.f);
	return in;
}

bool Driver::holds() const { return move_ == Move::Aerial && at_ == Jump && n_ > 0 && n_ < kLongJump - 5; }

/** the moves in the air: fast aerial, wall aerial, flip reset */
In Driver::fly(const Look& now) {
	In in;
	const V3 up{0, 0, 1};
	const bool climbs = move_ == Move::Wall, reset = move_ == Move::Reset;
	in.throttle = 1.f;
	const auto toBall = [&] {
		const V3 n = pushTo(now, now.ball);
		turnTo(now, n, up, &in);
		in.boost = between(n, now.f) < 40.f && dot(n, n) > 420.f * 420.f;
		return between(n, now.f);
	};
	switch (at_) {
	case Go:
		if (place_ == Place::Carry) {
			in.steer = steerUp(now, way_);
			if (n_ > 30) {
				go(Push);
				return in;
			}
		} else if (climbs) {
			in.steer = steerUp(now, way_);
			if (now.wheels >= 3 && std::fabs(now.u.x) > .95f && now.pos.z >= kLeaveWall) {
				go(Jump);
				return in;
			}
		} else if (n_ + 1 >= run_) {
			go(move_ == Move::Aerial ? Jump : place_ == Place::Under ? Touch : Turn);
			return in;
		}
		break;
	case Push:
		in.steer = steerUp(now, way_);
		if (carried(now)) {
			go(Brake);
			return in;
		}
		break;
	case Brake:
		in.steer = steerUp(now, way_), in.throttle = n_ < tune().brake ? -1.f : 0.f;
		if (n_ + 1 >= tune().room) {
			go(Jump);
			return in;
		}
		break;
	case Jump:
		if (move_ == Move::Aerial) {
			in.jump = n_ < kLongJump, in.boost = goal_ != Goal::Second;
			in.pitch = n_ < kLongJump ? 1.f : 0.f;
			if (n_ + 1 >= kLongJump + kLongGap) {
				go(Second);
				return in;
			}
		} else {
			const int hold = reset ? tune().jump : kWallJump;
			in.jump = n_ < hold;
			if (n_ + 1 >= hold) {
				go(Turn), air_ = 0;
				return in;
			}
		}
		break;
	case Second:
		in.jump = n_ < 3, in.boost = goal_ != Goal::Second;
		if (n_ + 1 >= (goal_ == Goal::Second ? 10 : 4)) {
			go(Fly);
			return in;
		}
		break;
	case Turn:
		if (move_ == Move::Wall) {
			const float off = toBall();
			if (off < 30.f && now.u.z > .35f) {
				go(Fly);
				return in;
			}
		} else {
			in = pilot_.fly(now);
			if (now.u.z < -.35f || pilot_.coasts() || now.touch >= 3) {
				go(pilot_.coasts() ? Touch : Fly);
				return in;
			}
		}
		break;
	case Fly:
		if (goal_ == Goal::Height) {
			turnTo(now, {way_.x * .3f, way_.y * .3f, .95f}, up, &in);
			in.boost = true;
			break;
		}
		if (reset) {
			in = pilot_.fly(now);
			if (pilot_.coasts() || now.touch >= 3) {
				go(Touch);
				return in;
			}
			break;
		}
		toBall();
		if (n_ > 45 || gap3(now.pos, now.ball) < 420.f) {
			go(Ball);
			return in;
		}
		break;
	case Touch:
		if (now.touch >= 3) down_ = 1;
		if (!down_) {
			in = pilot_.fly(now);
		} else {
			bool flip = false;
			in = pilot_.ride(now, &flip);
			if (flip) {
				go(Shot), down_ = 0;
				return in;
			}
		}
		break;
	case Shot:
		in.pitch = -1.f, in.jump = n_ < 3;
		if (n_ > 12) {
			go(Ball);
			return in;
		}
		break;
	default:
		if (move_ == Move::Reset) {
			if (n_ < 70) in.pitch = -1.f;
			else level(now, flat(now.vel), &in);
		} else if (now.wheels < 3) {
			toBall();
		}
	}
	n_++;
	return in;
}

In Driver::next(const Look& now) {
	if (move_ != Move::Half && move_ != Move::Speed) return fly(now);
	In in;
	const bool half = move_ == Move::Half;
	const float side = static_cast<float>(side_);
	V3 aim = way_;
	if (ball_) aim = flat({now.ball.x - now.pos.x, now.ball.y - now.pos.y, 0.f});
	if (!half) in.throttle = 1.f, in.boost = true;
	else in.throttle = at_ <= Jump ? -1.f : 1.f;
	switch (at_) {
	case Go:
		if (n_ + 1 >= run_) {
			go(Jump);
			return in;
		}
		break;
	case Jump:
		in.jump = n_ < kJumpTicks;
		if (n_ + 1 >= kJumpTicks + kGapTicks) {
			go(Flip);
			air_ = 0;
			return in;
		}
		break;
	case Flip:
		in.jump = n_ < 2;
		if (half) in.pitch = 1.f;
		else in.pitch = -.72f, in.yaw = .6f * side;
		air_++;
		if (n_ + 1 >= (half ? kHalfCancel : kSpeedCancel)) {
			go(Cancel);
			return in;
		}
		break;
	case Cancel:
		in.pitch = half ? -1.f : 1.f;
		air_++;
		if (n_ + 1 >= (half ? 3 : 7)) {
			go(Roll);
			return in;
		}
		break;
	case Roll:
		air_++;
		in.roll = side;
		in.pitch = half ? -1.f : air_ < 42 ? 1.f : .5f;
		if (half ? now.u.z > .4f && n_ > 8 : air_ > 70 || (now.wheels >= 3 && air_ > 40)) {
			go(Land);
			level(now, aim, &in);
			return in;
		}
		break;
	default:
		in.throttle = 1.f, in.boost = true;
		if (now.wheels >= 3 && air_ > 12) {
			if (!down_) go(ball_ && goal_ == Goal::Ball ? Ball : Land);
			in.steer = steerTo(now, aim), in.yaw = in.steer, in.slide = down_ < 8;
			down_++;
		} else {
			air_++;
			level(now, aim, &in);
		}
	}
	n_++;
	return in;
}

// ------------------------------------------------------------------ the judge

void Judge::begin(const Lesson& l, const Spot& s, int side) {
	*this = Judge{};
	l_ = l;
	const V3 nose = yawDir(s.yaw);
	way_ = l.move == Move::Half ? V3{-nose.x, -nose.y, 0.f} : nose;
	ball0_ = s.ball;
	side_ = s.side ? s.side : side < 0 ? -1 : 1;
	was_ = true;  // a jump held from before is no jump
}

void Judge::miss(Fault f, Step s, float was) {
	if (v_.fault != Fault::None) return;  // the first one is the cause of the rest
	v_.fault = f, v_.where = s, v_.was = was;
	v_.grade[s] = Grade::Bad;
}

void Judge::finish() {
	if (ended_) return;
	ended_ = true;
	m_.end = t_;
	v_.clean = v_.fault == Fault::None;
}

void Judge::step(const Look& now, const In& in) {
	if (v_.over) return;
	const bool half = l_.move == Move::Half, press = in.jump && !was_;
	was_ = in.jump;
	const float speed = std::sqrt(dot(now.vel, now.vel));
	if (ended_) {
		// a moment more: one sees what came of it
		tail_ += now.dt;
		if (tail_ >= (v_.clean ? .3f : .45f)) v_.over = true;
		t_ += now.dt;
		return;
	}
	m_.top = std::max(m_.top, speed), m_.high = std::max(m_.high, now.pos.z);
	if (!half && in.boost) boosted_ += now.dt;
	if (l_.move == Move::Aerial || l_.move == Move::Wall || l_.move == Move::Reset) {
		l_.move == Move::Aerial ? aerial(now, in, press) : l_.move == Move::Wall ? wall(now, in, press) : reset(now, in, press);
		t_ += now.dt;
		return;
	}
	const float cancelled = half ? -in.pitch : in.pitch;

	if (at_ == Go) {
		const Window w = windowOf(l_.move, Jump);
		if (press && now.wheels >= 1) {
			m_.jump = t_;
			grade(Go, Grade::Good);
			grade(Jump, by(w, t_));
			if (!half && boosted_ < t_ * .6f - .05f) miss(Fault::NoBoost, Go);
			if (v_.grade[Jump] == Grade::Bad) {
				if (t_ < w.okFrom) grade(Jump, Grade::Ok);  // a little early costs next to nothing
				else miss(Fault::JumpLate, Jump, t_);
			}
			at_ = Flip;
		} else if (t_ > (half ? 2.2f : 1.5f)) {
			miss(Fault::NoJump, Jump), finish();
		}
	} else if (at_ == Flip) {
		const float since = t_ - m_.jump;
		if (press && now.wheels < 3 && since <= kFlipReach + .2f) {
			const float side = sideOf(in);
			if (std::fabs(in.pitch) + std::fabs(side) < kPressed) {
				miss(Fault::DoubleJump, Flip), finish();
			} else {
				m_.flip = t_;
				m_.angle = std::atan2(side, -in.pitch) * kDeg;
				const float a = std::fabs(m_.angle), d = half ? 180.f - a : a;
				if (half) {
					grade(Flip, d <= 15.f ? Grade::Good : d <= 32.f ? Grade::Ok : Grade::Bad);
					if (d > 32.f) miss(Fault::FlipCrooked, Flip, d);
				} else {
					grade(Flip, a >= 28.f && a <= 52.f ? Grade::Good : a >= 20.f && a <= 64.f ? Grade::Ok : Grade::Bad);
					if (a < 20.f) miss(Fault::FlipStraight, Flip, a);
					else if (a > 64.f) miss(Fault::FlipSide, Flip, a);
					side_ = side < 0.f ? -1 : 1;  // (to the other side it works from everywhere, too)
				}
				const Grade wait = by(windowOf(l_.move, Flip), since);
				if (wait == Grade::Bad && since > .3f) miss(Fault::FlipLate, Flip, since);
				else if (wait == Grade::Ok && v_.grade[Flip] == Grade::Good) grade(Flip, Grade::Ok);
				at_ = Cancel;
			}
		} else if (since > .25f && now.wheels >= 3) {
			miss(Fault::NoFlip, Flip), finish();
		} else if (since > kFlipReach + .4f) {
			miss(Fault::NoFlip, Flip), finish();
		}
	} else {
		const float since = t_ - m_.flip;
		const bool crash = since > .25f && now.wheels < 3 && now.pos.z < 62.f && std::fabs(now.vel.z) < 90.f && now.u.z < .55f;
		if (m_.cancel < 0.f && cancelled > kPressed) {
			m_.cancel = t_;
			const Window w = windowOf(l_.move, Cancel);
			grade(Cancel, by(w, since));
			if (v_.grade[Cancel] == Grade::Bad) miss(since < w.okFrom ? Fault::CancelEarly : Fault::CancelLate, Cancel, since);
		}
		if (m_.cancel >= 0.f && t_ - m_.cancel < .3f) {
			held_ += cancelled > .15f ? now.dt : 0.f;
			m_.cancelHeld = held_ / std::max(now.dt, t_ - m_.cancel + now.dt);
		}
		if (m_.roll < 0.f && std::fabs(in.roll) > .25f && m_.cancel >= 0.f) {
			m_.roll = t_;
			const Window w = windowOf(l_.move, Roll);
			grade(Roll, by(w, since));
			if (!half && in.roll * static_cast<float>(side_) < 0.f) {
				if (l_.goal != Goal::Cancel) miss(Fault::RollWrong, Roll);
			} else if (v_.grade[Roll] == Grade::Bad && l_.goal != Goal::Cancel) {
				miss(Fault::RollLate, Roll, since);
			}
		}
		const Window cw = windowOf(l_.move, Cancel);
		if (m_.cancel < 0.f && since > std::max(.55f, cw.okTo + .2f)) miss(Fault::NoCancel, Cancel), finish();
		if (!ended_ && l_.goal == Goal::Cancel && m_.cancel >= 0.f && t_ - m_.cancel >= .28f) {
			if (m_.cancelHeld < .7f) miss(Fault::LetGo, Cancel);
			finish();
		}
		at_ = m_.cancel < 0.f ? Cancel : m_.roll < 0.f && l_.goal != Goal::Cancel && m_.land < 0.f ? Roll : Land;

		if (!ended_ && l_.goal != Goal::Cancel) {
			// down on its wheels?
			down_ = now.wheels >= 3 && now.u.z > .7f && since > .25f ? down_ + now.dt : 0.f;
			flat_ = crash ? flat_ + now.dt : 0.f;
			if (m_.land < 0.f && down_ >= .025f) {
				m_.land = t_;
				m_.off = std::fabs(across(way_, now.f));
				if (m_.cancel < 0.f) miss(Fault::NoCancel, Cancel);
				else if (m_.cancelHeld < .55f) miss(Fault::LetGo, Cancel);
				if (half && m_.roll < 0.f) miss(Fault::NoRoll, Roll);
				// the nose points back to where it came from: it did not come round, or went on too far
				if (half && m_.off > 70.f) miss(m_.cancel - m_.flip < .34f ? Fault::CancelEarly : Fault::CancelLate, Cancel, m_.cancel - m_.flip);
				grade(Land, m_.off <= (half ? 20.f : 14.f) ? Grade::Good : m_.off <= (half ? 40.f : 30.f) ? Grade::Ok : Grade::Bad);
				if (v_.grade[Land] == Grade::Bad) miss(Fault::Crooked, Land, m_.off);
				if (!half && m_.roll < 0.f && v_.grade[Roll] == Grade::None) grade(Roll, Grade::Ok);  // it can work without: not a miss
				if (l_.goal == Goal::Land) finish();
			}
			if (m_.land < 0.f && flat_ > .22f) {
				if (m_.roll < 0.f) miss(Fault::NoRoll, Roll);
				miss(Fault::Roof, Land), finish();
			}
			if (!ended_ && l_.goal == Goal::Speed && m_.land >= 0.f) {
				if (now.wheels >= 3 && dot(now.vel, way_) >= 1400.f) v_.time = t_ - m_.jump, finish();
				else if (t_ - m_.land > 1.f) miss(Fault::TooSlow, Land), finish();
			}
			if (!ended_ && m_.land < 0.f && since > 2.6f) miss(now.u.z < .5f ? Fault::Roof : Fault::TooSlow, Land), finish();
			if (m_.land >= 0.f && l_.goal == Goal::Ball) at_ = Ball;
		}
	}

	if (!ended_ && l_.goal == Goal::Ball) {
		const float dx = ball0_.x - now.pos.x, dy = ball0_.y - now.pos.y, gap = std::sqrt(dx * dx + dy * dy);
		near_ = std::min(near_, gap);
		if (now.hit) {
			v_.time = t_;
			grade(Ball, Grade::Good);
			if (m_.flip < 0.f) miss(Fault::NoFlip, Flip);
			else if (m_.cancel < 0.f) miss(Fault::NoCancel, Cancel);
			finish();
		} else if (gap > near_ + 260.f && near_ < 1500.f) {
			miss(Fault::MissedBall, Ball), finish();
		} else if (t_ > 5.f) {
			miss(near_ > 1500.f ? Fault::TooSlow : Fault::MissedBall, Ball), finish();
		}
	}
	t_ += now.dt;
}

/** the ball in the air: hit, or flown past. `since`: how long the car is in the air. true: the run is over */
bool Judge::toBall(const Look& now, float since) {
	const float gap = gap3(now.pos, ball0_);
	near_ = std::min(near_, gap);
	if (now.hit) {
		v_.time = t_;
		grade(Ball, Grade::Good);
		finish();
		return true;
	}
	const bool landed = since > .7f && now.wheels >= 3, past = gap > near_ + 220.f && near_ < 1100.f && since > .5f;
	if (!past && !landed && t_ < 5.5f) return false;
	// what it was: never got up there, never boosted, or looked somewhere else
	if (m_.fly < 0.f) miss(Fault::BoostLate, Fly);
	else if (m_.high < ball0_.z - 230.f) miss(m_.nose < 8.f && l_.move == Move::Aerial ? Fault::FlatNose : Fault::TooLow, Fly);
	miss(Fault::MissedBall, Ball), finish();
	return true;
}

void Judge::aerial(const Look& now, const In& in, bool press) {
	const Window hold = windowOf(l_.move, Jump);
	const float stick = std::fabs(in.pitch) + std::fabs(sideOf(in));
	if (at_ == Go) {
		if (press && now.wheels >= 1) m_.jump = t_, grade(Go, Grade::Good), at_ = Jump;
		else if (t_ > 2.2f) miss(Fault::NoJump, Jump), finish();
		return;
	}
	const float since = t_ - m_.jump;
	if (m_.fly < 0.f && in.boost) m_.fly = t_;
	if (at_ == Jump) {
		// it counts until it is let go
		if (in.jump) m_.hold = since + now.dt;
		if (!in.jump || since > .2f) at_ = Second, grade(Jump, in.jump ? Grade::Good : by(hold, m_.hold));
		return;
	}
	if (at_ == Second) {
		if (press && now.wheels < 3) {
			m_.second = t_;
			if (m_.hold < hold.okFrom) miss(Fault::JumpShort, Jump, m_.hold);
			if (stick >= kPressed) {
				miss(Fault::Backflip, Second), finish();
				return;
			}
			const Window w = windowOf(l_.move, Second);
			grade(Second, by(w, since));
			if (since > w.okTo) miss(Fault::SecondLate, Second, since);
			at_ = Fly;
		} else if (since > 1.5f || (since > .5f && now.wheels >= 3)) {
			miss(Fault::NoSecond, Second), finish();
		}
		return;
	}
	const float after = t_ - m_.second;
	if (m_.nose == 0.f && after >= .2f) {
		m_.nose = std::asin(clamp(now.f.z)) * kDeg + .01f;
		// without the nose up all the boost goes along the ground
		if (m_.nose < 13.f) miss(Fault::FlatNose, Jump);
		if (l_.goal == Goal::Second) finish();
	}
	if (l_.goal == Goal::Second) return;
	const Window w = windowOf(l_.move, Fly);
	if (v_.grade[Fly] == Grade::None) {
		if (m_.fly >= 0.f) grade(Fly, by(w, std::max(0.f, m_.fly - m_.second)));
		if (m_.fly < 0.f ? after > w.okTo : m_.fly - m_.second > w.okTo) miss(Fault::BoostLate, Fly, after), finish();
		if (ended_) return;
	}
	if (after > .35f) at_ = l_.goal == Goal::Ball ? Ball : Fly;
	if (l_.goal == Goal::Height) {
		if (now.pos.z >= 760.f) {
			v_.time = since;
			if (since > 1.45f) miss(Fault::TooLow, Fly);
			finish();
		} else if (since > 1.9f || (after > .5f && now.wheels >= 3)) {
			miss(Fault::TooLow, Fly), finish();
		}
	} else {
		toBall(now, since);
	}
}

/** up the side wall and off it; true: in the air */
bool Judge::wallJump(const Look& now, bool press) {
	if (at_ != Go) return true;
	const bool on = now.wheels >= 3 && std::fabs(now.u.x) > .9f;
	if (press && now.wheels >= 1) {
		m_.jump = t_;
		grade(Go, Grade::Good);
		grade(Jump, now.pos.z >= 270.f && now.pos.z <= 760.f ? Grade::Good : Grade::Ok);
		if (!on || now.pos.z < 200.f) miss(Fault::JumpLow, Jump), finish();
		else if (now.pos.z > 1050.f) miss(Fault::JumpHigh, Jump), finish();
		at_ = Turn;
	} else if (now.pos.z > 1250.f || t_ > 3.5f) {
		miss(Fault::NoJump, Jump), finish();
	}
	return false;
}

void Judge::wall(const Look& now, const In& in, bool press) {
	if (!wallJump(now, press)) return;
	const float since = t_ - m_.jump;
	if (in.roll * static_cast<float>(side_) < -.25f && m_.turn < 0.f) wrong_ += now.dt;
	// upright: the roof up and both sides level, also with the nose high
	if (m_.turn < 0.f && now.u.z > .25f && std::fabs(now.r.z) < .45f && since > .15f) {
		m_.turn = t_;
		grade(Turn, by(windowOf(l_.move, Turn), since));
		if (v_.grade[Turn] == Grade::Bad) miss(wrong_ > .25f ? Fault::TurnWrong : Fault::TurnLate, Turn, since);
		if (l_.goal == Goal::Upright) finish();
	}
	const float off = between({now.ball.x - now.pos.x, now.ball.y - now.pos.y, now.ball.z - now.pos.z}, now.f);
	// (the nose belongs where the ring has it, which is above the ball as long as the car has to climb; or right at the ball)
	if (since > .2f && in.boost && (off < 32.f || between(pushTo(now, now.ball), now.f) < 32.f)) {
		if (m_.fly < 0.f) m_.fly = t_;
		aimed_ += now.dt;
	}
	if (ended_) return;
	if (m_.turn < 0.f && (since > 1.7f || (since > .6f && now.wheels >= 3))) {
		miss(wrong_ > .25f ? Fault::TurnWrong : Fault::NoTurn, Turn), finish();
		return;
	}
	if (m_.turn >= 0.f) at_ = aimed_ >= .15f && l_.goal == Goal::Ball ? Ball : Fly;
	if (l_.goal == Goal::Nose) {
		if (m_.turn >= 0.f && aimed_ >= .3f) grade(Fly, Grade::Good), finish();
		else if (since > 2.f || (since > .6f && now.wheels >= 3)) miss(boosted_ < .25f ? Fault::BoostLate : Fault::NoseOff, Fly), finish();
	} else if (l_.goal == Goal::Ball) {
		if (m_.fly >= 0.f && v_.grade[Fly] == Grade::None) grade(Fly, m_.fly - m_.jump < 1.f ? Grade::Good : Grade::Ok);
		if (now.hit && m_.turn < 0.f) miss(Fault::NoTurn, Turn);
		toBall(now, since);
	}
}

/** the setup: the ball goes up the wall and off it, the car gets its room and jumps. true: in the air */
bool Judge::carry(const Look& now, const In& in, bool press) {
	if (at_ == Go) {
		if (in.throttle > .3f) grade(Go, Grade::Good);
		if (t_ > .25f) at_ = Push;
	}
	const float gap = gap3(now.pos, now.ball);
	if (at_ == Go || at_ == Push) {
		if (carried(now)) {
			m_.push = t_;
			grade(Push, Grade::Good);
			at_ = Brake;
		} else if (press) {
			miss(Fault::JumpLow, Jump), finish();
		} else if (t_ > 3.f || (t_ > .8f && gap > 750.f)) {
			miss(Fault::NoPush, Push), finish();
		}
		return false;
	}
	const float since = t_ - m_.push;
	if (!weighed_ && since >= .03f) {
		weighed_ = true;
		// how the ball flies now, against how it should
		const V3 g = goodCarry(side_), v = now.ballVel;
		const float off = long3({v.x - g.x, v.y - g.y, v.z - g.z});
		grade(Push, off < 330.f ? Grade::Good : off < 620.f ? Grade::Ok : Grade::Bad);
		if (off >= 620.f) miss(long3(v) > long3(g) ? Fault::PushHard : Fault::PushSoft, Push), finish();
		return false;
	}
	if (m_.brake < 0.f && (in.throttle < .05f || in.slide)) m_.brake = t_;
	if (press && now.wheels >= 1) {
		m_.jump = t_;
		grade(Brake, m_.brake >= 0.f ? Grade::Good : Grade::Ok);
		grade(Jump, by(windowOf(l_.move, Jump), since));
		at_ = Turn;
	} else if (since > .9f) {
		miss(Fault::TooFar, Jump), finish();
	}
	return false;
}

void Judge::reset(const Look& now, const In& in, bool press) {
	const bool setup = l_.place == Place::Carry;
	if (setup && m_.jump < 0.f) return void(carry(now, in, press));
	if (at_ == Go) at_ = l_.place == Place::Under ? Touch : Turn, grade(Go, Grade::Good), pilot_.begin(l_.place == Place::Under ? 1.f : .15f);
	const float since = setup ? t_ - m_.jump : t_;
	const float gap = gap3(now.pos, now.ball);
	if (setup && since < .17f) return;
	if (v_.grade[Jump] != Grade::None && near_ > 1e8f) {
		// off the wall: is there room to turn over, and is the ball still within reach?
		if (gap < 200.f) miss(Fault::TooClose, Brake);
		else if (gap > 560.f) miss(Fault::TooFar, Jump);
		if (v_.fault != Fault::None || l_.goal == Goal::Carry) {
			finish();
			return;
		}
		near_ = gap;
	}
	if (m_.touch < 0.f) {
		pilot_.fly(now);
		if (m_.fly < 0.f && in.boost) m_.fly = t_, grade(Fly, Grade::Good);
		if (m_.turn < 0.f && now.u.z < -.35f) {
			m_.turn = t_;
			if (asks(l_, Turn)) grade(Turn, Grade::Good);  // (late is only wrong when the ball is missed by it)
		}
		at_ = pilot_.coasts() || l_.place == Place::Under ? Touch : m_.turn >= 0.f ? Fly : Turn;
		if (now.touch >= 3 && since > .2f && now.pos.z > 150.f && std::fabs(now.pos.x) < 3950.f) {
			m_.touch = t_;
			grade(Touch, Grade::Good);
			at_ = Shot;
			if (press) miss(Fault::FlipEarly, Shot, 0.f), finish();
			if (l_.goal == Goal::Touch) finish();
			return;
		}
		if (press && since > .3f) {
			miss(Fault::FlipEarly, Touch), finish();
			return;
		}
		// (touched by something else than the wheels: the ball no longer flies as it did; "hit" is set since the setup)
		const V3 knock{now.ballVel.x - flew_.x, now.ballVel.y - flew_.y, now.ballVel.z - flew_.z};
		if (hitFor_ > 0.f || (long3(flew_) > 1.f && gap < 220.f && long3(knock) > 40.f)) hitFor_ += now.dt;
		flew_ = now.ballVel;
		near_ = pilot_.coasts() ? std::min(near_, gap) : gap;  // (at first the ball gets away, and has to)
		const bool past = gap > near_ + 190.f || gap > 1100.f;
		if (hitFor_ > .14f || past || now.pos.z < 60.f || since > 3.2f) {
			if (m_.fly < 0.f && asks(l_, Fly)) miss(Fault::BoostLate, Fly);
			else if (m_.turn < 0.f && asks(l_, Turn)) miss(now.u.z < .3f ? Fault::TurnLate : Fault::NoTurn, Turn);
			else if (hitFor_ > 0.f) miss(Fault::BodyTouch, Touch);
			miss(Fault::NoReset, Touch), finish();
		}
		return;
	}
	const float after = t_ - m_.touch;
	if (m_.shot < 0.f) {
		if (press) {
			// with the wheels still on the ball it is a jump off it, no flip
			if (now.touch >= 3 || after < .02f) {
				miss(Fault::FlipEarly, Shot, after), finish();
				return;
			}
			const float a = std::fabs(std::atan2(sideOf(in), -in.pitch)) * kDeg;
			const Window w = windowOf(l_.move, Shot);
			m_.shot = t_, m_.angle = a;
			grade(Shot, a > 62.f ? Grade::Bad : std::max(a <= 35.f ? Grade::Good : Grade::Ok, by(w, after)));
			if (std::fabs(in.pitch) + std::fabs(sideOf(in)) < kPressed || a > 62.f) miss(Fault::ShotCrooked, Shot, a), finish();
			else if (after > w.okTo) miss(Fault::ShotLate, Shot, after);
			flew_ = now.ballVel, hitFor_ = 0.f;
			at_ = Ball;
		} else if (after > 1.3f || now.pos.z < 60.f) {
			miss(Fault::NoShot, Shot), finish();
		}
		return;
	}
	// the flip gave the ball a push: it no longer flies as gravity alone would have it
	const float since2 = t_ - m_.shot;
	const V3 push{now.ballVel.x - flew_.x, now.ballVel.y - flew_.y, now.ballVel.z - flew_.z + kGravity * since2};
	hitFor_ = since2 > .03f && long3(push) > 150.f ? hitFor_ + now.dt : 0.f;
	if (hitFor_ > .05f) {
		float x = 0.f;
		v_.time = t_;
		v_.goal = intoGoal(now.ball, now.ballVel, &x);
		grade(Ball, v_.goal ? Grade::Good : std::fabs(x) < 1700.f ? Grade::Ok : Grade::Bad);
		if (v_.grade[Ball] == Grade::Bad) miss(Fault::WideShot, Ball);
		finish();
	} else if (since2 > 1.f || now.pos.z < 40.f) {
		miss(Fault::MissedBall, Ball), finish();
	}
}

// ------------------------------------------------------------------ the coach

int needed(int stage) {
	static const int n[] = {1, 2, 2, 3};
	return stage < 0 || stage >= kStages ? 0 : n[stage];
}
float stagePace(int stage) { return stage <= 1 ? .4f : stage == 2 ? .7f : 1.f; }

Json Settings::json() const {
	Json j = Json::object();
	j.set("mode", static_cast<int>(mode)), j.set("slow", slow), j.set("side", side), j.set("wait", wait), j.set("ghost", ghost), j.set("inputs", inputs);
	return j;
}
void Settings::read(const Json& j) {
	if (j["mode"].isNumber()) mode = static_cast<Mode>(std::max(0, std::min(kModes - 1, j["mode"].asInt())));
	if (j["slow"].isNumber()) slow = std::max(10, std::min(90, j["slow"].asInt()));
	if (j["side"].isNumber()) side = j["side"].asInt() < 0 ? -1 : 1;
	if (j["wait"].isNumber()) wait = std::max(0, std::min(3, j["wait"].asInt()));
	if (j.has("ghost")) ghost = j["ghost"].asBool(ghost);
	if (j.has("inputs")) inputs = j["inputs"].asBool(inputs);
}

void Trainer::start(int l, int64_t now) {
	tried_ = cleaned_ = 0;
	menu_ = leave_ = false;
	pick(l, now);
}

void Trainer::pick(int l, int64_t now) {
	lesson_ = std::max(0, std::min(kLessons - 1, l));
	same_ = 0, last_ = Fault::None, lastRun_ = Last{};
	demo_ = demoNext_ = false;
	told_ = true;
	ready(now);
}

int Trainer::side() const {
	if (spot_.side) return spot_.side;
	return guided() || demo_ ? driver_.side() : phase_ == Phase::Off || phase_ == Phase::Ready ? settings.side : judge_.side();
}

bool Trainer::guided() const { return settings.mode == Mode::Steps || (settings.mode == Mode::Coach && progress_[lesson_].stage == 0); }

float Trainer::help() const {
	if (settings.mode != Mode::Coach || demo_ || guided()) return 0.f;
	const int stage = progress_[lesson_].stage;
	return stage == 1 ? .65f : stage == 2 ? .35f : 0.f;
}

/** what the player does, and the coach's share of it: only the turning in the air and how long the boost is on */
In Trainer::assist(const Look& now, const In& mine) {
	const Move m = current().move;
	hints_ = false;
	if (now.wheels >= 3 || (m != Move::Aerial && m != Move::Wall && m != Move::Reset)) return mine;
	const Step s = judge_.at();
	In right;
	if (m == Move::Reset) {
		if (s != Turn && s != Fly && s != Touch) return mine;
		right = pilot_.fly(now);
	} else {
		if (s != Turn && s != Fly && s != Ball) return mine;
		const V3 n = pushTo(now, now.ball);
		turnTo(now, n, {0, 0, 1}, &right);
		right.boost = true;
	}
	hints_ = true, hintX_ = right.yaw, hintY_ = -right.pitch, hintBoost_ = right.boost;
	const float l = std::sqrt(hintX_ * hintX_ + hintY_ * hintY_), h = help();
	if (l > 1.f) hintX_ /= l, hintY_ /= l;
	// (who does nothing is not flown there)
	const bool acts = mine.boost || std::fabs(mine.pitch) + std::fabs(mine.yaw) + std::fabs(mine.roll) > .3f;
	if (m == Move::Reset) pilot_.boosted(mine.boost);
	if (h <= 0.f || !acts) return mine;
	In in = mine;
	in.pitch += (right.pitch - mine.pitch) * h, in.yaw += (right.yaw - mine.yaw) * h, in.roll += (right.roll - mine.roll) * h;
	if (m == Move::Reset) in.boost = mine.boost && (right.boost || h < .5f), pilot_.boosted(in.boost);
	return in;
}

void Trainer::ready(int64_t now) {
	if (current().place == Place::AnyKickoff || current().place == Place::AnyRunway || current().place == Place::AnySide) {
		// another one each time, in no order
		dice_ = dice_ * 1103515245u + 12345u;
		int k = static_cast<int>((dice_ >> 16) % 5);
		if (k == kick_) k = (k + 1) % 5;
		kick_ = k;
	}
	spot_ = spotFor(current(), settings.side, kick_);
	judge_.begin(current(), spot_, settings.side);
	driver_.begin(current(), spot_, settings.side);
	phase_ = Phase::Ready;
	at_ = now;
	place_ = true;
	frozen_ = false;
	demo_ = demoNext_;
	demoNext_ = false;
	up_ = downed_ = done_ = false;
	run_ = 0.f, boost_ = spot_.boost, pads_ = 0;
	throw_ = thrownYet_ = hints_ = false;
	pilot_.begin(current().place == Place::Under ? 1.f : .15f, help() > 0.f, true), calmed_ = false;
	jumpWas_ = true, pressed_ = false;
}

bool Trainer::goes(const In& in) const { return doesIt(wantOf(current(), Go, settings.side), in, false); }

/** the player rolls to the side they like */
bool Trainer::eitherSide() const { return !spot_.side && (current().move == Move::Half || current().move == Move::Reset); }

Want Trainer::want() const {
	Want w = wantOf(current(), now(), side());
	if (hints_ && (w.step == Fly || w.step == Touch || (w.step == Ball && current().move != Move::Reset))) w.stick = true, w.x = hintX_, w.y = hintY_;
	// (the light goes out when it has boosted enough; step by step it is what the player has to hold)
	if (hints_ && !waits() && current().move == Move::Reset && (w.step == Turn || w.step == Fly || w.step == Touch)) w.boost = hintBoost_;
	return w;
}

bool Trainer::ballHeld(bool hit) const {
	switch (spot_.ballIs) {
	case BallIs::Away: return true;
	case BallIs::Hangs: return !hit;
	default: return false;
	}
}

float Trainer::pace() const {
	if (menu_) return 0.f;
	if (phase_ != Phase::Run) return 1.f;
	if (frozen_) return 0.f;
	const float slow = static_cast<float>(settings.slow) / 100.f;
	if (demo_) return settings.mode == Mode::Full ? 1.f : std::min(.5f, settings.mode == Mode::Coach ? .4f : slow);
	switch (settings.mode) {
	case Mode::Coach: return stagePace(progress_[lesson_].stage);
	case Mode::Steps:
	case Mode::Slow: return slow;
	case Mode::Moves:
		if (spot_.air) return slow;
		return judge_.marks().jump >= 0.f && judge_.marks().land < 0.f && judge_.marks().end < 0.f ? slow : 1.f;
	default: return 1.f;
	}
}

Step Trainer::now() const {
	if (phase_ == Phase::Ready) return Go;
	const Step s = guided() || demo_ ? driver_.at() : judge_.at();
	const std::vector<Step>& all = stepsOf(current());
	// while the run-up lasts the next thing is the jump (or the turn, when it begins in the air)
	if (s == Go) return phase_ == Phase::Run && !(guided() || demo_) ? all[1] : Go;
	return asks(current(), s) ? s : all.back();
}

void Trainer::frame(int64_t now, const In& mine) {
	pressed_ = pressed_ || (mine.jump && !jumpWas_);
	jumpWas_ = mine.jump;
	if (menu_ || phase_ == Phase::Off) {
		pressed_ = false;
		if (menu_) menuStick(mine, now);
		return;
	}
	if (phase_ == Phase::Ready) {
		pressed_ = false;
		const int64_t wait = demo_ ? 700 : static_cast<int64_t>(kReadyMs);
		if (now - at_ >= wait && (demo_ || goes(mine))) phase_ = Phase::Run, at_ = now;
	} else if (phase_ == Phase::Run) {
		if (frozen_ && doesIt(want(), mine, pressed_)) {
			frozen_ = false;
			if ((driver_.at() == Roll || driver_.at() == Turn) && eitherSide() && want().roll) driver_.side(mine.roll < 0.f ? -1 : 1);
		}
		if (judge_.verdict().over) result(now);
	} else if (phase_ == Phase::Result) {
		static const int64_t waits[] = {250, 900, 2000, INT64_MAX / 4};
		int64_t wait = waits[settings.wait];
		if (demo_) wait = std::min<int64_t>(wait, 900);
		else if (up_ || done_) wait = std::max<int64_t>(wait, 1500);
		if (now - at_ >= wait) {
			if (done_ && settings.mode == Mode::Coach && lesson_ + 1 < kLessons) pick(lesson_ + 1, now);
			else ready(now);
		}
	}
}

In Trainer::step(const Look& look, const In& mine) {
	if (phase_ == Phase::Off) return mine;
	if (menu_ || phase_ == Phase::Ready) return In{};
	if (phase_ == Phase::Result) return guided() || demo_ ? driver_.next(look) : mine;
	In in = mine;
	if (demo_ || guided()) {
		if (!demo_) {
			// the hand: it does each move right, but only when the player does it, and only while it is held
			const Step s = driver_.at();
			const Want w = wantOf(current(), s, driver_.side());
			const bool hold = (s == Cancel || s == Roll || s == Turn || s == Fly || driver_.holds()) && !doesIt(w, mine, pressed_);
			const bool begin = driver_.fresh() && s != Go && s != Ball && !doesIt(w, mine, pressed_);
			const bool past = !asks(current(), s);
			if ((hold || begin) && !past && !judge_.verdict().clean && judge_.marks().end < 0.f) {
				frozen_ = true;
				In still;
				still.throttle = look.wheels >= 3 ? (current().move == Move::Half && s <= Jump ? -1.f : 1.f) : 0.f;
				return still;
			}
			if ((s == Roll || s == Turn) && driver_.fresh() && eitherSide()) driver_.side(mine.roll < 0.f ? -1 : 1);
			if (driver_.fresh()) pressed_ = false;
		}
		in = driver_.next(look);
	}
	pressed_ = false;
	// a kickoff has 33 boost and what lies on the way
	if (spot_.boost < 99.f) {
		for (unsigned i = 0; i < sizeof kPads / sizeof kPads[0]; i++) {
			const float dx = look.pos.x - kPads[i].x, dy = look.pos.y - kPads[i].y;
			if (!(pads_ >> i & 1u) && dx * dx + dy * dy < 160.f * 160.f) pads_ |= 1u << i, boost_ = std::min(100.f, boost_ + 12.f);
		}
		if (boost_ <= 0.f) in.boost = false;
		if (in.boost) boost_ = std::max(0.f, boost_ - 33.3f * look.dt);
	}
	// behind a flying ball only boost pushes the car (the throttle would a little, and nobody expects that)
	if (current().move == Move::Reset && look.wheels < 3) in.throttle = 0.f;
	judge_.step(look, in);
	if (!demo_ && !guided()) in = assist(look, in);
	else hints_ = look.wheels < 3 && current().move != Move::Half && current().move != Move::Speed, hintX_ = in.yaw, hintY_ = -in.pitch, hintBoost_ = in.boost;
	if (spot_.ballIs == BallIs::Flies && !thrownYet_) throw_ = thrownYet_ = true, thrown_ = spot_.ballVel;
	if (current().move == Move::Reset && look.wheels == 0 && judge_.marks().touch < 0.f && judge_.marks().end < 0.f && (spot_.air ? run_ > .05f : judge_.marks().jump >= 0.f && judge_.t() - judge_.marks().jump > .2f)) {
		// as long as the coach helps the ball comes to meet the car a little: what makes the flip reset so hard is that the
		// ball is always before it after the jump, and something of the way sideways is left over at the end
		const Pilot& way = demo_ || guided() ? driver_.pilot() : pilot_;
		const float h = demo_ || guided() ? 1.f : std::min(1.f, help() * 1.5f);
		if (h > 0.f && way.left() > .03f) throw_ = true, thrown_ = goodFlight(look, way, h);
	}
	if (const float touch = judge_.marks().touch; touch >= 0.f && judge_.marks().shot < 0.f && current().goal == Goal::Ball && current().move == Move::Reset && (look.touch == 0 ? judge_.t() - touch >= .015f : look.touch < 3 && judge_.t() - touch >= .06f)) {
		// the wheels were on the ball: as long as the coach helps it does not jump away, it stays where the flip meets it
		const float h = demo_ || guided() ? 1.f : std::min(1.f, help() * 1.5f);
		const V3 v = look.ballVel, n = flat(look.f), r{look.ball.x - look.pos.x, look.ball.y - look.pos.y, look.ball.z - look.pos.z}, u{v.x - look.vel.x, v.y - look.vel.y, v.z - look.vel.z};
		const V3 to{n.x * tune().lead - r.x, n.y * tune().lead - r.y, tune().pop - r.z};
		// (let go by the wheels it first loses what they gave it, then a soft spring holds it)
		const float stop = calmed_ ? 16.f * look.dt : 1.f, pull = 64.f * look.dt;
		calmed_ = true;
		if (h > 0.f) throw_ = true, thrown_ = {v.x + (to.x * pull - u.x * stop) * h, v.y + (to.y * pull - u.y * stop) * h, v.z + (to.z * pull - u.z * stop) * h};
	}
	if (judge_.struck() && judge_.marks().end < 0.f) {
		// and the shot is drawn to the goal, as long as they still touch
		const float h = demo_ || guided() ? 1.f : help();
		const V3 v = look.ballVel, g = goodShot(look.ball, v);
		if (h > 0.f) throw_ = true, thrown_ = {v.x + (g.x - v.x) * h, v.y + (g.y - v.y) * h, v.z + (g.z - v.z) * h};
	}
	run_ += look.dt;
	return in;
}

void Trainer::result(int64_t now) {
	phase_ = Phase::Result;
	at_ = now;
	up_ = downed_ = done_ = false;
	const Fault f = judge_.verdict().fault;
	// step by step the hand flies: when the ball slips off its wheels that is nobody's miss, it begins anew
	if (!demo_ && guided() && current().move == Move::Reset && (f == Fault::BodyTouch || f == Fault::NoReset || f == Fault::MissedBall || f == Fault::WideShot)) return ready(now);
	if (!demo_) count(now);
}

void Trainer::count(int64_t now) {
	const Verdict& v = judge_.verdict();
	lastRun_ = {true, v, judge_.side(), now};
	Progress& p = progress_[lesson_];
	tried_++, p.tries++;
	told_ = false;
	if (v.clean) {
		cleaned_++, p.clean++;
		same_ = 0, last_ = Fault::None;
		if (!guided()) {
			p.row++;
			p.bestRow = std::max(p.bestRow, p.row);
		}
		p.lost = 0;
		const bool full = settings.mode == Mode::Full || (settings.mode == Mode::Coach && p.stage >= 3);
		if (full && v.time > 0.f && (p.best <= 0.f || v.time < p.best)) p.best = v.time;
		// the coach goes on; the other speeds count for the stage they belong to
		const int of = settings.mode == Mode::Coach ? p.stage : settings.mode == Mode::Steps ? 0 : settings.mode == Mode::Full ? 3 : settings.slow >= 70 ? 2 : 1;
		if (p.stage < kStages && of >= p.stage) {
			if (of > p.stage) p.stage = of, p.won = 0;
			if (++p.won >= needed(p.stage)) {
				p.stage++, p.won = 0;
				up_ = true;
				done_ = p.stage >= kStages;
			}
		}
	} else {
		same_ = v.fault == last_ ? same_ + 1 : 1;
		last_ = v.fault;
		p.row = 0;
		if (settings.mode == Mode::Coach && p.stage > 0 && p.stage < kStages && ++p.lost >= 4) p.stage--, p.won = 0, p.lost = 0, downed_ = true;
	}
}

bool Trainer::takeResult(Json* out) {
	if (told_) return false;
	told_ = true;
	const Verdict& v = judge_.verdict();
	*out = Json::object();
	out->set("lesson", current().id);
	out->set("clean", v.clean);
	out->set("fault", static_cast<int>(v.fault));
	out->set("time", v.time);
	out->set("up", up_), out->set("done", done_);
	out->set("state", json());
	return true;
}

/** the left stick in the menu: a push is one step, held it goes on */
void Trainer::menuStick(const In& in, int64_t now) {
	const float x = std::fabs(in.yaw) > std::fabs(in.steer) ? in.yaw : in.steer, y = -in.pitch;
	const int dir = std::fabs(y) > .6f && std::fabs(y) >= std::fabs(x) ? (y > 0.f ? 1 : 2) : std::fabs(x) > .6f ? (x < 0.f ? 3 : 4) : 0;
	if (stick_ < 0 && dir) return;
	if (dir != stick_) {
		stick_ = dir, stickAt_ = now + 380;
	} else if (!dir || now < stickAt_) {
		return;
	} else {
		stickAt_ = now + 130;
	}
	static const Key keys[] = {Key::kKeys, Key::Up, Key::Down, Key::Left, Key::Right};
	if (dir) menuKey(keys[dir], now);
}

bool Trainer::menuKey(Key k, int64_t now) {
	const int rows = tab_ == 0 ? kPerMove + 1 : static_cast<int>(Option::kOptions);
	switch (k) {
	case Key::Up: row_ = (row_ + rows - 1) % rows; break;
	case Key::Down: row_ = (row_ + 1) % rows; break;
	case Key::TabLeft:
	case Key::TabRight: tab_ ^= 1, row_ = tab_ ? 0 : lesson_ % kPerMove, shelf_ = lesson_ / kPerMove; break;
	case Key::Left:
	case Key::Right:
		if (tab_ == 1) optionTurn(settings, static_cast<Option>(row_), k == Key::Left ? -1 : 1);
		else shelf_ = (shelf_ + (k == Key::Left ? kMoves - 1 : 1)) % kMoves;
		break;
	case Key::Ok:
		if (tab_ == 1) optionTurn(settings, static_cast<Option>(row_), 1);
		else if (row_ >= kPerMove) leave_ = true;
		else menu_ = false, pick(shelf_ * kPerMove + row_, now);
		break;
	case Key::Back:
	case Key::Menu:
		menu_ = false;
		ready(now);  // the run from before is not worth going on with
		break;
	default: break;
	}
	return true;
}

bool Trainer::key(Key k, int64_t now) {
	if (!on()) return false;
	if (menu_) return menuKey(k, now);
	switch (k) {
	case Key::Menu:
		menu_ = true, tab_ = 0, row_ = lesson_ % kPerMove, shelf_ = lesson_ / kPerMove, stick_ = -1;  // (held from driving: not a step)
		return true;
	case Key::Restart:
		ready(now);
		return true;
	case Key::Demo:
		demoNext_ = !demo_;
		ready(now);
		return true;
	case Key::Tempo:
		optionTurn(settings, Option::Mode, 1);
		ready(now);
		return true;
	default: return false;
	}
}

Json Trainer::json() const {
	Json j = Json::object(), p = Json::object();
	for (int i = 0; i < kLessons; i++) {
		const Progress& a = progress_[i];
		if (!a.tries) continue;
		Json o = Json::object();
		o.set("stage", a.stage), o.set("won", a.won), o.set("tries", a.tries), o.set("clean", a.clean), o.set("row", a.row), o.set("bestRow", a.bestRow), o.set("best", a.best);
		p.set(kList[i].id, o);
	}
	j.set("v", 1);
	j.set("lesson", current().id);
	j.set("settings", settings.json());
	j.set("progress", p);
	return j;
}

void Trainer::read(const Json& j) {
	settings.read(j["settings"]);
	if (const int l = lessonById(j["lesson"].str("")); l >= 0) lesson_ = l;
	const auto count = [](const Json& o, const char* k, int most) { return std::max(0, std::min(most, o[k].asInt(0))); };
	for (int i = 0; i < kLessons; i++) {
		const Json& o = j["progress"][kList[i].id];
		if (!o.isObject()) continue;
		Progress& a = progress_[i];
		a = Progress{};
		a.stage = count(o, "stage", kStages), a.won = count(o, "won", 9), a.tries = count(o, "tries", 10000000), a.clean = count(o, "clean", 10000000);
		a.row = count(o, "row", 1000000), a.bestRow = count(o, "bestRow", 1000000);
		const float best = static_cast<float>(o["best"].asNumber(0));
		a.best = best > .3f && best < 20.f ? best : 0.f;
	}
}

// ------------------------------------------------------------------ the menu's settings

std::string modeName(Mode m, bool de) {
	switch (m) {
	case Mode::Coach: return "Coach";
	case Mode::Steps: return de ? "Schritt für Schritt" : "Step by step";
	case Mode::Slow: return de ? "Zeitlupe" : "Slow motion";
	case Mode::Moves: return de ? "Zeitlupe nur beim Flip" : "Slow only for the flip";
	default: return de ? "Volles Tempo" : "Full speed";
	}
}
std::string optionName(Option o, bool de) {
	switch (o) {
	case Option::Mode: return de ? "Tempo" : "Speed";
	case Option::Slow: return de ? "Zeitlupe" : "Slow motion";
	case Option::Side: return de ? "Seite" : "Side";
	case Option::Wait: return de ? "Nächster Versuch" : "Next try";
	case Option::Ghost: return de ? "Geist" : "Ghost";
	case Option::Inputs: return de ? "Stick und Neigung" : "Stick and lean";
	default: return "";
	}
}
std::string optionValue(const Settings& s, Option o, bool de) {
	switch (o) {
	case Option::Mode: return modeName(s.mode, de);
	case Option::Slow: return std::to_string(s.slow) + " %";
	case Option::Side: return s.side < 0 ? (de ? "Links" : "Left") : (de ? "Rechts" : "Right");
	case Option::Wait: {
		static const char *d[] = {"Sofort", "Kurz warten", "Länger warten", "Auf Knopfdruck"}, *e[] = {"At once", "After a moment", "After a while", "By button"};
		return de ? d[s.wait] : e[s.wait];
	}
	case Option::Ghost: return s.ghost ? (de ? "An" : "On") : (de ? "Aus" : "Off");
	case Option::Inputs: return s.inputs ? (de ? "An" : "On") : (de ? "Aus" : "Off");
	default: return "";
	}
}
std::string optionHint(const Settings& s, Option o, bool de) {
	switch (o) {
	case Option::Mode:
		switch (s.mode) {
		case Mode::Coach: return de ? "Erst Schritt für Schritt, dann immer schneller. Er merkt, wann du so weit bist." : "Step by step first, then faster and faster. It knows when you are ready.";
		case Mode::Steps: return de ? "Das Spiel bleibt vor jedem Schritt stehen und wartet auf dich." : "The game stops before every move and waits for you.";
		case Mode::Slow: return de ? "Der ganze Versuch läuft langsam." : "The whole run is slow.";
		case Mode::Moves: return de ? "Anfahren mit vollem Tempo, der Flip langsam." : "Full speed up to the jump, the flip is slow.";
		default: return de ? "Wie im Match. Nur hier zählt deine Bestzeit." : "As in a match. Only here your best time counts.";
		}
	case Option::Slow: return de ? "So schnell läuft das Spiel in der Zeitlupe." : "How fast the game runs in slow motion.";
	case Option::Side: return de ? "Wohin du flippst und rollst." : "Where you flip and roll to.";
	case Option::Wait: return de ? "Wann es nach einem Versuch von vorne losgeht." : "When it starts again after a run.";
	case Option::Ghost: return de ? "Ein zweites Auto fährt neben dir den perfekten Versuch." : "A second car drives the perfect run next to you.";
	case Option::Inputs: return de ? "Was du drückst und wie das Auto liegt, unten links." : "What you press and how the car lies, bottom left.";
	default: return "";
	}
}
void optionTurn(Settings& s, Option o, int by) {
	switch (o) {
	case Option::Mode: s.mode = static_cast<Mode>((static_cast<int>(s.mode) + by + kModes) % kModes); break;
	case Option::Slow: s.slow = s.slow + by * 5 > 90 ? 15 : s.slow + by * 5 < 15 ? 90 : s.slow + by * 5; break;
	case Option::Side: s.side = s.side < 0 ? 1 : -1; break;
	case Option::Wait: s.wait = (s.wait + by + 4) % 4; break;
	case Option::Ghost: s.ghost = !s.ghost; break;
	case Option::Inputs: s.inputs = !s.inputs; break;
	default: break;
	}
}

// ------------------------------------------------------------------ the recorded runs

namespace {
struct Rec {
	int16_t px, py, pz, fx, fy, fz, ux, uy, uz;
	int8_t throttle, pitch, yaw, roll;
	uint8_t keys;
};
#include "mech_ghost.inl"
}  // namespace

float ghostJumps(int track) {
	if (track < 0 || track >= kGhosts) return 0.f;
	for (int i = 0; i < kGhost[track].n; i++)
		if (kGhost[track].at[i].keys & 1) return static_cast<float>(i) / 30.f;
	return 0.f;
}

bool ghostAt(int track, float t, int side, Frame* out) {
	*out = Frame{};
	if (track < 0 || track >= kGhosts || kGhost[track].n < 2) return false;
	const GhostRun& g = kGhost[track];
	const float at = std::max(0.f, t) * 30.f, last = static_cast<float>(g.n - 1);
	const int i = static_cast<int>(std::min(at, last - 1.f));
	const float k = std::min(1.f, at - static_cast<float>(i)), m = side < 0 ? -1.f : 1.f;
	const Rec &a = g.at[i], &b = g.at[i + 1];
	const auto mix = [k](int16_t x, int16_t y, float s) { return (static_cast<float>(x) + static_cast<float>(y - x) * k) * s; };
	out->pos = {mix(a.px, b.px, 1.f), mix(a.py, b.py, m), mix(a.pz, b.pz, .1f)};
	V3 f{mix(a.fx, b.fx, .001f), mix(a.fy, b.fy, .001f * m), mix(a.fz, b.fz, .001f)}, u{mix(a.ux, b.ux, .001f), mix(a.uy, b.uy, .001f * m), mix(a.uz, b.uz, .001f)};
	const float fn = std::max(.01f, std::sqrt(dot(f, f)));
	f = {f.x / fn, f.y / fn, f.z / fn};
	const float d = dot(u, f);
	u = {u.x - f.x * d, u.y - f.y * d, u.z - f.z * d};
	const float un = std::max(.01f, std::sqrt(dot(u, u)));
	out->f = f, out->u = {u.x / un, u.y / un, u.z / un};
	out->in.throttle = a.throttle / 100.f, out->in.pitch = a.pitch / 100.f, out->in.yaw = a.yaw / 100.f * m, out->in.roll = a.roll / 100.f * m;
	out->in.jump = a.keys & 1, out->in.boost = a.keys & 2, out->in.slide = a.keys & 4;
	return at <= last;
}

}  // namespace mech
}  // namespace rlcc
