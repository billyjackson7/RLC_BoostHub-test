"""The mechanics training's own code (bakkesmod/src/mech.cpp) in RocketSim: does the demo work, does it judge right?

    drive.py [half speed air wall reset]   (all of them, or some: side by side they are done sooner)
                        every lesson's demo, the step by step mode, and players with one fault each: what it says
    drive.py ghosts     writes bakkesmod/src/mech_ghost.inl (the perfect runs beside the car)
"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))  # noqa: E401,E702
import math
import random
import subprocess
from phys import Sim, TICK, clamp, dot, norm, push, turn

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
EXE = os.path.join(REPO, "bakkesmod", "build", "rlcc_mech_sim.exe")
LESSONS = [f"{m}-{n}" for m in ("half", "speed", "air", "wall", "reset") for n in (1, 2, 3, 4)]
FAULTS = ["None", "NoBoost", "NoJump", "JumpLate", "NoFlip", "DoubleJump", "FlipLate", "FlipCrooked", "FlipStraight", "FlipSide", "NoCancel",
          "CancelEarly", "CancelLate", "LetGo", "NoRoll", "RollLate", "RollWrong", "Roof", "Crooked", "TooSlow", "MissedBall",
          "JumpShort", "NoSecond", "SecondLate", "Backflip", "FlatNose", "BoostLate", "TooLow", "JumpLow", "JumpHigh", "NoTurn", "TurnLate", "TurnWrong", "NoseOff", "NoPush", "PushHard", "PushSoft", "TooClose", "TooFar", "WideShot", "BodyTouch",
          "NoReset", "FlipEarly", "NoShot", "ShotLate", "ShotCrooked"]
STEPS = ["Go", "Jump", "Flip", "Cancel", "Roll", "Land", "Ball", "Second", "Turn", "Fly", "Touch", "Shot", "Push", "Brake"]
AWAY, PLAYS, HANGS, FLIES = range(4)
SIMS = {}
NAMES = ("throttle", "steer", "pitch", "yaw", "roll")


class Core:
    def __init__(self):
        self.p = subprocess.Popen([EXE], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True, bufsize=1, creationflags=0x08000000)

    def ask(self, line):
        self.p.stdin.write(line + "\n")
        self.p.stdin.flush()
        return self.p.stdout.readline().split()

    def close(self):
        self.p.stdin.close()
        try:
            self.p.wait(5)
        except subprocess.TimeoutExpired:  # (a busy PC)
            self.p.kill()


def run(core, lesson, mode=4, player=None, demo=False, side=1, slow=35, stage=0, body="OCTANE", log=None, secs=7.0, ball=None):
    """one run; player(sim, t, last) -> dict of controls. Returns what the judge said"""
    a = core.ask(f"start {lesson} {mode} {slow} {side} {int(demo)} {stage}" + ("".join(" %g" % x for x in ball) if ball else ""))
    v = [float(x) for x in a[1:]]
    sim = SIMS.setdefault(body, Sim(body))
    kind = int(v[8])
    sim.place(v[:3], math.radians(v[3]), v[4], 100.0, v[5:8], (v[11:14], v[14:17], v[17:20]) if v[10] else None, pads=kind == PLAYS)
    ball0 = sim.ball
    hit, out, waits, asked, r, was = False, None, 0, [], None, None
    t = 0
    while t < secs / TICK:
        c = player(sim, t, r) if player else {}
        nums = [TICK, *sim.pos, *sim.vel, *sim.w, *sim.f, *sim.r, *sim.u]
        if kind in (AWAY, PLAYS):
            hit = hit or math.dist(sim.ball[:2], ball0[:2]) > 1
        elif was is not None:  # it was touched when its speed is not what gravity makes of it
            hit = hit or math.dist(sim.ballVel, (was[0], was[1], was[2] - 650 * TICK)) > 25 and math.dist(sim.ballVel, was) > 25
        was = sim.ballVel
        line = "s " + " ".join("%.5g" % x for x in nums) + f" {0 if sim.pos[2] > 150 and abs(sim.pos[0]) < 3950 else sim.wheels} {sim.wheels} " + " ".join("%.5g" % x for x in (*sim.ball, *sim.ballVel)) + f" {int(hit)} "
        line += " ".join("%.4g" % c.get(k, 0) for k in NAMES) + " " + " ".join(str(int(bool(c.get(k)))) for k in ("jump", "boost", "handbrake"))
        a = core.ask(line)
        x = a[1:]
        slip = r["slip"] if r and r["touch"] >= 0 else math.hypot(sim.vel[0] - sim.ballVel[0], sim.vel[1] - sim.ballVel[1])
        r = dict(slip=slip, phase=int(x[8]), step=STEPS[int(x[9])], frozen=x[10] == "1", pace=float(x[11]), over=x[12] == "1", clean=x[13] == "1", fault=FAULTS[int(x[14])], time=float(x[15]) % 1000,
                 jump=float(x[16]), flip=float(x[17]), cancel=float(x[18]), roll=float(x[19]), land=float(x[20]), end=float(x[21]), off=float(x[22]), second=float(x[23]), turn=float(x[24]), fly=float(x[25]), touch=float(x[26]), shot=float(x[27]), nose=float(x[28]), held=x[29] == "1", grades=x[34], side=int(x[35]), goal=float(x[15]) >= 999, ring=(float(x[36]), float(x[37])), ask=x[38] == "1")
        if x[30] == "1":
            sim.put(vel=[float(n) for n in x[31:34]]), sim.look()
            was = sim.ballVel
        elif r["held"] and kind == HANGS:
            sim.put([float(n) for n in x[31:34]]), sim.look()
            was = sim.ballVel
        if r["frozen"]:  # the game stands still: nothing moves
            waits += 1
            if not asked or asked[-1] != r["step"]:
                asked.append(r["step"])
            if waits > 3000:
                break
            continue
        k = {n: float(x[i]) for i, n in enumerate(NAMES)}
        k.update(jump=x[5] == "1", boost=x[6] == "1", handbrake=x[7] == "1")
        if log is not None and r["phase"] == 2:
            log.append((t, k, sim.pos, sim.f, sim.u))
        if r["over"] or r["phase"] == 3:
            break
        sim.step(**k)
        t += 1
    r["wide"] = wide(sim.ball, sim.ballVel)
    r.update(yaw=math.radians(v[3]), track=int(v[21]), waits=asked, ticks=t, speed=math.hypot(*sim.vel[:2]), waited=waits)
    return r


def wide(p, v):
    """how far beside the middle of the goal the ball passes its line (9999: it never gets there)"""
    p, v = list(p), list(v)
    for _ in range(300):
        v[2] -= 650 / 60
        p = [a + b / 60 for a, b in zip(p, v)]
        if p[2] < 93 and v[2] < 0:
            p[2], v = 93, [v[0] * .97, v[1] * .97, v[2] * -.6]
        if abs(p[0]) > 4000:
            break
        if p[1] > 5120:
            return p[0]
    return 9999


def tell(name, r):
    d = lambda a, b: "-" if a < 0 or b < 0 else "%.2f" % (a - b)  # noqa: E731
    if name.split()[0].split("-")[0] in ("air", "wall", "reset") or "(" in name and name.split("(")[1].split("-")[0] in ("air", "wall", "reset"):
        after = [n for n in ("second", "turn", "fly", "touch", "shot") if r[n] >= 0]
        print(f"  {name:36} {'clean' if r['clean'] else r['fault']:11} {r['grades']} jump {r['jump']:.2f} " + " ".join(f"{n} {r[n]:.2f}" for n in after) + (" GOAL" if r["goal"] else "") + f" nose {r['nose']:.0f} end {r['end']:.2f} time {r['time']:.2f}"
              + (f" stood for {' '.join(r['waits'])}" if r["waits"] else ""))
        return
    print(f"  {name:34} {'clean' if r['clean'] else r['fault']:13} {r['grades']} jump {r['jump']:.2f} flip +{d(r['flip'], r['jump'])} cancel +{d(r['cancel'], r['flip'])} roll +{d(r['roll'], r['flip'])} "
          f"land +{d(r['land'], r['flip'])} off {r['off']:.0f} time {r['time']:.2f}" + (f" stood for {' '.join(r['waits'])}" if r["waits"] else ""))


def person(move, side=1, jump=.3, hold=.07, gap=.05, flip=None, cancel=None, keep=9.0, roll=None, rollSide=None, upright=.6, boost=True, lands=True, nojump=False, stick=1.0):
    """somebody who plays by time, as people do: no help from the car's place except for the landing"""
    half = move == "half"
    flip = flip if flip is not None else (180 if half else 40)
    cancel = cancel if cancel is not None else (.33 if half else .07)
    roll = roll if roll is not None else (.38 if half else .12)
    mem = dict(up=False)

    def play(sim, t, last):
        s = t * TICK
        c = dict(throttle=-1.0 if half else 1.0, boost=boost and not half)
        f = jump + hold + gap
        if nojump:
            return c
        if jump <= s < jump + hold:
            c["jump"] = True
        if s >= f:
            d = s - f
            c["throttle"] = 1.0
            if d < .06:
                c["jump"] = True
            if d < cancel:
                a = math.radians(flip)
                c["pitch"], c["yaw"] = -math.cos(a) * stick, math.sin(a) * side * stick
            elif d < cancel + keep:
                c["pitch"] = -1.0 if half else 1.0
            if d > max(roll, cancel) and not mem["up"]:
                c["roll"] = (rollSide or side) * 1.0
                if half and sim.u[2] > upright or not half and d > .6:
                    mem["up"] = True
            if mem["up"] and lands:
                from phys import level, dot
                w = (0, 1, 0) if half else (-sim.pos[0], -sim.pos[1], 0) if last and last["step"] == "Ball" else None
                if w is None:
                    w = (sim.vel[0], sim.vel[1], 0)
                n = math.hypot(w[0], w[1]) or 1
                w = (w[0] / n, w[1] / n, 0)
                if sim.wheels < 3:
                    c.update(level(sim, w))
                else:
                    c.update(pitch=0, roll=0, yaw=0, steer=clamp(4 * math.atan2(dot(w, sim.r), dot(w, sim.f))))
            if half and d > .5:
                c["boost"] = boost
        return c
    return play


def flyer(move, hold=.2, gap=.04, tilt=True, keeps=False, second=True, boostAt=0.0, boost=True, aim=True, jumpAt=430, jumps=True, rollAfter=.1, rolls=1.0):
    """somebody in the air who does everything as it should be, a tenth of a second behind, except for what is given"""
    mem = dict(jump=None, touch=None)

    def play(sim, t, last):
        s = t * TICK
        c = dict(throttle=1.0)
        side = last["side"] if last else 1
        if move == "air":
            if s < .2:
                return c
            d = s - .2
            c["boost"] = boost and d >= boostAt
            if d < hold:
                c.update(jump=True, pitch=1.0 if tilt else 0.0)
            elif d < hold + gap + .03:
                c.update(jump=second and d >= hold + gap, pitch=1.0 if keeps else 0.0)
            elif aim:
                c.update(turn(sim, push(sim, sim.ball), (0, 0, 1)))
            return c
        if move == "wall":
            if mem["jump"] is None:
                if sim.pos[2] >= jumpAt and jumps:
                    mem["jump"] = s
                    c["jump"] = True
                return c
            d = s - mem["jump"]
            c["jump"] = d < .08
            if d >= rollAfter:
                n = push(sim, sim.ball) if aim else (0, 1, -.2)
                k = turn(sim, n, (0, 0, 1))
                if sim.u[2] < .7:
                    k["roll"] = rolls * side if rolls else 0
                c.update(k)
                c["boost"] = boost and dot(norm(n), sim.f) > .8
        return c
    return play



def resetter(gas=1.0, react=.1, brake=.15, jumpAfter=.05, hold=.14, roll=True, boost=True, level=True, wait=.3, shot=True, flip=0.0, early=None, shake=0.0):
    """somebody who follows the ring and the lights on the screen, a tenth of a second behind and not quite exactly"""
    mem = {}

    def play(sim, t, last):
        s, c = t * TICK, dict(throttle=gas)
        side = last["side"] if last else 1
        k = 1 if sim.ball[0] < 0 else -1  # away from the wall
        if t == 0 and sim.pos[2] > 100:
            mem["off"] = s
        if "off" not in mem:
            way = norm((-k * .81, .588, 0))
            sgn = -1 if way[0] < 0 else 1
            d = (sgn * sim.u[2] * abs(way[0]), way[1], -sgn * sim.u[0] * abs(way[0]))
            c["steer"] = clamp(4 * math.atan2(dot(d, sim.r), dot(d, sim.f)))
            if "left" not in mem and abs(sim.u[0]) > .5 and sim.ballVel[0] * k > 120 and math.dist(sim.pos, sim.ball) < 300:
                mem["left"] = s
            if "left" in mem:
                d = s - mem["left"] - react
                if 0 <= d < brake:
                    c["throttle"] = -1.0
                if d >= brake + jumpAfter:
                    mem["off"] = s
            return c
        d = s - mem["off"]
        c["throttle"] = 0.0
        c["jump"] = d < hold and mem["off"] > 0
        if sim.wheels >= 3 and "touch" not in mem and sim.pos[2] > 300 and d > .25:
            mem["touch"] = s
        if early is not None and d >= early and "touch" not in mem:
            return dict(c, jump=True, pitch=-1.0)
        seen = mem.setdefault("seen", [])
        seen.append(((last or {}).get("ring", (0, 0)), (last or {}).get("ask", False), sim.u[2], 1.6 * math.atan2(-sim.r[2], -sim.u[2]) + .3 * dot(sim.w, sim.f)))
        ring, ask, up, lean = seen[max(0, len(seen) - 1 - round(react / TICK))]  # what one saw a moment ago
        if "touch" in mem and shot and s - mem["touch"] >= wait:
            r = math.radians(flip)
            return dict(c, pitch=-math.cos(r), yaw=math.sin(r), jump=s - mem["touch"] < wait + .04)
        if d < hold + .05 and mem["off"] > 0:
            return c
        c["boost"] = boost and ask
        if roll and up > -.45 and "turned" not in mem:
            c["roll"] = -side * 1.0
        elif level:
            mem["turned"] = True
            c.update(pitch=-ring[1], yaw=ring[0])
            if abs(lean) > .25:  # the other wheels: a little air roll
                c["roll"] = clamp(lean)
        for n in ("pitch", "yaw", "roll"):
            c[n] = clamp(c.get(n, 0) + random.gauss(0, shake))
        return c
    return play


def everything(moves):
    core = Core()
    mine = [l for l in LESSONS if l.split("-")[0] in moves]
    print("demo")
    for body in ("OCTANE", "DOMINUS", "MERC", "BREAKOUT", "PLANK", "HYBRID"):
        for l in mine:
            first = {"air-4": 6, "wall-4": 12}.get(l)
            for side in (1, -1) if first is None else range(5):  # (both sides, or every one of the five places)
                tell(f"{l} {body.lower()} {side}", run(core, l if first is None else f"{l}#{first + side}", demo=True, side=side if first is None else 1, body=body))
    print("step by step: does what it is asked, one thing at a time")

    def learner(sim, t, r):
        half = lesson.startswith("half")
        c = dict(throttle=-1.0 if half else 1.0, boost=True)
        s = r["step"] if r else "Go"
        tick[0] += 1
        if r and r["frozen"] and tick[0] % 40 < 20:
            return c  # thinks about it
        if s == "Jump" and lesson.startswith("air"):
            c.update(jump=True, pitch=1.0)
        elif s == "Jump":
            c["jump"] = tick[0] % 8 < 4
        elif s == "Flip":
            c.update(pitch=1.0 if half else -.8, yaw=0 if half else .6 * r["side"], jump=tick[0] % 8 < 4)
        elif s == "Cancel":
            c.update(pitch=-1.0 if half else 1.0)
        elif s == "Roll":
            c.update(pitch=-.7 if half else .7, roll=1.0 * r["side"])
        elif s == "Second":
            c["jump"] = tick[0] % 8 < 4
        elif s == "Turn":
            c.update(roll=r["side"] * (-1.0 if lesson.startswith("reset") else 1.0))
        elif s == "Brake":
            c.update(throttle=-1.0)
        elif s == "Shot":
            c.update(pitch=-1.0, jump=tick[0] % 8 < 4)
        elif s in ("Land", "Ball"):
            c.update(throttle=1.0)
        return c
    for lesson in mine:
        tick = [0]
        tell(lesson, run(core, lesson, mode=1, player=learner))
    print("players: who, and what the training says")

    def say(n, l, **k):
        m = l.split("-")[0]
        tell(f"{n} ({l})", run(core, l, player=resetter(**k) if m == "reset" else (person if m in ("half", "speed") else flyer)(m, **k)))
    if "half" in moves:
        for l in ("half-1", "half-2", "half-3", "half-4"):
            say("good", l)
        say("left", "half-3", side=-1)
        say("cancels early .10", "half-2", cancel=.10)
        say("cancels early .18", "half-3", cancel=.18)
        say("a bit early .24", "half-3", cancel=.24)
        say("a bit late .44", "half-3", cancel=.44)
        say("cancels late .52", "half-2", cancel=.52)
        say("never cancels", "half-2", cancel=9)
        say("no roll", "half-2", roll=9)
        say("double jump", "half-2", stick=0, cancel=9)
        say("crooked flip", "half-2", flip=140)
        say("no jump", "half-2", nojump=True)
        say("waits long for the flip", "half-2", gap=.5)
        say("never flips", "half-2", gap=3)
        say("lets go", "half-2", keep=.08)
    if "speed" in moves:
        for l in ("speed-1", "speed-2", "speed-3"):
            say("good", l)
            say("slower hands .12", l, cancel=.12)
        say("cancels late .22", "speed-2", cancel=.22)
        say("cancels late .22", "speed-3", cancel=.22)
        say("too straight", "speed-2", flip=8)
        say("too much side", "speed-2", flip=80)
        say("to the other side", "speed-3", side=-1)
        say("rolls the wrong way", "speed-2", rollSide=-1)
        say("no roll", "speed-2", roll=9)
        say("no boost", "speed-3", boost=False)
        say("never cancels", "speed-2", cancel=9)
        say("lets go", "speed-2", keep=.05)
        say("never flips", "speed-3", nojump=True)
        say("jumps late", "speed-3", jump=1.1)
    if "air" in moves:
        for l in ("air-1", "air-2", "air-3", "air-4"):
            say("good", l)
        say("first jump .12", "air-3", hold=.12)
        say("only taps it", "air-2", hold=.05)
        say("stick still back", "air-1", keeps=True)
        say("no stick", "air-1", tilt=False)
        say("no stick", "air-2", tilt=False, aim=False)
        say("no second jump", "air-3", second=False)
        say("second jump late", "air-1", gap=.5)
        say("boosts late", "air-2", boostAt=1.0)
        say("never boosts", "air-3", boost=False)
        say("does not aim", "air-3", aim=False)
        say("does not jump", "air-3", hold=0, second=False)
    if "wall" in moves:
        for l in ("wall-1", "wall-2", "wall-3", "wall-4"):
            say("good", l)
        say("jumps high 800", "wall-3", jumpAt=800)
        say("rolls after .35", "wall-3", rollAfter=.35)
        say("jumps in the curve", "wall-1", jumpAt=40)
        say("jumps far too high", "wall-1", jumpAt=1120)
        say("never jumps", "wall-3", jumps=False)
        say("does not roll", "wall-1", rolls=0)
        say("rolls the long way", "wall-1", rolls=-1.0)
        say("rolls late", "wall-1", rollAfter=1.0)
        say("no boost", "wall-2", boost=False)
        say("aims elsewhere", "wall-2", aim=False)
        say("no boost", "wall-3", boost=False)
    if "reset" in moves:
        # in every stage of the coach: with his help in slow motion, with less of it, and as in a match
        for stage, name in ((1, "slow, much help"), (2, "faster, some help"), (3, "full speed, no help")):
            for l in ("reset-1", "reset-2", "reset-3", "reset-4"):
                random.seed(4)
                n = [run(core, l, mode=0, stage=stage, side=1 if i % 2 else -1, body=("OCTANE", "DOMINUS", "MERC")[i % 3], player=resetter(
                    react=random.uniform(.06, .16), brake=random.uniform(.08, .2), hold=random.uniform(.08, .2), wait=random.uniform(.15, .5), shake=.1)) for i in range(20)]
                bad = sorted({r["fault"] for r in n if not r["clean"]})
                print(f"  follows the ring, {name:20} ({l}): {sum(r['clean'] for r in n):2} of 20 clean, {sum(r['goal'] for r in n):2} goals" + (f"; else {' '.join(bad)}" if bad else ""))
        say("does not drive", "reset-1", gas=.35)
        say("does not brake", "reset-1", brake=0, react=.02, jumpAfter=0)
        say("jumps late", "reset-1", jumpAfter=.6)
        say("never jumps", "reset-1", jumpAfter=5)
        say("does not turn", "reset-2", roll=False, level=False)
        say("does not boost", "reset-2", boost=False)
        say("presses too early", "reset-3", early=.4)
        say("never flips", "reset-3", shot=False)
        say("flips late", "reset-3", wait=1.15)
        say("flips to the side", "reset-3", flip=90)
    core.close()


def ghosts():
    """the demo of the lesson that needs each place, 30 pictures a second, seen from where it began"""
    core = Core()
    runs = []
    # (a lesson with five places rolls its dice: "#" asks for the one with this track)
    for want, lesson in enumerate(["half-3", "speed-2", "speed-3", "speed-4#3", "speed-4#4", "air-3", *(f"air-4#{k}" for k in range(6, 11)), "wall-3", *(f"wall-4#{k}" for k in range(12, 17)), "reset-3", "reset-2", "reset-4"]):
        log = []
        r = run(core, lesson, demo=True, log=log)
        assert r["clean"] and r["track"] == want, (lesson, want, r)
        runs.append((log, r["side"], r["yaw"]))
        print(lesson, want, "%.2f s" % (len(log) * TICK), "time", round(r["time"], 2), "side", r["side"])
    core.close()
    out = ["// Made by scripts/mechanics/drive.py ghosts: the perfect driver of mech.cpp in RocketSim, 30 pictures a second, in the", "// frame of its start (forward, right, up; uu, height x10, directions x1000). Flips to the right; the left is its mirror.",
           "struct GhostRun {", "\tint n;", "\tconst Rec* at;", "};"]
    for i, (log, side, yaw) in enumerate(runs):
        p0 = log[0][2]
        f = (math.cos(yaw), math.sin(yaw))
        r = (-f[1] * side, f[0] * side)  # (recorded to the left: kept as if it went to the right)
        rows = []
        # a press shorter than a picture is not lost: it is in the next one
        press = [False] + [log[j][1]["jump"] and not log[j - 1][1]["jump"] for j in range(1, len(log))]
        for j in range(0, len(log), 4):
            if any(press[max(0, j - 3):j + 1]):
                log[j][1]["jump"] = True
        for (_, k, p, fw, up) in log[::4] + [log[-1]]:
            d = (p[0] - p0[0], p[1] - p0[1])
            loc = lambda v: (v[0] * f[0] + v[1] * f[1], v[0] * r[0] + v[1] * r[1], v[2])  # noqa: E731
            lf, lu = loc(fw), loc(up)
            a = loc((d[0], d[1], p[2]))
            nums = [round(a[0]), round(a[1]), round(a[2] * 10), *(round(x * 1000) for x in lf), *(round(x * 1000) for x in lu), *(round(k[n] * 100 * (side if n in ("yaw", "roll") else 1)) for n in ("throttle", "pitch", "yaw", "roll")),
                    int(k["jump"]) | int(k["boost"]) << 1 | int(k["handbrake"]) << 2]
            rows.append("{" + ", ".join(str(int(x)) for x in nums) + "}")
        out.append(f"const Rec kG{i}[] = {{")
        out += ["\t" + ", ".join(rows[j:j + 3]) + "," for j in range(0, len(rows), 3)]
        out.append("};")
    out.append("const GhostRun kGhost[] = {" + ", ".join("{int(sizeof kG%d / sizeof kG%d[0]), kG%d}" % (i, i, i) for i in range(len(runs))) + "};")
    out.append(f"constexpr int kGhosts = {len(runs)};")
    open(os.path.join(REPO, "bakkesmod", "src", "mech_ghost.inl"), "w", newline="\n").write("\n".join(out) + "\n")


if __name__ == "__main__":
    ghosts() if "ghosts" in sys.argv else everything([m for m in ("half", "speed", "air", "wall", "reset") if m in sys.argv] or ("half", "speed", "air", "wall", "reset"))
