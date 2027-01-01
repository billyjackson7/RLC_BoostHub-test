"""The numbers of the flip reset (struct Tune in bakkesmod/src/mech.h): wheels on the ball and the flip into the goal, with all six hitboxes.

    reset.py [seed] [seconds] [file]      prints the best sets; a run takes the real code through RocketSim, as drive.py does
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # noqa: E401,E702
import random
import time
from drive import Core, run

BODIES = ("OCTANE", "DOMINUS", "MERC", "BREAKOUT", "PLANK", "HYBRID")
GRID = dict(aim=(0, 400, 900, 1400, 2000, 3000, 4500, 7000), off=(32, 40, 48, 58, 70), under=(85, 92, 100, 108, 116), closer=(300, 330, 365, 400, 450), flat=(.6, 1, 1.5, 2.5), rest=(.3, .34, .38, .44, .5), soon=(0, 100, 200, 350),
            lo=(0, 20, 40), hi=(70, 80, 90, 100, 115), reach=(135, 150, 165, 180), up=(-.3, -.15, 0, .15, .3, .5), wait=(4, 8, 12, 18, 26, 34, 44), brake=(0, 4, 8, 14, 18), room=(8, 12, 16, 20, 26, 32, 40), jump=(4, 10, 16, 20, 24), x=(300, 340, 370, 400, 450), y=(600, 660, 720, 780, 840, 900), z=(1060, 1100, 1160),
            start=(-2600, -2200, -1900, -1600, -1300, -1000), pop=(104, 110, 116, 122, 130), pull=(600, 1000, 1500), lead=(45, 52, 60, 68))
START = dict(aim=400, off=15, under=90, closer=365, flat=1, rest=.8, soon=200, lo=45, hi=110, reach=180, up=0, wait=20, brake=18, room=18, jump=16, x=450, y=840, z=1160, start=-1700, pop=118, pull=1500, lead=70)


def worth(core, q, lessons=("reset-4",)):
    core.ask("tune " + " ".join(str(q[k]) for k in GRID))
    n, told = 0.0, []
    for lesson in lessons:
        for i, body in enumerate(BODIES * 2):
            # the second time a little different: nobody hits the ball twice in the same way
            r = run(core, lesson, demo=True, body=body, side=1 if i % 2 else -1, ball=None if i < 6 or lesson != "reset-4" else (3100 * (-1 if i % 2 else 1), q["start"] + 12, 93, (-1145 if i % 2 else 1145), 815, 0))
            n += max(0, 4 - r["slip"] / 60) if r["touch"] >= 0 else 0
            n += (4 if r["touch"] >= 0 else 0) + (4 if r["clean"] else 0) + (6 if r["goal"] else 0)
            told.append("G" if r["goal"] else "c" if r["clean"] else "r" if r["touch"] >= 0 else "-")
    return n, "".join(told)


if __name__ == "__main__":
    random.seed(int(sys.argv[1]) if len(sys.argv) > 1 else 1)
    end = time.time() + (float(sys.argv[2]) if len(sys.argv) > 2 else 50)
    core = Core()
    # (sets of an earlier search to go on from: a file with one of its lines each)
    first = [eval(x[x.index("{"):]) for x in open(sys.argv[3])] if len(sys.argv) > 3 else [START]
    pop = sorted([(*worth(core, q), q) for q in first], key=lambda p: -p[0])
    while time.time() < end:
        q = dict(random.choice(pop[:8])[2])
        for k in random.sample(list(GRID), random.choice((1, 2, 3, 4))):
            g = GRID[k]  # mostly the next one, now and then any
            at = min(range(len(g)), key=lambda i: abs(g[i] - q[k]))
            q[k] = g[max(0, min(len(g) - 1, at + random.choice((-1, 1))))] if random.random() < .7 else random.choice(g)
        if all(q != p[2] for p in pop):
            pop.append((*worth(core, q), q))
            pop.sort(key=lambda p: -p[0])
            del pop[30:]
    for p in pop[:4]:
        print(*p)
    core.close()
