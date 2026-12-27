"""What one bot's relay costs: CPU milliseconds a second of play, without Rocket League.

    <hub's python> cost.py <relay folder> ['{"attrs": ...}']     the same moments for every version, so compare two folders
"""
import json
import math
import os
import random
import sys
import time

sys.path.insert(0, sys.argv[1])
import rlbot.flat as flat  # noqa: E402

import bots_relay as B  # noqa: E402

SPEC = {"rules": {}, "chat": {"amount": "normal", "lang": "en"}, **(json.loads(sys.argv[2]) if len(sys.argv) > 2 else {})}
V = flat.Vector3


def moments(n):
    """n game states of a 3v3 in which everybody drives about near the ball (random, the same every time)."""
    rnd = random.Random(5)
    cars = [[rnd.uniform(-3000, 3000), rnd.uniform(-4000, 4000), rnd.uniform(-3, 3)] for _ in range(6)]
    ball = [0.0, 0.0, 900.0, 700.0]
    out = []
    for f in range(n):
        for i in (0, 1):
            ball[i] += ball[i + 2] / 120
            if abs(ball[i]) > (3900, 4900)[i]:
                ball[i + 2] = -ball[i + 2]
        players = []
        for i, c in enumerate(cars):
            to = math.atan2(ball[1] - c[1], ball[0] - c[0])
            c[2] += max(-0.03, min(0.03, (to - c[2] + math.pi) % (2 * math.pi) - math.pi)) * (0.4 + 0.1 * i)
            c[0], c[1] = c[0] + math.cos(c[2]) * 11, c[1] + math.sin(c[2]) * 11
            players.append(flat.PlayerInfo(
                physics=flat.Physics(V(c[0], c[1], 17), flat.Rotator(0, c[2], 0), V(math.cos(c[2]) * 1320, math.sin(c[2]) * 1320, 0), V()),
                team=int(i > 2), is_bot=i > 0, boost=50.0, name=f"p{i}", score_info=flat.ScoreInfo(), air_state=flat.AirState.OnGround))
        b = flat.BallInfo(physics=flat.Physics(V(ball[0], ball[1], 93), flat.Rotator(), V(ball[2], ball[3], 0), V()))
        info = flat.MatchInfo(seconds_elapsed=f / 120, match_phase=flat.MatchPhase.Active, frame_num=f, game_time_remaining=300)
        out.append(flat.CorePacket(flat.GamePacket(players=players, balls=[b], match_info=info, teams=[flat.TeamInfo(0, 0), flat.TeamInfo(1, 0)])).pack())
    return out


class Wire:
    """The bot's side of a Link, without sockets: what upstream() does with one message of the bot."""

    def __init__(self, brain):
        self.brain = brain
        self.kinds = B.L.bot_kinds(flat)

    def up(self, body):
        brain = self.brain
        kind = self.kinds.of(body)
        if kind in ("input", None) and not brain.broken and brain.own and not (kind == "input" and brain.as_wanted()):
            msg = flat.InterfacePacket.unpack(body).message
            new = brain.controls(msg.player_index, msg.controller_state)
            if new is not None:
                body = flat.InterfacePacket(flat.PlayerInput(player_index=msg.player_index, controller_state=new)).pack()
        return body


B.note = lambda msg: None
states = moments(120 * 40)
want = flat.InterfacePacket(flat.PlayerInput(player_index=1, controller_state=flat.ControllerState(throttle=1.0, steer=0.2, boost=True))).pack()
best = []
for _ in range(5):
    brain = B.Brain(dict(SPEC), flat)
    brain.server_message(flat.CorePacket(flat.ControllableTeamInfo(team=0, controllables=[flat.ControllableInfo(index=1, identifier=7)])).pack())
    wire = Wire(brain)
    t = time.process_time()
    for s in states:
        brain.server_message(s)
        wire.up(want)
    best.append((time.process_time() - t) / 40 * 1000)
    assert not brain.broken
print(f"{min(best):.1f} ms CPU a second of play ({os.path.basename(os.path.normpath(sys.argv[1]))} {sys.argv[2] if len(sys.argv) > 2 else ''})")
