// Animated titles in Rocket League, the game's side (titlefx.h): the frames go into the game's title rows.
//
// Rocket League keeps what its scoreboard and the name plates show in a GFx data store: one row per player
// (GFxData_PRI_TA, in the HUD's PRIData list), with the columns XPTitle (the text), TitleColor and TitleGlowColor.
// About 30 times a second, for every player who wears an effect, the frame of that moment is written there with
// the store's own SetStringValue / SetIntValue (found by name: uobj.h). Only what changed is written.
//
// The HUD (GFxHUD_TA) is taken from its own calls (they hand us the object); its player list is read fresh every
// time, so a row that went away is never used. Ten failed writes in a row turn the effects off until the next
// "title-fx" command (and say so in the log): a game build that changed never gets more than that.

#include "plugin.h"
#include "botnames.h"

#include <cstring>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

using Lock = std::lock_guard<std::recursive_mutex>;

namespace {
constexpr int64_t kFrameMs = 33;
constexpr int64_t kHeldMs = 250;  // a held title (no effect): looked at four times a second
constexpr int kMaxFails = 10;

struct FNameRaw {
	int32_t index, number;
};
struct StrParams {  // GFxDataStore_X.SetStringValue
	FNameRaw table;
	int32_t row;
	FNameRaw column;
	uint8_t pad[4];
	uint8_t value[16];  // FString
};
struct IntParams {  // GFxDataStore_X.SetIntValue
	FNameRaw table;
	int32_t row;
	FNameRaw column;
	int32_t value;
};
struct TArrayRaw {
	void** data;
	int32_t count, max;
};
}  // namespace

// The scoreboard and the plates have separate GFx rows. Only change the
// rendered column, never the PRI or the player name used for match results.
void RLCareerCore::clanHudName(void* row, bool plate) {
	if ((plate ? clanNames_.empty() : !boardNamed()) || !row || !gameWrapper->IsInGame() ||
	    (gameWrapper->IsInOnlineGame() && !coopGuestServer_) || !uobjReady()) return;
	if (!reflect_->isA(row, plate ? "GFxData_Nameplate_TA" : "GFxData_PRI_TA")) return;
	const auto shown = reflect_->string(row, "PlayerName");
	if (shown.empty()) return;
	// what the row is to show: on the scoreboard the line with the MMR (the clan tag is in it), else the clan's name
	const std::string* want = nullptr;
	if (!plate)
		if (const botnames::BoardName* b = botnames::boardName(boardNames_, shown, clanNames_)) want = &b->shown;
	if (!want && (plate || !clanScored_))
		for (const auto& pair : clanNames_) {
			const auto& source = plate ? pair.second : pair.first;
			if (shown != source && shown != source.substr(0, 32) && shown != botnames::plain(source).substr(0, 32)) continue;
			want = plate ? &pair.first : &pair.second;
			break;
		}
	// a guest's own line: Rocket League's name for them can have letters its scoreboard cannot show
	std::string own;
	if (!want && !plate && coopGuestServer_) {
		own = botnames::guestLine(shown, careerName_);
		if (!own.empty()) {
			PlayerControllerWrapper pc = gameWrapper->GetPlayerController();
			PriWrapper pri = pc.IsNull() ? PriWrapper(0) : pc.GetPRI();
			if (!pri.IsNull() && reflect_->object(row, "PRI") == reinterpret_cast<void*>(pri.memory_address)) want = &own;
		}
	}
	if (want) {
		void* shell = reflect_->object(row, "Shell");
		void* store = shell ? reflect_->object(shell, "DataStore") : nullptr;
		const int t = reflect_->property(row, "TableName"), r = reflect_->property(row, "RowIndex");
		StrParams sp{};
		if (!store || t < 0 || r < 0 || !uobj::get(row, t, &sp.table) || !uobj::get(row, r, &sp.row) || sp.row < 0) return;
		static const int col = gameWrapper->GetFNameIndexByString("PlayerName");
		if (col <= 0) return;
		sp.column = {col, 0};
		if (!plate) nameTable_[0] = sp.table.index, nameTable_[1] = sp.table.number;
		uobj::TempString text(fromUtf8(*want));
		text.fill(sp.value);
		ownName_ = true;
		reflect_->call(store, "SetStringValue", &sp, sizeof sp);
		ownName_ = false;
	}
}

// Another plugin that writes names into the same rows fights with ours: both texts change places picture by picture, and
// the eye (and a camera) sees them on top of each other (jalon). Every such write goes through the store's own function:
// there the name becomes what the row is to show. The other one gets its text back afterwards, it may free it.
void RLCareerCore::foreignName(void* params) {
	nameParams_ = nullptr;
	if (ownName_ || !params || boardNames_.empty() || !nameTable_[0]) return;
	StrParams sp{};
	if (!uobj::read(params, &sp, sizeof sp) || sp.table.index != nameTable_[0] || sp.table.number != nameTable_[1]) return;
	static const int col = gameWrapper->GetFNameIndexByString("PlayerName");
	if (col <= 0 || sp.column.index != col) return;
	struct Text {
		wchar_t* data;
		int32_t count, max;
	} was{};
	std::memcpy(&was, sp.value, sizeof was);
	if (!was.data || was.count <= 1 || was.count > 200) return;
	std::wstring w(static_cast<size_t>(was.count - 1), 0);
	if (!uobj::read(was.data, w.data(), w.size() * sizeof(wchar_t))) return;
	const botnames::BoardName* b = botnames::boardName(boardNames_, toUtf8(w), clanNames_);
	if (!b) return;
	nameNow_ = fromUtf8(b->shown);
	Text now{nameNow_.data(), static_cast<int32_t>(nameNow_.size() + 1), static_cast<int32_t>(nameNow_.size() + 1)};
	std::memcpy(nameWas_, &was, sizeof was);
	std::memcpy(static_cast<unsigned char*>(params) + offsetof(StrParams, value), &now, sizeof now);
	nameParams_ = params;
	nameHeld_++;
	const int64_t t = nowMs();
	if (scoreboardOpen_ && nameHeld_ > 40 && t - nameSaidAt_ > 60000) {
		nameSaidAt_ = t;
		logLine("scoreboard names: another plugin writes them too (\"" + toUtf8(w) + "\", " + std::to_string(nameHeld_) + " times so far): ours stay");
	}
}
void RLCareerCore::foreignNameDone(void* params) {
	if (nameParams_ && params == nameParams_) std::memcpy(static_cast<unsigned char*>(params) + offsetof(StrParams, value), nameWas_, sizeof nameWas_);
	nameParams_ = nullptr;
}

// the tools' stand-in: plain names into the rows in every picture, as such a plugin does (command game-menu, test "names")
void RLCareerCore::foreignNameTest() {
	void* hud = nameTest_ && gameWrapper->IsInGame() && !gameWrapper->IsInOnlineGame() ? hudNow() : nullptr;
	const int off = hud ? reflect_->property(hud, "PRIData") : -1;
	TArrayRaw rows{};
	if (off < 0 || !uobj::get(hud, off, &rows) || !rows.data || rows.count <= 0 || rows.count > 16) return;
	for (int i = 0; i < rows.count; ++i) {
		void* row = nullptr;
		if (!uobj::read(rows.data + i, &row, sizeof row) || !row) continue;
		void* shell = reflect_->object(row, "Shell");
		void* store = shell ? reflect_->object(shell, "DataStore") : nullptr;
		const int t = reflect_->property(row, "TableName"), r = reflect_->property(row, "RowIndex");
		StrParams sp{};
		if (!store || t < 0 || r < 0 || !uobj::get(row, t, &sp.table) || !uobj::get(row, r, &sp.row) || sp.row < 0) continue;
		sp.column = {gameWrapper->GetFNameIndexByString("PlayerName"), 0};
		uobj::TempString text(fromUtf8(reflect_->string(row, "PlayerName")));
		text.fill(sp.value);
		ownName_ = nameRaw_;
		reflect_->call(store, "SetStringValue", &sp, sizeof sp);
		ownName_ = false;
	}
}

void RLCareerCore::handleBoardNames(const Json& c) {
	boardNames_ = botnames::boardNames(c);
	std::string line;
	for (const auto& b : boardNames_) line += " " + b.shown + ";";
	logLine("scoreboard names: " + (boardNames_.empty() ? std::string("the game's own") : std::to_string(boardNames_.size()) + " with MMR:" + line));
}

void RLCareerCore::handleTitleFx(const Json& c) {
	std::vector<titlefx::Wear> list = titlefx::parse(c);
	tfxWear_ = list;
	tfxFails_ = 0;
	tfxLast_.clear();
	tfxWrote_.clear();
	tfxShown_.clear();
	tfxChecked_.clear();
	tfxHeldSaid_ = 0;
	logLine("title effects: " + std::to_string(list.size()) + " player(s)");
}

void RLCareerCore::titleFxHud(void* caller) {
	if (!caller || !uobjReady()) return;
	if (caller != tfxHud_ && reflect_->isA(caller, "GFxHUD_TA")) tfxHud_ = caller;
}

void* RLCareerCore::hudNow() {
	if (tfxHud_ && uobjReady() && reflect_->isA(tfxHud_, "GFxHUD_TA")) return tfxHud_;
	// none of the HUD's own calls came yet (the plugin loaded mid-match): from the player's controller, its HUD actor,
	// that one's GFx HUD
	if (!uobjReady()) return nullptr;
	PlayerControllerWrapper pc = gameWrapper->GetPlayerController();
	if (pc.IsNull()) {
		if (!tfxHudSaid_) tfxHudSaid_ = true, logLine("HUD: no player controller yet");
		return nullptr;
	}
	void* ctrl = reinterpret_cast<void*>(pc.memory_address);
	void* hud = nullptr;
	for (const char* n : {"myHUD", "MyHUD", "HUD"})
		if (!hud) hud = reflect_->object(ctrl, n);
	if (!hud) {
		if (!tfxHudSaid_)
			tfxHudSaid_ = true, logLine("HUD: the player's controller (" + reflect_->className(ctrl) + ", myHUD at " + std::to_string(reflect_->property(ctrl, "myHUD")) +
			                            ") has no HUD yet: found at its first own call");
		return nullptr;
	}
	if (!tfxHudSaid_) logLine("HUD: the player's HUD is " + reflect_->className(hud));
	// the HUD actor's movie (RLSDK names differ between seasons: the first that is a GFxHUD_TA)
	void* gfx = nullptr;
	std::string found;
	for (const char* n : {"HUDMovie", "GFxHUD", "GFxHUDMovie", "HudMovie", "Movie", "GFxMovie", "HUDGFx"}) {
		void* m = reflect_->object(hud, n);
		if (m && reflect_->isA(m, "GFxHUD_TA")) {
			gfx = m, found = n;
			break;
		}
	}
	if (!gfx) {
		if (!tfxHudSaid_) tfxHudSaid_ = true, logLine("HUD: the player's HUD has no GFx HUD under the names tried: found at its first own call");
		return nullptr;
	}
	if (!tfxHudSaid_) tfxHudSaid_ = true, logLine("HUD: found through the player's HUD (" + found + ")");
	tfxHud_ = gfx;
	return tfxHud_;
}

void RLCareerCore::refreshClanHud() {
	// the plates once when something changed; an open scoreboard every time (Rocket League puts its own names back)
	const bool plates = clanDirty_ && clanScored_ && !clanNames_.empty(), board = scoreboardOpen_ && boardNamed();
	if ((!plates && !board) || !menuHere()) return;
	void* hud = hudNow();
	if (!hud) return;
	auto refresh = [this](void* owner, const char* field, bool plate) {
		if (!owner) return false;
		const int off = reflect_->property(owner, field);
		TArrayRaw rows{};
		if (off < 0 || !uobj::get(owner, off, &rows) || !rows.data || rows.count <= 0 || rows.count > 16) return false;
		for (int i = 0; i < rows.count; ++i) {
			void* row = nullptr;
			if (uobj::read(rows.data + i, &row, sizeof row)) clanHudName(row, plate);
		}
		return true;
	};
	if (plates && refresh(reflect_->object(hud, "NameplatesManager"), "NameplateRows", true)) clanDirty_ = false;
	if (board) refresh(hud, "PRIData", false);
}

// "S11 {Legend} TOURNAMENT WINNER": the braces stand for the rank's emblem. Only the row's own SetPlayerTitle draws it,
// from the title's id; the same text written into the row shows the braces. The function is taken only when it looks
// like the one we know (one parameter, a name called TitleId): anything else gets the title in plain words.
bool RLCareerCore::titleById(void* row, const std::string& id) {
	const int at = reflect_->onlyParam(row, "SetPlayerTitle", "TitleId", sizeof(FNameRaw));
	bool ok = at == 0;
	if (ok) {
		auto it = tfxIds_.find(id);
		if (it == tfxIds_.end()) {
			const titlefx::NameParts n = titlefx::nameParts(id);
			if (tfxIds_.size() > 256) tfxIds_.clear();
			it = tfxIds_.emplace(id, std::make_pair(gameWrapper->GetFNameIndexByString(n.base), n.number)).first;
		}
		FNameRaw name{it->second.first, it->second.second};
		if (name.index <= 0) return false;  // Rocket League does not know this title (any more)
		ok = reflect_->call(row, "SetPlayerTitle", &name, sizeof name);
	}
	if (!tfxIdSaid_) {
		tfxIdSaid_ = true;
		logLine(std::string("title effects: titles with a rank's emblem ") + (ok ? "are set by Rocket League itself" : "are shown in words (SetPlayerTitle is not the one we know)"));
	}
	return ok;
}

void RLCareerCore::titleFxFrame(int64_t now) {
	// Refresh clan HUD rows when dirty, or while the scoreboard is open (so RL never drops the local player's tag).
	// (and everybody's MMR in front of the names: handleBoardNames)
	refreshClanHud();
	if (tfxWear_.empty() || tfxFails_ >= kMaxFails) return;
	// an effect moves about 30 times a second; held titles only need a look four times a second (every frame for
	// every player cost frames: testers saw their frame rate drop)
	bool moving = false;
	for (const auto& x : tfxWear_) moving = moving || x.fx != titlefx::Effect::None;
	if (now - tfxAt_ < (moving ? kFrameMs : kHeldMs)) return;
	tfxAt_ = now;
	if (!hudNow()) {
		tfxHud_ = nullptr;
		return;
	}
	const int off = reflect_->property(tfxHud_, "PRIData");
	TArrayRaw rows{};
	if (off < 0 || !uobj::get(tfxHud_, static_cast<size_t>(off), &rows) || !rows.data || rows.count <= 0 || rows.count > 16) {
		if (!tfxRowsSaid_) {
			tfxRowsSaid_ = true;
			logLine("title effects: the HUD's player rows are not there yet (PRIData at " + std::to_string(off) + ", " + std::to_string(rows.count) + " rows)");
		}
		return;
	}
	// the user's own player (its PRI): "@you"
	void* myPri = nullptr;
	{
		PlayerControllerWrapper pc = gameWrapper->GetPlayerController();
		if (!pc.IsNull()) {
			PriWrapper pri = pc.GetPRI();
			if (!pri.IsNull()) myPri = reinterpret_cast<void*>(pri.memory_address);
		}
	}
	// the column names once (looking a name up is a search through all of the game's names)
	if (!tfxCols_[0]) {
		tfxCols_[0] = gameWrapper->GetFNameIndexByString("XPTitle");
		tfxCols_[1] = gameWrapper->GetFNameIndexByString("TitleColor");
		tfxCols_[2] = gameWrapper->GetFNameIndexByString("TitleGlowColor");
	}
	const int32_t colText = tfxCols_[0], colColor = tfxCols_[1], colGlow = tfxCols_[2];
	for (int i = 0; i < rows.count; i++) {
		void* row = nullptr;
		if (!uobj::read(rows.data + i, &row, sizeof row) || !row) continue;
		void* pri = reflect_->object(row, "PRI");
		const std::string key = pri && pri == myPri ? "@you" : titlefx::keyOf(reflect_->string(row, "PlayerName"));
		const titlefx::Wear* w = nullptr;
		for (const auto& x : tfxWear_)
			if (x.key == key || (key == "@you" && x.key == "@you")) w = &x;
		if (!w) continue;
		const bool held = w->fx == titlefx::Effect::None;
		auto& checked = tfxChecked_[row];
		if (held && now - checked < kHeldMs) continue;  // a held title among moving ones: four looks a second too
		checked = now;
		const titlefx::Frame f = titlefx::frame(*w, now, static_cast<uint32_t>(i * 7919));
		const std::string sig = f.text + "|" + std::to_string(f.color) + "|" + std::to_string(f.glow);
		auto& last = tfxLast_[row];
		auto& wrote = tfxWrote_[row];
		// written again when the frame changed, when Rocket League put its own title back (opening the scoreboard
		// does: the titles flickered between ours and the one equipped in Rocket League), and now and then anyway
		// (its colour can go back alone)
		// (held titles come by here four times a second: that often an open scoreboard gets them, see titlefx::again)
		// (a title Rocket League set by its id reads there in the game's own words, with the emblem: what stood there at
		// the first look after it is the one to compare with)
		const std::string shown = reflect_->string(row, "XPTitle");
		const auto byId = tfxShown_.find(row);
		if (byId != tfxShown_.end() && byId->second.empty()) byId->second = shown;
		if (last == sig && !titlefx::again(byId != tfxShown_.end() ? byId->second : f.text, shown, now - wrote, held, scoreboardOpen_)) continue;
		wrote = now;
		// a held title with a rank's emblem: Rocket League sets it, text, emblem and colours
		if (held && !w->id.empty() && titleById(row, w->id)) {
			tfxFails_ = 0;
			last = sig;
			tfxShown_[row].clear();
			continue;
		}
		tfxShown_.erase(row);
		// the row's table, its index, and the store
		void* shell = reflect_->object(row, "Shell");
		void* store = shell ? reflect_->object(shell, "DataStore") : nullptr;
		const int tOff = reflect_->property(row, "TableName"), rOff = reflect_->property(row, "RowIndex");
		FNameRaw table{};
		int32_t index = -1;
		if (!store || tOff < 0 || rOff < 0 || !uobj::get(row, static_cast<size_t>(tOff), &table) || !uobj::get(row, static_cast<size_t>(rOff), &index) || index < 0) {
			if (++tfxFails_ >= kMaxFails) logLine("title effects: the game's title rows could not be reached: off");
			continue;
		}
		bool ok = true;
		StrParams sp{};
		sp.table = table, sp.row = index, sp.column = {colText, 0};
		uobj::TempString text(fromUtf8(f.text));
		text.fill(sp.value);
		ok = reflect_->call(store, "SetStringValue", &sp, sizeof sp) && ok;
		IntParams ip{};
		ip.table = table, ip.row = index, ip.column = {colColor, 0}, ip.value = titlefx::gameColor(f.color);
		ok = reflect_->call(store, "SetIntValue", &ip, sizeof ip) && ok;
		ip.column = {colGlow, 0}, ip.value = titlefx::gameColor(f.glow);
		ok = reflect_->call(store, "SetIntValue", &ip, sizeof ip) && ok;
		if (!ok) {
			if (++tfxFails_ >= kMaxFails) logLine("title effects: the game's data store refused the titles: off");
			continue;
		}
		tfxFails_ = 0;
		if (last.empty() && (w->fx != titlefx::Effect::None || ++tfxHeldSaid_ <= 2))
			logLine(std::string("title effects: ") + (w->fx == titlefx::Effect::None ? "held" : titlefx::effectName(w->fx)) + " on " + (key == "@you" ? "you" : key));
		last = sig;
	}
	if (tfxLast_.size() > 64) tfxLast_.clear(), tfxWrote_.clear(), tfxChecked_.clear(), tfxShown_.clear();
}

}  // namespace rlcc
