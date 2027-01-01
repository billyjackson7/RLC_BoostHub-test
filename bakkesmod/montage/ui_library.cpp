// The library at the left: what a film is made of. A press uses it where you are, or it is dragged to where it should be.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <functional>

#include <windows.h>

#include "cards.h"
#include "desk.h"
#include "kit.h"
#include "seen.h"
#include "texts.h"

namespace montage {

using namespace kit;

namespace {
/** the picture of a card, its name under it; true: pressed */
bool card(const char* id, const char* name, float w, float ph, bool on, const std::function<void(ImDrawList*, Im, Im, bool)>& face1) {
	const Im p = ImGui::GetCursorScreenPos(), q(p.x + w, p.y + ph);
	const float h = ph + px(26);
	const bool hit = ImGui::InvisibleButton(id, Im(w, h));
	const bool over = ImGui::IsItemHovered();
	seen(id, p, Im(p.x + w, p.y + h));
	ImDrawList* dl = ImGui::GetWindowDrawList();
	face1(dl, p, q, over);
	const float k = soft(ImGui::GetID(id), over);
	if (on) dl->AddRect(p, q, kGold, px(8), ImDrawCornerFlags_All, px(2));
	else if (k > 0) dl->AddRect(p, q, fade(IM_COL32(255, 255, 255, 150), k), px(8), ImDrawCornerFlags_All, px(1.5f));
	text(dl, Type::Small, Im(p.x + px(2), q.y + px(4)), on ? kGold2 : over ? kText : kDim, name, w - px(4));
	return hit;
}
/** two to a row */
struct Two {
	float w, gap;
	int i = 0;
	Two() : w(0), gap(px(10)) { w = std::floor((ImGui::GetContentRegionAvail().x - gap) * .5f); }
	void next() {
		if (i++ % 2) ImGui::SameLine(0, gap);
	}
};
}  // namespace

void Desk::uiLibrary(float x, float y, float w, float h) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float rail = px(76);
	// ---- which shelf (0 styles, 1 replays, 2 music are also the numbers of "montage_tab")
	struct Shelf {
		int at;
		Icon i;
		const char* name;
	};
	const Shelf all[] = {{1, Icon::Replay, L("Replays", "Replays")}, {0, Icon::Styles, L("Stile", "Styles")}, {3, Icon::Text, L("Text", "Text")}, {5, Icon::Trans, L("Übergänge", "Transitions")}, {4, Icon::Cube, L("Bauteile", "Pieces")}, {2, Icon::Music, L("Musik", "Music")}};
	dl->AddRectFilled(Im(x, y), Im(x + rail, y + h), IM_COL32(15, 17, 21, 255), px(10), ImDrawCornerFlags_Left);
	float ry = y + px(8);
	const char* title = "";
	for (const Shelf& s : all) {
		const Im a(x + px(6), ry), b(x + rail - px(6), ry + px(60));
		ImGui::SetCursorScreenPos(a);
		const std::string id = "shelf." + std::to_string(s.at);
		if (ImGui::InvisibleButton(id.c_str(), Im(b.x - a.x, b.y - a.y))) left_ = s.at;
		seen(id, a, b);
		const bool on = left_ == s.at, over = ImGui::IsItemHovered();
		if (on) title = s.name;
		const float k = soft(ImGui::GetID(id.c_str()), over);
		if (on) dl->AddRectFilled(a, b, IM_COL32(255, 255, 255, 18), px(8));
		else if (k > 0) dl->AddRectFilled(a, b, fade(IM_COL32(255, 255, 255, 10), k), px(8));
		const float mx = (a.x + b.x) * .5f;
		icon(dl, s.i, Im(mx, a.y + px(21)), px(22), on ? kGold : over ? kText : kDim);
		textMid(dl, Type::Small, Im(a.x - px(4), a.y + px(36)), Im(b.x + px(4), a.y + px(54)), on ? kText : over ? kText : kDim, s.name);
		ry += px(64);
	}
	const float bx = x + rail + px(14), bw = w - rail - px(14) - px(6);
	text(dl, Type::Strong, Im(bx, y + px(14)), kText, title);
	if (left_ == 2 || left_ == 3) {
		ImGui::SetCursorScreenPos(Im(x + w - px(44), y + px(8)));
		if (iconButton("shelf.folder", Icon::Folder, left_ == 2 ? L("Musik-Ordner öffnen", "Open the music folder") : L("Bilder-Ordner öffnen", "Open the pictures folder"))) openFolder(left_ == 2 ? L"Music" : L"Pictures");
	}
	float top = px(46);
	if (left_ == 1) {
		ImGui::SetCursorScreenPos(Im(bx, y + top - px(2)));
		field("shelf.find", L("Name, #Tag, Datum, Arena", "Name, #tag, date, arena"), search_, sizeof search_, bw - px(8), Icon::Search);
		top += px(40);
	}
	beginScroll("##lbody", Im(x + rail, y + top), Im(w - rail, h - top - px(4)), px(14));
	dl = ImGui::GetWindowDrawList();
	ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, Im(px(8), px(6)));
	size_t cardAurora = 0, cardSunset = 0;
	for (size_t i = 0; i < styles().size(); i++) {
		if (!std::strcmp(styles()[i].id, "aurora")) cardAurora = i;
		if (!std::strcmp(styles()[i].id, "sunset")) cardSunset = i;
	}
	const Scene* now1 = onFilm_ ? sel() : &draft_;
	/** the face of a card: its picture, and it moves while the mouse is on it */
	const auto face1 = [&](size_t i, const Look& until, const char* word) {
		return [this, i, until, word, cardAurora, cardSunset](ImDrawList* d, Im a, Im b, bool over) {
			const Bit bit = cardOf(i);
			if (over) cards_.live = int(i);
			if (bit.tex && i == cardChange(Cut) && !over && cardOf(cardAurora).tex && cardOf(cardSunset).tex) {
				// (a hard cut stands still as its two sides)
				const float mid = std::floor((a.x + b.x) * .5f);
				const Bit l = cardOf(cardSunset), r = cardOf(cardAurora);
				d->AddImageRounded(l.tex, a, Im(mid - px(1), b.y), Im(l.u0, l.v0), Im((l.u0 + l.u1) * .5f, l.v1), IM_COL32_WHITE, px(8), ImDrawCornerFlags_Left);
				return d->AddImageRounded(r.tex, Im(mid + px(1), a.y), b, Im((r.u0 + r.u1) * .5f, r.v0), Im(r.u1, r.v1), IM_COL32_WHITE, px(8), ImDrawCornerFlags_Right);
			}
			if (bit.tex) return d->AddImageRounded(bit.tex, a, b, Im(bit.u0, bit.v0), Im(bit.u1, bit.v1), IM_COL32_WHITE, px(8));
			colours(d, a, b, until, px(8));
			if (word) textMid(d, Type::Title, a, b, kText, word);
		};
	};
	if (left_ == 0) {
		Two two;
		const float ph = std::floor(two.w * .62f);
		size_t i = 0;
		for (auto& s : styles()) {
			two.next();
			const bool on = now1 && now1->look.world == s.look.world && std::fabs(now1->look.light - s.look.light) < .01f && std::fabs(now1->look.c2.r - s.look.c2.r) + std::fabs(now1->look.c2.g - s.look.c2.g) + std::fabs(now1->look.c2.b - s.look.c2.b) < .02f && std::fabs(now1->look.tint - s.look.tint) < .01f;
			if (card((std::string("style.") + s.id).c_str(), L(s.de, s.en), two.w, ph, on, face1(i++, s.look, nullptr)) && !carry_.what) style(s.id);
			take(Carry::Style, s.id, L(s.de, s.en));
		}
	} else if (left_ == 1) {
		const std::string q = plainPath(search_), here = plainPath(file_);
		ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, Im(0, px(4)));
		int shown = 0;
		for (auto& r : replays_) {
			if (!q.empty() && r.find.find(q) == std::string::npos && plainPath(r.name).find(q) == std::string::npos) continue;
			if (++shown > 200) break;
			const float rw = ImGui::GetContentRegionAvail().x, rh = px(54), pen = px(34);
			const Im p = ImGui::GetCursorScreenPos();
			if (!ImGui::IsRectVisible(Im(rw, rh)) && renaming_ != r.file) {
				ImGui::Dummy(Im(rw, rh));
				continue;
			}
			ImGui::PushID(r.file.c_str());
			const bool is = plainPath(r.file) == here;
			const std::string id = "replay." + std::to_string(shown - 1);
			const auto edit = [&] {
				renaming_ = r.file, nameFocus_ = 2;
				std::snprintf(newName_, sizeof newName_, "%s", r.name.c_str());
			};
			if (renaming_ == r.file) {
				ImGui::SetCursorScreenPos(Im(p.x, p.y + (rh - px(32)) * .5f));
				if (nameFocus_ > 0) ImGui::SetKeyboardFocusHere(), nameFocus_--;
				const bool enter = field("replay.name", L("Name, gern mit #Tags", "Name, #tags if you like"), newName_, sizeof newName_, rw, Icon::Pen, ImGuiInputTextFlags_EnterReturnsTrue | ImGuiInputTextFlags_AutoSelectAll);
				if (enter || (!nameFocus_ && ImGui::IsItemDeactivated())) {
					// (Escape puts the old text back: then nothing changed)
					const std::string file = r.file, name = newName_;
					renaming_.clear();
					if (name != r.name) rename(file, name);
				}
				ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(rw, rh));
				ImGui::PopID();
				continue;
			}
			if (ImGui::InvisibleButton("##r", Im(rw - pen, rh)) && !carry_.what) {
				const std::string f = r.file;
				addFrom_.clear();
				onFilm_ = false, wantPause_ = false, in_ = out_ = -1, playing_ = false, music_.stop();
				ask([this, f] { load(f, 0); });
			}
			seen(id, p, Im(p.x + rw - pen, p.y + rh));
			take(Carry::Replay, r.file, r.name);
			const bool over = ImGui::IsItemHovered();
			if (over && ImGui::IsMouseClicked(1)) openMenu("##rm");
			ImGui::SameLine(0, 0);
			if (ImGui::InvisibleButton("##pen", Im(pen, rh))) edit();
			seen(id + ".pen", Im(p.x + rw - pen, p.y), Im(p.x + rw, p.y + rh));
			const bool hot = ImGui::IsItemHovered();
			if (hot) tip(L("Umbenennen", "Rename"));
			if (is) dl->AddRectFilled(p, Im(p.x + rw, p.y + rh), fade(kGold, 30 / 255.f), px(8));
			else if (over || hot) dl->AddRectFilled(p, Im(p.x + rw, p.y + rh), IM_COL32(255, 255, 255, 14), px(8));
			const Im tile(p.x + px(8), p.y + px(9));
			dl->AddRectFilled(tile, Im(tile.x + px(36), tile.y + px(36)), is ? kGold : kCtl, px(7));
			icon(dl, is ? Icon::Play : Icon::Replay, Im(tile.x + px(18), tile.y + px(18)), px(19), is ? kInk : kDim);
			if (over || hot) icon(dl, Icon::Pen, Im(p.x + rw - pen * .5f, p.y + rh * .5f), px(16), hot ? kText : kFaint);
			const float most = rw - px(54) - (over || hot ? pen : px(8));
			text(dl, Type::Body, Im(p.x + px(54), p.y + px(7)), kText, r.name.c_str(), most);
			text(dl, Type::Small, Im(p.x + px(54), p.y + px(29)), kFaint, (r.info.empty() ? r.folder : r.info).c_str(), most);
			if (beginMenu("##rm")) {
				if (item("replay.menu.add", L("In den Film", "Into the film"), Icon::Plus)) {
					const std::string f = r.file;
					addFrom_ = f, onFilm_ = false, wantPause_ = true, in_ = out_ = -1, ask([this, f] { load(f, 0); });
				}
				if (item("replay.menu.rename", L("Umbenennen", "Rename"), Icon::Pen)) edit();
				endMenu();
			}
			ImGui::PopID();
		}
		ImGui::PopStyleVar();
		if (!shown) note(L("Keine Replays gefunden. BoostHub speichert die Replays deiner Karriere-Matches, und Rocket League die, die du dort speicherst.", "No replays found. BoostHub saves those of your career matches, Rocket League the ones you save there."));
	} else if (left_ == 2) {
		const float rw = ImGui::GetContentRegionAvail().x;
		ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, Im(0, px(3)));
		const bool listed = std::any_of(songs_.begin(), songs_.end(), [&](const std::string& f) { return plainPath(f) == plainPath(film_.music); });
		for (int i = -1; i < int(songs_.size()); i++) {
			const std::string file = i < 0 ? "" : songs_[size_t(i)], id = "song." + std::to_string(i);
			const bool on = film_.music == file || (!file.empty() && !listed && leafOf(film_.music) == leafOf(file)) || (!file.empty() && plainPath(film_.music) == plainPath(file));
			const Im p = ImGui::GetCursorScreenPos();
			const float rh = px(42), hear = i < 0 ? 0 : px(40);
			if (hear) {
				ImGui::SetCursorScreenPos(Im(p.x + px(5), p.y + px(5)));
				if (iconButton((id + ".hear").c_str(), hearing_ == file ? Icon::Pause : Icon::Play, L("Anhören", "Listen"))) {
					if (hearing_ == file) hearing_.clear(), music_.stop();
					else playing_ = false, hearing_ = file, music_.play(file, 0, film_.musicVolume);
				}
				ImGui::SetCursorScreenPos(Im(p.x + hear, p.y));
			}
			const float bx1 = ImGui::GetCursorScreenPos().x;
			if (ImGui::InvisibleButton(id.c_str(), Im(rw - hear, rh)) && !carry_.what) film_.music = file, hearing_.clear(), music_.stop(), changed(L("Musik", "Music")), readMusic();
			seen(id, Im(bx1, p.y), Im(p.x + rw, p.y + rh));
			if (i >= 0) take(Carry::Song, file, stemOf(file));
			const bool over = ImGui::IsItemHovered();
			if (on) dl->AddRectFilled(Im(bx1, p.y), Im(p.x + rw, p.y + rh), fade(kGold, 30 / 255.f), px(8));
			else if (over) dl->AddRectFilled(Im(bx1, p.y), Im(p.x + rw, p.y + rh), IM_COL32(255, 255, 255, 14), px(8));
			if (i < 0) icon(dl, Icon::Close, Im(p.x + px(21), p.y + rh * .5f), px(15), kFaint);
			text(dl, Type::Body, Im(p.x + px(46), p.y + (rh - heightOf(Type::Body)) * .5f - face.u), on ? kGold2 : i < 0 ? kDim : kText, i < 0 ? L("Keine Musik", "No music") : stemOf(file).c_str(), rw - px(76));
			if (on) icon(dl, Icon::Check, Im(p.x + rw - px(16), p.y + rh * .5f), px(16), kGold, 2.2f);
			ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(rw, rh));
		}
		ImGui::PopStyleVar();
		// (a piece that does not lie in the folder, from a script or an older project)
		if (!film_.music.empty() && std::none_of(songs_.begin(), songs_.end(), [&](const std::string& f) { return leafOf(f) == leafOf(film_.music); })) note(stemOf(film_.music).c_str(), kGold2);
		ImGui::Dummy(Im(0, px(4)));
		if (songs_.empty()) note(L("Leg Musik in den Ordner, dann steht sie hier.", "Put music into the folder, then it is here."));
		if (!film_.music.empty()) {
			ImGui::PushItemWidth(0);
			const auto row = [&](const char* id, const char* name, float* v, float hi, const char* fmt) {
				const Im p = ImGui::GetCursorScreenPos();
				text(dl, Type::Body, Im(p.x, p.y + (px(30) - heightOf(Type::Body)) * .5f), kDim, name);
				ImGui::SetCursorScreenPos(Im(p.x + px(86), p.y));
				const float sw = rw - px(86) - px(60);
				bool hit = slider((std::string(id) + ".s").c_str(), v, 0, hi, 1, sw);
				ImGui::SetCursorScreenPos(Im(p.x + rw - px(58), p.y));
				hit = figure(id, v, 0, hi, fmt, px(58)) || hit;
				ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(rw, px(30)));
				return hit;
			};
			if (row("music.from", L("Beginnt bei", "Begins at"), &film_.musicFrom, std::max(1.f, sound_.seconds()), "%.1f s")) changed(L("Anfang der Musik", "Start of the music"));
			if (row("music.volume", L("Lautstärke", "Volume"), &film_.musicVolume, 1, "%.2f")) changed(L("Lautstärke", "Volume"));
			ImGui::PopItemWidth();
			ImGui::Dummy(Im(0, px(4)));
			if (button("music.beats", L("Schnitte auf die Beats", "Cuts on the beats"), Icon::Beat, Kind::Soft, rw, L("Jede Szene endet auf einem Schlag der Musik: ihr Tempo gibt ein wenig nach.", "Every scene ends on a beat of the music: its speed gives way a little."), nullptr, beats_.empty() || film_.scenes.empty())) toBeats();
			note(soundBusy_ ? L("Die Beats werden gesucht …", "Looking for the beats …") : beats_.empty() ? L("In diesem Stück wurden keine Beats gefunden.", "No beats were found in this piece.") : L("Die feinen Striche auf der Musik sind die Beats. Schnitte rasten dort ein.", "The fine lines on the music are the beats. Cuts snap to them."), kFaint);
		}
	} else if (left_ == 3) {
		Two two;
		const float ph = std::floor(two.w * .62f);
		size_t i = cardWord(0);
		for (auto& c : wordCards()) {
			two.next();
			if (card((std::string("word.") + c.id).c_str(), L(c.de, c.en), two.w, ph, false, face1(i++, Look{}, german_ || !c.enText ? c.layer.text.c_str() : c.enText)) && !carry_.what) addLayer(onFilm_ ? scene_ : -1, c.in(german_));
			take(Carry::Word, c.id, L(c.de, c.en));
		}
		ImGui::Dummy(Im(0, px(2)));
		note(L("Eigene Bilder", "Own pictures"), kText);
		if (pictures_.empty()) note(L("Leg Bilder in den Ordner (oben rechts), dann stehen sie hier.", "Put pictures into the folder (top right), then they are here."));
		const float rw = ImGui::GetContentRegionAvail().x;
		for (size_t k = 0; k < pictures_.size(); k++) {
			const Im p = ImGui::GetCursorScreenPos();
			const std::string id = "image." + std::to_string(k);
			if (ImGui::InvisibleButton(id.c_str(), Im(rw, px(36))) && !carry_.what) {
				Layer y;
				y.kind = 1, y.size = .5f, y.file = pictures_[k];
				addLayer(onFilm_ ? scene_ : -1, y);
			}
			seen(id, p, Im(p.x + rw, p.y + px(36)));
			take(Carry::Image, pictures_[k], stemOf(pictures_[k]));
			if (ImGui::IsItemHovered()) dl->AddRectFilled(p, Im(p.x + rw, p.y + px(36)), IM_COL32(255, 255, 255, 14), px(8));
			icon(dl, Icon::Image, Im(p.x + px(18), p.y + px(18)), px(18), kDim);
			text(dl, Type::Body, Im(p.x + px(38), p.y + (px(36) - heightOf(Type::Body)) * .5f - face.u), kText, stemOf(pictures_[k]).c_str(), rw - px(46));
		}
	} else if (left_ == 4) {
		const char* kinds[] = {L("Würfel", "Cube"), L("Kugel", "Sphere"), "Ring", L("Säule", "Pillar"), L("Tor", "Gate")};
		const std::pair<const char*, const char*> groups[] = {{"tunnel", L("Ring-Tunnel", "Ring tunnel")}, {"avenue", L("Säulen-Allee", "Pillar avenue")}, {"cubes", L("Schwebende Würfel", "Floating cubes")}, {"mirrors", L("Spiegel-Kugeln", "Mirror balls")}};
		size_t i = 0;
		const auto one = [&](Two& two, const std::string& id, const char* name) {
			two.next();
			if (card(("piece." + id).c_str(), name, two.w, std::floor(two.w * .62f), false, face1(cardPiece(i++), Look{}, nullptr)) && !carry_.what) addThings(id);
			take(Carry::Piece, id, name);
		};
		{
			Two two;
			for (int k = 0; k < kThings; k++) one(two, std::to_string(k), kinds[k]);
		}
		ImGui::Dummy(Im(0, px(2)));
		note(L("Fertige Gruppen", "Ready groups"), kText);
		Two two;
		for (auto& g : groups) one(two, g.first, g.second);
		note(L("Sie stehen in der Arena: das Auto fährt vor und hinter ihnen.", "They stand in the arena: the car drives in front of and behind them."), kFaint);
	} else {
		const char* names[] = {L("Harter Schnitt", "Hard cut"), L("Blitz", "Flash"), L("Überblenden", "Fade"), L("Durch das Loch", "Through the hole"), L("Strudel", "Swirl"), L("Wischen", "Wipe"), "Glitch"};
		Two two;
		const float ph = std::floor(two.w * .62f);
		const Scene* s = onFilm_ ? sel() : nullptr;
		for (int k = 0; k < kTrans; k++) {
			two.next();
			const std::string id = "change." + std::to_string(k);
			if (card(id.c_str(), names[k], two.w, ph, s && s->trans == k, face1(cardChange(size_t(k)), Look{}, nullptr)) && !carry_.what) {
				if (Scene* to = onFilm_ ? sel() : nullptr) to->trans = k, right_ = 6, changed(L("Übergang", "Transition"));
				else say(L("Zieh den Übergang unten auf eine Szene.", "Drag the transition onto a scene below."));
			}
			take(Carry::Change, std::to_string(k), names[k]);
		}
		note(L("Ein Übergang liegt am Anfang einer Szene.", "A transition lies at the start of a scene."), kFaint);
	}
	ImGui::PopStyleVar();
	endScroll();
}

}  // namespace montage
