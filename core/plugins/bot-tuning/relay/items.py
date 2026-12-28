"""Bots (BoostHub): when a bot uses its power-up in Rumble.

The learned bots know nothing of power-ups (Nexto presses its button at random, the others never), so without this a
Rumble match is a normal one in which only the user has items. RLBot says that a car holds one, but not which (its field
for it stays empty, RLBotServer 1.0.0); our BakkesMod plugin does (Held, bakkesmod/src/rumble.h). This decides the moment,
from where the ball and the cars are, as a player would: the punching glove when it sends the ball at their goal,
the plunger to pull the ball back from the own one, the freezer against a shot. The rest of the driving stays the bot's.

An item is not kept for ever: the longer it is held, the less the moment has to be a good one (EASY, LATEST), because the
next item only comes when this one is gone. A weaker player is less patient and sees the moment later (Hand.skill).

Without the plugin (none, an older one, a file of an earlier match) nothing is pressed: a power-up nobody can name would as
often help the others. "unknown" is one the plugin names and this list does not have, from a later season.

Pure Python, no game: rules.World in, a yes or no out (test_items.py).
"""

import json
import math
import os
import random
import re
import time
import unicodedata

from ingame import write_command

GOAL_Y = 5120.0
GOAL_Z = 320.0
PRESS = 0.12               # seconds the button is held down
AGAIN = 0.9                # the press did nothing (no target in reach): earliest next try
EASY, LATEST = 4.5, 10.0   # held this long: a fair moment is enough; any moment in which it can hit something

# how far each one reaches, about (uu); what needs the ball and what needs an opponent
BALL = {"haymaker": 1500.0, "grapplinghook": 2200.0, "plunger": 2400.0, "magnetizer": 1800.0, "freezer": 4000.0,
        "spike": 1500.0, "powerhitter": 2500.0, "tornado": 1600.0}   # (the last three last some seconds: also on the way)
CAR = {"boot": 1600.0, "disruptor": 2600.0, "swapper": 4000.0}


# the game's classes of the power-ups (rumble.h `kind`, `own`): a part of the name -> ours; the first that fits
KINDS = (("ballfreeze", "freezer"), ("grapplinghook", "grapplinghook"), ("swapper", "swapper"), ("tornado", "tornado"),
         ("velcro", "spike"), ("lasso", "plunger"), ("gravity", "magnetizer"), ("boostoverride", "disruptor"),
         ("hitforce", "powerhitter"), ("carspring", "boot"), ("ballspring", "haymaker"))


def _sub(a, b):
    return (a[0] - b[0], a[1] - b[1], a[2] - b[2])


def _len(v):
    return math.sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2])


def _cos(a, b):
    n = _len(a) * _len(b)
    return (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / n if n > 1e-6 else 0.0


def name_of(item):
    """RLBot's RumbleItem as a plain name, "" for none"""
    return "" if item is None else str(item).split(".")[-1].lower()


def worth(item, world, me):
    """How good a moment it is for `item` (0 = it would hit nothing, 1 = a player would press now)."""
    ball = world.ball
    at, vel = ball[:3], ball[3:]
    pos = (me.x, me.y, me.z)
    side = 1.0 if me.team == 0 else -1.0          # their goal is at side * GOAL_Y
    theirs, own = (0.0, side * GOAL_Y, GOAL_Z), (0.0, -side * GOAL_Y, GOAL_Z)
    to_ball = _sub(at, pos)
    d = _len(to_ball)
    ahead = _cos((math.cos(me.yaw), math.sin(me.yaw), 0.0), to_ball)
    foes = [c for c in world.cars if c.team != me.team and not c.demolished]
    near = min((_len(_sub((c.x, c.y, c.z), at)) for c in foes), default=9999.0)
    first = d <= near + 100.0
    ours = at[1] * side < -1500.0                 # the ball is in our third
    # a shot at our goal: how soon it is over the line
    toward = -vel[1] * side
    soon = (at[1] * side + GOAL_Y) / toward if toward > 300.0 else 99.0
    danger = ours and soon < 1.6 and abs(at[0] + vel[0] * soon) < 1300.0

    if item in BALL:
        if d > BALL[item]:
            return 0.0
        if item == "haymaker":                    # the glove goes the way from the car to the ball
            if ahead < 0.35:
                return 0.0
            shot = _cos(to_ball, _sub(theirs, at))
            if danger:
                return 1.0 if shot > 0.0 else 0.0
            return max(0.2 if shot > 0.25 else 0.0, min(1.0, (shot - 0.55) / 0.35))
        if item == "grapplinghook":               # pulls the car to the ball: a run at it
            shot = _cos(to_ball, _sub(theirs, at))
            if d < 450.0 or shot < 0.0:
                return 0.0
            return 1.0 if danger or (shot > 0.75 and not first) else 0.7 * shot
        if item == "plunger":                     # pulls the ball to the car: away from our goal, never towards it
            back = (at[1] - me.y) * side          # < 0: the ball is behind us, seen from our goal
            if back > -200.0:                     # late: a ball the others have in front of their goal
                return 0.2 if at[1] * side > 0.0 and not first else 0.0
            return 1.0 if danger or ours else 0.4
        if item == "freezer":
            if toward < -500.0:                   # on its way to their goal: never
                return 0.0
            if danger or (soon < 2.6 and abs(at[0] + vel[0] * soon) < 1600.0):
                return 1.0                         # a shot at ours, also one from further out
            if at[1] * side < 0.0 and not first:   # their ball in our half
                return 0.75 if near < 1200.0 else 0.5
            return 0.0 if first else 0.15
        if item == "magnetizer":
            return 0.9 if first and d < 1300.0 and at[1] * side > -500.0 else 0.35
        if item == "spike":                       # the ball sticks to the car: only on the way forward
            shot = _cos(to_ball, _sub(theirs, pos))
            if first and shot > 0.4 and ahead > 0.5:
                return 1.0 if d < 650.0 else 0.6
            return 0.2 if shot > 0.0 and ahead > 0.0 else 0.0
        if item == "powerhitter":
            shot = _cos(to_ball, _sub(theirs, at))
            if ahead > 0.5 and shot > 0.3:
                return 1.0 if d < 700.0 else 0.6 if first else 0.3
            return 0.25 if shot > 0.0 or danger else 0.0
        if item == "tornado":
            crowd = sum(1 for c in foes if _len(_sub((c.x, c.y, c.z), pos)) < 1100.0)
            if d > 1100.0:
                return 0.2 if crowd else 0.0
            return min(1.0, 0.35 + 0.35 * crowd) if at[1] * side > 0.0 or danger else 0.2 * crowd
        return 0.0

    if item == "unknown":
        # a good moment for nearly all of them: at the ball with their goal behind it, or our goal in danger and the ball
        # in front of us. Where a glove or a boot would send the ball at the own goal: never
        shot = _cos(to_ball, _sub(theirs, at))
        if ahead < 0.3 or shot < 0.15 or d > 2400.0:
            return 0.0
        if danger:
            return 1.0
        if d > 1000.0:
            return 0.0
        return min(1.0, 0.55 + 0.5 * shot * (1.0 if near < 900.0 else 0.6))

    if item in CAR:
        # the item takes the opponent it finds: the closest one stands for him
        best = min(foes, key=lambda c: _len(_sub((c.x, c.y, c.z), pos)), default=None)
        if best is None or _len(_sub((best.x, best.y, best.z), pos)) > CAR[item]:
            return 0.0
        his = _len(_sub((best.x, best.y, best.z), at))
        if item == "swapper":                     # his place is the better one
            if his + 300.0 > d:
                return 0.0
            return 1.0 if his < 900.0 and his + 900.0 < d else 0.25
        if his < 900.0:                           # he is about to play the ball
            return 1.0
        return 0.45 if his < 2000.0 else 0.15
    return 0.3                                    # an item of a later season: used when it gets late


class Hand:
    """The power-up of one car: watches it and says when the button is down."""

    def __init__(self, skill=1.0, seed=0):
        self.skill = max(0.0, min(1.0, float(skill)))
        self.rng = random.Random(seed)
        self.item = ""
        self.since = 0.0           # when it came
        self.wait = 0.0            # not before (seeing it, a try that hit nothing)
        self.down = -9.0           # when the button went down last
        self.good = None           # since when the moment is good: a player needs a blink to see it
        self.used = {}             # item -> how often (the log)

    def press(self, item, world, me):
        now = world.time
        item = name_of(item)
        if now + 1.0 < self.since or now + 1.0 < self.down:      # a new game: its clock begins again
            self.item, self.down, self.good = "", -9.0, None
        if item != self.item:
            if self.item and now - self.down < 1.5:
                self.used[self.item] = self.used.get(self.item, 0) + 1
            self.item, self.since, self.good = item, now, None
            self.wait = now + self.rng.uniform(0.3, 0.8) + 0.7 * (1.0 - self.skill)
        if not item or not world.live or me is None or me.demolished:
            self.good = None
            return False
        if now - self.down < PRESS:
            return True
        if now < max(self.wait, self.down + AGAIN):
            return False
        held = now - self.since
        # what the moment has to be worth: a good player waits for a good one, and longer
        need = 0.85 - 0.35 * (1.0 - self.skill)
        late = max(0.0, min(1.0, (held - EASY * (0.5 + 0.5 * self.skill)) / (LATEST - EASY)))
        need = need * (1.0 - late) + 0.1 * late
        if worth(item, world, me) < need:
            self.good = None
            return False
        if self.good is None:
            self.good = now + self.rng.uniform(0.06, 0.16) + 0.25 * (1.0 - self.skill)
        if now < self.good:
            return False
        self.down, self.good = now, None
        return True


def kind_of(kind, own=""):
    """the plugin's class name of a power-up as ours, "" for none, "unknown" for one of a later season"""
    if not kind:
        return ""
    for text in (str(kind).lower(), str(own).lower()):
        for part, item in KINDS:
            if part in text and not (part == "carspring" and "ballcarspring" in text):
                return item
    return "unknown"


def fold(name):
    """a name to compare: without a clan tag in front, a crew role behind ("[GG] Kerian | Tester") and accents"""
    core = re.sub(r"^\[[^\]]*\] (?=.)", "", str(name)).rsplit(" | ", 1)[0]
    return "".join(c for c in unicodedata.normalize("NFKD", core).lower() if c.isascii() and c.isalnum())


class Held:
    """What our BakkesMod plugin says every car holds (rumble.json in its link folder)."""

    EVERY = 0.1

    def __init__(self, box, clock=time.time):
        self.file = os.path.join(box, "rumble.json") if isinstance(box, str) and box else None
        self.box, self.clock = box, clock
        self.asked = None
        self.looked, self.stamp, self.cars = -1.0, None, None
        self.at = 0.0              # when the plugin wrote (ms)
        self.whose = {}            # car index -> its name in the file

    def ask(self):
        """once, when the relay has its car: from then on the plugin writes"""
        if self.file and self.asked is None:
            self.asked = self.clock() * 1000.0 - 2000.0
            write_command(self.box, "rumble-items", {}, self.clock)

    def look(self):
        """reads the file when it is new; True then"""
        now = self.clock()
        if not self.file or self.asked is None or 0.0 <= now - self.looked < self.EVERY:
            return False
        self.looked = now
        try:
            stamp = os.stat(self.file).st_mtime_ns
            if stamp == self.stamp:
                return False
            with open(self.file, encoding="utf-8") as f:
                said = json.load(f)
            # (what an earlier match left behind says nothing about this one)
            self.cars = said.get("cars") if float(said.get("at", 0)) >= self.asked else None
            self.at = float(said.get("at", 0))
            self.stamp = stamp
            return bool(self.cars)
        except (OSError, ValueError, TypeError, AttributeError):
            return False                           # written this very moment: the next look

    def named(self, name, team):
        """the one car of the file that has this name, else None"""
        there = [c for c in self.cars or () if c.get("team") == team and fold(c.get("name", "")) == fold(name) != ""]
        return there[0] if len(there) == 1 else None

    def pair(self, cars, standing=False):
        """The cars whose names the file does not have (one without a Latin letter, two alike): which one is which there, by
        where they are. Called when it has just been written.

        `standing`: the cars wait for a kickoff, every one is where the file says. In play only a car nobody has placed yet
        is looked for, and never with another one near it. What a kickoff has said holds until the next one."""
        late = self.clock() * 1000.0 - self.at
        if late > (400.0 if standing else 250.0):
            return
        lost = {m.index for m in cars if self.named(m.name, m.team) is None}
        if not lost:
            return
        names = [(c.get("team"), c.get("name")) for c in self.cars or ()]
        for c in self.cars or ():
            key = (c.get("team"), c.get("name"))
            mine = [m for m in cars if m.team == key[0] and not m.demolished]
            if not mine or not key[1] or names.count(key) > 1:
                continue
            near = sorted((math.hypot(m.x - c.get("x", 0), m.y - c.get("y", 0)), m.index) for m in mine)
            far = near[1][0] if len(near) > 1 else 9999.0
            if near[0][0] > (80.0 if standing else 600.0) or far < 2.0 * near[0][0] + (300.0 if standing else 700.0):
                continue
            index = near[0][1]
            if index in lost and (standing or not self.knows(index)):
                self.whose[index] = c["name"]

    def knows(self, index):
        """this car is placed, and the file still has that name (the game's names are put on in the first second)"""
        return index in self.whose and any(c.get("name") == self.whose[index] for c in self.cars or ())

    def of(self, name, team, index=None):
        """the power-up of this car, "" for none, None when nobody knows which car in the file it is"""
        car = self.named(name, team)
        if car is None:
            there = [c for c in self.cars or () if index in self.whose and (c.get("team"), c.get("name")) == (team, self.whose[index])]
            if len(there) != 1:
                return None
            car = there[0]
        return "" if car.get("used") else kind_of(car.get("kind"), car.get("own", ""))


class Hands:
    """The hands of a relay's cars (one, or all of a hivemind)."""

    def __init__(self, spec, seed=0, held=None):
        self.skill = float(spec.get("skill", 1.0))
        self.held = held or Held(spec.get("box"))
        self.seed = seed
        self.hands = {}
        self.pressed = {}

    def update(self, world, own, players):
        pressed = {}
        self.held.ask()
        if self.held.look():
            self.held.pair(world.cars, not world.live and all(c.speed < 50.0 for c in world.cars))
        for index in own:
            if index >= len(players):
                continue
            hand = self.hands.get(index)
            if hand is None:
                hand = self.hands[index] = Hand(self.skill, self.seed * 31 + index)
            pressed[index] = hand.press(self.item_of(players[index], index), world, world.car(index))
        self.pressed = pressed

    def item_of(self, p, index=None):
        """what this car holds: by RLBot, should it ever say so, else by the plugin; "" when nobody says"""
        if p.rumble_item is not None:
            return p.rumble_item
        return self.held.of(p.name, p.team, index) or ""

    def down(self, index):
        return bool(self.pressed.get(index))

    def said(self):
        total = {}
        for hand in self.hands.values():
            for item, n in hand.used.items():
                total[item] = total.get(item, 0) + n
        return ", ".join(f"{k} {v}" for k, v in sorted(total.items())) or "none"
