"""ChadGPT 3v3 (Cosmic Skye, AGPL-3.0, https://github.com/thecosmicskye/ChadGPT) as a team in the bot lab.

Nothing of it is in this repository. lab.py's job names two folders: "hive": {"src": a checkout of its source, "bot":
the folder with its checkpoint/ and memory/}. One network drives the three cars, so a whole side plays it.

The cars are told to it as the hub's relay does behind a delay (rlbot/calibrate/relay.py): its own as they are, the ball
and the others `delay` ticks late and carried on along their path, and everything as it is at a kickoff. The state comes
straight from RocketSim, where the bot was trained; in Rocket League it has to work part of it out by itself.
"""
import os
import sys

import numpy as np

MODEL = None
PARTS = {}
GRAVITY, REST = 650.0, 92.75        # the hub's relay carries the ball on with these


def load(where):
    global MODEL
    sys.path.insert(0, where["src"])
    import torch
    from chadgpt import observation, packet, policy
    from chadgpt.actions import ACTION_TABLE, MIRRORED_CONTROLS
    from chadgpt.roles import opponent_order, trajectory_times
    from pathlib import Path
    from chadgpt.state import empty_state
    os.environ["CHADGPT_CPU_WEIGHTS"] = "bf16"      # as the bot counts; many matches at once: three times as fast as fp32
    MODEL = policy.ChadGPTModel(policy.find_checkpoint(where["bot"]), "cpu", threads=1, precision="bf16")
    seed = np.load(os.path.join(where["bot"], "memory", "seed.npy"))
    PARTS.update(torch=torch, obs=observation, policy=policy, table=ACTION_TABLE, mirrored=list(MIRRORED_CONTROLS),
                 opponents=opponent_order, times=trajectory_times, empty=empty_state, pads=packet.TRAINING_PAD_XY,
                 seed=torch.as_tensor(seed, dtype=torch.float32).reshape(1, -1), path=Path)


class Team:
    """The three cars of side `team` in one match of the lab, with the team's memory."""

    def __init__(self, team, cars, pads, delay=0, lag=2, jitter=2, ahead=0):
        self.team, self.delay, self.lag, self.jitter, self.ahead = team, delay, lag, jitter, ahead
        self.n = len(cars)
        self.own = [i for i in range(self.n) if (i >= self.n // 2) == bool(team)]
        at = [(p.get_pos().x, p.get_pos().y) for p in pads]
        self.pads = [pads[int(np.argmin([(x - q[0]) ** 2 + (y - q[1]) ** 2 for q in at]))] for x, y in PARTS["pads"]]
        self.policy = PARTS["policy"].TeamPolicy(MODEL, team)
        self.policy.h = PARTS["seed"].clone()       # the bot never clears its memory (its README)
        self.held = np.zeros((self.n, 8), np.float32)
        self.past = []

    def kick(self):
        self.past.clear()
        self.policy.clear_roles()
        self.held[:] = 0.0

    def state(self, arena, cars, tick):
        s = PARTS["empty"](self.n)
        b = arena.ball.get_state()
        s["ball_pos"][:], s["ball_vel"][:], s["ball_ang_vel"][:] = b.pos.as_tuple(), b.vel.as_tuple(), b.ang_vel.as_tuple()
        s["pads"][:] = [p.get_state().cooldown for p in self.pads]
        for i, car in enumerate(cars):
            c, side = car.get_state(), int(i >= self.n // 2)
            s["team"][i], s["car_id"][i] = side, 2 * (i % (self.n // 2)) + 1 + side
            s["pos"][i], s["vel"][i], s["ang_vel"][i] = c.pos.as_tuple(), c.vel.as_tuple(), c.ang_vel.as_tuple()
            s["forward"][i], s["up"][i] = c.rot_mat.forward.as_tuple(), c.rot_mat.up.as_tuple()
            s["flip_rel_torque"][i] = c.flip_rel_torque.as_tuple()
            s["boost"][i], s["boosting_time"][i], s["handbrake"][i] = c.boost, c.boosting_time, c.handbrake_val
            s["demo_timer"][i], s["jump_time"][i], s["flip_time"][i] = c.demo_respawn_timer, c.jump_time, c.flip_time
            s["air_time_since_jump"][i] = c.air_time_since_jump
            for k in ("is_demoed", "has_jumped", "is_jumping", "has_flipped", "has_double_jumped", "is_flipping", "is_on_ground"):
                s[k][i] = getattr(c, k)
            s["turtled"][i] = not c.is_demoed and s["pos"][i][2] <= 25.0
            s["wheel_contacts"][i] = sum(c.wheels_with_contact)
            k = c.last_controls
            s["prev"][i] = (k.throttle, k.steer, k.pitch, k.yaw, k.roll, k.jump, k.boost, k.handbrake)
        for i in self.own:
            s["prev"][i] = self.held[i]
        return s

    def forward(self, s):
        """Everything `ahead` ticks further along its path: where it will be when the answer arrives."""
        dt = self.ahead / 120.0
        s["ball_pos"][:] += s["ball_vel"] * dt
        if s["ball_pos"][2] > REST:
            s["ball_pos"][2] = max(REST, s["ball_pos"][2] - 0.5 * GRAVITY * dt * dt)
            s["ball_vel"][2] -= GRAVITY * dt
        for i in range(self.n):
            if s["is_demoed"][i]:
                continue
            s["pos"][i] += s["vel"][i] * dt
            if not s["is_on_ground"][i]:
                s["pos"][i][2] -= 0.5 * GRAVITY * dt * dt
                s["vel"][i][2] -= GRAVITY * dt
            w = s["ang_vel"][i] * dt
            a = float(np.sqrt((w * w).sum()))
            if a > 1e-5:
                k = w / a
                for v in ("forward", "up"):
                    x = s[v][i]
                    s[v][i] = x * np.cos(a) + np.cross(k, x) * np.sin(a) + k * float((k * x).sum()) * (1 - np.cos(a))

    def late(self, s, tick):
        """The ball and the other side as they were `delay` ticks ago, carried on (the hub's Delayer.rewrite)."""
        keep = ("pos", "vel", "ang_vel", "forward", "up")
        self.past.append((tick, {k: s[k].copy() for k in keep}, {k: s[k].copy() for k in ("ball_pos", "ball_vel", "ball_ang_vel")}))
        while len(self.past) > 1 and self.past[1][0] <= tick - self.delay:
            self.past.pop(0)
        at, cars, ball = self.past[0]
        dt = (tick - at) / 120.0
        if dt <= 0.0:
            return
        for i in range(self.n):
            if i in self.own:
                continue
            for k in keep:
                s[k][i] = cars[k][i]
            s["pos"][i] = cars["pos"][i] + cars["vel"][i] * dt
        for k, v in ball.items():
            s[k][:] = v
        s["ball_pos"][:] = ball["ball_pos"] + ball["ball_vel"] * dt
        if s["ball_pos"][2] > REST:
            s["ball_pos"][2] = max(REST, s["ball_pos"][2] - 0.5 * GRAVITY * dt * dt)
            s["ball_vel"][2] -= GRAVITY * dt

    def ask(self, arena, cars, tick, kickoff, dt, goal):
        """What the network is asked this time; `goal`: +1 blue, -1 orange, just now."""
        s = self.state(arena, cars, tick)
        if self.ahead:
            self.forward(s)
        if not kickoff and self.delay:
            self.late(s, tick)
        self.policy.fold_context(s, np.float32(dt), goal)
        keys = PARTS["times"](s)
        self.policy.update_roles(s, keys)
        self.s = s
        obs, self.mirror = PARTS["obs"].team_observation(s, self.team, self.policy.roles, PARTS["opponents"](s, self.team, keys),
                                                         self.policy.context)
        return obs

    def take(self, logits, h):
        """The network's answer: the controls of each of its cars."""
        self.policy.h = h
        masks = PARTS["obs"].action_masks(self.s)
        out = {}
        for head, i in enumerate(self.policy.roles):
            x = np.where(masks[i], logits[head], -np.inf)
            c = PARTS["table"][int(np.argmax(x))].copy()
            if self.mirror:
                c[PARTS["mirrored"]] *= -1.0
            self.held[i] = c
            out[i] = tuple(float(v) for v in c)
        return out


def think(teams):
    """[(team, observation)] -> {(team): {car: controls}}: every team that is due in one batch."""
    if not teams:
        return []
    torch = PARTS["torch"]
    logits, h = MODEL.forward(np.stack([o for _, o in teams]), torch.cat([t.policy.h for t, _ in teams]))
    logits = logits.numpy()
    return [(t, t.take(logits[j], h[j:j + 1].clone())) for j, (t, _) in enumerate(teams)]
