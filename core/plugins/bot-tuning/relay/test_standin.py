"""A team driven by one program (spec "team"): it plays as it is, and when it does not start, does not load or ends in
the middle, the three usual bots take its cars. Over real sockets, with a fake RLBotServer and fake bots."""

import json
import os
import shutil
import socket
import sys
import tempfile
import threading
import time
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

try:
    import rlbot.flat as flat
except ImportError:          # not the hub's Python
    flat = None

import bots_relay as B  # noqa: E402

# a bot that waits for the three messages, says it has loaded, and steers by what it was told: argv: how it behaves
BOT = r'''
import os, socket, sys, time
import rlbot.flat as flat
how = sys.argv[1]
if how == "crash":
    sys.exit(3)
def read(s, n):
    b = bytearray()
    while len(b) < n:
        c = s.recv(n - len(b))
        if not c:
            return None
        b += c
    return bytes(b)
s = socket.create_connection(("127.0.0.1", int(os.environ["RLBOT_SERVER_PORT"])))
def send(msg):
    body = flat.InterfacePacket(msg).pack()
    s.sendall(len(body).to_bytes(2, "big") + body)
send(flat.ConnectionSettings(agent_id=os.environ["RLBOT_AGENT_ID"], wants_ball_predictions=False, wants_comms=False,
                             close_between_matches=True))
have, own, n = set(), [], 0
while True:
    head = read(s, 2)
    body = read(s, int.from_bytes(head, "big")) if head else None
    if body is None:
        break
    msg = flat.CorePacket.unpack(body).message
    if isinstance(msg, (flat.MatchConfiguration, flat.FieldInfo, flat.ControllableTeamInfo)):
        have.add(type(msg).__name__)
        if isinstance(msg, flat.ControllableTeamInfo):
            own = [c.index for c in msg.controllables]
        if len(have) == 3 and how != "silent":
            send(flat.InitComplete())
            have.add("said")
    elif isinstance(msg, flat.GamePacket):
        n += 1
        if how == "quits" and n > 3:
            sys.exit(5)
        for i in own:
            send(flat.PlayerInput(player_index=i, controller_state=flat.ControllerState(
                throttle=1.0 if how != "own" else 0.5, steer=i / 10.0, yaw=len(own) / 10.0)))
'''


def packet(frame):
    v = flat.Vector3
    cars = [flat.PlayerInfo(physics=flat.Physics(location=v(i * 500.0, 0.0, 17.0)), team=int(i > 2), is_bot=i > 0, name=f"p{i}",
                            score_info=flat.ScoreInfo(), air_state=flat.AirState.OnGround) for i in range(6)]
    info = flat.MatchInfo(seconds_elapsed=frame / 120.0, match_phase=flat.MatchPhase.Active, frame_num=frame, game_time_remaining=300)
    ball = flat.BallInfo(physics=flat.Physics(location=v(0.0, 3000.0, 93.0), velocity=v(0.0, 500.0, 0.0)))
    return flat.GamePacket(players=cars, balls=[ball], match_info=info, teams=[flat.TeamInfo(0, 0), flat.TeamInfo(1, 0)])


class Server:
    """RLBotServer for one agent: takes its connections, plays, and writes down what each car was told."""

    def __init__(self, cars=(3, 4, 5), given=True):
        self.given = given
        self.sock = socket.create_server(("127.0.0.1", 0))
        self.sock.settimeout(20.0)
        self.address = ("127.0.0.1", self.sock.getsockname()[1])
        self.cars, self.conns, self.agents, self.inits, self.inputs = cars, [], [], 0, {}
        self.frame, self.on = 0, True
        threading.Thread(target=self.accept, daemon=True).start()
        threading.Thread(target=self.play, daemon=True).start()

    def accept(self):
        while self.on:
            try:
                c, _ = self.sock.accept()
            except OSError:
                return
            threading.Thread(target=self.talk, args=(c,), daemon=True).start()

    def send(self, c, msg):
        c.sendall(B.framed(flat.CorePacket(msg).pack()))

    def talk(self, c):
        try:
            while True:
                body = B.read_message(c)
                if body is None:
                    break
                msg = flat.InterfacePacket.unpack(body).message
                if isinstance(msg, flat.ConnectionSettings):
                    self.agents.append(msg.agent_id)
                    self.send(c, flat.MatchConfiguration(game_map_upk="Stadium_P"))
                    self.send(c, flat.FieldInfo(boost_pads=[], goals=[]))
                    if not self.given:
                        self.conns.append(c)
                        continue
                    self.send(c, flat.ControllableTeamInfo(team=1, controllables=[flat.ControllableInfo(index=i, identifier=100 + i) for i in self.cars]))
                    self.conns.append(c)
                elif isinstance(msg, flat.InitComplete):
                    self.inits += 1
                elif isinstance(msg, flat.PlayerInput):
                    self.inputs[msg.player_index] = msg.controller_state
        except OSError:
            pass
        if c in self.conns:
            self.conns.remove(c)

    def play(self):
        while self.on:
            self.frame += 1
            for c in list(self.conns):
                try:
                    self.send(c, packet(self.frame))
                except OSError:
                    pass
            time.sleep(1 / 60)

    def end(self):
        for c in list(self.conns):
            try:
                self.send(c, flat.DisconnectSignal())
            except OSError:
                pass
        time.sleep(0.2)
        self.on = False
        for c in list(self.conns):
            c.close()
        self.sock.close()


@unittest.skipIf(flat is None, "needs the rlbot package (run with the hub's bundled Python)")
class Team(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(prefix="bots-relay-team-")
        self.addCleanup(shutil.rmtree, self.tmp, True)
        self.script = os.path.join(self.tmp, "bot.py")
        with open(self.script, "w", encoding="utf-8") as f:
            f.write(BOT)

    def run_team(self, how, until, load=20.0, stand_ins=("a", "b", "c"), given=True):
        """The relay with a team's program that behaves like `how`, until `until(server)`; returns the server and the log."""
        cmd = lambda h: f'"{sys.executable}" "{self.script}" {h}'
        self.report = os.path.join(self.tmp, "report.json")
        spec = {"cmd": cmd(how), "cwd": self.tmp, "rules": {}, "perf": {"label": "Team"},
                "team": {"load": load, "report": self.report,
                         "stand_ins": [{"name": n, "cmd": cmd("crash" if n == "x" else "own"), "cwd": self.tmp, "agent": f"id/{n}"} for n in stand_ins]}}
        said, real = [], B.note
        B.note = said.append
        self.addCleanup(setattr, B, "note", real)
        server = Server(given=given)
        listener = socket.create_server(("127.0.0.1", 0))
        listener.settimeout(0.2)
        brain = B.Brain(spec, flat)
        out = {}
        t = threading.Thread(target=lambda: out.setdefault("code", B.serve(spec, flat, listener, server.address, brain,
                                                                           child_env=dict(os.environ, RLBOT_AGENT_ID="boosthub/team"))), daemon=True)
        t.start()
        end = time.time() + 25.0
        while time.time() < end and not until(server):
            time.sleep(0.05)
        good = until(server)
        inputs = {i: (round(c.throttle, 2), round(c.steer, 2), round(c.yaw, 2)) for i, c in server.inputs.items()}
        server.end()
        t.join(15.0)
        listener.close()
        self.assertTrue(good, said)
        self.assertFalse(t.is_alive(), said)
        self.assertEqual(out.get("code"), 0)
        with open(self.report, encoding="utf-8") as f:
            self.told = json.load(f)
        return server, inputs, said

    usual = staticmethod(lambda s: len(s.inputs) == 3 and all(abs(c.throttle - 0.5) < 0.01 for c in s.inputs.values()) and s.inits >= 1)

    def test_one_program_drives_the_three(self):
        s, inputs, said = self.run_team("one", lambda s: len(s.inputs) == 3 and s.inits == 1)
        self.assertEqual(inputs, {3: (1.0, 0.3, 0.3), 4: (1.0, 0.4, 0.3), 5: (1.0, 0.5, 0.3)})
        self.assertEqual(s.agents, ["boosthub/team"])
        self.assertIsNone(self.told["failed"], "the end of a match is no failure")
        self.assertTrue(self.told["loaded"])
        self.assertIn("ms", self.told)
        self.assertFalse([x for x in said if "instead" in x], said)

    def test_only_time_in_play_is_measured(self):
        spec = {"rules": {}, "team": {"load": 5}}
        brain = B.Brain(spec, flat)
        self.assertFalse(brain.live)
        brain.own = {3, 4, 5}
        moving = packet(5)
        moving.balls[0].physics.velocity.x = 900.0
        brain.server_message(flat.CorePacket(moving).pack())
        self.assertTrue(brain.live)
        over = packet(20)
        over.match_info = flat.MatchInfo(seconds_elapsed=1.0, match_phase=flat.MatchPhase.Ended, frame_num=20)
        brain.server_message(flat.CorePacket(over).pack())
        for i in range(8):
            brain.server_message(flat.CorePacket(over).pack())
        self.assertFalse(brain.live, "after the last whistle nothing counts")

    def test_a_program_that_does_not_start_leaves_the_cars_to_the_usual_bots(self):
        s, inputs, said = self.run_team("crash", self.usual)
        self.assertEqual(inputs, {3: (0.5, 0.3, 0.1), 4: (0.5, 0.4, 0.1), 5: (0.5, 0.5, 0.1)}, "each knows only its own car")
        self.assertEqual((s.agents, s.inits), (["boosthub/team"], 1), "the server sees one agent that has loaded once")
        self.assertIn("ended with", self.told["failed"])
        self.assertEqual(len([x for x in said if "a, b, c with the usual bots instead" in x]), 1, said)

    def test_a_program_that_ends_in_the_match(self):
        _, inputs, _ = self.run_team("quits", self.usual)
        self.assertEqual(sorted(inputs), [3, 4, 5])
        self.assertTrue(self.told["failed"] and self.told["loaded"])

    def test_a_program_that_never_loads(self):
        _, _, _ = self.run_team("silent", self.usual, load=2.0)
        self.assertEqual(self.told["failed"], "did not load in time")

    def test_a_second_program_without_cars_stands_nobody_in(self):
        start = time.time()
        s, inputs, said = self.run_team("one", lambda s: time.time() - start > 3.0, load=1.0, given=False)
        self.assertEqual((inputs, len(s.agents)), ({}, 1))
        self.assertFalse([x for x in said if "instead" in x], said)

    def test_a_stand_in_that_cannot_start_does_not_hold_up_the_others(self):
        s, inputs, _ = self.run_team("crash", lambda s: len(s.inputs) == 2 and s.inits == 1, stand_ins=("a", "x", "c"))
        self.assertEqual(sorted(inputs), [3, 5])


if __name__ == "__main__":
    unittest.main()
