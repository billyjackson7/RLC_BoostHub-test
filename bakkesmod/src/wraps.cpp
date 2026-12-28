#include "wraps.h"

#include <algorithm>
#include <cstring>
#include <utility>

#include "botnames.h"
#include "loadout_code.h"
#include "titlefx.h"

namespace rlcc {
namespace wraps {

namespace {
Ref readRef(const Json& j) {
	Ref r;
	if (!j.isObject()) return r;
	const std::string hash = j["hash"].str(), file = j["file"].str();
	const int body = j["body"].asInt();
	if (hash.size() != 20 || hash.find_first_not_of("0123456789abcdef") != std::string::npos || file.empty() || file.size() > 1000 || body <= 0) return r;
	r.hash = hash;
	r.file = file;
	r.body = body;
	r.all = j["all"].asBool();
	r.finish = j["finish"].asBool();
	r.anim = j["anim"].str(), r.map = j["map"].str();
	r.design = j["design"].str();
	if (r.anim.size() > 1000 || r.map.size() > 1000 || r.design.size() > 1000) r.anim.clear(), r.map.clear(), r.design.clear();
	return r;
}
std::string keyOf(const std::string& name) { return titlefx::keyOf(botnames::plain(name)); }
}  // namespace

/** the colours a code names for each team; off where it names none: the car keeps its own */
static void readColours(const std::string& code, Colours* out) {
	const auto look = code.empty() ? std::nullopt : decodeLoadout(code);
	if (!look) return;
	for (int t = 0; t < 2; t++) {
		const CodeTeam& side = t == 1 && look->orange ? *look->orange : look->blue;
		out[t].on = side.hasColors;
		for (size_t k = 0; k < 3; k++) out[t].team[k] = side.primary[k] / 255.f, out[t].custom[k] = side.accent[k] / 255.f;
	}
}

std::string Pair::key() const { return any() ? side[0].hash + "|" + side[1].hash : std::string(); }

Pair read(const Json& wrap, const Json& bare) {
	Pair p;
	if (bare.isObject()) p.bare[0] = bare["blue"].asBool(), p.bare[1] = bare["orange"].asBool();
	if (!wrap.isObject()) return p;
	p.side[0] = readRef(wrap["blue"]);
	p.side[1] = readRef(wrap["orange"]);
	return p;
}

std::vector<Look> readLooks(const Json& list) {
	std::vector<Look> out;
	if (!list.isArray()) return out;
	for (const Json& x : list.items()) {
		if (out.size() >= 16) break;
		Look l;
		l.key = keyOf(x["name"].str());
		l.also = keyOf(x["also"].str());
		l.code = x["code"].str();
		if (l.code.size() > 400) l.code.clear();
		l.wrap = read(x["wrap"], x["bare"]);
		if ((l.key.empty() && l.also.empty()) || (l.code.empty() && !l.wrap.any())) continue;
		readColours(l.code, l.colours);
		out.push_back(std::move(l));
	}
	return out;
}

const Look* find(const std::vector<Look>& list, const std::string& name) {
	const std::string key = keyOf(name);
	if (key.empty()) return nullptr;
	for (const Look& l : list)
		if (key == l.key) return &l;
	for (const Look& l : list)
		if (key == l.also) return &l;
	// words of the name that are theirs, in a row: "[VIT] zen", "ikwy | Developer"; "zenith" is somebody else
	std::vector<std::string> words;
	std::string word;
	for (char c : botnames::plain(name) + " ") {
		const std::string k = titlefx::keyOf(std::string(1, c));
		if (!k.empty()) word += k;
		else if (!word.empty()) words.push_back(word), word.clear();
	}
	const Look* best = nullptr;
	size_t size = 1;
	for (size_t a = 0; a < words.size(); a++) {
		std::string run;
		for (size_t b = a; b < words.size(); b++) {
			run += words[b];
			for (const Look& l : list)
				if (run.size() > size && (run == l.also || run == l.key)) best = &l, size = run.size();
		}
	}
	return best;
}

bool whole(const std::vector<uint8_t>& f) {
	uint32_t w = 0, h = 0;
	if (f.size() != kHead + static_cast<size_t>(kSide) * kSide * 4 || std::memcmp(f.data(), "RLW1", 4) != 0) return false;
	std::memcpy(&w, f.data() + 4, 4), std::memcpy(&h, f.data() + 8, 4);
	return w == static_cast<uint32_t>(kSide) && h == static_cast<uint32_t>(kSide);
}

namespace {
void colours565(const uint8_t* b, uint8_t c[4][4], bool four) {
	const uint32_t a = static_cast<uint32_t>(b[0] | b[1] << 8), d = static_cast<uint32_t>(b[2] | b[3] << 8);
	auto rgb = [](uint32_t v, uint8_t* o) {
		o[0] = static_cast<uint8_t>((v & 31) * 255 / 31), o[1] = static_cast<uint8_t>((v >> 5 & 63) * 255 / 63), o[2] = static_cast<uint8_t>((v >> 11) * 255 / 31), o[3] = 255;
	};
	rgb(a, c[0]), rgb(d, c[1]);
	for (int k = 0; k < 3; k++) {
		if (four || a > d) c[2][k] = static_cast<uint8_t>((2 * c[0][k] + c[1][k]) / 3), c[3][k] = static_cast<uint8_t>((c[0][k] + 2 * c[1][k]) / 3);
		else c[2][k] = static_cast<uint8_t>((c[0][k] + c[1][k]) / 2), c[3][k] = 0;
	}
	c[2][3] = 255, c[3][3] = four || a > d ? 255 : 0;
}
}  // namespace

bool blank(const Raw& t) {
	// blocks of 16 bytes, one in 13 of them: a real skin is paint for a good part of it, zeros are only its gaps
	size_t looked = 0, filled = 0;
	for (size_t i = 0; i + 16 <= t.bytes.size(); i += 16 * 13, looked++)
		filled += std::any_of(t.bytes.begin() + static_cast<std::ptrdiff_t>(i), t.bytes.begin() + static_cast<std::ptrdiff_t>(i + 16), [](uint8_t b) { return b != 0; });
	return !looked || filled * 50 < looked;
}

std::vector<uint8_t> unpack(const Raw& t) {
	std::vector<uint8_t> px, out;
	const size_t w = t.w, h = t.h;
	if (w < 4 || h < 4 || w > 4096 || h > 4096 || (w & 3) || (h & 3)) return out;
	const bool blocks = t.kind == 1 || t.kind == 3 || t.kind == 5;
	const size_t need = blocks ? w / 4 * (h / 4) * (t.kind == 1 ? 8 : 16) : w * h * 4;
	if ((!blocks && t.kind != 0 && t.kind != 2) || t.bytes.size() < need) return out;
	px.resize(w * h * 4);
	if (!blocks) {
		std::memcpy(px.data(), t.bytes.data(), need);
		if (t.kind == 2)
			for (size_t i = 0; i < need; i += 4) std::swap(px[i], px[i + 2]);
	} else {
		const uint8_t* b = t.bytes.data();
		for (size_t y = 0; y < h; y += 4)
			for (size_t x = 0; x < w; x += 4) {
				uint8_t alpha[16];
				std::memset(alpha, 255, sizeof alpha);
				if (t.kind == 3) {
					for (int k = 0; k < 16; k++) alpha[k] = static_cast<uint8_t>((b[k / 2] >> (k & 1) * 4 & 15) * 17);
					b += 8;
				} else if (t.kind == 5) {
					uint32_t a[8] = {b[0], b[1]};
					for (uint32_t k = 1; k < 7; k++) a[k + 1] = b[0] > b[1] ? ((7 - k) * b[0] + k * b[1]) / 7 : k < 5 ? ((5 - k) * b[0] + k * b[1]) / 5 : k == 5 ? 0 : 255;
					uint64_t bits = 0;
					for (int k = 0; k < 6; k++) bits |= static_cast<uint64_t>(b[2 + k]) << (8 * k);
					for (int k = 0; k < 16; k++) alpha[k] = static_cast<uint8_t>(a[bits >> (3 * k) & 7]);
					b += 8;
				}
				uint8_t c[4][4];
				colours565(b, c, t.kind != 1);
				const uint32_t which = static_cast<uint32_t>(b[4] | b[5] << 8 | b[6] << 16) | static_cast<uint32_t>(b[7]) << 24;
				b += 8;
				for (size_t k = 0; k < 16; k++) {
					uint8_t* o = &px[((y + k / 4) * w + x + (k & 3)) * 4];
					std::memcpy(o, c[which >> (2 * k) & 3], 4);
					if (t.kind != 1) o[3] = alpha[k];
				}
			}
	}
	if (w == static_cast<size_t>(kSide) && h == static_cast<size_t>(kSide)) return px;
	// the game had a smaller one on the card: between its points, softly
	out.resize(static_cast<size_t>(kSide) * kSide * 4);
	for (size_t y = 0; y < static_cast<size_t>(kSide); y++) {
		const size_t fy = y * (h - 1) * 256 / (kSide - 1), y0 = fy >> 8, y1 = y0 + 1 < h ? y0 + 1 : y0, ky = fy & 255;
		for (size_t x = 0; x < static_cast<size_t>(kSide); x++) {
			const size_t fx = x * (w - 1) * 256 / (kSide - 1), x0 = fx >> 8, x1 = x0 + 1 < w ? x0 + 1 : x0, kx = fx & 255;
			for (size_t c = 0; c < 4; c++) {
				const size_t up = px[(y0 * w + x0) * 4 + c] * (256 - kx) + px[(y0 * w + x1) * 4 + c] * kx;
				const size_t low = px[(y1 * w + x0) * 4 + c] * (256 - kx) + px[(y1 * w + x1) * 4 + c] * kx;
				out[(y * kSide + x) * 4 + c] = static_cast<uint8_t>((up * (256 - ky) + low * ky) >> 16);
			}
		}
	}
	return out;
}

std::vector<uint8_t> halved(const std::vector<uint8_t>& px, int side) {
	const size_t n = static_cast<size_t>(side), h = n / 2;
	if (px.size() != n * n * 4) return px;
	std::vector<uint8_t> out(h * h * 4);
	for (size_t y = 0; y < h; y++)
		for (size_t x = 0; x < h; x++)
			for (size_t c = 0; c < 4; c++) {
				const size_t a = ((y * 2) * n + x * 2) * 4 + c, b = a + n * 4;
				out[(y * h + x) * 4 + c] = static_cast<uint8_t>((px[a] + px[a + 4] + px[b] + px[b + 4] + 2) / 4);
			}
	return out;
}

/** how much of a place is paint on the car: the mask's red is 255 there, and little on glass and black parts */
static uint32_t paintAt(uint32_t red) { return red < 96 ? 0 : red > 160 ? 255 : (red - 96) * 255 / 64; }

std::vector<uint8_t> paintOf(const Skin* skin, bool all) {
	std::vector<uint8_t> out;
	const std::vector<uint8_t> mask = skin && !all ? unpack(skin->mask) : std::vector<uint8_t>();
	if (mask.empty()) return out;
	constexpr size_t half = kSide / 2;
	out.resize(half * half);
	for (size_t y = 0; y < half; y++)
		for (size_t x = 0; x < half; x++) {
			uint32_t sum = 0;
			for (size_t k = 0; k < 4; k++) sum += paintAt(mask[((y * 2 + k / 2) * kSide + x * 2 + (k & 1)) * 4 + 2]);
			out[y * half + x] = static_cast<uint8_t>(sum / 4);
		}
	return out;
}

bool ownAccent(const Skin* skin) {
	const std::vector<uint8_t> mask = skin ? unpack(skin->mask) : std::vector<uint8_t>();
	size_t n = 0;
	for (size_t i = 0; i < mask.size(); i += 4) n += mask[i + 2] > 96 && mask[i + 3] > 64;
	return n * 400 > mask.size();  // more than one point in a hundred
}

Pixels compose(const std::vector<uint8_t>& file, const Skin* skin, bool all, bool finish) {
	Pixels out;
	if (!whole(file)) return out;
	const size_t n = file.size() - kHead;
	const uint8_t* ink = file.data() + kHead;
	const std::vector<uint8_t> colour = skin ? unpack(skin->colour) : std::vector<uint8_t>(), mask = skin ? unpack(skin->mask) : std::vector<uint8_t>();
	const bool own = colour.size() == n && mask.size() == n;
	out.colour.resize(n);
	out.mask.assign(n, 0);
	for (size_t i = 0; i < n; i += 4) {
		uint32_t a = ink[i + 3];
		if (!own) {
			std::memcpy(&out.colour[i], ink + i, 3);
			out.colour[i + 3] = 255;
			out.mask[i + 2] = static_cast<uint8_t>(finish ? 255 : 255 - a);
			if (finish) out.mask[i + 3] = static_cast<uint8_t>(a);
			continue;
		}
		if (!all) a = a * paintAt(mask[i + 2]) / 255;
		for (size_t c = 0; c < 4; c++) {
			out.colour[i + c] = static_cast<uint8_t>(((c == 3 ? 255 : ink[i + c]) * a + colour[i + c] * (255 - a)) / 255);
			out.mask[i + c] = static_cast<uint8_t>(mask[i + c] * (255 - a) / 255);
		}
		if (!finish) continue;
		out.mask[i + 2] = all ? static_cast<uint8_t>((mask[i + 2] * (255 - a) + 255 * a) / 255) : mask[i + 2];
		out.mask[i + 3] = static_cast<uint8_t>((mask[i + 3] * (255 - a) + 255 * a) / 255);
	}
	out.finish = finish;
	out.ok = true;
	return out;
}

}  // namespace wraps
}  // namespace rlcc
