#include "moves.h"

#include <cmath>

namespace rlcc {
namespace moves {

namespace {
constexpr int64_t kTouchGapMs = 120;      // the game tells one touch several times
constexpr int64_t kMeasureMs = 60;        // the ball has its new speed this long after the touch
constexpr int64_t kGoneMs = 150;
constexpr float kGoalY = 5120.f, kPostX = 893.f, kBarZ = 642.f, kBall = 92.f;

float speed(const Look& l) { return std::sqrt(l.vx * l.vx + l.vy * l.vy + l.vz * l.vz); }

/** the ball stands at the frame of the goal this team attacks: a post or the bar, not the net and not the wall */
bool atFrame(const Look& l) {
	const float side = l.team == 1 ? -1.f : 1.f;
	if (l.by * side < kGoalY - kBall * 2.6f || l.by * side > kGoalY + kBall) return false;
	const bool post = std::fabs(std::fabs(l.bx) - kPostX) < kBall * 1.7f && l.bz < kBarZ + kBall * 1.5f;
	const bool bar = std::fabs(l.bz - kBarZ) < kBall * 1.7f && std::fabs(l.bx) < kPostX + kBall * 1.5f;
	return post || bar;
}
}  // namespace

std::vector<Move> Watch::look(const Look& l, bool practice) {
	std::vector<Move> out;
	const auto say = [&](const char* type, float kph = 0) { out.push_back({type, kph}); };
	const float now = speed(l) * kKph;
	if (!any_) {
		any_ = true;
		was_ = l;
		counted_ = touched_;
		return out;
	}
	if (!practice && l.round && !was_.round) say("round");

	// blown up: the car is gone while the ball is in play
	if (!practice && l.round && was_.round) {
		if (!l.car && !goneAt_) goneAt_ = l.now;
		if (!l.car && goneAt_ && !goneSaid_ && l.now - goneAt_ >= kGoneMs) goneSaid_ = true, say("demoed");
	}
	if (l.car || !l.round) goneAt_ = 0, goneSaid_ = false;

	if (l.car) {
		if (l.ground) airAt_ = 0, airTouches_ = 0, dribbled_ = false, lostFlip_ = 0;
		else if (!airAt_) airAt_ = l.now;

		// a flip that comes back in the air, right at the ball: only its four wheels on it do that
		if (!l.ground) {
			if (!l.flip) {
				if (!lostFlip_) lostFlip_ = l.now;
			} else {
				if (lostFlip_ && l.now - lostFlip_ >= 80 && l.gap < kResetNear && l.cz > 250.f && l.now - resetAt_ > 1500) resetAt_ = l.now, say("flip-reset");
				lostFlip_ = 0;
			}
		}

		if (touched_ > counted_) {
			const bool fresh = touched_ - counted_ >= kTouchGapMs || !counted_;
			counted_ = touched_;
			if (fresh) {
				shotFrom_ = touched_;
				shotBefore_ = speed(was_) * kKph;
				if (!l.ground && l.cz > 260.f) {
					airTouches_++;
					if (airTouches_ >= 3 && !dribbled_) dribbled_ = true, say("air-dribble");
					else if (airTouches_ == 1 && l.cz >= kAerialZ) say("aerial");
				}
			}
		}
	}
	if (shotFrom_ && l.now - shotFrom_ >= kMeasureMs) {
		shotFrom_ = 0;
		if (now >= kBigShotKph && now - shotBefore_ >= 25.f) say("big-shot", now);
	}

	// it flew at their goal and comes back from the frame
	const float side = l.team == 1 ? -1.f : 1.f;
	if (l.round && was_.vy * side > 700.f && l.vy * side < 150.f && (atFrame(was_) || atFrame(l)) && l.now - postAt_ > 1500) postAt_ = l.now, say("post");

	was_ = l;
	return out;
}

Json event(const Move& m, bool practice) {
	Json j = Json::object();
	j.set("type", m.type);
	if (practice) j.set("practice", true);
	if (m.kph > 0) j.set("kph", static_cast<int>(std::lround(m.kph)));
	return j;
}

}  // namespace moves
}  // namespace rlcc
