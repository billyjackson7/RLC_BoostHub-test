// The mechanics training (src/mech.h) without Rocket League: RocketSim drives it through this, step for step
// (scripts/mechanics/). One line in, one line out.
//
//   start <lesson> <mode 0-4> <slow> <side> <demo 0|1> <stage> [ball x y z [its speed 3]]  -> spot x y z yaw speed bx by bz ballIs boost air vx vy vz f(3) u(3) side track
//   s <dt> <pos 3> <vel 3> <w 3> <f 3> <r 3> <u 3> <wheels> <touch> <ball 3> <ball's speed 3> <hit> <in: throttle steer pitch yaw roll jump boost slide>
//        -> i <8 inputs> <phase> <step> <frozen> <pace> <over> <clean> <fault> <time> <jump flip cancel roll land end> <off> <second turn fly touch shot> <nose>
//           <ball held> <ball thrown> <its speed then, else its place 3> <grades> <side> <the ring: x y> <boost asked for>
//   tune <aim off under closer flat rest soon lo hi reach up wait brake room jump carry(3) start pop pull lead>     -> ok
//   state                                                          -> the progress as JSON
#include "mech.h"

#include <cstdio>
#include <cstdlib>
#include <iostream>
#include <sstream>

using namespace rlcc;
using namespace rlcc::mech;

int main() {
	Trainer t;
	int64_t now = 1000;
	double ms = 0;
	std::string line;
	while (std::getline(std::cin, line)) {
		std::istringstream is(line);
		std::string what;
		is >> what;
		if (what == "start") {
			std::string id;
			int mode = 4, slow = 35, side = 1, demo = 0, stage = 0;
			is >> id >> mode >> slow >> side >> demo >> stage;
			int track = -1;
			if (const size_t at = id.find('#'); at != std::string::npos) track = std::atoi(id.c_str() + at + 1), id.resize(at);
			t = Trainer{};
			t.settings.mode = static_cast<Mode>(mode), t.settings.slow = slow, t.settings.side = side, t.settings.wait = 3;
			const int l = std::max(0, lessonById(id));
			t.progress(l).stage = stage;
			t.start(l, now);
			if (demo) t.key(Key::Demo, now);
			for (int i = 0; i < 200 && track >= 0 && t.spot().track != track; i++) t.key(demo ? Key::Demo : Key::Restart, now), demo ? (void)(t.demo() || t.key(Key::Demo, now)) : (void)0;
			V3 b, w = t.spot().ballVel;
			if (is >> b.x >> b.y >> b.z) is >> w.x >> w.y >> w.z, t.moveBall(b, w);
			const Spot& s = t.spot();
			std::printf("spot %g %g %g %g %g %g %g %g %d %g %d %g %g %g %g %g %g %g %g %g %d %d\n", s.pos.x, s.pos.y, s.pos.z, s.yaw, s.speed, s.ball.x, s.ball.y, s.ball.z, static_cast<int>(s.ballIs), s.boost, s.air ? 1 : 0, s.vel.x, s.vel.y, s.vel.z, s.f.x, s.f.y, s.f.z, s.u.x, s.u.y, s.u.z, s.side, s.track);
			now += 1000;
			In go;
			go.throttle = t.current().move == Move::Half ? -1.f : 1.f, go.boost = true;
			t.frame(now, go);
		} else if (what == "s") {
			Look k;
			In in;
			int hit = 0, j = 0, b = 0, h = 0;
			is >> k.dt >> k.pos.x >> k.pos.y >> k.pos.z >> k.vel.x >> k.vel.y >> k.vel.z >> k.w.x >> k.w.y >> k.w.z >> k.f.x >> k.f.y >> k.f.z >> k.r.x >> k.r.y >> k.r.z >>
			    k.u.x >> k.u.y >> k.u.z >> k.wheels >> k.touch >> k.ball.x >> k.ball.y >> k.ball.z >> k.ballVel.x >> k.ballVel.y >> k.ballVel.z >> hit >> in.throttle >> in.steer >> in.pitch >> in.yaw >> in.roll >> j >> b >> h;
			k.hit = hit != 0, in.jump = j != 0, in.boost = b != 0, in.slide = h != 0;
			ms += k.dt * 1000;
			t.frame(now + static_cast<int64_t>(ms), in);
			const In o = t.waits() ? In{} : t.step(k, in);
			const Verdict& v = t.judge().verdict();
			const Marks& m = t.judge().marks();
			std::printf("i %g %g %g %g %g %d %d %d %d %d %d %g %d %d %d %g %g %g %g %g %g %g %g ", o.throttle, o.steer, o.pitch, o.yaw, o.roll, o.jump, o.boost, o.slide, static_cast<int>(t.phase()),
			            static_cast<int>(t.now()), t.waits() ? 1 : 0, t.pace(), v.over ? 1 : 0, v.clean ? 1 : 0, static_cast<int>(v.fault), v.time + (v.goal ? 1000.f : 0.f), m.jump, m.flip, m.cancel, m.roll, m.land, m.end, m.off);
			V3 push;
			const bool thrown = t.takeThrow(&push);
			if (!thrown) push = t.spot().ball;
			std::printf("%g %g %g %g %g %g %d %d %g %g %g ", m.second, m.turn, m.fly, m.touch, m.shot, m.nose, t.ballHeld(k.hit) ? 1 : 0, thrown ? 1 : 0, push.x, push.y, push.z);
			for (int i = 0; i < kSteps; i++) std::printf("%d", static_cast<int>(v.grade[i]));
			const Want w = t.want();
			std::printf(" %d %g %g %d\n", t.side(), w.stick ? w.x : 0.f, w.stick ? w.y : 0.f, w.boost ? 1 : 0);
		} else if (what == "tune") {
			// the numbers of the flip reset's pilot, for the search (reset.py)
			Tune& u = tune();
			is >> u.aim >> u.off >> u.under >> u.closer >> u.flat >> u.rest >> u.soon >> u.lo >> u.hi >> u.reach >> u.up >> u.wait >> u.brake >> u.room >> u.jump >> u.carry[0] >> u.carry[1] >> u.carry[2] >> u.start >> u.pop >> u.pull >> u.lead;
			std::printf("ok\n");
		} else if (what == "state") {
			std::printf("%s\n", t.json().dump().c_str());
		}
		std::fflush(stdout);
	}
	return 0;
}
