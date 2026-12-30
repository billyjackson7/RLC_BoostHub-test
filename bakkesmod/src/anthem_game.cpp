// A song of the player's own after a goal (anthem.h), the game's side.
//
// Rocket League tells its sound manager who scored (UpdateActiveMusicStinger), then to make the sounds of a goal
// (PlayGoalScoredSounds), and before the next kickoff to be quiet again (ResetAnthemAudio): seen in the game on
// 2026-12-30. The song is a sound bank of its own in the game's sound system (Wwise), started and stopped with the
// functions Rocket League exports for that. It hangs under the game's own bus for player anthems, so the player's volume
// for them counts. Nothing in the game's memory is changed: a first try put the song's name into the game's own music
// for a moment, and Rocket League crashed when it threw that music away (memory of ours in it).
#include "plugin.h"
#include "util.h"

#include <windows.h>

#include <fstream>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr const char* kManager = "Function TAGame.ArenaSoundManager_TA.";
constexpr uint64_t kObject = 0x0B005741B0057ull;  // what the song is played on: a number of our own
constexpr uint64_t kItem = 0x0B005741B0058ull;    // an anthem that is only listened to (itemshow_game.cpp)
constexpr uint64_t kEverything = ~0ull;           // every object of the game
constexpr int kOk = 1;                            // AK_Success
constexpr int64_t kStingerMs = 3000;              // the arena's own music for this goal comes within this time

/** the functions of the sound system, as Rocket League.exe exports them; not there: no song */
struct Sound {
	int (*load)(const void*, uint32_t, uint32_t&) = nullptr;
	int (*unload)(uint32_t, const void*, uint32_t) = nullptr;
	int (*add)(uint64_t, const char*) = nullptr;
	int (*remove)(uint64_t) = nullptr;
	uint32_t (*post)(uint32_t, uint64_t, uint32_t, void*, void*, uint32_t, void*, uint32_t) = nullptr;
	int (*act)(uint32_t, int, uint64_t, int32_t, int, uint32_t) = nullptr;
	void (*stopAll)(uint64_t) = nullptr;
	bool all = false;
};
const Sound& sound() {
	static const Sound s = [] {
		Sound x;
		HMODULE exe = GetModuleHandleW(nullptr);
		const auto get = [&](auto& f, const char* name) {
			f = reinterpret_cast<std::decay_t<decltype(f)>>(GetProcAddress(exe, name));
			return f != nullptr;
		};
		x.all = get(x.load, "?LoadBankMemoryCopy@SoundEngine@AK@@YA?AW4AKRESULT@@PEBXIAEAI@Z");
		x.all &= get(x.unload, "?UnloadBank@SoundEngine@AK@@YA?AW4AKRESULT@@IPEBXI@Z");
		x.all &= get(x.add, "?RegisterGameObj@SoundEngine@AK@@YA?AW4AKRESULT@@_KPEBD@Z");
		x.all &= get(x.remove, "?UnregisterGameObj@SoundEngine@AK@@YA?AW4AKRESULT@@_K@Z");
		x.all &= get(x.post, "?PostEvent@SoundEngine@AK@@YAII_KIP6AXW4AkCallbackType@@PEAUAkCallbackInfo@@@ZPEAXIPEAUAkExternalSourceInfo@@I@Z");
		x.all &= get(x.act, "?ExecuteActionOnEvent@SoundEngine@AK@@YA?AW4AKRESULT@@IW4AkActionOnEventType@12@_KHW4AkCurveInterpolation@@I@Z");
		x.all &= get(x.stopAll, "?StopAll@SoundEngine@AK@@YAX_K@Z");
		return x;
	}();
	return s;
}
/** stop what this event started: the action 0 is "stop", the curve 4 a straight line */
void stopEvent(uint32_t event, uint64_t object, int ms) { sound().act(event, 0, object, ms, 4, 0); }
}  // namespace

void RLCareerCore::handleGoalMusic(const Json& c) {
	const anthem::Song next = anthem::read(c["song"]);
	songWho_ = anthem::who(c["who"].str("mine"));
	if (!(next == song_)) {
		anthemDrop();
		song_ = next;
		songSaid_.clear();
	}
	// (kept: Rocket League starts again while the hub stays open)
	writeTextAtomic(box_.dir() / L"goal-music.json", c.dump());
	logLine(song_.on() ? "goal music: a song of your own, after " + c["who"].str("mine") + " goals" : "goal music: none");
	if (song_.on() && c["test"].asBool()) anthemPlay("a test");
}

/** the song into the sound system, once */
bool RLCareerCore::anthemLoad() {
	if (songBank_) return true;
	if (!song_.on()) return false;
	const auto no = [this](const std::string& why) {
		if (songSaid_ != why) logLine("goal music: " + (songSaid_ = why));
		return false;
	};
	if (!sound().all) return no("this Rocket League's sound system is another one");
	std::ifstream in(fromUtf8(song_.file), std::ios::binary);
	const std::vector<uint8_t> bank((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
	if (!anthem::ours(bank, song_.key)) return no(bank.empty() ? "the song's file is gone" : "the song's file is not whole");
	uint32_t id = 0;
	const int r = sound().load(bank.data(), static_cast<uint32_t>(bank.size()), id);
	if (r != kOk || !id) return no("the song was not taken (" + std::to_string(r) + ")");
	sound().add(kObject, "BoostHub goal music");
	songBank_ = id;
	return true;
}

void RLCareerCore::anthemPlay(const char* why) {
	if (!anthemLoad()) return;
	stopEvent(anthem::idOf(anthem::startEvent(song_.key, anthem::Piece::Goal)), kObject, 0);
	const uint32_t id = sound().post(anthem::idOf(anthem::startEvent(song_.key, anthem::Piece::Goal)), kObject, 0, nullptr, nullptr, 0, nullptr, 0);
	songAt_ = id ? nowMs() : 0;
	logLine(std::string("goal music: ") + (id ? "plays after " : "did not start after ") + why);
}

/**
 * An anthem somebody asked to hear is as loud as the sounds of their game, also when the music of theirs is nearly off.
 * The game's own function for it changes nothing in the player's settings; off: what they set again.
 */
void RLCareerCore::cueLoud(bool on) {
	if (on == cueLoud_) return;
	ServerWrapper sw = on ? gameWrapper->GetGameEventAsServer() : ServerWrapper(0);
	if (on && (sw.IsNull() || !crowdManager(sw, nowMs()))) return;
	cueLoud_ = false;
	void* save = crowdManager_ && uobjReady() && reflect_->className(crowdManager_) == "SoundSettingsManager_TA" ? reflect_->object(crowdManager_, "SoundSave") : nullptr;
	const auto set = [&](const char* name) {  // what the player set, below 0: not to be read
		const int at = save ? reflect_->property(save, name) : -1;
		float v = -1.f;
		return at >= 0 && uobj::get(save, static_cast<size_t>(at), &v) && v >= 0.f && v <= 1.f ? v : -1.f;
	};
	const float loud = set("SoundVolume");
	for (const char* name : {"MusicVolume", "GameplayMusicVolume"}) {  // both count for an anthem (measured 2026-12-30)
		const float own = set(name);
		if (own < 0.f || (on && loud <= own)) continue;
		float v = on ? loud : own;
		if (reflect_->call(crowdManager_, std::string("Set") + name, &v, sizeof v) && on) cueLoud_ = true;
	}
}

/** a sound of the game's own (an AkSoundCue whose item is loaded), once, on an object of ours; the game's volumes count */
bool RLCareerCore::cuePlay(void* cue) {
	cueStop(0);
	const std::string start = cue && sound().all ? reflect_->string(cue, "StartEvent") : "";
	if (start.empty()) return false;
	sound().add(kItem, "BoostHub item");
	cueEvent_ = anthem::idOf(start);
	cueLoud(true);
	if (sound().post(cueEvent_, kItem, 0, nullptr, nullptr, 0, nullptr, 0)) return true;
	cueStop(0);
	return false;
}
void RLCareerCore::cueStop(int ms) {
	if (!cueEvent_) return;
	stopEvent(cueEvent_, kItem, ms);
	cueEvent_ = 0;
	cueLoud(false);
}

void RLCareerCore::anthemStop(int ms) {
	if (!songAt_ || !songBank_) return;
	songAt_ = 0;
	stopEvent(anthem::idOf(anthem::startEvent(song_.key, anthem::Piece::Goal)), kObject, ms);
}

void RLCareerCore::anthemDrop() {
	cueStop(0);
	if (!songBank_) return;
	sound().stopAll(kObject);
	sound().unload(songBank_, nullptr, 0);
	sound().remove(kObject);
	songBank_ = 0, songAt_ = 0;
}

void RLCareerCore::anthemTick() {
	if (songAt_ && where_ != Where::Offline && where_ != Where::Freeplay && where_ != Where::Online && nowMs() - songAt_ > 1000 && gameWrapper && !gameWrapper->IsInGame()) anthemStop(400);
}

void RLCareerCore::anthemHooks() {
	{
		std::ifstream in(box_.dir() / L"goal-music.json");
		const Json j = Json::parse(std::string((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>()));
		if (j.isObject()) song_ = anthem::read(j["song"]), songWho_ = anthem::who(j["who"].str("mine"));
	}
	const auto on = [](const char* fn) { return std::string(kManager) + fn; };
	gameWrapper->HookEventWithCaller<ActorWrapper>(on("UpdateActiveMusicStinger"), [this](ActorWrapper, void* params, std::string) {
		void* pri = nullptr;
		if (params) uobj::read(params, &pri, sizeof pri);
		songScorer_ = reinterpret_cast<uintptr_t>(pri);
	});
	gameWrapper->HookEventWithCallerPost<ActorWrapper>(on("PlayGoalScoredSounds"), [this](ActorWrapper, void*, std::string) {
		const uintptr_t scorer = songScorer_;
		if (!song_.on() || !scorer || !(where_ == Where::Offline || (where_ == Where::Online && coopGuestServer_))) return;
		PriWrapper me = localPri(), by(scorer);
		const bool mine = !me.IsNull() && static_cast<uintptr_t>(me.memory_address) == scorer;
		const bool team = !me.IsNull() && me.GetTeamNum() < 2 && me.GetTeamNum() == by.GetTeamNum();
		if (anthem::plays(songWho_, mine, team)) anthemPlay(mine ? "your goal" : "a goal");
	});
	// the arena's own music for this goal: stopped in the moment it starts, before any of it is heard
	gameWrapper->HookEventWithCallerPost<ActorWrapper>(on("PlayMusicStinger"), [this](ActorWrapper, void* params, std::string) {
		if (!songAt_ || nowMs() - songAt_ > kStingerMs || !params || !uobjReady()) return;
		void* cue = nullptr;
		if (!uobj::read(params, &cue, sizeof cue) || !cue) return;
		const std::string start = reflect_->string(cue, "StartEvent");
		if (!start.empty()) stopEvent(anthem::idOf(start), kEverything, 0);
	});
	for (const char* fn : {"ResetAnthemAudio", "StopAllStingers"})
		gameWrapper->HookEventWithCallerPost<ActorWrapper>(on(fn), [this](ActorWrapper, void*, std::string) {
			if (songAt_ && nowMs() - songAt_ > 1000) anthemStop(500);
		});
}

}  // namespace rlcc
