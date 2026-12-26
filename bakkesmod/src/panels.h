// Panels of the hub's plugins (ctx.rl in the plugin SDK): a small box with a title and a few lines (a text, a value, a
// bar) at one of eight spots of the screen, in free play, training and the hub's matches. The core sends all of them
// in one "panels" command whenever something changes, and again every few seconds. The same command says whether a
// plugin listens to the match's moments ("feed"): then they go to the hub as "match-event" (caster_game.cpp), also
// with the casters off.
//
// Pure logic here (the command, the limits, where a panel stands), so the self test can check it; the drawing is
// panels_game.cpp.
#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "json.h"
#include "notices.h"

namespace rlcc {
namespace panels {

struct Line {
	std::string text, value;
	uint32_t color = 0;    // 0: none given
	float scale = 1.f;     // "small" 0.8, "medium" 1, "large" 1.5
	float bar = -1.f;      // 0 .. 1, or none
};

struct Panel {
	std::string id;
	std::string title;
	uint32_t color = 0;    // the title and the bars; 0: ours
	notices::Pos pos = notices::Pos::TopRight;
	int dx = 0, dy = 0;    // moved from that spot, in percent of the screen (-50 .. 50)
	float scale = 1.f;     // "small" 0.85, "medium" 1, "large" 1.2
	bool matches = false;  // only in matches (else in free play and training too)
	bool box = true;       // the dark box behind it
	std::vector<Line> lines;
	bool empty() const { return title.empty() && lines.empty(); }
};

struct Set {
	std::vector<Panel> list;
	bool feed = false;
};

constexpr size_t kMaxPanels = 12;
constexpr size_t kMaxLines = 12;

/** reads a "panels" command; what it does not know falls back to the defaults, an empty panel is left out. false (and
 *  `why`) when it is no object */
bool parse(const Json& cmd, Set* out, std::string* why);

/** does the panel show here? `match`: a match of the hub's; `practice`: free play or training */
bool shows(const Panel& p, bool match, bool practice);

/** where a panel of w x h goes on a screen of sw x sh. `used`: the height already taken at each of the eight spots this
 *  frame; a panel that was moved from its spot stands alone, the others stack. Never off the screen */
notices::Spot place(const Panel& p, float sw, float sh, float w, float h, float used[notices::kPositions]);

}  // namespace panels
}  // namespace rlcc
