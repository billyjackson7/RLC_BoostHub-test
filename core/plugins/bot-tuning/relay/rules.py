"""Bots (BoostHub): what a bot's car should do differently, as pure logic.

No sockets and no rlbot here, so all of it can be tested on its own (test_rules.py). The relay
(bots_relay.py) turns each game packet into a World, asks Rules.decide() for its own car, and lays the
answer over the bot's controls. Everything is a nudge on top of the bot: when no rule fires, the bot's
own controls go through untouched.

The rules, for one car ("me"):
  yield      a team-mate (the human, or another bot) is clearly first to the ball and going for it,
             and I am going for it too: I leave it and rotate back towards the back post instead of
             challenging (no double commit). How early is the user's setting (margin). The human must be
             that much ahead of the nearest opponent too: a ball the other team gets to first is not left.
  no bump    a team-mate's car and mine are about to collide: steer away and ease off.
  boost      I have plenty of boost and the human is low: I leave a big pad they want.
  centre     (the human's team-mates only) I am about to touch a low ball wide in the attacking third
             and the human waits open in front of goal: I aim to strike the ball's outer side, so it
             goes to the middle. Small steering only, in the last moment before the touch.
  cover, demo   the player's attributes (attrs.py): the last man of a defender stays back, a demo player goes for an
             opponent on his way.
  hold       a steady handicap for the weakest bots (Hold): in a fixed, evenly spread share of 8-tick
             windows the car keeps its controls, instead of the hub's windows drawn at random.

Coordinates as RLBot gives them: x across (+-4096), y along the pitch (+-5120), team 0 defends -y.
Steering: positive turns the car towards a larger yaw (RLBot's usual "steer = angle to target").
"""

import math

import attrs as A

FIELD_X = 4096.0
FIELD_Y = 5120.0
GOAL_HALF_WIDTH = 893.0
BALL_RADIUS = 92.75
GRAVITY = 650.0
BOUNCE = 0.6               # share of the speed a bounce keeps (floor and walls, roughly)

MAX_SPEED = 2300.0         # boosting
DRIVE_SPEED = 1410.0       # throttle alone
ACCEL_BOOST = 1600.0       # average acceleration, boosting from slow to top speed
ACCEL_DRIVE = 900.0        # and without boost
REACH = 140.0              # a car touches the ball with its centre this far from the ball's
TURN_TIME = 0.95           # seconds for a half turn, slowing included
LOW_BOOST = 15.0           # below this a car is treated as boostless

PATH_STEP = 0.1            # seconds between points of the ball's path
PATH_HORIZON = 3.0

CONTEST = 1.5              # I am "in the contest" when no more than this behind the first car (a second
                           # man arriving later than that is following up, not challenging)
CONTEST_DISTANCE = 3500.0
YIELD_MIN = 0.5            # once I yield, for at least this long
YIELD_RELEASE = 0.3        # and until the reason has been gone this long
# Between bots (issue 186, bot lab 2026-12-29): at 0.35 s and whatever the opponents did, a bot turned round eight times a
# minute, the other team had the next touch more often than not, and such a team lost 25:66 to one without these rules. As
# below it is three times a minute, two of three stay ours, and the teams are even; bots of a team touch each other a third
# as often as without the rules.
BOT_MARGIN = 0.6           # a bot team-mate must be this clearly first (s) before another bot yields to it
BOT_RIVAL = 0.4            # ... and this much before the first opponent
COMMITTED = {True: 0.5, False: 0.9}    # so soon at the ball and on my way to it: I go through with it (a person first, a bot first)
COMMITTED_SPEED = 900.0
MARGINS = {"early": 0.1, "normal": 0.25, "late": 0.45}   # the same for the human, the user's setting

CROWD_MARGIN = 0.25        # co-op, two people on the team: each must be this much more clearly first
CROWD_THREAT = -2000.0     # ... and with the ball this deep in our half, only to one who is behind the ball

BUMP_DISTANCE = 230.0      # centres closer than this: the cars touch
BUMP_HORIZON = 0.75
BUMP_CLOSING = 300.0       # only when closing at least this fast (uu/s)
BUMP_MIN = 0.25

BOOST_PLENTY = 60.0
BOOST_FULL = 90.0
BOOST_LOW = 40.0
PAD_ANGLE = 0.35           # rad: I am heading at a pad
PAD_DISTANCE = 1800.0
PAD_BALL_FAR = 1500.0
PAD_STEER = 0.5

CENTRE_WIDE = 1300.0       # |x| of a ball out wide
CENTRE_THIRD = 2500.0      # attacking third: this far up the pitch
CENTRE_OPEN = 600.0        # nobody of the other team this near the human
CENTRE_TOUCH = 0.45        # seconds before my touch when the aim starts
CENTRE_OFFSET = 45.0       # uu outward of the ball's centre to aim at
CENTRE_STEER = 0.3         # most steering added

MISS_NEAR = 230.0          # a clear miss: this near to the ball, fast and heading straight at it ...
MISS_SPEED = 800.0
MISS_AIM = 0.85            # (the share of the car's speed that goes towards the ball)
MISS_FAR = 450.0           # ... then this far from it again without a touch of anybody
MISS_TIME = 0.8
MISS_COST = 4.0            # seconds: a goal against us this soon after a miss is on the one who missed
LOST_COST = 3.0            # the same for the ball lost to an opponent in our own half

# each: a player whose DEM is just above his overall, and one with 10 more (issue 179: with 90 he went for hardly anybody)
DEMO_ANGLE = (0.45, 1.1)   # rad: an opponent this far off my way at most
DEMO_BOOST = (40.0, 12.0)
DEMO_SPEED = (1300.0, 700.0)
DEMO_TIME = (2.0, 3.5)     # s: a chase takes this long at most ...
DEMO_REST = (5.0, 1.5)     # ... and the next one waits
DEMO_BALL = (1200.0, 800.0)    # not with the ball this near

WINDOW = 8                 # ticks of a hold window, as the hub's Hesitation


def clamp(v, lo, hi):
    return lo if v < lo else hi if v > hi else v


def wrap(a):
    """An angle into -pi..pi."""
    while a > math.pi:
        a -= 2 * math.pi
    while a < -math.pi:
        a += 2 * math.pi
    return a


class Car:
    """One car as the rules need it."""

    __slots__ = ("index", "team", "human", "x", "y", "z", "vx", "vy", "vz", "yaw", "boost", "grounded",
                 "demolished", "touch", "goals", "saves", "own_goals", "assists", "name", "demos")

    def __init__(self, index, team, human=False, x=0.0, y=0.0, z=17.0, vx=0.0, vy=0.0, vz=0.0, yaw=0.0,
                 boost=33.0, grounded=True, demolished=False, touch=-1.0, goals=0, saves=0, own_goals=0,
                 assists=0, name="", demos=0):
        self.index, self.team, self.human = index, team, human
        self.x, self.y, self.z, self.vx, self.vy, self.vz = x, y, z, vx, vy, vz
        self.yaw, self.boost, self.grounded, self.demolished = yaw, boost, grounded, demolished
        self.touch = touch
        self.goals, self.saves, self.own_goals, self.assists = goals, saves, own_goals, assists
        self.name = name
        self.demos = demos            # cars this one demolished in the match

    @property
    def speed(self):
        return math.hypot(self.vx, self.vy)


class World:
    """One moment of the match. `live`: the ball is in play and the kickoff has been touched."""

    __slots__ = ("time", "frame", "live", "phase", "ball", "cars", "pads", "scores", "reached", "left")

    def __init__(self, time=0.0, frame=0, live=True, ball=(0.0, 0.0, BALL_RADIUS, 0.0, 0.0, 0.0), cars=(),
                 pads=(), phase="active", scores=(0, 0), left=None):
        self.time, self.frame, self.live, self.phase = time, frame, live, phase
        self.ball = ball
        self.cars = list(cars)
        self.pads = list(pads)        # big pads only: (x, y, active)
        self.scores = scores
        self.left = left              # seconds on the match's clock, None in overtime or without a limit
        self.reached = {}             # car index -> intercept(), worked out once a moment (reach)

    def car(self, index):
        for c in self.cars:
            if c.index == index:
                return c
        return None

    def human(self):
        for c in self.cars:
            if c.human and not c.demolished:
                return c
        return None


# ---------------------------------------------------------------- the field


def odd_field(pads, goals):
    """What is not standard about a field, or "" (pads: (x, y, big), goals: (x, y)). The strong bots know one field
    only: 34 boost pads, 6 of them big, the goals at y +-5120. An empty list says nothing."""
    out = []
    if pads:
        big = sum(1 for p in pads if p[2])
        if len(pads) != 34 or big != 6:
            out.append(f"{len(pads)} boost pads, {big} big")
    if goals and any(abs(abs(g[1]) - 5120.0) > 150.0 or abs(g[0]) > 150.0 for g in goals):
        out.append("goals at y " + ", ".join(str(round(g[1])) for g in goals))
    return "; ".join(out)


# ---------------------------------------------------------------- geometry


def ball_path(ball, horizon=PATH_HORIZON, step=PATH_STEP):
    """Where the ball goes if nobody touches it: [(t, x, y, z), ...] from t = 0. Gravity, the floor and
    the walls, roughly (no spin, no curved walls): enough to tell who gets there first."""
    x, y, z, vx, vy, vz = ball
    out = [(0.0, x, y, z)]
    t = 0.0
    n = int(round(horizon / step))
    for _ in range(n):
        t += step
        x += vx * step
        y += vy * step
        z += vz * step - 0.5 * GRAVITY * step * step
        vz -= GRAVITY * step
        if z < BALL_RADIUS:
            z = BALL_RADIUS
            vz = -vz * BOUNCE if abs(vz) > 100.0 else 0.0
        if abs(x) > FIELD_X - BALL_RADIUS:
            x = math.copysign(FIELD_X - BALL_RADIUS, x)
            vx = -vx * BOUNCE
        if abs(y) > FIELD_Y - BALL_RADIUS:
            if abs(x) < GOAL_HALF_WIDTH and z < 642.0:
                out.append((t, x, y, z))
                break                  # into the goal: the path ends there
            y = math.copysign(FIELD_Y - BALL_RADIUS, y)
            vy = -vy * BOUNCE
        out.append((t, x, y, z))
    return out


def eta(car, tx, ty, tz=BALL_RADIUS):
    """Seconds car needs to reach (tx, ty) at height tz: a turn, then driving, accelerating as it can.
    A rough human-scale estimate; the rules only compare cars with it."""
    if car.demolished:
        return math.inf
    dx, dy = tx - car.x, ty - car.y
    dist = math.hypot(dx, dy)
    d = max(0.0, dist - REACH)
    if dist > 1e-6:
        ux, uy = dx / dist, dy / dist
    else:
        ux, uy = math.cos(car.yaw), math.sin(car.yaw)
    ang = abs(wrap(math.atan2(uy, ux) - car.yaw))
    along = car.vx * ux + car.vy * uy
    turn = ang / math.pi * TURN_TIME
    v0 = max(0.0, along) if ang < 0.6 else 0.0
    boosted = car.boost > LOW_BOOST
    top = MAX_SPEED if boosted else DRIVE_SPEED
    acc = ACCEL_BOOST if boosted else ACCEL_DRIVE
    v0 = min(v0, top)
    t_acc = (top - v0) / acc
    d_acc = (v0 + top) / 2.0 * t_acc
    if d <= d_acc:
        drive = (-v0 + math.sqrt(v0 * v0 + 2.0 * acc * d)) / acc
    else:
        drive = t_acc + (d - d_acc) / top
    t = turn + drive
    if tz > 300.0:
        t += (tz - 300.0) / 1200.0     # a jump or an aerial
        if not boosted and tz > 600.0:
            t += 2.0                   # out of reach without boost
    if not car.grounded:
        t += 0.1
    return t


def intercept(car, path):
    """(t, (x, y, z)): the earliest point of the ball's path the car can be at in time."""
    cx, cy = car.x, car.y
    for t, x, y, z in path:
        # out of reach at top speed: no need to work it out (eta() is never less than that)
        far = MAX_SPEED * t + REACH
        dx, dy = x - cx, y - cy
        if dx * dx + dy * dy > far * far:
            continue
        if eta(car, x, y, z) <= t:
            return t, (x, y, z)
    t, x, y, z = path[-1]
    return t + eta(car, x, y, z), (x, y, z)


def reach(world, car, path):
    """intercept(car, path), worked out once for this moment: the rules and the quick chat ask for the same cars."""
    got = world.reached.get(car.index)
    if got is None:
        got = world.reached[car.index] = intercept(car, path)
    return got


def closest_approach(a, b, horizon=BUMP_HORIZON):
    """(t, distance): when two cars on their present courses come closest within the horizon."""
    rx, ry = b.x - a.x, b.y - a.y
    vx, vy = b.vx - a.vx, b.vy - a.vy
    vv = vx * vx + vy * vy
    t = 0.0 if vv < 1e-6 else clamp(-(rx * vx + ry * vy) / vv, 0.0, horizon)
    return t, math.hypot(rx + vx * t, ry + vy * t)


def steer_to(car, tx, ty):
    """Steering towards a point, as RLBot's examples do it (angle * 3, clamped)."""
    ang = wrap(math.atan2(ty - car.y, tx - car.x) - car.yaw)
    return clamp(ang * 3.0, -1.0, 1.0)


def angle_to(car, tx, ty):
    return abs(wrap(math.atan2(ty - car.y, tx - car.x) - car.yaw))


def ahead(team, y):
    """How far up the pitch y is for a team (towards the goal it attacks)."""
    return y if team == 0 else -y


def toward(car, tx, ty):
    """The car's speed towards a point (uu/s; negative: away)."""
    dx, dy = tx - car.x, ty - car.y
    d = math.hypot(dx, dy)
    if d < 1e-6:
        return 0.0
    return (car.vx * dx + car.vy * dy) / d


def support_spot(team, ball):
    """Where a car that leaves the ball rotates to: behind the play, towards the far post when the
    ball is near our goal, else across from the ball."""
    bx, by = ball[0], ball[1]
    g = 1.0 if team == 0 else -1.0
    own = -g * FIELD_Y
    y = by - g * 2400.0
    if g * y < g * own + 300.0:
        y = own + g * 300.0
    if abs(y - own) < 1800.0:
        x = -math.copysign(900.0, bx) if abs(bx) > 1.0 else 900.0
    else:
        x = clamp(-bx * 0.35, -2500.0, 2500.0)
    return x, y


def held_window(frame, share):
    """Whether this tick is in a held window, for a steady hold of `share`: the windows held are spread
    evenly (window w is held when floor((w + 1) * share) passes a whole number), so the car gets its
    fresh controls at a regular rhythm instead of in runs drawn at random."""
    if share <= 0.0:
        return False
    if share >= 0.98:
        share = 0.98
    w = frame // WINDOW
    return math.floor((w + 1) * share) > math.floor(w * share)


# ---------------------------------------------------------------- what to do


class Override:
    """What the rules want of the car this tick: `set` replaces controls, `steer` is added."""

    __slots__ = ("rule", "set", "steer")

    def __init__(self, rule, set=None, steer=0.0):
        self.rule = rule
        self.set = set or {}
        self.steer = steer

    def __repr__(self):
        return f"Override({self.rule}, {self.set}, {self.steer:+.2f})"


class Config:
    """The user's settings, as the relay spec carries them (see bots_relay.py)."""

    def __init__(self, raw=None):
        raw = raw or {}
        self.no_bump = bool(raw.get("noBump", True))
        self.yield_ball = bool(raw.get("yieldBall", True))
        self.margin = MARGINS.get(str(raw.get("yieldWhen", "normal")), MARGINS["normal"])
        self.boost = bool(raw.get("boostDiscipline", True))
        self.centre = bool(raw.get("passHelp", True))
        self.teamwork = bool(raw.get("teamwork", True))


class Rules:
    """The rules for the cars one relay drives. Keeps a little memory per car (hysteresis), so a rule
    neither flickers on and off nor lets go the moment it starts."""

    def __init__(self, config=None, style=None):
        self.cfg = config or Config()
        self.style = style or A.NEUTRAL     # the player's attributes (attrs.py); one relay drives one player
        self.state = {}             # index -> {"rule", "since", "last_true", "target"}
        self.events = []            # (kind, data) since the last take_events()

    def take_events(self):
        out, self.events = self.events, []
        return out

    def _st(self, index):
        st = self.state.get(index)
        if st is None:
            st = self.state[index] = {"rule": None, "since": 0.0, "last_true": 0.0, "first": None, "touch": None}
        return st

    def decide(self, world, index, path=None):
        """The override for car `index` now, or None to let the bot drive."""
        me = world.car(index)
        if me is None or not world.live or me.demolished:
            if me is not None:
                self._st(index)["rule"] = None
            return None
        path = path if path is not None else ball_path(world.ball)
        st = self._st(index)
        mates = [c for c in world.cars if c.team == me.team and c.index != me.index and not c.demolished]
        # the person on my team; of several (co-op) the one nearest to the ball
        people = [c for c in mates if c.human]
        human_mate = min(people, key=lambda c: math.hypot(c.x - world.ball[0], c.y - world.ball[1])) if people else None
        times = {c.index: reach(world, c, path) for c in mates + [me]}
        out = None
        if me.grounded:
            out = self._yield(world, me, mates, times, st, path)
            # who likes to hit people does that instead of just making room
            if out is not None and self.style.demo and self._no_bump(world, me, mates, dict(st)) is None:
                out = self._demo(world, me, mates, times, st) or out
            if out is None:
                out = self._no_bump(world, me, mates, st)
            if out is None and human_mate is not None:
                out = self._centre(world, me, human_mate, times, st)
            if out is None and human_mate is not None:
                out = self._boost(world, me, human_mate)
            if out is None and self.style.cover is not None:
                out = self._cover(world, me, mates, times)
            if out is None and self.style.demo:
                out = self._demo(world, me, mates, times, st)
        else:
            st["rule"] = None
        return out

    # ---- yield: no double commits
    def _yield(self, world, me, mates, times, st, path):
        if not self.cfg.yield_ball and not self.cfg.teamwork:
            return None
        t_me, _ = times[me.index]
        first, t_first, why = None, math.inf, None
        # co-op: with two people on the team there was nearly always one of them "first", so the one bot spent the
        # match driving back to the support spot without boost ("our bot plays ten times worse")
        crowd = sum(1 for c in mates if c.human) > 1
        deep = ahead(me.team, world.ball[1])
        for c in mates:
            if c.human and not self.cfg.yield_ball:
                continue
            if not c.human and not self.cfg.teamwork:
                continue
            t, at = times[c.index]
            margin = self.cfg.margin if c.human else max(0.35, BOT_MARGIN + self.style.push)
            if crowd and c.human:
                margin += CROWD_MARGIN
                if deep < CROWD_THREAT and ahead(me.team, c.y) > deep:
                    continue               # the ball is at our goal and that person is on the wrong side of it
            committing = toward(c, at[0], at[1]) > 300.0 or math.hypot(c.x - at[0], c.y - at[1]) < 800.0
            if t + margin <= t_me and committing and t < t_first:
                # an opponent is there first or nearly so: left to the person, the ball went to the other team more often
                # than to them (measured: 52 % of the next touches, 30 % theirs), and the mates looked passive
                if self._rival(world, me.team, path) < t + (self.cfg.margin if c.human else BOT_RIVAL):
                    continue
                # not turning round in front of the ball
                if st["rule"] != "yield" and t_me < COMMITTED[bool(c.human)] and toward(me, world.ball[0], world.ball[1]) > COMMITTED_SPEED:
                    continue
                first, t_first, why = c, t, at
        bx, by = world.ball[0], world.ball[1]
        contest = (t_me <= t_first + CONTEST and math.hypot(me.x - bx, me.y - by) < CONTEST_DISTANCE
                   and toward(me, bx, by) > 200.0)
        now = world.time
        active = st["rule"] == "yield"
        if first is not None and contest:
            if not active:
                st.update(rule="yield", since=now, first=first.index, touch=first.touch)
                if first.human:
                    self.events.append(("yours", {"index": me.index, "attacking": ahead(me.team, by) > 2000.0}))
            st["last_true"] = now
        elif active:
            # Let go when the car I left it to has touched it, when I am clearly first after all, or
            # once the reason has been gone a moment (and the least time has passed).
            other = world.car(st["first"]) if st["first"] is not None else None
            touched = other is not None and other.touch != st["touch"]
            mine_now = other is not None and t_me + YIELD_RELEASE < times.get(other.index, (math.inf,))[0]
            gone = now - st["last_true"] > YIELD_RELEASE and now - st["since"] > YIELD_MIN
            if touched or mine_now or gone or other is None or other.demolished:
                st["rule"] = None
                return None
        else:
            return None
        tx, ty = support_spot(me.team, world.ball)
        ang = angle_to(me, tx, ty)
        return Override("yield", {"steer": steer_to(me, tx, ty), "throttle": 1.0, "boost": False,
                                  "jump": False, "handbrake": ang > 2.0 and me.speed > 600.0})

    @staticmethod
    def _rival(world, team, path):
        """How soon the other team is at the ball."""
        return min((reach(world, c, path)[0] for c in world.cars if c.team != team and not c.demolished), default=math.inf)

    # ---- no bumping a team-mate
    def _no_bump(self, world, me, mates, st):
        if not self.cfg.no_bump:
            return None
        now = world.time
        worst = None
        for c in mates:
            t, d = closest_approach(me, c)
            rx, ry = c.x - me.x, c.y - me.y
            dist = math.hypot(rx, ry)
            closing = -((c.vx - me.vx) * rx + (c.vy - me.vy) * ry) / dist if dist > 1e-6 else 0.0
            if d < BUMP_DISTANCE and closing > BUMP_CLOSING and (worst is None or t < worst[0]):
                worst = (t, c)
        if worst is None:
            if st["rule"] == "bump" and now - st["since"] < BUMP_MIN:
                return Override("bump", dict(st["target"]))
            if st["rule"] == "bump":
                st["rule"] = None
            return None
        t, c = worst
        # which side of me the other car is on: right of my heading is +(-sin, cos)
        rx, ry = c.x + c.vx * t - me.x, c.y + c.vy * t - me.y
        right = -rx * math.sin(me.yaw) + ry * math.cos(me.yaw)
        steer = -1.0 if right > 40.0 else 1.0 if right < -40.0 else (1.0 if (me.index % 2) else -1.0)
        target = {"steer": steer, "throttle": 0.0 if t < 0.35 else 0.4, "boost": False}
        if st["rule"] != "bump":
            st.update(rule="bump", since=now)
            if c.human:
                self.events.append(("near_bump", {"index": me.index}))
        st["target"] = target
        return Override("bump", dict(target))

    # ---- boost discipline
    def _boost(self, world, me, human):
        if not self.cfg.boost or me.boost < BOOST_PLENTY or human.boost >= BOOST_LOW or me.speed < 500.0:
            return None
        bx, by = world.ball[0], world.ball[1]
        heading = math.atan2(me.vy, me.vx)
        for px, py, active in world.pads:
            if not active:
                continue
            d = math.hypot(px - me.x, py - me.y)
            if d > PAD_DISTANCE or d < 1.0:
                continue
            if abs(wrap(math.atan2(py - me.y, px - me.x) - heading)) > PAD_ANGLE:
                continue
            if math.hypot(px - bx, py - by) < PAD_BALL_FAR:
                continue                   # the pad is where the play is: not a detour
            wants = eta(human, px, py) < eta(me, px, py) + 0.6 or (
                me.boost >= BOOST_FULL and math.hypot(px - human.x, py - human.y) < 3000.0)
            if not wants:
                continue
            right = -(px - me.x) * math.sin(me.yaw) + (py - me.y) * math.cos(me.yaw)
            return Override("boost", steer=-PAD_STEER if right >= 0 else PAD_STEER)
        return None

    # ---- the player's attributes (attrs.py)
    def _cover(self, world, me, mates, times):
        """Defence: the last man stays goalside of the play while the ball is up the pitch."""
        up, ball = ahead(me.team, me.y), ahead(me.team, world.ball[1])
        if not mates or times[me.index][0] <= min(times[c.index][0] for c in mates) + 0.3:
            return None                        # my ball
        tx, ty = support_spot(me.team, world.ball)
        if ball < 0.0 or up <= self.style.cover or any(ahead(me.team, c.y) < up for c in mates):
            return None
        return Override("cover", {"steer": steer_to(me, tx, ty), "throttle": 1.0, "boost": False, "jump": False,
                                  "handbrake": angle_to(me, tx, ty) > 2.0 and me.speed > 600.0})

    def _demo(self, world, me, mates, times, st):
        """Demolitions: a team-mate has the ball, I am not the last man, and an opponent is on my way."""
        now, keen = world.time, self.style.keen
        mix = lambda few, many: few + (many - few) * keen
        chase = st.get("demo")                 # (whom, since)
        if chase is None and (now < st.get("demo_rest", 0.0) or me.boost < mix(*DEMO_BOOST) or me.speed < mix(*DEMO_SPEED)):
            return None
        up = ahead(me.team, me.y)
        if math.hypot(world.ball[0] - me.x, world.ball[1] - me.y) < mix(*DEMO_BALL) or not any(
                ahead(me.team, c.y) < up for c in mates) or times[me.index][0] <= min(times[c.index][0] for c in mates):
            best = None
        else:
            best = None
            for c in world.cars:
                if c.team == me.team or c.demolished or not c.grounded:
                    continue
                d = math.hypot(c.x - me.x, c.y - me.y)
                # where we meet: he goes on as he does, I at about top speed
                tx, ty = c.x, c.y
                for _ in range(3):
                    lead = min(1.6, math.hypot(tx - me.x, ty - me.y) / max(1700.0, me.speed))
                    tx, ty = c.x + c.vx * lead, c.y + c.vy * lead
                if d < self.style.demo * (1.4 if chase and chase[0] == c.index else 1.0) and angle_to(me, tx, ty) < mix(*DEMO_ANGLE) and (
                        best is None or d < best[0]):
                    best = (d, c.index, tx, ty)
        if best is None or (chase and now - chase[1] > mix(*DEMO_TIME)):
            if chase:
                st["demo"], st["demo_rest"] = None, now + mix(*DEMO_REST)
            return None
        if chase is None:
            st["demo"] = (best[1], now)
        steer = steer_to(me, best[2], best[3])
        return Override("demo", {"steer": steer, "throttle": 1.0, "boost": me.boost > 0.0 and abs(steer) < 0.8, "jump": False, "handbrake": False})

    # ---- centring for an open human in front of goal
    def _centre(self, world, me, human, times, st):
        if not self.cfg.centre:
            return None
        bx, by, bz = world.ball[0], world.ball[1], world.ball[2]
        team = me.team
        if bz > 250.0 or ahead(team, by) < CENTRE_THIRD or abs(bx) < CENTRE_WIDE:
            return None
        hy = ahead(team, human.y)
        if hy < 1500.0 or abs(human.x) > 1800.0 or hy > ahead(team, by) + 1200.0:
            return None
        if math.hypot(human.x - bx, human.y - by) < 900.0:
            return None
        for c in world.cars:
            if c.team != team and not c.demolished and math.hypot(c.x - human.x, c.y - human.y) < CENTRE_OPEN:
                return None
        t_me, _ = times[me.index]
        if t_me > CENTRE_TOUCH or math.hypot(me.x - bx, me.y - by) > 700.0 or toward(me, bx, by) < 600.0:
            return None
        if any(times[c.index][0] < t_me for c in world.cars if c.index in times and c.index != me.index):
            return None
        out = math.copysign(1.0, bx)
        add = clamp(steer_to(me, bx + out * CENTRE_OFFSET, by) - steer_to(me, bx, by), -CENTRE_STEER, CENTRE_STEER)
        if st.get("centred") != me.touch:
            st["centred"] = me.touch          # once per touch of mine
            self.events.append(("centering", {"index": me.index}))
        return Override("centre", steer=add)





def apply(controls, override):
    """The controls (a dict) with an override laid over them."""
    if override is None:
        return controls
    out = dict(controls)
    out.update(override.set)
    if override.steer:
        out["steer"] = clamp(out.get("steer", 0.0) + override.steer, -1.0, 1.0)
    return out


# ---------------------------------------------------------------- moments worth a quick chat


def speaker(candidates, key):
    """One car of several, the same in every relay (each sees the same packet): who says a line meant
    to come from just one of them."""
    ids = sorted(candidates)
    if not ids:
        return None
    h = 0
    for ch in str(key):
        h = (h * 131 + ord(ch)) % 1000003
    return ids[h % len(ids)]


class Moments:
    """What happened between two worlds that a player would say something about, for my cars.
    Returns [(kind, index)]: a line for car `index` to say."""

    def __init__(self):
        self.prev = None
        self.said_going = {}      # index -> the human's touch time when "I got it" was last said
        self.defending_at = {}
        self.near = {}            # index -> (time, everybody's touches) when the car was about to hit the ball
        self.missed = {}          # index -> when it last missed a ball
        self.touch_meta = {}      # index -> (touch_time, z, dist_to_opp_goal, grounded, air_touches)

    def _track_touches(self, world):
        bx, by, bz = world.ball[0], world.ball[1], world.ball[2]
        for c in world.cars:
            prev_t = self.touch_meta.get(c.index)
            if c.touch > 0 and (prev_t is None or c.touch != prev_t[0]):
                opp_goal_y = FIELD_Y if c.team == 0 else -FIELD_Y
                dist = math.hypot(c.x - 0.0, c.y - opp_goal_y)
                air_cnt = (prev_t[4] + 1) if (prev_t is not None and not c.grounded and c.touch - prev_t[0] < 2.2) else (0 if c.grounded else 1)
                self.touch_meta[c.index] = (c.touch, max(c.z, bz), dist, c.grounded, air_cnt)

    def _misses(self, world, team):
        """The cars of `team` that have just missed a ball they were clearly going to hit."""
        out = []
        touches = tuple(c.touch for c in world.cars)
        bx, by, bz = world.ball[0], world.ball[1], world.ball[2]
        for c in world.cars:
            if c.team != team:
                continue
            at = self.near.get(c.index)
            if not world.live or c.demolished or (at is not None and (
                    at[1] != touches or world.time - at[0] > MISS_TIME)):
                self.near.pop(c.index, None)      # it was hit after all (by anyone), or the moment is over
                continue
            dist = math.dist((bx, by, bz), (c.x, c.y, c.z))
            going = toward(c, bx, by)
            if dist < MISS_NEAR and going > MISS_SPEED and going > MISS_AIM * c.speed:
                self.near[c.index] = (world.time, touches)
            elif at is not None and dist > MISS_FAR:
                self.near.pop(c.index, None)
                self.missed[c.index] = world.time
                out.append(c.index)
        return out

    def _to_blame(self, world, team):
        """After a goal against `team`: the car whose mistake it was, or None. The last one to miss the ball, else the
        one who lost it to an opponent in our own half."""
        late = [(t, i) for i, t in self.missed.items() if 0.0 <= world.time - t <= MISS_COST]
        if late:
            return max(late)[1]
        last = max((c for c in world.cars if c.index in self.touch_meta), default=None,
                   key=lambda c: self.touch_meta[c.index][0])
        ours = max((c for c in world.cars if c.team == team and c.index in self.touch_meta), default=None,
                   key=lambda c: self.touch_meta[c.index][0])
        if ours is None or last.team == team:
            return None                           # nobody of theirs had it after us: an own goal, or no touch at all
        at, _, to_goal, _, _ = self.touch_meta[ours.index]
        return ours.index if world.time - at <= LOST_COST and to_goal > FIELD_Y else None

    def _is_special_goal(self, car, world):
        """Aerial, Long, Flip-Reset, or Bicycle goal detection from last touch physics."""
        meta = self.touch_meta.get(car.index)
        if meta is None:
            return False
        _, z, dist, grounded, air_cnt = meta
        if z >= 260.0 or (not grounded and z >= 170.0):
            return True  # Aerial / ceiling / flip-reset / bicycle goal
        if dist >= 3600.0:
            return True  # Long goal
        if air_cnt >= 2:
            return True  # Double-touch / flip-reset chain
        return False

    @staticmethod
    def _is_epic_save(car, prev_world):
        """Epic save: ball was very close to own goal mouth and heading in right before the save."""
        if prev_world is None:
            return False
        bx, by, bz, vx, vy, _ = prev_world.ball
        # Ball within ~620 uu of own goal line, near goal width, moving toward own goal
        return abs(bx) < 1150.0 and ahead(car.team, by) < -FIELD_Y + 620.0 and ahead(car.team, vy) < -300.0

    def update(self, world, mine, opponents_talk=False, margin=MARGINS["normal"], path=None):
        prev, self.prev = self.prev, world
        self._track_touches(world)
        out = []
        human = world.human() or next((c for c in world.cars if c.human), None)
        if prev is None or human is None:
            return out
        h0 = prev.car(human.index)
        if h0 is None:
            return out
        mates = [c.index for c in world.cars if c.team == human.team and not c.human]
        opps = [c.index for c in world.cars if c.team != human.team]
        key = f"{world.frame // 240}"
        # the human scored / saved: one team-mate says so; opponents ONLY on special goals / epic saves
        if human.goals > h0.goals:
            who = speaker(mates, "g" + key)
            if who in mine:
                out.append(("nice_shot", who))
            if opponents_talk and self._is_special_goal(human, world):
                who = speaker(opps, "G" + key)
                if who in mine:
                    out.append(("nice_shot", who))
        if human.saves > h0.saves:
            who = speaker(mates, "s" + key)
            if who in mine:
                out.append(("what_save", who))
            if opponents_talk and self._is_epic_save(human, prev):
                who = speaker(opps, "S" + key)
                if who in mine:
                    out.append(("what_save", who))
        # Opponent-to-opponent quick chat on opponent goals in 2v2 / 3v3 (Nice one! -> Great pass! / Thanks!)
        if opponents_talk and len(opps) >= 2:
            opp_scorer = None
            opp_assister = None
            for oid in opps:
                oc, oc0 = world.car(oid), prev.car(oid)
                if oc is None or oc0 is None:
                    continue
                if oc.goals > oc0.goals:
                    opp_scorer = oc
                if oc.assists > oc0.assists:
                    opp_assister = oc
            if opp_scorer is not None:
                opp_mates = [oid for oid in opps if oid != opp_scorer.index]
                praiser = opp_assister.index if (opp_assister is not None and opp_assister.index in opp_mates) else speaker(opp_mates, "og" + key)
                if praiser is not None:
                    if praiser in mine:
                        out.append(("opp_nice_shot", praiser))
                    if opp_scorer.index in mine:
                        out.append(("opp_great_pass" if opp_assister is not None else "opp_thanks", opp_scorer.index))
                    if opp_assister is not None and opp_assister.index in mine:
                        out.append(("opp_thanks_2", opp_assister.index))
        # a mistake of a team-mate: he says sorry for a clear miss, and for the goal it (or a lost ball) cost
        for index in self._misses(world, human.team):
            if index in mine and index != human.index:
                out.append(("my_miss", index))
        if any(c.team != human.team and prev.car(c.index) is not None and c.goals > prev.car(c.index).goals
               for c in world.cars):
            who = self._to_blame(world, human.team)
            if who in mine and who != human.index:
                out.append(("sorry", who))
            self.missed.clear()
        for index in mine:
            me, me0 = world.car(index), prev.car(index)
            if me is None or me0 is None or me.team != human.team:
                continue
            if me.own_goals > me0.own_goals and ("sorry", index) not in out:
                out.append(("sorry", index))
            if me.goals > me0.goals and human.assists > h0.assists:
                out.append(("thanks", index))
            if not world.live or me.demolished:
                continue
            path = path if path is not None else ball_path(world.ball)
            t_me, at = reach(world, me, path)
            t_h, _ = reach(world, human, path)
            if (t_me + margin <= t_h and t_h < 2.5 and t_me < 1.2 and toward(me, at[0], at[1]) > 500.0
                    and self.said_going.get(index) != human.touch and all(
                        reach(world, c, path)[0] > t_me for c in world.cars
                        if c.team == me.team and c.index not in (me.index, human.index) and not c.demolished)):
                self.said_going[index] = human.touch
                out.append(("got_it", index))
            team = me.team
            behind = [c for c in world.cars if c.team == team and c.index != index and not c.demolished]
            last = all(ahead(team, c.y) > ahead(team, me.y) for c in behind)
            bx, by, vy = world.ball[0], world.ball[1], world.ball[4]
            if (last and ahead(team, by) < -500.0 and ahead(team, vy) < -500.0 and ahead(team, me.y) < ahead(team, by)
                    and world.time - self.defending_at.get(index, -1e9) > 20.0):
                self.defending_at[index] = world.time
                out.append(("defending", index))
        return out
