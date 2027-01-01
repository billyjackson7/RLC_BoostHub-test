// What BoostHub writes for the editor (orders in do.txt, the key for clips in config.json), looked at beside the game.
// Before, the game's own thread opened a file five times a second for as long as Rocket League ran, whether anybody used
// the editor or not: a virus scanner looks at every opening, and each time the picture waits for it. It also asked Windows
// for the key in every picture, and Windows can let whoever asks wait. Now the game's thread looks at two numbers per
// picture and never waits.
// And how long our own part of a picture takes (OwnTime): the log says it, so that a stutter can be told from ours.
#pragma once

#include <atomic>
#include <filesystem>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "json.h"

namespace montage {

class Watch {
public:
	struct News {
		bool config = false;  // `settings` is new
		rlcc::Json settings;
		std::vector<std::string> orders;
	};
	~Watch() { stop(); }
	void start(const std::filesystem::path& folder);
	/** the thread is gone when this comes back: the file of this plugin can be taken away */
	void stop();
	/** the game's thread. False: nothing new (or just being written, then the next picture has it). Never waits */
	bool take(News* out);
	/** the key of Windows (VK_...) that is listened for; 0: none */
	void key(int vk) { vk_ = vk; }
	/** it is down, and the game is in front. Any thread, never waits */
	bool down() const { return down_; }
	/** a line for log.txt, written beside the game */
	void note(const std::string& line);

private:
	void run();
	void keys();
	void orders();
	void config();
	std::filesystem::path folder_;
	std::thread th_;
	void* end_ = nullptr;  // an event of Windows
	std::atomic<bool> fresh_{false}, down_{false};
	std::atomic<int> vk_{0};
	std::mutex mx_;
	News news_;                       // under mx_
	std::vector<std::string> notes_;  // under mx_
	std::string was_;
	bool read_ = false;
};

/** How long our own work takes in a picture. Pure: times come from outside. One thread only */
class OwnTime {
public:
	static constexpr double kSlow = 2;          // ms: from here on a picture feels it
	static constexpr long long kEvery = 60000;  // ms: at most one line in this time
	/** one piece of work: which, how long it took */
	void add(const char* what, double ms) {
		now_ += ms;
		if (ms > most_) most_ = ms, part_ = what;
	}
	/** the picture is over. A line for the log, or "": once after the first minute (so one sees that it is measured), and
	 *  from then on only when a picture was slow */
	std::string picture(long long ms);

private:
	double now_ = 0, most_ = 0, all_ = 0, worst_ = 0;
	const char *part_ = "", *worstPart_ = "";
	long long from_ = -1;
	int pictures_ = 0, slow_ = 0;
	bool said_ = false;
};

}  // namespace montage
