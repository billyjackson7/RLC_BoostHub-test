// The editor's desk: everything that is on it, and what can be done there. Knows nothing of BakkesMod: the plugin
// (plugin.h) puts it into Rocket League, tools/montage_desk.cpp beside it (pictures, the test of every button).
#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <filesystem>
#include <functional>
#include <future>
#include <map>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "film.h"
#include "gpu.h"
#include "preset.h"

struct ID3D11Texture2D;
struct ImDrawList;
struct ImFont;

namespace montage {

/** a piece of music while the editor plays (Windows' own player, on a thread of its own) */
class Music {
public:
	~Music();
	void play(const std::string& file, float from, float volume);
	void stop();
	bool silent = false;  // for the test: nothing is heard

private:
	void run();
	std::thread th_;
	std::mutex mx_;
	std::condition_variable cv_;
	std::string file_;
	float from_ = 0, volume_ = 1;
	int order_ = 0;  // 1 play, 2 stop, 3 the end
};

struct ReplayFile {
	std::string file, name, folder;  // name: the player's own, else the one it was saved with, else its file's
	std::string own, info, find;     // the player's own name alone; day, result and arena; all of it to look through
	long long at = 0;
};

std::vector<Thing> thingsOf(const std::string& what, const Look& l, const View* v, float away);

class Desk {
public:
	virtual ~Desk();

protected:
	using Lock = std::lock_guard<std::recursive_mutex>;
	const char* L(const char* de, const char* en) const { return german_ ? de : en; }
	void say(const std::string& s, bool bad = false);  // to the player

	// ---- what only the game can do
	virtual void log(const std::string& s) = 0;
	virtual std::filesystem::path dataDir() = 0;            // data\boosthubmontage
	virtual void ask(std::function<void()> f) = 0;          // from the editor to the game thread
	virtual void skip(float to) = 0;
	virtual void skipToGoal(size_t i) = 0;
	virtual void load(const std::string& file, float from, const std::string& map = "") = 0;
	virtual void leave() = 0;                               // the editor is closed by its own button
	virtual void show(const std::filesystem::path& folder) = 0;  // in Windows' own window
	virtual bool making() const = 0;                        // a world is being made
	virtual bool sees() const = 0;                          // car and ball are found
	/** a font at this size, null while it is not there yet; asked again every picture until it is */
	virtual ImFont* font(const char* name, const wchar_t* file, int px) = 0;

	// ---- the editor: ui.cpp (top, keys, what flies under the mouse), ui_view.cpp, ui_library.cpp, ui_inspector.cpp, ui_timeline.cpp
	void ui();
	void uiKeys();
	void uiTop(float w, float h);
	void uiView(float x, float y, float w, float h);
	void uiStrip(float x, float y, float w, float h, bool slim);  // the whole replay: goals, what is marked, what is used
	void uiLibrary(float x, float y, float w, float h);
	void uiInspector(float x, float y, float w, float h);
	void uiPage(Scene& s);
	void uiTimeline(float x, float y, float w, float h);
	void uiCarry();
	void uiSaid(float x, float y, float w);
	bool number(const char* name, const std::string& path, float lo, float hi, const char* fmt = "%.2f", float ease = 1);
	bool color(const char* name, const std::string& path);
	bool keyDot(const std::string& path);
	bool pick(const char* id, const char* name, int* v, const std::vector<const char*>& all, const std::vector<int>& icons = {});
	bool files(const char* id, const char* name, std::string* v, const std::vector<std::string>& all, const wchar_t* folder);
	void style(const char* id);
	void changed(const char* what = nullptr);  // what: for the hint at "undo"
	void undo(int by);
	void save();
	std::filesystem::path fileFor(const std::string& name) const;
	std::string freeName(const std::string& like) const;  // that no other project has
	std::string savedAs_;                     // the name this project has on the disk, "" none yet
	std::vector<std::string> ownNames_;       // it had since it was opened: free to go back to
	void loadProject(const std::string& file);
	Scene* sel();
	float share();
	void loadFonts();
	void addScene();
	void addLayer(int scene, const Layer& y, float at = -1);  // at: second of the film where it begins
	void addThings(const std::string& what);                  // a kind by its number, or a ready group
	void dropLayer(Scene& s, int i);
	void dropThing(Scene& s, int i);
	void play(bool on);                                       // what the play button does
	void jump(float t);                                       // the film stands at this second
	void step(float by);
	void cutHere();
	void duplicate();
	void erase();                                             // what is chosen: a word, else the scene
	void copyLook();
	void pasteLook();
	void lookForAll();
	void toBeats();
	void fit();
	void openFolder(const wchar_t* which);
	void listFiles();
	// ---- small pictures (small.cpp): what a scene looked like when it was last seen, and every style on the picture there is now
	struct Bit {
		void* tex = nullptr;  // null: none yet
		float u0 = 0, v0 = 0, u1 = 1, v1 = 1;
	};
	/** thread that draws: the picture of the film at this second is ready */
	void remember(ID3D11DeviceContext* ctx, Painter& p, ID3D11ShaderResourceView* from, float t);
	/** one card of the library more, now and then */
	void nextCard(ID3D11DeviceContext* ctx, Painter& p, ID3D11ShaderResourceView* color, ID3D11ShaderResourceView* depth, const View& v);
	Bit bitOf(size_t scene, float replay);
	Bit cardOf(size_t i) const;
	/** kept on the disk, for the next time this project is opened; now and then, from the thread that draws */
	void sweepSmall(ID3D11DeviceContext* ctx, Painter& p);
	void releaseSmall();
	void placeless(ID3D11DeviceContext* ctx, Painter& p);     // no replay yet: the cards are made over a made-up place
	void rename(const std::string& file, const std::string& name);
	void readMusic();
	float beatNow(float t) const;

	std::atomic<bool> inReplay_{false};
	std::recursive_mutex mx_;                 // everything below that two threads use

	// ---- the replay
	std::deque<View> views_;
	std::string file_;                        // of the replay that runs
	float now_ = 0, end_ = 0;                 // seconds of it
	std::vector<float> goals_;                // seconds
	std::vector<std::string> goalBy_, players_;
	std::string nearest_;                     // the player nearest to the ball now
	bool wantPause_ = false;
	bool failed_ = false;                     // the game could not play what it was given
	bool begun_ = false;                      // a project was opened or something was made: the last one is not opened by itself any more
	long long loadAt_ = 0;
	std::vector<rlcc::Preset> presets_;
	std::vector<std::string> presetIds_;

	// ---- the film
	Project film_;
	int scene_ = 0;
	float t_ = 0;                             // seconds of the film
	bool onFilm_ = false;                     // the monitor shows the film (else the plain replay)
	bool playing_ = false;
	bool settled_ = false;                    // the replay stands where the film is
	float in_ = -1, out_ = -1;                // marked in the replay
	Scene draft_;                             // how the plain replay is shown
	struct Making {
		bool on = false, want = false, end = false;
		std::string file, why;
		long long next = 0, all = 0;
		int tail = 0;  // pictures since the end was reached
		long long began = 0;
	} make_;
	Sound sound_;
	std::string soundOf_;
	std::vector<float> beats_, peaks_;        // peaks_: how loud, a hundred a second
	std::atomic<bool> soundBusy_{false};
	std::thread soundThread_;
	Music music_;
	void* monitor_ = nullptr;                 // ID3D11ShaderResourceView of the last picture

	// ---- the editor
	bool german_ = true;
	unsigned accent_ = 0;                     // another accent than gold (config.json, "accent": "#ff6a52"); 0: gold
	float ui_ = 1;
	bool dirty_ = false;
	bool escape_ = false;                     // Escape went down: once a press, said by whoever runs the desk
	std::string what_;                        // of the change that is under way
	int left_ = 1, right_ = 0, layer_ = 0, thing_ = 0, dragScene_ = -1;
	enum Drag { NoDrag, Time, EdgeEnd, EdgeStart, Press, Move, MusicMove, WordMove, WordStart, WordEnd, KeyMove, Panel, OnPicture, OnCorner } drag_ = NoDrag;
	float zoom_ = 60, scroll_ = 0, dragWas_ = 0, dragOff_ = 0, dragKey_ = 0, low_ = 0, snapAt_ = -1;
	bool snap_ = true, wordPicked_ = false;
	int menuScene_ = -1;
	float menuKey_ = -1;
	Project dragFrom_;                        // as it was before the drag: Escape puts it back
	Scene shown_;                             // the chosen scene as it is at this moment, once a picture
	struct Carry {                            // what flies under the mouse, out of the library
		enum What { Nothing, Replay, Style, Word, Image, Piece, Change, Song } what = Nothing;
		std::string id, name;
		bool over = false;                    // something would take it here
	} carry_;
	void take(Carry::What what, const std::string& id, const std::string& name);  // behind an item: dragged away?
	bool given(float x0, float y0, float x1, float y1, std::initializer_list<Carry::What> kinds);  // dropped here now
	std::string addFrom_;                     // a replay that was dropped on the film: its scene comes when it has loaded
	std::string hearing_;                     // a song that is played to try it
	int looks_ = -1;                          // the scene whose look was copied, -1: none yet
	struct Small {
		std::string replay, map;
		float at = 0;
		unsigned look = 0;
		int cell = 0;
		long long used = 0;
	};
	std::vector<Small> small_;
	std::vector<unsigned> looks1_;             // of every scene, reckoned anew when the film was changed
	struct Near {
		float at;
		unsigned look;
		int i;
	};
	std::vector<std::vector<Near>> near_;     // for every scene the small pictures it may show
	size_t nearSmall_ = 0, nearPast_ = 9999;
	bool nearOld_ = true;
	struct Cards {
		std::string of;                       // the replay they were made from, "" the made-up place
		std::vector<bool> done;
		int next = 0, wait = 0;
		bool german = true;
		int live = -1;                        // the one under the mouse: it moves
		int moved = -1;                       // the one that moved: it still has to get its resting picture back
	} cards_;
	const Painter* painter_ = nullptr;
	ID3D11ShaderResourceView *placeColor_ = nullptr, *placeDepth_ = nullptr;
	View placeView_;
	struct Place {
		View v;
		std::vector<uint32_t> px;
		std::vector<float> depth;
	};
	struct Kept {                             // a sheet on its way to the disk or from there
		std::vector<unsigned char> px;
		std::vector<Small> what;
		int w = 0, h = 0;
		bool tall = true;
	};
	std::future<void> writing_;
	std::future<Kept> reading_;
	ID3D11Texture2D* leaving_ = nullptr;
	std::vector<Small> leavingWhat_;
	std::string leavingOf_;
	bool leavingTall_ = true;
	int leavingAge_ = 0;
	long long smallAt_ = 0, smallSaved_ = 0, savedAt_ = 0;
	bool smallNew_ = false, smallTall_ = true;
	std::string smallOf_;                     // the project they belong to
	bool smallLoad_ = false;                  // another project was opened
	std::future<Place> placing_;
	std::vector<ReplayFile> replays_;
	// the folders are gone through beside the game: with many replays that takes a while
	struct Listed {
		std::vector<ReplayFile> replays;
		std::vector<std::string> pictures, songs, projects;
	};
	std::future<Listed> listing_;
	std::shared_ptr<std::map<std::string, std::pair<long long, ReplayFile>>> heads_;  // what a replay says of itself, read once
	std::string renaming_;                    // the replay whose name is being typed
	char newName_[120] = {};
	int nameFocus_ = 0;
	std::vector<std::string> pictures_, songs_, projects_;
	long long listAt_ = 0, saidAt_ = 0;
	std::string said_, home_;
	bool saidBad_ = false;
	std::vector<Project> past_;
	std::vector<std::string> pastWhat_;
	size_t pastAt_ = 0;
	char search_[64] = {};
};

}  // namespace montage
