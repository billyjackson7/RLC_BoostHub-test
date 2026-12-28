// Decals of the player's own on the cars in Rocket League, and the looks of the others in a match (game thread, from
// tick() and once a picture).
//
// A car's skin is a material of its own (the mesh's Materials[BodyAsset.SkinMaterialIndex], a MaterialInstanceConstant
// the game makes for every car). Without a decal of Rocket League's it has two textures of interest: "Diffuse", the
// colours where the car is not painted, and "Skin", whose red says where it is painted in the team's colour. So a decal
// is two pictures: its colours, and a mask that is black where the decal is solid. See-through is the car's own paint.
// Both are textures the game makes itself (Texture2DDynamic.Create) and puts on itself (SetTextureParameterValue);
// nothing of the game's files or code is touched, and the next car the game makes has its own skin again.
//
// Every car the game makes anew (a goal, a demolition, another arena) needs its decal again: looked at once a picture
// by comparing three pointers a car, everything else only when one of them changed.
//
// Never in an online match: only free play, a match this PC hosts, and a match together (coop_game.cpp) we joined.
#include "imgui.h"

#include "anim_gpu.h"
#include "plugin.h"
#include "util.h"

#include <cstring>
#include <fstream>

#include "bakkesmod/wrappers/includes.h"

namespace rlcc {

namespace {
constexpr uint64_t kRootSet = 0x4000;       // Object.ObjectFlags: the game's garbage collection leaves it alone
constexpr size_t kObjectFlags = 0x10;
constexpr uint8_t kBGRA = 2;                // EPixelFormat.PF_A8R8G8B8
constexpr int64_t kForgetMs = 3 * 60 * 1000;  // a decal nobody wore for this long is given back
constexpr size_t kMaxPics = 10;
constexpr int kTries = 6;

struct RawArray {
	const void* data = nullptr;
	int32_t count = 0, max = 0;
};

/** the file, read and taken apart beside the game: 16 MB from a disk and two passes over 4 million pixels */
std::vector<uint8_t> loadFile(const std::string& file) {
	std::vector<uint8_t> f;
	std::ifstream in(fromUtf8(file), std::ios::binary);
	if (!in) return f;
	in.seekg(0, std::ios::end);
	const std::streamoff size = in.tellg();
	if (size <= 0 || size >= 64 * 1024 * 1024) return f;
	f.resize(static_cast<size_t>(size));
	in.seekg(0);
	in.read(reinterpret_cast<char*>(f.data()), size);
	if (!in) f.clear();
	return f;
}
wraps::Pixels loadPixels(wraps::Ref ref, std::shared_ptr<wraps::Skin> skin) {
	wraps::Pixels p = wraps::compose(loadFile(ref.file), skin.get(), ref.all, ref.finish && !wraps::ownAccent(skin.get()));
	if (!p.ok || !ref.moves()) return p;
	// one that moves: what is wrong with its recipe only takes the movement away (moves->why goes into the log)
	auto m = std::make_shared<anim::Moves>(ref.design.empty() ? anim::read(loadFile(ref.anim)) : anim::readDesign(loadFile(ref.design)));
	if (m->any()) anim::withMap(*m, ref.map.empty() ? nullptr : anim::readMap(loadFile(ref.map)));
	if (m->any()) {
		m->cover = wraps::paintOf(skin.get(), ref.all);
		m->coverSide = m->cover.empty() ? 0 : wraps::kSide / 2;
		// the shaders are made here: that takes a moment
		m->program = anim::program(*m);
		if (!m->program->ok()) m->tracks.clear(), m->design.reset(), m->why = m->program->why;
	}
	if (m->any()) {
		int side = m->design ? static_cast<int>(m->design->side) : wraps::kSide;
		if (ref.halfSize) side = std::min(side, wraps::kSide / 2);
		for (; p.colourSide > side; p.colourSide /= 2) p.colour = wraps::halved(p.colour, p.colourSide);
		if (ref.halfSize) p.mask = wraps::halved(p.mask, p.maskSide), p.maskSide /= 2;
	}
	p.moves = std::move(m);
	return p;
}
}  // namespace

/** the list of the game's objects (it grows and moves): found by any car in the arena and its player */
uobj::ObjectList RLCareerCore::freshList(uobj::ObjectList had) {
	ServerWrapper sw = gameWrapper->GetCurrentGameState();
	if (sw.IsNull()) return had;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	for (int i = 0; i < cars.Count(); i++) {
		CarWrapper car = cars.Get(i);
		PriWrapper pri = car.IsNull() ? PriWrapper(0) : car.GetPRI();
		if (pri.IsNull()) continue;
		const uobj::ObjectList now = uobj::findObjectList(reinterpret_cast<void*>(car.memory_address), reinterpret_cast<void*>(pri.memory_address));
		return now.data ? now : had;
	}
	return had;
}

uobj::FName RLCareerCore::gameName(const char* text) {
	auto it = names_.find(text);
	if (it == names_.end()) {
		uobj::FName n;
		n.index = gameWrapper->GetFNameIndexByString(text);
		it = names_.emplace(text, n).first;
	}
	return it->second;
}

/** one of the two textures of a decal, made by the game; nullptr when it cannot be */
void* RLCareerCore::makeTexture(const std::vector<uint8_t>& bgra, bool colours, int side, bool drawable) {
	if (!wrapMaker_) {
		if (wrapMakerSought_) return nullptr;
		wrapObjects_ = freshList({});
		if (!wrapObjects_.data) return nullptr;
		wrapMakerSought_ = true;
		for (void* o : reflect_->allOf(wrapObjects_, "Texture2DDynamic"))
			if (reflect_->name(o).rfind("Default__", 0) == 0) wrapMaker_ = o;
		if (!wrapMaker_) logLine("BoostHub: this Rocket League gives no way to make a texture: decals of your own do not show");
	}
	if (!wrapMaker_) return nullptr;
	uint8_t p[32] = {};  // int width, int height, byte format, bool resolve target; then the texture
	memcpy(p, &side, 4), memcpy(p + 4, &side, 4);
	p[8] = kBGRA;
	p[12] = drawable ? 1 : 0;  // one the graphics card can draw into (the game calls that a resolve target)
	if (!reflect_->call(wrapMaker_, "Create", p, sizeof p)) return nullptr;
	void* tex = nullptr;
	memcpy(&tex, p + 16, sizeof tex);
	if (!tex || !reflect_->isA(tex, "Texture2DDynamic")) return nullptr;
	// ours until we give it back: a car that is gone for a moment must not take it along
	uint64_t flags = 0;
	if (uobj::get(tex, kObjectFlags, &flags)) flags |= kRootSet, uobj::write(static_cast<uint8_t*>(tex) + kObjectFlags, &flags, sizeof flags);
	if (!colours) {
		const int at = reflect_->property(tex, "SRGB");  // a mask is numbers, not colours
		uint32_t bits = 0;
		if (at > 0 && uobj::get(tex, static_cast<size_t>(at), &bits)) bits &= ~1u, uobj::write(static_cast<uint8_t*>(tex) + at, &bits, sizeof bits);
	}
	uint8_t q[32] = {};  // int mip, then the bytes (an array the game only reads)
	RawArray a;
	a.data = bgra.data();
	a.count = a.max = static_cast<int32_t>(bgra.size());
	memcpy(q + 8, &a, sizeof a);
	if (!reflect_->call(tex, "UpdateMip", q, sizeof q)) {
		dropTexture(tex);
		return nullptr;
	}
	return tex;
}

/** is this texture still what we made? We hold it (kRootSet), so the game leaves it alone: a look at the thing itself
 *  is enough, and a memory that is something else by now never counts as it */
bool RLCareerCore::alive(void* object) {
	uint64_t flags = 0;
	return object && uobj::get(object, kObjectFlags, &flags) && (flags & kRootSet) && reflect_->className(object) == "Texture2DDynamic";
}

void RLCareerCore::dropTexture(void* tex) {
	uint64_t flags = 0;
	if (alive(tex) && uobj::get(tex, kObjectFlags, &flags)) flags &= ~kRootSet, uobj::write(static_cast<uint8_t*>(tex) + kObjectFlags, &flags, sizeof flags);
}

/** the textures of a decal, or nullptr while they are on their way (or will never be) */
RLCareerCore::WrapPic* RLCareerCore::wrapPic(const wraps::Ref& ref, int64_t now) {
	WrapPic& w = wrapPics_[ref.key()];
	w.usedAt = now;
	// the game may have cleared its house in the meantime (it must not: they are held): never a pointer that is not one
	if (w.colour && (!alive(w.colour) || !alive(w.mask))) animDrop(w), w.colour = w.mask = nullptr, w.pixels = wraps::Pixels{}, w.tries++;
	if (w.colour) return &w;
	if (w.failed) return nullptr;
	if (!w.pixels.ok) {
		if (!w.loading.valid()) {
			// the car's own skin first: what is see-through, and the windows, come from there
			const auto own = wrapSkins_.find(ref.body);
			if (own == wrapSkins_.end() || !own->second.done) return nullptr;
			w.startedAt = now;
			w.loading = std::async(std::launch::async, loadPixels, ref, own->second.skin);  // (waited for when the plugin goes)
			return nullptr;
		}
		if (w.loading.wait_for(std::chrono::seconds(0)) != std::future_status::ready) return nullptr;
		w.pixels = w.loading.get();
		if (w.pixels.ok) return nullptr;  // the textures come with the next pictures
		w.failed = true;
		logLine("BoostHub: the picture of a decal could not be read: " + ref.file);
		return nullptr;
	}
	if (!wrapMaker_ && !wrapMakerSought_ && !freshList({}).data) return nullptr;  // no car in the arena yet: that is no failed try
	// one texture a picture: each is 16 MB on its way to the graphics card
	if (!w.mask) {
		w.mask = makeTexture(w.pixels.mask, false, w.pixels.maskSide);
		if (!w.mask && ++w.tries >= kTries) w.failed = true;
		return nullptr;
	}
	const bool moves = w.pixels.moves && w.pixels.moves->any();
	w.colour = makeTexture(w.pixels.colour, true, w.pixels.colourSide, moves);
	if (!w.colour) {
		if (++w.tries >= kTries) w.failed = true;
		return nullptr;
	}
	if (moves) w.moves = w.pixels.moves, w.madeAt = now;
	else if (w.pixels.moves) logLine("BoostHub: a decal that moves stands still: " + (w.pixels.moves->why.empty() ? std::string("it shows nowhere") : w.pixels.moves->why));
	w.finish = w.pixels.finish;
	if (ref.finish && !w.finish) logLine("BoostHub: this car has accent colour of its own, the decal stays without its finish");
	w.pixels = wraps::Pixels{};
	igMoves(600);
	logLine("BoostHub: a decal of your own is ready (" + std::to_string(now - w.startedAt) + " ms after it was asked for)");
	return &w;
}

/**
 * The skin of a car as the game made it, read back from the graphics card once (pictures_game.cpp). It is asked of the
 * car's own file, above what this one car wears: there is neither a decal of the game nor one of ours in it.
 * What is read while the game still loads can be all zeros (skinEmpty), and every decal on that car was black until the
 * game was closed. So it counts once it is no blank and came back the same twice.
 * A car that does not give it in a few seconds is painted without.
 */
void RLCareerCore::learnSkin(void* mesh, void* skin, int body, int64_t now) {
	WrapSkin& s = wrapSkins_[body];
	if (s.done) return;
	if (!s.since) s.since = now;
	if (!s.skin) s.skin = std::make_shared<wraps::Skin>();
	// this car's material < (a decal of the game <) the body's own
	const auto fileOf = [](void* o) {
		void* outer = nullptr;
		return o && uobj::get(o, uobj::kOuter, &outer) ? outer : nullptr;
	};
	void* const decal = fileOf(reflect_->object(mesh, "SkinAsset"));
	void* own = reflect_->object(skin, "Parent");
	for (int up = 0; up < 3 && own && decal && fileOf(own) == decal; up++) own = reflect_->object(own, "Parent");
	if (!own || !reflect_->isA(own, "MaterialInstanceConstant")) own = skin;
	const char* params[2] = {"Diffuse", "Skin"};
	wraps::Raw* into[2] = {&s.skin->colour, &s.skin->mask};
	bool all = true;
	for (int k = 0; k < 2; k++) {
		const std::string key = "skin" + std::to_string(body) + (k ? "m" : "c");
		if (s.sure[k]) continue;
		if (!s.asked[k]) {
			all = false;
			if (now < s.againAt[k]) continue;
			const uobj::FName name = gameName(params[k]);
			uint8_t ask[24] = {};
			memcpy(ask, &name, sizeof name);
			void* tex = nullptr;
			if (reflect_->call(own, "GetTextureParameterValue", ask, sizeof ask)) memcpy(&tex, ask + 8, sizeof tex);
			if (tex && reflect_->className(tex) == "Texture2D") s.asked[k] = skinWanted(tex, key, now - s.since > 1500);
		} else {
			wraps::Raw got;
			if (skinTaken(key, &got)) {
				const bool blank = wraps::blank(got);
				if (blank) {
					const std::string at = skinEmpty();
					if (!s.early) logLine("BoostHub: the skin of car " + std::to_string(body) + " came back empty (" + at + "): read once more");
					s.early = true;
				}
				s.sure[k] = !blank && got.w == into[k]->w && got.kind == into[k]->kind && got.bytes == into[k]->bytes;
				if (!s.sure[k]) *into[k] = std::move(got), s.asked[k] = false, s.againAt[k] = now + 250;
			}
			all = all && s.sure[k];
		}
	}
	if (all) {
		s.done = true;
		logLine("BoostHub: the skin of car " + std::to_string(body) + " is known (" + std::to_string(s.skin->colour.w) + " / " + std::to_string(s.skin->mask.w) + " px, " + std::to_string(now - s.since) + " ms)");
	} else if (now - s.since > 4000) {
		s.done = true;
		s.skin.reset();
		logLine("BoostHub: the skin of car " + std::to_string(body) + " could not be read: decals go on without it");
	}
}

/** the material of a car's skin, made by the game for this very car; nullptr while there is none */
void* RLCareerCore::skinOf(void* mesh) {
	void* body = reflect_->object(mesh, "BodyAsset");
	const int at = body ? reflect_->property(body, "SkinMaterialIndex") : -1;
	int32_t index = 0;
	if (at <= 0 || !uobj::get(body, static_cast<size_t>(at), &index)) return nullptr;
	const std::vector<void*> materials = reflect_->objects(mesh, "Materials");
	if (index < 0 || index >= static_cast<int32_t>(materials.size())) return nullptr;
	void* skin = materials[static_cast<size_t>(index)];
	// one of the game's own files would change every car, for good
	return reflect_->isA(skin, "MaterialInstanceConstant") && madeByGame(skin) ? skin : nullptr;
}

/** decals nobody wears any more go back to the game */
void RLCareerCore::wrapsForget(int64_t now, bool all) {
	for (auto it = wrapPics_.begin(); it != wrapPics_.end();) {
		const WrapPic& w = it->second;
		const bool busy = w.loading.valid() && w.loading.wait_for(std::chrono::seconds(0)) != std::future_status::ready;
		if (all || (!busy && (now - w.usedAt > kForgetMs || (wrapPics_.size() > kMaxPics && now - w.usedAt > 5000)))) {
			animDrop(it->second);
			dropTexture(w.colour);
			dropTexture(w.mask);
			it = wrapPics_.erase(it);
		} else ++it;
	}
}

/** whose car wears what: the player's own by where they are, the others by their name */
const wraps::Ref* RLCareerCore::wrapFor(PriWrapper pri, bool mine) {
	const int team = pri.GetTeamNum() == 1 ? 1 : 0;
	const wraps::Pair* p = nullptr;
	if (mine) {
		if (where_ == Where::Freeplay) p = liveOn_ ? &liveWrap_ : freePri_ ? &freeWrap_ : nullptr;
		else if (matchLook_ && matchLook_->pri == pri.memory_address) p = &matchLook_->wrap;
	}
	if (!p) {
		for (const std::vector<wraps::Look>& list : crewLooks_) {
			if (list.empty()) continue;
			UnrealStringWrapper n = pri.GetPlayerName();
			const wraps::Look* l = n.IsNull() ? nullptr : wraps::find(list, toUtf8(n.ToWideString()));
			if (l && l->wrap.any()) return l->wrap.side[team].hash.empty() ? nullptr : &l->wrap.side[team];
		}
		return nullptr;
	}
	// a preview shows one team's look on whichever team the car stands
	const wraps::Ref& r = p->side[mine && liveOn_ && where_ == Where::Freeplay ? (liveWrapOrange_ ? 1 : 0) : team];
	return r.hash.empty() ? nullptr : &r;
}

bool RLCareerCore::wrapsAllowed() {
	if (!uobjReady()) return false;
	if (where_ == Where::Freeplay || where_ == Where::Offline) return true;
	return where_ == Where::Online && coopRole_ == "join" && coopPhase_ == "joined";  // a friend's match, not Rocket League's servers
}

/**
 * The exact colours of somebody's preset on their car: a team mate, a friend, and on a friend's PC the host's and one's
 * own. The players' lists only hold the nearest swatch of the team's colours. Each PC paints the cars it shows, so in a
 * match together everybody sees the same. The player's own car in a match of this PC is tintCar's (live.cpp).
 */
void RLCareerCore::tintOther(void* mesh, PriWrapper pri, bool mine, WrapCar& w) {
	if (where_ == Where::Freeplay || w.tints >= 10) return;  // something keeps changing it: left alone
	if (mine && matchLook_ && matchLook_->pri == pri.memory_address) return;
	const int team = pri.GetTeamNum();
	if (team != 0 && team != 1) return;
	UnrealStringWrapper n = pri.GetPlayerName();
	if (n.IsNull()) return;
	const std::string name = toUtf8(n.ToWideString());
	const wraps::Colours* c = nullptr;
	for (int k = 1; k >= 0 && !c; k--)  // a friend before a team mate of the same name, as in crewTick
		if (const wraps::Look* l = wraps::find(crewLooks_[k], name)) c = &l->colours[team];
	if (!c || !c->on) return;
	const int teamAt = reflect_->property(mesh, "TeamColorOverride"), customAt = reflect_->property(mesh, "CustomColorOverride");
	float has[8] = {};
	const uint8_t* m = static_cast<const uint8_t*>(mesh);
	if (teamAt <= 0 || customAt <= 0 || !uobj::read(m + teamAt, has, 16) || !uobj::read(m + customAt, has + 4, 16)) return;
	if (memcmp(has, c->team, 16) == 0 && memcmp(has + 4, c->custom, 16) == 0) return;
	w.tints++;
	setColours(mesh, c->team, c->custom);
}

/** every car in sight wears its decal and its colours: called once a picture, cheap while nothing changed */
void RLCareerCore::wrapsFrame(int64_t now) {
	const bool wanted = freeWrap_.any() || liveWrap_.any() || (matchLook_ && matchLook_->wrap.any()) || crewWraps_ || (crewColours_ && where_ != Where::Freeplay);
	if (!wanted || !wrapsAllowed()) {
		if (!wrapCars_.empty()) wrapCars_.clear();
		return;
	}
	ServerWrapper sw = gameWrapper->GetCurrentGameState();
	if (sw.IsNull()) return;
	PriWrapper me = localPri();
	const bool look = now >= wrapLookAt_;  // everything is looked at again five times a second
	if (look) wrapLookAt_ = now + 200;
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	const int count = std::min(cars.Count(), 16);
	for (int i = 0; i < count; i++) {
		CarWrapper car = cars.Get(i);
		if (car.IsNull()) continue;
		void* c = reinterpret_cast<void*>(car.memory_address);
		void* mesh = reflect_->object(c, "CarMesh");
		if (!mesh) continue;
		WrapCar& w = wrapCars_[car.memory_address];
		w.seenAt = now;
		if (!look && w.mesh == mesh && !w.waiting) continue;
		PriWrapper pri = car.GetPRI();
		if (pri.IsNull()) continue;
		const bool mine = !me.IsNull() && me.memory_address == pri.memory_address;
		const wraps::Ref* worn = wrapFor(pri, mine);
		wraps::Ref own;
		if (worn && worn->moves()) own = animRef(*worn, mine), worn = &own;
		const wraps::Ref* ref = worn;
		if (w.mesh != mesh) w.tints = 0;
		w.mesh = mesh;
		if (crewColours_) tintOther(mesh, pri, mine, w);  // before the decal: where that is see-through the paint shows
		w.waiting = false;
		w.wears.clear();
		if (!ref || car.GetLoadoutBody() != ref->body) continue;
		void* skin = skinOf(mesh);
		if (!skin) {
			w.waiting = now - w.firstAt < 5000;  // its parts are not all there yet
			continue;
		}
		learnSkin(mesh, skin, ref->body, now);
		WrapPic* pic = wrapPic(*ref, now);
		if (!pic) {
			w.waiting = wrapPics_[ref->key()].failed ? false : true;
			continue;
		}
		if (paintCar(skin, *pic)) w.wears = ref->key();
		else w.waiting = now - w.firstAt < 5000;
	}
	if (look)
		for (auto it = wrapCars_.begin(); it != wrapCars_.end();) it = now - it->second.seenAt > 2000 ? wrapCars_.erase(it) : std::next(it);
}

/** the decal's textures into the skin of a car; true when they are on (now, or already) */
bool RLCareerCore::paintCar(void* skin, const WrapPic& pic) {
	bool ok = true;
	for (const auto& [param, tex] : {std::pair<const char*, void*>{"Diffuse", pic.colour}, {"Skin", pic.mask}}) {
		const uobj::FName name = gameName(param);
		uint8_t ask[24] = {};  // the name, the texture that comes back, yes or no
		memcpy(ask, &name, sizeof name);
		void* now = nullptr;
		if (reflect_->call(skin, "GetTextureParameterValue", ask, sizeof ask)) memcpy(&now, ask + 8, sizeof now);
		if (now == tex) continue;
		uint8_t set[16] = {};
		memcpy(set, &name, sizeof name), memcpy(set + 8, &tex, sizeof tex);
		ok = reflect_->call(skin, "SetTextureParameterValue", set, sizeof set) && ok;
	}
	if (!pic.finish) return ok;
	// where the decal is half see-through the paint under it would turn to the accent colour: on the skin alone (not the
	// mesh: wheels and the rest keep theirs) that is the paint's. The game sets it again when the car's colours change
	const uobj::FName paint = gameName("TeamColor"), name = gameName("CustomColor");
	uint8_t want[32] = {}, ask[32] = {};  // the name, the colour that comes back, yes or no
	memcpy(want, &paint, sizeof paint), memcpy(ask, &name, sizeof name);
	if (!reflect_->call(skin, "GetVectorParameterValue", want, sizeof want)) return ok;
	if (reflect_->call(skin, "GetVectorParameterValue", ask, sizeof ask) && memcmp(ask + 8, want + 8, 4 * sizeof(float)) == 0) return ok;
	uint8_t set[32] = {};
	memcpy(set, &name, sizeof name), memcpy(set + 8, want + 8, 4 * sizeof(float));
	return reflect_->call(skin, "SetVectorParameterValue", set, sizeof set) && ok;
}

/** is this object one the game made while it runs (it lives in the "Transient" package or in the car), not one of a file? */
bool RLCareerCore::madeByGame(void* object) {
	void* outer = nullptr;
	if (!uobj::get(object, uobj::kOuter, &outer) || !outer) return false;
	void* linker = nullptr;
	return uobj::get(object, 0x28, &linker) && !linker;  // Object.Linker: the file it was loaded from
}

// ------------------------------------------------------------------ the others' looks

/** "crew-look" { list: [{ name, also, code, wrap }], from: "friends" | nothing, paint: only the decals } */
void RLCareerCore::handleCrewLook(const Json& c) {
	const bool friends = c["from"].str() == "friends";
	const int k = friends ? 1 : 0;
	crewLooks_[k] = wraps::readLooks(c["list"]);
	crewPaintOnly_[k] = c["paint"].asBool();
	crewDone_.clear();
	crewAt_ = nowMs();
	crewWraps_ = crewColours_ = false;
	for (const auto& list : crewLooks_)
		for (const wraps::Look& l : list) crewWraps_ = crewWraps_ || l.wrap.any(), crewColours_ = crewColours_ || l.colours[0].on || l.colours[1].on;
	for (auto& kv : wrapCars_) kv.second.tints = 0;
	logLine("BoostHub: looks of " + std::to_string(crewLooks_[k].size()) + (friends ? " friend(s)" : " team mate(s)"));
}

/**
 * The others' presets in a match this PC hosts, once for every player object: written where the game keeps a player's
 * parts, then one fresh car, as for the player's own (live.cpp). The match file has dressed the bots already; what it
 * cannot say (topper, antenna, exact parts of Rocket League's own bots) comes from here, and a friend's whole preset:
 * this PC is the server, so everybody sees it.
 */
void RLCareerCore::crewTick(int64_t now) {
	if (crewLooks_[0].empty() && crewLooks_[1].empty()) return;
	if (where_ != Where::Offline) {
		// (the list comes before its match: it waits a while in the menu)
		if (!wrapsAllowed() && now - crewAt_ > 10 * 60 * 1000) crewLooks_[0].clear(), crewLooks_[1].clear(), crewWraps_ = crewColours_ = false;
		crewDone_.clear();
		return;
	}
	if (!uobjReady() || gameWrapper->IsInOnlineGame()) return;
	ServerWrapper sw = gameWrapper->GetGameEventAsServer();
	if (sw.IsNull() || matchOver(sw)) return;
	crewAt_ = now;
	PriWrapper me = localPri();
	ArrayWrapper<CarWrapper> cars = sw.GetCars();
	for (int i = 0; i < cars.Count(); i++) {
		CarWrapper car = cars.Get(i);
		if (car.IsNull()) continue;
		PriWrapper pri = car.GetPRI();
		if (pri.IsNull() || (!me.IsNull() && pri.memory_address == me.memory_address)) continue;
		const int team = pri.GetTeamNum();
		if ((team != 0 && team != 1) || crewDone_.count(pri.memory_address)) continue;
		UnrealStringWrapper n = pri.GetPlayerName();
		if (n.IsNull()) continue;
		const std::string name = toUtf8(n.ToWideString());
		for (int k = 1; k >= 0; k--) {
			const wraps::Look* l = crewPaintOnly_[k] ? nullptr : wraps::find(crewLooks_[k], name);
			const auto code = l && !l->code.empty() ? decodeLoadout(l->code) : std::nullopt;
			if (!code) continue;
			CodeTeam look = team == 1 && code->orange ? *code->orange : code->blue;
			if (l->wrap.plain(team)) look.items[1] = CodeItem{};  // no decal of Rocket League's under the own one
			const int r = dressPlayer(car, pri, team, look);
			if (r == 0) break;  // the player's lists are not there yet: the next tick
			crewDone_.insert(pri.memory_address);
			if (r == 2) logLine("BoostHub: " + name + " drives your preset");
			return;  // one fresh car a tick
		}
	}
}

}  // namespace rlcc
