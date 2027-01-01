// The inspector at the right: everything of the chosen scene that can be changed, on eight pages (the numbers of
// "montage_tab"). While the plain replay is shown, it is what the next scene will look like.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>

#include <windows.h>

#include "cards.h"
#include "desk.h"
#include "kit.h"
#include "seen.h"
#include "texts.h"

namespace montage {

using namespace kit;

namespace {
/** how things are in a fresh scene */
const Scene& untouched() {
	static const Scene s = [] {
		Scene f;
		f.layers.resize(8), f.things.resize(48);
		return f;
	}();
	return s;
}
constexpr float kName = 136, kFigure = 62, kDot = 24;
}  // namespace

/** the diamond at the end of a row: a point at this moment */
bool Desk::keyDot(const std::string& path) {
	Scene* s = onFilm_ ? sel() : nullptr;
	const Im p = ImGui::GetCursorScreenPos();
	const float w = px(kDot), h = px(30);
	ImGui::InvisibleButton(("k" + path).c_str(), Im(w, h));
	if (!s) return false;
	seen("key." + path, p, Im(p.x + w, p.y + h));
	const Track* t = trackOf(*s, path);
	bool here = false;
	if (t)
		for (auto& q : t->points) here = here || std::fabs(q.u - share()) < .004f;
	const bool over = ImGui::IsItemHovered();
	icon(ImGui::GetWindowDrawList(), here ? Icon::DiamondFull : Icon::Diamond, Im(p.x + w * .5f + px(2), p.y + h * .5f), px(here ? 15 : 16), here || t ? (over ? kGold2 : kGold) : over ? kText : IM_COL32(84, 89, 101, 255), 2);
	tip(here ? L("Punkt an dieser Stelle entfernen", "Remove the point here") : t ? L("Noch ein Punkt hier", "One more point here") : L("Mit der Zeit ändern: ein Punkt hier, dann an einer anderen Stelle einen anderen Wert einstellen", "Change it over time: a point here, then set another value somewhere else"));
	const bool hit = ImGui::IsItemClicked();
	if (hit) toggleKey(*s, path, share()), changed(here ? L("Punkt entfernt", "Point removed") : L("Punkt gesetzt", "Point set"));
	return hit;
}

/** name | slider | number | diamond. A name that is too long stands over its slider: nothing is ever cut off */
bool Desk::number(const char* name, const std::string& path, float lo, float hi, const char* fmt, float power) {
	Scene* s = onFilm_ ? sel() : &draft_;
	if (!s) return false;
	float v[3] = {}, rest[3] = {};
	if (!read(onFilm_ ? shown_ : *s, path, v)) return false;
	read(untouched(), path, rest);
	ImGui::PushID(path.c_str());
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const Im p = ImGui::GetCursorScreenPos();
	const float all = ImGui::GetContentRegionAvail().x, h = px(30), nw = widthOf(Type::Body, name);
	const bool high = nw > px(kName - 6);
	const bool moved = std::fabs(v[0] - rest[0]) > (hi - lo) * .0005f || trackOf(*s, path);
	text(dl, Type::Body, Im(p.x, p.y + (h - heightOf(Type::Body)) * .5f - face.u), moved ? kText : kDim, name);
	const float y = high ? p.y + px(24) : p.y, x = high ? p.x : p.x + px(kName), sw = all - (x - p.x) - px(kFigure + kDot + 4);
	ImGui::SetCursorScreenPos(Im(x, y));
	bool hit = slider(("num." + path).c_str(), &v[0], lo, hi, power, sw, rest[0]);
	const bool over = ImGui::IsItemHovered();
	if (over && ImGui::IsMouseClicked(1)) v[0] = rest[0], hit = true;  // as it is in a fresh scene
	if (moved && over) tip(L("Rechtsklick: wie am Anfang", "Right click: as it was"));
	ImGui::SetCursorScreenPos(Im(x + sw + px(4), y));
	hit = figure(("fig." + path).c_str(), &v[0], lo, hi, fmt, px(kFigure)) || hit;
	if (hit) change(*s, path, onFilm_ ? share() : 0, v), changed(name);
	ImGui::SetCursorScreenPos(Im(p.x + all - px(kDot), y));
	keyDot(path);
	ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(all, high ? px(54) : h));
	ImGui::PopID();
	return hit;
}

bool Desk::color(const char* name, const std::string& path) {
	Scene* s = onFilm_ ? sel() : &draft_;
	if (!s) return false;
	float v[3] = {};
	if (read(onFilm_ ? shown_ : *s, path, v) != 3) return false;
	ImGui::PushID(path.c_str());
	const Im p = ImGui::GetCursorScreenPos();
	const float all = ImGui::GetContentRegionAvail().x, h = px(30);
	text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + (h - heightOf(Type::Body)) * .5f - face.u), kDim, name);
	ImGui::SetCursorScreenPos(Im(p.x + px(kName), p.y));
	const bool hit = swatch(("col." + path).c_str(), v, all - px(kName + kDot + 4));
	if (hit) change(*s, path, onFilm_ ? share() : 0, v), changed(name);
	ImGui::SetCursorScreenPos(Im(p.x + all - px(kDot), p.y));
	keyDot(path);
	ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(all, h));
	ImGui::PopID();
	return hit;
}

bool Desk::pick(const char* id, const char* name, int* v, const std::vector<const char*>& all, const std::vector<int>& icons) {
	ImGui::PushID(id);
	const Im p = ImGui::GetCursorScreenPos();
	const float w = ImGui::GetContentRegionAvail().x, h = px(30);
	text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + (h - heightOf(Type::Body)) * .5f - face.u), kDim, name);
	ImGui::SetCursorScreenPos(Im(p.x + px(kName), p.y));
	std::vector<Icon> ic;
	for (int i : icons) ic.push_back(Icon(i));
	const bool hit = choice((std::string("pick.") + id).c_str(), v, all, w - px(kName), ic);
	ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(w, h));
	ImGui::PopID();
	if (hit) changed(name);
	return hit;
}

bool Desk::files(const char* id, const char* name, std::string* v, const std::vector<std::string>& all, const wchar_t* folder) {
	std::vector<std::string> names = {L("Nichts gewählt", "Nothing chosen")};
	int at = 0;
	for (auto& f : all) {
		names.push_back(stemOf(f));
		if (plainPath(f) == plainPath(*v)) at = int(names.size()) - 1;
	}
	if (!at && !v->empty()) names.push_back(stemOf(*v)), at = int(names.size()) - 1;
	std::vector<const char*> list;
	for (auto& n : names) list.push_back(n.c_str());
	ImGui::PushID(id);
	const Im p = ImGui::GetCursorScreenPos();
	const float w = ImGui::GetContentRegionAvail().x, h = px(30);
	text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + (h - heightOf(Type::Body)) * .5f - face.u), kDim, name);
	ImGui::SetCursorScreenPos(Im(p.x + px(kName), p.y));
	int to = at;
	const bool hit = choice((std::string("file.") + id).c_str(), &to, list, w - px(kName + 38));
	if (hit) *v = to <= 0 ? "" : to <= int(all.size()) ? all[size_t(to) - 1] : *v;
	ImGui::SetCursorScreenPos(Im(p.x + w - px(32), p.y - px(1)));
	if (iconButton((std::string("file.") + id + ".folder").c_str(), Icon::Folder, L("Ordner öffnen", "Open the folder"))) openFolder(folder);
	ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(w, h));
	ImGui::PopID();
	if (hit) changed(name);
	return hit;
}

void Desk::uiInspector(float x, float y, float w, float h) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	Scene* s = onFilm_ ? sel() : &draft_;
	// ---- what it is about
	{
		const float pad = px(16);
		icon(dl, onFilm_ ? Icon::Film : Icon::Replay, Im(x + pad + px(9), y + px(24)), px(19), kGold);
		char t[80], d[60] = "";
		if (onFilm_ && s) std::snprintf(t, sizeof t, "%s %d", L("Szene", "Scene"), scene_ + 1), std::snprintf(d, sizeof d, "%.1f s", lengthOf(*s));
		else std::snprintf(t, sizeof t, "%s", L("Nächste Szene", "Next scene"));
		text(dl, Type::Strong, Im(x + pad + px(28), y + px(14)), kText, t);
		text(dl, Type::Small, Im(x + w - pad - widthOf(Type::Small, d), y + px(16)), kFaint, d);
	}
	const Icon ic[] = {Icon::World, Icon::Cube, Icon::Car, Icon::Ball, Icon::Text, Icon::Camera, Icon::Cut, Icon::Sliders};
	const char* tabs[] = {L("Welt", "World"), L("Bauen", "Build"), L("Auto", "Car"), L("Ball", "Ball"), L("Text", "Text"), L("Kamera", "Camera"), L("Schnitt", "Cut"), L("Bild", "Picture")};
	right_ = std::max(0, std::min(7, right_));
	const float tx = x + px(8), tw = (w - px(16)) / 8, ty = y + px(46), th = px(52);
	float* slide = ImGui::GetStateStorage()->GetFloatRef(ImGui::GetID("##slide"), float(right_));
	*slide += (float(right_) - *slide) * (1 - std::exp(-ImGui::GetIO().DeltaTime * 18));
	if (std::fabs(*slide - float(right_)) < .01f) *slide = float(right_);
	for (int i = 0; i < 8; i++) {
		const Im a(tx + tw * i, ty), b(tx + tw * (i + 1), ty + th);
		ImGui::SetCursorScreenPos(a);
		const std::string id = "tab." + std::to_string(i);
		if (ImGui::InvisibleButton(id.c_str(), Im(tw, th))) right_ = i;
		seen(id, a, b);
		const bool on = right_ == i, over = ImGui::IsItemHovered();
		const float mx = (a.x + b.x) * .5f, k = soft(ImGui::GetID(id.c_str()), over);
		if (k > 0 && !on) dl->AddRectFilled(Im(a.x + px(2), a.y), Im(b.x - px(2), b.y - px(4)), fade(IM_COL32(255, 255, 255, 12), k), px(7));
		icon(dl, ic[i], Im(mx, a.y + px(16)), px(20), on ? kGold : over ? kText : kDim);
		textMid(dl, Type::Small, Im(a.x - px(4), a.y + px(28)), Im(b.x + px(4), a.y + px(45)), on || over ? kText : kDim, tabs[i]);
		// (a small dot: something of this page moves with the time)
		if (s && onFilm_) {
			bool some = false;
			for (auto& t : s->tracks) some = some || (i == 1 && !t.path.compare(0, 5, "thing")) || (i == 4 && !t.path.compare(0, 5, "layer")) || (i == 5 && !t.path.compare(0, 3, "cam"));
			if (some) dl->AddCircleFilled(Im(mx + px(13), a.y + px(8)), px(2.5f), kGold, 10);
		}
	}
	dl->AddRectFilled(Im(x, ty + th), Im(x + w, ty + th + std::max(1.f, px(1))), kLine);
	dl->AddRectFilled(Im(tx + tw * *slide + px(8), ty + th - px(1)), Im(tx + tw * (*slide + 1) - px(8), ty + th + px(1)), kGold, px(1));
	const float top = ty + th + px(8) - y;
	beginScroll("##rbody", Im(x, y + top), Im(w, h - top - px(4)), px(16));
	if (s) uiPage(*s);
	else note(L("Füge zuerst eine Szene hinzu.", "Add a scene first."));
	endScroll();
}

void Desk::uiPage(Scene& s) {
	Look& l = s.look;
	if (!onFilm_) note(L("Was du hier einstellst, bekommt die nächste Szene.", "What you set here goes to the next scene."), kFaint), ImGui::Dummy(Im(0, px(2)));
	const auto check = [&](const char* id, const char* n, bool* v) {
		if (toggle(id, n, v)) changed(n);
	};
	const std::vector<const char*> skins = {L("Wie im Spiel", "As in the game"), L("Lack", "Paint"), "Chrom", "Gold", "Lava", L("Galaxie", "Galaxy"), L("Neon-Linien", "Neon lines"), L("Hologramm", "Hologram"), L("Eis", "Ice"), L("Eigenes Bild", "Own picture")};
	const float wide = ImGui::GetContentRegionAvail().x, half = std::floor((wide - px(8)) * .5f);
	/** a number that does not change with the time */
	const auto plain = [&](const char* id, const char* name, float* v, float lo, float hi, const char* fmt, float power, float rest) {
		const Im p = ImGui::GetCursorScreenPos();
		const float sw = wide - px(kName + kFigure + kDot + 4);
		text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + (px(30) - heightOf(Type::Body)) * .5f - face.u), kDim, name);
		ImGui::SetCursorScreenPos(Im(p.x + px(kName), p.y));
		bool hit = slider((std::string("num.") + id).c_str(), v, lo, hi, power, sw, rest);
		ImGui::SetCursorScreenPos(Im(p.x + px(kName) + sw + px(4), p.y));
		hit = figure((std::string("fig.") + id).c_str(), v, lo, hi, fmt, px(kFigure)) || hit;
		ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(wide, px(30)));
		if (hit) changed(name);
		return hit;
	};
	/** from and to on one line: both ends are dragged or typed */
	const auto range = [&](const char* id, const char* name, float* a, float* b, float lo, float hi, const char* fmt, float pace) {
		const Im p = ImGui::GetCursorScreenPos();
		text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + (px(30) - heightOf(Type::Body)) * .5f - face.u), kDim, name);
		const float fw = (wide - px(kName + 24)) * .5f;
		bool hit = false;
		for (int i = 0; i < 2; i++) {
			float* v = i ? b : a;
			const Im q(p.x + px(kName) + i * (fw + px(24)), p.y);
			ImGui::GetWindowDrawList()->AddRectFilled(q, Im(q.x + fw, q.y + px(30)), kCtl, px(7));
			ImGui::SetCursorScreenPos(q);
			float x = *v;
			ImGui::PushID(i);
			// (pace: how much one point of the mouse moves it)
			if (figure((std::string("fig.") + id + (i ? ".to" : ".from")).c_str(), &x, hi > 1000 ? *v - pace * 500 : lo, hi > 1000 ? *v + pace * 500 : hi, fmt, fw)) *v = std::max(i ? *a + .02f : lo, std::min(i ? hi : *b - .02f, x)), hit = true;
			ImGui::PopID();
		}
		text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x + px(kName) + fw + px(7), p.y + px(4)), kFaint, "\xe2\x80\x93");
		ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(wide, px(30)));
		if (hit) changed(name);
		return hit;
	};
	/** a row of a list: colour or icon, name, buttons at its end. 1: chosen, 2: shown or not, 3: away */
	const auto row = [&](const std::string& id, const char* name, bool on, Icon i, const ImU32* c, const bool* hidden) {
		const Im p = ImGui::GetCursorScreenPos(), q(p.x + wide, p.y + px(32));
		ImDrawList* dl = ImGui::GetWindowDrawList();
		const float ends = px(hidden ? 62 : 32);
		int hit = 0;
		if (ImGui::InvisibleButton(id.c_str(), Im(wide - ends, px(32)))) hit = 1;
		seen(id, p, Im(q.x - ends, q.y));
		const bool over = ImGui::IsMouseHoveringRect(p, q) && ImGui::IsWindowHovered();
		if (on) dl->AddRectFilled(p, q, fade(kGold, 32 / 255.f), px(7));
		else if (over) dl->AddRectFilled(p, q, IM_COL32(255, 255, 255, 12), px(7));
		if (c) dl->AddRectFilled(Im(p.x + px(8), p.y + px(8)), Im(p.x + px(24), p.y + px(24)), *c, px(5));
		else icon(dl, i, Im(p.x + px(16), p.y + px(16)), px(17), on ? kGold : kDim);
		text(dl, Type::Body, Im(p.x + px(34), p.y + (px(32) - heightOf(Type::Body)) * .5f - face.u), hidden && *hidden ? kFaint : on ? kText : kDim, name, wide - ends - px(40));
		if (hidden) {
			ImGui::SetCursorScreenPos(Im(q.x - ends, p.y + px(2)));
			if (iconButton((id + ".eye").c_str(), *hidden ? Icon::EyeOff : Icon::Eye, *hidden ? L("Zeigen", "Show") : L("Verstecken", "Hide"), nullptr, {false, false, px(28), px(28)})) hit = 2;
		}
		ImGui::SetCursorScreenPos(Im(q.x - px(30), p.y + px(2)));
		if (iconButton((id + ".away").c_str(), Icon::Trash, L("Löschen", "Delete"), nullptr, {false, false, px(28), px(28)})) hit = 3;
		ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(wide, px(32)));
		return hit;
	};
	switch (right_) {
	case 0: {
		if (pick("world", L("Welt", "World"), &l.world, {L("Echte Arena", "The real arena"), L("Leere", "Void"), L("Schwarzes Loch", "Black hole"), L("Neon-Raum", "Neon room"), L("Galaxie", "Galaxy"), L("Wurmloch", "Wormhole"), L("Retro-Sonne", "Retro sun"), "Inferno", L("Polarlicht", "Aurora"), L("Code-Regen", "Code rain"), L("Neon-Arena", "Neon arena"), L("Eigenes Bild", "Own picture")}) && l.world != Real && l.mix < .05f) l.mix = 1;
		if (l.world == Real) {
			number(L("Helligkeit", "Light"), "look.light", 0, 3), number(L("Farbe", "Colour"), "look.sat", 0, 3), number(L("Kontrast", "Contrast"), "look.contrast", 0, 3);
			number(L("Einfärben", "Tint"), "look.tint", 0, 1), color(L("Ton", "Tone"), "look.tintColor");
			break;
		}
		if (l.world == World::Picture) files("world", L("Bild", "Picture"), &l.picture, pictures_, L"Pictures");
		number(L("Wie viel davon", "How much of it"), "look.mix", 0, 1);
		if (section("world.colours", L("Farben", "Colours"))) color(L("Grund", "Ground"), "look.c1"), color(L("Farbe 1", "Colour 1"), "look.c2"), color(L("Farbe 2", "Colour 2"), "look.c3");
		if (section("world.way", L("Bewegung", "Movement"))) {
			number(L("Tempo", "Pace"), "look.speed", -5, 5), number(L("Richtung", "Direction"), "look.angle", -180, 180, "%.0f\xc2\xb0");
			if (l.world == Hole || l.world == Sunset) number(L("Nähe am Anfang", "Close at the start"), "look.dive0", 0, 1), number(L("Nähe am Ende", "Close at the end"), "look.dive1", 0, 1);
			ImGui::Dummy(Im(0, px(2)));
			if (button("world.here", L("Hierher drehen", "Turn it to here"), Icon::Compass, Kind::Soft, wide, L("Die Welt steht dort, wohin die Kamera gerade schaut", "The world stands where the camera looks now"), nullptr, views_.empty())) s.front = std::atan2(views_.back().fwd.y, views_.back().fwd.x) * 57.29578f, changed(L("Hierher drehen", "Turn it to here"));
			check("world.ahead", L("Bleibt immer vor der Kamera", "Always stays in front of the camera"), &l.ahead);
		}
		if ((l.world == Room || l.world == Lines || l.world == Sunset) && section("world.shape", L("Linien und Raum", "Lines and room"))) {
			number(L("Feldgrösse", "Cell size"), "look.cell", 60, 3000, "%.0f", 2), number(L("Linien", "Lines"), "look.line", .05f, 8, "%.2f", 2), number(L("Leuchten", "Shine"), "look.shine", .05f, 5), number(L("Dunst", "Haze"), "look.fog", .02f, 8, "%.2f", 2);
			if (l.world == Room) {
				number(L("Breite", "Width"), "look.roomW", .05f, 6, "%.2f", 2), number(L("Länge", "Length"), "look.roomL", .05f, 6, "%.2f", 2), number(L("Höhe", "Height"), "look.roomH", .05f, 6, "%.2f", 2);
				check("world.floor", L("Boden", "Floor"), &l.floor), check("world.walls", L("Wände", "Walls"), &l.walls), check("world.roof", L("Decke", "Ceiling"), &l.roof);
			}
		}
		number(L("Boost bleibt", "Boost stays"), "look.keep", 0, 1);
		break;
	}
	case 1: {
		const char* kinds[] = {L("Würfel", "Cube"), L("Kugel", "Sphere"), "Ring", L("Säule", "Pillar"), L("Tor", "Gate")};
		if (s.things.empty()) {
			ImGui::Dummy(Im(0, px(4)));
			note(L("Bau deine eigene Welt aus Teilen. Sie stehen in der Arena, das Auto fährt vor und hinter ihnen.", "Build your own world from pieces. They stand in the arena, the car drives in front of and behind them."));
			ImGui::Dummy(Im(0, px(4)));
		}
		if (button("build.more", L("Bauteil dazu", "Add a piece"), Icon::Plus, Kind::Soft, wide, nullptr, nullptr, s.things.size() >= 40)) openMenu("build.kinds");
		if (beginMenu("build.kinds", wide)) {
			const Icon ik[] = {Icon::Cube, Icon::Sphere, Icon::Ring, Icon::Pillar, Icon::Gate};
			for (int k = 0; k < kThings; k++)
				if (item(("build.add." + std::to_string(k)).c_str(), kinds[k], ik[k])) addThings(std::to_string(k));
			menuLine();
			for (auto& g : {std::make_pair("tunnel", L("Ring-Tunnel", "Ring tunnel")), std::make_pair("avenue", L("Säulen-Allee", "Pillar avenue")), std::make_pair("cubes", L("Schwebende Würfel", "Floating cubes")), std::make_pair("mirrors", L("Spiegel-Kugeln", "Mirror balls"))})
				if (item((std::string("build.add.") + g.first).c_str(), g.second, Icon::LookAll)) addThings(g.first);
			endMenu();
		}
		if (s.things.empty()) break;
		ImGui::Dummy(Im(0, px(2)));
		int gone = -1;
		for (int i = 0; i < int(s.things.size()); i++) {
			Thing& t = s.things[size_t(i)];
			char n[90];
			std::snprintf(n, sizeof n, "%s%s", t.name.empty() ? kinds[t.kind] : t.name.c_str(), t.copies > 1 ? ("  x " + std::to_string(t.copies)).c_str() : "");
			const ImU32 c = ImGui::ColorConvertFloat4ToU32(ImVec4(t.color.r, t.color.g, t.color.b, 1));
			const int hit = row("piece.row." + std::to_string(i), n, thing_ == i, Icon::None, &c, &t.hidden);
			if (hit == 1) thing_ = i;
			if (hit == 2) t.hidden = !t.hidden, changed(kinds[t.kind]);
			if (hit == 3) gone = i;
		}
		if (gone >= 0) dropThing(s, gone);
		if (thing_ >= int(s.things.size())) break;
		Thing& t = s.things[size_t(thing_)];
		const std::string p = "thing" + std::to_string(thing_) + ".";
		ImGui::Dummy(Im(0, px(4)));
		if (button("piece.copy", L("Verdoppeln", "Duplicate"), Icon::Copy, Kind::Soft, half) && s.things.size() < 40) {
			const Thing c = t;
			s.things.push_back(c), thing_ = int(s.things.size()) - 1, s.things.back().z += 200, changed(L("Verdoppeln", "Duplicate"));
			break;
		}
		ImGui::SameLine(0, px(8));
		if (button("piece.ball", L("Zum Ball", "To the ball"), Icon::Target, Kind::Soft, half) && !views_.empty() && views_.back().hasBall) {
			const V3 b = views_.back().ball;
			for (auto& k : {std::make_pair("x", b.x), std::make_pair("y", b.y), std::make_pair("z", b.z)}) {
				const float v[3] = {k.second, 0, 0};
				change(s, p + k.first, onFilm_ ? share() : 0, v);
			}
			changed(L("Zum Ball", "To the ball"));
		}
		if (section("piece.look", L("Aussehen", "Look"))) {
			pick("shape", L("Form", "Shape"), &t.kind, {kinds[0], kinds[1], kinds[2], kinds[3], kinds[4]});
			pick("stuff", L("Material", "Material"), &t.stuff, {L("Neon-Kanten", "Neon edges"), L("Leuchtend", "Glowing"), L("Glas", "Glass"), L("Fest", "Solid"), L("Spiegel", "Mirror")});
			color(L("Farbe", "Colour"), p + "color"), color(L("Innen", "Inside"), p + "inner");
			number(L("Leuchten", "Glow"), p + "glow", 0, 5), number(L("Kanten / Dicke", "Edges / thickness"), p + "thick", .003f, .5f, "%.3f", 2);
		}
		if (section("piece.place", L("Ort und Grösse", "Place and size"))) {
			number(L("Links / rechts", "Left / right"), p + "x", -9000, 9000, "%.0f"), number(L("Vor / zurück", "Along the arena"), p + "y", -12000, 12000, "%.0f"), number(L("Höhe", "Height"), p + "z", -2000, 6000, "%.0f");
			number(L("Breite", "Width"), p + "w", 10, 12000, "%.0f", 3), number(L("Tiefe", "Depth"), p + "d", 10, 12000, "%.0f", 3), number(L("Grösse hoch", "Tall"), p + "h", 10, 12000, "%.0f", 3);
			number(L("Drehen", "Turn"), p + "yaw", -360, 360, "%.0f\xc2\xb0"), number(L("Kippen", "Tilt"), p + "pitch", -180, 180, "%.0f\xc2\xb0");
		}
		if (section("piece.move", L("Bewegung", "Movement"))) number(L("Dreht sich", "Spins"), p + "spin", -360, 360, "%.0f\xc2\xb0/s"), number(L("Schwebt", "Floats"), p + "hover", 0, 1500, "%.0f", 2), number(L("Pocht im Beat", "Beats along"), p + "pulse", 0, 1);
		if (section("piece.again", L("Wiederholen", "Repeat"))) {
			float n = float(t.copies);
			if (plain("copies", L("Anzahl", "Copies"), &n, 1, 40, "%.0f", 1, 1)) t.copies = int(n + .5f);
			if (t.copies > 1) number(L("Abstand rechts", "Step right"), p + "stepX", -3000, 3000, "%.0f"), number(L("Abstand vor", "Step along"), p + "stepY", -3000, 3000, "%.0f"), number(L("Abstand hoch", "Step up"), p + "stepZ", -1500, 1500, "%.0f"), number(L("Weiterdrehen", "Turn on"), p + "stepYaw", -180, 180, "%.0f\xc2\xb0"), number(L("Wachsen", "Grow"), p + "grow", -.5f, 1);
		}
		break;
	}
	case 2: {
		std::vector<const char*> who = {L("Nächstes an der Kamera", "Nearest to the camera")};
		int at = 0;
		for (size_t i = 0; i < players_.size(); i++) {
			who.push_back(players_[i].c_str());
			if (players_[i] == s.star) at = int(i) + 1;
		}
		if (!at && !s.star.empty()) who.push_back(s.star.c_str()), at = int(who.size()) - 1;
		int to = at;
		if (pick("star", L("Um wen es geht", "Who it is about"), &to, who)) s.star = !to ? "" : size_t(to) <= players_.size() ? players_[size_t(to) - 1] : s.star;
		check("car.all", L("Alle Autos bleiben vorne", "All cars stay in front"), &l.allCars);
		if (section("car.real", L("Das echte Auto", "The real car"))) {
			std::vector<const char*> cars = {L("Wie im Replay", "As in the replay")};
			int car = 0;
			for (size_t i = 0; i < presets_.size(); i++) {
				cars.push_back(presets_[i].name.c_str());
				if (presetIds_[i] == s.preset) car = int(i) + 1;
			}
			if (pick("garage", L("Aus der Garage", "From the garage"), &car, cars)) s.preset = car ? presetIds_[size_t(car) - 1] : "";
			check("car.dye", L("Eigene Lackfarben", "Own paint colours"), &s.dye);
			if (s.dye)
				for (int i = 0; i < 2; i++) {
					Rgb& d = i ? s.dye2 : s.dye1;
					float v[3] = {d.r, d.g, d.b};
					const Im p = ImGui::GetCursorScreenPos();
					const char* name = i ? L("Zweite Farbe", "Second colour") : L("Hauptfarbe", "Main colour");
					text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + (px(30) - heightOf(Type::Body)) * .5f - face.u), kDim, name);
					ImGui::SetCursorScreenPos(Im(p.x + px(kName), p.y));
					if (swatch(i ? "col.dye2" : "col.dye1", v, wide - px(kName + kDot + 4))) d = {v[0], v[1], v[2]}, changed(name);
					ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(wide, px(30)));
				}
		}
		if (section("car.skin", L("Effekt-Haut darüber", "Effect skin on top"))) {
			pick("skin", L("Haut", "Skin"), &l.skin, skins);
			if (l.skin == SkinPicture) files("skin", L("Bild", "Picture"), &l.skinPicture, pictures_, L"Pictures");
			if (l.skin != Own) number(L("Deckkraft", "Strength"), "look.skinMix", 0, 1), color(L("Farbe 1", "Colour 1"), "look.s1"), color(L("Farbe 2", "Colour 2"), "look.s2"), number(L("Muster", "Pattern"), "look.skinScale", .1f, 6, "%.2f", 2);
		}
		if (section("car.light", L("Licht", "Light"))) number(L("Helligkeit", "Light"), "look.carLight", 0, 3), number(L("Farbe", "Colour"), "look.carSat", 0, 3), number(L("Leuchtrand", "Glowing edge"), "look.rim", 0, 3), color(L("Randfarbe", "Edge colour"), "look.rimColor");
		break;
	}
	case 3:
		pick("ball", L("Haut", "Skin"), &l.ballSkin, skins);
		if (l.ballSkin == SkinPicture) files("ball", L("Bild", "Picture"), &l.skinPicture, pictures_, L"Pictures");
		color(L("Farbe 1", "Colour 1"), "look.b1"), color(L("Farbe 2", "Colour 2"), "look.b2");
		number(L("Helligkeit", "Light"), "look.ballLight", 0, 3), number(L("Leuchtrand", "Glowing edge"), "look.ballRim", 0, 3);
		break;
	case 4: {
		const bool full = s.layers.size() >= 6;
		if (button("text.add", L("Text", "Text"), Icon::Plus, Kind::Soft, half, full ? L("Eine Szene fasst sechs Texte und Bilder", "A scene holds six words and pictures") : nullptr, nullptr, full)) {
			Layer y;
			y.size = film_.tall ? .85f : .5f, y.edge = l.rimColor;
			addLayer(onFilm_ ? scene_ : -1, y);
		}
		ImGui::SameLine(0, px(8));
		if (button("text.image", L("Bild", "Picture"), Icon::Plus, Kind::Soft, half, nullptr, nullptr, full)) {
			Layer y;
			y.kind = 1, y.size = .5f, y.file = pictures_.empty() ? "" : pictures_[0];
			addLayer(onFilm_ ? scene_ : -1, y);
		}
		ImGui::Dummy(Im(0, px(2)));
		int gone = -1;
		for (int i = 0; i < int(s.layers.size()); i++) {
			const Layer& y = s.layers[size_t(i)];
			const std::string n = y.kind ? stemOf(y.file) : y.text;
			const int hit = row("text.row." + std::to_string(i), n.empty() ? "\xe2\x80\x93" : n.c_str(), layer_ == i, y.kind ? Icon::Image : Icon::Text, nullptr, nullptr);
			if (hit == 1) layer_ = i, wordPicked_ = onFilm_;
			if (hit == 3) gone = i;
		}
		if (gone >= 0) dropLayer(s, gone);
		if (layer_ >= int(s.layers.size())) {
			if (s.layers.empty()) note(L("Ein Wort hinter dem Auto, ein Bild davor: leg es hier an und zieh es im Bild an seinen Platz.", "A word behind the car, a picture in front of it: make it here and drag it to its place in the picture."));
			break;
		}
		Layer& y = s.layers[size_t(layer_)];
		const std::string p = "layer" + std::to_string(layer_) + ".";
		ImGui::Dummy(Im(0, px(4)));
		if (y.kind == 0) {
			char b[128];
			std::snprintf(b, sizeof b, "%s", y.text.c_str());
			if (field("text.words", L("Dein Text", "Your text"), b, sizeof b, wide, Icon::Text)) y.text = b, changed(L("Text", "Text"));
			static const std::vector<const char*> fonts = {"Impact", "Arial Black", "Bahnschrift", "Segoe UI Black", "Franklin Gothic Medium", "Georgia", "Times New Roman", "Cooper Black", "Comic Sans MS", "Consolas", "Ink Free", "Gabriola"};
			std::vector<const char*> all = fonts;
			int f = -1;
			for (int i = 0; i < int(all.size()); i++)
				if (y.font == all[size_t(i)]) f = i;
			if (f < 0) all.push_back(y.font.c_str()), f = int(all.size()) - 1;
			int to = f;
			if (pick("font", L("Schrift", "Font"), &to, all) && to < int(fonts.size())) y.font = fonts[size_t(to)];
		} else {
			files("layer", L("Bild", "Picture"), &y.file, pictures_, L"Pictures");
		}
		pick("place", L("Wo", "Where"), &y.place, {L("Hinter Auto und Ball", "Behind car and ball"), L("Vor allem", "In front of all"), L("In der Arena", "In the arena")});
		pick("anchor", L("Folgt", "Follows"), &y.anchor, {L("Dem Bildschirm", "The screen"), L("Dem Ball", "The ball"), L("Dem Auto", "The car")});
		pick("anim", L("Bewegung", "Movement"), &y.anim, {L("Keine", "None"), L("Aufploppen", "Pop"), L("Hochgleiten", "Rise"), L("Schreiben", "Type"), L("Pochen", "Pulse"), L("Durchfliegen", "Fly through")});
		if (section("text.place", L("Ort und Grösse", "Place and size"))) {
			number(L("Seite", "Across"), p + "x", -1.5f, 1.5f), number(L("Höhe", "Height"), p + "y", -1.5f, 1.5f), number(L("Grösse", "Size"), p + "size", .03f, 4, "%.2f", 2), number(L("Drehen", "Turn"), p + "turn", -180, 180, "%.0f\xc2\xb0");
			range("when", L("Zeit in der Szene", "Time in the scene"), &y.from, &y.to, 0, 1, "%.2f", .002f);
		}
		if (section("text.look", L("Aussehen", "Look"))) {
			color(L("Farbe", "Colour"), p + "color"), number(L("Deckkraft", "Strength"), p + "alpha", 0, 1);
			if (!y.kind) color(L("Leuchtfarbe", "Glow colour"), p + "edge"), number(L("Leuchten", "Glow"), p + "glow", 0, 3);
		}
		break;
	}
	case 5: {
		pick("camera", L("Kamera", "Camera"), &s.cam.mode, {L("Die des Spiels", "The game's"), L("Verfolger mit Ball", "Chase with the ball"), L("Um das Auto", "Around the car"), L("Eigene Fahrt", "Own flight")});
		if (s.cam.mode == Chase || s.cam.mode == Orbit) {
			number(L("Abstand", "Distance"), "cam.dist", 60, 3000, "%.0f", 2), number(L("Höhe", "Height"), "cam.height", -100, 1500, "%.0f", 2), number(L("Neigung", "Tilt"), "cam.angle", -45, 45, "%.0f\xc2\xb0"), number(L("Blickfeld", "Field of view"), "cam.fov", 25, 130, "%.0f\xc2\xb0");
			number(L("Um das Auto drehen", "Turn around the car"), "cam.side", -180, 180, "%.0f\xc2\xb0"), number(L("Kreisen", "Circle"), "cam.orbit", -180, 180, "%.0f\xc2\xb0/s"), number(L("Weichheit", "Softness"), "cam.stiff", 0, 1);
		} else if (s.cam.mode == Keys) {
			note(L("Stell die Kamera des Spiels, wo du sie willst, und setz einen Punkt. Dazwischen fliegt sie weich.", "Put the game's camera where you want it and set a point. In between it flies smoothly."));
			ImGui::Dummy(Im(0, px(2)));
			if (button("cam.point", L("Kamerapunkt hier setzen", "Set a camera point here"), Icon::Plus, Kind::Soft, wide, nullptr, nullptr, views_.empty())) {
				const View& v = views_.back();
				CamKey k;
				k.at = now_, k.x = v.eye.x, k.y = v.eye.y, k.z = v.eye.z, k.fov = v.fov;
				k.yaw = std::atan2(v.fwd.y, v.fwd.x) * 57.29578f, k.pitch = std::asin(std::max(-1.f, std::min(1.f, v.fwd.z))) * 57.29578f;
				s.cam.keys.erase(std::remove_if(s.cam.keys.begin(), s.cam.keys.end(), [&](const CamKey& o) { return std::fabs(o.at - k.at) < .05f; }), s.cam.keys.end());
				s.cam.keys.push_back(k);
				std::sort(s.cam.keys.begin(), s.cam.keys.end(), [](const CamKey& a, const CamKey& b) { return a.at < b.at; });
				changed(L("Kamerapunkt", "Camera point"));
			}
			int gone = -1;
			for (int i = 0; i < int(s.cam.keys.size()); i++) {
				CamKey& k = s.cam.keys[size_t(i)];
				ImGui::PushID(i);
				const Im p = ImGui::GetCursorScreenPos();
				const std::string id = "cam.key." + std::to_string(i);
				text(ImGui::GetWindowDrawList(), Type::Body, Im(p.x, p.y + px(4)), kText, (std::to_string(i + 1) + "   " + clockOf(k.at)).c_str());
				ImGui::SetCursorScreenPos(Im(p.x + px(106), p.y));
				bool hit = slider((id + ".fov").c_str(), &k.fov, 20, 130, 1, wide - px(106 + 62 + 34), 90);
				ImGui::SetCursorScreenPos(Im(p.x + wide - px(92), p.y));
				hit = figure((id + ".fig").c_str(), &k.fov, 20, 130, "%.0f\xc2\xb0", px(56)) || hit;
				if (hit) changed(L("Blickfeld", "Field of view"));
				ImGui::SetCursorScreenPos(Im(p.x + wide - px(30), p.y + px(1)));
				if (iconButton((id + ".away").c_str(), Icon::Trash, L("Löschen", "Delete"), nullptr, {false, false, px(28), px(28)})) gone = i;
				ImGui::SetCursorScreenPos(p), ImGui::Dummy(Im(wide, px(30)));
				ImGui::PopID();
			}
			if (gone >= 0) s.cam.keys.erase(s.cam.keys.begin() + gone), changed(L("Kamerapunkt", "Camera point"));
		} else {
			note(L("Es bleibt die Kamera, die im Replay gewählt ist.", "The camera chosen in the replay stays."));
		}
		break;
	}
	case 6: {
		if (pick("change", L("Übergang", "Transition"), &s.trans, {L("Harter Schnitt", "Hard cut"), L("Blitz", "Flash"), L("Überblenden", "Fade"), L("Durch das Loch", "Through the hole"), L("Strudel", "Swirl"), L("Wischen", "Wipe"), "Glitch"})) {}
		if (s.trans != Cut) plain("transLen", L("Dauer", "Length"), &s.transLen, .05f, 3, "%.2f s", 1, .5f);
		if (section("cut.speed", L("Tempo", "Speed"))) {
			int at = -1;
			const float quick[] = {.25f, .5f, 1, 2};
			for (int i = 0; i < 4; i++)
				if (std::fabs(s.speed0 - quick[i]) < .005f && std::fabs(s.speed1 - quick[i]) < .005f) at = i;
			if (segments("speed.quick", &at, {"0.25x", "0.5x", "1x", "2x"}, wide)) s.speed0 = s.speed1 = quick[at], changed(L("Tempo", "Speed"));
			plain("speed0", L("Am Anfang", "At the start"), &s.speed0, .05f, 4, "%.2fx", 2, 1), plain("speed1", L("Am Ende", "At the end"), &s.speed1, .05f, 4, "%.2fx", 2, 1);
		}
		if (section("cut.part", L("Stück aus dem Replay", "Part of the replay")) && range("part", L("Sekunden", "Seconds"), &s.from, &s.to, 0, 36000, "%.2f", .02f)) settled_ = false;
		if (section("cut.place", L("Ort", "Place"))) {
			std::vector<const char*> all;
			int at = 0;
			for (int i = 0; i < int(stadiums().size()); i++) {
				all.push_back(L(stadiums()[size_t(i)].de, stadiums()[size_t(i)].en));
				if (s.map == stadiums()[size_t(i)].id) at = i;
			}
			// (the game loads the replay again for another stadium)
			if (pick("stadium", L("Stadion", "Stadium"), &at, all)) {
				s.map = stadiums()[size_t(at)].id, settled_ = false;
				if (!onFilm_ && !file_.empty()) {
					const std::string f = file_, m = s.map;
					const float from = now_;
					ask([this, f, m, from] { load(f, from, m); });
				}
			}
		}
		break;
	}
	default:
		number(L("Zoom am Anfang", "Zoom at the start"), "look.zoom0", 1, 4), number(L("Zoom am Ende", "Zoom at the end"), "look.zoom1", 1, 4), number(L("Wackeln", "Shake"), "look.shake", 0, 1), number(L("Im Beat pochen", "Beat along"), "look.beat", 0, 1);
		line();
		number(L("Farbränder", "Colour fringes"), "look.chroma", 0, 1), number(L("Körnung", "Grain"), "look.grain", 0, 1), number(L("Dunkle Ecken", "Dark corners"), "look.vignette", 0, 1), number(L("Balken", "Bars"), "look.bars", 0, 1);
		break;
	}
}

}  // namespace montage
