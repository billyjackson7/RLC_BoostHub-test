// Songs of the players' own as their player anthem (anthem.h), the game's side.
//
// TEST VERSION: logs what the game does with anthems and plays one bank by hand ("lab" commands). To be replaced by the
// final one before this is merged: a song per player, sent with the look, no "lab" commands.
#include "plugin.h"
#include "anthem.h"
#include "util.h"

#include <windows.h>

#include <fstream>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr const char* kManager = "Function TAGame.ArenaSoundManager_TA.";
using LoadCopy = int (*)(const void*, uint32_t, uint32_t&);
using Unload = int (*)(uint32_t, const void*, uint32_t);
LoadCopy loadCopy() {
	static const LoadCopy f = reinterpret_cast<LoadCopy>(GetProcAddress(GetModuleHandleW(nullptr), "?LoadBankMemoryCopy@SoundEngine@AK@@YA?AW4AKRESULT@@PEBXIAEAI@Z"));
	return f;
}
int labLoad(const std::string& file, uint32_t* id) {
	std::ifstream in(fromUtf8(file), std::ios::binary);
	std::vector<uint8_t> b((std::istreambuf_iterator<char>(in)), std::istreambuf_iterator<char>());
	return loadCopy() ? loadCopy()(b.data(), static_cast<uint32_t>(b.size()), *id) : -1;
}
std::string g_lab;  // the key that is swapped in
struct Str { wchar_t* data; int32_t count, max; };
Str g_was[2];
std::wstring g_text[2];
}  // namespace

void RLCareerCore::anthemHooks() {
	auto say = [this](const char* when, const std::string& fn, void* self, void* params, bool cue) {
		if (!uobjReady()) return;
		void* p = nullptr;
		if (params) uobj::read(params, &p, sizeof p);
		std::string s = std::string("lab anthem ") + when + " " + fn.substr(fn.rfind('.') + 1);
		void* active = reflect_->object(self, "ActiveStinger");
		s += " active=" + reflect_->name(active);
		if (p && cue) s += " cue=" + reflect_->name(p) + " start=" + reflect_->string(p, "StartEvent") + " stop=" + reflect_->string(p, "StopEvent") + " bank=" + reflect_->name(reflect_->object(p, "RequiredBank"));
		else if (p) s += " param=" + reflect_->name(p);
		logLine(s);
	};
	for (const char* n : {"UpdateActiveMusicStinger", "PlayGoalScoredStinger", "StopGoalScoredStinger", "StopAllStingers", "HandleMatchEnded", "HandlePlayerScored", "ResetAnthemAudio", "PlayGoalScoredSounds", "UpdateAnthemSoundState"})
		gameWrapper->HookEventWithCaller<ActorWrapper>(std::string(kManager) + n, [this, say](ActorWrapper c, void* params, std::string fn) { say("pre", fn, reinterpret_cast<void*>(c.memory_address), params, false); });
	for (const char* n : {"PlayMusicStinger", "PlayMutableMusicStinger"}) {
		gameWrapper->HookEventWithCaller<ActorWrapper>(std::string(kManager) + n, [this, say](ActorWrapper c, void* params, std::string fn) {
			say("pre", fn, reinterpret_cast<void*>(c.memory_address), params, true);
			void* cue = nullptr;
			if (g_lab.empty() || !params || !uobj::read(params, &cue, sizeof cue) || !cue) return;
			const int at[2] = {reflect_->property(cue, "StartEvent"), reflect_->property(cue, "StopEvent")};
			if (at[0] < 0 || at[1] < 0) return;
			g_text[0] = fromUtf8(anthem::startEvent(g_lab, anthem::Piece::Goal));
			g_text[1] = fromUtf8(anthem::stopEvent(g_lab));
			for (int k = 0; k < 2; k++) {
				uobj::read(static_cast<uint8_t*>(cue) + at[k], &g_was[k], sizeof(Str));
				Str n{g_text[k].data(), static_cast<int32_t>(g_text[k].size() + 1), static_cast<int32_t>(g_text[k].size() + 1)};
				uobj::write(static_cast<uint8_t*>(cue) + at[k], &n, sizeof n);
			}
		});
		gameWrapper->HookEventWithCallerPost<ActorWrapper>(std::string(kManager) + n, [this, say](ActorWrapper c, void* params, std::string fn) {
			say("post", fn, reinterpret_cast<void*>(c.memory_address), params, true);
			void* cue = nullptr;
			if (g_text[0].empty() || !params || !uobj::read(params, &cue, sizeof cue) || !cue) return;
			const int at[2] = {reflect_->property(cue, "StartEvent"), reflect_->property(cue, "StopEvent")};
			for (int k = 0; k < 2; k++) uobj::write(static_cast<uint8_t*>(cue) + at[k], &g_was[k], sizeof(Str)), g_text[k].clear();
		});
	}
}

void RLCareerCore::labAnthem(const Json& c) {
	const std::string op = c["op"].str();
	if (op == "console") return cvarManager->executeCommand(c["line"].str(), false), logLine("lab: console " + c["line"].str());
	if (op == "load") {
		uint32_t id = 0;
		const int64_t t = nowMs();
		const int r = labLoad(c["file"].str(), &id);
		return logLine("lab: load " + std::to_string(r) + " id " + std::to_string(id) + " in " + std::to_string(nowMs() - t) + " ms");
	}
	if (op == "key") return g_lab = c["key"].str(), logLine("lab: key " + g_lab);
	if (op == "play") {  // on the game's sound manager, as a goal of ours does
		const uobj::ObjectList list = freshList({});
		int n = 0;
		for (void* o : reflect_->allOf(list, "ArenaSoundManager_TA")) {
			if (reflect_->name(o).rfind("Default__", 0) == 0) continue;
			PriWrapper me = localPri();
			void* p[4] = {reinterpret_cast<void*>(me.memory_address), nullptr, nullptr, nullptr};
			logLine("lab: pri stinger " + reflect_->name(reflect_->object(p[0], "PlayerMusicStinger")));
			reflect_->call(o, "UpdateActiveMusicStinger", p, sizeof p);
			void* a = reflect_->object(o, "ActiveStinger");
			for (const char* q : {"GoalScoredStinger", "EpicSaveStinger", "MVPAnthem"}) {
				void* cue = reflect_->object(a, q);
				logLine(std::string("lab: ") + q + " " + reflect_->name(cue) + " " + reflect_->string(cue, "StartEvent") + " / " + reflect_->string(cue, "StopEvent"));
			}
			uint8_t none[64] = {};
			logLine(std::string("lab: call ") + (reflect_->call(o, c["fn"].str("PlayGoalScoredStinger"), none, sizeof none) ? "ok" : "no"));
			n++;
		}
		return logLine("lab: managers " + std::to_string(n));
	}
}

}  // namespace rlcc
