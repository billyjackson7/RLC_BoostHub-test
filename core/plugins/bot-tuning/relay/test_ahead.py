"""The match a few ticks further on (ahead.py)."""
import math
import os
import random
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    import rlbot.flat as flat
except ImportError:          # not the hub's Python
    flat = None

import ahead as A  # noqa: E402


def axes(pitch, yaw, roll):
    cp, sp, cy, sy, cr, sr = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw), math.cos(roll), math.sin(roll)
    return (cp * cy, cp * sy, sp), (-cr * sp * cy - sr * sy, -cr * sp * sy + sr * cy, cp * cr)


class Turning(unittest.TestCase):
    def test_a_spin_there_and_back_is_no_spin(self):
        rnd = random.Random(3)
        for _ in range(300):
            r = (rnd.uniform(-1.5, 1.5), rnd.uniform(-3.1, 3.1), rnd.uniform(-3.1, 3.1))
            w = [rnd.uniform(-5.5, 5.5) for _ in range(3)]
            back = A.turned(*A.turned(*r, w, 0.05), [-x for x in w], 0.05)
            for a, b in zip(axes(*r), axes(*back)):
                for x, y in zip(a, b):
                    self.assertAlmostEqual(x, y, places=5)

    def test_on_the_ground_a_car_turns_by_its_yaw(self):
        p, y, r = A.turned(0.0, 1.0, 0.0, (0.0, 0.0, 2.0), 0.1)
        self.assertAlmostEqual(y, 1.2)
        self.assertAlmostEqual(p, 0.0)
        self.assertAlmostEqual(r, 0.0)
        self.assertEqual(A.turned(0.1, 0.2, 0.3, (0.0, 0.0, 0.0), 0.1), (0.1, 0.2, 0.3))


class Leading(unittest.TestCase):
    def test_what_a_decision_takes_makes_the_ticks(self):
        self.assertEqual([A.Lead(ms).ticks for ms in (None, 0, 5, 9, 17, 26, 500)], [1, 1, 1, 2, 3, 4, A.MOST])

    def test_it_follows_the_slow_quarter_a_step_at_a_time(self):
        lead = A.Lead(9)
        for i in range(A.WINDOW * 2):
            lead.answered(34.0 if i % 4 == 0 else 1.0)
            if i == A.WINDOW:
                self.assertEqual(lead.ticks, 3)
        self.assertEqual(lead.ticks, 4)
        for i in range(A.WINDOW * 6):
            lead.answered(6.0 if i % 4 == 0 else 1.0)
        self.assertEqual(lead.ticks, 1)


@unittest.skipIf(flat is None, "needs the rlbot package (run with the hub's bundled Python)")
class States(unittest.TestCase):
    def packet(self):
        v = flat.Vector3
        cars = [flat.PlayerInfo(physics=flat.Physics(v(0, 0, 17), flat.Rotator(0, 0, 0), v(1200, 0, 0), v(0, 0, 1)), air_state=flat.AirState.OnGround,
                                demolished_timeout=-1.0, name="ground", boost=33.0),
                flat.PlayerInfo(physics=flat.Physics(v(0, 0, 500), flat.Rotator(0, 0, 0), v(0, 1200, 0), v()), air_state=flat.AirState.InAir,
                                demolished_timeout=-1.0, name="air"),
                flat.PlayerInfo(physics=flat.Physics(v(1, 2, 3), flat.Rotator(0, 0, 0), v(900, 900, 900), v()), air_state=flat.AirState.InAir,
                                demolished_timeout=2.0, name="gone")]
        ball = flat.BallInfo(physics=flat.Physics(v(0, 0, 93), flat.Rotator(), v(0, 600, 0), v()))
        return flat.CorePacket(flat.GamePacket(players=cars, balls=[ball], match_info=flat.MatchInfo(frame_num=77))).pack()

    def test_everything_goes_on_along_its_path(self):
        out = flat.CorePacket.unpack(A.Ahead(flat).message(self.packet(), 12)).message
        ground, air, gone = out.players
        self.assertAlmostEqual(ground.physics.location.x, 120.0, places=3)
        self.assertAlmostEqual(ground.physics.location.z, 17.0, places=3)
        self.assertAlmostEqual(ground.physics.rotation.yaw, 0.1, places=5)
        self.assertAlmostEqual(air.physics.location.z, 500 - 3.25, places=3)
        self.assertAlmostEqual(air.physics.velocity.z, -65.0, places=3)
        self.assertEqual((gone.physics.location.x, gone.physics.location.y), (1.0, 2.0), "a car that is not there does not move")
        self.assertAlmostEqual(out.balls[0].physics.location.y, 60.0, places=3)
        self.assertGreaterEqual(out.balls[0].physics.location.z, 92.7, "never through the floor")
        self.assertEqual((ground.name, ground.boost, out.match_info.frame_num), ("ground", 33.0, 77))

    def test_nothing_to_do_changes_no_byte(self):
        body = self.packet()
        self.assertIs(A.Ahead(flat).message(body, 0), body)


if __name__ == "__main__":
    unittest.main()
