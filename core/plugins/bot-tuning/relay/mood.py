"""Bots (BoostHub): how a bot feels during the match, from -100 (tilted) to 100 (in the flow). It moves with what really
happens on the pitch and comes back by itself:

    conceded with 0:00 on the clock, or right after a kickoff, or the third demolition in a row     down
    a goal of its own, a save, a late equaliser, a run of goals of its team                         up

What it does: tilted, a bot reacts later and now and then goes for the car that keeps demolishing it instead of the ball;
in the flow it is quicker than usual. With the original bots nothing of that touches a car (watcher.py only looks), there
it is what they write, and between two games of a series the hub knows it too (../mood.js, the same rules).
Pure: no game, no rlbot package (test_mood.py).
"""

TILT, FLOW = -45, 45
CALM = 0.9              # points a second back to what is normal
QUIET = 25.0            # seconds between two lines about it
HUNT_FAR = 2600.0       # the ball has to be this far away
HUNT_NEAR = 2300.0      # and the car it wants this near
HUNT_S = 1.6
HUNT_GAP = 14.0
SHARE = {"off": 0.0, "few": 0.25, "normal": 0.5, "many": 0.8}

LINES = {
    "tilt": {"en": ["Whatever.", "$#@%!", "Are you serious?", "This game..."], "de": ["Egal.", "$#@%!", "Ernsthaft?", "Dieses Spiel..."]},
    "flow": {"en": ["Let's go!", "This is Rocket League!", "All day."], "de": ["Weiter so!", "Das ist Rocket League!", "Den ganzen Tag."]},
    "skip": {"en": ["bro skip", "skip pls", "we saw it"], "de": ["bro skip", "skip bitte", "wir haben's gesehen"]},
}


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


class Mood:
    def __init__(self, lang="en", amount="normal", rng=None, starts=None, nerve=0.0, others=True):
        self.lang = lang if lang in ("de", "en") else "en"
        self.share = SHARE.get(amount, SHARE["normal"])
        self.rng = rng
        self.starts = starts if isinstance(starts, dict) else {}   # name -> what the last game of the series left
        self.nerve = clamp(float(nerve or 0.0), -2.0, 2.0)     # a LAN type: what goes wrong counts more or less
        self.others = others         # may opponents say something
        self.v = {}                  # car -> value
        self.demoed = {}             # car -> [times in a row, by whom]
        self.kick = {0: 0, 1: 0}     # goals conceded right after a kickoff, in a row
        self.kicked = None           # when the ball was last hit off
        self.prev = None
        self.now = None
        self.said = -1e9
        self.state = {}              # car -> "tilt" | "flow" | ""
        self.hunting = {}            # car -> (until, who)
        self.hunted = {}
        self.queue = []
        self.replay = None           # (since, scored by a person)
        self.watched = 0             # own goals a person watched to the end
        self.skipped = 0             # goals of the others skipped at once
        self.bored = False

    def of(self, index):
        return self.v.get(index, 0.0)

    def move(self, index, by):
        if by < 0:
            by *= 1.0 - 0.2 * self.nerve
        self.v[index] = clamp(self.of(index) + by, -100.0, 100.0)

    def lag(self, index):
        """Extra share of the inputs held back (0 to 0.2) or less of what there is (negative)."""
        v = self.of(index)
        return 0.2 * (TILT - v) / 55.0 if v < TILT else -0.5 * (v - FLOW) / 55.0 if v > FLOW else 0.0

    def goal(self, world, scorer, own, now):
        late = world.left is not None and world.left <= 1.0
        soon = self.kicked is not None and now - self.kicked <= 9.0
        lead = world.scores[scorer.team] - world.scores[1 - scorer.team]
        out = 1 - scorer.team
        self.kick[out] = self.kick[out] + 1 if soon else 0
        self.kick[scorer.team] = 0
        for c in world.cars:
            if c.human or c.index not in own:
                continue
            if c.team == scorer.team:
                self.move(c.index, (26 if c.index == scorer.index else 10) + (22 if late and lead <= 0 else 0) + (6 if lead >= 2 else 0))
            else:
                self.move(c.index, -(9 + (30 if late else 0) + (16 if self.kick[out] >= 2 else 0) + (8 if lead >= 3 else 0)))

    def update(self, world, own, now):
        """One look at the match. Returns the lines that are due: [(car, line)]"""
        dt = 0.0 if self.now is None else clamp(now - self.now, 0.0, 2.0)
        self.now = now
        before = {c.index: c for c in self.prev} if self.prev else {}
        for i in list(self.v):
            v, back = self.v[i], CALM * dt
            self.v[i] = v - back if v > back else v + back if v < -back else 0.0
        if world.phase == "kickoff":
            self.kicked = now
        for c in world.cars:
            if c.index not in self.v:
                self.v[c.index] = clamp(float(self.starts.get(c.name, 0) or 0), -80.0, 80.0)
            old = before.get(c.index)
            if old is None or old.name != c.name:
                continue
            if c.goals > old.goals:
                self.goal(world, c, own, now)
                self.replay = (now, c.human)
            if c.human or c.index not in own:
                continue
            if c.saves > old.saves:
                self.move(c.index, 9)
            if c.demolished and not old.demolished:
                n = self.demoed.get(c.index, 0) + 1
                self.demoed[c.index] = n
                self.move(c.index, -4 if n < 3 else -20)
            if c.goals > old.goals or c.demos > old.demos:
                self.demoed[c.index] = 0
        self.watching(world, own, now)
        self.prev = world.cars
        for c in world.cars:
            if c.human or c.index not in own:
                continue
            v = self.of(c.index)
            state = "tilt" if v <= TILT else "flow" if v >= FLOW else ""
            if state and state != self.state.get(c.index) and (self.others or self.mate(world, c)):
                self.say(c.index, state, now)
            if state or abs(v) < 25:
                self.state[c.index] = state
        due = [x for x in self.queue if x[0] <= now]
        self.queue = [x for x in self.queue if x[0] > now]
        return [(bot, line) for _, bot, line in due]

    @staticmethod
    def mate(world, c):
        return any(h.human and h.team == c.team for h in world.cars)

    def say(self, index, kind, now, sure=False):
        if self.rng is None or (not sure and (now - self.said < QUIET or self.rng.random() >= self.share)):
            return
        self.said = now
        self.queue.append((now + self.rng.uniform(0.8, 2.0), index, self.rng.choice(LINES[kind][self.lang])))

    def watching(self, world, own, now):
        """Own goals to the end, the others' skipped at once: somebody on the other side has enough (once a match)."""
        if world.phase == "replay" or self.replay is None:
            if self.replay and self.replay[1] and self.watched >= 1 and self.skipped >= 2 and not self.bored and now - self.replay[0] >= 5.0:
                human = next((c for c in world.cars if c.human), None)
                them = [c.index for c in world.cars if not c.human and human and c.team != human.team]
                if them and self.others:
                    self.bored = True     # (every relay counts the same: the first of them speaks)
                    if them[0] in own:
                        self.say(them[0], "skip", now, sure=self.share > 0)
            return
        if world.phase in ("countdown", "kickoff"):
            took, mine = now - self.replay[0], self.replay[1]
            self.replay = None
            if mine and took >= 8.0:
                self.watched += 1
            elif not mine and took <= 5.0:
                self.skipped += 1

    def hunt(self, world, index, now):
        """Tilted: the car this one goes for right now instead of the ball, or None."""
        me = world.car(index)
        if me is None or me.demolished or self.of(index) > TILT or self.rng is None:
            return None
        until, who = self.hunting.get(index, (0.0, None))
        if now < until:
            them = world.car(who)
            return them if them is not None and not them.demolished else None
        if now - self.hunted.get(index, -1e9) < HUNT_GAP:
            return None
        far = ((world.ball[0] - me.x) ** 2 + (world.ball[1] - me.y) ** 2) ** 0.5
        if far < HUNT_FAR:
            return None
        near = [c for c in world.cars if c.team != me.team and not c.demolished and ((c.x - me.x) ** 2 + (c.y - me.y) ** 2) ** 0.5 < HUNT_NEAR]
        if not near:
            return None
        self.hunted[index] = now
        if self.rng.random() > 0.55:
            return None
        them = max(near, key=lambda c: (c.demos, c.human))
        self.hunting[index] = (now + HUNT_S, them.index)
        return them

    def result(self, world):
        """What is left of it, for the next game of the series: {name: value}"""
        return {c.name: round(self.of(c.index)) for c in world.cars if not c.human}
