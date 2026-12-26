// The panels of the hub's plugins in the game (panels.h): in free play, training and the hub's matches, at the spots
// the plugins chose; never in any other online match. In the menu inside Rocket League the hub is over everything, so
// nothing of this is drawn there (editor.cpp). Our window is opened for them like for the stream overlay (no input
// taken).
#include "imgui.h"

#include "plugin.h"
#include "notice_ui.h"
#include "panels.h"
#include "panels_draw.h"
#include "util.h"

#include "bakkesmod/wrappers/includes.h"


namespace rlcc {

using Lock = std::lock_guard<std::recursive_mutex>;

namespace {
constexpr int64_t kStaleMs = 20000;        // no "panels" command for this long (the hub was closed): away
constexpr int64_t kReopenEveryMs = 1500;   // our window closed (Esc, BakkesMod): opened again
constexpr int kMaxOpens = 6;               // ... but not over and over (something keeps closing it)
}  // namespace

void RLCareerCore::handlePanels(const Json& c) {
	panels::Set s;
	std::string why;
	if (!panels::parse(c, &s, &why)) {
		logLine("panels: " + why);
		return;
	}
	Lock lk(mx_);
	// said again every few seconds: only what changed goes to the log
	if (!why.empty() && s.list.size() != panels_.list.size()) logLine("panels: " + why);
	if (s.list.size() != panels_.list.size()) logLine("panels: " + std::to_string(s.list.size()) + " of the hub's plugins");
	if (s.feed != panels_.feed) logLine(std::string("panels: the match's moments go to the hub's plugins: ") + (s.feed ? "yes" : "no"));
	panels_ = std::move(s);
	panelsAt_ = nowMs();
}

void RLCareerCore::panelsTick(int64_t now) {
	const bool match = menuHere();
	const bool practice = where_ == Where::Freeplay || where_ == Where::Training;
	bool wantWindow = false, show = false;
	{
		Lock lk(mx_);
		if ((!panels_.list.empty() || panels_.feed) && now - panelsAt_ > kStaleMs) {
			logLine("panels: no word from the hub for a while, they go");
			panels_ = panels::Set{};
		}
		if (panels_.list.empty() && !panelsShow_) return;
		panelsMatch_ = match;
		panelsPractice_ = practice;
		for (const panels::Panel& p : panels_.list) show = show || panels::shows(p, match, practice);
		panelsShow_ = show;
		if (!show) panelsOpens_ = 0;
		wantWindow = show && !ed_.menuOpen && panelsOpens_ < kMaxOpens && now - panelsOpenAsked_ > kReopenEveryMs;
		if (wantWindow) {
			panelsOpenAsked_ = now;
			panelsOpens_++;
		}
	}
	if (wantWindow) showNoticeWindow();
	else if (!show) closeNoticeWindowIfDone();
}

// ------------------------------------------------------------------ the drawing (render thread, under mx_)

void RLCareerCore::renderPanels() {
	if (!panelsShow_ || panels_.list.empty()) return;
	ImGuiIO& io = ImGui::GetIO();
	if (io.DisplaySize.x <= 0.f || io.DisplaySize.y <= 0.f) return;
	const ui::NoticeStyle st = noticeStyle();
	// where the match notices stand the board (or a panel) is already, and they go on after the panels
	float used[notices::kPositions] = {};
	used[static_cast<int>(noticePos_)] = noticeStacked_;
	panels::draw(ImGui::GetForegroundDrawList(), st, panels_, panelsMatch_, panelsPractice_, io.DisplaySize.x, io.DisplaySize.y, used);
	noticeStacked_ = used[static_cast<int>(noticePos_)];
}

}  // namespace rlcc
