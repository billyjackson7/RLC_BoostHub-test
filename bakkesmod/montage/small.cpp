// Small pictures for the editor: what every scene looked like when it was last seen (they lie on the clips of the
// timeline), and every style on the picture that is there now.
#include <algorithm>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iterator>

#include <windows.h>
#include <d3d11.h>

#include <wincodec.h>

#include "cards.h"
#include "desk.h"
#include "place.h"
#include "texts.h"

namespace montage {

namespace {
unsigned lookOf(const Scene& s) {
	Project p;
	p.scenes = {s};
	Scene& c = p.scenes[0];
	c.from = 0, c.to = 1, c.speed0 = c.speed1 = 1, c.replay.clear(), c.trans = Cut;
	unsigned h = 2166136261u;
	for (char x : toJson(p).dump()) h = (h ^ static_cast<unsigned char>(x)) * 16777619u;
	return h;
}
}  // namespace

void Desk::remember(ID3D11DeviceContext* ctx, Painter& p, ID3D11ShaderResourceView* from, float t) {
	painter_ = &p;
	const long long ms = (long long)GetTickCount64();
	if (!from || !onFilm_ || make_.on || film_.scenes.empty() || ms - smallAt_ < 90) return;
	float u = 0;
	const int i = sceneOf(film_, t, &u);
	if (i < 0) return;
	const Scene& s = film_.scenes[size_t(i)];
	// (while one scene changes into the next, both are in it)
	if (i && s.trans != Cut && u < s.transLen && playing_) return;
	smallAt_ = ms;
	if (smallTall_ != film_.tall) small_.clear(), smallTall_ = film_.tall;
	const int cw = film_.tall ? 90 : 160, ch = film_.tall ? 160 : 90;
	const float at = replayAt(s, u), near1 = std::max(.1f, speedAt(s, u) * .3f);
	const unsigned look = lookOf(s);
	Small* to = nullptr;
	for (Small& x : small_)
		if (x.look == look && std::fabs(x.at - at) < near1 && x.replay == s.replay && x.map == s.map) return;
	if (!to) {
		const Painter::Sheet sh = p.sheet(0);
		const int most = sh.cols ? sh.cols * sh.rows : 190;
		if (int(small_.size()) < most) small_.push_back(Small{}), to = &small_.back(), to->cell = int(small_.size()) - 1;
		else to = &*std::min_element(small_.begin(), small_.end(), [](const Small& a, const Small& b) { return a.used < b.used; });
	}
	if (!p.keep(ctx, 0, to->cell, cw, ch, from)) return;
	to->replay = s.replay, to->map = s.map, to->at = at, to->look = look, to->used = ms, smallNew_ = nearOld_ = true;
}

/** the picture that fits best: of this moment, with this look; until there is one, of another moment or how it looked before */
Desk::Bit Desk::bitOf(size_t scene, float replay) {
	if (!painter_ || small_.empty() || scene >= film_.scenes.size()) return {};
	if (nearOld_ || near_.size() != film_.scenes.size() || nearSmall_ != small_.size() || (nearPast_ != pastAt_ + past_.size() * 100 && !dirty_)) {
		nearOld_ = false, nearSmall_ = small_.size();
		if (nearPast_ != pastAt_ + past_.size() * 100 || looks1_.size() != film_.scenes.size()) {
			nearPast_ = pastAt_ + past_.size() * 100;
			looks1_.clear();
			for (const Scene& s : film_.scenes) looks1_.push_back(lookOf(s));
		}
		near_.assign(film_.scenes.size(), {});
		for (size_t k = 0; k < film_.scenes.size(); k++) {
			const Scene& s = film_.scenes[k];
			// (a picture that is another scene's own is not borrowed: two scenes of the same seconds, each with its look)
			const auto others = [&](unsigned look) { return look != looks1_[k] && std::find(looks1_.begin(), looks1_.end(), look) != looks1_.end(); };
			for (size_t i = 0; i < small_.size(); i++)
				if (!others(small_[i].look) && small_[i].at > s.from - .3f && small_[i].at < s.to + .3f && small_[i].replay == s.replay) near_[k].push_back({small_[i].at, small_[i].look, int(i)});
		}
	}
	const Near* best = nullptr;
	float d = 1e9f;
	for (const Near& n : near_[scene]) {
		const float q = std::fabs(n.at - replay) + (n.look == looks1_[scene] ? 0 : 1000);
		if (q < d) d = q, best = &n;
	}
	if (!best || best->i >= int(small_.size())) return {};
	Small& it = small_[size_t(best->i)];
	it.used = (long long)GetTickCount64();
	const Painter::Sheet sh = painter_->sheet(0);
	if (!sh.s) return {};
	const float w = 2048, h = 1536, x = float(it.cell % sh.cols * sh.cw), y = float(it.cell / sh.cols * sh.ch);
	return {sh.s, (x + .5f) / w, (y + .5f) / h, (x + sh.cw - .5f) / w, (y + sh.ch - .5f) / h};
}

void Desk::nextCard(ID3D11DeviceContext* ctx, Painter& p, ID3D11ShaderResourceView* color, ID3D11ShaderResourceView* depth, const View& v) {
	painter_ = &p;
	const size_t all = cardCount();
	const int live = cards_.live;
	cards_.live = -1;
	if (make_.on || playing_ || !color) return;
	if (cards_.german != german_) cards_.german = german_, cards_.done.clear();  // (its words are in the pictures)
	if (cards_.done.size() != all || cards_.of != file_) {
		// (made anew for another replay, once, while somebody looks at them)
		if (cards_.done.size() == all && (left_ == 1 || left_ == 2)) return;
		cards_.done.assign(all, false), cards_.of = file_, cards_.next = 0, cards_.moved = -1, cards_.wait = file_.empty() ? 0 : 40;
	}
	size_t i = size_t(cards_.next);
	// (the shelf that is open comes first)
	const size_t shelf = left_ == 3 ? cardWord(0) : left_ == 5 ? cardChange(0) : left_ == 4 ? cardPiece(0) : 0, behind = left_ == 3 ? cardChange(0) : left_ == 5 ? cardPiece(0) : left_ == 4 ? all : cardWord(0);
	for (size_t k = shelf; k < behind; k++)
		if (!cards_.done[k]) {
			if (i < shelf || i >= behind || cards_.done[i]) i = k;
			break;
		}
	// (the mouse has left it somewhere in its movement, perhaps before its word was there: once more as it rests)
	const bool rests = cards_.moved >= 0 && cards_.moved != live && size_t(cards_.moved) < all;
	const bool moves = !rests && live >= 0 && size_t(live) < all && cards_.done[size_t(live)];
	if (rests) {
		i = size_t(cards_.moved);
	} else if (moves) {
		i = size_t(live), cards_.moved = live;
	} else {
		if (std::find(cards_.done.begin(), cards_.done.end(), false) == cards_.done.end() || cards_.wait-- > 0) return;
		cards_.wait = 4;
		while (cards_.done[i % all]) i++;
		i %= all, cards_.next = int((i + 1) % all);
	}
	const auto look = [](const char* id) {
		for (auto& y : styles())
			if (!std::strcmp(y.id, id)) return y.look;
		return Look{};
	};
	const float time = moves ? std::fmod(float(GetTickCount64() % 1000000) / 1000.f, 4.f) : 2.f;
	Scene s, was;
	s.to = was.to = 4;
	Moment m;
	m.now = &s, m.u = time, m.clock = 1.1f + time, m.front = m.frontBefore = std::atan2(v.fwd.y, v.fwd.x) * 57.29578f;
	if (i >= cardPiece(0)) {
		const std::string id = pieceIds()[i - cardPiece(0)];
		const bool one = id.size() == 1;
		s.look = look("dark"), s.look.c2 = {.1f, .9f, 1}, s.look.c3 = {1, .3f, .75f};
		s.things = thingsOf(id, s.look, one || id == "tunnel" ? &v : nullptr, one ? (id == "0" || id == "1" ? 620.f : 1150.f) : 1500.f);
		if (one) s.things[0].yaw += id == "2" || id == "4" ? 0 : 28, s.things[0].spin = moves ? 60.f : 0;
	} else if (i >= cardChange(0)) {
		was.look = look("sunset"), s.look = look("aurora"), s.trans = int(i - cardChange(0));
		m.before = &was, m.uBefore = 2, m.t = moves ? std::min(1.f, std::fmod(time, 1.34f) / .95f) : s.trans == Flash ? .36f : .52f;
		if (s.trans == Cut && m.t < .5f) s.look = was.look;
	} else if (i >= cardWord(0)) {
		const WordCard& c = wordCards()[i - cardWord(0)];
		s.look = look(c.style), s.layers = {c.in(german_)};
	} else {
		s.look = styles()[i].look;
	}
	ID3D11ShaderResourceView* made = p.drawSmall(ctx, color, depth, v, m, 640, 400);
	if (made && !p.making() && p.keep(ctx, 1, int(i), 256, 160, made)) {
		cards_.done[i] = true;
		if (rests) cards_.moved = -1;
	}
}

Desk::Bit Desk::cardOf(size_t i) const {
	if (!painter_ || i >= cards_.done.size() || !cards_.done[i]) return {};
	const Painter::Sheet sh = painter_->sheet(1);
	if (!sh.s) return {};
	const float x = float(int(i) % sh.cols * sh.cw), y = float(int(i) / sh.cols * sh.ch);
	return {sh.s, (x + .5f) / 2048, (y + .5f) / 1024, (x + sh.cw - .5f) / 2048, (y + sh.ch - .5f) / 1024};
}

// ---------------------------------------------------------------- without a replay

void Desk::placeless(ID3D11DeviceContext* ctx, Painter& p) {
	constexpr int W = 1280, H = 800;
	if (!placeColor_) {
		if (!placing_.valid()) placing_ = std::async(std::launch::async, [] {
			Place q;
			arena(W, H, &q.v, &q.px, &q.depth, 0, false);
			return q;
		});
		if (placing_.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return;
		const Place q = placing_.get();
		placeView_ = q.v;
		ID3D11Device* dev = nullptr;
		ctx->GetDevice(&dev);
		const auto make = [&](const void* data, DXGI_FORMAT f, ID3D11ShaderResourceView** to) {
			D3D11_TEXTURE2D_DESC c{};
			c.Width = W, c.Height = H, c.MipLevels = c.ArraySize = 1, c.Format = f, c.SampleDesc.Count = 1, c.BindFlags = D3D11_BIND_SHADER_RESOURCE;
			const D3D11_SUBRESOURCE_DATA s{data, W * 4, 0};
			ID3D11Texture2D* t = nullptr;
			if (SUCCEEDED(dev->CreateTexture2D(&c, &s, &t))) dev->CreateShaderResourceView(t, nullptr, to), t->Release();
		};
		make(q.px.data(), DXGI_FORMAT_B8G8R8A8_UNORM, &placeColor_), make(q.depth.data(), DXGI_FORMAT_R32_FLOAT, &placeDepth_);
		dev->Release();
		if (!placeColor_) return;
	}
	nextCard(ctx, p, placeColor_, placeDepth_, placeView_);
}

void Desk::releaseSmall() {
	for (auto** s : {&placeColor_, &placeDepth_})
		if (*s) (*s)->Release(), *s = nullptr;
	if (leaving_) leaving_->Release(), leaving_ = nullptr;
	if (writing_.valid()) writing_.wait();
	painter_ = nullptr, small_.clear(), cards_ = Cards{};
}

// ---------------------------------------------------------------- kept for the next time

namespace {
std::filesystem::path fileOf(const std::filesystem::path& dir, const std::string& project) {
	unsigned long long h = 1469598103934665603ull;
	for (char c : plainPath(project)) h = (h ^ static_cast<unsigned char>(c)) * 1099511628211ull;
	char n[40];
	std::snprintf(n, sizeof n, "%016llx", h);
	return dir / "small" / n;
}
/** a picture as a JPEG; rows of BGRA */
bool writeJpg(const std::wstring& file, const unsigned char* px, UINT w, UINT h) {
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	IWICImagingFactory* wic = nullptr;
	if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic)))) return false;
	std::vector<unsigned char> rgb(size_t(w) * h * 3);
	for (size_t i = 0; i < size_t(w) * h; i++) std::memcpy(&rgb[i * 3], px + i * 4, 3);
	IWICStream* st = nullptr;
	IWICBitmapEncoder* enc = nullptr;
	IWICBitmapFrameEncode* fr = nullptr;
	WICPixelFormatGUID fmt = GUID_WICPixelFormat24bppBGR;
	const bool ok = SUCCEEDED(wic->CreateStream(&st)) && SUCCEEDED(st->InitializeFromFilename(file.c_str(), GENERIC_WRITE)) && SUCCEEDED(wic->CreateEncoder(GUID_ContainerFormatJpeg, nullptr, &enc)) && SUCCEEDED(enc->Initialize(st, WICBitmapEncoderNoCache)) &&
	                SUCCEEDED(enc->CreateNewFrame(&fr, nullptr)) && SUCCEEDED(fr->Initialize(nullptr)) && SUCCEEDED(fr->SetSize(w, h)) && SUCCEEDED(fr->SetPixelFormat(&fmt)) && SUCCEEDED(fr->WritePixels(h, w * 3, UINT(rgb.size()), rgb.data())) && SUCCEEDED(fr->Commit()) && SUCCEEDED(enc->Commit());
	for (IUnknown* u : {static_cast<IUnknown*>(fr), static_cast<IUnknown*>(enc), static_cast<IUnknown*>(st), static_cast<IUnknown*>(wic)})
		if (u) u->Release();
	return ok;
}
bool readJpg(const std::wstring& file, std::vector<unsigned char>* px, int* w, int* h) {
	CoInitializeEx(nullptr, COINIT_MULTITHREADED);
	IWICImagingFactory* wic = nullptr;
	if (FAILED(CoCreateInstance(CLSID_WICImagingFactory, nullptr, CLSCTX_INPROC_SERVER, IID_PPV_ARGS(&wic)))) return false;
	IWICBitmapDecoder* dec = nullptr;
	IWICBitmapFrameDecode* fr = nullptr;
	IWICFormatConverter* cv = nullptr;
	UINT W = 0, H = 0;
	bool ok = SUCCEEDED(wic->CreateDecoderFromFilename(file.c_str(), nullptr, GENERIC_READ, WICDecodeMetadataCacheOnLoad, &dec)) && SUCCEEDED(dec->GetFrame(0, &fr)) && SUCCEEDED(wic->CreateFormatConverter(&cv)) &&
	          SUCCEEDED(cv->Initialize(fr, GUID_WICPixelFormat32bppBGRA, WICBitmapDitherTypeNone, nullptr, 0, WICBitmapPaletteTypeCustom)) && SUCCEEDED(cv->GetSize(&W, &H)) && W == 2048 && H <= 1536;
	if (ok) px->resize(size_t(W) * H * 4), ok = SUCCEEDED(cv->CopyPixels(nullptr, W * 4, UINT(px->size()), px->data()));
	*w = int(W), *h = int(H);
	for (IUnknown* u : {static_cast<IUnknown*>(cv), static_cast<IUnknown*>(fr), static_cast<IUnknown*>(dec), static_cast<IUnknown*>(wic)})
		if (u) u->Release();
	return ok;
}
}  // namespace

void Desk::sweepSmall(ID3D11DeviceContext* ctx, Painter& p) {
	painter_ = &p;
	const long long ms = (long long)GetTickCount64();
	// ---- to the disk: copied, taken from the graphics card some pictures later, written beside the game
	const auto begin = [&] {
		ID3D11Texture2D* t = p.sheetTexture(0);
		if (!t || small_.empty() || leaving_) return;
		D3D11_TEXTURE2D_DESC d{};
		t->GetDesc(&d);
		d.Usage = D3D11_USAGE_STAGING, d.BindFlags = 0, d.CPUAccessFlags = D3D11_CPU_ACCESS_READ;
		ID3D11Device* dev = nullptr;
		ctx->GetDevice(&dev);
		if (SUCCEEDED(dev->CreateTexture2D(&d, nullptr, &leaving_))) ctx->CopyResource(leaving_, t), leavingWhat_ = small_, leavingAge_ = 0, leavingOf_ = smallOf_, leavingTall_ = smallTall_;
		dev->Release();
		smallNew_ = false, smallSaved_ = ms;
	};
	if (smallLoad_) {
		if (smallNew_ && !smallOf_.empty()) begin();
		smallLoad_ = smallNew_ = false, nearOld_ = true, small_.clear(), smallOf_ = film_.name, smallTall_ = film_.tall;
		reading_ = std::async(std::launch::async, [file = fileOf(dataDir(), film_.name)] {
			Kept k;
			std::ifstream f(file.wstring() + L".json", std::ios::binary);
			const Json j = Json::parse(std::string((std::istreambuf_iterator<char>(f)), {}));
			if (!j["of"].isArray() || !readJpg(file.wstring() + L".jpg", &k.px, &k.w, &k.h)) return k;
			k.tall = j["tall"].asBool(true);
			for (const Json& o : j["of"].items()) {
				Small s;
				s.replay = o[size_t(0)].str(""), s.map = o[size_t(1)].str(""), s.at = float(o[size_t(2)].asNumber(0)), s.look = unsigned(o[size_t(3)].asNumber(0)), s.cell = o[size_t(4)].asInt(0);
				k.what.push_back(s);
			}
			return k;
		});
	}
	if (smallOf_ != film_.name && small_.empty() == false) smallOf_ = film_.name, smallNew_ = true;  // it has another name now
	if (smallOf_.empty()) smallOf_ = film_.name;
	if (reading_.valid() && reading_.wait_for(std::chrono::seconds(0)) == std::future_status::ready) {
		const Kept k = reading_.get();
		if (!k.what.empty() && k.tall == film_.tall && p.fill(ctx, 0, k.tall ? 90 : 160, k.tall ? 160 : 90, k.px.data(), k.w, k.h)) small_ = k.what, smallTall_ = k.tall, nearOld_ = true;
	}
	if (smallNew_ && !playing_ && !make_.on && ms - smallAt_ > 1500 && ms - smallSaved_ > 6000) begin();
	if (leaving_ && ++leavingAge_ > 4 && !(writing_.valid() && writing_.wait_for(std::chrono::seconds(0)) != std::future_status::ready)) {
		D3D11_MAPPED_SUBRESOURCE m{};
		const HRESULT r = ctx->Map(leaving_, 0, D3D11_MAP_READ, leavingAge_ < 60 ? D3D11_MAP_FLAG_DO_NOT_WAIT : 0, &m);
		if (r == DXGI_ERROR_WAS_STILL_DRAWING) return;
		if (SUCCEEDED(r)) {
			const int cw = leavingTall_ ? 90 : 160, ch = leavingTall_ ? 160 : 90, cols = 2048 / cw;
			int rows = 1;
			for (const Small& s : leavingWhat_) rows = std::max(rows, s.cell / cols + 1);
			std::vector<unsigned char> px(size_t(2048) * 4 * size_t(rows * ch));
			for (int y = 0; y < rows * ch; y++) std::memcpy(&px[size_t(y) * 8192], static_cast<unsigned char*>(m.pData) + size_t(y) * m.RowPitch, 8192);
			ctx->Unmap(leaving_, 0);
			writing_ = std::async(std::launch::async, [px = std::move(px), h = rows * ch, what = leavingWhat_, tall = leavingTall_, file = fileOf(dataDir(), leavingOf_)] {
				std::error_code ec;
				std::filesystem::create_directories(file.parent_path(), ec);
				if (!writeJpg(file.wstring() + L".tmp", px.data(), 2048, UINT(h))) return;
				Json j = Json::object(), all = Json::array();
				for (const Small& s : what) {
					Json o = Json::array();
					o.push(s.replay), o.push(s.map), o.push(double(s.at)), o.push(double(s.look)), o.push(s.cell);
					all.push(o);
				}
				j.set("v", 1), j.set("tall", tall), j.set("of", all);
				std::filesystem::rename(file.wstring() + L".tmp", file.wstring() + L".jpg", ec);
				std::ofstream(file.wstring() + L".json", std::ios::binary) << j.dump();
				// (only for the projects somebody works on: the oldest go)
				std::vector<std::pair<std::filesystem::file_time_type, std::filesystem::path>> old;
				for (auto& f : std::filesystem::directory_iterator(file.parent_path(), ec))
					if (f.path().extension() == L".jpg") old.push_back({f.last_write_time(ec), f.path()});
				std::sort(old.begin(), old.end());
				for (size_t i = 0; i + 24 < old.size(); i++) std::filesystem::remove(old[i].second, ec), std::filesystem::remove(old[i].second.replace_extension(L".json"), ec);
			});
		}
		leaving_->Release(), leaving_ = nullptr;
	}
}

}  // namespace montage
