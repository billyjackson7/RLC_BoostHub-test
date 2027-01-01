#include "kit.h"

#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <cstring>

#include "imgui_internal.h"
#include "seen.h"

namespace montage {
namespace kit {

Face face;

ImU32 mix(ImU32 a, ImU32 b, float k) {
	const auto one = [&](int s) { return ImU32(float((a >> s) & 255) + (float((b >> s) & 255) - float((a >> s) & 255)) * k + .5f) << s; };
	return one(0) | one(8) | one(16) | one(24);
}
ImU32 fade(ImU32 c, float a) { return (c & 0x00ffffffu) | ImU32(float(c >> 24) * a + .5f) << 24; }

void accent(ImU32 c) {
	if (c == kGold) return;
	kGold = c, kGold2 = mix(c, IM_COL32_WHITE, .28f);
	// (dark letters on a light colour, light ones on a dark one)
	const float l = float(c & 255) * .3f + float((c >> 8) & 255) * .59f + float((c >> 16) & 255) * .11f;
	kInk = l > 120 ? mix(IM_COL32(20, 14, 8, 255), c, .06f) : IM_COL32_WHITE;
}

// ---------------------------------------------------------------- letters

ImFont* fontOf(Type t) {
	ImFont* f = t == Type::Strong ? face.strong : t == Type::Small ? face.small : t == Type::Title ? face.title : face.body;
	return f ? f : ImGui::GetFont();
}
float heightOf(Type t) { return fontOf(t)->FontSize; }
float widthOf(Type t, const char* s, const char* end) {
	ImFont* f = fontOf(t);
	return f->CalcTextSizeA(f->FontSize, FLT_MAX, 0, s, end).x;
}
void text(ImDrawList* dl, Type t, Im at, ImU32 c, const char* s, float most) {
	ImFont* f = fontOf(t);
	at = Im(std::floor(at.x), std::floor(at.y));
	if (most <= 0 || widthOf(t, s) <= most) return dl->AddText(f, f->FontSize, at, c, s);
	static const char dots[] = "\xe2\x80\xa6";
	const char* rest = nullptr;
	const float room = most - widthOf(t, dots);
	if (room <= 0) return;
	float w = f->CalcTextSizeA(f->FontSize, room, 0, s, nullptr, &rest).x;
	while (rest > s && rest[-1] == ' ') rest--;
	w = widthOf(t, s, rest);
	dl->AddText(f, f->FontSize, at, c, s, rest);
	dl->AddText(f, f->FontSize, Im(at.x + w, at.y), c, dots);
}
void textMid(ImDrawList* dl, Type t, Im a, Im b, ImU32 c, const char* s) {
	const float w = widthOf(t, s), most = b.x - a.x;
	text(dl, t, Im(w < most ? a.x + (most - w) * .5f : a.x, a.y + (b.y - a.y - heightOf(t)) * .5f - face.u * .5f), c, s, most);
}
void note(const char* s, ImU32 c) {
	ImGui::PushFont(fontOf(Type::Small));
	ImGui::PushStyleColor(ImGuiCol_Text, c);
	ImGui::PushTextWrapPos(0);
	ImGui::TextUnformatted(s);
	ImGui::PopTextWrapPos();
	ImGui::PopStyleColor();
	ImGui::PopFont();
}

// ---------------------------------------------------------------- icons

namespace {
// M L: a line, Z: closed; P: a filled shape; Q: a bend (bending point, end); O: circle, D: disc; R: box, B: filled box
const char* const kDrawn[] = {"",
    "P 7.5 4.5 L 19.5 12 L 7.5 19.5 Z", "B 6.5 5 4 14 1.2 B 13.5 5 4 14 1.2", "B 5 5.5 2.2 13 1 P 19 5.5 L 9 12 L 19 18.5 Z", "B 16.8 5.5 2.2 13 1 P 5 5.5 L 15 12 L 5 18.5 Z", "M 14.5 6 L 8.5 12 L 14.5 18", "M 9.5 6 L 15.5 12 L 9.5 18",
    "M 8.5 13.5 L 4 9 L 8.5 4.5 M 4 9 L 14 9 Q 20 9 20 14.25 Q 20 19.5 14 19.5 L 10.5 19.5", "M 15.5 13.5 L 20 9 L 15.5 4.5 M 20 9 L 10 9 Q 4 9 4 14.25 Q 4 19.5 10 19.5 L 13.5 19.5",
    "O 6 6.3 2.7 O 6 17.7 2.7 M 8.2 8 L 20 17.5 M 8.2 16 L 20 6.5", "M 4 6.5 L 20 6.5 M 9 6.5 L 9 3.8 L 15 3.8 L 15 6.5 M 6 6.5 L 7 20.2 L 17 20.2 L 18 6.5 M 10.2 10.5 L 10.4 16.2 M 13.8 10.5 L 13.6 16.2",
    "R 8.5 8.5 11.8 11.8 2.2 M 5.6 15.5 L 3.7 15.5 L 3.7 3.7 L 15.5 3.7 L 15.5 5.6",
    "M 11.5 7 L 17 12.5 M 13.3 8.8 L 16 6 Q 18 3.6 19.8 4.2 Q 20.6 6.2 18 8 L 15.2 10.7 M 12.8 8.3 L 5 16 L 4 20 L 8 19 L 15.7 11.2", "R 4 4 12.5 5.6 1.5 M 16.5 6.8 L 20 6.8 L 20 12 L 11.5 12 L 11.5 14.5 B 9.8 14.5 3.4 6.2 1",
    "M 12 3.5 L 20.5 8 L 12 12.5 L 3.5 8 Z M 3.5 12.3 L 12 16.8 L 20.5 12.3 M 3.5 16.3 L 12 20.8 L 20.5 16.3", "M 4.5 4 L 4.5 12 Q 4.5 20 12 20 Q 19.5 20 19.5 12 L 19.5 4 L 15 4 L 15 12 Q 15 15.4 12 15.4 Q 9 15.4 9 12 L 9 4 Z M 4.5 8 L 9 8 M 15 8 L 19.5 8",
    "O 10.5 10.5 6.5 M 15.3 15.3 L 20.5 20.5 M 10.5 7.7 L 10.5 13.3 M 7.7 10.5 L 13.3 10.5", "O 10.5 10.5 6.5 M 15.3 15.3 L 20.5 20.5 M 7.7 10.5 L 13.3 10.5", "M 3.8 6 L 3.8 18 M 20.2 6 L 20.2 18 M 7.5 12 L 16.5 12 M 10 9.3 L 7.3 12 L 10 14.7 M 14 9.3 L 16.7 12 L 14 14.7",
    "O 10.5 10.5 6.5 M 15.3 15.3 L 20.5 20.5", "M 3.5 18.8 L 3.5 5.2 L 9.5 5.2 L 11.5 7.8 L 20.5 7.8 L 20.5 18.8 Z", "M 12 5 L 12 19 M 5 12 L 19 12", "M 6 6 L 18 18 M 18 6 L 6 18", "M 5 12.5 L 10 17.5 L 19.5 7", "D 5.5 12 1.7 D 12 12 1.7 D 18.5 12 1.7",
    "M 6.5 9.3 L 12 14.8 L 17.5 9.3", "M 9.3 6.5 L 14.8 12 L 9.3 17.5", "M 6.5 14.7 L 12 9.2 L 17.5 14.7", "M 14.7 6.5 L 9.2 12 L 14.7 17.5", "M 4.5 19.5 L 5.5 15 L 15.8 4.7 L 19.3 8.2 L 9 18.5 Z M 13.3 7.2 L 16.8 10.7",
    "R 3.2 5 17.6 14 2.6 P 10.2 8.8 L 15.6 12 L 10.2 15.2 Z", "M 10 4 Q 11 11 17.5 12 Q 11 13 10 20 Q 9 13 2.5 12 Q 9 11 10 4 Z M 18.3 3.6 L 18.3 8 M 16.1 5.8 L 20.5 5.8", "M 5 7.8 L 5 5 L 19 5 L 19 7.8 M 12 5 L 12 19 M 9 19 L 15 19",
    "M 12 3 L 20 7.5 L 20 16.5 L 12 21 L 4 16.5 L 4 7.5 Z M 4 7.5 L 12 12 L 20 7.5 M 12 12 L 12 21", "M 3.8 5.5 L 3.8 18.5 L 11.5 12 Z M 20.2 5.5 L 20.2 18.5 L 12.5 12 Z", "M 9 17.5 L 9 5.6 L 19 3.6 L 19 15.5 O 6.5 17.5 2.5 O 16.5 15.5 2.5 M 9 9.4 L 19 7.4",
    "O 12 12 8.7 M 3.3 12 L 20.7 12 M 12 3.3 Q 5.5 12 12 20.7 M 12 3.3 Q 18.5 12 12 20.7", "M 5 16.5 L 2.8 16.5 L 2.8 12.6 L 6.8 11 L 9.8 7.3 L 15.8 7.3 L 19 11.4 L 21.2 12.6 L 21.2 16.5 L 19 16.5 M 9.2 16.5 L 14.8 16.5 O 7.1 16.5 2.1 O 16.9 16.5 2.1",
    "O 12 12 8.7 M 12 8 L 15.8 10.8 L 14.4 15.2 L 9.6 15.2 L 8.2 10.8 Z M 12 8 L 12 3.5 M 15.8 10.8 L 20.2 9.3 M 14.4 15.2 L 17 18.9 M 9.6 15.2 L 7 18.9 M 8.2 10.8 L 3.8 9.3", "R 2.8 6.3 12.6 11.4 2.2 M 15.4 10.6 L 21 7.6 L 21 16.4 L 15.4 13.4",
    "M 4 7 L 9 7 L 9 17 L 4 17 Z M 15 7 L 20 7 L 20 17 L 15 17 Z M 12 3.5 L 12 20.5", "M 4 7 L 12.8 7 M 17.2 7 L 20 7 O 15 7 2.1 M 4 12 L 5.8 12 M 10.2 12 L 20 12 O 8 12 2.1 M 4 17 L 11.8 17 M 16.2 17 L 20 17 O 14 17 2.1", "R 3.2 5 17.6 14 2.6 D 8.4 9.7 1.6 M 4 17.3 L 9.8 12 L 13.5 15.2 L 16 13 L 20.3 16.8",
    "M 2.5 12 Q 6.5 5.6 12 5.6 Q 17.5 5.6 21.5 12 Q 17.5 18.4 12 18.4 Q 6.5 18.4 2.5 12 Z O 12 12 2.9", "M 2.5 12 Q 6.5 5.6 12 5.6 Q 17.5 5.6 21.5 12 Q 17.5 18.4 12 18.4 Q 6.5 18.4 2.5 12 Z M 4.5 19.5 L 19.5 4.5", "O 12 8.3 3.9 M 4.5 20 Q 5.2 14.6 12 14.6 Q 18.8 14.6 19.5 20",
    "M 12 15.2 L 12 4 M 7.6 8.4 L 12 4 L 16.4 8.4 M 4.5 14.5 L 4.5 19.6 L 19.5 19.6 L 19.5 14.5", "M 5 4.8 L 5 10 L 10.2 10 M 5.4 10 Q 7.6 4.9 13 4.9 Q 19.6 5.4 19.6 12 Q 19.6 19.1 12.6 19.1 Q 8 19.1 6 15.5", "M 11.5 5 L 6.5 5 L 6.5 19 L 11.5 19 M 10.5 12 L 18.5 12 M 15.5 9 L 18.5 12 L 15.5 15", "M 12.5 5 L 17.5 5 L 17.5 19 L 12.5 19 M 13.5 12 L 5.5 12 M 8.5 9 L 5.5 12 L 8.5 15",
    "O 12 12 6 M 12 2.5 L 12 8 M 12 16 L 12 21.5 M 2.5 12 L 8 12 M 16 12 L 21.5 12", "O 12 12 8.7 P 12 6.3 L 14.8 15 L 12 13.4 L 9.2 15 Z", "P 3.5 9.3 L 7.3 9.3 L 12 5.3 L 12 18.7 L 7.3 14.7 L 3.5 14.7 Z M 15 9 Q 17 12 15 15 M 17.6 6.5 Q 21.2 12 17.6 17.5",
    "M 6 3.6 L 13.8 3.6 L 18.4 8.2 L 18.4 20.4 L 6 20.4 Z M 12.2 10.8 L 12.2 17 M 9.1 13.9 L 15.3 13.9", "R 7.2 3.2 9.6 17.6 2", "R 3.2 6.6 17.6 10.8 2", "O 12 12 8.5 O 12 12 5", "R 8.5 4 7 16 .6 M 5.8 4 L 18.2 4 M 5.8 20 L 18.2 20", "M 3.8 20 L 3.8 5 L 20.2 5 L 20.2 20 M 8 20 L 8 9 L 16 9 L 16 20",
    "O 12 12 8.7 M 3.3 12 Q 12 17.5 20.7 12 M 12 3.3 Q 7.5 12 12 20.7", "B 3.2 9.5 2.3 5 1 B 7.1 6 2.3 12 1 B 11 3.5 2.3 17 1 B 14.9 7 2.3 10 1 B 18.8 9.8 2.3 4.4 1", "M 12 4 L 21 19.5 L 3 19.5 Z M 12 10 L 12 14.2 D 12 16.8 1", "O 12 12 8.7 M 12 7 L 12 12 L 15.5 14", "R 2.8 6 18.4 12 2 M 6.5 10 L 7 10 M 10 10 L 10.5 10 M 13.5 10 L 14 10 M 17 10 L 17.5 10 M 8 14.2 L 16 14.2",
    "M 12 5 L 19 12 L 12 19 L 5 12 Z", "P 12 4.6 L 19.4 12 L 12 19.4 L 4.6 12 Z", "R 3.2 5 17.6 14 2.2 M 7.5 5 L 7.5 19 M 16.5 5 L 16.5 19 M 3.5 9.7 L 7.5 9.7 M 3.5 14.3 L 7.5 14.3 M 16.5 9.7 L 20.5 9.7 M 16.5 14.3 L 20.5 14.3", "M 4.6 17.5 Q 2.6 13.5 4.8 9.6 Q 7.3 5.6 12 5.6 Q 16.7 5.6 19.2 9.6 Q 21.4 13.5 19.4 17.5 M 12 14 L 16 9.5 D 12 14 1.6",
    "M 4 4 L 16.5 4 L 20 7.5 L 20 20 L 4 20 Z M 7.5 4 L 7.5 9 L 15 9 L 15 4 M 7.5 20 L 7.5 13.5 L 16.5 13.5 L 16.5 20"};
static_assert(sizeof kDrawn / sizeof *kDrawn == size_t(Icon::kIcons), "an icon is missing");

struct Stroke {
	char kind = 'M';
	bool closed = false;
	std::vector<Im> at;
	float r = 0;
};
const std::vector<Stroke>& strokes(Icon i) {
	static std::vector<Stroke> all[size_t(Icon::kIcons)];
	auto& to = all[size_t(i)];
	const char* s = kDrawn[size_t(i)];
	if (!to.empty() || !*s) return to;
	const auto num = [&s] {
		char* end = nullptr;
		const float v = std::strtof(s, &end);
		s = end;
		return v;
	};
	while (*s) {
		const char c = *s++;
		if (c == ' ') continue;
		if (c == 'M' || c == 'P') {
			to.emplace_back(), to.back().kind = c;
			const float x = num(), y = num();
			to.back().at.push_back(Im(x, y));
		} else if (c == 'L') {
			const float x = num(), y = num();
			to.back().at.push_back(Im(x, y));
		} else if (c == 'Q') {
			const float bx = num(), by = num(), x = num(), y = num();
			const Im a = to.back().at.back();
			for (int k = 1; k <= 5; k++) {
				const float t = k / 5.f, m = 1 - t;
				to.back().at.push_back(Im(m * m * a.x + 2 * m * t * bx + t * t * x, m * m * a.y + 2 * m * t * by + t * t * y));
			}
		} else if (c == 'Z') {
			to.back().closed = true;
		} else {
			to.emplace_back(), to.back().kind = c;
			const float x = num(), y = num();
			to.back().at.push_back(Im(x, y));
			if (c == 'R' || c == 'B') {
				const float w = num(), h = num();
				to.back().at.push_back(Im(x + w, y + h));
			}
			to.back().r = num();
		}
	}
	return to;
}
}  // namespace

void icon(ImDrawList* dl, Icon i, Im m, float size, ImU32 c, float weight) {
	const float k = size / 24, w = std::max(1.f, weight * k);
	const Im o(std::floor(m.x - size * .5f + .5f), std::floor(m.y - size * .5f + .5f));
	Im p[64];
	for (const Stroke& s : strokes(i)) {
		const int n = std::min(64, int(s.at.size()));
		for (int q = 0; q < n; q++) p[q] = Im(o.x + s.at[q].x * k, o.y + s.at[q].y * k);
		switch (s.kind) {
		case 'P': dl->AddConvexPolyFilled(p, n, c); break;
		case 'O': dl->AddCircle(p[0], s.r * k, c, size > px(30) ? 28 : 16, w); break;
		case 'D': dl->AddCircleFilled(p[0], s.r * k, c, 12); break;
		case 'R': dl->AddRect(p[0], p[1], c, s.r * k, ImDrawCornerFlags_All, w); break;
		case 'B': dl->AddRectFilled(p[0], p[1], c, s.r * k); break;
		default: dl->AddPolyline(p, n, c, s.closed, w);
		}
	}
}

// ---------------------------------------------------------------- feel

float soft(ImGuiID id, bool on, float pace) {
	float* v = ImGui::GetStateStorage()->GetFloatRef(id ^ 0x5f3759df, on ? 1.f : 0.f);
	const float k = 1 - std::exp(-ImGui::GetIO().DeltaTime * pace);
	*v += ((on ? 1.f : 0.f) - *v) * k;
	if (std::fabs(*v - (on ? 1.f : 0.f)) < .01f) *v = on ? 1.f : 0.f;
	return *v;
}

static ImU32 of(const Rgb& c, float a = 1) { return ImGui::ColorConvertFloat4ToU32(ImVec4(c.r, c.g, c.b, a)); }
void colours(ImDrawList* dl, Im a, Im b, const Look& l, float round) {
	Rgb top = l.world == Real ? Rgb{.2f * l.light, .3f * l.light, .42f * l.light} : l.c1, low = l.world == Real ? Rgb{.12f * l.light, .2f * l.light, .16f * l.light} : Rgb{l.c2.r * .5f, l.c2.g * .5f, l.c2.b * .5f};
	dl->AddRectFilled(a, b, of(top), round);
	dl->AddRectFilledMultiColor(Im(a.x + round * .4f, a.y + round * .4f), Im(b.x - round * .4f, b.y - round * .4f), of(top), of(top), of(low), of(low));
}

void shadow(ImDrawList* dl, Im a, Im b, float round, float size) {
	size = u(size);
	for (int i = 0; i < 6; i++) {
		const float g = size * (1 - i / 6.f);
		dl->AddRectFilled(Im(a.x - g, a.y - g * .6f), Im(b.x + g, b.y + g * 1.2f), IM_COL32(0, 0, 0, 16), round + g);
	}
}

void tip(const char* s, const char* key) {
	static ImGuiID who = 0;
	static float since = 0;
	static int last = 0;
	ImGuiContext& g = *ImGui::GetCurrentContext();
	const ImGuiID id = g.CurrentWindow->DC.LastItemId ^ ImGui::GetID(s);
	if (!ImGui::IsItemHovered() || ImGui::IsMouseDown(0)) {
		if (who == id) since = 0;
		return;
	}
	// (from one button to the next the hint comes at once)
	if (who != id) since = ImGui::GetFrameCount() - last < 12 && since > .4f ? .4f : 0, who = id;
	since += g.IO.DeltaTime, last = ImGui::GetFrameCount();
	if (since < .4f || !s || !*s) return;
	ImDrawList* dl = ImGui::GetForegroundDrawList();
	const float ph = px(10), lh = heightOf(Type::Small), most = u(300);
	ImFont* f = fontOf(Type::Small);
	const float kw = key && *key ? widthOf(Type::Small, key) + px(12) : 0;
	const Im t = f->CalcTextSizeA(f->FontSize, FLT_MAX, most, s);
	const float w = t.x + ph * 2 + (kw ? kw + px(10) : 0), h = t.y + px(14);
	const Im ra = g.CurrentWindow->DC.LastItemRect.Min, rb = g.CurrentWindow->DC.LastItemRect.Max;
	Im a(std::floor((ra.x + rb.x - w) * .5f), std::floor(rb.y + px(8)));
	if (a.y + h > g.IO.DisplaySize.y - px(6)) a.y = std::floor(ra.y - h - px(8));
	a.x = std::max(px(6), std::min(a.x, g.IO.DisplaySize.x - w - px(6)));
	shadow(dl, a, Im(a.x + w, a.y + h), px(7), 8);
	dl->AddRectFilled(a, Im(a.x + w, a.y + h), IM_COL32(44, 48, 58, 255), px(7));
	dl->AddText(f, f->FontSize, Im(a.x + ph, std::floor(a.y + px(7) - 1)), kText, s, nullptr, most);
	if (kw) {
		const Im k(a.x + w - ph - kw + px(4), std::floor(a.y + (h - lh) * .5f) - px(2));
		dl->AddRectFilled(k, Im(k.x + kw, k.y + lh + px(4)), IM_COL32(255, 255, 255, 30), px(4));
		text(dl, Type::Small, Im(k.x + px(6), k.y + px(1)), kText, key);
	}
}

// ---------------------------------------------------------------- parts

namespace {
struct Hit {
	bool press, over, down;
	Im a, b;
	ImGuiID id;
};
Hit area(const char* id, float w, float h, bool off = false) {
	const Im a = ImGui::GetCursorScreenPos();
	Hit r{};
	r.press = ImGui::InvisibleButton(id, Im(std::max(1.f, w), std::max(1.f, h))) && !off;
	r.over = ImGui::IsItemHovered() && !off, r.down = ImGui::IsItemActive() && !off;
	r.a = a, r.b = Im(a.x + w, a.y + h), r.id = ImGui::GetID(id);
	seen(id, r.a, r.b);
	return r;
}
}  // namespace

bool iconButton(const char* id, Icon i, const char* hint, const char* key, Look1 l) {
	const float w = l.w ? l.w : px(32), h = l.h ? l.h : px(32);
	const Hit r = area(id, w, h, l.off);
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float k = soft(r.id, r.over || r.down);
	if (k > 0) dl->AddRectFilled(r.a, r.b, fade(IM_COL32(255, 255, 255, r.down ? 34 : 20), k), px(7));
	icon(dl, i, Im((r.a.x + r.b.x) * .5f, (r.a.y + r.b.y) * .5f), px(19), l.off ? IM_COL32(74, 78, 88, 255) : l.on ? kGold : mix(IM_COL32(196, 200, 209, 255), IM_COL32(255, 255, 255, 255), k));
	tip(hint, key);
	return r.press;
}

bool button(const char* id, const char* label, Icon i, Kind k, float w, const char* hint, const char* key, bool off) {
	const float h = px(34), ic = i != Icon::None ? px(18) : 0, gap = ic && *label ? px(8) : 0, tw = widthOf(Type::Strong, label), pad = px(14);
	if (w < 0) w = ImGui::GetContentRegionAvail().x;
	if (!w) w = ic + gap + tw + pad * 2;
	const Hit r = area(id, w, h, off);
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float q = soft(r.id, r.over);
	ImU32 c = kText;
	switch (k) {
	case Kind::Main: {
		const ImU32 top = mix(mix(kGold, kGold2, .6f), mix(kGold2, IM_COL32_WHITE, .12f), q);
		dl->AddRectFilled(r.a, r.b, off ? mix(kPanel, kGold, .25f) : r.down ? kGold : top, px(8));
		c = kInk;
		break;
	}
	case Kind::Danger: dl->AddRectFilled(r.a, r.b, mix(IM_COL32(96, 38, 38, 255), IM_COL32(128, 46, 46, 255), q), px(8)); break;
	case Kind::Soft: dl->AddRectFilled(r.a, r.b, r.down ? kCtlHot : mix(kCtl, kCtlHot, q), px(8)); break;
	default:
		if (q > 0) dl->AddRectFilled(r.a, r.b, fade(IM_COL32(255, 255, 255, 18), q), px(8));
		c = mix(kDim, kText, q);
	}
	if (off) c = k == Kind::Main ? IM_COL32(28, 20, 6, 150) : kFaint;
	const float all = ic + gap + std::min(tw, w - ic - gap - px(12)), x = r.a.x + (w - all) * .5f;
	if (ic) icon(dl, i, Im(x + ic * .5f, r.a.y + h * .5f), ic, c, k == Kind::Main ? 2.f : 1.7f);
	text(dl, Type::Strong, Im(x + ic + gap, r.a.y + (h - heightOf(Type::Strong)) * .5f - face.u), c, label, w - ic - gap - px(12));
	if (hint) tip(hint, key);
	return r.press;
}

bool segments(const char* id, int* v, const std::vector<const char*>& all, float w, const std::vector<Icon>& icons) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float h = px(32), pad = px(3);
	const int n = int(all.size());
	if (w <= 0) w = ImGui::GetContentRegionAvail().x + w;
	const Im a = ImGui::GetCursorScreenPos();
	dl->AddRectFilled(a, Im(a.x + w, a.y + h), IM_COL32(27, 30, 37, 255), px(8));
	// (the chosen one slides to its new place)
	const ImGuiID sid = ImGui::GetID(id);
	float* at = ImGui::GetStateStorage()->GetFloatRef(sid, float(*v));
	*at += (float(*v) - *at) * (1 - std::exp(-ImGui::GetIO().DeltaTime * 18));
	if (std::fabs(*at - float(*v)) < .01f) *at = float(*v);
	const float one = (w - pad * 2) / float(n);
	if (*v >= 0 && *v < n) dl->AddRectFilled(Im(a.x + pad + one * *at, a.y + pad), Im(a.x + pad + one * (*at + 1), a.y + h - pad), IM_COL32(60, 66, 80, 255), px(6));
	bool hit = false;
	ImGui::BeginGroup();
	for (int i = 0; i < n; i++) {
		ImGui::SetCursorScreenPos(Im(a.x + pad + one * i, a.y));
		const Hit r = area((std::string(id) + "." + std::to_string(i)).c_str(), one, h);
		if (r.press && *v != i) *v = i, hit = true;
		const ImU32 c = *v == i ? kText : r.over ? kText : kDim;
		if (size_t(i) < icons.size() && icons[size_t(i)] != Icon::None) {
			const float tw = all[size_t(i)][0] ? widthOf(Type::Body, all[size_t(i)]) + px(7) : 0, ic = px(17), x = (r.a.x + r.b.x - ic - tw) * .5f;
			icon(dl, icons[size_t(i)], Im(x + ic * .5f, (r.a.y + r.b.y) * .5f), ic, *v == i ? kGold : c);
			if (tw) text(dl, Type::Body, Im(x + ic + px(7), r.a.y + (h - heightOf(Type::Body)) * .5f - face.u), c, all[size_t(i)]);
		} else {
			textMid(dl, Type::Body, r.a, r.b, c, all[size_t(i)]);
		}
	}
	ImGui::EndGroup();
	ImGui::SetCursorScreenPos(a), ImGui::Dummy(Im(w, h));
	return hit;
}

bool toggle(const char* id, const char* label, bool* v) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float w = ImGui::GetContentRegionAvail().x, h = px(30), sw = px(34), sh = px(19);
	const Hit r = area(id, w, h);
	if (r.press) *v = !*v;
	const float on = soft(r.id, *v, 20), y = std::floor(r.a.y + (h - sh) * .5f), x = r.b.x - sw;
	text(dl, Type::Body, Im(r.a.x, r.a.y + (h - heightOf(Type::Body)) * .5f - face.u), r.over ? kText : kDim, label, w - sw - px(8));
	dl->AddRectFilled(Im(x, y), Im(x + sw, y + sh), mix(IM_COL32(55, 60, 72, 255), kGold, on), sh * .5f);
	dl->AddCircleFilled(Im(x + sh * .5f + (sw - sh) * on, y + sh * .5f), sh * .5f - px(3), mix(IM_COL32(205, 209, 217, 255), kInk, on), 20);
	return r.press;
}

bool slider(const char* id, float* v, float lo, float hi, float power, float w, float rest) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float h = px(30), rad = px(6.5f);
	const Hit r = area(id, w, h);
	const bool two = lo < 0 && hi > 0;  // it grows out of the middle
	const auto share = [&](float x) {
		x = std::max(0.f, std::min(1.f, (x - lo) / (hi - lo)));
		if (two || power == 1) return x;
		return std::pow(x, 1 / power);
	};
	const float x0 = r.a.x + rad, x1 = r.b.x - rad, y = std::floor((r.a.y + r.b.y) * .5f);
	bool hit = false;
	if (r.down && (ImGui::GetIO().MouseDelta.x != 0 || ImGui::IsItemActivated())) {
		float k = std::max(0.f, std::min(1.f, (ImGui::GetIO().MousePos.x - x0) / std::max(1.f, x1 - x0)));
		// (it clicks in where it stands untouched)
		if (rest >= lo && rest <= hi && std::fabs(k - share(rest)) * (x1 - x0) < px(5)) k = share(rest);
		const float to = lo + (hi - lo) * (two || power == 1 ? k : std::pow(k, power));
		if (to != *v) *v = to, hit = true;
	}
	const float q = soft(r.id, r.over || r.down), k = share(*v), x = x0 + (x1 - x0) * k, from = two ? x0 + (x1 - x0) * share(0) : x0, t = px(1.5f);
	dl->AddRectFilled(Im(x0, y - t), Im(x1, y + t), IM_COL32(56, 61, 73, 255), t);
	if (rest >= lo && rest <= hi) {
		const float m = std::floor(x0 + (x1 - x0) * share(rest));
		dl->AddRectFilled(Im(m, y - px(4)), Im(m + std::max(1.f, px(1)), y + px(4)), IM_COL32(86, 92, 106, 255));
	}
	// (gold is what was changed: untouched ones stay quiet)
	const bool same = rest > -1e8f && std::fabs(*v - rest) < (hi - lo) * .0005f;
	dl->AddRectFilled(Im(std::min(from, x), y - t), Im(std::max(from, x), y + t), r.down ? kGold2 : same ? IM_COL32(128, 134, 148, 255) : kGold, t);
	dl->AddCircleFilled(Im(x, y), rad - px(1) + q * px(1), r.down ? kGold2 : mix(IM_COL32(222, 225, 231, 255), IM_COL32(255, 255, 255, 255), q), 20);
	return hit;
}

bool figure(const char* id, float* v, float lo, float hi, const char* fmt, float w) {
	ImGui::SetNextItemWidth(w);
	const Im a = ImGui::GetCursorScreenPos();
	ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, Im(px(6), std::floor((px(30) - ImGui::GetFontSize()) * .5f)));
	ImGui::PushStyleColor(ImGuiCol_FrameBg, 0u);
	ImGui::PushStyleColor(ImGuiCol_FrameBgHovered, kCtl);
	ImGui::PushStyleColor(ImGuiCol_FrameBgActive, kCtlHot);
	const bool hit = ImGui::DragFloat((std::string("##") + id).c_str(), v, (hi - lo) * .002f, lo, hi, fmt);
	if (hit) *v = std::max(lo, std::min(hi, *v));
	if (ImGui::IsItemHovered()) ImGui::SetMouseCursor(ImGuiMouseCursor_ResizeEW);
	ImGui::PopStyleColor(3);
	ImGui::PopStyleVar();
	seen(id, a, Im(a.x + w, a.y + px(30)));
	return hit;
}

namespace {
void openFace(const Hit& r, const char* label, Icon i, bool open) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float h = r.b.y - r.a.y;
	dl->AddRectFilled(r.a, r.b, open ? kCtlHot : mix(kCtl, kCtlHot, soft(r.id, r.over)), px(7));
	float x = r.a.x + px(10);
	if (i != Icon::None) icon(dl, i, Im(x + px(8), r.a.y + h * .5f), px(17), kDim), x += px(24);
	text(dl, Type::Body, Im(x, r.a.y + (h - heightOf(Type::Body)) * .5f - face.u), kText, label, r.b.x - px(26) - x);
	icon(dl, Icon::Down, Im(r.b.x - px(15), r.a.y + h * .5f), px(15), kDim, 2);
}
}  // namespace

bool choice(const char* id, int* v, const std::vector<const char*>& all, float w, const std::vector<Icon>& icons) {
	if (w <= 0) w = ImGui::GetContentRegionAvail().x + w;
	const Hit r = area(id, w, px(30));
	const std::string pop = std::string(id) + ".list";
	const bool some = *v >= 0 && *v < int(all.size());
	openFace(r, some ? all[size_t(*v)] : "", some && size_t(*v) < icons.size() ? icons[size_t(*v)] : Icon::None, ImGui::IsPopupOpen(pop.c_str()));
	if (r.press) ImGui::OpenPopup(pop.c_str());
	bool hit = false;
	const float row = px(30), full = row * float(all.size()) + px(12), H = ImGui::GetIO().DisplaySize.y, most = H * .5f;
	const bool up = r.b.y + std::min(full, most) + px(6) > H;
	ImGui::SetNextWindowPos(Im(r.a.x, up ? r.a.y - px(4) : r.b.y + px(4)), ImGuiCond_Always, Im(0, up ? 1.f : 0.f));
	ImGui::SetNextWindowSize(Im(w, std::min(full, most)));
	if (beginMenu(pop.c_str(), w)) {
		for (int i = 0; i < int(all.size()); i++) {
			if (item((std::string(id) + "." + std::to_string(i)).c_str(), all[size_t(i)], size_t(i) < icons.size() ? icons[size_t(i)] : Icon::None, nullptr, false, i == *v)) *v = i, hit = true;
			if (i == *v && ImGui::IsWindowAppearing()) ImGui::SetScrollHereY(.5f);
		}
		endMenu();
	}
	return hit;
}

bool field(const char* id, const char* hint, char* s, size_t n, float w, Icon i, int flags) {
	if (w <= 0) w = ImGui::GetContentRegionAvail().x + w;
	const float h = px(32), left = i != Icon::None ? px(34) : px(10);
	const Im a = ImGui::GetCursorScreenPos();
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const std::string own = std::string("##") + id;
	const bool was = ImGui::GetActiveID() == ImGui::GetID(own.c_str());
	dl->AddRectFilled(a, Im(a.x + w, a.y + h), kDeep, px(8));
	dl->AddRect(a, Im(a.x + w, a.y + h), was ? kGold : kLine, px(8));
	if (i != Icon::None) icon(dl, i, Im(a.x + px(18), a.y + h * .5f), px(16), was ? kText : kFaint);
	ImGui::SetCursorScreenPos(Im(a.x + left - px(6), a.y));
	ImGui::SetNextItemWidth(w - left);
	ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, Im(px(6), std::floor((h - ImGui::GetFontSize()) * .5f)));
	ImGui::PushStyleColor(ImGuiCol_FrameBg, 0u), ImGui::PushStyleColor(ImGuiCol_FrameBgHovered, 0u), ImGui::PushStyleColor(ImGuiCol_FrameBgActive, 0u);
	const bool hit = ImGui::InputTextWithHint(own.c_str(), hint, s, n, flags);
	ImGui::PopStyleColor(3);
	ImGui::PopStyleVar();
	seen(id, a, Im(a.x + w, a.y + h));
	return hit;
}

bool swatch(const char* id, float (&c)[3], float w) {
	const Hit r = area(id, w, px(30));
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const std::string pop = std::string(id) + ".pick";
	const ImU32 is = ImGui::ColorConvertFloat4ToU32(ImVec4(c[0], c[1], c[2], 1));
	dl->AddRectFilled(r.a, r.b, mix(kCtl, kCtlHot, soft(r.id, r.over)), px(7));
	const float s = px(18), y = std::floor(r.a.y + (px(30) - s) * .5f);
	dl->AddRectFilled(Im(r.a.x + px(6), y), Im(r.a.x + px(6) + s, y + s), is, px(5));
	dl->AddRect(Im(r.a.x + px(6), y), Im(r.a.x + px(6) + s, y + s), kLine2, px(5));
	char hex[10];
	std::snprintf(hex, sizeof hex, "#%02X%02X%02X", is & 255, (is >> 8) & 255, (is >> 16) & 255);
	text(dl, Type::Body, Im(r.a.x + px(32), r.a.y + (px(30) - heightOf(Type::Body)) * .5f - face.u), kText, hex, w - px(36));
	if (r.press) ImGui::OpenPopup(pop.c_str());
	bool hit = false;
	const float pw = u(250);
	const bool up = r.b.y + u(330) > ImGui::GetIO().DisplaySize.y;
	ImGui::SetNextWindowPos(Im(std::max(px(6), r.b.x - pw - px(20)), up ? r.a.y - px(4) : r.b.y + px(4)), ImGuiCond_Appearing, Im(0, up ? 1.f : 0.f));
	ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, Im(px(12), px(12)));
	if (ImGui::BeginPopup(pop.c_str())) {
		ImGui::SetNextItemWidth(pw);
		hit = ImGui::ColorPicker3("##p", c, ImGuiColorEditFlags_PickerHueWheel | ImGuiColorEditFlags_NoSidePreview | ImGuiColorEditFlags_NoLabel | ImGuiColorEditFlags_DisplayHex | ImGuiColorEditFlags_DisplayRGB);
		seen(pop, ImGui::GetItemRectMin(), ImGui::GetItemRectMax());
		ImGui::EndPopup();
	}
	ImGui::PopStyleVar();
	return hit;
}

bool section(const char* id, const char* label, bool open) {
	ImGui::Dummy(Im(0, px(4)));
	const float w = ImGui::GetContentRegionAvail().x, h = px(32);
	ImGuiStorage* st = ImGui::GetStateStorage();
	const ImGuiID key = ImGui::GetID(id) ^ 0x1234;
	const Hit r = area(id, w, h);
	bool is = st->GetBool(key, open);
	if (r.press) st->SetBool(key, is = !is);
	ImDrawList* dl = ImGui::GetWindowDrawList();
	text(dl, Type::Strong, Im(r.a.x, r.a.y + (h - heightOf(Type::Strong)) * .5f), r.over ? IM_COL32_WHITE : kText, label, w - px(24));
	icon(dl, is ? Icon::Down : Icon::Right, Im(r.b.x - px(9), r.a.y + h * .5f), px(15), r.over ? kText : kFaint, 2);
	return is;
}

void line(float gap) {
	ImGui::Dummy(Im(0, px(gap * .5f)));
	const Im a = ImGui::GetCursorScreenPos();
	ImGui::GetWindowDrawList()->AddRectFilled(a, Im(a.x + ImGui::GetContentRegionAvail().x, a.y + std::max(1.f, px(1))), kLine);
	ImGui::Dummy(Im(0, px(gap * .5f)));
}

void beginScroll(const char* id, Im at, Im size, float pad) {
	ImGui::SetCursorScreenPos(at);
	ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, Im(pad, 0));
	ImGui::BeginChild(id, size, false, ImGuiWindowFlags_AlwaysUseWindowPadding | ImGuiWindowFlags_NoScrollbar);
	ImGui::PopStyleVar();
}
void endScroll() {
	ImGui::Dummy(Im(0, px(10)));
	ImGuiWindow* w = ImGui::GetCurrentWindow();
	const float most = ImGui::GetScrollMaxY(), h = w->Size.y;
	if (most > 1) {
		const float bar = std::max(px(30), h * h / (h + most)), x = w->Pos.x + w->Size.x - px(7), y = w->Pos.y + (h - bar) * (ImGui::GetScrollY() / most);
		const ImGuiID id = w->GetID("##bar");
		const ImRect r(Im(x - px(4), y), Im(x + px(7), y + bar));
		bool over = false, held = false;
		ImGui::PushClipRect(w->Pos, Im(w->Pos.x + w->Size.x, w->Pos.y + h), false);
		if (ImGui::ItemAdd(r, id)) ImGui::ButtonBehavior(r, id, &over, &held, ImGuiButtonFlags_FlattenChildren);
		if (held && ImGui::GetIO().MouseDelta.y != 0) ImGui::SetScrollY(ImGui::GetScrollY() + ImGui::GetIO().MouseDelta.y * (h + most) / h);
		w->DrawList->AddRectFilled(Im(x, y + px(2)), Im(x + px(4), y + bar - px(2)), IM_COL32(255, 255, 255, held ? 120 : over ? 90 : 38), px(2));
		ImGui::PopClipRect();
	}
	ImGui::EndChild();
}

// ---------------------------------------------------------------- menus

void openMenu(const char* id) { ImGui::OpenPopup(id); }
bool menuOpen() { return ImGui::GetCurrentContext()->OpenPopupStack.Size > 0; }
void closeMenus() {
	if (menuOpen()) ImGui::ClosePopupToLevel(0, false);
}
bool beginMenu(const char* id, float w) {
	ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, Im(px(6), px(6)));
	ImGui::PushStyleVar(ImGuiStyleVar_ItemSpacing, Im(0, 0));
	if (w > 0) ImGui::SetNextWindowSizeConstraints(Im(w, 0), Im(w, ImGui::GetIO().DisplaySize.y * .8f));
	if (ImGui::BeginPopup(id, ImGuiWindowFlags_NoMove)) return true;
	ImGui::PopStyleVar(2);
	return false;
}
void endMenu() {
	ImGui::EndPopup();
	ImGui::PopStyleVar(2);
}
bool item(const char* id, const char* label, Icon i, const char* key, bool off, bool on) {
	const float pad = px(10), ic = i != Icon::None ? px(26) : 0, kw = key && *key ? widthOf(Type::Small, key) + px(26) : 0, need = pad * 2 + ic + widthOf(Type::Body, label) + kw + (on ? px(20) : 0), h = px(30);
	const float w = std::max(ImGui::GetContentRegionAvail().x, need);
	const Hit r = area(id, w, h, off);
	ImDrawList* dl = ImGui::GetWindowDrawList();
	if (r.over) dl->AddRectFilled(r.a, r.b, IM_COL32(255, 255, 255, 22), px(6));
	const ImU32 c = off ? kFaint : on ? kGold2 : kText;
	if (ic) icon(dl, i, Im(r.a.x + pad + px(8), (r.a.y + r.b.y) * .5f), px(17), off ? kFaint : on ? kGold : r.over ? kText : kDim);
	text(dl, Type::Body, Im(r.a.x + pad + ic, r.a.y + (h - heightOf(Type::Body)) * .5f - face.u), c, label, w - pad * 2 - ic - kw - (on ? px(18) : 0));
	if (kw) text(dl, Type::Small, Im(r.b.x - pad - widthOf(Type::Small, key), r.a.y + (h - heightOf(Type::Small)) * .5f), kFaint, key);
	if (on) icon(dl, Icon::Check, Im(r.b.x - pad - px(5), (r.a.y + r.b.y) * .5f), px(15), kGold, 2.2f);
	if (r.press) ImGui::CloseCurrentPopup();
	return r.press;
}
void menuLine() {
	ImGui::Dummy(Im(0, px(4)));
	const Im a = ImGui::GetCursorScreenPos();
	ImGui::GetWindowDrawList()->AddRectFilled(Im(a.x + px(8), a.y), Im(a.x + ImGui::GetContentRegionAvail().x - px(8), a.y + 1), kLine);
	ImGui::Dummy(Im(0, px(5)));
}
void menuHead(const char* s) {
	const Im a = ImGui::GetCursorScreenPos();
	text(ImGui::GetWindowDrawList(), Type::Small, Im(a.x + px(10), a.y + px(5)), kFaint, s, std::max(0.f, ImGui::GetContentRegionAvail().x - px(16)));
	ImGui::Dummy(Im(1, px(26)));
}

void style() {
	ImGuiStyle& st = ImGui::GetStyle();
	st.Alpha = 1, st.WindowRounding = px(10), st.WindowBorderSize = 0, st.WindowPadding = Im(0, 0), st.FrameRounding = px(7), st.GrabRounding = px(7), st.PopupRounding = px(10), st.ChildRounding = 0, st.ScrollbarSize = px(10), st.ScrollbarRounding = px(5), st.FrameBorderSize = 0;
	st.FramePadding = Im(px(9), px(6)), st.ItemSpacing = Im(px(8), px(4)), st.ItemInnerSpacing = Im(px(6), px(4)), st.GrabMinSize = px(12), st.PopupBorderSize = 1, st.ChildBorderSize = 0, st.WindowMinSize = Im(8, 8), st.AntiAliasedLines = st.AntiAliasedFill = true;
	const auto set = [&](int i, ImU32 c) { st.Colors[i] = ImGui::ColorConvertU32ToFloat4(c); };
	set(ImGuiCol_WindowBg, kPanel), set(ImGuiCol_PopupBg, kPop), set(ImGuiCol_Border, IM_COL32(255, 255, 255, 24)), set(ImGuiCol_BorderShadow, 0), set(ImGuiCol_Text, kText), set(ImGuiCol_TextDisabled, kFaint), set(ImGuiCol_TextSelectedBg, fade(kGold, 90 / 255.f));
	set(ImGuiCol_FrameBg, kCtl), set(ImGuiCol_FrameBgHovered, kCtlHot), set(ImGuiCol_FrameBgActive, kCtlHot), set(ImGuiCol_Button, kCtl), set(ImGuiCol_ButtonHovered, kCtlHot), set(ImGuiCol_ButtonActive, kGold), set(ImGuiCol_SliderGrab, kGold), set(ImGuiCol_SliderGrabActive, kGold2);
	set(ImGuiCol_Header, fade(kGold, .14f)), set(ImGuiCol_HeaderHovered, kCtlHot), set(ImGuiCol_HeaderActive, kCtlHot), set(ImGuiCol_CheckMark, kGold), set(ImGuiCol_ScrollbarBg, 0), set(ImGuiCol_ScrollbarGrab, IM_COL32(255, 255, 255, 30)), set(ImGuiCol_ScrollbarGrabHovered, IM_COL32(255, 255, 255, 60)), set(ImGuiCol_ScrollbarGrabActive, IM_COL32(255, 255, 255, 80));
	set(ImGuiCol_Separator, kLine), set(ImGuiCol_ChildBg, 0), set(ImGuiCol_DragDropTarget, kGold), set(ImGuiCol_NavHighlight, 0), set(ImGuiCol_ModalWindowDimBg, IM_COL32(0, 0, 0, 120));
}

}  // namespace kit
}  // namespace montage
