#include "grab.h"

#include <algorithm>
#include <atomic>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <fstream>
#include <utility>

#include <windows.h>
#include <d3d11.h>

#include "hook_order.h"

namespace montage {

namespace {
V3 minus(V3 a, V3 b) { return {a.x - b.x, a.y - b.y, a.z - b.z}; }
float dot(V3 a, V3 b) { return a.x * b.x + a.y * b.y + a.z * b.z; }
float length(V3 a) { return std::sqrt(dot(a, a)); }
}  // namespace

float gapTo(V3 p) {
	const float ax = std::fabs(p.x), ay = std::fabs(p.y);
	float wall = std::min(4096 - ax, (8064 - ax - ay) * .7071f);
	// in a goal its own walls count
	if (ax < 893 && p.z < 643 && ay > 4900) wall = std::min({893 - ax, 6000 - ay, 643 - p.z}), wall = std::fabs(wall);
	else wall = std::min(wall, 5120 - ay);
	const float level = std::min(p.z, 2044 - p.z);
	if (wall < 256 && level < 256 && ay < 5120) {
		const float a = 256 - wall, b = 256 - level;
		return 256 - std::sqrt(a * a + b * b);
	}
	return std::min(wall, level);
}

Match match(const View& v, const DepthSamples& s) {
	Match m;
	if (static_cast<int>(s.d.size()) < s.nx * s.ny) return m;
	const Box* star = nullptr;
	for (const Box& b : v.cars)
		if (b.star || v.cars.size() == 1) star = &b;
	int arena = 0, in = 0, beside = 0, mine = 0;
	for (int j = 0; j < s.ny; j++)
		for (int i = 0; i < s.nx; i++) {
			const float iz = (s.d[size_t(j) * s.nx + i] - v.far_) / v.near_;
			if (iz < 1.f / 14000.f || iz > .2f) continue;
			const float z = 1 / iz, x = ((i + .5f) / s.nx * 2 - 1) * v.tanX, y = (1 - (j + .5f) / s.ny * 2) * v.tanY;
			const V3 p{v.eye.x + (v.fwd.x + v.right.x * x + v.up.x * y) * z, v.eye.y + (v.fwd.y + v.right.y * x + v.up.y * y) * z, v.eye.z + (v.fwd.z + v.right.z * x + v.up.z * y) * z};
			m.used++;
			const float near1 = 3 + z * .004f;
			if (std::fabs(p.z) < near1 + 3 || std::fabs(p.z - 2044) < near1 + 8 || std::fabs(std::fabs(p.x) - 4096) < near1 + 8 || std::fabs(std::fabs(p.y) - 5120) < near1 + 8) {
				arena++;
				continue;
			}
			if (v.hasBall) {
				// it is round: on it, or right beside where it should be (it goes 100 units and more from picture to picture)
				const float off = std::fabs(length(minus(p, v.ball)) - 92.f);
				if (off < 2 + near1 * .5f) {
					in++;
					continue;
				}
				if (off < 110 && gapTo(p) > 20 && std::none_of(v.cars.begin(), v.cars.end(), [&](const Box& b) { return length(minus(p, b.c)) < 95; })) {
					beside++;
					continue;
				}
			}
			for (const Box& b : v.cars) {
				const V3 q = minus(p, b.c);
				if (dot(q, q) > 160 * 160) continue;
				const float lx = std::fabs(dot(q, b.x)) - b.hx, ly = std::fabs(dot(q, b.y)) - b.hy, lz = std::fabs(dot(q, b.z)) - b.hz;
				if (lx < 0 && ly < 0 && lz < 0) {
					in++, mine += &b == star ? 1 : 0;
					break;
				}
				// right beside a car, in the air: that is a part of it, and the box stands wrong
				if (lx < 45 && ly < 45 && lz < 45 && gapTo(p) > 20) {
					beside++;
					break;
				}
			}
		}
	if (m.used < 40) return m;
	const int rest = m.used - in - beside;
	m.arena = rest > 20 ? float(arena) / float(rest) : 0;
	m.cars = mine;
	const float cars = float(in + beside), weight = std::min(.6f, cars / 60.f);
	m.good = m.arena * (1 - weight) + (cars > 0 ? float(in) / cars : 0) * weight;
	if (star) {
		float sx = 0, sy = 0;
		const float z = dot(minus(star->c, v.eye), v.fwd);
		if (z > 60 && project(v, star->c, &sx, &sy) && sx > .04f && sx < .96f && sy > .06f && sy < .94f) {
			// as many samples as its smallest side would cover
			const float want = float(s.nx * s.ny) * (star->hy * star->hz) / (z * z * v.tanX * v.tanY);
			if (want > 5) m.car = std::min(1.f, float(mine) / (want * .5f));
		}
	}
	return m;
}

float wheelsHang(V3 at, V3 up) {
	const float ax = std::fabs(at.x), ay = std::fabs(at.y);
	// the bends between floor, walls and ceiling, and the slanted corners: too near to tell
	const float wall = std::min({4096 - ax, 5120 - ay, (8064 - ax - ay) * .7071f});
	const float level = std::min(at.z, 2044 - at.z);
	if (wall < 60 && level > 330) {
		// at a wall: it may stand on it
		const float out = (4096 - ax < 5120 - ay ? -up.x * at.x : -up.y * at.y);
		if (out > 0) return std::max(0.f, std::min(15.f, (wall - 19) * .8f));
	}
	if (wall < 280 && level < 280) {
		const float a = 280 - wall, b = 280 - level;
		return std::max(0.f, std::min(15.f, (280 - std::sqrt(a * a + b * b) - 19) * .8f));
	}
	return std::max(0.f, std::min(15.f, (std::min(level, std::max(wall, 0.f)) - 19) * .8f));
}

namespace {
constexpr int kSlots = rlcc::depth::Flat::kMost;
struct Look {
	void** table = nullptr;
	std::vector<std::pair<ID3D11Texture2D*, int>> seen;
	bool search = false, bound = false;
	std::atomic<bool> on{false}, inside{false};  // inside: the thread that draws looks at something of this just now
	ID3D11Texture2D* tex = nullptr;
	ID3D11Texture2D* copy[kSlots] = {};
	ID3D11ShaderResourceView* view[kSlots] = {};
	bool fresh[kSlots] = {};
	int want = -1, turn = 0;  // which turn is copied (-1: all), and where the game is
	float shape = 0;
	rlcc::depth::Part part;
	bool partKnown = false;
} g;
constexpr int kSetTargets = 33;
using SetTargets = void(STDMETHODCALLTYPE*)(ID3D11DeviceContext*, UINT, ID3D11RenderTargetView* const*, ID3D11DepthStencilView*);
SetTargets g_before = nullptr, g_own = nullptr;
int g_deep = 0, g_ran = 0;

/** a copy of what is in the game's depth now */
void keep(ID3D11DeviceContext* c, int i) {
	if (!g.copy[i]) {
		ID3D11Device* dev = nullptr;
		c->GetDevice(&dev);
		rlcc::depth::copyLike(dev, g.tex, &g.copy[i], &g.view[i]);
		dev->Release();
	}
	if (g.copy[i]) c->CopyResource(g.copy[i], g.tex), g.fresh[i] = true;
}
void STDMETHODCALLTYPE onSetTargets(ID3D11DeviceContext* c, UINT n, ID3D11RenderTargetView* const* rt, ID3D11DepthStencilView* ds) {
	// never round in a circle with somebody else's hook (src/hook_order.h)
	if (g_deep) {
		if (g_own) g_own(c, n, rt, ds);
		return;
	}
	g_ran++;
	const auto on = [&] { g_deep++, g_before(c, n, rt, ds), g_deep--; };
	struct Inside {
		Inside() { g.inside = true; }
		~Inside() { g.inside = false; }
	} here;
	if (!g.on) return on();
	ID3D11Texture2D* t = nullptr;
	if (ds) {
		ID3D11Resource* r = nullptr;
		ds->GetResource(&r);
		if (r) r->QueryInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(&t)), r->Release();
	}
	if (t && g.search) {
		auto it = std::find_if(g.seen.begin(), g.seen.end(), [t](const std::pair<ID3D11Texture2D*, int>& s) { return s.first == t; });
		if (it != g.seen.end()) it->second++;
		else if (g.seen.size() < 200) t->AddRef(), g.seen.push_back({t, 1});
	}
	// (what BoostHub draws itself in the middle of the picture, a moving decal in the other DLL, say, is no turn of the
	// game's: one more would be taken for the wrong moment)
	const bool ours = t && t == g.tex, left = g.tex && g.bound && !ours && !rlcc::hook::Aside::on(c);
	if (left) {
		// how much of its texture the game draws into (it can draw smaller and enlarge it afterwards)
		UINT one = 1;
		D3D11_VIEWPORT vp{};
		c->RSGetViewports(&one, &vp);
		D3D11_TEXTURE2D_DESC d;
		g.tex->GetDesc(&d);
		if (one) g.partKnown = rlcc::depth::partOf(vp.TopLeftX, vp.TopLeftY, vp.Width, vp.Height, float(d.Width), float(d.Height), g.shape, &g.part) || g.partKnown;
	}
	on();
	if (left) {
		if (g.turn < kSlots && (g.want < 0 || g.turn == g.want)) keep(c, g.turn);
		g.turn++;
	}
	g.bound = ours;
	if (t) t->Release();
}
bool put(void** table, int at, void* to) {
	DWORD old = 0;
	if (!VirtualProtect(&table[at], sizeof(void*), PAGE_READWRITE, &old)) return false;
	InterlockedExchangePointer(&table[at], to);
	VirtualProtect(&table[at], sizeof(void*), old, &old);
	return true;
}
template <class T> void drop1(T*& p) {
	if (p) p->Release();
	p = nullptr;
}
void forget() {
	for (auto& s : g.seen) s.first->Release();
	g.seen.clear();
	g.search = false;
}
long long now() { return static_cast<long long>(GetTickCount64()); }
}  // namespace

void Grab::find() {
	if (!looking_) {
		if (now() < nextAt_) return;
		forget();
		g.search = true, looking_ = 1, nextAt_ = now() + 1500;
		return;
	}
	looking_ = 0;
	ID3D11Texture2D* best = nullptr;
	int most = 0;
	D3D11_TEXTURE2D_DESC is{};
	for (auto& s : g.seen) {
		D3D11_TEXTURE2D_DESC d;
		s.first->GetDesc(&d);
		int copy = 0, view = 0;
		const float sx = float(d.Width) / w_, sy = float(d.Height) / h_;
		if (sx < .45f || std::fabs(sx - sy) > .03f || d.ArraySize != 1 || d.MipLevels != 1 || !rlcc::depth::formats(int(d.Format), &copy, &view)) continue;
		if (s.second > most) most = s.second, best = s.first, is = d;
	}
	if (told_++ < 12 || best) {
		char b[160];
		std::snprintf(b, sizeof b, "depth: %zu seen, %s %ux%u format %d, %u samples\n", g.seen.size(), best ? "taken" : "none fits", is.Width, is.Height, int(is.Format), is.SampleDesc.Count);
		log_ += b;
	}
	if (best) {
		drop();
		best->AddRef(), g.tex = best, g.shape = float(w_) / float(h_);
		nextAt_ = 0;
	}
	forget();
}

/** all of a picture's copies are looked at once (more): which one is it? */
void Grab::learn() {
	g.want = -1, found_ = sure_ = false, bad_ = 0;
	for (auto& t : tries_) t.drop();
}

/** a handful of every copy of this picture, for choose() */
void Grab::ask(ID3D11DeviceContext* ctx, const rlcc::depth::Part& part, const std::deque<View>& views) {
	for (auto& t : tries_)
		if (t.waiting()) return;
	if (now() < checkAt_) return;
	checkAt_ = now() + 150, triedViews_ = views;
	const DepthSamples few;
	rlcc::depth::Plain p;
	for (int i = 0; i < kSlots; i++)
		if (g.fresh[i] && p.make(dev_, few.nx, few.ny) && flat_.lay(ctx, &g.view[i], 1, part, p)) tries_[i].ask(ctx, p);
	p.drop();
}

void Grab::choose(ID3D11DeviceContext* ctx) {
	std::vector<float> arena(kSlots, -1.f), car(kSlots, -1.f);
	std::vector<DepthSamples> d(kSlots);
	bool any = false;
	for (int i = kSlots - 1; i >= 0; i--) {
		if (!tries_[i].waiting()) continue;
		const int got = tries_[i].fetch(ctx, any, &d[size_t(i)].d);  // the last one asked for is there last
		if (!got) return;
		any = true;
		if (got < 0) d[size_t(i)].d.clear();
	}
	if (!any) return;
	// all of one picture: the moment that fits best counts for every copy
	float most = -1;
	size_t k = 0;
	for (size_t v = triedViews_.size() > 6 ? triedViews_.size() - 6 : 0; v < triedViews_.size(); v++) {
		triedViews_[v].tanX *= wide_, triedViews_[v].tanY *= wide_;
		for (auto& c : d) {
			const Match m = match(triedViews_[v], c);
			if (m.used > 40 && m.good > most) most = m.good, k = v;
		}
	}
	if (most < 0) return;
	for (int i = 0; i < kSlots; i++) {
		const Match m = match(triedViews_[k], d[size_t(i)]);
		if (m.used > 40) arena[size_t(i)] = m.arena * float(m.used), car[size_t(i)] = m.car < 0 ? -1.f : float(m.cars);
	}
	// (a car far away is a handful of samples: that decides nothing)
	if (*std::max_element(car.begin(), car.end()) < 40) std::fill(car.begin(), car.end(), -1.f);
	const int to = rlcc::depth::firstFull(arena, car);
	if (to < 0 || match(triedViews_[k], d[size_t(to)]).arena < .04f) return;
	const float c = car[size_t(to)];
	if (found_ && c < 0) return;  // that says no more than what is known
	const bool news = !found_ || to != g.want;
	found_ = true, sure_ = c > 0, bad_ = 0, g.want = sure_ ? to : -1;
	if (!sure_) return void(fall_ = to);
	fall_ = to;
	for (int i = 0; i < kSlots; i++)
		if (i != to) drop1(g.view[i]), drop1(g.copy[i]), g.fresh[i] = false;
	char b[160];
	std::snprintf(b, sizeof b, "depth: copy %d of a picture, car %.0f, part %.2f\n", to + 1, c, g.partKnown ? g.part.w : 1.f);
	if (news) log_ += b;
}

/** this picture's depth, and a handful of it for the processor */
bool Grab::gather(ID3D11DeviceContext* ctx, Shot& s) {
	bool any = false;
	for (bool f : g.fresh) any = any || f;
	bool ok = false;
	if (any) {
		const rlcc::depth::Part part = g.partKnown ? g.part : rlcc::depth::Part{};
		D3D11_TEXTURE2D_DESC d;
		g.tex->GetDesc(&d);
		if (!sure_) ask(ctx, part, s.views);
		// (nothing chosen yet: the second one is right nearly always)
		int i = std::min(fall_, kSlots - 1);
		if (!g.fresh[i] && !sure_) i = 0;
		const DepthSamples few;
		ok = g.fresh[i] && s.depth.make(dev_, int(d.Width * part.w + .5f), int(d.Height * part.h + .5f)) && flat_.lay(ctx, &g.view[i], 1, part, s.depth) && s.few.make(dev_, few.nx, few.ny) && flat_.lay(ctx, &s.depth.view, 1, {}, s.few) && s.back.ask(ctx, s.few);
		log_ += flat_.takeLog();
	}
	for (bool& f : g.fresh) f = false;
	g.turn = 0;
	if (!sure_) choose(ctx);
	return ok;
}

/** which moment of the camera this picture belongs to. False: not known yet, or a picture nobody should see */
bool Grab::settle(ID3D11DeviceContext* ctx, Shot& s, bool wait) {
	DepthSamples d;
	if (s.deep) {
		// (asked again until it is there: nothing of the picture is touched before)
		const int got = s.back.fetch(ctx, wait, &d.d);
		if (!got) return false;
		s.deep = got > 0;
	}
	s.waits = false;
	const int n = int(s.views.size());
	int k = std::min(delay_, n - 1);
	float widen = wide_;
	for (View& v : s.views) v.tanX *= wide_, v.tanY *= wide_;
	if (s.deep) {
		Match best = match(s.views[size_t(n - 1 - k)], d);
		const float bonus = .015f;  // nothing moves: every moment fits, and it stays with the last one
		float most = best.good + bonus;
		for (int i = 0; i < std::min(n, 6); i++) {
			if (i == k) continue;
			const Match m = match(s.views[size_t(n - 1 - i)], d);
			if (m.good > most) most = m.good, best = m, k = i;
		}
		if (best.arena < .25f && best.used > 300) {
			// screens of another shape see more or less to the sides
			const float shape = float(w_) / float(h_) * 9 / 16;
			for (float w : {1.f, .75f, 4.f / 3.f, shape, 1 / shape}) {
				if (std::fabs(w - wide_) < .01f) continue;
				View v = s.views[size_t(n - 1 - k)];
				v.tanX *= w / wide_, v.tanY *= w / wide_;
				const Match m = match(v, d);
				if (m.arena > .3f && m.arena > best.arena + .1f) best = m, widen = w;
			}
		}
		// an empty depth between full ones: the last picture stays a moment longer
		if (best.used < 40 && found_ && ++empty_ < 12) return false;
		if (best.used >= 40) empty_ = 0;
		// the car should be there and is not, or the arena stands elsewhere: which copy is it now?
		if (sure_ && best.used > 300) {
			bad_ = (best.car >= 0 && best.car < .15f) || (best.arena < .02f && best.car < .3f) ? bad_ + 1 : 0;
			if (bad_ > 45) log_ += "depth: does not fit any more, looking again\n", learn();
		}
		if (best.used > 300) delay_ = k;
	}
	view_ = s.views[size_t(n - 1 - k)];
	view_.tanX *= widen / wide_, view_.tanY *= widen / wide_, wide_ = widen;
	return true;
}

/** Windows can write its own functions into the table again: ours goes in after that, once per picture. (Nothing of ours
 *  makes it do so any more in the middle of one: src/goalfx_kept.h) */
bool Grab::hook(ID3D11DeviceContext* ctx) {
	void** table = *reinterpret_cast<void***>(ctx);
	const bool ran = g_ran > 0, known = g.table == table && g_before;
	g_ran = 0;
	if (rlcc::hook::needed(table[kSetTargets], reinterpret_cast<void*>(&onSetTargets), known, ran)) {
		g_before = reinterpret_cast<SetTargets>(table[kSetTargets]);
		if (rlcc::hook::runtimes(table[kSetTargets])) g_own = g_before;
		if (!put(table, kSetTargets, reinterpret_cast<void*>(&onSetTargets))) return false;
	}
	g.table = table, g.on = true;
	return true;
}

bool Grab::take(ID3D11DeviceContext* ctx, const std::deque<View>& views) {
	if (views.empty()) return false;
	ID3D11RenderTargetView* rt = nullptr;
	ctx->OMGetRenderTargets(1, &rt, nullptr);
	if (!rt) return false;
	ID3D11Resource* res = nullptr;
	ID3D11Texture2D* from = nullptr;
	rt->GetResource(&res);
	if (res) res->QueryInterface(__uuidof(ID3D11Texture2D), reinterpret_cast<void**>(&from)), res->Release();
	D3D11_RENDER_TARGET_VIEW_DESC rv{};
	rt->GetDesc(&rv);
	rt->Release();
	if (!from) return false;
	D3D11_TEXTURE2D_DESC d{};
	from->GetDesc(&d);
	ID3D11Device* dev = nullptr;
	ctx->GetDevice(&dev);
	if (dev != dev_) release(), dev_ = dev;
	else dev->Release();
	if (w_ != int(d.Width) || h_ != int(d.Height) || format_ != int(rv.Format)) {
		drop(), dropShots();
		w_ = int(d.Width), h_ = int(d.Height), format_ = int(rv.Format), nextAt_ = 0;
	}
	// ---- a free place; the one that is shown stays until there is a newer one
	const auto oldest = [this] {
		int o = -1;
		for (int i = 0; i < kShots; i++)
			if (shot_[i].waits && (o < 0 || shot_[i].at < shot_[o].at)) o = i;
		return o;
	};
	const auto free = [this] {
		for (int i = 0; i < kShots; i++)
			if (!shot_[i].waits && i != out_) return i;
		return -1;
	};
	for (int o = oldest(); o >= 0; o = oldest()) {
		const bool good = settle(ctx, shot_[o], false);
		if (good) out_ = o;
		else if (shot_[o].waits) break;  // not finished yet
	}
	int at = free();
	if (at < 0) {
		const int o = oldest();
		if (settle(ctx, shot_[o], true)) out_ = o;
		at = free();
	}
	if (at < 0) return from->Release(), false;
	Shot& s = shot_[at];
	if (!s.color) {
		D3D11_TEXTURE2D_DESC c{};
		c.Width = d.Width, c.Height = d.Height, c.MipLevels = c.ArraySize = 1, c.Format = d.Format, c.SampleDesc.Count = 1, c.BindFlags = D3D11_BIND_SHADER_RESOURCE;
		D3D11_SHADER_RESOURCE_VIEW_DESC v{};
		v.Format = rv.Format, v.ViewDimension = D3D11_SRV_DIMENSION_TEXTURE2D, v.Texture2D.MipLevels = 1;
		if (SUCCEEDED(dev_->CreateTexture2D(&c, nullptr, &s.pic))) dev_->CreateShaderResourceView(s.pic, &v, &s.color);
	}
	if (s.color) {
		if (d.SampleDesc.Count > 1) ctx->ResolveSubresource(s.pic, 0, from, 0, rv.Format);
		else ctx->CopySubresourceRegion(s.pic, 0, 0, 0, 0, from, 0, nullptr);
	}
	from->Release();
	if (!s.color) return false;
	// ---- the depth
	if (!hook(ctx)) return false;
	if (looking_ || !g.tex) find();
	s.views = views, s.at = ++turn_, s.waits = true;
	s.deep = g.tex && gather(ctx, s);
	if (!g.tex) g.turn = 0;
	if (g.tex) {
		// another arena draws into another depth: nothing comes into ours any more
		stale_ = s.deep ? 0 : stale_ + 1;
		if (stale_ > 20) log_ += "depth: gone, looking again\n", stale_ = 0, drop(), nextAt_ = 0;
	}
	if (out_ >= 0 && probe_ > 0 && !dumpTo_.empty()) dump(ctx, shot_[out_]);
	return out_ >= 0;
}

/** colours and depth as they are, and what the camera saw, for tools/montage_preview.cpp */
void Grab::dump(ID3D11DeviceContext* ctx, const Shot& s) {
	if (!s.deep) return;
	const std::string base = dumpTo_ + "/f" + std::to_string(probe_--);
	const auto write = [&](ID3D11Texture2D* from, const std::string& file) {
		D3D11_TEXTURE2D_DESC d{};
		from->GetDesc(&d);
		d.Usage = D3D11_USAGE_STAGING, d.BindFlags = 0, d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
		ID3D11Texture2D* back = nullptr;
		if (FAILED(dev_->CreateTexture2D(&d, nullptr, &back))) return;
		ctx->CopyResource(back, from);
		D3D11_MAPPED_SUBRESOURCE m{};
		if (SUCCEEDED(ctx->Map(back, 0, D3D11_MAP_READ, 0, &m))) {
			std::ofstream o(file, std::ios::binary);
			for (UINT y = 0; y < d.Height; y++) o.write(static_cast<const char*>(m.pData) + size_t(m.RowPitch) * y, std::streamsize(d.Width) * 4);
			ctx->Unmap(back, 0);
		}
		back->Release();
	};
	write(s.pic, base + ".color"), write(s.depth.tex, base + ".depth");
	std::ofstream t(base + ".txt");
	const View& v = view_;
	const auto v3 = [&t](V3 a) { t << a.x << " " << a.y << " " << a.z << " "; };
	t << w_ << " " << h_ << " " << format_ << " " << s.depth.w << " " << s.depth.h << " " << delay_ << "\n";
	v3(v.eye), v3(v.fwd), v3(v.right), v3(v.up), t << v.tanX << " " << v.tanY << " " << v.hasBall << " ", v3(v.ball), t << v.cars.size() << "\n";
	for (const Box& b : v.cars) {
		v3(b.c), v3(b.x), v3(b.y), v3(b.z), t << b.hx << " " << b.hy << " " << b.hz << " " << b.star << " " << b.wheels << " ";
		for (int i = 0; i < 4; i++) v3(b.wheel[i]), t << b.wheelR[i] << " ";
		t << "\n";
	}
}

std::string Grab::takeLog() {
	std::string o;
	o.swap(log_);
	return o;
}
void Grab::stop() {
	g.on = false;
	if (g.table) {
		const bool top = g.table[kSetTargets] == reinterpret_cast<void*>(&onSetTargets);
		if (top) put(g.table, kSetTargets, reinterpret_cast<void*>(g_before));
		// somebody else's function may stand before ours by now: then ours stays, and only hands on
		if (!top && !rlcc::hook::runtimes(g.table[kSetTargets])) rlcc::hook::pin(reinterpret_cast<void*>(&onSetTargets));
		else g.table = nullptr;
	}
	// (called by the game's own thread: a call on the one that draws may still be on its way through ours)
	for (int i = 0; g.inside && i < 50; i++) Sleep(1);
	// nothing of the game's is held on to, and the pictures' room on the graphics card is given back
	drop(), forget(), dropShots();
	looking_ = 0;
}
void Grab::drop() {
	drop1(g.tex);
	g.bound = g.partKnown = false, g.turn = 0;
	for (int i = 0; i < kSlots; i++) drop1(g.view[i]), drop1(g.copy[i]), g.fresh[i] = false;
	learn(), stale_ = empty_ = 0;
}
void Grab::dropShots() {
	for (Shot& s : shot_) drop1(s.color), drop1(s.pic), s.depth.drop(), s.few.drop(), s.back.drop(), s.views.clear(), s.waits = s.deep = false;
	out_ = -1;
}
void Grab::release() {
	stop();
	Sleep(40);  // a call on its way through ours
	flat_.release(), drop1(dev_);
	w_ = h_ = 0;
}

}  // namespace montage
