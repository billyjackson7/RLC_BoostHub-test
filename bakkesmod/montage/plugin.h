// The montage editor inside Rocket League: a BakkesMod plugin of its own (BoostHubMontage.dll). It plays replays, changes
// what they show (gpu.h), and films the result.
//   plugin.cpp  the game: replays, camera, cars     ui.cpp  the editor     gpu.cpp  the picture     film.cpp  the file
#pragma once
#pragma comment(lib, "pluginsdk.lib")

#include <atomic>
#include <deque>
#include <fstream>
#include <functional>
#include <future>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "bakkesmod/plugin/bakkesmodplugin.h"
#include "bakkesmod/plugin/pluginwindow.h"
#include "desk.h"
#include "grab.h"
#include "menukeys.h"
#include "seek.h"
#include "uobj.h"
#include "watch.h"

struct POV;

namespace montage {

class Montage : public BakkesMod::Plugin::BakkesModPlugin, public BakkesMod::Plugin::PluginWindow, public Desk {
public:
	void onLoad() override;
	void onUnload() override;
	void Render() override;
	std::string GetMenuName() override { return "boosthubmontage"; }
	std::string GetMenuTitle() override { return "BoostHub Montage"; }
	void SetImGuiContext(uintptr_t ctx) override;
	bool ShouldBlockInput() override;
	// (without this the game keeps the mouse in the middle of the screen)
	// (BakkesMod asks this in the moment it finds Escape down, to close the window then: we say no and take the key,
	// src/menukeys.h. Escape is for a menu, a drag, a text that is being written; the editor has its own button to close)
	bool IsActiveOverlay() override { return rlcc::menukeys::overlay(false, open_, open_ && keepsEscape()); }
	void OnOpen() override;
	void OnClose() override;

private:
	// ---- game thread (plugin.cpp)
	void commands();
	void news();                              // what BoostHub asks for, by a file (watch.h)
	void tick();
	void always(OwnTime& own);                // its part that runs with the editor closed too
	void whileOpen();
	void cost();
	Watch hub_;
	OwnTime own_[2];                          // the game's thread: editor closed, editor open
	void follow();                            // the replay goes where the film is
	void afterCamera();                       // the camera's view of this picture is made
	bool cameraCache(POV* pov, bool write);   // the view the renderer draws with
	bool ownCamera(POV* pov, const View& v, float replay);
	void setPause(bool on);
	void setPace(float pace);
	void skip(float to) override;
	void skipToGoal(size_t i) override;
	void load(const std::string& file, float from, const std::string& map = "") override;
	void loadNext(bool in);
	bool seekStep(int frame, float pace);
	Seek seek_;                               // the jump under way (seek.h)
	Stuck stuck_;
	bool wasAway_ = false;                    // since a replay was asked for the game has been in an arena
	long long backAt_ = 0;                    // and is back in its menu since then
	int frame_ = 0;                           // the replay's picture now
	float from_ = 0;                          // where the file that loads should begin
	bool trace_ = false;
	long long traceAt_ = 0;
	struct Next {
		std::string file, map;
		float from = 0;
		bool on = false;
	} next_;                                  // a replay that waits until the last one has loaded
	void gameFace(bool shown);
	void dressCars();
	void clip(float seconds);
	void clipKey();
	void scan();
	void state();
	int scan_ = 0;                            // 1 asked for, 2 under way
	float scanPace_ = 3, scanAt_ = 0;
	std::string scanFile_, stateWas_;
	std::ofstream scanOut_;
	long long stateAt_ = 0;
	int clipKey_ = -1, clipVk_ = 0;
	bool clipDown_ = false;
	float clipSeconds_ = 20;
	void ask(std::function<void()> f) override;
	void log(const std::string& s) override;
	std::filesystem::path dataDir() override;
	void leave() override;
	void show(const std::filesystem::path& folder) override;
	bool making() const override { return paint_.making(); }
	bool sees() const override { return grab_.depth() != nullptr; }
	ImFont* font(const char* name, const wchar_t* file, int px) override;
	std::map<std::string, ImFont*> fonts_;    // null: asked for, not there yet
	std::string clipName_ = "-";              // the key clipKey_ is the number of
	std::string probe(const std::string& what);
	void finishFilm(bool good, void* ctx);
	void startFilm();

	// ---- thread that draws
	void draw(void* ctx);
	void shot(void* ctx);

	std::mutex askMx_;
	std::vector<std::function<void()>> asked_;  // under askMx_
	std::unique_ptr<rlcc::uobj::Reflect> reflect_;
	std::atomic<bool> open_{false};

	// ---- the replay
	uintptr_t camWho_ = 0;
	size_t camOff_ = 0;
	long long camScanAt_ = 0, pauseAt_ = 0, skipAt_ = 0, faceAt_ = 0, freshAt_ = 0;
	std::string map_;                         // the stadium it was asked to run in, "" its own
	std::vector<int> goalFrames_;
	int frames_ = 0, lastFrame_ = -1;
	void reckon();
	std::vector<std::pair<int, float>> known_;  // frame -> second, as seen
	bool paused_ = false;
	float pace_ = 1;
	POV* lastPov_ = nullptr;
	V3 eye_;                                  // the own camera, smoothed
	bool eyeSet_ = false;
	std::string starNow_;                     // the car a scene without a chosen one stays with
	int starScene_ = -1;
	float front_ = 90, frontBefore_ = 90;     // where the camera looked as this scene began
	int frontScene_ = -1;
	long long camMissAt_ = 0;
	float eyeAt_ = 0;
	std::string dressed_;                     // what the cars wear now
	std::map<std::string, std::string> origin_;
	bool faceOff_ = false;
	std::string camState_;

	// ---- the film
	int tries_ = 0, watch_ = 0;
	bool sees_ = false;                       // car and ball are cut out
	Film out_file_;

	// ---- the picture
	Grab grab_;
	Painter paint_;
	std::string shotTo_, drawLog_;
	float clock_ = 0;

	bool guard_ = false;
	bool keepsEscape();                       // Escape is down in ImGui: taken out of it
	rlcc::menukeys::Esc esc_;
	std::atomic<bool> escLate_{false}, escSettle_{false};
};

}  // namespace montage
