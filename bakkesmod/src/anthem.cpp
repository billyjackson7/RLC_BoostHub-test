#include "anthem.h"

#include <cstring>

namespace rlcc {
namespace anthem {

namespace {
constexpr size_t kMaxFile = 48 * 1024 * 1024;
constexpr uint32_t kVersion = 150;  // anthem-bank.js VERSION

bool hex20(const std::string& s) {
	if (s.size() != 20) return false;
	for (char c : s)
		if (!((c >= '0' && c <= '9') || (c >= 'a' && c <= 'f'))) return false;
	return true;
}
std::string bankName(const std::string& key) { return "BoostHub_Anthem_" + key; }
}  // namespace

Song read(const Json& j) {
	Song s;
	if (!j.isObject()) return s;
	const std::string key = j["key"].str(), file = j["file"].str();
	if (!hex20(key) || file.empty() || file.size() > 1000) return s;
	s.key = key, s.file = file;
	return s;
}

Who who(const std::string& s) { return s == "all" ? Who::All : s == "team" ? Who::Team : Who::Mine; }

std::string startEvent(const std::string& key, Piece piece) {
	return "Play_" + bankName(key) + (piece == Piece::Goal ? "_Goal" : piece == Piece::Save ? "_Save" : "_MVP");
}
std::string stopEvent(const std::string& key) { return "Stop_" + bankName(key); }

uint32_t idOf(const std::string& name) {
	uint32_t h = 2166136261u;
	for (char c : name) h = (h * 16777619u) ^ static_cast<uint8_t>(c >= 'A' && c <= 'Z' ? c + 32 : c);
	return h;
}

bool ours(const std::vector<uint8_t>& bank, const std::string& key) {
	if (bank.size() < 64 || bank.size() > kMaxFile || std::memcmp(bank.data(), "BKHD", 4) != 0) return false;
	uint32_t version = 0, id = 0;
	std::memcpy(&version, bank.data() + 8, 4);
	std::memcpy(&id, bank.data() + 12, 4);
	if (version != kVersion || id != idOf(bankName(key))) return false;
	// every part says how long it is: together they are the file, to the byte
	size_t at = 0;
	while (at + 8 <= bank.size()) {
		uint32_t n = 0;
		std::memcpy(&n, bank.data() + at + 4, 4);
		if (n > bank.size() - at - 8) return false;
		at += 8 + static_cast<size_t>(n);
	}
	return at == bank.size();
}

}  // namespace anthem
}  // namespace rlcc
