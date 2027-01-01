"""Bots (BoostHub): what an opponent does not forget. A few quick chat lines that answer what a person and a bot did to
each other in this match, as people do online:

    the bot demolishes you twice                       "Oops!"
    you demolish it right after that                   "Okay."        (and it is even)
    you score on them with 0:00 on the clock           "No way!", then its mate "Calculated."

Its own queue and its own clock: the other lines (bots_relay.lines) wait for the person's car, and there is none in the
moment after a demolition; and the match's clock stands still after a goal at 0:00.
Pure: no game, no rlbot package, tested on its own (test_grudge.py). Every relay sees the same match and speaks only for
its own bots; who speaks at 0:00 goes by the car's number, so no two relays say the same.
"""

HITS = 2                # so many demolitions until it says something
PAYBACK = 25.0          # seconds in which "right after" counts
SAME = 0.6              # seconds between a car being gone and the other's count going up
QUIET = 12.0            # a bot says nothing of this again for so long (its answer to a payback does not wait)
ZERO = 0.05             # 0:00: the ball is still in the air
SHARE = {"off": 0.0, "few": 0.5, "normal": 0.9, "many": 1.0}

LINES = {
    "oops": {"en": "Oops!", "de": "Ups!"},
    "okay": {"en": "Okay.", "de": "Okay."},
    "no_way": {"en": "No way!", "de": "Niemals!"},
    "calculated": {"en": "Calculated.", "de": "Berechnet."},
}
QUICK = {"okay": 11}    # the ones Rocket League's own quick chat has at the same place (quick_words.h)


class Grudge:
    def __init__(self, lang="en", amount="normal", rng=None, talk=1.0):
        self.lang = lang if lang in ("de", "en") else "en"
        self.share = SHARE.get(amount, SHARE["normal"]) * max(0.4, min(1.2, talk))
        self.rng = rng
        self.hits = {}       # (bot, person) -> demolitions since they were even
        self.open = {}       # (bot, person) -> until when a payback counts
        self.last = {}       # bot -> when it last said something of this
        self.gone = []       # (time, car) cars that were just demolished
        self.did = []        # (time, car) cars whose count just went up
        self.prev = None
        self.queue = []      # (when, bot, line, quick id)

    def say(self, bot, kind, now, wait, own, sure=False):
        if bot not in own or (not sure and now - self.last.get(bot, -1e9) < QUIET):
            return False
        if self.rng.random() >= self.share:
            return False
        self.last[bot] = now
        self.queue.append((now + wait, bot, LINES[kind][self.lang], QUICK.get(kind)))
        return True

    def demolished(self, by, who, now, own):
        if by.team == who.team or by.human == who.human:
            return
        if who.human:                                   # the bot got the person
            pair = (by.index, who.index)
            n = self.hits[pair] = self.hits.get(pair, 0) + 1
            if n % HITS == 0:
                self.open[pair] = now + PAYBACK
                self.say(by.index, "oops", now, self.rng.uniform(0.6, 1.2), own)
            return
        pair = (who.index, by.index)                    # the person got the bot
        if now <= self.open.pop(pair, -1.0):
            self.say(who.index, "okay", now, self.rng.uniform(0.8, 1.6), own, sure=True)
        self.hits[pair] = 0

    def update(self, world, own, now):
        """One look at the match at `now` (seconds, any steady clock). Returns the lines that are due: [(car, line, id)]"""
        before = {c.index: c for c in self.prev} if self.prev else {}
        for c in world.cars:
            old = before.get(c.index)
            if old is None or old.name != c.name:
                continue
            if c.demolished and not old.demolished:
                self.gone.append((now, c))
            if c.demos > old.demos:
                self.did.append((now, c))
            if c.human and c.goals > old.goals and world.left is not None and world.left <= ZERO:
                self.beaten(world, c, now, own)
        self.prev = world.cars
        for a in list(self.did):
            hit = next((g for g in self.gone if g[1].team != a[1].team and abs(g[0] - a[0]) <= SAME), None)
            if hit:
                self.did.remove(a)
                self.gone.remove(hit)
                self.demolished(a[1], hit[1], now, own)
        self.did = [x for x in self.did if now - x[0] <= SAME]
        self.gone = [x for x in self.gone if now - x[0] <= SAME]
        due = [x for x in self.queue if x[0] <= now]
        self.queue = [x for x in self.queue if x[0] > now]
        return [(bot, line, quick) for _, bot, line, quick in due]

    def beaten(self, world, scorer, now, own):
        """A person's goal at 0:00: one of them cannot believe it, the next one can. Alone it is one of the two."""
        them = sorted(c.index for c in world.cars if c.team != scorer.team and not c.human)
        if not them:
            return
        if len(them) == 1:
            self.say(them[0], "no_way" if scorer.goals % 2 else "calculated", now, self.rng.uniform(0.5, 1.0), own, sure=True)
            return
        first = scorer.goals % len(them)
        self.say(them[first], "no_way", now, self.rng.uniform(0.5, 0.9), own, sure=True)
        self.say(them[(first + 1) % len(them)], "calculated", now, self.rng.uniform(1.4, 2.1), own, sure=True)
