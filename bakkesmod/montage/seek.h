// A jump inside a replay, one after the other. Rocket League only carries a jump out while the replay runs: asked for
// while it is paused, or on top of another jump, the game stays black and its clock stands for good, and can go down.
// So: let it run, jump once, wait until it is there and draws again, and only then pause or jump on. Whoever drags along
// the time bar only gets the newest place. Pure, the test runs it.
#pragma once

#include <algorithm>
#include <cmath>

namespace montage {

class Seek {
public:
	/** what the game thread has to do now */
	enum Do {
		Idle,     // nothing: pausing is allowed
		Run,      // let it run and wait
		Jump,     // jump to second() (or to frame(), when that is >= 0), once
		Replay,   // it does not come: play it anew from second()
		Reload,   // that did not help either: load the file anew from second()
	};
	struct Now {
		long long ms = 0;
		long long fresh = 1 << 20;  // how long the arena has stood
		bool paused = false, ended = false;  // ended: it ran to its last picture, where the game stops it itself
		int frame = 0;              // the replay's own picture
		float second = 0;
	};
	static constexpr int kArena = 1500, kLand = 2600, kSettle = 160, kUnpause = 1500, kReload = 9000;

	void to(float second, int frame = -1) { want_ = true, second_ = std::max(0.f, second), frame_ = frame; }
	/** another replay comes, or none: nothing of this counts any more */
	void forget() { *this = Seek{}; }
	bool busy() const { return want_ || state_ != Rest; }
	float second() const { return goSecond_; }
	int frame() const { return goFrame_; }

	Do step(const Now& n) {
		switch (state_) {
		case Rest:
			if (!want_) return Idle;
			if (n.fresh < kArena) return Run;
			if (n.ended) return go(n, Replay);
			if (n.paused) {
				// (a pause that cannot be taken back is one of the game's own: then only loading anew helps)
				if (!since_) since_ = n.ms;
				if (n.ms - since_ < kUnpause) return Run;
				return go(n, Reload);
			}
			return go(n, Jump);
		case Flying: {
			moved_ += n.frame != last_ ? 1 : 0, jumped_ = jumped_ || n.frame < last_ || n.frame > last_ + 8, last_ = n.frame;
			const long long gone = n.ms - since_;
			const bool there = goFrame_ >= 0 ? n.frame >= goFrame_ - 3 && n.frame < goFrame_ + 90 : n.second > goSecond_ - .7f && n.second < goSecond_ + 2.5f;
			// there, and it goes on: the picture comes back while it runs
			// (what follows a goal is not recorded: a jump into that gap lands behind it, seconds away)
			const bool gap = jumped_ && moved_ >= 3 && gone > 200;
			if ((there && moved_ >= 2 && gone > 60) || gap) return state_ = Landing, since_ = n.ms, Run;
			if (want_ && gone > 900 && moved_ >= 3) return state_ = Landing, since_ = n.ms, Run;  // somewhere else, but alive: on to the next
			const long long most = how_ == Reload ? kReload : kLand;
			if (gone < most) return Run;
			if (moved_ >= 3 && how_ != Jump) return done(), Idle;  // it plays, only not where it was asked to: good enough
			if (how_ == Jump) return go(n, Replay, true);
			if (how_ == Replay) return go(n, Reload, true);
			return done(), Idle;
		}
		case Landing:
			if (n.ms - since_ < kSettle) return Run;
			return done(), want_ ? Run : Idle;
		}
		return Idle;
	}

private:
	enum State { Rest, Flying, Landing };
	void done() { state_ = Rest, since_ = 0, moved_ = 0; }
	Do go(const Now& n, Do how, bool same = false) {
		if (!same || want_) goSecond_ = second_, goFrame_ = frame_;
		want_ = false, state_ = Flying, since_ = n.ms, last_ = n.frame, moved_ = 0, jumped_ = false, how_ = how;
		return how;
	}
	State state_ = Rest;
	Do how_ = Idle;
	bool want_ = false, jumped_ = false;
	float second_ = 0, goSecond_ = 0;
	int frame_ = -1, goFrame_ = -1, last_ = 0, moved_ = 0;
	long long since_ = 0;
};

/** a replay that should run and does not: its picture has not changed for a while. Pure */
class Stuck {
public:
	bool look(long long ms, bool runs, int frame) {
		if (!runs || frame != frame_) return frame_ = frame, since_ = ms, false;
		return ms - since_ > 3000 ? (since_ = ms, true) : false;
	}

private:
	int frame_ = -1;
	long long since_ = 0;
};

}  // namespace montage
