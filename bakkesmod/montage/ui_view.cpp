// The picture in the middle: replay or film, what stands on it can be dragged there, and the buttons to play it.
#include <algorithm>
#include <cmath>
#include <cstdio>

#include <windows.h>

#include "desk.h"
#include "kit.h"
#include "seen.h"
#include "texts.h"

namespace montage {

using namespace kit;

void Desk::uiView(float x, float y, float w, float h) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const ImGuiIO& io = ImGui::GetIO();
	const float head = px(48), strip = inReplay_ && end_ > 1 ? (onFilm_ ? px(16) : px(38)) : 0, bar = px(58) + strip;
	// ---- what is seen: the replay, or the film made of it
	ImGui::SetCursorScreenPos(Im(x + px(10), y + px(8)));
	int which = onFilm_ ? 1 : 0;
	if (segments("view.which", &which, {L("Replay", "Replay"), L("Film", "Film")}, px(190)) && !make_.on) {
		if (!which) onFilm_ = false, playing_ = false, wantPause_ = true, music_.stop();
		else if (!film_.scenes.empty()) onFilm_ = true, playing_ = false, settled_ = false;
		else say(L("Dein Film ist noch leer: füge zuerst eine Szene hinzu.", "Your film is still empty: add a scene first."), true);
	}
	// ---- the picture, in the film's shape
	int fw = 0, fh = 0;
	sizeOf(film_, &fw, &fh);
	const float pad = px(6), room = h - bar - head - pad, shape = float(fw) / float(fh);
	float ih = room, iw = ih * shape;
	if (iw > w - px(20)) iw = w - px(20), ih = iw / shape;
	iw = std::floor(iw), ih = std::floor(ih);
	const Im a(std::floor(x + (w - iw) * .5f), std::floor(y + head + (room - ih) * .5f)), b(a.x + iw, a.y + ih);
	const bool shown = monitor_ && inReplay_;
	if (shown) dl->AddImageRounded(monitor_, a, b, Im(0, 0), Im(1, 1), IM_COL32_WHITE, px(6));
	else dl->AddRectFilled(a, b, kDeep, px(6));
	ImGui::SetCursorScreenPos(a);
	ImGui::InvisibleButton("view.picture", Im(iw, ih));
	seen("view.picture", a, b);
	const bool over = ImGui::IsItemHovered();
	const auto middle = [&](Icon i, const char* big, const char* small) {
		const Im m((a.x + b.x) * .5f, (a.y + b.y) * .5f);
		ImFont* f = fontOf(Type::Small);
		const float most = iw - px(44);
		const Im t = f->CalcTextSizeA(f->FontSize, FLT_MAX, most, small);
		icon(dl, i, Im(m.x, m.y - px(40)), px(44), kFaint, 1.3f);
		textMid(dl, Type::Strong, Im(a.x + px(10), m.y - px(6)), Im(b.x - px(10), m.y + px(20)), kText, big);
		dl->AddText(f, f->FontSize, Im(std::floor(m.x - std::min(t.x, most) * .5f), m.y + px(28)), kDim, small, nullptr, most);
	};
	const char* busy = nullptr;
	const bool loads = loadAt_ && !failed_ && (long long)GetTickCount64() - loadAt_ < 20000;
	if (!inReplay_) {
		if (failed_) middle(Icon::Replay, L("Dieses Replay läuft nicht", "This replay does not play"), L("Rocket League kann es nicht abspielen.", "Rocket League cannot play it."));
		else if (loads) middle(Icon::Clock, L("Das Replay lädt …", "The replay is loading …"), "");
		else if (film_.scenes.empty()) middle(Icon::Replay, L("Wähle links ein Replay", "Choose a replay on the left"), L("Oder zieh es gleich nach unten in den Film.", "Or drag it straight down into the film."));
		else middle(Icon::Replay, L("Dein Film ist da", "Your film is here"), L("Drück auf «Film», um ihn zu sehen.", "Press \"Film\" to see it."));
	} else if (!make_.on && making()) busy = L("Die Welt wird vorbereitet …", "The world is being prepared …");
	else if (onFilm_ && !settled_) busy = L("Springt …", "Jumping …");
	else if (!sees()) busy = L("Auto und Ball werden gesucht …", "Looking for car and ball …");
	if (busy) {
		// beside the switch, not over the picture
		const float bw = widthOf(Type::Small, busy) + px(22);
		const float k = float(ImGui::GetTime()) * 4;
		for (int i = 0; i < 3; i++) dl->AddCircleFilled(Im(x + w - bw - px(28) + i * px(7), y + head * .5f), px(2), fade(kGold, .35f + .65f * std::max(0.f, std::sin(k - i * .8f))), 8);
		text(dl, Type::Small, Im(x + w - bw, y + (head - heightOf(Type::Small)) * .5f), kDim, busy);
	} else if (!make_.on && inReplay_) {
		char t[40];
		std::snprintf(t, sizeof t, "%d x %d", fw, fh);
		text(dl, Type::Small, Im(x + w - widthOf(Type::Small, t) - px(16), y + (head - heightOf(Type::Small)) * .5f), kFaint, t);
	}
	if (make_.on) {
		const float k = make_.all ? float(make_.next) / float(make_.all) : 0;
		char t[60];
		std::snprintf(t, sizeof t, "%s %.0f %%", L("Film entsteht:", "Making the film:"), k * 100);
		const float bw = std::min(iw - px(24), u(330));
		const Im p(std::floor((a.x + b.x - bw) * .5f), b.y - px(70)), q(p.x + bw, p.y + px(54));
		dl->AddRectFilled(p, q, IM_COL32(14, 16, 20, 235), px(10));
		text(dl, Type::Strong, Im(p.x + px(16), p.y + px(9)), kText, t);
		dl->AddRectFilled(Im(p.x + px(16), q.y - px(15)), Im(q.x - px(16), q.y - px(10)), IM_COL32(255, 255, 255, 30), px(3));
		if (k > .01f) dl->AddRectFilled(Im(p.x + px(16), q.y - px(15)), Im(p.x + px(16) + (bw - px(32)) * std::min(1.f, k), q.y - px(10)), kGold, px(3));
	}
	// ---- what is dragged here: a look, a word, a picture, a replay to watch
	if (carry_.what && !make_.on) {
		if (given(a.x, a.y, b.x, b.y, {Carry::Style})) style(carry_.id.c_str());
		if (given(a.x, a.y, b.x, b.y, {Carry::Replay})) {
			const std::string f = carry_.id;
			addFrom_.clear();
			onFilm_ = false, wantPause_ = false, in_ = out_ = -1, ask([this, f] { load(f, 0); });
		}
		if (carry_.over) dl->AddRect(a, b, kGold, px(6), ImDrawCornerFlags_All, px(2));
	}
	// ---- the chosen word: dragged and made bigger right on the picture
	Scene* s = onFilm_ ? sel() : nullptr;
	if (s && shown && painter_ && !make_.on && !playing_ && settled_ && right_ == 4 && layer_ < int(shown_.layers.size()) && shown_.layers[size_t(layer_)].place != InWorld) {
		const Layer& q = shown_.layers[size_t(layer_)];
		const float sh = painter_->shapeOf(q), here = share();
		if (sh > 0 && here >= q.from - .001f && here <= q.to + .001f) {
			const float k = q.anchor == Screen ? .5f : .5f, ox = q.anchor == AtBall ? painter_->ballX : q.anchor == AtCar ? painter_->carX : .5f, oy = q.anchor == AtBall ? painter_->ballY : q.anchor == AtCar ? painter_->carY : .5f;
			const Im m(a.x + (ox + q.x * k) * iw, a.y + (oy + q.y * k) * ih);
			const float hw = q.size * .5f * iw * (q.kind ? 1 : .88f), hh = q.size * .5f * iw / sh * (q.kind ? 1 : .62f), r = q.turn * 3.14159265f / 180, c = std::cos(r), d = std::sin(r);
			Im p[4];
			const float sx[] = {-1, 1, 1, -1}, sy[] = {-1, -1, 1, 1};
			for (int i = 0; i < 4; i++) p[i] = Im(m.x + sx[i] * hw * c - sy[i] * hh * d, m.y + sx[i] * hw * d + sy[i] * hh * c);
			dl->PushClipRect(a, b, true);
			dl->AddPolyline(p, 4, drag_ == OnPicture || drag_ == OnCorner ? kGold : IM_COL32(255, 255, 255, 190), true, std::max(1.f, px(1.3f)));
			bool corner = false;
			for (const Im& o : p) {
				dl->AddRectFilled(Im(o.x - px(4), o.y - px(4)), Im(o.x + px(4), o.y + px(4)), IM_COL32_WHITE, px(2));
				corner = corner || (over && std::hypot(io.MousePos.x - o.x, io.MousePos.y - o.y) < px(10));
			}
			dl->PopClipRect();
			seen("view.word", Im(m.x - px(6), m.y - px(6)), Im(m.x + px(6), m.y + px(6))), seen("view.corner", Im(p[2].x - px(3), p[2].y - px(3)), Im(p[2].x + px(3), p[2].y + px(3)));
			const float lx = (io.MousePos.x - m.x) * c + (io.MousePos.y - m.y) * d, ly = -(io.MousePos.x - m.x) * d + (io.MousePos.y - m.y) * c;
			const bool inside = over && std::fabs(lx) < hw && std::fabs(ly) < hh;
			if (corner) ImGui::SetMouseCursor(ImGuiMouseCursor_ResizeNWSE);
			else if (inside) ImGui::SetMouseCursor(ImGuiMouseCursor_ResizeAll);
			if (ImGui::IsItemClicked(0) && (corner || inside)) drag_ = corner ? OnCorner : OnPicture, dragFrom_ = film_, dragOff_ = std::max(1.f, std::hypot(io.MousePos.x - m.x, io.MousePos.y - m.y)), dragWas_ = q.size;
			const std::string at = "layer" + std::to_string(layer_) + ".";
			if (drag_ == OnPicture && (io.MouseDelta.x != 0 || io.MouseDelta.y != 0)) {
				float vx[3] = {q.x + io.MouseDelta.x / iw / k}, vy[3] = {q.y + io.MouseDelta.y / ih / k};
				change(*s, at + "x", here, vx), change(*s, at + "y", here, vy), changed(L("Text verschoben", "Text moved"));
			} else if (drag_ == OnCorner && io.MouseDelta.x * io.MouseDelta.x + io.MouseDelta.y * io.MouseDelta.y > 0) {
				float v[3] = {std::max(.03f, std::min(4.f, dragWas_ * std::hypot(io.MousePos.x - m.x, io.MousePos.y - m.y) / dragOff_))};
				change(*s, at + "size", here, v), changed(L("Grösse", "Size"));
			}
		}
	}
	if ((drag_ == OnPicture || drag_ == OnCorner) && !ImGui::IsMouseDown(0)) drag_ = NoDrag;
	// ---- the whole replay
	if (strip) uiStrip(x + px(16), y + h - bar + px(4), w - px(32), strip - px(8), onFilm_);
	// ---- play
	const float by = y + h - px(50), mid = std::floor(x + w * .5f), bh = px(38);
	const bool runs = onFilm_ ? playing_ : !wantPause_ && inReplay_;
	const auto at = [&](float dx, float size) { ImGui::SetCursorScreenPos(Im(std::floor(mid + dx - size * .5f), std::floor(by + (bh - size) * .5f))); };
	at(-px(92), px(32));
	if (iconButton("view.start", Icon::ToStart, L("Zum Anfang", "To the start"), L("Pos 1", "Home")) && !make_.on) onFilm_ ? jump(0) : ask([this] { skip(0); });
	at(-px(50), px(32));
	if (iconButton("view.back", Icon::Back, L("Ein Stück zurück", "A little back"), "\xe2\x86\x90") && !make_.on) step(-.1f);
	at(0, px(40));
	{
		const Im p = ImGui::GetCursorScreenPos(), q(p.x + px(40), p.y + px(40));
		const bool hit = ImGui::InvisibleButton("view.play", Im(px(40), px(40)));
		seen("view.play", p, q);
		const float k = soft(ImGui::GetID("view.play"), ImGui::IsItemHovered());
		dl->AddCircleFilled(Im((p.x + q.x) * .5f, (p.y + q.y) * .5f), px(19) + k * px(1), mix(IM_COL32(226, 229, 235, 255), IM_COL32(255, 255, 255, 255), k), 40);
		icon(dl, runs ? Icon::Pause : Icon::Play, Im((p.x + q.x) * .5f + (runs ? 0 : px(1)), (p.y + q.y) * .5f), px(20), IM_COL32(18, 20, 25, 255));
		tip(runs ? L("Pause", "Pause") : L("Abspielen", "Play"), L("Leertaste", "Space"));
		if (hit && !make_.on) play(!runs);
	}
	at(px(50), px(32));
	if (iconButton("view.forward", Icon::Forward, L("Ein Stück vor", "A little on"), "\xe2\x86\x92") && !make_.on) step(.1f);
	at(px(92), px(32));
	if (iconButton("view.end", Icon::ToEnd, L("Zum Ende", "To the end"), L("Ende", "End"), {false, !onFilm_}) && !make_.on) jump(lengthOf(film_));
	const std::string is = clockOf(onFilm_ ? t_ : now_), all = clockOf(onFilm_ ? lengthOf(film_) : end_);
	const float ty = by + (bh - heightOf(Type::Strong)) * .5f - face.u;
	text(dl, Type::Strong, Im(x + px(18), ty), kText, is.c_str());
	text(dl, Type::Body, Im(x + px(18) + widthOf(Type::Strong, "0:00.00") + px(10), ty), kFaint, all.c_str());
	if (!onFilm_ && inReplay_) {
		const char* add = L("Szene", "Scene");
		const char *from = L("Anfang", "In"), *to = L("Ende", "Out");
		const float aw = widthOf(Type::Strong, add) + px(54), fw1 = widthOf(Type::Strong, from) + px(46), tw1 = widthOf(Type::Strong, to) + px(46);
		ImGui::SetCursorScreenPos(Im(x + w - aw - px(14), by + px(2)));
		if (button("view.add", add, Icon::Plus, Kind::Main, aw, L("Das markierte Stück in den Film", "The marked part into the film"), L("Eingabe", "Enter"))) addScene();
		ImGui::SetCursorScreenPos(Im(x + w - aw - fw1 - tw1 - px(28), by + px(2)));
		if (button("view.in", from, Icon::In, in_ >= 0 ? Kind::Soft : Kind::Ghost, fw1, L("Anfang der Szene hier", "The scene begins here"), "I")) in_ = now_;
		ImGui::SameLine(0, px(4));
		if (button("view.out", to, Icon::Out, out_ >= 0 ? Kind::Soft : Kind::Ghost, tw1, L("Ende der Szene hier", "The scene ends here"), "O")) out_ = now_;
	}
	uiSaid(x, y, w);
}

void Desk::uiStrip(float x, float y, float w, float h, bool slim) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const ImGuiIO& io = ImGui::GetIO();
	ImGui::SetCursorScreenPos(Im(x, y));
	ImGui::InvisibleButton("view.strip", Im(w, h));
	seen("view.strip", Im(x, y), Im(x + w, y + h));
	const bool over = ImGui::IsItemHovered();
	const auto X = [&](float t) { return x + w * std::max(0.f, std::min(1.f, t / end_)); };
	const float mid = std::floor(y + h * .5f), t2 = slim ? px(2) : px(11);
	dl->AddRectFilled(Im(x, mid - t2), Im(x + w, mid + t2), slim ? IM_COL32(44, 48, 58, 255) : IM_COL32(29, 32, 39, 255), slim ? t2 : px(6));
	const std::string here = plainPath(file_);
	for (auto& s : film_.scenes)
		if (plainPath(s.replay) == here) dl->AddRectFilled(Im(X(s.from), mid - t2), Im(std::max(X(s.from) + 2, X(s.to)), mid + t2), IM_COL32(229, 180, 83, slim ? 120 : 70), slim ? 0 : px(2));
	if (in_ >= 0 && !slim) {
		const float a = X(in_), b = std::max(a + 2, X(out_ > in_ ? out_ : now_));
		dl->AddRectFilled(Im(a, mid - t2), Im(b, mid + t2), IM_COL32(79, 200, 131, 80), px(3));
		dl->AddRect(Im(a, mid - t2), Im(b, mid + t2), kGood, px(3), ImDrawCornerFlags_All, px(1.5f));
	}
	int goal = -1;
	for (size_t i = 0; i < goals_.size(); i++) {
		const float gx = X(goals_[i]);
		const bool on = over && std::fabs(io.MousePos.x - gx) < px(8);
		if (on) goal = int(i);
		if (slim) dl->AddCircleFilled(Im(gx, mid), on ? px(4) : px(3), IM_COL32(214, 218, 226, 255), 12);
		else dl->AddCircleFilled(Im(gx, mid), on ? px(11) : px(9), IM_COL32(44, 48, 58, 255), 20), icon(dl, Icon::Ball, Im(gx, mid), on ? px(18) : px(15), kText, 2);
	}
	dl->AddRectFilled(Im(X(now_) - px(1), mid - t2 - px(3)), Im(X(now_) + px(1), mid + t2 + px(3)), IM_COL32_WHITE, 1);
	if (goal >= 0) tip((std::string(L("Tor von ", "Goal by ")) + goalBy_[size_t(goal)]).c_str(), clockOf(goals_[size_t(goal)], false).c_str());
	else if (slim) tip(L("Das ganze Replay: drück, um es zu sehen", "The whole replay: press to see it"));
	if (!ImGui::IsItemActive() || make_.on) return;
	static long long last = 0;
	const long long ms = (long long)GetTickCount64();
	const float to = (io.MousePos.x - x) / w * end_;
	// a click on a goal begins a little before it
	if (ImGui::IsItemActivated() && goal >= 0) {
		const size_t g = size_t(goal);
		last = ms + 400, onFilm_ = false, playing_ = false, wantPause_ = false, music_.stop(), ask([this, g] { skipToGoal(g); });
	} else if (ms - last > 160 || ImGui::IsItemActivated()) {
		last = ms, onFilm_ = false, playing_ = false, music_.stop(), ask([this, to] { skip(to); });
	}
}

}  // namespace montage
