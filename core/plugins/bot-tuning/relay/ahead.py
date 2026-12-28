"""Bots (BoostHub): the match as it will be when the bot's answer arrives (test_ahead.py).

ChadGPT 3v3 learned to play with answers that take no time. In a match one of its decisions takes 10 to 30 ms, up to four
physics ticks, and it is very touchy about that: a few ticks later than it was trained and a team as good as Nexto loses
every match (docs/research/chadgpt-3v3.md). The relay knows how long its answers take, so it shows it the ball and all
cars that much further along their path: a few hundredths of a second, in which hardly anything but speed, spin and
gravity counts.

`Ahead` rewrites the game states; `Lead` works out by how many ticks, from the answers as they come.
"""

import math

GRAVITY = 650.0
BALL_REST = 92.75
TICK = 1.0 / 120.0
MOST = 7                    # ticks: past this a straight line says nothing any more, and the bot is too slow anyway
WINDOW = 240                # answers between two looks (two seconds)


def turned(pitch, yaw, roll, w, dt):
    """The rotation (pitch, yaw, roll as Rocket League counts them) after spinning with `w` (rad/s) for dt seconds."""
    x, y, z = w
    speed = math.sqrt(x * x + y * y + z * z)
    a = speed * dt
    if a < 1e-5:
        return pitch, yaw, roll
    k = (x / speed, y / speed, z / speed)
    cp, sp, cy, sy, cr, sr = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw), math.cos(roll), math.sin(roll)
    fwd = _spin((cp * cy, cp * sy, sp), k, a)
    up = _spin((-cr * sp * cy - sr * sy, -cr * sp * sy + sr * cy, cp * cr), k, a)
    pitch = math.asin(max(-1.0, min(1.0, fwd[2])))
    yaw = math.atan2(fwd[1], fwd[0]) if abs(fwd[0]) + abs(fwd[1]) > 1e-6 else yaw
    cp, sp, cy, sy = math.cos(pitch), math.sin(pitch), math.cos(yaw), math.sin(yaw)
    return pitch, yaw, math.atan2(up[1] * cy - up[0] * sy, up[2] * cp - (up[0] * cy + up[1] * sy) * sp)


def _spin(v, k, a):
    c, s = math.cos(a), math.sin(a)
    d = (k[0] * v[0] + k[1] * v[1] + k[2] * v[2]) * (1.0 - c)
    return (v[0] * c + (k[1] * v[2] - k[2] * v[1]) * s + k[0] * d,
            v[1] * c + (k[2] * v[0] - k[0] * v[2]) * s + k[1] * d,
            v[2] * c + (k[0] * v[1] - k[1] * v[0]) * s + k[2] * d)


class Lead:
    """How many ticks ahead: what a decision takes, and the tick the game needs to take it in."""

    def __init__(self, ms):
        self.ticks = self.of(ms)
        self.took = []

    @staticmethod
    def of(ms):
        return max(1, min(MOST, int(float(ms or 0.0) * 0.12) + 1))

    def answered(self, ms):
        """An answer took `ms`. Every fourth is a decision, the others come at once: the slow quarter counts, its middle."""
        self.took.append(ms)
        if len(self.took) < WINDOW:
            return
        slow = sorted(self.took)[-(WINDOW // 4):]
        self.took = []
        want = self.of(slow[len(slow) // 2])
        self.ticks += (want > self.ticks) - (want < self.ticks)     # a step at a time


class Ahead:
    def __init__(self, flat):
        self.flat = flat

    def message(self, body, ticks):
        """A game state (its bytes) `ticks` further on."""
        msg = self.flat.CorePacket.unpack(body).message
        if not isinstance(msg, self.flat.GamePacket) or ticks <= 0:
            return body
        self.move(msg, ticks * TICK)
        return self.flat.CorePacket(msg).pack()

    def move(self, packet, dt):
        for ball in packet.balls:
            ph = ball.physics
            p, v = ph.location, ph.velocity
            p.x, p.y, z = p.x + v.x * dt, p.y + v.y * dt, p.z + v.z * dt
            if z > BALL_REST:
                p.z = max(BALL_REST, z - 0.5 * GRAVITY * dt * dt)
                v.z -= GRAVITY * dt
        ground = self.flat.AirState.OnGround
        for car in packet.players:
            if car.demolished_timeout >= 0.0:
                continue
            ph = car.physics
            p, v, w, r = ph.location, ph.velocity, ph.angular_velocity, ph.rotation
            p.x, p.y, p.z = p.x + v.x * dt, p.y + v.y * dt, p.z + v.z * dt
            if car.air_state != ground:
                p.z -= 0.5 * GRAVITY * dt * dt
                v.z -= GRAVITY * dt
            r.pitch, r.yaw, r.roll = turned(r.pitch, r.yaw, r.roll, (w.x, w.y, w.z), dt)
