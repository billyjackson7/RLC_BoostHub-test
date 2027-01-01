#include "mech_draw.h"

#include <algorithm>
#include <cfloat>
#include <cmath>
#include <cstdio>

namespace rlcc {
namespace mech {

namespace {
constexpr uint32_t kCoral = 0xff7a5c, kCoral2 = 0xff9b6d, kCyan = 0x74dcec, kGreen = 0x5fd38d, kAmber = 0xf0b653, kRed = 0xff6b6b, kText = 0xf1f5fa, kDim = 0xb4c1d0, kFaint = 0x8898aa,
                   kInk = 0x2b1210, kEdge = 0x92b2d0, kTop = 0x283649, kBottom = 0x172130, kDeep = 0x070b16;
constexpr float kPi = 3.14159265f;

ImU32 C(uint32_t hex, float a = 1.f) { return IM_COL32(hex >> 16 & 255, hex >> 8 & 255, hex & 255, static_cast<int>(std::max(0.f, std::min(1.f, a)) * 255.f)); }
uint32_t mixed(uint32_t a, uint32_t b, float k) {
	const auto ch = [&](int s) { return static_cast<uint32_t>((a >> s & 255) + (static_cast<float>(b >> s & 255) - static_cast<float>(a >> s & 255)) * k) & 255u; };
	return ch(16) << 16 | ch(8) << 8 | ch(0);
}
ImVec2 V(float x, float y) { return ImVec2(x, y); }
float smooth(float x) {
	x = std::max(0.f, std::min(1.f, x));
	return x * x * (3.f - 2.f * x);
}
std::string num(float v, int digits, bool de) {
	char b[32];
	std::snprintf(b, sizeof b, "%.*f", digits, v);
	std::string s = b;
	if (de) std::replace(s.begin(), s.end(), '.', ',');
	return s;
}

/** the drawing of one picture: sizes count for a 1080 high screen */
struct Pen {
	ImDrawList* dl;
	const Fonts& f;
	float s;  // 1080 -> this screen
	float a = 1.f;

	ImFont* font(float px) const { return px > 25.f && f.big ? f.big : f.text ? f.text : f.big; }
	float width(const std::string& t, float px) const {
		ImFont* x = font(px);
		return x ? x->CalcTextSizeA(px * s, FLT_MAX, 0.f, t.c_str()).x : 0.f;
	}
	/** align: -1 left of x on, 0 centred, 1 ends at x */
	void text(const std::string& t, float px, float x, float y, uint32_t col, float alpha = 1.f, int align = -1, float wrap = 0.f) const {
		ImFont* fo = font(px);
		if (!fo || t.empty()) return;
		if (align >= 0) x -= width(t, px) * (align ? 1.f : .5f);
		const float h = std::max(1.f, std::round(s));
		dl->AddText(fo, px * s, V(std::round(x), std::round(y) + h), C(0x000000, .45f * alpha * a), t.c_str(), nullptr, wrap);
		dl->AddText(fo, px * s, V(std::round(x), std::round(y)), C(col, alpha * a), t.c_str(), nullptr, wrap);
	}
	/** as text, without the shadow: on a filled button */
	void flat(const std::string& t, float px, float x, float y, uint32_t col, int align = -1) const {
		ImFont* fo = font(px);
		if (!fo || t.empty()) return;
		if (align >= 0) x -= width(t, px) * (align ? 1.f : .5f);
		dl->AddText(fo, px * s, V(std::round(x), std::round(y)), C(col, a), t.c_str());
	}
	float height(const std::string& t, float px, float wrap) const {
		ImFont* fo = font(px);
		return fo ? fo->CalcTextSizeA(px * s, FLT_MAX, wrap, t.c_str()).y : 0.f;
	}
	/** a card of slate glass; `glow`: a colour round it */
	void glass(ImVec2 p, ImVec2 q, float round, uint32_t edge = kEdge, float edgeA = .34f, uint32_t top = kTop, uint32_t bottom = kBottom, float body = .9f) const {
		const float r = round * s;
		for (int i = 3; i > 0; i--) dl->AddRectFilled(V(p.x - i * 3.f * s, p.y - i * 1.f * s), V(q.x + i * 3.f * s, q.y + i * 5.f * s), C(0x000000, .07f * a), r + i * 3.f * s);
		// (an old ImGui has no gradient with round corners: the corners it made get their colour by their height)
		const int from = dl->VtxBuffer.Size;
		dl->AddRectFilled(p, q, C(top, body * a), r);
		for (int i = from; i < dl->VtxBuffer.Size; i++) {
			ImDrawVert& o = dl->VtxBuffer[i];
			const float k = std::max(0.f, std::min(1.f, (o.pos.y - p.y) / std::max(1.f, q.y - p.y)));
			o.col = (o.col & IM_COL32_A_MASK) | (C(mixed(top, bottom, k)) & ~IM_COL32_A_MASK);
		}
		dl->AddRect(p, q, C(edge, edgeA * a), r, ImDrawCornerFlags_All, std::max(1.f, 1.5f * s));
	}
	void fill(ImVec2 p, ImVec2 q, uint32_t col, float alpha, float round = 0.f) const { dl->AddRectFilled(p, q, C(col, alpha * a), round * s); }
	void line(ImVec2 p, ImVec2 q, uint32_t col, float w, float alpha = 1.f) const { dl->AddLine(p, q, C(col, alpha * a), std::max(1.f, w * s)); }
	void ring(ImVec2 c, float r, uint32_t col, float w, float alpha = 1.f) const { dl->AddCircle(c, r * s, C(col, alpha * a), 40, std::max(1.f, w * s)); }
	void dot(ImVec2 c, float r, uint32_t col, float alpha = 1.f) const { dl->AddCircleFilled(c, r * s, C(col, alpha * a), 32); }
	void arrow(ImVec2 from, ImVec2 to, uint32_t col, float w, float head = 9.f) const {
		const float dx = to.x - from.x, dy = to.y - from.y, n = std::max(.01f, std::sqrt(dx * dx + dy * dy)), x = dx / n, y = dy / n, h = head * s;
		line(from, V(to.x - x * h * .6f, to.y - y * h * .6f), col, w);
		dl->AddTriangleFilled(to, V(to.x - x * h * 1.25f - y * h * .8f, to.y - y * h * 1.25f + x * h * .8f), V(to.x - x * h * 1.25f + y * h * .8f, to.y - y * h * 1.25f - x * h * .8f), C(col, a));
	}
};

/** the sign of a step, in a square of `r` around `c` */
void icon(const Pen& p, Step st, const Lesson& l, int side, ImVec2 c, float r, uint32_t col) {
	const Move m = l.move;
	const float s = p.s;
	float sx = side < 0 ? -1.f : 1.f;
	r *= s;
	const auto stick = [&](float x, float y) {
		p.ring(c, r / s * .86f, col, 2.2f, .55f);
		p.arrow(V(c.x - x * r * .2f, c.y - y * r * .2f), V(c.x + x * r * .8f, c.y + y * r * .8f), col, 3.4f, 8.f);
	};
	const bool half = m == Move::Half;
	switch (st) {
	case Go:
		// two chevrons the way it drives
		for (int i = 0; i < 2; i++) {
			const float y = c.y + (half ? -1.f : 1.f) * (i ? r * .45f : -r * .2f), d = half ? 1.f : -1.f;
			p.line(V(c.x - r * .6f, y - d * r * .25f), V(c.x, y + d * r * .3f), col, 3.4f);
			p.line(V(c.x, y + d * r * .3f), V(c.x + r * .6f, y - d * r * .25f), col, 3.4f);
		}
		break;
	case Jump:
		p.arrow(V(c.x, c.y + r * .45f), V(c.x, c.y - r * .85f), col, 3.6f, 9.f);
		p.line(V(c.x - r * .65f, c.y + r * .8f), V(c.x + r * .65f, c.y + r * .8f), col, 3.4f);
		break;
	case Second:
		// up, and once more: an arrow with two heads, nothing under it
		p.line(V(c.x, c.y + r * .95f), V(c.x, c.y - r * .5f), col, 3.6f);
		for (int i = 0; i < 2; i++) {
			const float y = c.y - r * .9f + i * r * .75f;
			p.dl->AddTriangleFilled(V(c.x, y), V(c.x + r * .58f, y + r * .62f), V(c.x - r * .58f, y + r * .62f), C(col, p.a));
		}
		break;
	case Fly: {
		// a flame: a drop with its tip up, and a smaller one in it
		for (int k = 0; k < 2; k++) {
			ImVec2 f[20];
			const float q = r * (k ? .42f : 1.f), y = c.y + (k ? r * .48f : 0.f);
			for (int i = 0; i < 20; i++) {
				const float a = i * 2.f * kPi / 20.f;
				f[i] = V(c.x + std::sin(a) * std::sin(a * .5f) * q * .78f, y - std::cos(a) * q * .95f);
			}
			p.dl->AddPolyline(f, 20, C(col, p.a), true, (k ? 2.f : 3.2f) * s);
		}
		break;
	}
	case Touch:
		// the ball on top of four wheels
		p.ring(V(c.x, c.y - r * .32f), r / s * .5f, col, 3.f);
		p.line(V(c.x - r * .8f, c.y + r * .74f), V(c.x + r * .8f, c.y + r * .74f), col, 3.4f);
		for (int i = -1; i <= 1; i += 2) p.dot(V(c.x + i * r * .48f, c.y + r * .5f), r / s * .22f, col);
		break;
	case Shot: stick(0.f, -1.f); break;
	case Flip: half ? stick(0.f, 1.f) : stick(.64f * sx, -.77f); break;
	case Cancel: half ? stick(0.f, -1.f) : stick(0.f, 1.f); break;
	case Push:
		// the ball with an arrow up the wall
		p.ring(V(c.x + r * .18f, c.y - r * .3f), r / s * .5f, col, 3.f);
		p.line(V(c.x - r * .78f, c.y + r * .9f), V(c.x - r * .78f, c.y - r * .9f), col, 3.4f);
		p.arrow(V(c.x + r * .18f, c.y + r * .95f), V(c.x + r * .18f, c.y + r * .28f), col, 3.4f, 7.f);
		break;
	case Brake:
		for (int i = 0; i < 2; i++) p.dl->AddRectFilled(V(c.x + (i ? r * .14f : -r * .5f), c.y - r * .65f), V(c.x + (i ? r * .5f : -r * .14f), c.y + r * .65f), C(col, p.a), 2.f * s);
		break;
	case Turn:
		if (m == Move::Reset) sx = -sx;  // (to the other side than the aerial)
		[[fallthrough]];
	case Roll: {
		// an arrow round the car
		ImVec2 pts[18];
		const float from = -kPi * .5f - sx * 2.2f, to = -kPi * .5f + sx * 1.5f;
		for (int i = 0; i < 18; i++) {
			const float a = from + (to - from) * i / 17.f;
			pts[i] = V(c.x + std::cos(a) * r * .8f, c.y + std::sin(a) * r * .8f);
		}
		p.dl->AddPolyline(pts, 18, C(col, p.a), false, 3.2f * s);
		const float h = r * .42f;
		const ImVec2 e = pts[17];
		const float dx = -std::sin(to) * sx, dy = std::cos(to) * sx;
		p.dl->AddTriangleFilled(V(e.x + dx * h, e.y + dy * h), V(e.x - dy * h * .75f, e.y + dx * h * .75f), V(e.x + dy * h * .75f, e.y - dx * h * .75f), C(col, p.a));
		p.dl->AddRectFilled(V(c.x - r * .36f, c.y - r * .14f), V(c.x + r * .36f, c.y + r * .2f), C(col, p.a), 3.f * s);
		break;
	}
	case Land:
		p.arrow(V(c.x, c.y - r * .85f), V(c.x, c.y + r * .35f), col, 3.6f, 9.f);
		p.line(V(c.x - r * .7f, c.y + r * .8f), V(c.x + r * .7f, c.y + r * .8f), col, 3.4f);
		break;
	default:
		p.ring(c, r / s * .78f, col, 3.f);
		for (int i = 0; i < 3; i++) {
			const float a = -kPi * .5f + i * kPi * 2.f / 3.f;
			p.line(c, V(c.x + std::cos(a) * r * .74f, c.y + std::sin(a) * r * .74f), col, 2.2f, .8f);
		}
	}
}

uint32_t gradeColour(Grade g) { return g == Grade::Good ? kGreen : g == Grade::Ok ? kAmber : g == Grade::Bad ? kRed : kFaint; }

/** a button of the controller (or a key) as a sign; returns its width */
float cap(const Pen& p, Pad pad, int dpad, const std::string& key, float x, float y, float h) {
	const float s = p.s, c = h * s * .5f;
	if (pad == Pad::Keys) {
		const float w = std::max(h * s, p.width(key, h * .56f) + h * s * .5f);
		p.fill(V(x, y), V(x + w, y + h * s), kDim, .2f, 5.f);
		p.dl->AddRect(V(x, y), V(x + w, y + h * s), C(kDim, .6f * p.a), 5.f * s, ImDrawCornerFlags_All, 1.4f * s);
		p.flat(key, h * .56f, x + w * .5f, y + h * s * .2f, kText, 0);
		return w;
	}
	// the cross, the arm that is meant filled: 0 up, 1 left, 2 down, 3 right
	const float t = h * s * .17f, l = h * s * .46f;
	const ImVec2 m = V(x + c, y + c);
	const ImU32 off = C(kDim, .38f * p.a), on = C(kText, p.a);
	p.dl->AddRectFilled(V(m.x - t, m.y - t), V(m.x + t, m.y + t), off);
	p.dl->AddRectFilled(V(m.x - t, m.y - l), V(m.x + t, m.y - t), dpad == 0 ? on : off, 2.f * s);
	p.dl->AddRectFilled(V(m.x - l, m.y - t), V(m.x - t, m.y + t), dpad == 1 ? on : off, 2.f * s);
	p.dl->AddRectFilled(V(m.x - t, m.y + t), V(m.x + t, m.y + l), dpad == 2 ? on : off, 2.f * s);
	p.dl->AddRectFilled(V(m.x + t, m.y - t), V(m.x + l, m.y + t), dpad == 3 ? on : off, 2.f * s);
	return h * s;
}

void faces(const Pen& p, const std::vector<Face2>& list, uint32_t body, uint32_t glass, uint32_t wheel, float alpha, uint32_t edge, float edgeA) {
	for (const Face2& f : list) {
		const uint32_t base = f.part == 1 ? glass : f.part == 2 ? wheel : f.part == 3 ? 0xff5a4a : body;
		const float k = f.part == 3 ? 1.f : .35f + .65f * f.light;
		const uint32_t c = static_cast<uint32_t>((base >> 16 & 255) * k) << 16 | static_cast<uint32_t>((base >> 8 & 255) * k) << 8 | static_cast<uint32_t>((base & 255) * k);
		ImVec2 q[4];
		for (int i = 0; i < 4; i++) q[i] = V(f.p[i].x, f.p[i].y);
		p.dl->AddConvexPolyFilled(q, 4, C(c, alpha * p.a));
		if (edgeA > 0.f) p.dl->AddPolyline(q, 4, C(edge, edgeA * p.a), true, std::max(1.f, 1.1f * p.s));
	}
}

// ------------------------------------------------------------------ the parts

/** where the panel and the words under it begin: in the middle, or on the left when the ball is up in the air behind them */
float left(const Pen& p, const Trainer& t, float W, float w) { return t.current().move == Move::Half || t.current().move == Move::Speed ? std::round((W - w) * .5f) : 28.f * p.s; }

/** top: which lesson, its steps, how far the coach is */
void top(const Pen& p, const View& v, float W) {
	const float s = p.s, w = 640.f * s, x = left(p, v.t, W, w), y = 26.f * s, h = 142.f * s;
	const Trainer& t = v.t;
	const Lesson& l = t.current();
	const bool de = v.de;
	p.glass(V(x, y), V(x + w, y + h), 11.f);
	// the number, the name
	const int no = t.index() % kPerMove + 1;
	p.fill(V(x + 18.f * s, y + 16.f * s), V(x + 50.f * s, y + 48.f * s), kCoral, 1.f, 7.f);
	p.flat(std::to_string(no), 23.f, x + 34.f * s, y + 20.5f * s, kInk, 0);
	p.text(moveName(l.move, de), 15.f, x + 62.f * s, y + 13.f * s, kDim);
	p.text(de ? l.de : l.en, 24.f, x + 62.f * s, y + 28.f * s, kText);

	// the pill: what is going on
	std::string say;
	uint32_t col = kGreen, ink = 0x06220f;
	if (t.demo()) say = "DEMO", col = kCyan, ink = 0x06242a;
	else if (t.waits()) say = de ? "DU BIST DRAN" : "YOUR MOVE", col = kAmber, ink = 0x2a1a02;
	else if (t.guided()) say = de ? "SCHRITT FÜR SCHRITT" : "STEP BY STEP", col = kAmber, ink = 0x2a1a02;
	else {
		const float pace = t.mode() == Mode::Coach ? stagePace(t.progress(t.index()).stage) : t.mode() == Mode::Full ? 1.f : t.settings.slow / 100.f;
		say = t.mode() == Mode::Coach ? "COACH  " : "";
		say += pace >= .99f ? (de ? "VOLLES TEMPO" : "FULL SPEED") : (de ? "ZEITLUPE " : "SLOW ") + std::to_string(static_cast<int>(pace * 100.f + .5f)) + " %";
	}
	const float pw = p.width(say, 15.f) + 26.f * s;
	p.fill(V(x + w - 18.f * s - pw, y + 19.f * s), V(x + w - 18.f * s, y + 46.f * s), col, 1.f, 14.f);
	p.flat(say, 15.f, x + w - 18.f * s - pw * .5f, y + 24.f * s, ink, 0);

	// the steps
	const std::vector<Step>& steps = stepsOf(l);
	const float box = 50.f * s, gap = 16.f * s, sw = steps.size() * box + (steps.size() - 1) * gap;
	float bx = x + (w - sw) * .5f;
	const float by = y + 60.f * s;
	const Step now = t.now();
	const bool over = t.phase() == Phase::Result;
	for (size_t i = 0; i < steps.size(); i++) {
		const Step st = steps[i];
		const Grade g = t.judge().verdict().grade[st];
		const bool cur = !over && t.phase() == Phase::Run && st == now, first = t.phase() == Phase::Ready && st == Go;
		uint32_t fillCol = 0x0f1724, signCol = kFaint, edge = kEdge;
		float fa = .55f, ea = .25f;
		if (g != Grade::None) fillCol = gradeColour(g), fa = .95f, signCol = 0x0b1420, ea = 0.f;
		if (cur || first) fillCol = kCoral, fa = 1.f, signCol = kInk, edge = 0xffc0a4, ea = .9f;
		if (i) p.line(V(bx - gap + 3.f * s, by + box * .5f), V(bx - 3.f * s, by + box * .5f), g != Grade::None ? gradeColour(g) : kEdge, 2.f, g != Grade::None ? .8f : .3f);
		if (cur || first) {
			const float b = .5f + .5f * std::sin(v.now % 1000000 / 1000.f * 6.f);
			for (int k = 1; k <= 3; k++) p.dl->AddRect(V(bx - k * 2.f * s, by - k * 2.f * s), V(bx + box + k * 2.f * s, by + box + k * 2.f * s), C(kCoral, (.35f - k * .09f) * (.5f + .5f * b) * p.a), 11.f * s, ImDrawCornerFlags_All, 2.f * s);
		}
		p.fill(V(bx, by), V(bx + box, by + box), fillCol, fa, 9.f);
		if (ea > 0.f) p.dl->AddRect(V(bx, by), V(bx + box, by + box), C(edge, ea * p.a), 9.f * s, ImDrawCornerFlags_All, 1.5f * s);
		icon(p, st, l, t.side(), V(bx + box * .5f, by + box * .5f), 15.f, signCol);
		bx += box + gap;
	}

	// the coach's four stages along the bottom edge
	const Progress& pr = t.progress(t.index());
	const float px = x + 18.f * s, pww = w - 36.f * s, pg = 6.f * s, one = (pww - 3.f * pg) / 4.f, py = y + h - 16.f * s;
	for (int i = 0; i < kStages; i++) {
		const float a0 = px + i * (one + pg), part = pr.stage > i ? 1.f : pr.stage == i && needed(i) ? static_cast<float>(pr.won) / needed(i) : 0.f;
		p.fill(V(a0, py), V(a0 + one, py + 5.f * s), kEdge, .24f, 3.f);
		if (part > 0.f) p.fill(V(a0, py), V(a0 + one * part, py + 5.f * s), pr.stage >= kStages ? kGreen : kCoral2, 1.f, 3.f);
	}
}

/** under it: what to do now, or how it was */
void prompt(const Pen& p0, const View& v, Anim& an, float W) {
	Pen p = p0;
	const float s = p.s;
	const Trainer& t = v.t;
	const bool de = v.de, over = t.phase() == Phase::Result;
	Words w;
	Step st = t.now();
	uint32_t edge = kEdge;
	bool solid = false;
	int look = 0;  // 1 good, 2 bad
	if (over && !t.demo()) {
		const Verdict& r = t.judge().verdict();
		if (r.clean) {
			look = 1;
			w.title = t.lessonDone() ? (de ? "LEKTION GESCHAFFT" : "LESSON DONE") : r.goal ? (de ? "TOR" : "GOAL") : de ? "SAUBER" : "CLEAN";
			if (t.lessonDone()) w.tip = t.mode() == Mode::Coach && t.index() + 1 < kLessons ? (de ? "Weiter mit: " : "Next: ") + std::string(de ? lesson(t.index() + 1).de : lesson(t.index() + 1).en) : "";
			else if (t.stageUp()) w.tip = t.progress(t.index()).stage == 1 ? (de ? "Jetzt ohne Hilfe, in Zeitlupe" : "Now on your own, in slow motion") : t.progress(t.index()).stage == 2 ? (de ? "Der Coach wird schneller" : "The coach speeds up") : (de ? "Jetzt mit vollem Tempo" : "Now at full speed");
			else if (t.current().move == Move::Reset && t.current().goal == Goal::Ball && !r.goal) w.tip = de ? "Knapp am Tor vorbei" : "Just wide of the goal";
			else if (r.time > 0.f) w.tip = num(r.time, 2, de) + " s";
		} else {
			look = 2;
			w = faultWords(r.fault, t.current().move, t.side(), de);
			st = r.where;
			w.tip = t.stageDown() ? (de ? "Der Coach geht einen Schritt zurück" : "The coach takes a step back") : "";
		}
	} else if (over) {
		return;
	} else {
		w = promptWords(t.current(), st, t.side(), de);
		solid = t.waits() || t.phase() == Phase::Ready;
	}
	if (an.step != static_cast<int>(st) * 4 + look + (solid ? 100 : 0)) an.step = static_cast<int>(st) * 4 + look + (solid ? 100 : 0), an.stepAt = v.now;
	const float in = smooth((v.now - an.stepAt) / 140.f);
	p.a = .25f + .75f * in;
	const float tw = std::max(p.width(w.title, 32.f), p.width(w.tip, 19.f)), h = (w.tip.empty() ? 66.f : 86.f) * s, wi = std::max(360.f * s, tw + 128.f * s);
	const float x = left(p, t, W, wi), y = 186.f * s + (1.f - in) * 8.f * s;
	uint32_t title = kText, sub = kDim, sign = kCoral2;
	if (solid) {
		p.glass(V(x, y), V(x + wi, y + h), 11.f, 0xffc0a4, 1.f, 0xff9b6d, 0xf9605a, 1.f);
		title = sign = kInk, sub = 0x4a1f19;
	} else if (look) {
		const uint32_t c = look == 1 ? kGreen : kRed;
		p.glass(V(x, y), V(x + wi, y + h), 11.f, c, .95f, mixed(kTop, c, .22f), mixed(kBottom, c, .16f), .94f);
		sign = c;
	} else {
		p.glass(V(x, y), V(x + wi, y + h), 11.f, edge, .5f);
	}
	const ImVec2 ic = V(x + 48.f * s, y + h * .5f);
	if (look == 1) {
		p.line(V(ic.x - 14.f * s, ic.y), V(ic.x - 4.f * s, ic.y + 11.f * s), sign, 5.f);
		p.line(V(ic.x - 4.f * s, ic.y + 11.f * s), V(ic.x + 16.f * s, ic.y - 12.f * s), sign, 5.f);
	} else if (look == 2) {
		p.line(V(ic.x - 12.f * s, ic.y - 12.f * s), V(ic.x + 12.f * s, ic.y + 12.f * s), sign, 5.f);
		p.line(V(ic.x - 12.f * s, ic.y + 12.f * s), V(ic.x + 12.f * s, ic.y - 12.f * s), sign, 5.f);
	} else {
		icon(p, st, t.current(), t.side(), ic, 21.f, sign);
	}
	const float ty = y + (w.tip.empty() ? 15.f : 11.f) * s;
	if (solid) {
		p.flat(w.title, 32.f, x + 92.f * s, ty, title);
		p.flat(w.tip, 19.f, x + 92.f * s, ty + 39.f * s, sub);
	} else {
		p.text(w.title, 32.f, x + 92.f * s, ty, title);
		p.text(w.tip, 19.f, x + 92.f * s, ty + 39.f * s, sub);
	}
}

/** top right: how it goes, and after a miss what it was, what to do and how far off. It stays while the next run is driven */
void card(const Pen& p0, const View& v, float W) {
	Pen p = p0;
	const Trainer& t = v.t;
	const float s = p.s;
	const bool de = v.de;
	const Trainer::Last& last = t.last();
	const Verdict& r = last.v;
	const Progress& pr = t.progress(t.index());
	// over the list of keys Rocket League shows there in free play, all of it
	const float w = 452.f * s, x1 = W - 12.f * s, x = x1 - w, y = 12.f * s, least = 232.f * s, inner = w - 44.f * s, ix = x + 22.f * s, rx1 = x1 - 22.f * s;
	const float fresh = last.any ? smooth((v.now - last.at) / 220.f) : 1.f;
	const bool miss = last.any && !r.clean;
	const std::string score = std::to_string(t.cleaned()) + " / " + std::to_string(t.tried()) + (de ? " sauber" : " clean");

	if (!miss) {
		const bool good = last.any;
		p.glass(V(x, y), V(x1, y + least), 11.f, good ? kGreen : kEdge, good ? .35f + .5f * (1.f - smooth((v.now - last.at) / 1400.f)) : .34f, kTop, kBottom, .97f);
		const bool helped = good && pr.row == 0;  // step by step: clean, but not alone
		p.text(helped ? (de ? "MIT HILFE SAUBER" : "CLEAN WITH HELP") : de ? "IN FOLGE SAUBER" : "CLEAN IN A ROW", 16.f, ix, y + 16.f * s, kDim);
		p.text(score, 16.f, rx1, y + 16.f * s, kFaint, 1.f, 1);
		const float pop = good ? 1.f + .18f * (1.f - fresh) : 1.f;
		if (helped) {
			p.line(V(ix + 4.f * s, y + 86.f * s), V(ix + 24.f * s, y + 108.f * s), kGreen, 8.f);
			p.line(V(ix + 24.f * s, y + 108.f * s), V(ix + 62.f * s, y + 58.f * s), kGreen, 8.f);
		} else {
			p.text(std::to_string(pr.row), 76.f * pop, ix, y + 34.f * s, good ? kGreen : kText);
		}
		if (good && r.time > 0.f) {
			p.text(num(r.time, 2, de) + " s", 40.f, rx1, y + 62.f * s, pr.best > 0.f && r.time <= pr.best + .001f ? kAmber : kText, 1.f, 1);
			if (pr.best > 0.f && r.time <= pr.best + .001f) p.text(de ? "BESTZEIT" : "BEST TIME", 16.f, rx1, y + 44.f * s, kAmber, 1.f, 1);
		}
		p.line(V(ix, y + 136.f * s), V(rx1, y + 136.f * s), kEdge, 1.3f, .25f);
		const float col = inner / 3.f;
		const std::string head[3] = {de ? "BESTE SERIE" : "BEST STREAK", de ? "VERSUCHE" : "TRIES", de ? "BESTZEIT" : "BEST TIME"};
		const std::string val[3] = {std::to_string(pr.bestRow), std::to_string(pr.tries), t.current().par <= 0.f ? "" : pr.best > 0.f ? num(pr.best, 2, de) + " s" : "-"};
		for (int i = 0; i < 3; i++) {
			if (val[i].empty()) continue;
			p.text(head[i], 15.f, ix + col * i, y + 152.f * s, kDim);
			p.text(val[i], 30.f, ix + col * i, y + 173.f * s, kText);
		}
		return;
	}

	const Words f = faultWords(r.fault, t.current().move, last.side, de);
	const bool again = t.sameFault() >= 3;
	const float tipH = p.height(f.tip, 21.f, inner);
	const bool ruler = r.was >= 0.f;
	const float h = std::max(least, 84.f * s + tipH + (ruler ? 76.f * s : 0.f) + (again ? 46.f * s : 0.f) + 12.f * s);
	p.glass(V(x, y), V(x1, y + h), 11.f, kRed, .55f + .45f * (1.f - fresh), kTop, kBottom, .97f);
	p.fill(V(x, y + 16.f * s), V(x + 4.f * s, y + h - 16.f * s), kRed, 1.f, 2.f);
	p.text(de ? "FEHLER" : "MISTAKE", 16.f, ix, y + 15.f * s, kRed);
	p.text(score, 16.f, rx1, y + 15.f * s, kFaint, 1.f, 1);
	p.text(f.title, 31.f, ix, y + 34.f * s, kText);
	p.text(f.tip, 21.f, ix, y + 76.f * s, 0xd3dce7, 1.f, -1, inner);
	float yy = y + 84.f * s + tipH + 8.f * s;
	if (ruler) {
		// the ruler: where it should be (green), where it was
		const bool flip = r.fault == Fault::FlipStraight || r.fault == Fault::FlipSide, shot = r.fault == Fault::ShotCrooked, degrees = flip || shot || r.where == Land || r.fault == Fault::FlipCrooked;
		float hi = 90.f, g0 = 0.f, g1 = 32.f;
		if (flip) g0 = 20.f, g1 = 64.f;
		else if (shot) hi = std::max(90.f, r.was * 1.1f), g1 = 62.f;
		else if (degrees) hi = std::max(90.f, r.was * 1.1f), g1 = r.where == Land ? (t.current().move == Move::Half ? 40.f : 30.f) : 32.f;
		else {
			const Window win = windowOf(t.current().move, r.where);
			g0 = win.okFrom, g1 = win.okTo, hi = std::max(g1 * 1.6f, r.was * 1.15f);
		}
		const float ry = yy + 30.f * s, k = inner / hi;
		p.fill(V(ix, ry), V(ix + inner, ry + 8.f * s), kEdge, .24f, 4.f);
		p.fill(V(ix + g0 * k, ry), V(ix + g1 * k, ry + 8.f * s), kGreen, 1.f, 4.f);
		const float mx = ix + std::min(hi, r.was) * k * fresh;
		p.fill(V(mx - 2.5f * s, ry - 7.f * s), V(mx + 2.5f * s, ry + 15.f * s), kRed, 1.f, 2.f);
		const std::string was = degrees ? num(r.was, 0, de) + "\xC2\xB0" : num(r.was, 2, de) + " s";
		const float half = p.width(was, 19.f) * .5f;
		p.text(was, 19.f, std::max(ix + half, std::min(ix + inner - half, mx)), ry - 30.f * s, kText, 1.f, 0);
		const std::string good = degrees ? num(g0, 0, de) + "\xC2\xB0 - " + num(g1, 0, de) + "\xC2\xB0" : num(g0, 2, de) + " - " + num(g1, 2, de) + " s";
		const float gw = p.width(good, 16.f) * .5f;
		p.text(good, 16.f, std::max(ix + gw, std::min(ix + inner - gw, ix + (g0 + g1) * .5f * k)), ry + 14.f * s, kGreen, 1.f, 0);
		yy += 68.f * s;
	}
	if (again) {
		const float cy = yy + 8.f * s;
		const float cw = cap(p, v.pad, 2, v.key[2], ix, cy, 26.f);
		p.text(de ? "Schau dir einmal die Demo an" : "Watch the demo once", 19.f, ix + 10.f * s + cw, cy + 1.f * s, kCyan);
	}
}

/** bottom left: how the car lies, the stick, the buttons. The ring is where it should be, the dot is you */
void inputs(const Pen& p, const View& v, float H) {
	const Trainer& t = v.t;
	const float s = p.s, x = 28.f * s, h = 206.f * s, w = 540.f * s, y = H - 28.f * s - h;
	const bool de = v.de, demo = t.demo();
	p.glass(V(x, y), V(x + w, y + h), 11.f);
	const Want want = t.want();
	const bool live = t.phase() == Phase::Run || t.phase() == Phase::Ready;
	const In& in = v.mine;

	// the lean: the car from behind, as it lies
	const float cx = x + 106.f * s, cy = y + 104.f * s;
	p.text(de ? "NEIGUNG" : "LEAN", 15.f, x + 18.f * s, y + 13.f * s, kDim);
	const float up = std::max(-1.f, std::min(1.f, v.u.z));
	const int lean = static_cast<int>(std::acos(up) * 180.f / kPi + .5f);
	p.text(std::to_string(lean) + "\xC2\xB0", 15.f, x + 190.f * s, y + 13.f * s, kText, 1.f, 1);
	std::vector<Face2> car;
	{
		// an eye behind and a little above, a long lens
		const V3 eye{-520.f, 0.f, 190.f};
		const float pitch = std::atan2(-190.f + 5.f, 520.f), cp = std::cos(pitch), sp = std::sin(pitch), lens = 540.f * s;
		carFaces({0, 0, 0}, v.f, v.u, eye, 1.f,
		         [&](V3 q, P2* o) {
			         const V3 d{q.x - eye.x, q.y - eye.y, q.z - eye.z};
			         const float deep = d.x * cp + d.z * sp, high = -d.x * sp + d.z * cp;
			         if (deep < 20.f) return false;
			         *o = {cx + d.y / deep * lens, cy - high / deep * lens};
			         return true;
		         },
		         &car);
		sortFaces(&car);
	}
	// the ground under it
	const bool down = v.wheels >= 3;
	p.line(V(cx - 72.f * s, cy + 34.f * s), V(cx + 72.f * s, cy + 34.f * s), down ? kGreen : kEdge, 3.f, down ? .9f : .4f);
	faces(p, car, 0xdfe7f0, 0x22344c, 0x2a323d, 1.f, 0x0a0f18, .35f);
	const std::string wh = std::to_string(v.wheels) + (de ? (v.wheels == 1 ? " Rad unten" : " Räder unten") : v.wheels == 1 ? " wheel down" : " wheels down");
	p.text(wh, 16.f, cx, y + h - 30.f * s, down ? kGreen : kDim, 1.f, 0);

	// the stick
	const ImVec2 c = V(x + 284.f * s, y + 112.f * s);
	const float R = 62.f;
	p.text(v.pad == Pad::Keys ? (de ? "LENKEN" : "STEER") : "STICK", 15.f, x + 222.f * s, y + 13.f * s, kDim);
	// how much the coach flies with you: less with every stage
	if (const float h = t.help(); h > 0.f && t.current().move != Move::Half && t.current().move != Move::Speed) p.text((de ? "HILFE " : "HELP ") + std::to_string(static_cast<int>(h * 100.f + .5f)) + " %", 15.f, x + 348.f * s, y + 13.f * s, kCyan, 1.f, 1);
	p.dot(c, R + 3.f, 0x0c1420, .9f);
	p.ring(c, R + 3.f, kEdge, 1.6f, .45f);
	p.line(V(c.x - R * s, c.y), V(c.x + R * s, c.y), kEdge, 1.f, .16f);
	p.line(V(c.x, c.y - R * s), V(c.x, c.y + R * s), kEdge, 1.f, .16f);
	const float sx = std::fabs(in.yaw) > std::fabs(in.roll) ? in.yaw : in.roll;
	float mx = sx != 0.f ? sx : in.steer, my = -in.pitch;
	const float n = std::sqrt(mx * mx + my * my);
	if (n > 1.f) mx /= n, my /= n;
	// (a full push is right from a good half on; a place close to the middle is meant exactly)
	const float much = std::sqrt(want.x * want.x + want.y * want.y), offX = mx - want.x, offY = my - want.y;
	const bool ok = live && want.stick && (much > .55f ? mx * want.x + my * want.y > .6f * much && std::fabs(mx * want.y - my * want.x) < .5f : offX * offX + offY * offY < .09f);
	if (live && want.middle) {
		// let go: the ring is in the middle
		const bool free = n < .3f;
		p.dot(c, 21.f, free ? kGreen : kCoral, .22f);
		p.ring(c, 18.f, free ? kGreen : kCoral, 3.6f);
	}
	if (live && want.stick) {
		const ImVec2 to = V(c.x + want.x * R * .74f * s, c.y - want.y * R * .74f * s);
		const float beat = .5f + .5f * std::sin(v.now % 1000000 / 1000.f * 7.f);
		p.dot(to, 21.f, ok ? kGreen : demo ? kCyan : kCoral, .18f + .12f * beat);
		p.ring(to, 18.f, ok ? kGreen : demo ? kCyan : kCoral, 3.6f);
		if (!ok) p.line(c, V(c.x + want.x * R * .44f * s, c.y - want.y * R * .44f * s), demo ? kCyan : kCoral, 2.4f, .5f);
	}
	p.line(c, V(c.x + mx * R * .74f * s, c.y - my * R * .74f * s), kText, 3.f, .35f);
	p.dot(V(c.x + mx * R * .74f * s, c.y - my * R * .74f * s), 12.f, demo ? kCyan : kText);

	// the buttons
	struct B {
		std::string name, on;
		bool want, held;
	};
	const bool back = want.back;
	const B list[] = {{de ? "SPRUNG" : "JUMP", v.jump, want.jump, in.jump},
	                  {"AIR ROLL", v.roll, want.roll, std::fabs(in.roll) > .2f || in.slide},
	                  {"BOOST", v.boost, want.boost, in.boost},
	                  {back ? (de ? "BREMSE" : "BRAKE") : (de ? "GAS" : "THROTTLE"), v.throttle, want.throttle || want.back, back ? in.throttle < -.3f : in.throttle > .3f}};
	float byy = y + 16.f * s;
	for (const B& b : list) {
		const ImVec2 q0 = V(x + 372.f * s, byy), q1 = V(x + w - 16.f * s, byy + 37.f * s);
		const bool wants = live && b.want;
		if (b.held) p.fill(q0, q1, wants ? kGreen : demo ? kCyan : kText, wants || demo ? .95f : .88f, 8.f);
		else p.fill(q0, q1, 0x0c1420, .75f, 8.f);
		p.dl->AddRect(q0, q1, C(wants ? (b.held ? kGreen : kCoral) : kEdge, (wants ? 1.f : .25f) * p.a), 8.f * s, ImDrawCornerFlags_All, (wants ? 2.6f : 1.3f) * s);
		if (b.held) p.flat(b.name, 17.f, q0.x + 12.f * s, byy + 8.f * s, 0x0b1420);
		else p.text(b.name, 17.f, q0.x + 12.f * s, byy + 8.f * s, wants ? kText : kFaint);
		if (!b.on.empty()) {
			// ("Mouse R" beside "AIR ROLL" is a tight fit)
			const float px = p.width(b.name, 17.f) + p.width(b.on, 15.f) > q1.x - q0.x - 32.f * s ? 12.5f : 15.f;
			if (b.held) p.flat(b.on, px, q1.x - 10.f * s, byy + 9.5f * s, 0x0b1420, 1);
			else p.text(b.on, px, q1.x - 10.f * s, byy + 9.5f * s, wants ? kCoral2 : kFaint, 1.f, 1);
		}
		byy += 45.f * s;
	}
}

/** bottom, in the middle: what the cross does */
void hints(const Pen& p, const View& v, float W, float H) {
	const bool de = v.de;
	const Trainer& t = v.t;
	const std::string names[4] = {de ? "Menü" : "Menu", de ? "Neustart" : "Restart", t.demo() ? (de ? "Selbst fahren" : "Drive") : "Demo", (de ? "Tempo: " : "Speed: ") + modeName(t.mode(), de)};
	const float s = p.s, h = 30.f;
	float w = 36.f * s;
	for (int i = 0; i < 4; i++) w += (v.pad == Pad::Keys ? std::max(h * s, p.width(v.key[i], h * .56f) + h * s * .5f) : h * s) + 10.f * s + p.width(names[i], 19.f) + (i < 3 ? 30.f * s : 0.f);
	float x = std::round((W - w) * .5f);
	if (t.settings.inputs) x = std::max(x, 584.f * s);  // (a 4:3 screen: beside the stick, not over it)
	const float y = H - 78.f * s;
	p.glass(V(x, y), V(x + w, y + 50.f * s), 25.f);
	x += 18.f * s;
	for (int i = 0; i < 4; i++) {
		x += cap(p, v.pad, i, v.key[i], x, y + 10.f * s, h) + 10.f * s;
		p.text(names[i], 19.f, x, y + 13.5f * s, kText);
		x += p.width(names[i], 19.f) + 30.f * s;
	}
}

void ghost(const Pen& p0, const View& v) {
	if (!v.ghostShows) return;
	Pen p = p0;
	faces(p, v.ghost, 0x9fe9f5, 0x1d6f80, 0x2f8a99, .5f, 0xd6fbff, .5f);
	const std::string tag = v.de ? "PERFEKT" : "PERFECT";
	const float w = p.width(tag, 15.f) + 22.f * p.s;
	const float x = v.ghostTag.x - w * .5f, y = v.ghostTag.y - 34.f * p.s;
	p.fill(V(x, y), V(x + w, y + 25.f * p.s), kCyan, .95f, 12.f);
	p.flat(tag, 15.f, v.ghostTag.x, y + 4.5f * p.s, 0x06242a, 0);
}

/** the way of the ball through the air: dots, and a ring where the wheels meet it */
void way(const Pen& p, const View& v) {
	const size_t n = v.way.size();
	for (size_t i = 0; i < n; i++) {
		const float k = 1.f - .65f * static_cast<float>(i) / static_cast<float>(std::max<size_t>(1, n));
		p.dot(V(v.way[i].x, v.way[i].y), 6.5f * k + 1.5f, 0x0b1420, .45f);
		p.dot(V(v.way[i].x, v.way[i].y), 5.f * k + 1.f, v.wayGoal ? kGreen : kCyan, .95f);
	}
	if (v.meetR > 0.f) {
		const float beat = .5f + .5f * std::sin(v.now % 1000000 / 1000.f * 6.f), r = std::max(16.f, std::min(150.f, v.meetR / p.s));
		p.ring(V(v.meet.x, v.meet.y), r + 1.f, 0x0b1420, 6.f, .35f);
		p.ring(V(v.meet.x, v.meet.y), r, kCoral2, 3.2f, .65f + .35f * beat);
	}
}

// ------------------------------------------------------------------ the menu

void menu(const Pen& p0, const View& v, Anim& an, float W, float H) {
	an.menu = an.menu + (1.f - an.menu) * .3f;
	Pen p = p0;
	p.a = smooth(an.menu);
	const Trainer& t = v.t;
	const float s = p.s;
	const bool de = v.de;
	p.dl->AddRectFilled(V(0, 0), V(W, H), C(kDeep, .72f * p.a));
	const float w = 1240.f * s, h = 850.f * s, x = std::round((W - w) * .5f), y = std::round((H - h) * .5f) + (1.f - p.a) * 24.f * s;
	p.text(de ? "MECHANIKEN" : "MECHANICS", 50.f, x, y - 2.f * s, kText);
	// the two tabs
	const std::string tabs[2] = {de ? "LEKTIONEN" : "LESSONS", de ? "EINSTELLUNGEN" : "SETTINGS"};
	float tx = x + w;
	for (int i = 1; i >= 0; i--) {
		const float tw = p.width(tabs[i], 22.f) + 44.f * s;
		tx -= tw;
		const bool on = t.tab() == i;
		p.glass(V(tx, y + 6.f * s), V(tx + tw, y + 52.f * s), 9.f, on ? kCoral : kEdge, on ? 1.f : .34f);
		p.text(tabs[i], 22.f, tx + tw * .5f, y + 16.f * s, on ? kText : kDim, 1.f, 0);
		tx -= 12.f * s;
	}
	const std::string lr = v.pad == Pad::Keys ? "Q / E" : v.pad == Pad::PlayStation ? "L1 / R1" : "LB / RB";
	p.text(lr, 17.f, tx, y + 20.f * s, kFaint, 1.f, 1);

	const float top = y + 84.f * s, bottom = y + h;
	if (t.tab() == 0) {
		// the five moves, left and right; what is under it belongs to the one that is lit
		const float tg = 12.f * s, tw = (w - (kMoves - 1) * tg) / kMoves, th = 82.f * s;
		for (int m = 0; m < kMoves; m++) {
			const float ax = x + m * (tw + tg);
			const bool on = t.shelf() == m;
			p.glass(V(ax, top), V(ax + tw, top + th), 9.f, on ? kCoral : kEdge, on ? 1.f : .22f, kTop, kBottom, on ? .95f : .7f);
			p.text(moveName(lesson(m * kPerMove).move, de), 21.f, ax + 20.f * s, top + 15.f * s, on ? kText : kDim);
			// a bar for each of its lessons, as far as the coach is with it
			const float bw = (tw - 40.f * s - 3.f * 6.f * s) / kPerMove;
			for (int k = 0; k < kPerMove; k++) {
				const float bx = ax + 20.f * s + k * (bw + 6.f * s), by = top + 54.f * s;
				const int stage = t.progress(m * kPerMove + k).stage;
				p.fill(V(bx, by), V(bx + bw, by + 6.f * s), kEdge, .24f, 3.f);
				if (stage) p.fill(V(bx, by), V(bx + bw * stage / kStages, by + 6.f * s), stage >= kStages ? kGreen : kCoral2, 1.f, 3.f);
			}
		}
		for (int d = -1; d <= 1; d += 2) {
			const ImVec2 c = V(d < 0 ? x - 26.f * s : x + w + 26.f * s, top + th * .5f);
			p.line(V(c.x - d * 5.f * s, c.y - 11.f * s), V(c.x + d * 6.f * s, c.y), kCoral2, 3.4f);
			p.line(V(c.x + d * 6.f * s, c.y), V(c.x - d * 5.f * s, c.y + 11.f * s), kCoral2, 3.4f);
		}
		const float under = top + th + 24.f * s, lw = 560.f * s, rh = 66.f * s, rg = 10.f * s;
		const int first = t.shelf() * kPerMove;
		float ry = under;
		for (int i = 0; i <= kPerMove; i++) {
			if (i == kPerMove) ry += 16.f * s;
			const bool on = t.row() == i;
			p.glass(V(x, ry), V(x + lw, ry + rh), 9.f, on ? kCoral : kEdge, on ? 1.f : .22f, kTop, kBottom, on ? .95f : .75f);
			if (on) p.fill(V(x + 5.f * s, ry + 9.f * s), V(x + 9.f * s, ry + rh - 9.f * s), kCyan, 1.f, 2.f);
			if (i == kPerMove) {
				p.text(de ? "Training beenden" : "End the training", 23.f, x + 24.f * s, ry + 20.f * s, on ? kText : kDim);
				break;
			}
			const Lesson& l = lesson(first + i);
			const Progress& pr = t.progress(first + i);
			p.text(std::to_string(i + 1), 23.f, x + 30.f * s, ry + 20.f * s, on ? kCoral2 : kFaint, 1.f, 0);
			p.text(de ? l.de : l.en, 23.f, x + 54.f * s, ry + 20.f * s, on ? kText : 0xd3dce7);
			// four lights: step by step, slow, faster, full speed
			for (int k = 0; k < kStages; k++) {
				const ImVec2 c = V(x + lw - (24.f + (kStages - 1 - k) * 24.f) * s, ry + rh * .5f);
				if (pr.stage > k) p.dot(c, 7.f, pr.stage >= kStages ? kGreen : kCoral2);
				else p.ring(c, 6.5f, kEdge, 1.6f, .5f);
			}
			ry += rh + rg;
		}
		// the right side: what the lesson is
		const float dx = x + lw + 28.f * s, dw = w - lw - 28.f * s;
		p.glass(V(dx, under), V(dx + dw, bottom - 40.f * s), 11.f);
		const int at = first + std::min(t.row(), kPerMove - 1);
		const Lesson& l = lesson(at);
		const Progress& pr = t.progress(at);
		float yy = under + 24.f * s;
		const float ix = dx + 30.f * s;
		if (t.row() == kPerMove) {
			p.text(de ? "Bis gleich" : "See you", 34.f, ix, yy, kText);
			p.text(de ? "Dein Fortschritt ist gespeichert." : "Your progress is saved.", 21.f, ix, yy + 48.f * s, kDim);
		} else {
			p.text(de ? l.de : l.en, 34.f, ix, yy, kText);
			p.text(de ? l.deSub : l.enSub, 21.f, ix, yy + 46.f * s, kDim, 1.f, -1, dw - 60.f * s);
			yy += 116.f * s;
			// its moves: the flip reset has eight, then they stand closer together
			const float by = bottom - 128.f * s, col = (dw - 60.f * s) / 3.f;
			const std::vector<Step>& moves = stepsOf(l);
			const float each = std::min(52.f * s, (by - 26.f * s - yy) / static_cast<float>(moves.size() - 1)), k = each / (52.f * s);
			for (const Step st : moves) {
				if (st == Go) continue;
				const Words wo = promptWords(l, st, t.settings.side, de);
				const float b = 42.f * s * k;
				p.fill(V(ix, yy), V(ix + b, yy + b), 0x0f1724, .8f, 8.f);
				icon(p, st, l, t.settings.side, V(ix + b * .5f, yy + b * .5f), 13.f * k, kCoral2);
				p.text(wo.title, 20.f * k, ix + 58.f * s, yy, kText);
				p.text(wo.tip, 16.f * std::max(.9f, k), ix + 58.f * s, yy + 22.f * s * k, kFaint);
				yy += each;
			}
			// the numbers, along the bottom
			p.line(V(ix, by - 12.f * s), V(dx + dw - 30.f * s, by - 12.f * s), kEdge, 1.3f, .25f);
			const std::string head[3] = {de ? "SAUBER" : "CLEAN", de ? "BESTE SERIE" : "BEST STREAK", de ? "BESTZEIT" : "BEST TIME"};
			const std::string val[3] = {std::to_string(pr.clean) + " / " + std::to_string(pr.tries), std::to_string(pr.bestRow), l.par <= 0.f ? "" : pr.best > 0.f ? num(pr.best, 2, de) + " s" : "-"};
			for (int i = 0; i < 3; i++) {
				if (val[i].empty()) continue;
				p.text(head[i], 15.f, ix + col * i, by, kDim);
				p.text(val[i], 28.f, ix + col * i, by + 20.f * s, kText);
			}
		}
	} else {
		float ry = top + 6.f * s;
		const float rh = 74.f * s, rg = 10.f * s;
		for (int i = 0; i < static_cast<int>(Option::kOptions); i++) {
			const Option o = static_cast<Option>(i);
			const bool on = t.row() == i;
			p.glass(V(x, ry), V(x + w, ry + rh), 9.f, on ? kCoral : kEdge, on ? 1.f : .22f, kTop, kBottom, on ? .95f : .75f);
			if (on) p.fill(V(x + 5.f * s, ry + 10.f * s), V(x + 9.f * s, ry + rh - 10.f * s), kCyan, 1.f, 2.f);
			p.text(optionName(o, de), 24.f, x + 28.f * s, ry + 10.f * s, on ? kText : 0xd3dce7);
			p.text(optionHint(t.settings, o, de), 17.f, x + 28.f * s, ry + 41.f * s, kFaint);
			const float vx = x + w - 170.f * s;
			p.text(optionValue(t.settings, o, de), 23.f, vx, ry + 24.f * s, on ? kCoral2 : kText, 1.f, 0);
			for (int d = -1; d <= 1; d += 2) {
				const ImVec2 c = V(vx + d * 142.f * s, ry + rh * .5f);
				p.line(V(c.x - d * 4.f * s, c.y - 9.f * s), V(c.x + d * 5.f * s, c.y), on ? kCoral2 : kFaint, 3.f);
				p.line(V(c.x + d * 5.f * s, c.y), V(c.x - d * 4.f * s, c.y + 9.f * s), on ? kCoral2 : kFaint, 3.f);
			}
			ry += rh + rg;
		}
	}
	// the buttons
	const bool ps = v.pad == Pad::PlayStation, kb = v.pad == Pad::Keys;
	const std::string okKey = kb ? "Enter" : ps ? "X" : "A", backKey = kb ? (de ? "Rücktaste" : "Backspace") : ps ? "O" : "B";
	const std::string foot = okKey + "   " + (t.tab() == 0 ? (de ? "Starten" : "Start") : (de ? "Ändern" : "Change")) + "          " + backKey + "   " + (de ? "Zurück" : "Back");
	p.text(foot, 20.f, x + w, bottom - 22.f * s, kDim, 1.f, 1);
}
}  // namespace

void sortFaces(std::vector<Face2>* faces) {
	std::sort(faces->begin(), faces->end(), [](const Face2& a, const Face2& b) { return a.away > b.away; });
}

void draw(ImDrawList* dl, const Fonts& fonts, const View& v, Anim& a, float W, float H) {
	if (!v.on || (!fonts.big && !fonts.text)) return;
	// (a wide or a 4:3 screen: nothing may run into its neighbour)
	Pen p{dl, fonts, std::max(.5f, std::min(H / 1080.f, W / 1640.f))};
	if (v.t.menu()) return menu(p, v, a, W, H);
	a.menu = 0.f;
	ghost(p, v);
	way(p, v);
	top(p, v, W);
	prompt(p, v, a, W);
	card(p, v, W);
	if (v.t.settings.inputs) inputs(p, v, H);
	hints(p, v, W, H);
}

// ------------------------------------------------------------------ the car

const std::vector<Face3>& carModel() {
	static const std::vector<Face3> model = [] {
		std::vector<Face3> out;
		// a face with its corners in any order of turning: its normal looks away from `in`
		const auto add = [&](V3 a, V3 b, V3 c, V3 d, V3 in, uint8_t part) {
			const V3 e{c.x - a.x, c.y - a.y, c.z - a.z}, g{d.x - b.x, d.y - b.y, d.z - b.z};
			V3 n = cross(e, g);
			const float l = std::max(1e-3f, std::sqrt(dot(n, n)));
			n = {n.x / l, n.y / l, n.z / l};
			const V3 m{(a.x + b.x + c.x + d.x) / 4 - in.x, (a.y + b.y + c.y + d.y) / 4 - in.y, (a.z + b.z + c.z + d.z) / 4 - in.z};
			if (dot(n, m) < 0.f) n = {-n.x, -n.y, -n.z};
			out.push_back({{a, b, c, d}, n, part});
		};
		struct Cut {
			float x, low, high, wLow, wMid, wTop;  // from back to front: bottom and top, half the width at the bottom, the waist and the top
		};
		// the body: a short, high off-roader
		const Cut body[] = {{-46, -2, 16, 27, 33, 29}, {-38, -7, 19, 31, 38, 33}, {-14, -8, 19, 32, 39, 34}, {16, -8, 17, 32, 39, 34}, {42, -7, 14, 30, 37, 31}, {62, -5, 9, 26, 32, 26}, {72, -2, 4, 19, 25, 20}};
		const V3 mid{12, 0, 5};
		const int n = sizeof body / sizeof body[0];
		const auto corner = [](const Cut& c, int i) {
			// 0 bottom, 1 waist, 2 top, right side; the left is its mirror
			return i == 0 ? V3{c.x, c.wLow, c.low} : i == 1 ? V3{c.x, c.wMid, (c.low + c.high) * .5f + 1.f} : V3{c.x, c.wTop, c.high};
		};
		const auto left = [](V3 v) { return V3{v.x, -v.y, v.z}; };
		for (int i = 0; i + 1 < n; i++) {
			for (int k = 0; k < 2; k++) {
				const V3 a = corner(body[i], k), b = corner(body[i], k + 1), c = corner(body[i + 1], k + 1), d = corner(body[i + 1], k);
				add(a, b, c, d, mid, 0);
				add(left(a), left(b), left(c), left(d), mid, 0);
			}
			const V3 a = corner(body[i], 2), b = corner(body[i + 1], 2), c = corner(body[i], 0), d = corner(body[i + 1], 0);
			add(a, left(a), left(b), b, mid, 0);
			add(c, left(c), left(d), d, mid, 2);
		}
		for (int e = 0; e < 2; e++) {
			const Cut& c = body[e ? n - 1 : 0];
			for (int k = 0; k < 2; k++) add(corner(c, k), corner(c, k + 1), left(corner(c, k + 1)), left(corner(c, k)), mid, 0);
		}
		// the cabin: glass all round, a roof in the body's colour
		const Cut cab[] = {{-40, 18, 24, 27, 27, 22}, {-26, 19, 34, 31, 30, 25}, {6, 18, 34, 31, 30, 25}, {36, 15, 17, 28, 28, 25}};
		const V3 in{-6, 0, 22};
		for (int i = 0; i < 3; i++) {
			const V3 a{cab[i].x, cab[i].wLow, cab[i].low}, b{cab[i].x, cab[i].wTop, cab[i].high}, c{cab[i + 1].x, cab[i + 1].wTop, cab[i + 1].high}, d{cab[i + 1].x, cab[i + 1].wLow, cab[i + 1].low};
			add(a, b, c, d, in, 1);
			add(left(a), left(b), left(c), left(d), in, 1);
			add(b, left(b), left(c), c, in, i == 1 ? 0 : 1);
		}
		// a spoiler, two lights at the back
		const auto box = [&](V3 lo, V3 hi, uint8_t part) {
			const V3 m{(lo.x + hi.x) / 2, (lo.y + hi.y) / 2, (lo.z + hi.z) / 2};
			add({lo.x, lo.y, hi.z}, {hi.x, lo.y, hi.z}, {hi.x, hi.y, hi.z}, {lo.x, hi.y, hi.z}, m, part);
			add({lo.x, lo.y, lo.z}, {hi.x, lo.y, lo.z}, {hi.x, hi.y, lo.z}, {lo.x, hi.y, lo.z}, m, part);
			add({lo.x, lo.y, lo.z}, {lo.x, hi.y, lo.z}, {lo.x, hi.y, hi.z}, {lo.x, lo.y, hi.z}, m, part);
			add({hi.x, lo.y, lo.z}, {hi.x, hi.y, lo.z}, {hi.x, hi.y, hi.z}, {hi.x, lo.y, hi.z}, m, part);
			add({lo.x, lo.y, lo.z}, {hi.x, lo.y, lo.z}, {hi.x, lo.y, hi.z}, {lo.x, lo.y, hi.z}, m, part);
			add({lo.x, hi.y, lo.z}, {hi.x, hi.y, lo.z}, {hi.x, hi.y, hi.z}, {lo.x, hi.y, hi.z}, m, part);
		};
		box({-50, -30, 31}, {-40, 30, 34}, 0);
		box({-48.5f, 17, 7}, {-45.5f, 29, 12}, 3);
		box({-48.5f, -29, 7}, {-45.5f, -17, 12}, 3);
		// the wheels
		const auto wheel = [&](float x, float y, float r, float wide) {
			const int seg = 10;
			const V3 m{x, y, -17.f + r};
			for (int i = 0; i < seg; i++) {
				const float a = i * 2.f * kPi / seg, b = (i + 1) * 2.f * kPi / seg;
				const auto at = [&](float w, float yy, float k) { return V3{x + std::cos(w) * r * k, yy, m.z + std::sin(w) * r * k}; };
				add(at(a, y - wide, 1), at(b, y - wide, 1), at(b, y + wide, 1), at(a, y + wide, 1), m, 2);
				for (int o = -1; o <= 1; o += 2) {
					add(at(a, y + o * wide, 1), at(b, y + o * wide, 1), at(b, y + o * wide, .55f), at(a, y + o * wide, .55f), m, 2);
					add(at(a, y + o * wide, .55f), at(b, y + o * wide, .55f), V3{x, y + o * wide, m.z}, V3{x, y + o * wide, m.z}, m, 0);
				}
			}
		};
		for (int o = -1; o <= 1; o += 2) wheel(50, o * 34.f, 14.f, 6.f), wheel(-32, o * 36.f, 16.f, 7.f);
		return out;
	}();
	return model;
}

}  // namespace mech
}  // namespace rlcc
