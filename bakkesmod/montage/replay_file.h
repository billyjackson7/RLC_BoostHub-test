// What the montage editor has to know of a replay file itself. The file: { size, checksum, head } { size, checksum, body };
// the body begins with the level names, then the key pictures (second, frame, place), then what happened.
#pragma once

#include <string>
#include <utility>
#include <vector>

namespace montage {

/** which frame stands at which second; empty when the text is no replay */
std::vector<std::pair<int, float>> replayKeys(const std::string& file);
/**
 * A recording of free play plays well from its start, but a jump to one of its later key pictures ends it ("Channel.Actor
 * is NULL"). Without them the game goes on from the first one for every jump, which works. False: no replay, unchanged
 */
bool onlyFirstKey(std::string* file);
/**
 * Free play has a car of its own, kept in a file that is not there while a replay plays: the game gives up before the first
 * picture ("Failed to find object Mutators...FreePlay.CarArchetype", "SerializedObject is NULL"). With a match's car in its
 * place, which is the same one to a replay, it plays. False: nothing to change
 */
bool matchCar(std::string* file);
/** the checksum the game wants over a part of the file */
unsigned replayCrc(const char* data, size_t n);

/** what a replay says about itself, from the beginning of its file (64 KB are plenty) */
struct ReplayHead {
	bool ok = false;
	std::string name, date, map;  // the name it was saved with in Rocket League; "2026-12-31 19-40-10"; "Stadium_P"
	int size = 0, blue = 0, orange = 0;
};
ReplayHead replayHead(const std::string& file);
/** 32 letters and digits: a file name nobody can tell from another */
bool nameless(const std::string& stem);

/** pictures of a replay and their seconds: how many come in a second is written nowhere, so what is seen while it plays is
 *  remembered, and in between it is reckoned. Pure */
float secondOf(const std::vector<std::pair<int, float>>& known, int frame);
/** this picture was seen at this second; true: that was news */
bool learnSecond(std::vector<std::pair<int, float>>& known, int frame, float second);

}  // namespace montage
