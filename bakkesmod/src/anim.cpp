#include "anim.h"

#include <algorithm>
#include <cmath>
#include <cstring>

#include "json.h"

namespace rlcc {
namespace anim {

namespace {
struct Effect {
	const char* name;
	int nr;
	float loop, least;  // seconds; no loop is shorter: nothing flashes more than three times a second
	bool shape;
	int dirs;           // how many of kDirs it can go
	bool scale;
	int colours;
	float strength;
	bool tile;
};
// as in decal-fx.js EFFECTS (test/car-presets-decal-anim.test.js holds them against each other)
constexpr Effect kEffects[] = {
    {"flow", 1, 6.f, 1.5f, true, 4, true, 3, 100.f, false},
    {"liquid", 3, 14.f, 4.f, true, 0, true, 3, 100.f, false},
    {"pulse", 2, 2.8f, .7f, false, 0, false, 1, 70.f, false},
    {"shift", 4, 8.f, 3.f, false, 4, true, 3, 100.f, false},
    {"shine", 5, 4.f, 1.2f, true, 4, true, 1, 85.f, false},
    {"electric", 6, 7.f, 4.f, true, 4, true, 2, 100.f, false},
    {"flames", 7, 5.f, 2.f, true, 4, true, 3, 100.f, false},
    {"stars", 8, 5.f, 2.8f, false, 0, true, 2, 100.f, false},
    {"pattern", 9, 6.f, 2.f, true, 6, true, 2, 90.f, true},
    {"streaks", 10, 3.5f, 1.4f, true, 4, true, 3, 100.f, false},
    {"lava", 11, 10.f, 4.f, true, 0, true, 3, 100.f, false},
    {"ice", 12, 7.f, 2.8f, true, 0, true, 3, 100.f, false},
    {"swirl", 13, 7.f, 2.8f, true, 2, true, 3, 100.f, false},
    {"glint", 14, 4.f, 2.2f, true, 4, true, 1, 100.f, false},
};
constexpr const char* kDirs[] = {"back", "front", "up", "down", "turn", "grow"};
constexpr const char* kTiles[] = {"stripes", "arrows", "squares", "dots", "honeycomb", "picture"};

float within(const Json& v, float lo, float hi, float d) {
	const double x = v.isNumber() ? v.asNumber(d) : d;
	return std::isfinite(x) ? static_cast<float>(std::max<double>(lo, std::min<double>(hi, x))) : d;
}
int hex(char c) { return c >= '0' && c <= '9' ? c - '0' : c >= 'a' && c <= 'f' ? c - 'a' + 10 : c >= 'A' && c <= 'F' ? c - 'A' + 10 : -1; }
bool colour(const std::string& s, float* out) {
	if (s.size() != 7 || s[0] != '#') return false;
	for (int k = 0; k < 3; k++) {
		const int a = hex(s[1 + 2 * k]), b = hex(s[2 + 2 * k]);
		if (a < 0 || b < 0) return false;
		out[k] = static_cast<float>(a * 16 + b) / 255.f;
	}
	return true;
}
bool readTrack(const Json& j, Track* out) {
	const std::string name = j["fx"].str();
	const Effect* e = nullptr;
	for (const Effect& x : kEffects)
		if (name == x.name) e = &x;
	if (!e) return false;
	Track t;
	t.fx = e->nr, t.shape = e->shape;
	t.loop = within(j["loop"], 1.f, 30.f, e->loop);
	t.speed = std::min(within(j["speed"], 10.f, 400.f, 100.f), t.loop / e->least * 100.f);
	t.scale = e->scale ? within(j["scale"], 25.f, 400.f, 100.f) / 100.f : 1.f;
	t.strength = within(j["strength"], 0.f, 100.f, e->strength) / 100.f;
	t.phase = within(j["phase"], 0.f, 1.f, 0.f);
	for (int k = 0; k < e->dirs; k++)
		if (j["dir"].str() == kDirs[k]) t.dir = static_cast<float>(k);
	if (e->tile)
		for (int k = 0; k < 6; k++)
			if (j["tile"].str() == kTiles[k]) t.tile = k;
	for (int k = 0; k < 3; k++) {
		const int from = std::min(k, e->colours - 1);
		if (!colour(j["colours"][static_cast<size_t>(from)].str(), t.colours[k])) t.colours[k][0] = t.colours[k][1] = t.colours[k][2] = 1.f;
	}
	*out = t;
	return true;
}
}  // namespace

float Track::at(double seconds) const {
	const double v = seconds * speed / 100.0 / loop + phase;
	return static_cast<float>(v - std::floor(v));
}

float Design::at(double seconds) const {
	const double v = seconds / loop;
	return static_cast<float>(v - std::floor(v));
}

Moves readDesign(const std::vector<uint8_t>& f) {
	Moves m;
	size_t at = 4;
	const auto part = [&](std::string* out, uint32_t most) {
		uint32_t n = 0;
		if (f.size() < at + 4) return false;
		std::memcpy(&n, f.data() + at, 4), at += 4;
		if (n > most || f.size() - at < n) return false;
		out->assign(reinterpret_cast<const char*>(f.data()) + at, n), at += n;
		return true;
	};
	std::string head;
	auto d = std::make_shared<Design>();
	if (f.size() < 12 || std::memcmp(f.data(), "RLD1", 4) != 0 || !part(&head, 4096) || !part(&d->text, 65536)) return m.why = "no design file", m;
	const Json j = Json::parse(head);
	const auto side = [](const Json& v) {
		const int n = v.asInt();
		return n == 512 || n == 1024 || n == 2048 ? static_cast<uint32_t>(n) : 0u;
	};
	d->side = side(j["side"]), d->loop = within(j["loop"], 2.f, 30.f, 6.f);
	if (!d->side || d->text.empty() || j["maps"].size() > Design::kImages) return m.why = "the design cannot be read", m;
	for (size_t i = 0; i < j["maps"].size(); i++) {
		Design::Image x;
		const std::string kind = j["maps"][i]["kind"].str();
		x.side = side(j["maps"][i]["side"]), x.bytes1 = kind == "r8" ? 1 : kind == "rg8" ? 2 : kind == "rgba8" ? 4 : kind == "rgba16" ? 8 : 0;
		const size_t n = static_cast<size_t>(x.side) * x.side * x.bytes1;
		if (!n || f.size() - at < n) return m.why = "the design is not whole", m;
		x.bytes.assign(f.begin() + static_cast<std::ptrdiff_t>(at), f.begin() + static_cast<std::ptrdiff_t>(at + n)), at += n;
		d->images.push_back(std::move(x));
	}
	if (at != f.size()) return m.why = "the design is not whole", m;
	m.design = std::move(d);
	return m;
}

Moves read(const std::vector<uint8_t>& f) {
	Moves m;
	uint32_t side = 0, length = 0;
	if (f.size() < 12 || std::memcmp(f.data(), "RLA1", 4) != 0) return m.why = "no recipe file", m;
	std::memcpy(&side, f.data() + 4, 4), std::memcpy(&length, f.data() + 8, 4);
	const size_t need = static_cast<size_t>(side) * side * 4, from = 12 + static_cast<size_t>(length);
	if (side < 64 || side > 2048 || length > 65536 || f.size() < from + need) return m.why = "the recipe file is not whole", m;
	const Json j = Json::parse(std::string(reinterpret_cast<const char*>(f.data()) + 12, length));
	if (!j.isObject() || !j["tracks"].isArray()) return m.why = "the recipe cannot be read", m;
	const int tile = j["tile"].asInt();  // the player's own picture as a tile, behind the masks
	const size_t extra = tile == 256 || tile == 512 ? static_cast<size_t>(tile) * static_cast<size_t>(tile) * 4 : 0;
	if (f.size() != from + need + extra) return m.why = "the recipe file is not whole", m;
	if (extra) m.tileSide = static_cast<uint32_t>(tile), m.tile.assign(f.begin() + static_cast<std::ptrdiff_t>(from + need), f.end());
	// a track keeps its place: its colour in the masks. One we do not know (a newer BoostHub) stands still
	const Json& list = j["tracks"];
	bool some = false;
	for (size_t i = 0; i < list.size() && i < static_cast<size_t>(kTracks); i++) {
		Track t;
		some = readTrack(list[i], &t) || some;
		m.tracks.push_back(t);
	}
	if (!some) return m.tracks.clear(), m.why = "no effect in it that this BoostHub knows", m;
	m.side = side;
	m.masks.assign(f.begin() + static_cast<std::ptrdiff_t>(from), f.begin() + static_cast<std::ptrdiff_t>(from + need));
	int box[4] = {static_cast<int>(side), static_cast<int>(side), 0, 0};
	for (int y = 0; y < static_cast<int>(side); y++)
		for (int x = 0; x < static_cast<int>(side); x++) {
			const uint8_t* p = &m.masks[(static_cast<size_t>(y) * side + static_cast<size_t>(x)) * 4];
			if (!p[0] && !p[1] && !p[2]) continue;
			box[0] = std::min(box[0], x), box[1] = std::min(box[1], y), box[2] = std::max(box[2], x + 1), box[3] = std::max(box[3], y + 1);
		}
	if (box[2] > box[0]) std::memcpy(m.box, box, sizeof box);
	return m;
}

std::shared_ptr<const Map> readMap(const std::vector<uint8_t>& f) {
	uint32_t w = 0, h = 0;
	if (f.size() < 12 || std::memcmp(f.data(), "RLM1", 4) != 0) return nullptr;
	std::memcpy(&w, f.data() + 4, 4), std::memcpy(&h, f.data() + 8, 4);
	if (w != h || w < 64 || w > 2048 || f.size() != 12 + static_cast<size_t>(w) * h * 8) return nullptr;
	auto m = std::make_shared<Map>();
	m->side = w;
	m->place.resize(static_cast<size_t>(w) * h * 4);
	std::memcpy(m->place.data(), f.data() + 12, f.size() - 12);
	return m;
}

void withMap(Moves& m, std::shared_ptr<const Map> map) {
	if (m.design) return;  // it brings its own
	m.map = std::move(map);
	if (m.map) return;
	bool some = false;
	for (Track& t : m.tracks) {
		if (t.shape) t = Track{};
		t.whole = t.fx == 4;  // the colours that wander: over the car as a whole, at once
		some = some || t.fx;
	}
	if (!some && !m.tracks.empty()) m.tracks.clear(), m.why = "this car's shape is not to be had";
}

std::vector<uint16_t> noiseBox() {
	constexpr int kSide = 64, kCells = 8;
	const auto hash = [](int x, int y, int z) {
		uint32_t h = static_cast<uint32_t>(x & 7) * 374761393u + static_cast<uint32_t>(y & 7) * 668265263u + static_cast<uint32_t>(z & 7) * 2246822519u + 99u;
		h = (h ^ (h >> 13)) * 1274126177u;
		h = (h ^ (h >> 15)) * 2246822519u;
		return ((h ^ (h >> 16)) & 0xFFFFu) / 65535.0;
	};
	const auto mix = [](double a, double b, double k) { return a + (b - a) * k; };
	std::vector<double> corner(512);
	for (int i = 0; i < 512; i++) corner[static_cast<size_t>(i)] = hash(i & 7, i >> 3 & 7, i >> 6);
	const auto at = [&](int x, int y, int z) { return corner[static_cast<size_t>(((z & 7) * 8 + (y & 7)) * 8 + (x & 7))]; };
	int cell[kSide];
	double in[kSide];
	for (int i = 0; i < kSide; i++) {
		const double p = (i + .5) * kCells / kSide, f = p - std::floor(p);
		cell[i] = static_cast<int>(p), in[i] = f * f * f * (f * (f * 6 - 15) + 10);
	}
	std::vector<uint16_t> out(kSide * kSide * kSide);
	for (int z = 0; z < kSide; z++)
		for (int y = 0; y < kSide; y++)
			for (int x = 0; x < kSide; x++) {
				double v[2];
				for (int k = 0; k < 2; k++)
					v[k] = mix(mix(at(cell[x], cell[y], cell[z] + k), at(cell[x] + 1, cell[y], cell[z] + k), in[x]), mix(at(cell[x], cell[y] + 1, cell[z] + k), at(cell[x] + 1, cell[y] + 1, cell[z] + k), in[x]), in[y]);
				out[static_cast<size_t>((z * kSide + y) * kSide + x)] = static_cast<uint16_t>(mix(v[0], v[1], in[z]) * 65535.0 + .5);
			}
	return out;
}

}  // namespace anim
}  // namespace rlcc
