"""Bot lab: matches of Nexto against Nexto in RocketSim, with the plugin's own relay rules on top.

Rocket League is not needed. Many matches run side by side in one process and share the network's batches. The numbers
say how a bot plays, not how it feels: goals are rare, so compare direct things (touches, who gets the ball next).
Not deterministic, even with a seed: compare totals over many minutes.

    python lab.py <install folder> '<json>'

    {"size": 3, "arenas": 8, "minutes": 5, "seconds": 50, "seed": 1, "cars": [car, ...]}     first blue, then orange
    "seconds": stop then, however far the matches are (the numbers are per minute played)
    car: {"person": true}            a person: nothing of ours on it (the network plays it, "idle": stands still)
         "delay", "skip", "commit", "beta"   as the game's strengths ("beta" 1 = the best action, see tuning.js tag())
         "rules": {...}              the relay's rules (bots_relay.py spec "rules"); missing: none
         "hive": true                the whole side is ChadGPT 3v3 (hive.py), "delay" as the hub's relay shows it the play
         "rank", "attrs"             the relay's shaping (human.py) and the player's attributes (attrs.py)
         "tag"                       a name to add cars up by
    "kickoff": true                  the network's cars drive their kickoffs from a script, as Nexto really does (its bot.py)
    "chat": "normal"                 the blue bots' quick chat is counted too (needs a person on blue)

Prints one JSON line: per tag the minutes and what the cars did.
"""
import json
import math
import os
import sys
import time

BORN = time.time()
ROOT, O = sys.argv[1], json.loads(sys.argv[2])
os.environ["OMP_NUM_THREADS"] = "1"
HERE = os.path.dirname(os.path.abspath(__file__))
RELAY = O.get("relay") or os.path.join(HERE, "..", "..", "core", "plugins", "bot-tuning", "relay")
sys.path[:0] = [RELAY, ROOT + "/data/rlbot/ripple-deps", ROOT + "/data/rlbot/nexto-deps"]
sys.path += [ROOT + "/data/rlbot/botpack/torch-archive", ROOT + "/game/resources/rlbot/nexto/v5"]

import numpy as np  # noqa: E402
import torch  # noqa: E402
import RocketSim as rs  # noqa: E402
import chat as C  # noqa: E402
import human as H  # noqa: E402
import rules as R  # noqa: E402
from agent import make_lookup_table  # noqa: E402
from nexto_obs import BOOST_LOCATIONS  # noqa: E402
if O.get("hive"):
    sys.path.insert(0, HERE)
    import hive as HV
    HV.load(O["hive"])
try:
    import attrs as AT
except ImportError:
    AT = None

torch.set_num_threads(1)
np.random.seed(O.get("seed", 1))
torch.manual_seed(O.get("seed", 1))
rs.init(ROOT + "/data/rlbot/ripple-upstream/src/collision_meshes")
MODEL = torch.jit.load(ROOT + "/game/resources/rlbot/nexto/v5/nexto-model.pt")
TABLE = make_lookup_table().astype(float)
GROUND = 24                     # the first moves of the table are on the ground: only those are kept (commit)
LOC = np.array(BOOST_LOCATIONS, float)
BIG = LOC[:, 2] > 72
INVERT = np.array([1] * 5 + [-1, -1, 1] * 5 + [1] * 4, float)
NORM = np.array([1.0] * 5 + [2300] * 6 + [1] * 6 + [5.5] * 3 + [1] * 4)
N, STEP = O.get("size", 3), 4
CARS = O["cars"]
assert len(CARS) == 2 * N
# Nexto's own kickoff (bot.py KICKOFF_CONTROLS), a row a tick, in FIELDS' order; without it the network drives kickoffs
KICKOFF = tuple(row for n, row in ((44, (1, 0, 0, 0, 0, 0, 1, 0)), (16, (1, -1, 0, 0, 0, 0, 1, 0)), (8, (1, 0, 0, 0, 0, 1, 1, 0)),
                                   (4, (1, 0, 0, 0, 0, 0, 1, 0)), (4, (1, 0, -0.7, 0.8, 0, 1, 1, 0)), (52, (1, 0, 1, 0, 0, 0, 1, 0)),
                                   (40, (1, 0, 0.5, 0, 1, 0, 0, 0))) for _ in range(n)) if O.get("kickoff") else ()
FIELDS = ("throttle", "steer", "pitch", "yaw", "roll", "jump", "boost", "handbrake")
STATS = ("goals", "assists", "saves", "shots", "demos")

_intercept, _memo = R.intercept, {}


def cached(car, path):
    """rules.intercept, worked out once per car and moment (every relay asks for the same)."""
    k = (id(car), id(path))
    if k not in _memo:
        _memo[k] = _intercept(car, path)
    return _memo[k]


R.intercept = cached


class Match:
    def __init__(self, seed):
        self.a = rs.Arena(rs.GameMode.SOCCAR)
        self.cars = [self.a.add_car(int(i >= N)) for i in range(2 * N)]
        pads = self.a.get_boost_pads()
        at = [(p.get_pos().x, p.get_pos().y) for p in pads]
        self.pads = [pads[int(np.argmin([math.hypot(x - q[0], y - q[1]) for q in at]))] for x, y, _ in LOC]
        self.rules = [R.Rules(R.Config(c["rules"])) if c.get("rules") is not None else None for c in CARS]
        self.shape = [H.Shaper(H.Profile(c["rank"], c.get("delay", 0)), seed + i) if c.get("rank") is not None else None
                      for i, c in enumerate(CARS)]
        self.attrs = [AT.Style(c["attrs"]) if AT and c.get("attrs") else None for i, c in enumerate(CARS)]
        for r, st in zip(self.rules, self.attrs):
            if r is not None and st is not None:
                r.style = st
        self.moments = R.Moments() if O.get("chat") else None
        self.talk = {i: C.Chatter("en", O["chat"], seed=seed + i) for i in range(N) if not CARS[i].get("person")} if O.get("chat") else {}
        self.said = {}
        self.hist = []
        self.act = np.zeros(2 * N, int)     # the move chosen last (the network is told that one)
        # what the cars do and from which tick on: Nexto's own bot.py makes a move tick_skip - 1 ticks after it looked
        self.moves = [[(0, 0)] for _ in CARS]
        self.next = [0] * (2 * N)
        self.touch = [-1.0] * (2 * N)
        self.tick = 0
        self.score = [0, 0]
        self.live = 0.0
        self.last = None                    # (car, time) of the last touch
        self.left = []                      # who left the ball to a team-mate and when: who touches it next?
        self.yielding = [False] * (2 * N)
        self.s = [dict.fromkeys(("touch", "cover", "demo_rule", "dist", "chal", "still", "slow", "up", "air", "boost", "pass", "lost", "yield", "bump",
                                 "touch_own", "touch_opp", "won_own", "won_opp", "goalside", "left", "left_ours", "left_theirs", "first", "speed", "high", "won",
                                 "crowd", "back", "mate_bump", "apart"), 0.0) for _ in CARS]
        self.hives = [HV.Team(t, self.cars, pads, CARS[t * N].get("delay", 0), CARS[t * N].get("lag", 2), CARS[t * N].get("jitter", 2), CARS[t * N].get("ahead", 0)) for t in (0, 1) if CARS[t * N].get("hive")]
        self.goal = 0.0
        self.kick()

    def kick(self):
        self.a.reset_kickoff(int(np.random.randint(1 << 30)))
        self.kickoff, self.last, self.left = True, None, []
        self.hist.clear()
        self.moves = [[(0, int(self.act[i]))] for i in range(2 * N)]
        self.next = [self.tick] * (2 * N)
        # never quite the same start: else both sides play a kickoff the same way every time, and one kind of kickoff
        # decides dozens of goals (21:0 and 23:21 in the same quarter of an hour)
        self.began = self.tick + int(np.random.randint(4))
        self.takers = set()
        if KICKOFF:                         # of each side the nearest one; of two as near the left one goes
            at = [c.get_state().pos.as_tuple() for c in self.cars]
            near = min(math.hypot(p[0], p[1]) for p in at)
            for team in (0, 1):
                first = [i for i in range(team * N, team * N + N) if math.hypot(at[i][0], at[i][1]) - near <= 10.0]
                if first and not CARS[team * N].get("hive"):
                    self.takers.add((max if team == 0 else min)(first, key=lambda i: at[i][0]))
        for t in self.hives:
            t.kick()

    def look(self):
        e = np.zeros((2 * N + 35, 24))
        b = self.a.ball.get_state()
        self.ball = b.pos.as_tuple() + b.vel.as_tuple()
        world = []
        now = self.tick / 120.0
        for i, c in enumerate(self.cars):
            s = c.get_state()
            p, v, f = s.pos.as_tuple(), s.vel.as_tuple(), s.rot_mat.forward.as_tuple()
            e[i, 2 if i >= N else 1] = 1
            e[i, 5:8], e[i, 8:11], e[i, 11:14] = p, v, f
            e[i, 14:17], e[i, 17:20] = s.rot_mat.up.as_tuple(), s.ang_vel.as_tuple()
            e[i, 20:24] = s.boost / 100.0, s.is_demoed, s.is_on_ground, s.has_flip_or_jump()
            h = s.ball_hit_info
            if h.is_valid:
                t = h.tick_count_when_hit / 120.0
                if t != self.touch[i]:
                    if t - self.touch[i] > 0.15:
                        self.touched(i, t, p[2])
                    self.touch[i] = t
            world.append(R.Car(i, int(i >= N), human=bool(CARS[i].get("person")), x=p[0], y=p[1], z=p[2], vx=v[0], vy=v[1],
                               vz=v[2], yaw=math.atan2(f[1], f[0]), boost=s.boost, grounded=s.is_on_ground,
                               demolished=s.is_demoed, touch=self.touch[i], goals=self.cars[i].goals))
        k = 2 * N
        e[k, 3] = 1
        e[k, 5:11] = self.ball
        e[k, 17:20] = b.ang_vel.as_tuple()
        e[k + 1:, 4] = 1
        e[k + 1:, 5:8] = LOC
        e[k + 1:, 20] = np.where(BIG, 1.0, 0.12)
        active = [p.get_state().is_active for p in self.pads]
        e[k + 1:, 21] = active
        if self.kickoff and abs(self.ball[3]) + abs(self.ball[4]) > 30.0:
            self.kickoff = False
        self.hist.append(e)
        del self.hist[:-20]
        self.world = R.World(time=now, frame=self.tick, live=not self.kickoff, ball=self.ball, cars=world,
                             pads=[(LOC[j][0], LOC[j][1], active[j]) for j in range(34) if BIG[j]])

    def touched(self, i, t, z):
        s = self.s[i]
        s["touch"] += 1
        half = "own" if R.ahead(int(i >= N), self.ball[1]) < 0.0 else "opp"
        s["touch_" + half] += 1
        if z > 300.0:
            s["high"] += 1
        team = i >= N
        if self.last is not None and t - self.last[1] < 3.0 and self.last[0] != i:
            mine = (self.last[0] >= N) == team
            self.s[self.last[0]]["pass" if mine else "lost"] += 1
            if not mine:
                s["won"] += 1
                s["won_" + half] += 1
        self.last = (i, t)
        for who, to in self.left:
            self.s[who]["left_ours" if (i >= N) == (who >= N) else "left_theirs"] += 1
        self.left = []

    def obs(self, i):
        """What car i sees: itself as it is, everybody else `delay` ticks late, carried on along their path."""
        d = int(round(CARS[i].get("delay", 0) / STEP)) if not self.kickoff else 0
        d = min(d, len(self.hist) - 1)
        e = self.hist[-1 - d].copy()
        k = 2 * N
        if d:
            dt = d * STEP / 120.0
            e[:k + 1, 5:8] += e[:k + 1, 8:11] * dt
            if e[k, 7] > 120.0:
                e[k, 7] = max(92.75, e[k, 7] - 325.0 * dt * dt)
                e[k, 10] -= 650.0 * dt
        e[i], e[k + 1:] = self.hist[-1][i], self.hist[-1][k + 1:]
        e[i, 0] = 1
        if i >= N:
            e *= INVERT
            e[:, [1, 2]] = e[:, [2, 1]]
        return e / NORM

    def steer(self, i, c, move, ov, w, live, bx, by, bz):
        v = dict.fromkeys(FIELDS, 0.0) if CARS[i].get("idle") else dict(zip(FIELDS, move if isinstance(move, tuple) else TABLE[move]))
        v = R.apply(v, ov)
        if self.shape[i] is not None:
            v = self.shape[i].controls(v, (c.x, c.y, c.z, c.vx, c.vy, c.vz, c.grounded), (bx, by, bz), w.time, not live)
        self.cars[i].set_controls(controls_of(v))

    def drive(self):
        w, live = self.world, not self.kickoff
        dt = STEP / 120.0
        path = R.ball_path(self.ball)
        bx, by, bz = self.ball[:3]
        gap = None
        if live:
            self.live += dt
            t = [R.intercept(c, path)[0] for c in w.cars]
            gap = [math.dist((c.x, c.y, c.z), (bx, by, bz)) for c in w.cars]
        if self.moments is not None:
            for kind, i in self.moments.update(w, set(self.talk), path=path):
                if self.talk[i].say(kind, w.time):
                    self.said[kind] = self.said.get(kind, 0) + 1
        plan = []                               # per car: its rule and how late its controls come
        for i, c in enumerate(w.cars):
            ov = self.rules[i].decide(w, i, path) if self.rules[i] is not None else None
            if self.rules[i] is not None:
                self.rules[i].take_events()
            lag = 0.0 if CARS[i].get("hive") else CARS[i].get("lag", 0.0)       # ticks, everywhere: to measure what being late costs
            plan.append((ov, lag if live else 0.0))
        if live:
            # how a side plays together: two and more of it on the ball, nobody behind it, how far apart they are
            for side in (range(N), range(N, 2 * N)):
                up = [i for i in side if not w.cars[i].demolished]
                crowd = sum(gap[i] < 900.0 for i in up) > 1
                back = any(R.ahead(w.cars[i].team, w.cars[i].y) < R.ahead(w.cars[i].team, by) - 1000.0 for i in up)
                near = [math.dist((w.cars[i].x, w.cars[i].y, w.cars[i].z), (w.cars[j].x, w.cars[j].y, w.cars[j].z)) for i in up for j in up if j > i]
                for i in side:
                    self.s[i]["crowd"] += dt * crowd
                    self.s[i]["back"] += dt * back
                    self.s[i]["mate_bump"] += dt * any(d < 200.0 for d in near)
                    self.s[i]["apart"] += dt * (sum(near) / len(near) if near else 0.0)
        for i, c in enumerate(w.cars):
            if live:
                s = self.s[i]
                s["dist"] += gap[i] * dt
                s["up"] += R.ahead(c.team, c.y) * dt
                s["goalside"] += dt * (R.ahead(c.team, c.y) < R.ahead(c.team, by))
                s["speed"] += c.speed * dt
                s["boost"] += c.boost * dt
                s["still"] += dt * (c.speed < 200.0 and c.grounded)
                s["slow"] += dt * (c.speed < 800.0 and c.grounded)
                s["air"] += dt * (not c.grounded and c.z > 200.0)
                other = range(N, 2 * N) if i < N else range(N)
                near = min(gap[j] for j in other) < 700.0
                s["chal"] += dt * (gap[i] < 500.0 and near)
                side = t[:N] if i < N else t[N:]
                s["first"] += dt * (t[i] == min(side))
                ov = plan[i][0]
                y = ov is not None and ov.rule == "yield"
                s["yield"] += dt * y
                s["bump"] += dt * (ov is not None and ov.rule == "bump")
                if ov is not None and ov.rule in ("cover", "demo"):
                    s["cover" if ov.rule == "cover" else ov.rule + "_rule"] += dt
                if y and not self.yielding[i]:
                    s["left"] += 1
                    self.left.append((i, w.time))
                self.yielding[i] = y
        # tick by tick, as a move or a late one takes effect; the rules' answer holds for the whole step
        now = [None] * (2 * N)
        rest = STEP
        while rest:
            n = 1
            for i, c in enumerate(w.cars):
                ov, lag = plan[i]
                q = self.moves[i]
                at = self.tick - lag
                while len(q) > 1 and q[1][0] <= at:
                    if len(q) > 2 or lag == 0.0 or q[1][0] <= self.tick - 8:
                        q.pop(0)
                    else:
                        break
                move = next((m for from_, m in reversed(q) if from_ <= at), q[0][1])
                if i in self.takers and 0 <= self.tick - self.began < len(KICKOFF):
                    move = KICKOFF[self.tick - self.began]
                if move != now[i]:
                    now[i] = move
                    self.steer(i, c, move, ov, w, live, bx, by, bz)
            if all(len(q) == 1 for q in self.moves) and not (self.takers and self.tick - self.began < len(KICKOFF)):
                n = rest                        # nothing changes any more in this step
            self.a.step(n)
            self.tick += n
            rest -= n
        y = self.a.ball.get_state().pos.y
        if abs(y) > 5215.0:
            self.score[0 if y > 0 else 1] += 1
            self.goal = 1.0 if y > 0 else -1.0
            self.kick()


def controls_of(v):
    k = rs.CarControls()
    k.throttle, k.steer, k.pitch, k.yaw, k.roll = (float(max(-1.0, min(1.0, v[n]))) for n in FIELDS[:5])
    k.jump, k.boost, k.handbrake = (bool(v[n] > 0) for n in FIELDS[5:])
    return k


def think(matches):
    """The network's answers for every car whose turn it is, in one batch."""
    asked = [(t, t.ask(m.a, m.cars, m.tick, m.kickoff, STEP / 120.0, m.goal), m) for m in matches for t in m.hives]
    for (t, moves), (_, _, m) in zip(HV.think([x[:2] for x in asked]) if asked else (), asked):
        m.goal = 0.0
        late = t.lag + int(np.random.randint(t.jitter + 1))     # an answer takes its time, never the same (jitter)
        for i, v in moves.items():
            m.moves[i].append((m.tick + late, v))
    due = [(m, i) for m in matches for i in range(2 * N) if m.tick >= m.next[i] and not CARS[i].get("hive")]
    if not due:
        return
    kv = np.stack([m.obs(i) for m, i in due])
    q = np.zeros((len(due), 1, 32))
    for j, (m, i) in enumerate(due):
        q[j, 0, :24] = kv[j, i]
        q[j, 0, 24:] = TABLE[m.act[i]]
    kv[..., 5:8] -= q[..., 5:8]
    th = np.arctan2(q[..., 11], q[..., 12])[..., None]
    ct, sn = np.cos(th), np.sin(th)
    xs, ys = kv[..., 5:20:3].copy(), kv[..., 6:20:3].copy()
    kv[..., 5:20:3], kv[..., 6:20:3] = ct * xs - sn * ys, sn * xs + ct * ys
    with torch.no_grad():
        out, _ = MODEL((torch.from_numpy(q).float(), torch.from_numpy(kv).float(), torch.zeros(len(due), kv.shape[1])))
        p = torch.softmax(out.reshape(len(due), -1), -1)
    best = p.argmax(-1).numpy()
    p = p.numpy()
    for j, (m, i) in enumerate(due):
        c, act = CARS[i], int(best[j])
        beta = c.get("beta", 1.0)
        if beta < 1.0 and not m.kickoff:
            w = p[j] ** math.log((1 + beta) / (1 - beta), 3)
            act = int(np.random.choice(len(w), p=w / w.sum()))
        old = m.act[i]
        if not m.kickoff and old < GROUND and act < GROUND and p[j][old] >= c.get("commit", 0.0) * p[j].max() and c.get("commit"):
            act = old
        m.act[i] = act
        m.moves[i].append((m.next[i] + (c.get("skip", 8) if not m.kickoff else 8) - 1, act))
        m.next[i] += c.get("skip", 8) if not m.kickoff else 8
        if m.next[i] <= m.tick:
            m.next[i] = m.tick + STEP


def main():
    wall = time.time()
    matches = [Match(O.get("seed", 1) * 1000 + 10 * k) for k in range(O.get("arenas", 8))]
    for _ in range(int(O.get("minutes", 5) * 60 * 120 / STEP)):
        if time.time() - BORN > O.get("seconds", 1e9):
            break
        for m in matches:
            m.look()
        think(matches)
        for m in matches:
            _memo.clear()
            m.drive()
    out = {}
    for m in matches:
        for i, s in enumerate(m.s):
            g = out.setdefault(CARS[i].get("tag") or ("person" if CARS[i].get("person") else "blue" if i < N else "orange"), {"min": 0.0})
            g["min"] += m.live / 60.0
            for k in STATS:
                g[k] = g.get(k, 0) + getattr(m.cars[i], k)
            for k, v in s.items():
                g[k] = g.get(k, 0.0) + v
    said = {}
    for m in matches:
        for k, v in m.said.items():
            said[k] = said.get(k, 0) + v
    print(json.dumps({"said": said, "label": O.get("label", ""), "score": [sum(m.score[k] for m in matches) for k in (0, 1)],
                      "scores": [m.score for m in matches],
                      "live": sum(m.live for m in matches) / 60.0, "tags": out, "wall": round(time.time() - wall, 1)}))


main()
