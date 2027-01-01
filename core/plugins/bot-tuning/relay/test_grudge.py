"""Tests of the opponents' grudges (grudge.py), no game needed."""

import os
import random
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

import grudge as G  # noqa: E402
import rules as R  # noqa: E402


class Match:
    """You (0) and a mate bot (1) against two bots (2, 3)."""

    def __init__(self, amount="many", own=(1, 2, 3), lang="en"):
        self.g = G.Grudge(lang, amount, random.Random(4))
        self.own, self.now, self.left = set(own), 100.0, 120.0
        self.demos, self.goals, self.dead, self.said = [0] * 4, [0] * 4, {}, []
        self.run(0.2)

    def run(self, seconds):
        end = self.now + seconds
        while self.now < end - 1e-9:
            self.now += 0.05
            cars = [R.Car(i, 0 if i < 2 else 1, human=i == 0, demolished=self.dead.get(i, 0) > self.now, demos=self.demos[i],
                          goals=self.goals[i], name=f"p{i}") for i in range(4)]
            self.said += [(i, line) for i, line, _ in self.g.update(R.World(cars=cars, left=self.left), self.own, self.now)]

    def demo(self, by, who, after=4.0):
        self.dead[who] = self.now + 3.0
        self.run(0.1)                       # the count may come a moment later than the car is gone
        self.demos[by] += 1
        self.run(after)


class GrudgeTest(unittest.TestCase):
    def test_twice_then_even(self):
        m = Match()
        m.demo(2, 0)
        self.assertEqual(m.said, [], "once is no grudge")
        m.demo(2, 0)
        self.assertEqual(m.said, [(2, "Oops!")], "said although your car is gone at that moment")
        m.demo(0, 2)
        self.assertEqual(m.said[1:], [(2, "Okay.")])
        m.demo(0, 2)
        m.demo(2, 0)
        self.assertEqual(len(m.said), 2, "even: it starts from the beginning")

    def test_two_bots_once_each_is_nothing(self):
        m = Match()
        m.demo(2, 0)
        m.demo(3, 0)
        m.demo(0, 2)
        self.assertEqual(m.said, [])

    def test_too_late_or_the_other_one(self):
        m = Match()
        m.demo(2, 0)
        m.demo(2, 0)
        m.demo(0, 3)
        self.assertEqual(len(m.said), 1, "the wrong one")
        m.run(30.0)
        m.demo(0, 2)
        self.assertEqual(len(m.said), 1, "not right after")

    def test_mates_never(self):
        m = Match()
        for _ in range(4):
            m.demo(1, 2)
            m.demo(2, 1)
        self.assertEqual(m.said, [], "bots among themselves")

    def test_zero_seconds(self):
        m = Match()
        m.goals[0] += 1
        m.run(4.0)
        self.assertEqual(m.said, [], "a goal with time on the clock")
        m.left = 0.0
        m.goals[1] += 1
        m.run(3.0)
        self.assertEqual(m.said, [], "a bot's goal")
        m.goals[0] += 1
        m.run(3.0)
        self.assertEqual([x[1] for x in m.said], ["No way!", "Calculated."])
        self.assertEqual({x[0] for x in m.said}, {2, 3})
        m.left = None                       # overtime, no limit: there is no 0:00
        m.goals[0] += 1
        m.run(3.0)
        self.assertEqual(len(m.said), 2)

    def test_only_for_its_own_and_off(self):
        a, b, off = Match(own=(2,)), Match(own=(3,)), Match(amount="off")
        for m in (a, b, off):
            m.left = 0.0
            m.goals[0] += 1
            m.run(3.0)
        self.assertEqual(sorted(a.said + b.said), sorted([(3, "No way!"), (2, "Calculated.")]))
        self.assertEqual(off.said, [])
        d = Match(lang="de")
        d.demo(3, 0)
        d.demo(3, 0)
        self.assertEqual(d.said, [(3, "Ups!")])


if __name__ == "__main__":
    unittest.main()
