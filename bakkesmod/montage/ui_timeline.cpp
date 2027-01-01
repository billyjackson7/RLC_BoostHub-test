// The film across the bottom: words, scenes, music, each on its own line, over one ruler. Everything lies where it is
// seen and heard, and is dragged, cut and moved there.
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

void Desk::uiTimeline(float x, float y, float w, float h) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	ImGuiIO& io = ImGui::GetIO();
	const Im mouse = io.MousePos;
	const bool free = ImGui::IsWindowHovered(ImGuiHoveredFlags_ChildWindows) && !menuOpen() && !carry_.what;
	Scene* s = sel();
	// ---- the upper edge can be dragged
	if ((free && mouse.y < y + px(5)) || drag_ == Panel) {
		ImGui::SetMouseCursor(ImGuiMouseCursor_ResizeNS);
		dl->AddRectFilled(Im(x + w * .5f - px(24), y + px(2)), Im(x + w * .5f + px(24), y + px(4)), IM_COL32(255, 255, 255, 90), px(1));
		if (drag_ == NoDrag && ImGui::IsMouseClicked(0)) drag_ = Panel;
		if (drag_ == Panel) low_ -= io.MouseDelta.y / ui_;
	}
	// ---- what can be done with a scene
	const float ty = y + px(8);
	ImGui::SetCursorScreenPos(Im(x + px(10), ty));
	const auto gap = [&] {
		const Im p(ImGui::GetItemRectMax().x + px(7), ty + px(8));
		dl->AddRectFilled(p, Im(p.x + std::max(1.f, px(1)), p.y + px(16)), kLine2);
		ImGui::SameLine(0, px(15));
	};
	const bool none = !s, still = make_.on;
	if (iconButton("time.split", Icon::Split, L("An der weissen Linie teilen", "Split at the white line"), "S", {false, none || still || !onFilm_})) cutHere();
	ImGui::SameLine(0, px(2));
	if (iconButton("time.copy", Icon::Copy, L("Szene verdoppeln", "Duplicate the scene"), L("Strg D", "Ctrl D"), {false, none || still})) duplicate(), s = sel();
	ImGui::SameLine(0, px(2));
	if (iconButton("time.delete", Icon::Trash, wordPicked_ ? L("Text löschen", "Delete the text") : L("Szene löschen", "Delete the scene"), L("Entf", "Del"), {false, none || still})) erase(), s = sel();
	gap();
	if (iconButton("time.look.copy", Icon::LookCopy, L("Look kopieren", "Copy the look"), L("Strg Umschalt C", "Ctrl Shift C"), {false, none})) copyLook();
	ImGui::SameLine(0, px(2));
	if (iconButton("time.look.paste", Icon::LookPaste, L("Look einfügen", "Paste the look"), L("Strg Umschalt V", "Ctrl Shift V"), {false, none || looks_ < 0})) pasteLook();
	ImGui::SameLine(0, px(2));
	if (iconButton("time.look.all", Icon::LookAll, L("Diesen Look allen Szenen geben", "Give this look to all scenes"), nullptr, {false, none})) lookForAll();
	// ---- how near one is
	{
		const float sw = px(130), x0 = x + w - px(10) - px(32) * 4 - px(6) * 2 - sw - px(15);
		ImGui::SetCursorScreenPos(Im(x0, ty));
		if (iconButton("time.snap", Icon::Magnet, L("Einrasten an Beats und Kanten (Umschalt: kurz aus)", "Snap to beats and edges (Shift: off for now)"), nullptr, {snap_})) snap_ = !snap_;
		gap();
		if (iconButton("time.fit", Icon::Fit, L("Den ganzen Film zeigen", "Show the whole film"), nullptr, {false, film_.scenes.empty()})) fit();
		ImGui::SameLine(0, px(2));
		if (iconButton("time.out", Icon::ZoomOut, L("Weiter weg", "Further away"), "-")) zoom_ = std::max(8.f, zoom_ / 1.3f);
		ImGui::SameLine(0, px(4));
		ImGui::SetCursorPosY(ImGui::GetCursorPosY() + px(1));
		float z = std::log(zoom_ / 8);
		if (slider("time.zoom", &z, 0, std::log(500.f / 8), 1, sw)) zoom_ = 8 * std::exp(z);
		ImGui::SetCursorScreenPos(Im(x + w - px(42), ty));
		if (iconButton("time.in", Icon::ZoomIn, L("Näher", "Nearer"), "+")) zoom_ = std::min(500.f, zoom_ * 1.3f);
	}
	// ---- the lines: words, scenes, music
	const float head = px(118), x0 = x + head, x1 = x + w - px(8), top = y + px(48), ruler = px(26), all = lengthOf(film_), bottom = y + h - px(10);
	size_t most = 1;
	for (auto& c : film_.scenes) most = std::max(most, c.layers.size());
	const float gapY = px(5), mh = px(56), room = bottom - top - ruler - mh - gapY * 3;
	const float rowH = std::floor(std::max(px(15), std::min(px(28), (room - px(70)) / float(most))));
	const float wy = top + ruler + gapY, sy = wy + rowH * float(most) + gapY, sh = std::floor(std::max(px(50), std::min(px(170), bottom - sy - mh - gapY))), my = sy + sh + gapY;
	const float pps = zoom_ * ui_, view = (x1 - x0) / pps;
	scroll_ = std::max(0.f, std::min(std::max(0.f, all - view * .7f), scroll_));
	if (playing_ && onFilm_ && (t_ < scroll_ || t_ > scroll_ + view * .92f)) scroll_ = std::max(0.f, t_ - view * .1f);
	const auto X = [&](float t) { return x0 + (t - scroll_) * pps; };
	const float mt = scroll_ + (mouse.x - x0) / pps;
	const auto lane = [&](float a, float b, Icon i, const char* name, const char* under) {
		dl->AddRectFilled(Im(x0, a), Im(x1, b), IM_COL32(255, 255, 255, 7), px(4));
		const float mid = (a + b) * .5f - (under && *under ? px(8) : 0);
		icon(dl, i, Im(x + px(24), mid), px(18), kDim);
		text(dl, Type::Body, Im(x + px(40), mid - heightOf(Type::Body) * .5f - face.u), kDim, name, head - px(46));
		if (under && *under) text(dl, Type::Small, Im(x + px(40), mid + px(9)), kFaint, under, head - px(46));
	};
	char n[90] = "";
	if (!film_.scenes.empty()) std::snprintf(n, sizeof n, "%d %s", int(film_.scenes.size()), film_.scenes.size() == 1 ? L("Szene", "scene") : L("Szenen", "scenes"));
	lane(wy, sy - gapY, Icon::Text, L("Text", "Text"), "");
	lane(sy, sy + sh, Icon::Film, L("Film", "Film"), n);
	lane(my, my + mh, Icon::Music, L("Musik", "Music"), "");
	if (sound_.ok()) {
		ImGui::SetCursorScreenPos(Im(x + px(36), my + mh * .5f + px(2)));
		if (slider("time.volume", &film_.musicVolume, 0, 1, 1, px(74))) changed(L("Lautstärke", "Volume"));
		tip(L("Lautstärke der Musik", "How loud the music is"));
	}
	// ---- the ruler
	dl->PushClipRect(Im(x0, top), Im(x1, y + h - px(4)), true);
	{
		const float steps[] = {.1f, .2f, .5f, 1, 2, 5, 10, 15, 30, 60, 120};
		float st = 120;
		for (float v : steps)
			if (v * pps > px(74)) {
				st = v;
				break;
			}
		const int parts = st == .2f || st == 2 ? 4 : st == 15 ? 3 : st == 30 ? 6 : 5;
		const float one = st / float(parts);
		for (int i = int(std::floor(scroll_ / one)); float(i) * one < scroll_ + view; i++) {
			const float gx = std::floor(X(float(i) * one));
			const bool big = i % parts == 0;
			dl->AddRectFilled(Im(gx, top + ruler - px(big ? 9 : 4)), Im(gx + std::max(1.f, px(1)), top + ruler), IM_COL32(255, 255, 255, big ? 80 : 36));
			if (!big) continue;
			char b[20];
			const float t = float(i) * one;
			if (st < 1) std::snprintf(b, sizeof b, "%d:%04.1f", int(t + .001f) / 60, std::fmod(t + .001f, 60.f));
			else std::snprintf(b, sizeof b, "%d:%02d", int(t + .5f) / 60, int(t + .5f) % 60);
			text(dl, Type::Small, Im(gx + px(5), top + px(1)), kFaint, b);
		}
	}
	// ---- the scenes
	const char* worlds[] = {L("Arena", "Arena"), L("Leere", "Void"), L("Schwarzes Loch", "Black hole"), L("Neon-Raum", "Neon room"), L("Galaxie", "Galaxy"), L("Wurmloch", "Wormhole"), L("Retro-Sonne", "Retro sun"), "Inferno", L("Polarlicht", "Aurora"), L("Code-Regen", "Code rain"), L("Neon-Arena", "Neon arena"), L("Eigenes Bild", "Own picture")};
	const bool in = free && mouse.x > x0 && mouse.x < x1 && mouse.y > top && mouse.y < bottom + px(6);
	enum { Nowhere, Body, Left, Right, Badge, Point, WordBody, WordLeft, WordRight, Tune } what = Nowhere;
	int hit = -1, hitWord = -1;
	float hitKey = -1;
	std::string lane2;  // a word too long for its place: shown over it
	const float title = px(21), edge = px(7);
	float t = 0;
	for (int i = 0; i < int(film_.scenes.size()); i++) {
		const Scene& c = film_.scenes[size_t(i)];
		const float len = lengthOf(c), start = t;
		t += len;
		const Im a(std::floor(X(start)) + 1, sy), b(std::floor(X(start + len)) - 1, sy + sh);
		// (wider than one point, always)
		const Im e(std::max(a.x + 2, b.x), b.y);
		const bool chosen = i == scene_ && onFilm_, over = in && mouse.y > sy && mouse.y < sy + sh && mouse.x >= a.x - 1 && mouse.x < e.x + 1;
		if (over) hit = i, what = Body;
		if (e.x < x0 || a.x > x1) continue;
		seen("scene." + std::to_string(i), a, e);
		const float round = std::min(px(6), (e.x - a.x) * .3f), lift = drag_ == Move && dragScene_ == i ? .35f : 1;
		const bool keys = !c.tracks.empty(), slim = e.x - a.x < px(34);
		dl->AddRectFilled(a, e, chosen ? mix(IM_COL32(43, 47, 57, 255), kGold, .12f) : over ? IM_COL32(54, 59, 71, 255) : IM_COL32(43, 47, 57, 255), round);
		dl->PushClipRect(a, e, true);
		// pictures of it, one beside the other
		const Im pa(a.x, a.y + title), pb(e.x, e.y);
		{
			const float ph = pb.y - pa.y, tw = std::floor(ph * (film_.tall ? 9 / 16.f : 16 / 9.f));
			const float from = std::max(pa.x, pa.x + std::floor((x0 - pa.x) / tw) * tw);
			bool some = false;
			// (narrower than one picture: its middle)
			const float off = pb.x - pa.x < tw ? (tw - (pb.x - pa.x)) * .5f : 0;
			for (float q = from - off; q < std::min(pb.x, x1); q += tw) {
				const float u = std::max(0.f, std::min(len, (std::min(q + tw, pb.x) * .5f + std::max(q, pa.x) * .5f - X(start)) / pps));
				const Bit bit = bitOf(size_t(i), replayAt(c, std::min(u, len * .98f)));
				if (!bit.tex) {
					if (!some) colours(dl, pa, pb, c.look, 0);
					break;
				}
				some = true;
				dl->AddImage(bit.tex, Im(q, pa.y), Im(q + tw, pb.y), Im(bit.u0, bit.v0), Im(bit.u1, bit.v1), fade(IM_COL32_WHITE, lift));
			}
		}
		if (!slim) {
			char len1[20];
			std::snprintf(len1, sizeof len1, "%.1f s", len);
			const float lw = widthOf(Type::Small, len1), most1 = e.x - a.x - px(14);
			// (whole or not at all: no name is cut off)
			std::snprintf(n, sizeof n, "%d   %s", i + 1, worlds[c.look.world]);
			const float nw = widthOf(Type::Small, n);
			if (nw > most1) std::snprintf(n, sizeof n, "%d", i + 1);
			const bool both = most1 > lw + px(14) + nw;
			text(dl, Type::Small, Im(a.x + px(7), a.y + px(2)), chosen ? kGold2 : kText, n, both ? most1 - lw - px(8) : most1);
			if (both) text(dl, Type::Small, Im(e.x - lw - px(7), a.y + px(2)), IM_COL32(168, 173, 184, 255), len1);
		}
		if (std::fabs(c.speed0 - 1) + std::fabs(c.speed1 - 1) > .01f && e.x - a.x > px(56)) {
			if (std::fabs(c.speed0 - c.speed1) < .02f) std::snprintf(n, sizeof n, "%.2gx", c.speed0);
			else std::snprintf(n, sizeof n, "%.2g \xe2\x86\x92 %.2gx", c.speed0, c.speed1);
			const float sw = widthOf(Type::Small, n) + px(12), ry = e.y - px(keys ? 38 : 24);
			if (e.x - a.x > sw + px(12)) dl->AddRectFilled(Im(a.x + px(5), ry), Im(a.x + px(5) + sw, ry + px(19)), IM_COL32(12, 14, 18, 200), px(5)), text(dl, Type::Small, Im(a.x + px(11), ry + px(1)), kText, n);
		}
		// the points of this scene, all in one line
		if (keys) {
			const float ky = e.y - px(9), r = px(4.5f);
			dl->AddRectFilled(Im(a.x, e.y - px(17)), e, IM_COL32(10, 12, 16, 170));
			for (auto& k : c.tracks)
				for (auto& q : k.points) {
					const float kx = std::floor(std::max(a.x + px(4), std::min(e.x - px(4), X(start + q.u * len))));
					const bool on = over && chosen && std::fabs(mouse.x - kx) < px(6) && mouse.y > e.y - px(18) && what != Point;
					if (on) what = Point, hitKey = q.u;
					const bool lit = on || (drag_ == KeyMove && chosen && std::fabs(q.u - dragKey_) < .0005f);
					dl->AddQuadFilled(Im(kx, ky - r), Im(kx + r, ky), Im(kx, ky + r), Im(kx - r, ky), lit ? IM_COL32_WHITE : chosen ? kGold : mix(kGold, IM_COL32(60, 60, 64, 255), .3f));
					if (chosen) seen("point." + std::to_string(int(q.u * 100 + .5f)), Im(kx - r, ky - r), Im(kx + r, ky + r));
				}
		}
		dl->PopClipRect();
		if (chosen) dl->AddRect(a, e, kGold, round, ImDrawCornerFlags_All, px(2));
		// ---- the change at its start
		if (i && c.trans != Cut) {
			const float tl = std::min(len, c.transLen) * pps, bs = px(20);
			dl->AddRectFilledMultiColor(Im(a.x, pa.y), Im(std::min(e.x, a.x + tl), pb.y), IM_COL32(255, 255, 255, 90), IM_COL32(255, 255, 255, 0), IM_COL32(255, 255, 255, 0), IM_COL32(255, 255, 255, 90));
			const Im m(a.x - 1, std::floor((pa.y + pb.y) * .5f)), ba(m.x - bs * .5f, m.y - bs * .5f), bb(ba.x + bs, ba.y + bs);
			const bool on = in && mouse.x >= ba.x && mouse.x < bb.x && mouse.y >= ba.y && mouse.y < bb.y;
			if (on) what = Badge, hit = i;
			dl->AddRectFilled(Im(ba.x - 1, ba.y - 1), Im(bb.x + 1, bb.y + 1), IM_COL32(12, 14, 18, 255), px(6));
			dl->AddRectFilled(ba, bb, on ? IM_COL32_WHITE : chosen && right_ == 6 ? kGold : IM_COL32(206, 210, 219, 255), px(5));
			icon(dl, Icon::Trans, m, px(14), IM_COL32(24, 27, 33, 255), 2);
			seen("change.at." + std::to_string(i), ba, bb);
		}
		if (over && what == Body && hit == i) what = mouse.x > e.x - edge ? Right : mouse.x < a.x + edge ? Left : Body;
		// (two handles show where it can be pulled)
		if ((over && (what == Left || what == Right) && drag_ == NoDrag) || ((drag_ == EdgeEnd || drag_ == EdgeStart) && dragScene_ == i)) {
			const bool l = drag_ == EdgeStart || (drag_ == NoDrag && what == Left);
			dl->AddRectFilled(Im(l ? a.x : e.x - px(5), a.y), Im(l ? a.x + px(5) : e.x, e.y), kGold, px(3));
		}
		// ---- its words
		for (int k = 0; k < int(c.layers.size()); k++) {
			const Layer& q = c.layers[size_t(k)];
			const Im la(std::floor(X(start + q.from * len)) + 1, wy + rowH * k + 1), lb(std::max(la.x + px(6), std::floor(X(start + q.to * len)) - 1), la.y + rowH - 2);
			if (lb.x < x0 || la.x > x1) continue;
			const bool on = chosen && wordPicked_ && layer_ == k, ov = in && mouse.x >= la.x && mouse.x < lb.x && mouse.y >= la.y && mouse.y < lb.y;
			if (ov) hit = i, hitWord = k, what = mouse.x > lb.x - edge ? WordRight : mouse.x < la.x + edge ? WordLeft : WordBody;
			seen("words." + std::to_string(i) + "." + std::to_string(k), la, lb);
			dl->AddRectFilled(la, lb, on ? kPlumHot : ov ? kPlumHot : kPlum, px(5));
			dl->PushClipRect(la, lb, true);
			icon(dl, q.kind ? Icon::Image : Icon::Text, Im(la.x + px(12), (la.y + lb.y) * .5f), std::min(px(14), rowH * .7f), IM_COL32(214, 208, 244, 255), 2);
			const std::string word = q.kind ? stemOf(q.file) : q.text;
			if (rowH > px(20) && (widthOf(Type::Small, word.c_str()) <= lb.x - la.x - px(27) || lb.x - la.x > px(110))) text(dl, Type::Small, Im(la.x + px(23), la.y + (lb.y - la.y - heightOf(Type::Small)) * .5f - face.u), IM_COL32(236, 233, 250, 255), word.c_str(), lb.x - la.x - px(27));
			else if (ov && !word.empty()) lane2 = word;
			dl->PopClipRect();
			if (on) dl->AddRect(la, lb, kGold, px(5), ImDrawCornerFlags_All, px(1.5f));
		}
	}
	// ---- an empty film: one line says how to begin
	if (film_.scenes.empty()) {
		const Im a(x0 + px(6), sy + px(4)), b(x1 - px(6), sy + sh - px(4));
		const float k = carry_.what == Carry::Replay ? 1.f : 0.f;
		for (float q = a.x; q < b.x; q += px(14)) dl->AddRectFilled(Im(q, a.y), Im(std::min(b.x, q + px(8)), a.y + px(1.5f)), mix(IM_COL32(74, 79, 92, 255), kGold, k)), dl->AddRectFilled(Im(q, b.y - px(1.5f)), Im(std::min(b.x, q + px(8)), b.y), mix(IM_COL32(74, 79, 92, 255), kGold, k));
		const char* how = addFrom_.empty() ? L("Zieh ein Replay hierher oder markier darin eine Stelle und drück auf «+ Szene».", "Drag a replay here, or mark a part of it and press \"+ Scene\".") : L("Die Szene kommt, sobald das Replay geladen ist …", "The scene comes as soon as the replay has loaded …");
		const float iw = px(34), tw = widthOf(Type::Body, how), tx = x0 + (x1 - x0 - tw - iw) * .5f;
		icon(dl, Icon::Replay, Im(tx + px(10), (a.y + b.y) * .5f), px(22), kGold);
		text(dl, Type::Body, Im(tx + iw, (a.y + b.y - heightOf(Type::Body)) * .5f - face.u), kText, how);
	}
	// ---- the music
	if (sound_.ok()) {
		const float a = std::floor(X(std::max(0.f, -film_.musicFrom))), b = X(sound_.seconds() - film_.musicFrom), end = X(all);
		const bool over = in && mouse.y > my && mouse.y < my + mh && mouse.x > a && mouse.x < b;
		if (over) what = Tune;
		dl->AddRectFilled(Im(a, my), Im(b, my + mh), over || drag_ == MusicMove ? IM_COL32(29, 66, 70, 255) : kTeal, px(6));
		const float mid = my + mh * .5f + px(6), tall = mh * .5f - px(9), step1 = std::max(2.f, px(3)), bar = std::max(1.f, px(2));
		for (float q = std::max(x0, a) - std::fmod(std::max(x0, a) - x0 + scroll_ * pps, step1); q < std::min(x1, b); q += step1) {
			const float from = (scroll_ + (q - x0) / pps + film_.musicFrom) * 100, to = from + step1 / pps * 100;
			if (from < 0) continue;
			if (size_t(from) >= peaks_.size()) break;
			// (zoomed out, one line stands for many moments: the loudest)
			float v = 0;
			for (size_t k = size_t(from); k < std::min(peaks_.size(), size_t(to) + 1); k++) v = std::max(v, peaks_[k]);
			const float r = std::max(px(1), v * tall);
			dl->AddRectFilled(Im(q, mid - r), Im(q + bar, mid + r), q < end ? kWave : IM_COL32(98, 190, 186, 70));
		}
		for (float bt : beats_) {
			bt -= film_.musicFrom;
			if (bt > scroll_ && bt < scroll_ + view) dl->AddRectFilled(Im(std::floor(X(bt)), my + px(3)), Im(std::floor(X(bt)) + std::max(1.f, px(1)), my + mh - px(3)), fade(kGold2, .28f));
		}
		const float nx = std::max(a, x0) + px(8);
		const std::string name = stemOf(film_.music);
		const float nw = std::min(widthOf(Type::Small, name.c_str()), b - nx - px(6));
		dl->AddRectFilled(Im(nx - px(4), my + px(2)), Im(nx + nw + px(5), my + px(19)), IM_COL32(18, 42, 46, 225), px(4));
		text(dl, Type::Small, Im(nx, my + px(1)), IM_COL32(206, 236, 234, 255), name.c_str(), nw + 1);
		seen("time.music", Im(std::max(a, x0), my), Im(std::min(b, x1), my + mh));
	} else {
		text(dl, Type::Body, Im(x0 + px(12), my + (mh - heightOf(Type::Body)) * .5f), kFaint, soundBusy_ ? L("Die Musik wird gelesen …", "Reading the music …") : L("Zieh Musik hierher", "Drag music here"));
	}
	seen("time.lane.music", Im(x0, my), Im(x1, my + mh)), seen("time.lane.film", Im(x0, sy), Im(x1, sy + sh)), seen("time.ruler", Im(x0, top), Im(x1, top + ruler));
	// (behind its end there is no film)
	if (!film_.scenes.empty()) dl->AddRectFilled(Im(std::floor(X(all)), top + ruler), Im(std::floor(X(all)) + std::max(1.f, px(1)), my + mh), IM_COL32(255, 255, 255, 46));

	// ---------------------------------------------------------------- the mouse on it
	const auto near1 = [&](float v, float to) { return std::fabs(v - to) * pps < px(8); };
	const auto snap = [&](float v, bool edges) {
		snapAt_ = -1;
		if (io.KeyShift || !snap_) return v;
		float best = v, d = 1e9f;
		const auto look = [&](float c) {
			if (near1(v, c) && std::fabs(v - c) < d) d = std::fabs(v - c), best = c, snapAt_ = c;
		};
		for (float b : beats_) look(b - film_.musicFrom);
		if (edges) {
			look(t_);
			float at = 0;
			for (auto& c : film_.scenes) look(at), at += lengthOf(c);
			look(at);
		}
		return best;
	};
	if (in && drag_ == NoDrag) {
		if (what == Left || what == Right || what == WordLeft || what == WordRight) ImGui::SetMouseCursor(ImGuiMouseCursor_ResizeEW);
		else if (what == Tune || what == Badge || what == Point) ImGui::SetMouseCursor(ImGuiMouseCursor_Hand);
	}
	if (in && io.MouseWheel != 0) {
		if (io.KeyCtrl) {
			const float at = mt;
			zoom_ = std::max(8.f, std::min(500.f, zoom_ * (io.MouseWheel > 0 ? 1.2f : 1 / 1.2f)));
			scroll_ = at - (mouse.x - x0) / (zoom_ * ui_);
		} else {
			scroll_ -= io.MouseWheel * view * .1f;
		}
	}
	const bool press = in && !make_.on && !ImGui::IsAnyItemHovered();
	const auto toFilm = [&] { onFilm_ = true, playing_ = false, music_.stop(); };
	if (press && ImGui::IsMouseClicked(0)) {
		dragFrom_ = film_, dragScene_ = hit, dragWas_ = mouse.x;
		if (what != WordBody && what != WordLeft && what != WordRight) wordPicked_ = false;
		switch (what) {
		case Tune: drag_ = MusicMove, toFilm(); break;
		case Badge: scene_ = hit, right_ = 6, jump(startOf(film_, hit) + .001f); break;
		case Right: case Left: drag_ = what == Right ? EdgeEnd : EdgeStart, scene_ = hit, toFilm(); break;
		case Point: drag_ = KeyMove, dragKey_ = hitKey, jump(startOf(film_, hit) + hitKey * lengthOf(film_.scenes[size_t(hit)])), scene_ = hit; break;
		case WordBody: case WordLeft: case WordRight: {
			const Scene& c = film_.scenes[size_t(hit)];
			const Layer& q = c.layers[size_t(hitWord)];
			drag_ = what == WordBody ? WordMove : what == WordLeft ? WordStart : WordEnd;
			const float start = startOf(film_, hit), len = lengthOf(c), u = (t_ - start) / std::max(.01f, len);
			dragOff_ = mt - (start + q.from * len);
			// (it shows itself: where it is not seen now, the film goes there)
			if (!onFilm_ || u < q.from || u >= q.to) jump(start + len * (q.from + .35f * (q.to - q.from)));
			scene_ = hit, layer_ = hitWord, wordPicked_ = true, right_ = 4;
			break;
		}
		default:
			if (!film_.scenes.empty()) drag_ = what == Body ? Press : Time, toFilm();
		}
	}
	if (press && ImGui::IsMouseClicked(1) && hit >= 0) {
		menuScene_ = hit;
		if (what == Point) menuKey_ = hitKey, scene_ = hit, openMenu("time.point");
		else {
			if (what == WordBody || what == WordLeft || what == WordRight) layer_ = hitWord, wordPicked_ = true, right_ = 4;
			else wordPicked_ = false;
			// (the white line stays where it is when it stands in this scene: "split here" means it)
			float u = 0;
			if (!onFilm_ || sceneOf(film_, t_, &u) != hit || u < .1f || u > lengthOf(film_.scenes[size_t(hit)]) - .1f) jump(mt);
			scene_ = hit, openMenu("time.scene");
		}
	}
	const bool up = !ImGui::IsMouseDown(0);
	if (drag_ != NoDrag && up) {
		if (drag_ == Move && dragScene_ >= 0 && dragScene_ < int(film_.scenes.size())) {
			// dropped: before the scene whose middle lies behind the mouse
			const Scene c = film_.scenes[size_t(dragScene_)];
			film_.scenes.erase(film_.scenes.begin() + dragScene_);
			int to = 0;
			for (float at = 0; to < int(film_.scenes.size()); to++) {
				const float l = lengthOf(film_.scenes[size_t(to)]);
				if (mt < at + l * .5f) break;
				at += l;
			}
			film_.scenes.insert(film_.scenes.begin() + to, c);
			scene_ = to, t_ = startOf(film_, to) + .001f, settled_ = false;
			if (to != dragScene_) changed(L("Szene verschoben", "Scene moved"));
		} else if (drag_ == MusicMove) {
			if (film_.musicFrom != dragFrom_.musicFrom) changed(L("Musik verschoben", "Music moved"));
		} else if (drag_ == EdgeEnd || drag_ == EdgeStart) {
			settled_ = false, changed(L("Szene gekürzt", "Scene trimmed"));
		} else if (drag_ == WordMove || drag_ == WordStart || drag_ == WordEnd) {
			if (std::fabs(mouse.x - dragWas_) > 1) settled_ = false, changed(L("Zeit des Textes", "Time of the text"));
		} else if (drag_ == KeyMove) {
			if (std::fabs(mouse.x - dragWas_) > 1) settled_ = false, changed(L("Punkt verschoben", "Point moved"));
		}
		if (drag_ != OnPicture && drag_ != OnCorner) drag_ = NoDrag;
		snapAt_ = -1;
	}
	Scene* d = dragScene_ >= 0 && dragScene_ < int(film_.scenes.size()) ? &film_.scenes[size_t(dragScene_)] : nullptr;
	char said[40] = "";
	if (drag_ == Press && std::fabs(mouse.x - dragWas_) > px(10) && d) drag_ = Move;
	switch (drag_) {
	case MusicMove: film_.musicFrom = std::max(0.f, std::min(std::max(0.f, sound_.seconds() - 1), film_.musicFrom - io.MouseDelta.x / pps)), std::snprintf(said, sizeof said, "%.1f s", film_.musicFrom); break;
	case Time: case Press: {
		const float to = std::max(0.f, std::min(std::max(0.f, all - .001f), mt));
		if (std::fabs(to - t_) > .01f) t_ = to, settled_ = false;
		scene_ = std::max(0, sceneOf(film_, t_, nullptr));
		break;
	}
	case Move: {
		int to = 0;
		float at = 0;
		for (int i = 0; i < int(film_.scenes.size()); i++) {
			const float l = lengthOf(film_.scenes[size_t(i)]);
			if (i == dragScene_) continue;
			if (mt < at + l * .5f) break;
			at += l, to++;
		}
		// where it would go, on the film as it lies there now
		float bar = 0;
		for (int i = 0, k = 0; i < int(film_.scenes.size()) && k < to; i++) bar += lengthOf(film_.scenes[size_t(i)]), k += i != dragScene_;
		if (to > dragScene_ || (to == dragScene_ && dragScene_ > 0)) {
			bar = 0;
			for (int i = 0, k = 0; i < int(film_.scenes.size()); i++) {
				if (i != dragScene_ && k++ == to) break;
				bar += lengthOf(film_.scenes[size_t(i)]);
			}
		}
		const float gx = std::floor(X(bar));
		dl->AddRectFilled(Im(gx - px(2), sy - px(3)), Im(gx + px(2), sy + sh + px(3)), kGold, px(2));
		if (d) {
			const Bit bit = bitOf(size_t(dragScene_), replayAt(*d, lengthOf(*d) * .5f));
			const float gh = sh * .86f, gw = std::max(px(70), gh * (film_.tall ? 9 / 16.f : 16 / 9.f));
			const Im a(mouse.x - gw * .4f, sy + (sh - gh) * .5f), b(a.x + gw, a.y + gh);
			shadow(dl, a, b, px(6));
			if (bit.tex) dl->AddImageRounded(bit.tex, a, b, Im(bit.u0, bit.v0), Im(bit.u1, bit.v1), IM_COL32(255, 255, 255, 235), px(6));
			else colours(dl, a, b, d->look, px(6));
			dl->AddRect(a, b, kGold, px(6), ImDrawCornerFlags_All, px(2));
		}
		break;
	}
	case EdgeEnd:
		if (d) {
			const float at = startOf(film_, dragScene_), len = std::max(.15f, snap(mt, false) - at);
			d->to = d->from + len * (d->speed0 + d->speed1) * .5f;
			if (end_ > 0 && plainPath(d->replay) == plainPath(file_)) d->to = std::min(d->to, end_);
			std::snprintf(said, sizeof said, "%.2f s", lengthOf(*d));
		}
		break;
	case EdgeStart:
		if (d) d->from = std::max(0.f, std::min(d->to - .1f, d->from + io.MouseDelta.x / pps * (d->speed0 + d->speed1) * .5f)), std::snprintf(said, sizeof said, "%.2f s", lengthOf(*d));
		break;
	case WordMove: case WordStart: case WordEnd:
		if (d && layer_ < int(d->layers.size()) && std::fabs(mouse.x - dragWas_) > 1) {
			Layer& q = d->layers[size_t(layer_)];
			const float start = startOf(film_, dragScene_), len = std::max(.01f, lengthOf(*d));
			if (drag_ == WordMove) {
				const float l = q.to - q.from, a = (snap(mt - dragOff_, true) - start) / len;
				q.from = std::max(0.f, std::min(1 - l, a)), q.to = q.from + l;
			} else {
				const float a = std::max(0.f, std::min(1.f, (snap(mt, true) - start) / len));
				if (drag_ == WordStart) q.from = std::min(a, q.to - .03f);
				else q.to = std::max(a, q.from + .03f);
			}
			std::snprintf(said, sizeof said, "%.2f s", (q.to - q.from) * len);
		}
		break;
	case KeyMove:
		if (d && std::fabs(mouse.x - dragWas_) > 1) {
			const float start = startOf(film_, dragScene_), len = std::max(.01f, lengthOf(*d)), to = std::max(0.f, std::min(1.f, (snap(mt, false) - start) / len));
			// (never onto another one: both would be lost)
			bool taken = false;
			for (auto& k : d->tracks)
				for (auto& q : k.points) taken = taken || (std::fabs(q.u - dragKey_) > .0005f && std::fabs(q.u - to) < .006f);
			if (!taken) {
				for (auto& k : d->tracks) {
					for (auto& q : k.points)
						if (std::fabs(q.u - dragKey_) < .0005f) q.u = to;
					std::stable_sort(k.points.begin(), k.points.end(), [](const montage::Point& a, const montage::Point& b) { return a.u < b.u; });
				}
				dragKey_ = to;
			}
			std::snprintf(said, sizeof said, "%s", clockOf(start + dragKey_ * len).c_str());
		}
		break;
	default: break;
	}
	if (snapAt_ >= 0 && drag_ != NoDrag) dl->AddRectFilled(Im(std::floor(X(snapAt_)), top + ruler), Im(std::floor(X(snapAt_)) + std::max(1.f, px(1.5f)), my + mh), kGold2);
	// ---- where the film stands
	if (onFilm_ && !film_.scenes.empty()) {
		const float gx = std::floor(X(t_)), hw = px(7), t0 = top + px(9);
		dl->AddRectFilled(Im(gx - px(.75f), t0), Im(gx + std::max(1.f, px(1)), my + mh + px(4)), IM_COL32_WHITE);
		const Im p[] = {Im(gx - hw, t0 - px(3)), Im(gx + hw, t0 - px(3)), Im(gx + hw, t0 + px(6)), Im(gx, t0 + px(14)), Im(gx - hw, t0 + px(6))};
		dl->AddConvexPolyFilled(p, 5, IM_COL32_WHITE);
		seen("time.head", Im(gx - hw, t0), Im(gx + hw, t0 + px(12)));
	}
	// ---- what is dropped here out of the library
	if (carry_.what && mouse.y > top && mouse.y < bottom && mouse.x > x0 && mouse.x < x1 && !make_.on) {
		int on = -1;
		float at = 0;
		for (int i = 0; i < int(film_.scenes.size()); i++) {
			const float l = lengthOf(film_.scenes[size_t(i)]);
			if (mt >= at && mt < at + l) on = i;
			at += l;
		}
		using C = Carry;
		const std::string id = carry_.id;
		if (on >= 0) {
			if (carry_.what != C::Song && carry_.what != C::Replay) dl->AddRect(Im(X(startOf(film_, on)) + 1, sy), Im(X(startOf(film_, on) + lengthOf(film_.scenes[size_t(on)])) - 1, sy + sh), kGold2, px(6), ImDrawCornerFlags_All, px(2.5f));
			const auto go = [&] {
				if (!onFilm_ || sceneOf(film_, t_, nullptr) != on) jump(startOf(film_, on) + .001f);
				scene_ = on, wordPicked_ = false;
			};
			if (given(x0, top, x1, bottom, {C::Style})) go(), style(id.c_str());
			if (given(x0, top, x1, bottom, {C::Piece})) go(), addThings(id);
			if (given(x0, top, x1, bottom, {C::Change})) go(), film_.scenes[size_t(on)].trans = std::atoi(id.c_str()), right_ = 6, changed(L("Übergang", "Transition"));
			if (given(x0, top, x1, bottom, {C::Word, C::Image})) {
				Layer q;
				if (carry_.what == C::Image) q.kind = 1, q.size = .5f, q.file = id;
				else
					for (auto& c : wordCards())
						if (id == c.id) q = c.layer;
				onFilm_ = true, playing_ = false, addLayer(on, q, mt);
			}
		}
		if (given(x0, top, x1, bottom, {C::Song})) film_.music = id, hearing_.clear(), music_.stop(), changed(L("Musik", "Music")), readMusic();
		if (given(x0, top, x1, bottom, {C::Replay})) {
			if (!film_.scenes.empty()) scene_ = on >= 0 ? on : int(film_.scenes.size()) - 1;
			addFrom_ = id;
			if (plainPath(id) != plainPath(file_)) onFilm_ = false, wantPause_ = true, in_ = out_ = -1, ask([this, id] { load(id, 0); });
		}
	}
	dl->PopClipRect();
	if (!*said && !lane2.empty() && drag_ == NoDrag) std::snprintf(said, sizeof said, "%.38s", lane2.c_str());
	if (*said) {
		const float sw = widthOf(Type::Small, said) + px(16);
		const Im a(std::floor(mouse.x - sw * .5f), (lane2.empty() ? sy : wy) - px(28)), b(a.x + sw, a.y + px(23));
		ImDrawList* fg = ImGui::GetForegroundDrawList();
		fg->AddRectFilled(a, b, IM_COL32(44, 48, 58, 255), px(6));
		text(fg, Type::Small, Im(a.x + px(8), a.y + px(3)), kText, said);
	}
	// ---- right clicks
	if (beginMenu("time.scene", u(290))) {
		if (item("menu.split", L("An der weissen Linie teilen", "Split at the white line"), Icon::Split, "S")) cutHere();
		if (item("menu.copy", L("Szene verdoppeln", "Duplicate the scene"), Icon::Copy, L("Strg D", "Ctrl D"))) duplicate();
		if (item("menu.delete", wordPicked_ ? L("Text löschen", "Delete the text") : L("Szene löschen", "Delete the scene"), Icon::Trash, L("Entf", "Del"))) erase();
		menuLine();
		if (item("menu.look.copy", L("Look kopieren", "Copy the look"), Icon::LookCopy)) copyLook();
		if (item("menu.look.paste", L("Look einfügen", "Paste the look"), Icon::LookPaste, nullptr, looks_ < 0)) pasteLook();
		if (item("menu.look.all", L("Look allen Szenen geben", "Give the look to all scenes"), Icon::LookAll)) lookForAll();
		menuLine();
		if (item("menu.change", L("Übergang ändern", "Change the transition"), Icon::Trans)) left_ = 5, right_ = 6;
		if (item("menu.replay", L("Im Replay zeigen", "Show it in the replay"), Icon::Replay) && sel()) {
			const Scene c = *sel();
			onFilm_ = false, playing_ = false, wantPause_ = true, in_ = c.from, out_ = c.to, music_.stop();
			ask([this, c] { plainPath(file_) == plainPath(c.replay) ? skip(c.from) : load(c.replay, c.from, c.map); });
		}
		endMenu();
	}
	if (beginMenu("time.point", u(250))) {
		menuHead(L("Auf dem Weg zum nächsten Punkt", "On the way to the next point"));
		Scene* c = sel();
		const char* ways[] = {L("Gleichmässig", "Even"), L("Weich", "Soft"), L("Springt", "Jumps"), L("Schwingt", "Swings")};
		int is = -1;
		if (c)
			for (auto& k : c->tracks)
				for (auto& q : k.points)
					if (std::fabs(q.u - menuKey_) < .004f) is = q.ease;
		for (int i = 0; i < 4; i++)
			if (item(("point.way." + std::to_string(i)).c_str(), ways[i], Icon::None, nullptr, false, i == is) && c) {
				for (auto& k : c->tracks)
					for (auto& q : k.points)
						if (std::fabs(q.u - menuKey_) < .004f) q.ease = i;
				changed(ways[i]);
			}
		menuLine();
		if (item("point.away", L("Punkt löschen", "Delete the point"), Icon::Trash) && c) {
			std::vector<std::string> paths;
			for (auto& k : c->tracks)
				for (auto& q : k.points)
					if (std::fabs(q.u - menuKey_) < .004f) paths.push_back(k.path);
			for (auto& p : paths) toggleKey(*c, p, menuKey_);
			changed(L("Punkt gelöscht", "Point deleted"));
		}
		endMenu();
	}
}

}  // namespace montage
