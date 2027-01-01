"""A car in RocketSim for the mechanics training (bakkesmod/src/mech*.cpp): no Rocket League needed.

It needs an installed BoostHub or RL Career Hub: their Python, RocketSim and its arena meshes. Run it with the hub's Python:

    "<RL Career Hub>\\resources\\python\\python.exe" scripts\\mechanics\\search.py half
"""
import math
import os
import sys

HOME = os.path.join(os.environ.get("APPDATA", ""), "rl-career-hub", "rlbot")
OWN = os.path.join(os.path.expanduser("~"), "Documents", "RL Career Core", "data", "rlbot")
ROOT = os.environ.get("RLBOT_DATA") or (HOME if os.path.isdir(os.path.join(HOME, "ripple-deps")) else OWN)
sys.path.insert(0, os.path.join(ROOT, "ripple-deps"))
import RocketSim as rs  # noqa: E402

rs.init(os.path.join(ROOT, "ripple-upstream", "src", "collision_meshes"))
TICK = 1 / 120


def clamp(v, a=-1.0, b=1.0):
    return max(a, min(b, v))


def dot(a, b):
    return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]


class Sim:
    """one car on an empty pitch; `step(controls)` is one tick of the physics"""

    def __init__(self, body="OCTANE"):
        self.body = body
        self.arena = None

    def place(self, pos, yaw, speed=0.0, boost=100.0, ball=None, air=None, pads=True):
        """`air`: (speed, nose, roof) of a run that begins in the air; `pads`: they count, so none may be taken from the run before"""
        if pads or not self.arena:  # (a new arena takes longer than the run)
            self.arena = rs.Arena(rs.GameMode.SOCCAR)
            self.car = self.arena.add_car(0, getattr(rs.CarConfig, self.body))
        s = rs.CarState()
        s.pos = rs.Vec(*pos)
        s.rot_mat = rs.Angle(yaw=yaw, pitch=0, roll=0).as_rot_mat()
        if air:
            f = norm(air[1])
            d = dot(f, air[2])
            u = norm([a - b * d for a, b in zip(air[2], f)])
            r = (u[1] * f[2] - u[2] * f[1], u[2] * f[0] - u[0] * f[2], u[0] * f[1] - u[1] * f[0])
            s.rot_mat = rs.RotMat(rs.Vec(*f), rs.Vec(*r), rs.Vec(*u))
        s.vel = rs.Vec(*air[0]) if air else rs.Vec(math.cos(yaw) * speed, math.sin(yaw) * speed, 0)
        s.boost = boost
        s.is_on_ground = not air
        self.car.set_state(s)
        b = self.arena.ball.get_state()
        b.pos = rs.Vec(*(ball or (0, -4000, 93)))
        b.vel = rs.Vec(0, 0, 0)
        b.ang_vel = rs.Vec(0, 0, 0)
        self.arena.ball.set_state(b)
        self.t = 0
        for _ in range(0 if air else 2):  # the wheels find the ground
            self.car.set_controls(rs.CarControls())
            self.arena.step(1)
        return self.look()

    def look(self):
        s = self.car.get_state()
        self.s = s
        self.pos, self.vel, self.w = s.pos.as_tuple(), s.vel.as_tuple(), s.ang_vel.as_tuple()
        m = s.rot_mat
        self.f, self.r, self.u = m.forward.as_tuple(), m.right.as_tuple(), m.up.as_tuple()
        b = self.arena.ball.get_state()
        self.ball, self.ballVel = b.pos.as_tuple(), b.vel.as_tuple()
        w = s.wheels_with_contact
        self.wheels = w if isinstance(w, int) else sum(bool(x) for x in w)
        return self

    def put(self, pos=None, vel=(0, 0, 0)):
        """the ball: back where it hangs, or off with a speed"""
        b = self.arena.ball.get_state()
        b.pos, b.vel, b.ang_vel = rs.Vec(*(pos or self.ball)), rs.Vec(*vel), rs.Vec(0, 0, 0)
        self.arena.ball.set_state(b)

    def step(self, **c):
        k = rs.CarControls()
        for name, v in c.items():
            setattr(k, name, v if isinstance(v, bool) else clamp(float(v)))
        self.car.set_controls(k)
        self.arena.step(1)
        self.t += 1
        return self.look()


def level(s, heading, kp=4.0, kd=0.75):
    """pitch, yaw, roll that bring the car flat on its wheels with its nose along `heading` (a flat direction)"""
    lf = (dot(heading, s.f), dot(heading, s.r), dot(heading, s.u))
    up = (s.f[2], s.r[2], s.u[2])
    wp, wy, wr = -dot(s.w, s.r), dot(s.w, s.u), -dot(s.w, s.f)
    yaw = math.atan2(lf[1], lf[0])
    pitch = math.atan2(-s.f[2], math.hypot(s.f[0], s.f[1]))
    roll = math.atan2(up[1], up[2])
    return dict(pitch=kp * pitch - kd * wp, yaw=kp * yaw - kd * wy, roll=kp * roll - kd * wr)


def norm(v):
    n = math.sqrt(dot(v, v)) or 1e-6
    return tuple(x / n for x in v)


def turn(s, nose, roof, kp=4.0, kd=0.75):
    """pitch, yaw, roll that turn the nose to one direction and the roof to another, the short way"""
    a = math.acos(clamp(dot(norm(nose), s.f)))
    x, y = dot(norm(nose), s.u), dot(norm(nose), s.r)
    n = math.hypot(x, y) or 1e-6
    wp, wy, wr = -dot(s.w, s.r), dot(s.w, s.u), -dot(s.w, s.f)
    return dict(pitch=clamp(kp * a * x / n - kd * wp), yaw=clamp(kp * a * y / n - kd * wy), roll=clamp(kp * math.atan2(dot(roof, s.r), dot(roof, s.u)) - kd * wr))


def push(s, to, most=1040.0):
    """the push that is missing to be at `to` as soon as boost can (uu/s2)"""
    n, t = (0, 0, 1), .15
    while t < 3.2:
        n = tuple(2 * (to[i] - s.pos[i] - s.vel[i] * t) / (t * t) + (650 if i == 2 else 0) for i in range(3))
        if dot(n, n) <= most * most:
            break
        t += .05
    return n
