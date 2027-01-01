// What the editor is built from: colours, icons, letters, buttons, sliders, lists, menus. Everything is drawn here with
// ImGui's drawing list, nothing looks like ImGui's own. Every part says by its name where it stands (seen.h).
#pragma once

#include <string>
#include <vector>

#include "imgui.h"
#include "model.h"

namespace montage {
namespace kit {

using Im = ImVec2;

// ---- colours: BoostHub's own (core/renderer/theme.js): graphite in few shades, one gold
constexpr ImU32 kBack = IM_COL32(8, 9, 12, 255), kPanel = IM_COL32(19, 21, 26, 255), kDeep = IM_COL32(13, 15, 19, 255), kCtl = IM_COL32(31, 34, 42, 255), kCtlHot = IM_COL32(42, 46, 56, 255), kPop = IM_COL32(28, 31, 38, 255);
constexpr ImU32 kLine = IM_COL32(255, 255, 255, 16), kLine2 = IM_COL32(255, 255, 255, 34);
constexpr ImU32 kText = IM_COL32(240, 241, 244, 255), kDim = IM_COL32(160, 165, 176, 255), kFaint = IM_COL32(108, 113, 124, 255);
// the accent: what is chosen, what was changed, the one big button. Gold like the hub; another one: accent()
inline ImU32 kGold = IM_COL32(229, 180, 83, 255), kGold2 = IM_COL32(244, 207, 122, 255), kInk = IM_COL32(28, 20, 6, 255);
void accent(ImU32 c);
constexpr ImU32 kBad = IM_COL32(232, 102, 95, 255), kGood = IM_COL32(79, 200, 131, 255);
constexpr ImU32 kTeal = IM_COL32(24, 56, 60, 255), kWave = IM_COL32(98, 190, 186, 255), kPlum = IM_COL32(70, 62, 110, 255), kPlumHot = IM_COL32(88, 79, 136, 255);
ImU32 mix(ImU32 a, ImU32 b, float k);
ImU32 fade(ImU32 c, float a);

// ---- measures and letters, set once a picture
struct Face {
	float u = 1;                                                              // 1 at 1080 lines
	ImFont *body = nullptr, *strong = nullptr, *small = nullptr, *title = nullptr;  // 16, 16 semibold, 13.5, 20
};
extern Face face;
inline float u(float v) { return v * face.u; }
/** whole points: letters and lines stay sharp */
inline float px(float v) { return float(int(v * face.u + .5f)); }
inline float px(int v) { return px(float(v)); }
enum class Type { Body, Strong, Small, Title };
ImFont* fontOf(Type t);
float heightOf(Type t);
float widthOf(Type t, const char* s, const char* end = nullptr);
/** one line; longer than `most` it ends in three dots */
void text(ImDrawList* dl, Type t, Im at, ImU32 c, const char* s, float most = 0);
void textMid(ImDrawList* dl, Type t, Im a, Im b, ImU32 c, const char* s);
/** several lines, as an item of the window */
void note(const char* s, ImU32 c = kDim);

// ---- icons, drawn by us: lines on a field of 24 x 24
enum class Icon {
	None, Play, Pause, ToStart, ToEnd, Back, Forward, Undo, Redo, Split, Trash, Copy, LookCopy, LookPaste, LookAll, Magnet, ZoomIn, ZoomOut, Fit, Search, Folder, Plus, Close, Check, Dots, Down, Right, Up, Left, Pen, Replay, Styles, Text, Cube, Trans, Music, World, Car, Ball, Camera, Cut, Sliders, Image,
	Eye, EyeOff, User, Export, Reset, In, Out, Target, Compass, Volume, New, Tall, Wide, Ring, Pillar, Gate, Sphere, Beat, Warn, Clock, Keyboard, Diamond, DiamondFull, Film, Speed, Save, kIcons
};
void icon(ImDrawList* dl, Icon i, Im middle, float size, ImU32 c, float weight = 1.7f);

// ---- feel
/** 0..1, softly: how much something is hovered, chosen */
float soft(ImGuiID id, bool on, float pace = 14);
/** a hint under the mouse after a moment, its key beside it */
void tip(const char* s, const char* key = nullptr);
/** a look until its picture is there: its colours, softly */
void colours(ImDrawList* dl, Im a, Im b, const Look& l, float round);
void shadow(ImDrawList* dl, Im a, Im b, float round, float size = 14);

// ---- parts. `id` is the name for the test and for ImGui; they stand where the cursor is
struct Look1 {
	bool on = false, off = false;  // chosen; cannot be pressed now
	float w = 0, h = 0;
};
bool iconButton(const char* id, Icon i, const char* hint, const char* key = nullptr, Look1 l = {});
enum class Kind { Main, Soft, Ghost, Danger };
bool button(const char* id, const char* label, Icon i = Icon::None, Kind k = Kind::Soft, float w = 0, const char* hint = nullptr, const char* key = nullptr, bool off = false);
/** a few choices side by side */
bool segments(const char* id, int* v, const std::vector<const char*>& all, float w, const std::vector<Icon>& icons = {});
bool toggle(const char* id, const char* label, bool* v);
/** a slim slider; `rest`: where it stands untouched (a small mark), below lo: none */
bool slider(const char* id, float* v, float lo, float hi, float power, float w, float rest = -1e9f);
/** a number that is dragged, or typed after a double click */
bool figure(const char* id, float* v, float lo, float hi, const char* fmt, float w);
/** a list that opens */
bool choice(const char* id, int* v, const std::vector<const char*>& all, float w, const std::vector<Icon>& icons = {});
/** the field of a list that opens, for whoever fills it alone; true: it is open (then endMenu) */
bool field(const char* id, const char* hint, char* text, size_t n, float w, Icon i = Icon::None, int flags = 0);
bool swatch(const char* id, float (&rgb)[3], float w);
/** a heading that folds; true: open */
bool section(const char* id, const char* label, bool open = true);
void line(float gap = 8);
/** a part that scrolls, with a slim bar that lies over its edge: nothing jumps when it comes */
void beginScroll(const char* id, Im at, Im size, float pad);
void endScroll();

// ---- menus (a right click, three dots)
void openMenu(const char* id);
bool beginMenu(const char* id, float w = 0);
bool item(const char* id, const char* label, Icon i = Icon::None, const char* key = nullptr, bool off = false, bool on = false);
void menuLine();
void menuHead(const char* s);
void endMenu();
bool menuOpen();  // any, a list or the colour picker too
void closeMenus();

/** the window's look for what ImGui draws itself: fields, colour picker, scroll bars */
void style();

}  // namespace kit
}  // namespace montage
