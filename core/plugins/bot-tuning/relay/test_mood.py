"""Tests of the bots' mood (mood.py), no game needed."""

import os
import random
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import mood as M  # noqa: E402
import rules as R  # noqa: E402


class Match:
    """You (0) and a mate bot (1) against two bots (2, 3)."""

    def __init__(self, own=(1, 2, 3), **o):
        self.m = M.Mood("en", "many", random.Random(4), **o)
        self.own, self.now, self.left, self.phase = set(own), 100.0, 120.0, "active"
        self.goals, self.saves, self.demos, self.dead, self.said = [0] * 4, [0] * 4, [0] * 4, {}, []
        self.run(0.2)

    def world(self):
        cars = [R.Car(i, 0 if i < 2 else 1, human=i == 0, x=i * 300.0, demolished=self.dead.get(i, 0) > self.now, demos=self.demos[i],
                      goals=self.goals[i], saves=self.saves[i], name=f"p{i}") for i in range(4)]
        return R.World(cars=cars, left=self.left, phase=self.phase, ball=(0.0, 4500.0, 93.0, 0, 0, 0),
                       scores=(self.goals[0] + self.goals[1], self.goals[2] + self.goals[3]))

    def run(self, seconds, phase=None):
        self.phase = phase or self.phase
        end = self.now + seconds
        while self.now < end - 1e-9:
            self.now += 0.1
            self.said += self.m.update(self.world(), self.own, self.now)
        return self

    def goal(self, who, soon=False):
        if soon:
            self.run(0.2, "kickoff").run(3, "active")
        self.goals[who] += 1
        return self.run(0.2)

    def demo(self, who, by):
        self.dead[who], self.demos[by] = self.now + 3.0, self.demos[by] + 1
        return self.run(3.5)


class Moods(unittest.TestCase):
    def test_calm_without_anything(self):
        m = Match().run(60)
        self.assertEqual([m.m.of(i) for i in (1, 2, 3)], [0, 0, 0])
        self.assertEqual(m.said, [])

    def test_a_goal_at_zero_hurts_and_it_passes(self):
        m = Match()
        m.left = 0.0
        m.goal(0)
        self.assertLess(m.m.of(2), -30)
        self.assertGreater(m.m.of(1), 5)
        m.run(90)
        self.assertEqual(m.m.of(2), 0)

    def test_kickoff_goals_in_a_row_tilt_and_a_tilted_bot_is_slower(self):
        m = Match()
        for _ in range(4):
            m.goal(0, soon=True)
        self.assertLess(m.m.of(2), M.TILT)
        self.assertGreater(m.m.lag(2), 0.0)
        self.assertLessEqual(m.m.lag(2), 0.2)
        self.assertTrue(any(i in (2, 3) for i, _ in m.run(5).said), "it is heard")

    def test_three_demolitions_in_a_row_count_a_goal_of_its_own_ends_it(self):
        a, b = Match(), Match()
        for m in (a, b):
            m.demo(2, 0).demo(2, 0)
        b.goal(2)
        two = a.m.of(2)
        a.demo(2, 0)
        b.demo(2, 0)
        self.assertLess(a.m.of(2), two - 12)
        self.assertGreater(b.m.of(2), 10)

    def test_the_last_game_is_not_forgotten(self):
        m = Match(starts={"p2": -60, "p3": 500, "p9": 3})
        self.assertLess(m.m.of(2), -55)
        self.assertLessEqual(m.m.of(3), 80)
        self.assertEqual(m.m.of(1), 0)
        self.assertEqual(set(m.m.result(m.world())), {"p1", "p2", "p3"})

    def test_a_tilted_bot_hunts_now_and_then_a_calm_one_never(self):
        m = Match(starts={"p2": -80})
        hits = calm = 0
        for _ in range(600):
            m.run(0.1)
            m.m.v[2] = -80.0
            hits += m.m.hunt(m.world(), 2, m.now) is not None
            calm += m.m.hunt(m.world(), 3, m.now) is not None
        self.assertGreater(hits, 10)
        self.assertLess(hits, 250)
        self.assertEqual(calm, 0)

    def test_bro_skip(self):
        def match(own_goal_watched):
            m = Match()
            m.goal(0).run(10 if own_goal_watched else 3, "replay").run(3, "countdown").run(20, "active")
            for _ in range(2):
                m.goal(2).run(2, "replay").run(3, "countdown").run(20, "active")
            m.goal(0).run(12, "replay")
            return [line for i, line in m.said if line in M.LINES["skip"]["en"]]
        self.assertEqual(len(match(True)), 1)
        self.assertEqual(match(False), [])


if __name__ == "__main__":
    unittest.main()
