import json
import math
import os
import tempfile
import unittest
from types import SimpleNamespace

import items as I
import rules as R

GOAL_Y = 5120.0


def world(ball, *cars, time=20.0, live=True):
    return R.World(time=time, live=live, ball=ball, cars=cars)


def me(x, y, yaw=math.pi / 2, team=0):
    return R.Car(1, team, x=x, y=y, yaw=yaw)


class ItemsTest(unittest.TestCase):
    def test_punching_glove_shoots_at_their_goal_only(self):
        w = world((0, 3000, 100, 0, 0, 0))
        self.assertGreater(I.worth("haymaker", w, me(0, 2000)), 0.9)
        self.assertEqual(I.worth("haymaker", w, me(0, 4000, yaw=-math.pi / 2)), 0.0, "towards the own goal")
        self.assertEqual(I.worth("haymaker", w, me(0, 0)), 0.0, "too far")
        # the same seen from orange
        self.assertGreater(I.worth("haymaker", world((0, -3000, 100, 0, 0, 0)), me(0, -2000, yaw=-math.pi / 2, team=1)), 0.9)

    def test_plunger_never_pulls_the_ball_at_the_own_goal(self):
        behind = world((0, -4000, 300, 0, -900, 0))
        self.assertEqual(I.worth("plunger", behind, me(0, -2500)), 1.0, "the ball is between us and our goal: back with it")
        self.assertEqual(I.worth("plunger", world((0, 2000, 300, 0, 0, 0)), me(0, 500)), 0.0)

    def test_freezer_stops_a_shot(self):
        self.assertEqual(I.worth("freezer", world((200, -3500, 300, 0, -2200, 0)), me(0, -4000)), 1.0)
        self.assertEqual(I.worth("freezer", world((0, 3000, 300, 0, 1500, 0)), me(0, 0)), 0.0, "never our own shot")
        self.assertEqual(I.worth("freezer", world((0, -500, 300, 0, -2400, 0)), me(0, -3500)), 1.0, "a shot from the middle")
        foe = R.Car(2, 1, x=100, y=-1800)
        self.assertGreater(I.worth("freezer", world((0, -2000, 100, 0, 0, 0), foe), me(0, -4600)), 0.7, "their ball in our half")

    def test_items_against_cars_need_one_in_reach(self):
        far = R.Car(2, 1, x=0, y=4800)
        near = R.Car(2, 1, x=300, y=900)
        ball = (300, 1200, 100, 0, 0, 0)
        for item in ("boot", "disruptor"):
            self.assertEqual(I.worth(item, world(ball, far), me(0, -1000)), 0.0)
            self.assertEqual(I.worth(item, world(ball, near), me(0, 0)), 1.0)
        self.assertEqual(I.worth("swapper", world(ball, near), me(0, -2500)), 1.0)
        self.assertEqual(I.worth("swapper", world(ball, R.Car(2, 1, x=0, y=-3000)), me(200, 1000)), 0.0, "our place is better")

    def play(self, hand, item, ball, car, seconds, start=0.0, live=True, others=()):
        """the times the button goes down; the item is gone 0.3 s after a press that hits"""
        out, down = [], False
        t = start
        while t < start + seconds:
            p = hand.press(item, world(ball, car, *others, time=t, live=live), car)
            if p and not down:
                out.append(round(t - start, 2))
            down = p
            t += 1 / 30
        return out

    def test_a_good_moment_is_used_at_once_a_bad_one_waits(self):
        shot, car = (0, 3000, 100, 0, 0, 0), me(0, 2000)
        t = self.play(I.Hand(1.0, 1), "RumbleItem.Haymaker", shot, car, 3)
        self.assertTrue(t and t[0] < 1.2, t)
        wrong = me(0, 4000, yaw=-math.pi / 2)
        self.assertEqual(self.play(I.Hand(1.0, 1), "RumbleItem.Haymaker", shot, wrong, 40), [], "an own goal is never worth it")

    def test_an_item_is_not_kept_for_ever_and_the_weaker_wait_less(self):
        # the magnet beside the ball in the own half: nice to have, no more
        ball, car = (0, -3000, 100, 0, 0, 0), me(0, -3900)
        foe = R.Car(2, 1, x=0, y=-2500)
        t1 = self.play(I.Hand(1.0, 1), "x.Magnetizer", ball, car, 30, others=(foe,))
        t0 = self.play(I.Hand(0.0, 1), "x.Magnetizer", ball, car, 30, others=(foe,))
        self.assertTrue(8 < t1[0] < 17, t1)
        self.assertLess(t0[0], t1[0])

    def test_power_ups_that_last_are_used_on_the_way_to_the_ball(self):
        ball, foe = (0, 2500, 100, 0, 0, 0), R.Car(2, 1, x=0, y=5000)
        for item in ("powerhitter", "spike"):
            car = me(0, 1200)
            self.assertGreater(I.worth(item, world(ball, car, foe), car), 0.5, item)
            self.assertEqual(I.worth(item, world(ball, car, foe), me(0, 3500, yaw=-math.pi / 2)), 0.0, f"{item}: towards the own goal")
            t = self.play(I.Hand(1.0, 1), item, ball, car, 12, others=(foe,))
            self.assertTrue(t and t[0] < 9.0, (item, t))

    def test_after_ten_seconds_the_next_halfway_moment_is_taken(self):
        foe = R.Car(2, 1, x=0, y=1500)
        for item, ball, car in (("swapper", (0, 2000, 100, 0, 0, 0), me(0, 700)), ("plunger", (0, 2000, 100, 0, 0, 0), me(0, 200)),
                                ("tornado", (0, 1400, 100, 0, 0, 0), me(0, 500)), ("freezer", (0, 2000, 100, 0, 0, 0), me(0, -1000)),
                                ("haymaker", (700, 1200, 100, 0, 0, 0), me(0, 100, yaw=math.pi / 4))):
            t = self.play(I.Hand(1.0, 1), item, ball, car, 14, others=(foe,))
            self.assertTrue(t and 5.0 < t[0] < 11.0, (item, t))

    def test_nothing_is_pressed_without_an_item_or_before_the_kickoff(self):
        shot, car = (0, 3000, 100, 0, 0, 0), me(0, 2000)
        self.assertEqual(self.play(I.Hand(), None, shot, car, 5), [])
        self.assertEqual(self.play(I.Hand(), "x.Haymaker", shot, car, 5, live=False), [])

    def test_a_press_that_hit_nothing_is_tried_again_but_not_spammed(self):
        t = self.play(I.Hand(1.0, 1), "x.Haymaker", (0, 3000, 100, 0, 0, 0), me(0, 2000), 6)
        self.assertGreater(len(t), 3)
        self.assertTrue(all(b - a >= I.AGAIN for a, b in zip(t, t[1:])), t)

    def test_an_unnamed_item_is_only_pressed_when_it_suits_nearly_all(self):
        foe = R.Car(2, 1, x=200, y=3300)
        good, wrong = me(0, 2500), me(0, 3500, yaw=-math.pi / 2)
        self.assertGreater(I.worth("unknown", world((0, 3000, 100, 0, 0, 0), good, foe), good), 0.9)
        self.assertEqual(I.worth("unknown", world((0, 3000, 100, 0, 0, 0), wrong, foe), wrong), 0.0, "towards the own goal")
        far = me(0, 0)
        self.assertEqual(I.worth("unknown", world((0, 3000, 100, 0, 0, 0), far, foe), far), 0.0)
        keeper = me(0, -4800)
        self.assertEqual(I.worth("unknown", world((100, -3500, 300, 0, -2200, 0), keeper, foe), keeper), 1.0, "a shot at our goal")

    def test_the_games_names_for_the_power_ups(self):
        for kind, own, item in (("SpecialPickup_BallFreeze_TA", "", "freezer"), ("SpecialPickup_GrapplingHook_TA", "", "grapplinghook"),
                                ("SpecialPickup_BallVelcro_TA", "", "spike"), ("SpecialPickup_BallLasso_TA", "", "plunger"),
                                ("SpecialPickup_CarSpring_TA", "", "boot"), ("SpecialPickup_BallSpring_TA", "", "haymaker"),
                                ("SpecialPickup_BoostOverride_TA", "", "disruptor"), ("SpecialPickup_New_TA", "", "unknown"), ("", "", "")):
            self.assertEqual(I.kind_of(kind, own), item, kind)
        # the boot and the punching glove are one class: what they were made from tells them apart, and without that neither
        # is guessed (a boot takes a car, the glove the ball)
        both = "SpecialPickup_BallCarSpring_TA"
        self.assertEqual(I.kind_of(both, "SpecialPickup_CarSpring"), "boot")
        self.assertEqual(I.kind_of(both, "SpecialPickup_BallSpring"), "haymaker")
        self.assertEqual(I.kind_of(both, ""), "unknown")

    def plugin(self, box, at, *cars):
        with open(os.path.join(box, "rumble.json"), "w", encoding="utf-8") as f:
            json.dump({"v": 1, "at": at, "cars": list(cars)}, f)

    def test_the_plugin_names_the_item(self):
        with tempfile.TemporaryDirectory() as box:
            now = [1000.0]
            held = I.Held(box, clock=lambda: now[0])
            car = lambda name, x, kind, used=False: {"name": name, "team": 0, "x": x, "y": 0, "kind": kind, "own": "", "used": used}  # noqa: E731
            self.plugin(box, 900000.0, car("Nico", 0, "SpecialPickup_Swapper_TA"))
            held.ask()
            asked = os.listdir(os.path.join(box, "to-game"))
            self.assertEqual(len(asked), 1)
            held.look()
            self.assertIsNone(held.of("Nico", 0), "from the match before")
            now[0] += 1
            self.plugin(box, 1001000.0, car("J\u00f6sh.", 0, "SpecialPickup_BallFreeze_TA"), car("Nico", 3000, ""), car("Bot", 5000, "SpecialPickup_Tornado_TA", True))
            os.utime(os.path.join(box, "rumble.json"), ns=(1, 2))
            held.look()
            self.assertEqual(held.of("J\u00f6sh.", 0), "freezer")
            self.assertEqual(held.of("[GG] Josh. | Tester", 0), "freezer", "without clan tag, crew role and accents")
            self.assertIsNone(held.of("Joshua", 0), "nobody has placed it: nothing is pressed")
            self.assertEqual(held.of("Nico", 0), "", "it has none")
            self.assertEqual(held.of("Bot", 0), "", "at work already")
            self.assertIsNone(held.of("Nico", 1), "nobody of that team")
            held.ask()
            self.assertEqual(len(os.listdir(os.path.join(box, "to-game"))), 1, "asked once")

    def written(self, held, ms, *cars):
        held.cars, held.at = list(cars), ms

    def test_a_car_the_file_has_no_name_for_is_found_by_where_it_stands(self):
        now = [1000.0]
        held = I.Held(None, clock=lambda: now[0])
        car = lambda name, x, kind, team=1: {"name": name, "team": team, "x": x, "y": 0, "kind": kind, "own": "", "used": False}  # noqa: E731
        swapper, tornado = "SpecialPickup_Swapper_TA", "SpecialPickup_Tornado_TA"
        a, b, c = R.Car(3, 1, x=0, name="\u3086\u308a"), R.Car(4, 1, x=512, name="B | Tester"), R.Car(0, 0, x=0, name="C")
        self.written(held, 999900.0, car("Slider", 0, swapper), car("B", 512, tornado), car("C", 0, "", 0))
        self.assertIsNone(held.of(a.name, 1, 3))
        held.pair([a, b, c], standing=True)
        self.assertEqual(held.whose, {3: "Slider"}, "only the car without its name")
        self.assertEqual(held.of(a.name, 1, 3), "swapper")
        self.assertEqual(held.of(b.name, 1, 4), "tornado", "by its name, wherever it is")
        # in play a placed car stays who it is, whoever is where
        self.written(held, 999900.0, car("Slider", 3000, swapper), car("Other", 0, tornado))
        held.pair([a])
        self.assertEqual(held.of(a.name, 1, 3), "swapper")
        # the next kickoff may say otherwise
        held.pair([a], standing=True)
        self.assertEqual(held.of(a.name, 1, 3), "tornado")

    def test_in_play_only_an_unknown_car_is_placed_and_never_beside_another(self):
        now = [1000.0]
        held = I.Held(None, clock=lambda: now[0])
        car = lambda name, x: {"name": name, "team": 1, "x": x, "y": 0, "kind": "SpecialPickup_Swapper_TA", "own": "", "used": False}  # noqa: E731
        two = lambda x, y: [R.Car(3, 1, x=x, name="?"), R.Car(4, 1, x=y, name="!")]  # noqa: E731
        self.written(held, 999900.0, car("B", 0), car("A", 600))
        held.pair(two(30, 630))
        self.assertEqual(held.whose, {}, "two cars close together")
        self.written(held, 999900.0, car("B", 0), car("A", 3000))
        now[0] += 1
        held.pair(two(100, 2900))
        self.assertEqual(held.whose, {}, "an old file says nothing about where they are now")
        now[0] -= 1
        held.pair(two(100, 2900))
        self.assertEqual(held.whose, {3: "B", 4: "A"})
        # two of one name in the file: neither is placed, nothing is pressed
        held.whose.clear()
        self.written(held, 999900.0, car("Bot", 0), car("Bot", 3000))
        held.pair([R.Car(3, 1, x=0, name="Bot"), R.Car(4, 1, x=3000, name="Bot")], standing=True)
        self.assertIsNone(held.of("Bot", 1, 3))

    def test_without_the_plugin_nothing_is_pressed(self):
        """no folder, an empty one (an older plugin), a file of an earlier match, half a file: no press, no error"""
        shot, car = (0, 3000, 100, 0, 0, 0), me(0, 2000)
        at = SimpleNamespace(location=SimpleNamespace(x=0.0, y=2000.0))
        # (RLBot's countdown at 0: the car holds one, and that is all anybody knows)
        p = SimpleNamespace(rumble_item=None, name="A", team=0, time_until_next_item=0.0, max_time_until_next_item=10.0, physics=at)
        mine = {"name": "A", "team": 0, "x": 0, "y": 2000, "kind": "SpecialPickup_BallSpring_TA", "own": "", "used": False}
        with tempfile.TemporaryDirectory() as box:
            for what in ("no folder", "older plugin", "earlier match", "half a file", "not what it should be"):
                now = [5000.0]
                if what == "earlier match":
                    self.plugin(box, 1000.0, mine)
                elif what == "half a file":
                    with open(os.path.join(box, "rumble.json"), "w") as f:
                        f.write('{"v": 1, "at": 5001')
                elif what == "not what it should be":
                    with open(os.path.join(box, "rumble.json"), "w") as f:
                        f.write('[1, 2]')
                hands = I.Hands({"skill": 1.0}, 3, I.Held(None if what == "no folder" else box, clock=lambda: now[0]))
                for k in range(900):
                    now[0] += 1 / 30
                    hands.update(world(shot, car, time=k / 30), {1}, [p, p])
                    self.assertFalse(hands.down(1), what)
            # and with it the same car does
            self.plugin(box, 9e12, mine)
            hands = I.Hands({"skill": 1.0}, 3, I.Held(box, clock=lambda: now[0]))
            pressed = False
            for k in range(90):
                now[0] += 1 / 30
                hands.update(world(shot, car, time=k / 30), {1}, [p, p])
                pressed = pressed or hands.down(1)
            self.assertTrue(pressed)

    def test_the_hands_of_a_relay(self):
        hands = I.Hands({"skill": 1.0}, 3)
        car = me(0, 2000)
        player = lambda item: SimpleNamespace(rumble_item=item, name="A", team=0, time_until_next_item=5.0, max_time_until_next_item=10.0,  # noqa: E731
                                              physics=SimpleNamespace(location=SimpleNamespace(x=0.0, y=0.0)))
        players = [player(None), player("x.Haymaker")]
        seen = False
        for k in range(60):
            hands.update(world((0, 3000, 100, 0, 0, 0), car, time=k / 30), {1}, players)
            seen = seen or hands.down(1)
            self.assertFalse(hands.down(0))
        self.assertTrue(seen)
        players[1].rumble_item = None
        hands.update(world((0, 3000, 100, 0, 0, 0), car, time=2.05), {1}, players)
        self.assertEqual(hands.said(), "haymaker 1")


if __name__ == "__main__":
    unittest.main()
