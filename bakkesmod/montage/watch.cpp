#include "watch.h"

#include <cstdio>
#include <fstream>
#include <iterator>

#include <windows.h>

namespace montage {

namespace fs = std::filesystem;
using rlcc::Json;

void Watch::start(const fs::path& folder) {
	stop();
	folder_ = folder, was_.clear(), read_ = false;
	end_ = CreateEventW(nullptr, TRUE, FALSE, nullptr);
	if (end_) th_ = std::thread([this] { run(); });
}

void Watch::stop() {
	// (by an event and not by a lock: at the very end Windows stops threads where they stand, also one that holds a lock)
	if (end_) SetEvent(end_);
	if (th_.joinable()) th_.join();
	if (end_) CloseHandle(end_);
	end_ = nullptr, down_ = false;
}

void Watch::run() {
	// (it has next to nothing to do, and a key should be heard under full load too: no lower priority)
	for (int i = 0;; i++) {
		keys();
		if (WaitForSingleObject(end_, 25) != WAIT_TIMEOUT) return;
		if (i % 8) continue;
		try {
			if (i % 120 == 0) config();
			orders();
		} catch (const std::exception&) {
			// (a file that is just being written: the next look has it)
		}
		std::vector<std::string> notes;
		{
			std::lock_guard<std::mutex> lk(mx_);
			notes.swap(notes_);
		}
		if (!notes.empty()) {
			std::ofstream f(folder_ / "log.txt", std::ios::app);
			for (auto& n : notes) f << GetTickCount64() << " " << n << "\n";
		}
	}
}

/** some 40 times a second: no press of a key is shorter */
void Watch::keys() {
	const int vk = vk_;
	bool down = vk && (GetAsyncKeyState(vk) & 0x8000);
	if (down) {
		DWORD pid = 0;
		if (HWND front = GetForegroundWindow()) GetWindowThreadProcessId(front, &pid);
		down = pid == GetCurrentProcessId();
	}
	down_ = down;
}

void Watch::orders() {
	const fs::path file = folder_ / "do.txt";
	if (GetFileAttributesW(file.c_str()) == INVALID_FILE_ATTRIBUTES) return;
	std::vector<std::string> all;
	{
		std::ifstream f(file);
		if (!f) return;
		for (std::string l; std::getline(f, l);)
			if (l.rfind("montage_", 0) == 0) all.push_back(l);
	}
	// (one that cannot be taken away would be done again and again)
	std::error_code ec;
	if (!fs::remove(file, ec) || all.empty()) return;
	std::lock_guard<std::mutex> lk(mx_);
	news_.orders.insert(news_.orders.end(), all.begin(), all.end());
	fresh_.store(true, std::memory_order_release);
}

void Watch::config() {
	std::ifstream f(folder_ / "config.json", std::ios::binary);
	const std::string text((std::istreambuf_iterator<char>(f)), {});
	if (read_ && text == was_) return;
	const Json j = Json::parse(text);
	// (half written: what was known stays. No file at all: the defaults, once)
	if (!j.isObject() && read_) return;
	was_ = text, read_ = true;
	std::lock_guard<std::mutex> lk(mx_);
	news_.settings = j, news_.config = true;
	fresh_.store(true, std::memory_order_release);
}

bool Watch::take(News* out) {
	if (!fresh_.load(std::memory_order_acquire)) return false;
	std::unique_lock<std::mutex> lk(mx_, std::try_to_lock);
	if (!lk.owns_lock()) return false;
	*out = std::move(news_);
	news_ = News{};
	fresh_.store(false, std::memory_order_release);
	return true;
}

void Watch::note(const std::string& line) {
	std::lock_guard<std::mutex> lk(mx_);
	if (notes_.size() < 50) notes_.push_back(line);
}

std::string OwnTime::picture(long long ms) {
	if (from_ < 0) from_ = ms;
	pictures_++, all_ += now_;
	if (now_ >= kSlow) slow_++;
	if (now_ > worst_) worst_ = now_, worstPart_ = part_;
	now_ = most_ = 0, part_ = "";
	if (ms - from_ < kEvery) return "";
	char b[200];
	std::snprintf(b, sizeof b, "%s: %.3f ms a picture, longest %.1f ms (%s), %d of %d pictures over %.0f ms", slow_ ? "own work slow" : "own work", all_ / pictures_, worst_, worstPart_, slow_, pictures_, kSlow);
	const bool say = slow_ > 0 || !said_;
	said_ = true, all_ = worst_ = 0, worstPart_ = "", pictures_ = slow_ = 0, from_ = ms;
	return say ? b : "";
}

}  // namespace montage
