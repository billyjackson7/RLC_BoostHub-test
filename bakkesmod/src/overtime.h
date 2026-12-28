// How long overtime has run, for our scoreboard and the goal times. The host of a match counts from the game time
// played (TotalGameTimePlayed). That value and OvertimeTimePlayed are not sent to the others in the match (no CPF_Net
// in the game's class): a friend's board stood at +0:00 (issue 152). What they do get is SecondsRemaining, which
// counts up in overtime. It is rounded up (1 at the first touch), so one less is the host's number.
// If it ever does not move, the time is counted here while the ball is in play. Pure rule, for the self test.
#pragma once

#include <cstdint>

namespace rlcc {
namespace overtime {

enum class Source {
	None,   // no overtime, or not known yet
	Host,   // the game time played since overtime began
	Game,   // a guest: the game's clock, sent by the host
	Local,  // a guest whose game clock stands still in play: counted here
};

struct Look {
	bool guest = false;     // in a match on somebody else's server
	bool overtime = false;
	bool ended = false;
	bool inPlay = false;    // the ball is in play: no pause, countdown or replay
	float played = 0.f;     // TotalGameTimePlayed
	int secs = 0;           // SecondsRemaining
	int64_t now = 0;        // ms
};

struct Clock {
	Source source = Source::None;
	float base = -1.f;      // host: the game time played when overtime was first seen
	int secs = -1;          // guest: the game clock at the last look
	float start = 0.f;      // guest: the time already run at the first look (joined late)
	float counted = 0.f;    // guest: counted here since then
	int64_t last = 0;
	bool ended = false;
	bool said = false;      // the log line is written
};

constexpr int64_t kMaxStepMs = 1000;    // a longer gap between two looks (reconnecting) is not play
constexpr float kLocalAfter = 5.f;      // so many seconds of play without the game clock moving: it will not

/** the seconds overtime has run; never negative, 0 outside overtime (which also forgets the last one) */
float seconds(Clock& c, const Look& l);

/** the source for the log line */
const char* name(Source s);

}  // namespace overtime
}  // namespace rlcc
