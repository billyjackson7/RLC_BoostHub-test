"""Bots (BoostHub): a player's attributes as small nudges on his bot, as pure logic (test_attrs.py).

The plugin "attributes" gives every player six values around his overall: offence, defence, passing, communication,
demolitions, mechanics. The spec carries how far each is from the overall ("attrs": {"off": 5, "def": -3, ...}), so a
player whose values are all alike plays exactly as without them, and the six always add up to nothing.

What a value does here (rules.py asks):

  off   goes for a ball a team-mate is about as close to (positive), or leaves it sooner (negative)
  def   the last man stays back while the ball is up the pitch
  com   talks more or less, and does what your quick chat asks more or less often (chat.py, quick.py)
  dem   goes for an opponent on his way when a team-mate has the ball
  pas, mec   nothing: a learned bot's touch cannot be changed from outside. Aiming its touch at a team-mate brought no
        more passes, being a little late only made it weaker (bot lab, 2026-12-27). BoostHub Brain plays by both
        (brain.js traitsFromAttrs), and simulated games count them (plugin "attributes")
"""

KEYS = ("off", "def", "pas", "com", "dem", "mec")
LIMIT = 10.0


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


class Style:
    """The six offsets of one player, and what the rules make of them."""

    __slots__ = KEYS + ("push", "cover", "demo", "keen", "talk", "obey")

    def __init__(self, raw=None):
        raw = raw if isinstance(raw, dict) else {}
        for k in KEYS:
            try:
                v = float(raw.get(k) or 0.0)
            except (TypeError, ValueError):
                v = 0.0
            setattr(self, k, clamp(v, -LIMIT, LIMIT) if v == v else 0.0)
        # seconds a bot team-mate must be ahead on top of the usual before the ball is left to him
        self.push = 0.05 * self.off
        d = getattr(self, "def")
        self.cover = 1500.0 - 230.0 * d if d > 0.0 else None     # the last man goes no further up than this
        self.demo = 1200.0 + 220.0 * self.dem if self.dem > 0.0 else 0.0   # how far away an opponent may be
        self.keen = clamp(self.dem / LIMIT, 0.0, 1.0)            # how little it takes to go for him
        self.talk = 1.0 + 0.08 * self.com
        self.obey = clamp(1.0 + 0.05 * min(0.0, self.com), 0.5, 1.0)

    @property
    def on(self):
        return any(getattr(self, k) for k in KEYS)


NEUTRAL = Style()
