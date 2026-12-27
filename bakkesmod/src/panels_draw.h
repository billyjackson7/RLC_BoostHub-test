// Draws the panels of the hub's plugins (panels.h). Apart from the game (panels_game.cpp) so that a picture of them can
// be made without Rocket League (tools/menu_preview.cpp).
#pragma once

#include "imgui.h"

#include "notice_ui.h"
#include "panels.h"

namespace rlcc {
namespace panels {

/** every panel that shows here, on a screen of sw x sh; `used` as for place() */
void draw(ImDrawList* dl, const ui::NoticeStyle& st, const Set& set, bool match, bool practice, float sw, float sh, float used[notices::kPositions]);

}  // namespace panels
}  // namespace rlcc
