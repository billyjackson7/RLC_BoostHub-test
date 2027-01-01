"""The best half flip and speed flip kickoff there is in the physics: the numbers the lessons aim at (mech.cpp).

    search.py half | kickoff        about a minute; prints the best runs found
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # noqa: E401,E702
import math
import random
import time
from phys import Sim, level, clamp, dot

LIMIT = float(os.environ.get("SECONDS", "40"))


def half(sim, p, log=None):
    """p: hold, gap (ticks from letting go of jump to the dodge), cancel, roll, side, look for the ground"""
    s = sim.place((0, 0, 17), 0.0, -800.0)
    way = (-1.0, 0.0, 0.0)  # where it drives: behind it
    jump = 12
    dodge = jump + p["hold"] + p["gap"]
    landed = None
    done = False
    t = 0
    while t < 330:
        c = dict(throttle=-1.0)
        if jump <= t < jump + p["hold"]:
            c["jump"] = True
        if t >= dodge:
            d = t - dodge
            c["throttle"] = 1.0
            if d < p["cancel"]:
                c.update(pitch=1.0, jump=d < 2)
            else:
                c["pitch"] = -1.0
                if d >= p["roll"]:
                    c["roll"] = p["side"]
                    done = done or d > p["roll"] + 8 and s.u[2] > p["flat"]
                    if done:
                        c.update(level(s, way))
            if d > 40:
                c["boost"] = True
        on = s.wheels
        if t > dodge + 30 and on >= 3 and landed is None:
            landed = t
        if landed is not None:
            c = dict(throttle=1.0, boost=True, handbrake=t - landed < 8, steer=clamp(4 * math.atan2(dot(way, s.r), dot(way, s.f))))
        if log is not None:
            log.append((t, c, s.pos, s.vel, s.f, s.u, on))
        s = sim.step(**c)
        t += 1
        if landed is not None and -s.vel[0] > 1400 and s.f[0] < -.9:
            return t - jump + abs(s.f[1]) * 10, landed - dodge, -s.pos[0]
    return 999, landed or 999, -s.pos[0]


def kick(sim, p, log=None, spot=((-2048, -2560, 17), math.pi / 4)):
    """from a diagonal kickoff to the ball"""
    s = sim.place(spot[0], spot[1], 0.0, 33.3, (0, 0, 93))
    side = p["side"]
    jump = p["drive"] + p["steer"]
    dodge = jump + p["hold"] + p["gap"]
    t = 0
    landed = None
    while t < 480:
        c = dict(throttle=1.0, boost=True)
        to = (s.ball[0] - s.pos[0], s.ball[1] - s.pos[1])
        n = math.hypot(*to)
        aim = (to[0] / n, to[1] / n, 0.0)
        if t < p["drive"]:
            pass
        elif t < jump:
            c["steer"] = -side * p["steerBy"]
        elif t < jump + p["hold"]:
            c.update(jump=True)
        elif t < dodge:
            pass
        elif landed is None:
            d = t - dodge
            if d < p["cancel"]:
                c.update(jump=d < 2, pitch=-p["dp"], yaw=side * p["dy"])
            elif d < p["roll"]:
                c.update(pitch=1.0)
            else:
                c.update(pitch=p["late"], roll=side * 1.0, yaw=side * p["yaw"])
                if d > 70:
                    c.update(level(s, aim))
            if d > 40 and s.wheels >= 3:
                landed = t
        if landed is not None:
            c.update(steer=clamp(4 * math.atan2(dot(aim, s.r), dot(aim, s.f))), handbrake=t - landed < 6)
        if log is not None:
            log.append((t, c, s.pos, s.vel, s.f, s.u, s.wheels))
        s = sim.step(**c)
        t += 1
        if abs(s.ball[0]) + abs(s.ball[1]) > 1:
            return t, landed or 0, math.hypot(*s.vel[:2])
    return 999, landed or 999, 0


def front(sim, log=None):
    """the same kickoff with a plain front flip, and with none at all"""
    out = []
    for flip in (False, True):
        s = sim.place((-2048, -2560, 17), math.pi / 4, 0.0, 33.3, (0, 0, 93))
        t = 0
        while t < 480:
            c = dict(throttle=1.0, boost=True)
            if flip and 60 <= t < 66:
                c["jump"] = True
            if flip and 72 <= t < 75:
                c.update(jump=True, pitch=-1.0)
            if s.wheels >= 3:
                c["steer"] = clamp(3 * math.atan2(-s.pos[0] * s.r[0] - s.pos[1] * s.r[1], -s.pos[0] * s.f[0] - s.pos[1] * s.f[1]))
            s = sim.step(**c)
            t += 1
            if abs(s.ball[0]) + abs(s.ball[1]) > 1:
                break
        out.append(t)
    return out


def climb(run, sim, first, steps, keys):
    best, at = run(sim, first), first
    end = time.time() + LIMIT
    found = [(best, dict(at))]
    while time.time() < end:
        q = dict(random.choice(found[:6])[1])
        for k in random.sample(keys, random.choice((1, 1, 2, 3))):
            lo, hi, st = steps[k]
            v = q[k] + random.choice((-4, -2, -1, 1, 2, 4)) * st
            q[k] = round(max(lo, min(hi, v)), 3)
        r = run(sim, q)
        if all(q != f[1] for f in found):
            found.append((r, q))
            found.sort(key=lambda x: x[0][0])
            del found[40:]
    return found


if __name__ == "__main__":
    random.seed(int(sys.argv[2]) if len(sys.argv) > 2 else 1)
    sim = Sim()
    if sys.argv[1] == "half":
        st = dict(hold=(6, 12, 1), gap=(3, 8, 1), cancel=(3, 40, 1), roll=(4, 70, 1), flat=(-0.2, .98, .05))
        f = climb(half, sim, dict(hold=8, gap=5, cancel=24, roll=30, side=1.0, flat=.5), st, list(st))
    else:
        print("no flip, front flip: ticks to the ball", front(sim))
        st = dict(drive=(5, 90, 2), steer=(0, 30, 1), steerBy=(0, 1, .1), hold=(5, 12, 1), gap=(3, 8, 1), cancel=(4, 20, 1), roll=(3, 50, 1),
                  dp=(.3, 1, .1), dy=(.2, 1, .1), late=(-1, 1, .25), yaw=(-1, 1, .25))
        f = climb(kick, sim, dict(drive=44, steer=16, steerBy=.5, hold=8, gap=4, cancel=4, roll=40, dp=.7, dy=.8, late=.5, yaw=0, side=1.0), st, list(st))
    for r, q in f[:8]:
        print([round(v, 1) for v in r], q)
