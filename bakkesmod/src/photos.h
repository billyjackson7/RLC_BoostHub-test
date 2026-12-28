// The profile pictures RL Career Hub's plugin draws on the scoreboard (its setting rlcareer_photos), off while the user
// is the guest of a co-op match: the pure rules (hubplugin_game.cpp applies them, the self test checks them).
//
// That plugin moves its pictures by one fixed step (38.4 of its units) for the panel beside the scoreboard. In a guest's
// match Rocket League moves the scoreboard further, about 113 units (issue 153), and the pictures stood on the names.
#pragma once

#include <cstdint>
#include <optional>
#include <string>

namespace rlcc {
namespace photos {

constexpr int64_t kSettleMs = 5000;  // after a crash: BakkesMod may read its saved "0" only after our first look

/** what to do now, in this order: note the player's value in the file, set the setting, delete the file */
struct Step {
	std::optional<std::string> keep, set;
	bool forget = false;
};

class Switch {
public:
	/** the first look of this run: what the file of an earlier one says (Rocket League closed while they were off) */
	void begin(const std::optional<std::string>& kept, int64_t now) {
		if (begun_) return;
		begun_ = true;
		if (!kept) return;
		off_ = true;
		was_ = *kept;
		settle_ = now + kSettleMs;
	}
	bool begun() const { return begun_; }

	/** current: the setting as it is now */
	Step look(bool hide, const std::string& current, int64_t now) {
		Step s;
		if (hide) {
			if (current == "0") return s;  // off already, by us or by the player
			if (!off_) {
				off_ = true;
				was_ = current;
				settle_ = 0;
				s.keep = was_;
			}
			s.set = "0";
			return s;
		}
		if (!off_) return s;
		if (current == "0" && !was_.empty() && was_ != "0") s.set = was_;
		if (now < settle_) return s;
		off_ = false;
		s.forget = true;
		return s;
	}

	/** the plugin goes: the value to put back. The file stays, BakkesMod may have saved the "0" already */
	std::optional<std::string> leave(const std::string& current) const {
		if (!off_ || current != "0" || was_.empty() || was_ == "0") return std::nullopt;
		return was_;
	}

private:
	bool begun_ = false, off_ = false;
	std::string was_;
	int64_t settle_ = 0;
};

}  // namespace photos
}  // namespace rlcc
