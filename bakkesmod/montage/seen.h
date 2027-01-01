// Where every button, field and clip of the editor was drawn last: the test beside the game (tools/montage_desk.cpp)
// presses them by their names. In Rocket League nobody asks, and nothing is written down.
#pragma once

#include <map>
#include <string>

#include "imgui.h"

namespace montage {

struct Seen {
	ImVec2 a, b, c, d;  // where it stands, and what of its window is seen
	int frame = 0;
};
inline std::map<std::string, Seen>*& seenAll() {
	static std::map<std::string, Seen>* all = nullptr;
	return all;
}
inline void seen(const std::string& id, ImVec2 a, ImVec2 b) {
	if (auto* m = seenAll()) (*m)[id] = {a, b, ImGui::GetWindowDrawList()->GetClipRectMin(), ImGui::GetWindowDrawList()->GetClipRectMax(), ImGui::GetFrameCount()};
}

}  // namespace montage
