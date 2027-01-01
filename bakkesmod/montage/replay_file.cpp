#include "replay_file.h"

#include <cmath>
#include <algorithm>
#include <cstring>

namespace montage {

namespace {
bool number(const std::string& d, size_t at, int* v) {
	if (at + 4 > d.size()) return false;
	std::memcpy(v, &d[at], 4);
	return true;
}
/** the body's begin, the place of the number of key pictures, and that number */
bool places(const std::string& d, size_t* body, size_t* at, int* keys) {
	int head = 0, size = 0, levels = 0;
	if (!number(d, 0, &head) || head < 0 || size_t(head) + 16 > d.size()) return false;
	*body = size_t(head) + 16;
	if (!number(d, *body - 8, &size) || size < 8 || *body + size_t(size) > d.size()) return false;
	size_t p = *body;
	if (!number(d, p, &levels) || levels < 0 || levels > 500) return false;
	p += 4;
	for (int i = 0; i < levels; i++) {
		int n = 0;
		if (!number(d, p, &n) || n < -4000 || n > 4000) return false;
		p += 4 + size_t(n < 0 ? -n * 2 : n);
	}
	*at = p;
	return number(d, p, keys) && *keys >= 0 && *keys < 100000 && p + 4 + size_t(*keys) * 12 <= d.size();
}
/** size and checksum of the body, after something in it has changed */
void seal(std::string* d, size_t body) {
	const int size = static_cast<int>(d->size() - body);
	const unsigned crc = replayCrc(&(*d)[body], size_t(size));
	std::memcpy(&(*d)[body - 8], &size, 4), std::memcpy(&(*d)[body - 4], &crc, 4);
}
}  // namespace

unsigned replayCrc(const char* data, size_t n) {
	static const auto table = [] {
		std::vector<unsigned> t(256);
		for (unsigned i = 0; i < 256; i++) {
			unsigned c = i << 24;
			for (int k = 0; k < 8; k++) c = c & 0x80000000u ? c << 1 ^ 0x04C11DB7u : c << 1;
			t[i] = c;
		}
		return t;
	}();
	unsigned c = 0x10340dfeu;
	for (size_t i = 0; i < n; i++) c = c << 8 ^ table[c >> 24 ^ static_cast<unsigned char>(data[i])];
	return ~c;
}

std::vector<std::pair<int, float>> replayKeys(const std::string& d) {
	std::vector<std::pair<int, float>> out;
	size_t body = 0, at = 0;
	int keys = 0;
	if (!places(d, &body, &at, &keys)) return out;
	for (int i = 0; i < keys; i++) {
		float t;
		int frame;
		std::memcpy(&t, &d[at + 4 + size_t(i) * 12], 4), std::memcpy(&frame, &d[at + 8 + size_t(i) * 12], 4);
		if (t >= 0 && t < 36000 && (out.empty() || (frame > out.back().first && t >= out.back().second))) out.push_back({frame, t});
	}
	return out;
}

bool onlyFirstKey(std::string* d) {
	size_t body = 0, at = 0;
	int keys = 0;
	if (!places(*d, &body, &at, &keys)) return false;
	if (keys < 2) return true;
	const int one = 1;
	std::memcpy(&(*d)[at], &one, 4);
	d->erase(at + 16, size_t(keys - 1) * 12);
	seal(d, body);
	return true;
}

bool matchCar(std::string* d) {
	size_t body = 0, at = 0;
	int keys = 0;
	if (!places(*d, &body, &at, &keys)) return false;
	// (as it stands in the list of the objects: its length with the 0 at the end, then the text)
	const auto entry = [](const std::string& name) {
		const int n = static_cast<int>(name.size()) + 1;
		return std::string(reinterpret_cast<const char*>(&n), 4) + name + '\0';
	};
	const std::string own = entry("Mutators.Mutators.Mutators.FreePlay:CarArchetype");
	const size_t p = d->find(own, at);
	if (p == std::string::npos) return false;
	d->replace(p, own.size(), entry("Archetypes.Car.Car_Default"));
	seal(d, body);
	return true;
}

namespace {
/** a text as Unreal writes it: its length with the 0 at its end, below 0 for two bytes a letter */
bool text(const std::string& d, size_t* p, std::string* to) {
	int n = 0;
	if (!number(d, *p, &n) || n < -2000 || n > 4000) return false;
	*p += 4;
	const size_t bytes = size_t(n < 0 ? -n * 2 : n);
	if (*p + bytes > d.size()) return false;
	to->clear();
	for (size_t i = 0; i + (n < 0 ? 3 : 1) < bytes; i += n < 0 ? 2 : 1) {
		const auto at = [&](size_t k) { return unsigned(static_cast<unsigned char>(d[*p + k])); };
		unsigned c = n < 0 ? at(i) | at(i + 1) << 8 : at(i);
		if (n < 0 && c >= 0xD800 && c < 0xDC00 && i + 5 < bytes) i += 2, c = 0x10000 + ((c - 0xD800) << 10) + ((at(i) | at(i + 1) << 8) - 0xDC00);
		if (c < 32) c = ' ';
		if (c < 0x80) *to += char(c);
		else if (c < 0x800) *to += char(0xC0 | c >> 6), *to += char(0x80 | (c & 63));
		else if (c < 0x10000) *to += char(0xE0 | c >> 12), *to += char(0x80 | (c >> 6 & 63)), *to += char(0x80 | (c & 63));
		else *to += char(0xF0 | c >> 18), *to += char(0x80 | (c >> 12 & 63)), *to += char(0x80 | (c >> 6 & 63)), *to += char(0x80 | (c & 63));
	}
	*p += bytes;
	return true;
}
}  // namespace

ReplayHead replayHead(const std::string& d) {
	ReplayHead h;
	int engine = 0, licence = 0;
	if (!number(d, 8, &engine) || !number(d, 12, &licence)) return h;
	size_t p = 16;
	if (engine >= 868 && licence >= 18) p += 4;
	std::string s;
	if (!text(d, &p, &s) || s.rfind("TAGame.Replay", 0) != 0) return h;
	for (int i = 0; i < 200; i++) {
		std::string key, kind;
		int size = 0;
		if (!text(d, &p, &key)) return h;
		if (key == "None") return h.ok = true, h;
		if (!text(d, &p, &kind) || !number(d, p, &size) || size < 0) return h;
		p += 8;
		int n = 0;
		if (kind == "IntProperty") {
			if (!number(d, p, &n)) return h;
			if (key == "TeamSize") h.size = n;
			if (key == "Team0Score") h.blue = n;
			if (key == "Team1Score") h.orange = n;
		} else if (kind == "StrProperty" || kind == "NameProperty") {
			size_t at = p;
			std::string v;
			if (!text(d, &at, &v)) return h;
			if (key == "ReplayName") h.name = v;
			if (key == "Date") h.date = v;
			if (key == "MapName") h.map = v;
		} else if (kind == "BoolProperty") {
			p += 1;  // (its size says 0)
			continue;
		} else if (kind == "ByteProperty" || kind == "StructProperty") {
			// (what kind it is of stands before its value and is not in its size)
			if (!text(d, &p, &s)) return h;
		}
		p += size_t(size);
		if (p > d.size()) return h;
	}
	return h;
}

bool nameless(const std::string& s) { return s.size() == 32 && s.find_first_not_of("0123456789abcdefABCDEF") == std::string::npos; }

float secondOf(const std::vector<std::pair<int, float>>& known, int frame) {
	constexpr float kRate = 26;
	if (known.empty()) return float(frame) / kRate;
	size_t i = 0;
	while (i < known.size() && known[i].first <= frame) i++;
	if (i == 0) return std::max(0.f, known[0].second - float(known[0].first - frame) / kRate);
	const auto& a = known[i - 1];
	if (i == known.size()) return a.second + float(frame - a.first) / kRate;
	return a.second + (known[i].second - a.second) * float(frame - a.first) / float(known[i].first - a.first);
}
bool learnSecond(std::vector<std::pair<int, float>>& known, int frame, float second) {
	if (frame < 0 || !(second >= 0) || std::fabs(secondOf(known, frame) - second) < .12f) return false;
	// what cannot be true together with this goes
	known.erase(std::remove_if(known.begin(), known.end(), [&](const std::pair<int, float>& k) { return k.first == frame || (k.first < frame) != (k.second < second); }), known.end());
	known.insert(std::upper_bound(known.begin(), known.end(), std::make_pair(frame, second)), {frame, second});
	return true;
}

}  // namespace montage
