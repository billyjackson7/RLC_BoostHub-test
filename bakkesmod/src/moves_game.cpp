// What the player does with the car, the game's side (moves.h): the car and the ball are looked at in every picture, only
// while the hub listens (a stream runs, or a plugin of the hub asked for the match's moments).
#include "plugin.h"
#include "util.h"

#include <cmath>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

using Lock = std::lock_guard<std::recursive_mutex>;

/** Car_TA.OnHitBall of the player's own car (training_game.cpp has the hook) */
void RLCareerCore::movesTouch() {
	if (movesOn_) moves_.touch(nowMs());
}

void RLCareerCore::movesTick(int64_t now) {
	if (now - movesAt_ < 30) return;
	movesAt_ = now;
	{
		Lock lk(mx_);
		movesOn_ = stream_.on || panels_.feed;
	}
	const bool practice = where_ == Where::Freeplay && !showroom_ && !igScene_;
	ServerWrapper sw = !movesOn_ ? ServerWrapper(0) : practice ? gameWrapper->GetGameEventAsServer() : menuServer();
	if (sw.IsNull() || (!practice && sw.GetbMatchEnded())) {
		movesServer_ = 0;
		return;
	}
	const uintptr_t addr = static_cast<uintptr_t>(sw.memory_address);
	if (addr != movesServer_) {
		movesServer_ = addr;
		moves_.clear();
	}
	moves::Look l;
	l.now = now;
	l.round = practice || sw.GetbRoundActive() != 0;
	BallWrapper ball = sw.GetBall();
	if (ball.IsNull()) l.round = false;
	else {
		const Vector b = ball.GetLocation(), v = ball.GetVelocity();
		l.bx = b.X, l.by = b.Y, l.bz = b.Z;
		l.vx = v.X, l.vy = v.Y, l.vz = v.Z;
	}
	CarWrapper car = gameWrapper->GetLocalCar();
	if (!car.IsNull()) {
		const Vector c = car.GetLocation();
		l.car = true;
		l.cz = c.Z;
		l.gap = std::sqrt((c.X - l.bx) * (c.X - l.bx) + (c.Y - l.by) * (c.Y - l.by) + (c.Z - l.bz) * (c.Z - l.bz));
		// (four wheels on the ball are on no ground: only what stands in the arena counts)
		l.ground = car.IsOnWall() || (car.IsOnGround() && car.GetNumWheelWorldContacts() > 0);
		l.flip = car.HasFlip() != 0;
		const int t = car.GetTeamNum2();
		if (t == 0 || t == 1) movesTeam_ = t;
	}
	l.team = movesTeam_;
	for (const moves::Move& m : moves_.look(l, practice)) {
		if (movesSent_++ < 8) logLine("moves: \"" + m.type + "\"" + (m.kph > 0 ? " " + std::to_string(static_cast<int>(m.kph)) + " km/h" : "") + (practice ? " in free play" : "") + " to the hub");
		box_.sendEvent("move", moves::event(m, practice));
	}
}

}  // namespace rlcc
