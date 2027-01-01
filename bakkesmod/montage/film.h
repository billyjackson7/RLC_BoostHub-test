// The finished film: pictures from the graphics card and a piece of music into an mp4, with what Windows brings along
// (Media Foundation: H.264 on the graphics card where it can). And the beats of a piece of music.
#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

struct ID3D11DeviceContext;
struct ID3D11Texture2D;

namespace montage {

struct Sound {
	int rate = 48000;
	std::vector<short> pcm;  // two channels
	bool ok() const { return !pcm.empty(); }
	float seconds() const { return float(pcm.size() / 2) / float(rate); }
};
/** any sound file Windows can read; `most` seconds of it at the most */
Sound loadSound(const std::string& file, float most, std::string* why);
/** the moments (seconds) where the music hits */
std::vector<float> beatsOf(const Sound& s);

class Film {
public:
	~Film() { cancel(); }
	/** the sound starts at soundFrom seconds of its file and is as long as the film */
	bool start(const std::string& file, int w, int h, int fps, Sound sound, float soundFrom, float volume, std::string* why);
	bool running() const { return run_; }
	/** thread that draws: this picture stands for so many pictures of the film */
	void frame(ID3D11DeviceContext* ctx, ID3D11Texture2D* picture, int times);
	/** all pictures are in: waits until the file is finished; "" or what went wrong */
	std::string finish(ID3D11DeviceContext* ctx);
	void cancel();
	long long frames() const { return given_; }

private:
	struct One {
		std::vector<unsigned char> px;
		int times = 1;
	};
	void collect(ID3D11DeviceContext* ctx, bool wait);
	void work();
	int w_ = 0, h_ = 0, fps_ = 60;
	std::string file_, why_;
	void* writer_ = nullptr;
	unsigned long video_ = 0, audio_ = 0;
	bool hasAudio_ = false;
	Sound sound_;
	float soundFrom_ = 0, volume_ = 1;
	struct Back {
		ID3D11Texture2D* t = nullptr;
		int times = 0;
	};
	std::vector<Back> back_;
	std::deque<int> asked_;
	std::thread th_;
	std::mutex mx_;
	std::condition_variable cv_;
	std::deque<One> in_;
	std::vector<std::vector<unsigned char>> spare_;
	std::atomic<bool> run_{false}, end_{false}, stop_{false};
	std::atomic<long long> given_{0};
	long long written_ = 0;
};

}  // namespace montage
