"""Bots (BoostHub): how fast the game reaches a bot and the bot answers, for the log (test_rate.py).

A bot like Nexto plays well only with a game state every physics tick (120 a second): with fewer it drives past
the ball and into walls. When a tester says "the bot was dumb today" the relay's log should say whether the game
ran slow, the packets came in slowly or the bot answered slowly. Once 20 seconds into the match, then every
minute (at most ten lines a match):

  rate: 118 game states/s, game 120 ticks/s (1.00x real time), bot 119 inputs/s

For a team's one program (spec "team") also how long an answer takes, in milliseconds: `asked()` as a game state goes to
it, `answered()` as the first controls come back. It decides on every fourth state, so the slowest tenth is what a
decision takes; the others are answered at once.

Pure counting: `packet()` for every game state the relay passes on, `inputs()` for every controller message of
the bot, `frame(n, seconds, now)` with a game state it reads; it returns a line when one is due.
"""

FIRST = 20.0        # seconds into the match for the first line
EVERY = 60.0        # then every minute
MOST = 10           # lines a match


class Rate:
    def __init__(self, first=FIRST, every=EVERY, most=MOST):
        self.first, self.every, self.most = first, every, most
        self.t0 = None             # wall clock at the window's start
        self.f0 = None             # game frame then
        self.g0 = None             # game seconds then
        self.n_packets = 0
        self.n_inputs = 0
        self.said = 0
        self.seen = []             # every window: [game states, ticks, inputs] a second
        self.since = None          # the oldest game state without an answer
        self.took = []             # ms, in play
        self.slow = None           # ms of the slowest tenth, of the last window

    def packet(self):
        self.n_packets += 1

    def inputs(self):
        self.n_inputs += 1

    def asked(self, now):
        if self.since is None:
            self.since = now

    def answered(self, now):
        """ms since the game state it answers, or None when nobody waited (the other cars' controls)"""
        if self.since is None:
            return None
        ms = (now - self.since) * 1000.0
        self.took.append(ms)
        self.since = None
        return ms

    def frame(self, frame, seconds, now):
        """A game state read at wall time `now`: a log line when one is due, else None."""
        if self.said >= self.most:
            return None
        if self.t0 is None or frame < (self.f0 or 0):
            self.start(frame, seconds, now)
            return None
        wall = now - self.t0
        if wall < (self.first if self.said == 0 else self.every):
            return None
        line = self.line(frame, seconds, wall)
        self.said += 1
        self.start(frame, seconds, now)
        return line

    def start(self, frame, seconds, now):
        self.t0, self.f0, self.g0 = now, frame, seconds
        self.n_packets = self.n_inputs = 0
        self.took = []

    def line(self, frame, seconds, wall):
        ticks = (frame - self.f0) / wall
        self.seen.append([round(self.n_packets / wall), round(ticks), round(self.n_inputs / wall)])
        speed = (seconds - self.g0) / wall
        if len(self.took) >= 100:
            self.slow = round(sorted(self.took)[int(len(self.took) * 0.9)], 1)
        slow = []
        if self.n_packets / wall < 100.0:
            slow.append("few game states")
        if ticks < 100.0 or speed < 0.9:
            slow.append("the game runs slow")
        if self.n_inputs / wall < 25.0:
            slow.append("the bot answers slowly")
        return (f"rate: {self.n_packets / wall:.0f} game states/s, game {ticks:.0f} ticks/s ({speed:.2f}x real time), "
                f"bot {self.n_inputs / wall:.0f} inputs/s"
                + (f", a decision within {self.slow:.0f} ms" if self.slow is not None else "") + (f" (low: {', '.join(slow)})" if slow else ""))
