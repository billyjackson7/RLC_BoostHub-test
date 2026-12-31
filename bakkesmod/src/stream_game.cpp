// The stream overlay in the game (stream.h): while the user streams in the Social Hub, a red LIVE badge, the
// viewers and the chat show at the spot the user chose (the hub's settings under Socials), in freeplay, training
// and the hub's matches (or only in matches). A friend in a co-op match streams too: their game calls that match online,
// but it is the hub's (coopGuestServer_), so their chat shows there as well; in any other online match never. In the
// hub's match the score goes back to the core as "stream-score" whenever it changes, so the chat reacts while it happens.
//
// Drawn like the match notices: text with a soft shadow, the chat on a faint dark panel so it stays readable on a
// bright pitch. Our window is opened for it like for the scoreboard (no input taken).
#include "imgui.h"

#include "plugin.h"
#include "notice_ui.h"
#include "stream.h"
#include "ui_kit.h"
#include "util.h"

#include "bakkesmod/wrappers/includes.h"
#include "bakkesmod/wrappers/ImageWrapper.h"

#include <algorithm>
#include <cfloat>
#include <cmath>
#include <filesystem>

namespace rlcc {

using Lock = std::lock_guard<std::recursive_mutex>;

namespace {
constexpr int64_t kStaleMs = 20000;        // no "stream" command for this long (the hub was closed): hidden
constexpr int64_t kReopenEveryMs = 1500;   // our window closed (Esc, BakkesMod): opened again
constexpr int kMaxOpens = 6;               // ... but not over and over (something keeps closing it)

/** text with a drop shadow and a faint rim, wrapped at `wrap` pixels (0: one line) */
void shadowText(ImDrawList* dl, ImFont* f, float px, ImVec2 p, ImU32 col, const std::string& t, float wrap, float alpha, float o) {
	if (!f || t.empty() || alpha <= 0.f) return;
	const char* b = t.c_str();
	const char* e = b + t.size();
	dl->AddText(f, px, ImVec2(p.x + o * 0.5f, p.y + o * 1.5f), ui::rgb(0x000000, 0.55f * alpha), b, e, wrap);
	dl->AddText(f, px, ImVec2(p.x - o * 0.5f, p.y), ui::rgb(0x000000, 0.25f * alpha), b, e, wrap);
	dl->AddText(f, px, p, ui::fade(col, alpha), b, e, wrap);
}

uint32_t kindColor(const std::string& kind) {
	if (kind == "follow" || kind == "sub" || kind == "bits" || kind == "hype") return 0xB18CFFu;
	if (kind == "ask" || kind == "poll" || kind == "bet" || kind == "event" || kind == "combo") return 0xFFD88Au;
	if (kind == "raid") return 0xFFB35Cu;
	if (kind == "live" || kind == "end") return 0xFF7A7Au;
	return 0xC8CCD4u;
}
}  // namespace

void RLCareerCore::handleStream(const Json& c) {
	stream::Profile p;
	std::string why;
	if (!stream::parse(c, &p, &why)) {
		logLine("stream: " + why);
		return;
	}
	if (!why.empty()) logLine("stream: " + why);
	const int64_t now = nowMs();
	Lock lk(mx_);
	const bool was = stream_.on;
	const bool moved = was && p.on && (p.pos != stream_.pos || p.dx != stream_.dx || p.dy != stream_.dy);
	if (!p.on) {
		stream_ = stream::Profile{};
		streamSeen_.clear();
		streamShow_ = false;
		if (was) logLine("stream: ended, the overlay is gone");
		return;
	}
	// a line seen before keeps its age; one the core no longer sends is forgotten
	std::map<int, int64_t> seen;
	for (const stream::Line& l : p.lines) {
		auto it = streamSeen_.find(l.id);
		seen[l.id] = it != streamSeen_.end() ? it->second : now;
	}
	streamSeen_.swap(seen);
	stream_ = p;
	streamAt_ = now;
	const std::string spot = std::string(notices::name(p.pos)) + (p.dx || p.dy ? " (" + std::to_string(p.dx) + ", " + std::to_string(p.dy) + ")" : "");
	if (!was)  // pictures that were not there the last time may be there now
		for (auto it = streamPics_.begin(); it != streamPics_.end();) it = it->second ? std::next(it) : streamPics_.erase(it);
	if (!was) logLine("stream: live \"" + p.title + "\", the overlay shows at " + spot);
	else if (moved) logLine("stream: the overlay moves to " + spot);
}

void RLCareerCore::streamTick() {
	const int64_t now = nowMs();
	bool on, show = false;
	stream::Where wh;
	{
		Lock lk(mx_);
		if (stream_.on && now - streamAt_ > kStaleMs) {
			logLine("stream: no word from the hub for a while, the overlay hides");
			stream_ = stream::Profile{};
			streamSeen_.clear();
		}
		on = stream_.on;
		wh = stream_.where;
	}
	if (on) show = stream::shows(wh, menuHere(), where_ == Where::Freeplay || where_ == Where::Training);

	// the score of the hub's match, back to the core on every change (online only in the co-op match we joined)
	ServerWrapper sw = on ? menuServer() : ServerWrapper(0);
	if (sw.IsNull()) {
		streamMatch_ = 0;
	} else {
		CarWrapper car = gameWrapper->GetLocalCar();
		if (!car.IsNull()) {
			const int t = car.GetTeamNum2();
			if (t == 0 || t == 1) streamTeam_ = t;
		}
		int score[2] = {0, 0};
		if (streamTeam_ >= 0 && readScores(sw, score)) {
			stream::Score s;
			s.my = score[streamTeam_];
			s.their = score[1 - streamTeam_];
			s.ot = sw.GetbOverTime() != 0;
			s.ended = sw.GetbMatchEnded() != 0;
			s.guest = where_ == Where::Online;
			const uintptr_t addr = static_cast<uintptr_t>(sw.memory_address);
			const bool start = addr != streamMatch_;
			if (start || s != streamScore_) {
				// a match joined at its end (a replay of the result screen) is no new game for the chat
				if (!(start && s.ended)) box_.sendEvent("stream-score", stream::scoreEvent(s, start));
				streamMatch_ = addr;
				streamScore_ = s;
			}
		}
	}

	bool wantWindow = false;
	{
		Lock lk(mx_);
		streamShow_ = show;
		if (!show) streamOpens_ = 0;
		wantWindow = show && !ed_.menuOpen && streamOpens_ < kMaxOpens && now - streamOpenAsked_ > kReopenEveryMs;
		if (wantWindow) {
			streamOpenAsked_ = now;
			streamOpens_++;
		}
	}
	if (wantWindow) showNoticeWindow();
	else if (!show) closeNoticeWindowIfDone();
}

// ------------------------------------------------------------------ the overlay (render thread, under mx_)

void* RLCareerCore::streamPic(const std::string& name) {
	auto it = streamPics_.find(name);
	if (it == streamPics_.end()) {
		// (the name has letters, digits, "_" and "-" only: stream::pieces)
		const std::filesystem::path p = box_.dir() / L"chat" / fromUtf8(name + ".png");
		std::error_code ec;
		it = streamPics_.emplace(name, std::filesystem::exists(p, ec) ? std::make_shared<ImageWrapper>(p, false, true) : nullptr).first;
	}
	return it->second ? it->second->GetImGuiTex() : nullptr;
}

void RLCareerCore::renderStream() {
	if (!stream_.on || !streamShow_) return;
	ImGuiIO& io = ImGui::GetIO();
	if (io.DisplaySize.x <= 0.f || io.DisplaySize.y <= 0.f) return;
	const ui::NoticeStyle st = noticeStyle();
	const float k = stream_.scale;
	const float s = st.s * k;
	const float o = std::max(1.f, std::round(s));
	ImFont* fBadge = st.title;
	const float pxBadge = std::round(st.titlePx * k * 1.1f);
	ImFont* fChat = st.sub;
	const float pxChat = std::round(st.subPx * k * 0.9f);
	if (!fBadge || !fChat) return;
	const float wrap = std::round(430.f * s);
	const float pad = std::round(10.f * s);
	const float rowGap = std::round(5.f * s);
	const int64_t now = nowMs();

	// the badge row: [● LIVE]  1'234 Zuschauer
	const std::string live = "LIVE";
	const ImVec2 liveSize = fBadge->CalcTextSizeA(pxBadge, FLT_MAX, 0.f, live.c_str());
	const float dotR = std::round(4.f * s);
	const float badgeW = std::round(liveSize.x + dotR * 2.f + 22.f * s);
	const float badgeH = std::round(liveSize.y + 8.f * s);
	std::string viewers;
	if (stream_.showViewers) viewers = stream::viewersText(stream_.viewers, lang_de()) + (lang_de() ? " Zuschauer" : " viewers");
	const ImVec2 viewSize = viewers.empty() ? ImVec2(0.f, 0.f) : fChat->CalcTextSizeA(pxChat, FLT_MAX, 0.f, viewers.c_str());
	const float rowW = badgeW + (viewers.empty() ? 0.f : std::round(10.f * s) + viewSize.x);
	float total = badgeH;
	std::string title;
	ImVec2 titleSize(0.f, 0.f);
	if (stream_.showTitle && !stream_.title.empty()) {
		title = stream_.title;
		titleSize = fChat->CalcTextSizeA(pxChat, FLT_MAX, wrap, title.c_str());
		total += rowGap + titleSize.y;
	}

	// the chat: the newest lines still alive, oldest at the top
	struct Row {
		std::string name;
		std::vector<stream::Piece> pieces;
		std::vector<stream::Spot> spots;
		std::vector<float> widths;
		uint32_t col;
		float alpha;
		ImVec2 size;
	};
	const float rowH = std::round(fChat->CalcTextSizeA(pxChat, FLT_MAX, 0.f, "Ag").y);
	const float space = std::round(fChat->CalcTextSizeA(pxChat, FLT_MAX, 0.f, " ").x);
	const float picH = std::round(rowH * 1.18f);  // a little taller than the letters, as chats have them
	std::vector<Row> rows;
	if (stream_.showChat) {
		for (auto it = stream_.lines.rbegin(); it != stream_.lines.rend() && static_cast<int>(rows.size()) < stream_.maxLines; ++it) {
			auto seen = streamSeen_.find(it->id);
			const float a = stream::lineAlpha(seen != streamSeen_.end() ? now - seen->second : 0, stream_.lineSeconds);
			if (a <= 0.f) continue;
			Row r;
			r.name = it->name;
			r.pieces = stream::pieces(it->text);
			for (const stream::Piece& p : r.pieces) {
				if (p.pic) {
					float wide = picH;
					auto pic = streamPic(p.text) ? streamPics_.find(p.text) : streamPics_.end();
					if (pic != streamPics_.end() && pic->second) {
						const Vector2 sz = pic->second->GetSize();
						if (sz.X > 0 && sz.Y > 0) wide = std::round(std::min(4.f, static_cast<float>(sz.X) / sz.Y) * picH);
					}
					r.widths.push_back(wide);
				} else r.widths.push_back(fChat->CalcTextSizeA(pxChat, FLT_MAX, 0.f, p.text.c_str()).x);
			}
			const float nameW = r.name.empty() ? 0.f : fChat->CalcTextSizeA(pxChat, FLT_MAX, 0.f, (r.name + ": ").c_str()).x;
			r.col = it->name.empty() ? kindColor(it->kind) : stream::nameColor(it->name);
			r.alpha = a;
			r.spots = stream::layout(r.widths, nameW, wrap, space, rowH, &r.size.x, &r.size.y);
			rows.push_back(r);
		}
		std::reverse(rows.begin(), rows.end());
	}
	float chatW = 0.f, chatH = 0.f;
	for (const Row& r : rows) {
		chatW = std::max(chatW, r.size.x);
		chatH += r.size.y + rowGap;
	}
	if (!rows.empty()) total += rowGap * 2.f + chatH - rowGap + pad * 2.f;
	const float width = std::ceil(std::max(rowW, rows.empty() ? 0.f : chatW + pad * 2.f));

	const notices::Spot at = stream::place(stream_, io.DisplaySize.x, io.DisplaySize.y, width, total);
	const int align = notices::align(stream_.pos);
	auto xFor = [&](float w) { return align < 0 ? at.x : align > 0 ? at.x + width - w : at.x + std::round((width - w) * 0.5f); };
	ImDrawList* dl = ImGui::GetForegroundDrawList();
	float y = at.y;

	// the badge: red, a white dot that pulses
	{
		const float x = xFor(rowW);
		dl->AddRectFilled(ImVec2(x + o * 0.5f, y + o * 1.5f), ImVec2(x + badgeW + o * 0.5f, y + badgeH + o * 1.5f), ui::rgb(0x000000, 0.45f), 4.f * s);
		dl->AddRectFilled(ImVec2(x, y), ImVec2(x + badgeW, y + badgeH), ui::rgb(0xE5484D), 4.f * s);
		const float pulse = 0.55f + 0.45f * std::cos(static_cast<float>(now % 1400) / 1400.f * 6.2832f);
		dl->AddCircleFilled(ImVec2(x + std::round(9.f * s) + dotR, y + badgeH * 0.5f), dotR, ui::rgb(0xFFFFFF, pulse), 12);
		dl->AddText(fBadge, pxBadge, ImVec2(x + std::round(9.f * s) + dotR * 2.f + std::round(6.f * s), y + std::round((badgeH - liveSize.y) * 0.5f)), ui::rgb(0xFFFFFF), live.c_str());
		dl->AddText(fBadge, pxBadge, ImVec2(x + std::round(9.f * s) + dotR * 2.f + std::round(6.f * s) + o * 0.6f, y + std::round((badgeH - liveSize.y) * 0.5f)), ui::rgb(0xFFFFFF), live.c_str());
		if (!viewers.empty())
			shadowText(dl, fChat, pxChat, ImVec2(x + badgeW + std::round(10.f * s), y + std::round((badgeH - viewSize.y) * 0.5f)), ui::rgb(0xFFFFFF), viewers, 0.f, 1.f, o);
		y += badgeH;
	}
	if (!title.empty()) {
		y += rowGap;
		shadowText(dl, fChat, pxChat, ImVec2(xFor(titleSize.x), y), ui::rgb(0xE6E8EE), title, wrap, 0.9f, o);
		y += titleSize.y;
	}
	if (!rows.empty()) {
		y += rowGap * 2.f;
		const float px0 = xFor(chatW + pad * 2.f);
		dl->AddRectFilled(ImVec2(px0, y), ImVec2(px0 + chatW + pad * 2.f, y + chatH - rowGap + pad * 2.f), ui::rgb(0x0B0D12, 0.42f), 8.f * s);
		float ly = y + pad;
		for (const Row& r : rows) {
			const ImVec2 p(px0 + pad, ly);
			if (!r.name.empty()) {
				shadowText(dl, fChat, pxChat, p, ui::rgb(r.col), r.name + ":", 0.f, r.alpha, o);
				dl->AddText(fChat, pxChat, ImVec2(p.x + o * 0.6f, p.y), ui::rgb(r.col, r.alpha), r.name.c_str());
			}
			const ImU32 ink = r.name.empty() ? ui::rgb(r.col) : ui::rgb(0xF2F3F6);
			for (size_t i = 0; i < r.pieces.size(); i++) {
				const ImVec2 at2(p.x + r.spots[i].x, p.y + r.spots[i].y);
				void* tex = r.pieces[i].pic ? streamPic(r.pieces[i].text) : nullptr;
				if (tex) {
					const float up = std::round((picH - rowH) * 0.5f);
					dl->AddImage(tex, ImVec2(at2.x, at2.y - up), ImVec2(at2.x + r.widths[i], at2.y - up + picH), ImVec2(0, 0), ImVec2(1, 1), ui::rgb(0xFFFFFF, r.alpha));
				} else if (!r.pieces[i].pic) shadowText(dl, fChat, pxChat, at2, ink, r.pieces[i].text, 0.f, r.alpha, o);
			}
			ly += r.size.y + rowGap;
		}
	}
}

}  // namespace rlcc
