// What the player at this PC does with the car, told to the hub while somebody there listens (the stream's chat): a ball
// hit high in the air, an air dribble, a flip reset, a hard shot, the post, being blown up, every new round. In the hub's
// matches and in free play.
//
//   plugin -> core  "move"  { type, practice, kph }
//                   type: aerial, air-dribble, flip-reset, big-shot (kph: the ball), post, demoed, round
//
// Pure logic here: one look at the car and the ball after the other comes in, the moves come out. The game's side is
// moves_game.cpp.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "json.h"

namespace rlcc {
namespace moves {

constexpr float kKph = 0.036f;            // the ball's speed in the game's units, a second, in km/h
constexpr float kAerialZ = 520.f;         // the car this high at the touch
constexpr float kBigShotKph = 100.f;
constexpr float kResetNear = 230.f;       // a flip comes back this near the ball: it was the ball

/** one look */
struct Look {
	int64_t now = 0;
	bool car = false;                       // there is one (gone: blown up, or between the rounds)
	bool ground = true;                     // wheels on the floor, a wall or the ceiling
	bool flip = true;                       // the car could flip now
	float cz = 0;                           // how high the car is
	float gap = 1e9f;                       // from the car to the ball
	float bx = 0, by = 0, bz = 0;           // the ball
	float vx = 0, vy = 0, vz = 0;
	int team = 0;                           // 0 attacks towards +y
	bool round = false;                     // the ball is in play
};

struct Move {
	std::string type;
	float kph = 0;
};

class Watch {
public:
	/** the car touched the ball (the game's own event, between two looks) */
	void touch(int64_t now) { touched_ = now; }
	/** the next look. practice: free play, where nobody is blown up and no round starts */
	std::vector<Move> look(const Look& l, bool practice);
	/** another match */
	void clear() { *this = Watch{}; }

private:
	Look was_;
	bool any_ = false;
	int64_t touched_ = 0, counted_ = 0;     // the last touch, and the last one looked at
	int64_t airAt_ = 0;                     // in the air since
	int64_t lostFlip_ = 0;                  // without a flip since
	int airTouches_ = 0;
	bool dribbled_ = false;
	int64_t shotFrom_ = 0;                  // a touch whose shot is still to be measured
	float shotBefore_ = 0;
	int64_t postAt_ = 0, goneAt_ = 0, resetAt_ = 0;
	bool goneSaid_ = false;
};

Json event(const Move& m, bool practice);

}  // namespace moves
}  // namespace rlcc
