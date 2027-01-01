// The end of a ranked match as Rocket League shows it (postmatch.h): the scoreboard with everybody's rank and MMR, "Play
// again" and "Free play" on the left edge, the reward level and the rank at the bottom, the search along the top edge.
// Included by gamemenu_draw.cpp; the tools' preview draws the same.
namespace rl {

constexpr uint32_t kSearch = 0x2fb8ff, kJoin = 0xffb81f, kFree = 0xff7a14, kAgain = 0x168cf2;

uint32_t mix(uint32_t a, uint32_t b, float k) {
	uint32_t out = 0;
	for (int s = 0; s < 24; s += 8) out |= static_cast<uint32_t>(std::lround(((a >> s) & 255) + (static_cast<float>((b >> s) & 255) - static_cast<float>((a >> s) & 255)) * k)) << s;
	return out;
}
float smooth(float k) { return k * k * (3.f - 2.f * k); }

/** a band that fades to the right, with dark slanted stripes in it */
void strip(ImDrawList* dl, float x, float y, float w, float h, uint32_t color, float a, float s) {
	dl->AddRectFilledMultiColor(V(x, y), V(x + w, y + h), col(color, a), col(color, 0.f), col(color, 0.f), col(color, a));
	dl->PushClipRect(V(x, y), V(x + w, y + h), true);
	const float step = 46.f * s, thick = 21.f * s;
	for (float px = x + 40.f * s; px < x + w; px += step) {
		const float fade = std::max(0.f, 1.f - (px - x) / w);
		const ImVec2 q[4] = {V(px + h * .55f, y), V(px + h * .55f + thick, y), V(px + thick, y + h), V(px, y + h)};
		dl->AddConvexPolyFilled(q, 4, col(0x05080e, .30f * a * fade));
	}
	dl->PopClipRect();
}

/** three bars that go up and down, with a glow */
void bars(ImDrawList* dl, float x, float cy, float s, uint32_t color, float a, int64_t now) {
	for (int i = 0; i < 3; i++) {
		const float k = .5f + .5f * std::sin(static_cast<float>(now % 60000) / 1000.f * 5.2f - i * .9f);
		const float h = (9.f + 12.f * k) * s, px = x + i * 9.f * s;
		for (int g = 3; g > 0; g--) dl->AddRectFilled(V(px - g * 3.f * s, cy - h / 2 - g * 2.f * s), V(px + (5.f + g * 3.f) * s, cy + h / 2 + g * 2.f * s), col(color, .06f * a), 5.f * s);
		dl->AddRectFilled(V(px, cy - h / 2), V(px + 5.f * s, cy + h / 2), col(mix(color, 0xffffff, .25f + .45f * k), a), 1.f * s);
	}
}

struct Hit {
	ImVec2 mouse;
	bool in(float x, float y, float w, float h) const { return mouse.x >= x && mouse.x < x + w && mouse.y >= y && mouse.y < y + h; }
};

/** the queue along the top edge. found: 0 searching (blue) .. 1 joining (amber). Returns true while the mouse is on "Cancel search" */
bool queueBar(ImDrawList* dl, const Fonts& f, ImFont* face, float W, float H, float in, float found, int64_t now, bool de, const std::string& cancelKey, ImVec2 mouse) {
	const float s = H / 1080.f, h = 40.f * s, y = -h * (1.f - smooth(std::clamp(in, 0.f, 1.f)));
	const uint32_t c = mix(kSearch, kJoin, smooth(std::clamp(found, 0.f, 1.f)));
	if (!face) face = f.semi;
	dl->AddRectFilledMultiColor(V(0, y), V(W, y + h), col(0x070d18, .95f), col(0x070d18, .95f), col(mix(0x0a1626, c, .12f), .92f), col(mix(0x0a1626, c, .12f), .92f));
	for (int i = 0; i < 5; i++) dl->AddRectFilled(V(0, y + h + i * 2.f * s), V(W, y + h + (i + 1) * 2.f * s), col(c, .16f * (1.f - i / 5.f)));
	dl->AddRectFilled(V(0, y + h - 2.f * s), V(W, y + h), col(c, .95f));
	const std::string word = found > .5f ? (de ? "TRETE BEI" : "JOINING") : (de ? "SUCHE L\xC3\x84UFT" : "SEARCHING");
	ImFont* it = f.italic ? f.italic : face;
	const float px = 21.f * s, w = textW(it, px, word);
	// a soft light behind the bars
	for (int g = 6; g > 0; g--) dl->AddCircleFilled(V(W / 2 + w / 2 + 25.f * s, y + h / 2), g * 9.f * s, col(c, .035f), 24);
	text(dl, it, px, V(W / 2 - w / 2, y + (h - px * 1.25f) / 2), col(0xffffff, 1.f), word);
	bars(dl, W / 2 + w / 2 + 14.f * s, y + h / 2, s, c, 1.f, now);
	const float ca = 1.f - std::clamp(found * 2.f, 0.f, 1.f);
	if (ca <= 0.f || in < 1.f) return false;
	const std::string label = de ? "SUCHE ABBRECHEN" : "CANCEL SEARCH";
	const float cx = 34.f * s, kw = cancelKey.empty() ? 0.f : textW(face, 15.f * s, cancelKey) + 18.f * s, lw = textW(face, 17.f * s, label);
	const bool over = Hit{mouse}.in(cx - 10.f * s, y, kw + lw + 28.f * s, h);
	if (kw > 0.f) {
		dl->AddRect(V(cx, y + 9.f * s), V(cx + kw, y + h - 10.f * s), col(over ? c : 0x8fa0b4, ca), 4.f * s, 0, 1.4f * s);
		text(dl, face, 15.f * s, V(cx + 9.f * s, y + 11.f * s), col(0xffffff, ca), cancelKey);
	}
	text(dl, face, 17.f * s, V(cx + kw + (kw > 0.f ? 10.f * s : 0.f), y + 9.f * s), col(over ? c : 0xe6ecf4, ca), label);
	return over;
}

void emblem(ImDrawList* dl, void* tex, float cx, float cy, float size, float a, uint32_t glow, float light) {
	for (int g = 7; g > 0; g--) dl->AddCircleFilled(V(cx, cy), size * (.25f + g * .075f), col(glow, (.022f + .03f * light) * a), 40);
	if (tex) dl->AddImage(tex, V(cx - size / 2, cy - size / 2), V(cx + size / 2, cy + size / 2), V(0, 0), V(1, 1), col(0xffffff, a));
}

/** the reward level, then the rank (postmatch.h says what, and when) */
void progress(ImDrawList* dl, const DrawIn& in, const postmatch::Progress& p, ImFont* face, float s, float cx, float y, float a, int64_t ms) {
	using postmatch::Move;
	const postmatch::View v = postmatch::at(p, ms);
	auto pic = [&](const std::string& f) -> void* {
		for (const auto& e : in.pictures)
			if (e.first == f) return e.second;
		return nullptr;
	};
	auto t = [&](float x, float ty, float px, uint32_t c, float o, const std::string& str, int align = 0) {
		text(dl, face, px * s, V(x - align * textW(face, px * s, str) * .5f, ty), col(c, o), str);
	};
	const bool de = in.de;
	if (v.reward > 0.f) {
		const auto& r = p.reward;
		const float o = v.reward * a, up = (1.f - v.reward) * 14.f * s;
		const postmatch::Rank& lv = v.levelUp ? r.up : r.level;
		const float left = cx - 430.f * s, top = y + up;
		emblem(dl, pic(lv.logo), left, top + 34.f * s, (96.f + 26.f * v.flash) * s, o, lv.color, v.flash);
		const std::string nm = board::upper(lv.name);
		const float nx = left + 66.f * s, nw = std::max(230.f * s, textW(face, 36.f * s, nm) + 16.f * s);
		dl->AddRectFilledMultiColor(V(nx - 8.f * s, top + 6.f * s), V(nx + nw, top + 52.f * s), col(lv.color, .30f * o), col(lv.color, .04f * o), col(lv.color, .04f * o), col(lv.color, .30f * o));
		t(nx, top + 5.f * s, 36.f, mix(lv.color, 0xffffff, .28f), o, nm);
		dl->AddRectFilled(V(nx - 8.f * s, top + 52.f * s), V(nx + nw + 8.f * s, top + 55.f * s), col(lv.color, o));
		t(nx, top + 62.f * s, 16.f, 0xaab3bf, o, de ? "SAISONBELOHNUNG" : "SEASON REWARD LEVEL");
		// the wins as slanted fields
		const float bx = nx + nw + 14.f * s, right = cx + 470.f * s, step = (right - bx) / r.of, lean = 16.f * s;
		for (int i = 0; i < r.of; i++) {
			const float x = bx + i * step;
			const ImVec2 q[4] = {V(x + lean, top + 24.f * s), V(x + lean + step - 5.f * s, top + 24.f * s), V(x + step - 5.f * s, top + 55.f * s), V(x, top + 55.f * s)};
			dl->AddConvexPolyFilled(q, 4, col(0x11161f, .72f * o));
			const bool full = r.maxed || (v.levelUp ? false : i < r.before), fresh = !v.levelUp && i >= r.before && i < r.after;
			if (full || (fresh && v.fill > 0.f)) {
				const float k = full ? 1.f : v.fill;
				dl->PushClipRect(V(x, top), V(x + (lean + step) * k, top + 60.f * s), true);
				dl->AddConvexPolyFilled(q, 4, col(full ? 0xc4c9d1 : 0xffffff, o));
				dl->PopClipRect();
				if (!full && v.fill < 1.f) dl->AddRectFilled(V(x + (lean + step) * k - 3.f * s, top + 18.f * s), V(x + (lean + step) * k + 3.f * s, top + 61.f * s), col(0xffffff, .8f * o));
			}
		}
		const int count = v.levelUp ? 0 : v.fill >= 1.f ? r.after : r.before;
		if (!r.maxed) t(right + 8.f * s, top - 14.f * s, 27.f, 0xffffff, o, std::to_string(count) + " / " + std::to_string(r.of) + (de ? " SIEGE" : " WINS"), 2);
		const std::string say = r.maxed ? (de ? "H\xC3\x96" "CHSTE STUFE ERREICHT" : "MAX REWARD LEVEL REACHED") : r.next.empty() ? "" : de ? "SIEGE Z\xC3\x84" "HLEN AB " + board::upper(r.next) : "AT " + board::upper(r.next) + " RANK TO ADVANCE";
		t(right + 8.f * s, top + 62.f * s, 16.f, 0xaab3bf, o, say, 2);
	}
	if (v.rank <= 0.f) return;
	const float o = v.rank * a, slide = (1.f - v.rank) * 14.f * s;
	const postmatch::Rank& now = v.after ? p.after : p.before;
	const bool big = p.move == Move::Up || p.move == Move::Placed, down = p.move == Move::Down;
	const float ex = cx + 215.f * s, ey = y + 30.f * s + slide;
	float size = 150.f, ea = 1.f, light = 0.f, dy = 0.f;
	const float turn = big ? .3f : .4f, k1 = std::clamp(v.k / turn, 0.f, 1.f), k2 = std::clamp((v.k - turn) / (1.f - turn), 0.f, 1.f);
	if (v.k < 1.f) {
		if (big) size *= v.after ? .4f + .6f * postmatch::overshoot(std::min(1.f, k2 * 1.6f)) : 1.f + .1f * k1, light = v.after ? 1.f - k2 : k1;
		else if (down) dy = v.after ? -26.f * (1.f - smooth(k2)) * s : 34.f * k1 * s, ea = v.after ? smooth(k2) : 1.f - .85f * k1;
		else if (p.move == Move::DivUp) size *= 1.f + .08f * std::sin(k2 * 3.14159f), light = .6f * (1.f - k2) * (v.after ? 1.f : 0.f);
		else if (p.move == Move::DivDown) dy = 7.f * std::sin(k2 * 3.14159f) * s;
	}
	if (big && v.after && v.k < 1.f) {
		// the burst: two rings and sparks in the new rank's colour
		for (int i = 0; i < 2; i++) {
			const float r = (60.f + 230.f * std::min(1.f, k2 * (1.5f - i * .4f))) * s, ra = std::max(0.f, .7f - k2 * 1.1f);
			dl->AddCircle(V(ex, ey), r, col(now.color, ra * o), 72, (7.f - i * 3.f) * s);
		}
		for (int i = 0; i < 34; i++) {
			const float an = i * 2.39996f, far = (.55f + .45f * std::fmod(i * .618f, 1.f)) * 270.f * s * smooth(std::min(1.f, k2 * 1.3f)), fa = std::max(0.f, 1.f - k2 * 1.15f);
			dl->AddCircleFilled(V(ex + std::cos(an) * far, ey + std::sin(an) * far * .72f + 40.f * k2 * k2 * s), (1.6f + 2.6f * std::fmod(i * .37f, 1.f)) * s, col(i % 3 ? now.color : 0xffffff, fa * o), 8);
		}
	}
	emblem(dl, pic(now.logo), ex, ey + dy, size * s, o * ea, now.color, light);
	if (v.flash > 0.f) dl->AddCircleFilled(V(ex, ey), 105.f * s, col(0xffffff, .55f * v.flash * o), 48);
	// a light goes over it once, and now and then
	const float sweep = std::fmod(static_cast<float>(ms % 600000) / 1000.f, 4.5f) / .7f;
	if (v.k >= 1.f && sweep < 1.f) {
		const float x = ex + (-80.f + 160.f * sweep) * s;
		dl->PushClipRect(V(ex - 52.f * s, ey - 52.f * s), V(ex + 52.f * s, ey + 52.f * s), true);
		const ImVec2 q[4] = {V(x + 18.f * s, ey - 60.f * s), V(x + 34.f * s, ey - 60.f * s), V(x - 2.f * s, ey + 60.f * s), V(x - 18.f * s, ey + 60.f * s)};
		dl->AddConvexPolyFilled(q, 4, col(0xffffff, .10f * o));
		dl->PopClipRect();
	}
	const float tx = cx - 300.f * s, ty = y - 34.f * s + slide;
	std::string head = de ? "AKTUELLER RANG" : "CURRENT TIER";
	uint32_t hc = 0xaab3bf;
	if (v.after && v.k < 1.f) {
		if (big) head = p.move == Move::Placed ? (de ? "EINGESTUFT!" : "PLACED!") : de ? "AUFGESTIEGEN!" : "PROMOTED!", hc = mix(now.color, 0xffffff, .35f);
		else if (down) head = de ? "ABGESTIEGEN" : "DEMOTED", hc = 0xd98a84;
		else if (p.move == Move::DivUp) head = de ? "DIVISION AUFGESTIEGEN" : "DIVISION UP", hc = 0x5fe39a;
		else if (p.move == Move::DivDown) head = de ? "DIVISION ABGESTIEGEN" : "DIVISION DOWN", hc = 0xe0a070;
	}
	t(tx, ty, 19.f, hc, o, head);
	t(tx - 2.f * s, ty + 24.f * s, 54.f, 0xffffff, o * (big && v.after ? smooth(std::min(1.f, k2 * 2.f)) : 1.f), board::upper(now.name));
	std::string sub;
	if (p.move == Move::Placing || (p.move == Move::Placed && !v.after)) sub = std::to_string(p.played) + (de ? " VON " : " OF ") + std::to_string(p.of) + (de ? " SPIELEN" : " MATCHES PLAYED");
	else if (!now.div.empty()) sub = "DIVISION " + now.div;
	const float jump = p.move == Move::DivUp ? 16.f * (1.f - smooth(k2)) : p.move == Move::DivDown ? -16.f * (1.f - smooth(k2)) : 0.f;
	t(tx, ty + 88.f * s + (v.after ? jump * s : 0.f), 21.f, 0xc8d0da, o * (v.after && v.k < 1.f ? smooth(k2) : 1.f), sub);
}

void end(ImDrawList* dl, const DrawIn& in, DrawOut& out, const Snap& sn, const std::vector<int>& index, int win, int mvp) {
	const auto& pr = *in.profile;
	const auto& r = pr.report;
	const auto& st = *in.st;
	const float s = std::min(in.W / 1920.f, in.H / 1080.f), a = in.anim, cx = in.W / 2;
	ImFont* face = in.design ? in.design : in.fonts.semi;
	const Hit m{in.mouse};
	auto t = [&](float x, float y, float px, uint32_t c, float o, const std::string& str, int align = 0, float maxW = 0.f) {
		ImFont* f = str.find_first_of("\xD0\xD1") != std::string::npos ? in.fonts.body : face;
		const std::string q = maxW > 0 ? ellipsize(f, px * s, str, maxW) : str;
		text(dl, f, px * s, V(x - align * textW(f, px * s, q) * .5f, y), col(c, o * a), q);
	};
	dl->AddRectFilledMultiColor(V(0, 0), V(in.W, in.H), col(0x04070d, .62f * a), col(0x04070d, .62f * a), col(0x04070d, .78f * a), col(0x04070d, .78f * a));
	// ---- the scoreboard, the winner first
	const float left = cx - 620.f * s, right = cx + 620.f * s, rowH = 54.f * s;
	const float cols[] = {right - 545.f * s, right - 440.f * s, right - 335.f * s, right - 215.f * s, right - 95.f * s};
	const char* en[] = {"SCORE", "GOALS", "ASSISTS", "SAVES", "SHOTS"};
	const char* ger[] = {"PUNKTE", "TORE", "VORLAGEN", "PARADEN", "SCH\xC3\x9CSSE"};
	int count[2] = {0, 0};
	for (const auto& p : sn.players) count[p.team == 1]++;
	float y = in.H * .5f - (std::max(count[0], 1) + std::max(count[1], 1)) * 30.f * s - 235.f * s;
	for (int n = 0; n < 2; n++) {
		const int team = win == 1 ? 1 - n : n;
		const uint32_t c = team ? 0xf0701c : 0x1e7bea, head = team ? 0xffb58a : 0xa9d2ff;
		if (team == win) t(left + 74.f * s, y - 22.f * s, 21.f, head, 1.f, in.de ? "SIEGER" : "WINNER");
		t(left + 34.f * s, y - 6.f * s, 62.f, head, 1.f, std::to_string(sn.score[team]), 1);
		t(left + 74.f * s, y + 4.f * s, 44.f, 0xffffff, 1.f, board::upper(sn.names[team]), 0, 430.f * s);
		for (int i = 0; i < 5; i++) t(cols[i], y + 32.f * s, 16.f, 0xb9c3cf, 1.f, in.de ? ger[i] : en[i], 1);
		t(cols[0] - 95.f * s, y + 32.f * s, 16.f, 0xb9c3cf, 1.f, "MMR", 2);
		y += 62.f * s;
		for (size_t i = 0; i < sn.players.size(); i++) {
			const auto& p = sn.players[i];
			if (p.team != team) continue;
			const float o = p.me ? .95f : .62f;
			dl->AddRectFilledMultiColor(V(left, y), V(right, y + rowH), col(mix(c, 0x05080e, .30f), o * a), col(mix(c, 0x05080e, .62f), o * a), col(mix(c, 0x05080e, .72f), o * a), col(mix(c, 0x05080e, .45f), o * a));
			if (p.me) {
				dl->AddRect(V(left, y), V(right, y + rowH), col(mix(c, 0xffffff, .55f), .9f * a), 0.f, 0, 1.6f * s);
				dl->AddRectFilled(V(left - 5.f * s, y), V(left, y + rowH), col(0xffffff, a));
			}
			const int q = index[i];
			if (q >= 0 && q < static_cast<int>(in.logos.size()) && in.logos[q]) dl->AddImage(in.logos[q], V(left + 10.f * s, y + 3.f * s), V(left + 58.f * s, y + 51.f * s), V(0, 0), V(1, 1), col(0xffffff, a));
			t(left + 74.f * s, y + 11.f * s, 26.f, 0xffffff, p.me ? 1.f : .92f, p.name, 0, 330.f * s);
			if (static_cast<int>(i) == mvp) icon(dl, Icon::Trophy, V(cols[0] - 262.f * s, y + rowH / 2), 24.f * s, col(0xffd25e, a), s);
			if (q >= 0) {
				const auto& e = r.people[static_cast<size_t>(q)];
				const std::string d = e.delta > 0 ? "+" + std::to_string(e.delta) : std::to_string(e.delta);
				if (e.placed) t(cols[0] - 152.f * s, y + 13.f * s, 23.f, 0xffffff, .95f, std::to_string(e.mmr), 2);
				if (e.placed && e.hasDelta) t(cols[0] - 143.f * s, y + 14.f * s, 21.f, e.delta > 0 ? 0x5fe39a : e.delta < 0 ? 0xff8078 : 0x9aa4b0, 1.f, e.delta ? d : "0");
				if (!e.placed) t(cols[0] - 95.f * s, y + 16.f * s, 18.f, 0x9aa4b0, 1.f, in.de ? "OHNE RANG" : "UNRANKED", 2);
			}
			const int v[] = {p.score, p.goals, p.assists, p.saves, p.shots};
			for (int k = 0; k < 5; k++) t(cols[k], y + 11.f * s, 26.f, 0xffffff, v[k] || !k ? 1.f : .55f, std::to_string(v[k]), 1);
			y += rowH + 6.f * s;
		}
		y += 44.f * s;
	}
	// ---- the rank
	if (r.progress.on) progress(dl, in, r.progress, face, s, cx, in.H - 185.f * s, a, in.now - in.since);
	// ---- the two strips on the left edge, the rest small on the right
	const auto list = items(Context::Post, pr, false, st.searching);
	float sy = in.H - 192.f * s;
	for (int i = 0; i < static_cast<int>(list.size()); i++) {
		const Action act = list[static_cast<size_t>(i)].action;
		if (!list[static_cast<size_t>(i)].enabled) continue;
		const bool strip2 = act == Action::FreePlay || act == Action::SearchAgain;
		if (strip2) {
			const float w = 500.f * s, h = 58.f * s, yy = act == Action::FreePlay ? sy : sy + h + 9.f * s;
			const bool over = m.in(0, yy, 330.f * s, h), focus = st.focus == i;
			strip(dl, 0, yy, w, h, act == Action::FreePlay ? kFree : kAgain, (over || focus ? 1.f : .86f) * a, s);
			if (focus || over) dl->AddRectFilled(V(0, yy), V(5.f * s, yy + h), col(0xffffff, a));
			const std::string key = in.pad ? (act == Action::FreePlay ? "X" : "Y") : act == Action::FreePlay ? "Left Shift" : "Tab";
			const float kw = in.pad ? 32.f * s : textW(face, 18.f * s, key) + 20.f * s, kx = 36.f * s;
			if (in.pad) dl->AddCircleFilled(V(kx + 16.f * s, yy + h / 2), 16.f * s, col(0x0b0f16, .85f * a), 24);
			else dl->AddRectFilled(V(kx, yy + 13.f * s), V(kx + kw, yy + h - 13.f * s), col(0x0b0f16, .85f * a), 5.f * s);
			t(kx + kw / 2, yy + 18.f * s, 18.f, 0xffffff, 1.f, key, 1);
			t(kx + kw + 16.f * s, yy + 15.f * s, 23.f, 0xffffff, 1.f, act == Action::FreePlay ? (in.de ? "FREIES SPIEL" : "FREE PLAY") : in.de ? "NOCHMALS SPIELEN" : "PLAY AGAIN");
			if (over && in.mouseMoved) out.hoverFocus = i;
			if (over && in.click) out.clicked.push_back(act);
			continue;
		}
		const std::string l = board::upper(label(act, in.de));
		const float w = textW(face, 18.f * s, l), x = in.W - 40.f * s - w, yy = in.H - (act == Action::ToHub ? 96.f : 60.f) * s;
		const bool over = m.in(x - 12.f * s, yy - 6.f * s, w + 24.f * s, 32.f * s), focus = st.focus == i;
		t(x, yy, 18.f, over || focus ? 0xffffff : 0x9fabb9, 1.f, l);
		if (over || focus) dl->AddRectFilled(V(x, yy + 24.f * s), V(x + w, yy + 26.f * s), col(kAgain, a));
		if (over && in.mouseMoved) out.hoverFocus = i;
		if (over && in.click) out.clicked.push_back(act);
	}
}

}  // namespace rl
