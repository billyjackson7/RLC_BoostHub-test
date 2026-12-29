"""Tests of the players' attributes (attrs.py and what rules.py makes of them), no game needed."""

import math
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import attrs as A  # noqa: E402
import chat as C  # noqa: E402
import rules as R  # noqa: E402
from test_rules import DOWN, UP, car, world  # noqa: E402

BALL_UP = (0.0, 2500.0, R.BALL_RADIUS, 0.0, 0.0, 0.0)


def rules(**attrs):
    return R.Rules(R.Config(), A.Style(attrs))


class Values(unittest.TestCase):
    def test_nothing_or_nonsense_is_neutral(self):
        for raw in (None, {}, [], "x", {"off": "a", "def": None}, {"off": float("nan")}):
            s = A.Style(raw)
            self.assertFalse(s.on)
            self.assertEqual((s.push, s.cover, s.demo, s.talk, s.obey), (0.0, None, 0.0, 1.0, 1.0))
        self.assertEqual(A.Style({"off": 99}).off, A.LIMIT)


class InTheRules(unittest.TestCase):
    def test_offence_goes_where_a_neutral_bot_leaves_the_ball(self):
        # a bot team-mate is a little ahead: neutral leaves it to him, an attacker goes too
        cars = [car(0, human=True, x=-3500.0, y=-4000.0), car(1, x=300.0, y=-100.0, speed=1400.0), car(2, y=1100.0, speed=1400.0)]
        w = world(cars, BALL_UP)
        self.assertEqual(rules().decide(w, 1).rule, "yield")
        self.assertIsNone(rules(off=8).decide(w, 1))
        # the ball that is the person's stays the person's, whoever the bot is
        cars = [car(0, human=True, y=1500.0, speed=1400.0), car(1, x=300.0, y=-500.0, speed=1400.0), car(3, team=1, y=5000.0, yaw=DOWN)]
        self.assertEqual(rules(off=10).decide(world(cars, BALL_UP), 1).rule, "yield")

    def test_defence_keeps_the_last_man_back(self):
        cars = [car(0, human=True, x=0.0, y=2300.0, speed=1000.0), car(1, x=1500.0, y=600.0, yaw=0.0, speed=800.0)]
        ball = (0.0, 3200.0, R.BALL_RADIUS, 0.0, 0.0, 0.0)
        self.assertIsNone(rules().decide(world(cars, ball), 1))
        ov = rules(**{"def": 8}).decide(world(cars, ball), 1)
        self.assertEqual(ov.rule, "cover")
        # with somebody behind him he plays on, and near our goal the bot defends as it knows
        behind = cars + [car(2, x=0.0, y=-3000.0)]
        self.assertIsNone(rules(**{"def": 8}).decide(world(behind, ball), 1))
        self.assertIsNone(rules(**{"def": 8}).decide(world(cars, (0.0, -3000.0, R.BALL_RADIUS, 0.0, 0.0, 0.0)), 1))

    def test_a_demo_only_with_a_mate_on_the_ball_and_one_at_the_back_and_not_for_long(self):
        def scene(t):
            return world([car(0, human=True, x=2500.0, y=2300.0, speed=1000.0, yaw=0.0), car(1, y=0.0, speed=1500.0, boost=80.0),
                          car(2, x=-1000.0, y=-3500.0), car(3, team=1, x=0.0, y=900.0, yaw=DOWN, speed=300.0)],
                         (3000.0, 2500.0, R.BALL_RADIUS, 0.0, 0.0, 0.0), t=t)
        self.assertIsNone(rules().decide(scene(10.0), 1))
        r = rules(dem=8)
        ov = r.decide(scene(10.0), 1)
        self.assertEqual(ov.rule, "demo")
        self.assertTrue(ov.set["boost"])
        self.assertIsNone(r.decide(scene(10.0 + R.DEMO_TIME[1] + 0.1), 1), "no endless chase")
        self.assertIsNone(r.decide(scene(10.0 + R.DEMO_TIME[1] + 0.5), 1), "and a rest after it")
        self.assertIsNotNone(r.decide(scene(10.0 + R.DEMO_TIME[1] + R.DEMO_REST[0] + 0.2), 1))
        # who is only a little that way picks his moments, somebody with 10 more turns further for one (issue 179)
        aside = world([car(0, human=True, x=2500.0, y=2300.0, speed=1000.0, yaw=0.0), car(1, y=0.0, speed=900.0, boost=20.0),
                       car(2, x=-1000.0, y=-3500.0), car(3, team=1, x=-900.0, y=1100.0, yaw=DOWN, speed=0.0)],
                      (3000.0, 2500.0, R.BALL_RADIUS, 0.0, 0.0, 0.0), t=10.0)
        self.assertIsNone(rules(dem=2).decide(aside, 1))
        self.assertEqual(rules(dem=10).decide(aside, 1).rule, "demo")

    def test_communication(self):
        def said(com):
            s = A.Style({"com": com})
            return sum(1 for i in range(600) if C.Chatter("en", "normal", seed=i, talk=s.talk).say("got_it", 100.0))
        self.assertGreater(said(8), said(0) * 1.2)
        self.assertLess(said(-8), said(0) * 0.8)
        self.assertEqual(A.Style({"com": 8}).obey, 1.0)
        self.assertAlmostEqual(A.Style({"com": -8}).obey, 0.6)


if __name__ == "__main__":
    unittest.main()
