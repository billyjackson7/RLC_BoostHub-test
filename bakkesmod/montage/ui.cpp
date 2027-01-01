// The editor inside Rocket League: the library at the left, the picture in the middle, what is chosen at the right, the
// film across the bottom (ui_library.cpp, ui_view.cpp, ui_inspector.cpp, ui_timeline.cpp). Here: where they stand, the
// bar at the top, the keys, what is dragged from one to the other.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>

#include <windows.h>

#include "desk.h"
#include "kit.h"
#include "seen.h"
#include "texts.h"

namespace montage {

namespace fs = std::filesystem;
using namespace kit;

namespace {
long long now() { return static_cast<long long>(GetTickCount64()); }
}  // namespace

void Desk::loadFonts() {
	std::error_code ec;
	static bool copied = false;
	if (!copied) {
		copied = true;
		wchar_t win[MAX_PATH] = {0};
		GetWindowsDirectoryW(win, MAX_PATH);
		for (const wchar_t* f : {L"segoeui.ttf", L"seguisb.ttf"})
			if (!fs::exists(dataDir() / f, ec)) fs::copy_file(fs::path(win) / L"Fonts" / f, dataDir() / f, ec);
	}
	const auto get = [&](const char* name, const wchar_t* file, float size) { return font(name, file, int(std::round(size * ui_))); };
	face.body = get("bhm_body", L"segoeui.ttf", 16.5f), face.strong = get("bhm_strong", L"seguisb.ttf", 16.5f), face.small = get("bhm_small", L"segoeui.ttf", 14), face.title = get("bhm_title", L"seguisb.ttf", 20);
}

void Desk::ui() {
	ImGuiIO& io = ImGui::GetIO();
	const float W = io.DisplaySize.x, H = io.DisplaySize.y;
	ui_ = face.u = std::max(.66f, std::min(H / 1080.f, W / 1500.f));
	accent(accent_ ? accent_ : IM_COL32(229, 180, 83, 255));
	loadFonts();
	listFiles();
	readMusic();
	const ImGuiStyle was = ImGui::GetStyle();
	kit::style();
	ImGui::PushFont(fontOf(Type::Body));
	// (where it began: the very first change can be taken back too)
	if (past_.empty() && !dirty_) past_.assign(1, film_), pastWhat_.assign(1, ""), pastAt_ = 0;
	if (const Scene* s = sel()) shown_ = at(*s, onFilm_ ? share() : 0);
	if (!addFrom_.empty() && plainPath(addFrom_) == plainPath(file_) && end_ > 1) {
		// (a replay that was dropped on the film: the part its clip marks, else its first goal)
		addFrom_.clear();
		if (!(in_ >= 0 && out_ > in_) && !goals_.empty()) in_ = std::max(0.f, goals_[0] - 4), out_ = std::min(end_, goals_[0] + .6f);
		addScene();
	}
	const float gap = px(8), top = px(54), left = px(396), right = px(396);
	if (low_ <= 0) low_ = 336;
	low_ = std::max(250.f, std::min(560.f, low_));
	const float low = std::floor(u(low_)), mid = H - top - low - gap * 2;
	const ImGuiWindowFlags flat = ImGuiWindowFlags_NoTitleBar | ImGuiWindowFlags_NoResize | ImGuiWindowFlags_NoMove | ImGuiWindowFlags_NoCollapse | ImGuiWindowFlags_NoSavedSettings | ImGuiWindowFlags_NoBringToFrontOnFocus | ImGuiWindowFlags_NoScrollbar | ImGuiWindowFlags_NoScrollWithMouse;
	const auto window = [&](const char* id, float x, float y, float w, float h, void (Desk::*f)(float, float, float, float), ImU32 back) {
		ImGui::SetNextWindowPos(Im(x, y)), ImGui::SetNextWindowSize(Im(w, h));
		ImGui::PushStyleColor(ImGuiCol_WindowBg, back);
		ImGui::Begin(id, nullptr, flat);
		ImGui::PopStyleColor();
		(this->*f)(x, y, w, h);
		ImGui::End();
	};
	ImGui::GetBackgroundDrawList()->AddRectFilled(Im(0, 0), Im(W, H), kBack);
	ImGui::PushStyleVar(ImGuiStyleVar_WindowRounding, 0);
	ImGui::SetNextWindowPos(Im(0, 0)), ImGui::SetNextWindowSize(Im(W, top));
	ImGui::PushStyleColor(ImGuiCol_WindowBg, kBack);
	ImGui::Begin("##top", nullptr, flat);
	ImGui::PopStyleColor(), ImGui::PopStyleVar();
	uiTop(W, top);
	ImGui::End();
	window("##left", gap, top, left, mid, &Desk::uiLibrary, kPanel);
	window("##view", gap * 2 + left, top, W - left - right - gap * 4, mid, &Desk::uiView, IM_COL32(14, 16, 20, 255));
	window("##right", W - right - gap, top, right, mid, &Desk::uiInspector, kPanel);
	window("##time", gap, H - low - gap, W - gap * 2, low, &Desk::uiTimeline, kPanel);
	uiKeys();
	uiCarry();
	// ---- a step back for every finished change
	if (dirty_ && !ImGui::IsAnyItemActive() && drag_ == NoDrag) {
		dirty_ = false, begun_ = true;
		tidy(film_);
		past_.resize(past_.empty() ? 0 : pastAt_ + 1), pastWhat_.resize(past_.size());
		past_.push_back(film_), pastWhat_.push_back(what_);
		what_.clear();
		if (past_.size() > 80) past_.erase(past_.begin()), pastWhat_.erase(pastWhat_.begin());
		pastAt_ = past_.size() - 1;
		save();
	}
	ImGui::PopFont();
	io.MouseDrawCursor = true;
	ImGui::GetStyle() = was;
}

// ---------------------------------------------------------------- what the buttons, the keys and the menus do

void Desk::play(bool on) {
	if (!hearing_.empty()) hearing_.clear(), music_.stop();
	if (!onFilm_) return void(wantPause_ = !on);
	if (on && t_ > lengthOf(film_) - .05f) t_ = 0, settled_ = false;
	playing_ = on;
	if (playing_ && !film_.music.empty()) music_.play(film_.music, film_.musicFrom + t_, film_.musicVolume);
	else music_.stop();
}
void Desk::jump(float t) {
	if (film_.scenes.empty()) return;
	t_ = std::max(0.f, std::min(std::max(0.f, lengthOf(film_) - .001f), t)), settled_ = false, playing_ = false, onFilm_ = true, music_.stop();
	scene_ = std::max(0, sceneOf(film_, t_, nullptr));
}
void Desk::step(float by) {
	if (onFilm_) return jump(t_ + by);
	const float to = now_ + by * 3;
	ask([this, to] { skip(to); });
}
void Desk::cutHere() {
	float u = 0;
	const int i = sceneOf(film_, t_, &u);
	if (i < 0) return;
	if (split(film_, i, u)) scene_ = i + 1, t_ += .001f, wordPicked_ = false, changed(L("Szene geteilt", "Scene split"));
	else say(L("Zu nah am Rand: schieb die weisse Linie weiter in die Szene.", "Too close to the edge: move the white line further into the scene."), true);
}
void Desk::duplicate() {
	if (Scene* s = sel()) {
		const Scene c = *s;
		film_.scenes.insert(film_.scenes.begin() + scene_ + 1, c), changed(L("Szene verdoppelt", "Scene duplicated"));
	}
}
void Desk::erase() {
	Scene* s = sel();
	if (!s) return;
	if (wordPicked_ && layer_ < int(s->layers.size())) return dropLayer(*s, layer_);
	film_.scenes.erase(film_.scenes.begin() + scene_);
	if (film_.scenes.empty()) onFilm_ = false, t_ = 0;
	else t_ = std::min(startOf(film_, std::min(scene_, int(film_.scenes.size()) - 1)) + .001f, std::max(0.f, lengthOf(film_) - .001f));
	playing_ = false, music_.stop(), settled_ = false, changed(L("Szene gelöscht", "Scene deleted"));
}
void Desk::copyLook() {
	if (Scene* s = sel()) draft_ = *s, looks_ = scene_, say(L("Look kopiert. Wähle eine andere Szene und füge ihn ein.", "Look copied. Choose another scene and paste it."));
}
void Desk::pasteLook() {
	if (Scene* s = sel()) s->look = draft_.look, s->layers = draft_.layers, s->things = draft_.things, s->tracks = draft_.tracks, changed(L("Look eingefügt", "Look pasted"));
}
void Desk::lookForAll() {
	if (Scene* s = sel())
		for (auto& o : film_.scenes) o.look = s->look, o.things = s->things, changed(L("Look für alle", "Look for all"));
}
void Desk::fit() {
	const float all = lengthOf(film_), w = ImGui::GetIO().DisplaySize.x - u(170);
	if (all > .1f) zoom_ = std::max(8.f, std::min(500.f, w / ui_ / (all * 1.02f))), scroll_ = 0;
}
void Desk::openFolder(const wchar_t* which) {
	show(fs::path(wideOf(home_)) / which), listAt_ = 0;
}

void Desk::uiKeys() {
	ImGuiIO& io = ImGui::GetIO();
	if (make_.on) return;
	const auto key = [](int k, bool again = false) { return ImGui::IsKeyPressed(k, again); };
	if (escape_) {
		escape_ = false;
		// back by one thing: what flies, what is dragged; fields and menus do it themselves
		if (carry_.what) carry_ = Carry{};
		else if (drag_ != NoDrag && drag_ != Time && drag_ != Panel) film_ = dragFrom_, drag_ = NoDrag, dirty_ = false, settled_ = false;
		else if (menuOpen()) closeMenus();
		else if (!io.WantTextInput) wordPicked_ = false;
	}
	if (io.WantTextInput || menuOpen()) return;
	if (key(VK_SPACE)) play(onFilm_ ? !playing_ : wantPause_);
	if (io.KeyCtrl && key('Z')) undo(io.KeyShift ? 1 : -1);
	if (io.KeyCtrl && key('Y')) undo(1);
	if (io.KeyCtrl && key('D')) duplicate();
	if (io.KeyCtrl && io.KeyShift && key('C')) copyLook();
	if (io.KeyCtrl && io.KeyShift && key('V')) pasteLook();
	if (!io.KeyCtrl && onFilm_ && key('S')) cutHere();
	if (!io.KeyCtrl && onFilm_ && key(VK_DELETE)) erase();
	if (!io.KeyCtrl && !onFilm_ && key('I')) in_ = now_;
	if (!io.KeyCtrl && !onFilm_ && key('O')) out_ = now_;
	if (!io.KeyCtrl && !onFilm_ && key(VK_RETURN)) addScene();
	if (key(VK_HOME)) onFilm_ ? jump(0) : ask([this] { skip(0); });
	if (key(VK_END) && onFilm_) jump(lengthOf(film_));
	if (onFilm_ && !film_.scenes.empty() && (key(VK_UP) || key(VK_DOWN))) scene_ = std::max(0, std::min(int(film_.scenes.size()) - 1, scene_ + (key(VK_DOWN) ? 1 : -1))), jump(startOf(film_, scene_) + .001f);
	if (!io.KeyCtrl && (key(VK_OEM_PLUS, true) || key(VK_ADD, true))) zoom_ = std::min(500.f, zoom_ * 1.25f);
	if (!io.KeyCtrl && (key(VK_OEM_MINUS, true) || key(VK_SUBTRACT, true))) zoom_ = std::max(8.f, zoom_ / 1.25f);
	const float by = (io.KeyShift ? 1.f : .1f) * (key(VK_RIGHT, true) ? 1.f : key(VK_LEFT, true) ? -1.f : 0.f);
	if (by != 0) step(by);
}

// ---------------------------------------------------------------- from one place to the other

void Desk::take(Carry::What what, const std::string& id, const std::string& name) {
	if (ImGui::IsItemActive() && !carry_.what && ImGui::IsMouseDragging(0, px(7)) && !make_.on) carry_ = {what, id, name, false};
}
bool Desk::given(float x0, float y0, float x1, float y1, std::initializer_list<Carry::What> kinds) {
	const Im m = ImGui::GetIO().MousePos;
	if (!carry_.what || m.x < x0 || m.y < y0 || m.x >= x1 || m.y >= y1 || std::find(kinds.begin(), kinds.end(), carry_.what) == kinds.end()) return false;
	carry_.over = true;
	return ImGui::IsMouseReleased(0);
}
void Desk::uiCarry() {
	if (!carry_.what) return;
	const Im m = ImGui::GetIO().MousePos;
	ImDrawList* dl = ImGui::GetForegroundDrawList();
	const Icon ic[] = {Icon::None, Icon::Replay, Icon::Styles, Icon::Text, Icon::Image, Icon::Cube, Icon::Trans, Icon::Music};
	const float w = std::min(u(260), widthOf(Type::Strong, carry_.name.c_str()) + px(54)), h = px(36);
	const Im a(std::floor(m.x + px(14)), std::floor(m.y + px(10))), b(a.x + w, a.y + h);
	shadow(dl, a, b, px(8));
	dl->AddRectFilled(a, b, carry_.over ? mix(IM_COL32(44, 48, 58, 250), kGold, .14f) : IM_COL32(44, 48, 58, 250), px(8));
	if (carry_.over) dl->AddRect(a, b, kGold, px(8), ImDrawCornerFlags_All, std::max(1.f, px(1.5f)));
	icon(dl, ic[carry_.what], Im(a.x + px(20), a.y + h * .5f), px(18), carry_.over ? kGold : kDim);
	text(dl, Type::Strong, Im(a.x + px(38), a.y + (h - heightOf(Type::Strong)) * .5f - face.u), kText, carry_.name.c_str(), w - px(48));
	carry_.over = false;
	if (!ImGui::IsMouseDown(0)) carry_ = Carry{};
}

/** what there is to say: in the middle over the picture, for seven seconds */
void Desk::uiSaid(float x, float y, float w) {
	const long long age = now() - saidAt_;
	if (age > 7000 || said_.empty()) return;
	ImDrawList* dl = ImGui::GetForegroundDrawList();
	const float a1 = std::min(1.f, std::min(age / 140.f, (7000 - age) / 300.f)), pad = px(14), most = w - px(60);
	ImFont* f = fontOf(Type::Body);
	const Im t = f->CalcTextSizeA(f->FontSize, FLT_MAX, most - px(44), said_.c_str());
	const float bw = t.x + pad * 2 + px(28), h = t.y + px(18);
	const Im a(std::floor(x + (w - bw) * .5f), std::floor(y + px(54) - (1 - a1) * px(8))), b(a.x + bw, a.y + h);
	shadow(dl, a, b, px(9));
	dl->AddRectFilled(a, b, fade(saidBad_ ? IM_COL32(72, 34, 36, 252) : IM_COL32(40, 44, 53, 252), a1), px(9));
	icon(dl, saidBad_ ? Icon::Warn : Icon::Check, Im(a.x + pad + px(8), a.y + px(9) + f->FontSize * .5f), px(18), fade(saidBad_ ? kBad : kGood, a1), 2);
	dl->AddText(f, f->FontSize, Im(a.x + pad + px(28), a.y + px(9) - face.u), fade(kText, a1), said_.c_str(), nullptr, most - px(44));
}

// ---------------------------------------------------------------- the bar at the top

void Desk::uiTop(float w, float h) {
	ImDrawList* dl = ImGui::GetWindowDrawList();
	const float y = std::floor((h - px(34)) * .5f);
	{  // our sign
		const Im a(px(14), std::floor((h - px(30)) * .5f));
		dl->AddRectFilled(a, Im(a.x + px(30), a.y + px(30)), kGold, px(8));
		icon(dl, Icon::Cut, Im(a.x + px(15), a.y + px(15)), px(20), kInk, 2.1f);
	}
	// ---- the project: its name is a field, it looks like one only under the mouse
	static char name[64] = {};
	static bool typing = false;
	if (!typing) std::snprintf(name, sizeof name, "%s", film_.name.c_str());
	const float nw = std::max(px(90), std::min(u(300), widthOf(Type::Title, name) + px(30)));
	const Im n(px(54), y);
	const bool over = ImGui::IsMouseHoveringRect(n, Im(n.x + nw, n.y + px(34))) && !carry_.what;
	if (over || typing) dl->AddRectFilled(n, Im(n.x + nw, n.y + px(34)), typing ? kDeep : IM_COL32(255, 255, 255, 14), px(8));
	if (typing) dl->AddRect(n, Im(n.x + nw, n.y + px(34)), kGold, px(8));
	ImGui::SetCursorScreenPos(n);
	ImGui::SetNextItemWidth(nw);
	ImGui::PushFont(fontOf(Type::Title));
	ImGui::PushStyleVar(ImGuiStyleVar_FramePadding, Im(px(9), std::floor((px(34) - ImGui::GetFontSize()) * .5f) - 1));
	for (int c : {ImGuiCol_FrameBg, ImGuiCol_FrameBgHovered, ImGuiCol_FrameBgActive}) ImGui::PushStyleColor(c, 0u);
	if (ImGui::InputText("##name", name, sizeof name)) film_.name = name, changed(L("Name", "Name"));
	typing = ImGui::IsItemActive();
	ImGui::PopStyleColor(3), ImGui::PopStyleVar(), ImGui::PopFont();
	seen("top.name", n, Im(n.x + nw, n.y + px(34)));
	if (!typing) tip(L("Name des Projekts", "The project's name"));
	ImGui::SetCursorScreenPos(Im(n.x + nw + px(6), y));
	if (button("top.open", L("Projekte", "Projects"), Icon::Folder, Kind::Ghost)) openMenu("top.projects"), listAt_ = 0;
	const Im under(ImGui::GetItemRectMin().x, ImGui::GetItemRectMax().y + px(4));
	const float after = ImGui::GetItemRectMax().x;
	if (ImGui::IsPopupOpen("top.projects")) ImGui::SetNextWindowPos(under);
	if (beginMenu("top.projects", u(320))) {
		if (item("top.new", L("Neue Montage", "New montage"), Icon::New)) {
			save();
			film_ = Project{}, begun_ = smallLoad_ = true, savedAs_.clear(), ownNames_.clear();
			film_.name = freeName("Montage");
			past_.assign(1, film_), pastWhat_.assign(1, ""), pastAt_ = 0, t_ = 0, onFilm_ = false, playing_ = false, music_.stop(), wordPicked_ = false;
		}
		if (!projects_.empty()) menuLine(), menuHead(L("Öffnen", "Open"));
		for (auto& p : projects_) {
			std::string leaf = p.substr(p.find_last_of("\\/") + 1);
			leaf = leaf.substr(0, leaf.size() - 5);
			if (item(("top.project." + leaf).c_str(), leaf.c_str(), Icon::Film, nullptr, false, leaf == film_.name)) save(), loadProject(p);
		}
		endMenu();
	}
	dl->AddRectFilled(Im(after + px(8), y + px(7)), Im(after + px(8) + std::max(1.f, px(1)), y + px(27)), kLine2);
	ImGui::SetCursorScreenPos(Im(after + px(16), y + px(1)));
	const auto hint = [&](const char* of, size_t i) { return i < pastWhat_.size() && !pastWhat_[i].empty() ? std::string(of) + ": " + pastWhat_[i] : std::string(of); };
	const bool back = pastAt_ > 0, on = pastAt_ + 1 < past_.size();
	if (iconButton("top.undo", Icon::Undo, hint(L("Rückgängig", "Undo"), back ? pastAt_ : 9999).c_str(), L("Strg Z", "Ctrl Z"), {false, !back})) undo(-1);
	ImGui::SameLine(0, px(2));
	if (iconButton("top.redo", Icon::Redo, hint(L("Wiederholen", "Redo"), on ? pastAt_ + 1 : 9999).c_str(), L("Strg Y", "Ctrl Y"), {false, !on})) undo(1);
	if (savedAt_) {
		// (nobody has to save anything: it says so, clearly for a moment, then quietly)
		const float age = float(now() - savedAt_) / 1000, a = age < 1.5f ? 1 : std::max(.55f, 1 - (age - 1.5f));
		const Im p(ImGui::GetItemRectMax().x + px(12), y);
		icon(dl, Icon::Check, Im(p.x + px(8), p.y + px(17)), px(15), fade(age < 1.5f ? kGood : kFaint, a), 2);
		text(dl, Type::Small, Im(p.x + px(21), p.y + (px(34) - heightOf(Type::Small)) * .5f), fade(kFaint, a + .2f > 1 ? 1 : a + .2f), L("Gespeichert", "Saved"));
	}
	// ---- how the film is made
	const float bw = px(178), close = w - px(14) - px(34);
	float x = close - px(10) - bw;
	ImGui::SetCursorScreenPos(Im(x, y));
	if (make_.on) {
		if (button("top.film", L("Abbrechen", "Stop"), Icon::Close, Kind::Danger, bw)) make_.end = true, make_.why = "stopped";
	} else if (button("top.film", L("Film erstellen", "Make the film"), Icon::Export, Kind::Main, bw)) {
		if (film_.scenes.empty()) say(L("Füge zuerst eine Szene hinzu.", "Add a scene first."), true);
		else make_.want = true;
	}
	const float fw = px(18) + px(8) + widthOf(Type::Strong, L("Filme", "Films")) + px(28);
	x -= fw + px(8);
	ImGui::SetCursorScreenPos(Im(x, y));
	if (button("top.films", L("Filme", "Films"), Icon::Folder, Kind::Ghost, 0, L("Ordner mit den fertigen Filmen", "The folder with the finished films"))) openFolder(L"Films");
	const std::string size = std::to_string(film_.tall ? film_.height * 9 / 16 : film_.height) + "p", how = std::string(film_.tall ? "9:16" : "16:9") + "   " + size + "   " + std::to_string(film_.fps) + " fps";
	const float hw = widthOf(Type::Body, how.c_str()) + px(66);
	x -= hw + px(8);
	ImGui::SetCursorScreenPos(Im(x, y));
	{
		const Im a(x, y), b(x + hw, y + px(34));
		if (ImGui::InvisibleButton("top.format", Im(hw, px(34)))) openMenu("top.how");
		seen("top.format", a, b);
		dl->AddRectFilled(a, b, mix(kPanel, kCtlHot, soft(ImGui::GetID("top.format"), ImGui::IsItemHovered())), px(8));
		icon(dl, film_.tall ? Icon::Tall : Icon::Wide, Im(a.x + px(20), a.y + px(17)), px(18), kDim);
		text(dl, Type::Body, Im(a.x + px(36), a.y + (px(34) - heightOf(Type::Body)) * .5f - face.u), kText, how.c_str());
		icon(dl, Icon::Down, Im(b.x - px(15), a.y + px(17)), px(15), kDim, 2);
	}
	if (ImGui::IsPopupOpen("top.how")) ImGui::SetNextWindowPos(Im(x, y + px(38)));
	ImGui::SetNextWindowSize(Im(u(330), 0));
	ImGui::PushStyleVar(ImGuiStyleVar_WindowPadding, Im(px(14), px(12)));
	if (ImGui::BeginPopup("top.how")) {
		const auto head = [&](const char* s) { note(s), ImGui::Dummy(Im(0, px(1))); };
		head(L("Form", "Shape"));
		int shape = film_.tall ? 0 : 1;
		if (segments("how.shape", &shape, {L("Hoch 9:16", "Upright 9:16"), L("Breit 16:9", "Wide 16:9")}, 0, {Icon::Tall, Icon::Wide})) film_.tall = shape == 0, film_.height = film_.tall ? 1920 : 1080, settled_ = false, changed(L("Form", "Shape"));
		ImGui::Dummy(Im(0, px(6)));
		head(L("Grösse", "Size"));
		const int sizes[] = {720, 1080, 1440, 2160}, talls[] = {1280, 1920};
		int at = 0;
		for (int i = 0; i < (film_.tall ? 2 : 4); i++)
			if (film_.height == (film_.tall ? talls[i] : sizes[i])) at = i;
		if (film_.tall ? segments("how.size", &at, {"720p", "1080p"}, 0) : segments("how.size", &at, {"720p", "1080p", "1440p", "2160p"}, 0)) film_.height = film_.tall ? talls[at] : sizes[at], changed(L("Grösse", "Size"));
		ImGui::Dummy(Im(0, px(6)));
		head(L("Bilder in der Sekunde", "Pictures a second"));
		int f = film_.fps <= 30 ? 0 : film_.fps <= 60 ? 1 : 2;
		if (segments("how.fps", &f, {"30", "60", "120"}, 0)) film_.fps = f == 0 ? 30 : f == 1 ? 60 : 120, changed("fps");
		ImGui::Dummy(Im(0, px(2)));
		ImGui::EndPopup();
	}
	ImGui::PopStyleVar();
	ImGui::SetCursorScreenPos(Im(close, y));
	if (iconButton("top.close", Icon::Close, L("Editor schliessen", "Close the editor"), nullptr, {false, false, px(34), px(34)})) leave();
}

}  // namespace montage
