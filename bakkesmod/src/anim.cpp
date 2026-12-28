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
	bool shape, dir, scale;
	int colours;
	float strength;
};
// as in decal-fx.js EFFECTS
constexpr Effect kEffects[] = {
    {"flow", 1, 6.f, 1.5f, true, true, true, 3, 100.f},
    {"pulse", 2, 2.8f, .7f, false, false, false, 1, 70.f},
};
constexpr const char* kDirs[] = {"back", "front", "up", "down"};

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
	if (e->dir)
		for (int k = 0; k < 4; k++)
			if (j["dir"].str() == kDirs[k]) t.dir = static_cast<float>(k);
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

Moves read(const std::vector<uint8_t>& f) {
	Moves m;
	uint32_t side = 0, length = 0;
	if (f.size() < 12 || std::memcmp(f.data(), "RLA1", 4) != 0) return m.why = "no recipe file", m;
	std::memcpy(&side, f.data() + 4, 4), std::memcpy(&length, f.data() + 8, 4);
	const size_t need = static_cast<size_t>(side) * side * 4;
	if (side < 64 || side > 2048 || length > 65536 || f.size() != 12 + static_cast<size_t>(length) + need) return m.why = "the recipe file is not whole", m;
	const Json j = Json::parse(std::string(reinterpret_cast<const char*>(f.data()) + 12, length));
	if (!j.isObject() || !j["tracks"].isArray()) return m.why = "the recipe cannot be read", m;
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
	m.masks.assign(f.begin() + 12 + length, f.end());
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
	m.map = std::move(map);
	if (m.map) return;
	bool some = false;
	for (Track& t : m.tracks) {
		if (t.shape) t = Track{};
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
