#include "model.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>

namespace montage {

namespace {
float clampf(float v, float lo, float hi) { return !(v == v) ? lo : std::max(lo, std::min(hi, v)); }
constexpr float kShort = .15f;

struct Write {
	Json j = Json::object();
	void operator()(const char* k, float& v) { j.set(k, std::round(double(v) * 10000.) / 10000.); }
	void operator()(const char* k, int& v) { j.set(k, v); }
	void operator()(const char* k, bool& v) { j.set(k, v); }
	void operator()(const char* k, std::string& v) { j.set(k, v); }
	void operator()(const char* k, Rgb& v) {
		Json a = Json::array();
		for (float f : {v.r, v.g, v.b}) a.push(std::round(double(f) * 1000.) / 1000.);
		j.set(k, a);
	}
};
struct Read {
	const Json& j;
	void operator()(const char* k, float& v) { v = static_cast<float>(j[k].asNumber(v)); }
	void operator()(const char* k, int& v) { v = j[k].asInt(v); }
	void operator()(const char* k, bool& v) { v = j[k].asBool(v); }
	void operator()(const char* k, std::string& v) { v = j[k].str(v); }
	void operator()(const char* k, Rgb& v) {
		const Json& a = j[k];
		if (a.size() == 3) v = {float(a[size_t(0)].asNumber(1)), float(a[size_t(1)].asNumber(1)), float(a[size_t(2)].asNumber(1))};
	}
};
#define F(x) v(#x, o.x)
template <class V> void each(Layer& o, V& v) {
	F(kind), F(text), F(font), F(file), F(place), F(anchor), F(anim), F(x), F(y), F(size), F(turn), F(alpha), F(color), F(edge), F(glow), F(from), F(to);
}
template <class V> void each(Look& o, V& v) {
	F(world), F(cell), F(line), F(shine), F(roomW), F(roomL), F(roomH), F(fog), F(detail), F(floor), F(walls), F(roof), F(ahead), F(mix), F(speed), F(angle), F(c1), F(c2), F(c3), F(dive0), F(dive1), F(picture), F(light), F(sat), F(contrast), F(tint), F(tintColor);
	F(skin), F(skinMix), F(skinScale), F(s1), F(s2), F(skinPicture), F(carLight), F(carSat), F(rim), F(rimColor), F(allCars);
	F(ballSkin), F(b1), F(b2), F(ballLight), F(ballRim), F(keep);
	F(zoom0), F(zoom1), F(shake), F(chroma), F(grain), F(vignette), F(bars), F(beat);
}
template <class V> void each(Thing& o, V& v) {
	F(kind), F(stuff), F(name), F(x), F(y), F(z), F(w), F(d), F(h), F(yaw), F(pitch), F(spin), F(hover), F(pulse), F(color), F(inner), F(glow), F(thick);
	F(copies), F(stepX), F(stepY), F(stepZ), F(stepYaw), F(grow), F(hidden);
}
template <class V> void each(CamKey& o, V& v) { F(at), F(x), F(y), F(z), F(pitch), F(yaw), F(roll), F(fov); }
template <class V> void each(Cam& o, V& v) { F(mode), F(dist), F(height), F(angle), F(side), F(orbit), F(fov), F(stiff); }
template <class V> void each(Scene& o, V& v) { F(replay), F(map), F(front), F(from), F(to), F(speed0), F(speed1), F(star), F(trans), F(transLen), F(preset), F(dye), F(dye1), F(dye2); }
template <class V> void each(Project& o, V& v) { F(name), F(tall), F(height), F(fps), F(music), F(musicFrom), F(musicVolume); }
#undef F
template <class T> Json put(const T& x) {
	T c = x;
	Write w;
	each(c, w);
	return w.j;
}
template <class T> T get(const Json& j) {
	T x;
	Read r{j};
	each(x, r);
	return x;
}
/** one number or colour by its name */
struct One {
	const std::string& name;
	float* v;
	bool set;
	int n = 0;
	void operator()(const char* k, float& x) {
		if (name != k) return;
		n = 1;
		(set ? x : v[0]) = set ? v[0] : x;
	}
	void operator()(const char* k, Rgb& x) {
		if (name != k) return;
		n = 3;
		if (set) x = {v[0], v[1], v[2]};
		else v[0] = x.r, v[1] = x.g, v[2] = x.b;
	}
	void operator()(const char*, int&) {}
	void operator()(const char*, bool&) {}
	void operator()(const char*, std::string&) {}
};
int reach(Scene& s, const std::string& path, float* v, bool set) {
	const size_t dot = path.find('.');
	if (dot == std::string::npos) return 0;
	const std::string where = path.substr(0, dot), name = path.substr(dot + 1);
	One o{name, v, set};
	if (where == "look") each(s.look, o);
	else if (where == "cam") each(s.cam, o);
	else if (where.rfind("layer", 0) == 0) {
		const size_t i = size_t(std::atoi(where.c_str() + 5));
		if (i < s.layers.size()) each(s.layers[i], o);
	} else if (where.rfind("thing", 0) == 0) {
		const size_t i = size_t(std::atoi(where.c_str() + 5));
		if (i < s.things.size()) each(s.things[i], o);
	}
	return o.n;
}
constexpr float kSame = .004f;  // two points closer than this are one
float eased(float t, int e) {
	switch (e) {
	case 0: return t;
	case 2: return t >= 1 ? 1.f : 0.f;
	case 3: return 1 + 2.7f * (t - 1) * (t - 1) * (t - 1) + 1.7f * (t - 1) * (t - 1);
	default: return t * t * (3 - 2 * t);
	}
}
void valueOf(const Track& t, float u, float (&v)[3]) {
	const auto& p = t.points;
	size_t i = 0;
	while (i + 1 < p.size() && p[i + 1].u <= u) i++;
	const Point &a = p[i], &b = p[std::min(i + 1, p.size() - 1)];
	const float k = u <= a.u || b.u <= a.u ? 0.f : eased(clampf((u - a.u) / (b.u - a.u), 0, 1), a.ease);
	for (int c = 0; c < 3; c++) v[c] = a.v[c] + (b.v[c] - a.v[c]) * k;
}
void tidy(Rgb& c) { c = {clampf(c.r, 0, 1), clampf(c.g, 0, 1), clampf(c.b, 0, 1)}; }
int pick(int v, int n) { return v < 0 || v >= n ? 0 : v; }
}  // namespace

float lengthOf(const Scene& s) { return std::max(0.f, s.to - s.from) / std::max(.05f, (s.speed0 + s.speed1) * .5f); }
float replayAt(const Scene& s, float u) {
	const float len = lengthOf(s);
	u = clampf(u, 0, len);
	return len <= 0 ? s.from : std::min(s.to, s.from + s.speed0 * u + (s.speed1 - s.speed0) * u * u / (2 * len));
}
float speedAt(const Scene& s, float u) {
	const float len = lengthOf(s);
	return len <= 0 ? s.speed0 : s.speed0 + (s.speed1 - s.speed0) * clampf(u / len, 0, 1);
}
float sceneAt(const Scene& s, float replay) {
	float lo = 0, hi = lengthOf(s);
	for (int i = 0; i < 24; i++) {
		const float m = (lo + hi) * .5f;
		(replayAt(s, m) < replay ? lo : hi) = m;
	}
	return (lo + hi) * .5f;
}
float lengthOf(const Project& p) {
	float t = 0;
	for (auto& s : p.scenes) t += lengthOf(s);
	return t;
}
void sizeOf(const Project& p, int* w, int* h) {
	*h = p.height, *w = (p.tall ? p.height * 9 / 16 : p.height * 16 / 9) & ~1;
}
float startOf(const Project& p, int scene) {
	float t = 0;
	for (int i = 0; i < scene && i < static_cast<int>(p.scenes.size()); i++) t += lengthOf(p.scenes[i]);
	return t;
}
int sceneOf(const Project& p, float t, float* u) {
	const int n = static_cast<int>(p.scenes.size());
	for (int i = 0; i < n; i++) {
		const float len = lengthOf(p.scenes[i]);
		// (a hair before its end is the next one already: sums of lengths are never quite the same twice, and a film that takes
		// the start of a scene for the end of the one before jumps to and fro between the two for ever)
		if (t < len - 1e-4f || i == n - 1) {
			if (u) *u = clampf(t, 0, len);
			return i;
		}
		t -= len;
	}
	return -1;
}
int read(const Scene& s, const std::string& path, float (&v)[3]) { return reach(const_cast<Scene&>(s), path, v, false); }
bool write(Scene& s, const std::string& path, const float (&v)[3]) {
	float c[3] = {v[0], v[1], v[2]};
	return reach(s, path, c, true) > 0;
}
const Track* trackOf(const Scene& s, const std::string& path) {
	for (auto& t : s.tracks)
		if (t.path == path) return &t;
	return nullptr;
}
Scene at(const Scene& s, float share) {
	Scene o = s;
	for (const Track& t : s.tracks) {
		if (t.points.empty()) continue;
		float v[3];
		valueOf(t, share, v);
		write(o, t.path, v);
	}
	return o;
}
void change(Scene& s, const std::string& path, float share, const float (&v)[3]) {
	for (Track& t : s.tracks) {
		if (t.path != path || t.points.empty()) continue;
		Point n;
		n.u = clampf(share, 0, 1);
		std::copy(v, v + 3, n.v);
		for (Point& p : t.points)
			if (std::fabs(p.u - n.u) < kSame) return void(std::copy(v, v + 3, p.v));
		t.points.push_back(n);
		std::sort(t.points.begin(), t.points.end(), [](const Point& a, const Point& b) { return a.u < b.u; });
		return;
	}
	write(s, path, v);
}
void toggleKey(Scene& s, const std::string& path, float share) {
	for (size_t i = 0; i < s.tracks.size(); i++) {
		Track& t = s.tracks[i];
		if (t.path != path) continue;
		for (size_t k = 0; k < t.points.size(); k++)
			if (std::fabs(t.points[k].u - share) < kSame) {
				const Point last = t.points[k];
				t.points.erase(t.points.begin() + k);
				if (t.points.empty()) s.tracks.erase(s.tracks.begin() + i), write(s, path, last.v);
				return;
			}
		float v[3];
		valueOf(t, share, v);
		return change(s, path, share, v);
	}
	Track t;
	t.path = path;
	Point p;
	p.u = clampf(share, 0, 1);
	if (!read(s, path, p.v)) return;
	t.points.push_back(p);
	s.tracks.push_back(t);
}
bool split(Project& p, int i, float u) {
	if (i < 0 || i >= static_cast<int>(p.scenes.size())) return false;
	Scene a = p.scenes[i];
	const float len = lengthOf(a);
	if (u < kShort || u > len - kShort) return false;
	Scene b = a;
	const float share = u / len, speed = speedAt(a, u), at = replayAt(a, u);
	const auto mid = [share](float x, float y) { return x + (y - x) * share; };
	a.to = b.from = at;
	a.speed1 = b.speed0 = speed;
	a.look.dive1 = b.look.dive0 = mid(a.look.dive0, a.look.dive1);
	a.look.zoom1 = b.look.zoom0 = mid(a.look.zoom0, a.look.zoom1);
	b.trans = Cut;
	// a word stays on the side it was on
	const auto part = [](std::vector<Layer>& ls, float lo, float hi) {
		std::vector<Layer> out;
		for (Layer l : ls) {
			if (l.to <= lo || l.from >= hi) continue;
			l.from = clampf((l.from - lo) / (hi - lo), 0, 1), l.to = clampf((l.to - lo) / (hi - lo), 0, 1);
			out.push_back(l);
		}
		ls = out;
	};
	part(a.layers, 0, share), part(b.layers, share, 1);
	const auto cut = [](std::vector<Track>& ts, float lo, float hi) {
		for (Track& t : ts) {
			if (t.points.empty()) continue;
			Point x, y;
			x.u = lo, y.u = hi;
			valueOf(t, lo, x.v), valueOf(t, hi, y.v);
			std::vector<Point> out{x};
			for (const Point& q : t.points)
				if (q.u > lo + kSame && q.u < hi - kSame) out.push_back(q);
			out.push_back(y);
			for (Point& q : out) q.u = (q.u - lo) / (hi - lo);
			t.points = out;
		}
	};
	cut(a.tracks, 0, share), cut(b.tracks, share, 1);
	p.scenes[i] = a;
	p.scenes.insert(p.scenes.begin() + i + 1, b);
	return true;
}

CamKey keyAt(const std::vector<CamKey>& k, float at) {
	if (k.empty()) return {};
	if (at <= k.front().at) return k.front();
	if (at >= k.back().at) return k.back();
	size_t i = 0;
	while (i + 2 < k.size() && k[i + 1].at <= at) i++;
	const CamKey &b = k[i], &c = k[i + 1], &a = k[i ? i - 1 : 0], &d = k[std::min(i + 2, k.size() - 1)];
	const float t = clampf((at - b.at) / std::max(1e-3f, c.at - b.at), 0, 1);
	const auto line = [t](float p0, float p1, float p2, float p3) {
		return .5f * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
	};
	// angles the short way round
	const auto turn = [&](float p0, float p1, float p2, float p3) {
		const auto near = [](float x, float to) { return to + std::remainder(x - to, 360.f); };
		p0 = near(p0, p1), p2 = near(p2, p1), p3 = near(p3, p2);
		return line(p0, p1, p2, p3);
	};
	CamKey o;
	o.at = at;
	o.x = line(a.x, b.x, c.x, d.x), o.y = line(a.y, b.y, c.y, d.y), o.z = line(a.z, b.z, c.z, d.z);
	o.pitch = turn(a.pitch, b.pitch, c.pitch, d.pitch), o.yaw = turn(a.yaw, b.yaw, c.yaw, d.yaw), o.roll = turn(a.roll, b.roll, c.roll, d.roll);
	o.fov = b.fov + (c.fov - b.fov) * t * t * (3 - 2 * t);
	return o;
}

void tidy(Project& p) {
	if (p.name.size() > 60) p.name.resize(60);
	const int h[] = {720, 1080, 1280, 1440, 1920, 2160};
	if (std::find(std::begin(h), std::end(h), p.height) == std::end(h)) p.height = p.tall ? 1920 : 1080;
	p.fps = p.fps <= 30 ? 30 : p.fps <= 60 ? 60 : 120;
	p.musicFrom = clampf(p.musicFrom, 0, 36000), p.musicVolume = clampf(p.musicVolume, 0, 1);
	if (p.scenes.size() > 200) p.scenes.resize(200);
	for (Scene& s : p.scenes) {
		s.from = clampf(s.from, 0, 36000), s.to = clampf(s.to, s.from + .05f, s.from + 600);
		s.front = s.front > 900 ? 999.f : clampf(s.front, -360, 360);
		s.speed0 = clampf(s.speed0, .05f, 4), s.speed1 = clampf(s.speed1, .05f, 4);
		s.trans = pick(s.trans, kTrans), s.transLen = clampf(s.transLen, .05f, 3);
		tidy(s.dye1), tidy(s.dye2);
		Look& l = s.look;
		l.world = pick(l.world, kWorlds), l.skin = pick(l.skin, kSkins), l.ballSkin = pick(l.ballSkin, kSkins);
		for (Rgb* c : {&l.c1, &l.c2, &l.c3, &l.tintColor, &l.s1, &l.s2, &l.rimColor, &l.b1, &l.b2}) tidy(*c);
		for (float* f : {&l.mix, &l.dive0, &l.dive1, &l.tint, &l.skinMix, &l.shake, &l.chroma, &l.grain, &l.vignette, &l.bars, &l.beat, &l.keep}) *f = clampf(*f, 0, 1);
		for (float* f : {&l.light, &l.sat, &l.contrast, &l.carLight, &l.carSat, &l.rim, &l.ballLight, &l.ballRim}) *f = clampf(*f, 0, 3);
		l.speed = clampf(l.speed, -5, 5), l.angle = clampf(l.angle, -360, 360), l.skinScale = clampf(l.skinScale, .1f, 6);
		l.zoom0 = clampf(l.zoom0, 1, 4), l.zoom1 = clampf(l.zoom1, 1, 4);
		for (float* f : {&l.line, &l.shine, &l.roomW, &l.roomL, &l.roomH, &l.fog, &l.detail}) *f = clampf(*f, .02f, 8);
		l.cell = clampf(l.cell, 40, 4000);
		if (s.things.size() > 40) s.things.resize(40);
		for (Thing& t : s.things) {
			t.kind = pick(t.kind, kThings), t.stuff = pick(t.stuff, kStuffs), t.copies = std::max(1, std::min(40, t.copies));
			for (float* f : {&t.x, &t.y, &t.z, &t.stepX, &t.stepY, &t.stepZ}) *f = clampf(*f, -60000, 60000);
			for (float* f : {&t.w, &t.d, &t.h}) *f = clampf(*f, 2, 60000);
			for (float* f : {&t.yaw, &t.pitch, &t.spin, &t.stepYaw}) *f = clampf(*f, -720, 720);
			t.hover = clampf(t.hover, 0, 4000), t.pulse = clampf(t.pulse, 0, 1), t.glow = clampf(t.glow, 0, 5), t.thick = clampf(t.thick, .003f, .5f), t.grow = clampf(t.grow, -.9f, 2);
			tidy(t.color), tidy(t.inner);
			if (t.name.size() > 40) t.name.resize(40);
		}
		if (s.tracks.size() > 200) s.tracks.resize(200);
		for (Track& t : s.tracks) {
			if (t.points.size() > 400) t.points.resize(400);
			for (Point& q : t.points) {
				q.u = clampf(q.u, 0, 1), q.ease = pick(q.ease, 4);
				for (float& f : q.v) f = clampf(f, -60000, 60000);
			}
			std::stable_sort(t.points.begin(), t.points.end(), [](const Point& a, const Point& b) { return a.u < b.u; });
		}
		Cam& c = s.cam;
		c.mode = pick(c.mode, 4);
		c.dist = clampf(c.dist, 60, 4000), c.height = clampf(c.height, -200, 2000), c.angle = clampf(c.angle, -80, 80), c.side = clampf(c.side, -180, 180);
		c.orbit = clampf(c.orbit, -360, 360), c.fov = clampf(c.fov, 20, 140), c.stiff = clampf(c.stiff, 0, 1);
		if (c.keys.size() > 500) c.keys.resize(500);
		std::stable_sort(c.keys.begin(), c.keys.end(), [](const CamKey& a, const CamKey& b) { return a.at < b.at; });
		for (CamKey& k : c.keys) k.fov = clampf(k.fov, 10, 150);
		if (s.layers.size() > 6) s.layers.resize(6);
		for (Layer& y : s.layers) {
			y.kind = pick(y.kind, 2), y.place = pick(y.place, 3), y.anchor = pick(y.anchor, 3), y.anim = pick(y.anim, kAnims);
			if (y.text.size() > 120) y.text.resize(120);
			y.x = clampf(y.x, -3, 3), y.y = clampf(y.y, -3, 3), y.size = clampf(y.size, .02f, 4), y.turn = clampf(y.turn, -360, 360), y.alpha = clampf(y.alpha, 0, 1), y.glow = clampf(y.glow, 0, 3);
			y.from = clampf(y.from, 0, 1), y.to = clampf(y.to, y.from, 1);
			tidy(y.color), tidy(y.edge);
		}
	}
}

Json toJson(const Project& p) {
	Json j = put(p);
	j.set("v", 1);
	Json all = Json::array();
	for (const Scene& s : p.scenes) {
		Json o = put(s);
		o.set("look", put(s.look));
		Json c = put(s.cam), keys = Json::array(), layers = Json::array();
		for (auto& k : s.cam.keys) keys.push(put(k));
		c.set("keys", keys);
		o.set("cam", c);
		for (auto& l : s.layers) layers.push(put(l));
		o.set("layers", layers);
		Json things = Json::array(), tracks = Json::array();
		for (auto& t : s.things) things.push(put(t));
		for (auto& t : s.tracks) {
			Json k = Json::array();
			for (auto& q : t.points) {
				Json one = Json::array();
				for (double d : {double(q.u), double(q.v[0]), double(q.v[1]), double(q.v[2]), double(q.ease)}) one.push(std::round(d * 1e5) / 1e5);
				k.push(one);
			}
			Json x = Json::object();
			x.set("path", t.path), x.set("points", k);
			tracks.push(x);
		}
		o.set("things", things), o.set("tracks", tracks);
		all.push(o);
	}
	j.set("scenes", all);
	return j;
}
Project fromJson(const Json& j) {
	Project p = get<Project>(j);
	for (const Json& o : j["scenes"].items()) {
		Scene s = get<Scene>(o);
		s.look = get<Look>(o["look"]);
		s.cam = get<Cam>(o["cam"]);
		for (const Json& k : o["cam"]["keys"].items()) s.cam.keys.push_back(get<CamKey>(k));
		for (const Json& l : o["layers"].items()) s.layers.push_back(get<Layer>(l));
		for (const Json& t : o["things"].items()) s.things.push_back(get<Thing>(t));
		for (const Json& t : o["tracks"].items()) {
			Track k;
			k.path = t["path"].str("");
			for (const Json& q : t["points"].items()) {
				Point x;
				x.u = float(q[size_t(0)].asNumber(0)), x.ease = q[size_t(4)].asInt(1);
				for (size_t i = 0; i < 3; i++) x.v[i] = float(q[i + 1].asNumber(0));
				k.points.push_back(x);
			}
			float v[3];
			if (!k.points.empty() && read(s, k.path, v)) s.tracks.push_back(k);
		}
		p.scenes.push_back(s);
	}
	tidy(p);
	return p;
}

const std::vector<Style>& styles() {
	static const std::vector<Style> all = [] {
		std::vector<Style> v;
		const auto add = [&](const char* id, const char* de, const char* en, int trans, auto&& make) {
			Style s{id, de, en, Look{}, trans};
			make(s.look);
			v.push_back(s);
		};
		add("real", "Original", "Original", Cut, [](Look& l) { l.vignette = 0; });
		add("dark", "Dunkel und Silber", "Dark and silver", Flash, [](Look& l) { l.light = .3f, l.sat = 0, l.contrast = 1.25f, l.carSat = .25f, l.rim = .5f, l.ballRim = .5f, l.vignette = .6f; });
		add("red", "Rot und Schwarz", "Red and black", Flash, [](Look& l) { l.light = .4f, l.sat = .1f, l.contrast = 1.4f, l.tint = .85f, l.tintColor = {1, .05f, .04f}, l.rim = 1.3f, l.rimColor = {1, .1f, .08f}, l.ballRim = .8f, l.vignette = .7f, l.carSat = .4f; });
		add("hole", "Schwarzes Loch", "Black hole", Flash, [](Look& l) { l.world = Hole, l.ahead = true, l.c2 = {.9f, .97f, 1}, l.c3 = {.45f, .7f, .85f}, l.dive0 = .12f, l.dive1 = .42f, l.carSat = .15f, l.rim = .5f, l.ballRim = .35f, l.vignette = .45f; });
		add("dive", "Ins Loch fliegen", "Into the hole", Cut, [](Look& l) { l.world = Hole, l.ahead = true, l.c2 = {1, .78f, .45f}, l.c3 = {1, .3f, .08f}, l.dive0 = .35f, l.dive1 = 1, l.zoom1 = 1.35f, l.shake = .35f, l.chroma = .5f, l.rim = .7f, l.rimColor = {1, .6f, .3f}; });
		add("worm", "Wurmloch", "Wormhole", Portal, [](Look& l) { l.world = Wormhole, l.ahead = true, l.c1 = {.02f, 0, .08f}, l.c2 = {.3f, .8f, 1}, l.c3 = {.8f, .2f, 1}, l.speed = 1.6f, l.rim = .8f, l.rimColor = {.5f, .8f, 1}, l.chroma = .35f; });
		add("white", "Weisse Leere", "White void", Flash, [](Look& l) { l.world = Void, l.c1 = {1, 1, 1}, l.c2 = {.86f, .88f, .92f}, l.carSat = 0, l.carLight = .75f, l.ballSkin = Paint, l.b1 = {.35f, .35f, .37f}, l.vignette = 0, l.keep = 0; });
		add("room", "Neon-Raum", "Neon room", Portal, [](Look& l) { l.world = Room, l.c1 = {.01f, .01f, .04f}, l.c2 = {.1f, .9f, 1}, l.c3 = {.9f, .15f, 1}, l.rim = .7f, l.rimColor = {.3f, .9f, 1}; });
		add("space", "Galaxie", "Galaxy", Portal, [](Look& l) { l.world = Space, l.c1 = {.01f, .01f, .03f}, l.c2 = {.35f, .2f, .9f}, l.c3 = {1, .35f, .55f}, l.rim = .5f, l.rimColor = {.7f, .6f, 1}; });
		add("sunset", "Retro-Sonne", "Retro sun", Swirl, [](Look& l) { l.world = Sunset, l.c1 = {.05f, .01f, .15f}, l.c2 = {1, .35f, .6f}, l.c3 = {1, .85f, .3f}, l.dive0 = .3f, l.dive1 = .5f, l.rim = .5f, l.rimColor = {1, .5f, .8f}; });
		add("inferno", "Inferno", "Inferno", Glitch, [](Look& l) { l.world = Inferno, l.c1 = {.03f, 0, 0}, l.c2 = {.62f, .1f, .01f}, l.c3 = {.95f, .4f, .06f}, l.rim = 1, l.rimColor = {1, .4f, .1f}, l.skin = Lava, l.s1 = {1, .25f, .02f}, l.s2 = {1, .9f, .4f}; });
		add("aurora", "Polarlicht", "Aurora", Fade, [](Look& l) { l.world = Aurora, l.c1 = {.01f, .02f, .06f}, l.c2 = {.15f, 1, .6f}, l.c3 = {.4f, .3f, 1}, l.skin = Ice, l.s1 = {.5f, .85f, 1}, l.rim = .6f, l.rimColor = {.5f, 1, .9f}; });
		add("rain", "Code-Regen", "Code rain", Glitch, [](Look& l) { l.world = Rain, l.c1 = {0, .02f, .01f}, l.c2 = {.1f, 1, .4f}, l.c3 = {.8f, 1, .9f}, l.skin = Hologram, l.s1 = {.1f, 1, .45f}, l.rim = .8f, l.rimColor = {.2f, 1, .5f}; });
		add("lines", "Neon-Arena", "Neon arena", Flash, [](Look& l) { l.world = Lines, l.c1 = {.01f, .01f, .03f}, l.c2 = {.15f, .9f, 1}, l.c3 = {1, .2f, .8f}, l.rim = .5f; });
		return v;
	}();
	return all;
}

}  // namespace montage
