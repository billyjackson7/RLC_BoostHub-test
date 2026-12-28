"""The relay's connections when something is odd: empty messages, values that are no numbers, who hung up first, and
a bot that ends while it loads. Real sockets, a fake RLBotServer and a fake bot; needs the rlbot package."""

import json
import os
import shutil
import socket
import subprocess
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


def pair():
    a = socket.create_server(("127.0.0.1", 0))
    c = socket.create_connection(a.getsockname())
    s, _ = a.accept()
    a.close()
    c.settimeout(10.0)
    s.settimeout(10.0)
    return c, s


def core(msg):
    return B.framed(flat.CorePacket(msg).pack())


def said(msg):
    return B.framed(flat.InterfacePacket(msg).pack())



def car_setup(index=1):
    return core(flat.ControllableTeamInfo(team=1, controllables=[flat.ControllableInfo(index=index, identifier=7)]))


@unittest.skipIf(flat is None, "needs the rlbot package (run with the hub's bundled Python)")
class LinkTest(unittest.TestCase):
    def setUp(self):
        self.notes = []
        real = B.note
        B.note = self.notes.append
        self.addCleanup(setattr, B, "note", real)

    def link(self, spec=None):
        self.bot, b = pair()
        s, self.server = pair()
        for x in (b, s):
            x.settimeout(None)
        self.brain = B.Brain(spec or {"rules": {}}, flat)
        link = B.Link(b, s, self.brain, flat)
        for x in (self.bot, self.server):
            self.addCleanup(x.close)
        self.addCleanup(link.close)
        return link

    def until(self, what, seconds=5.0):
        end = time.time() + seconds
        while not what() and time.time() < end:
            time.sleep(0.01)
        self.assertTrue(what())

    def test_an_empty_message_goes_nowhere_and_changes_nothing(self):
        for perf in ({}, {"perf": {"level": "light", "label": "x"}}):
            with self.subTest(perf):
                link = self.link({"rules": {}, "hold": 0.5, **perf})
                self.server.sendall(b"\0\0" + car_setup() + b"\0\0")
                got = B.read_message(self.bot)
                self.assertIsInstance(flat.CorePacket.unpack(got).message, flat.ControllableTeamInfo, "the first the bot sees")
                want = said(flat.PlayerInput(player_index=1, controller_state=flat.ControllerState(throttle=0.5)))
                self.bot.sendall(b"\0\0" + want + b"\0\0" + want)
                for _ in range(2):
                    msg = flat.InterfacePacket.unpack(B.read_message(self.server)).message
                    self.assertEqual(msg.controller_state.throttle, 0.5)
                self.assertFalse(self.brain.broken, "our logic stays on")
                self.assertIsNotNone(link.pads, "the boost pads too")
                self.assertEqual(sum("empty message" in n for n in self.notes), 2, "said once for each side")
                self.notes.clear()

    def test_values_that_are_no_numbers_never_reach_the_car(self):
        nan, inf = float("nan"), float("inf")
        self.assertEqual([B.sound(v) for v in (nan, inf, -inf, 1.7, -3, 0.25)], [0.0, 0.0, 0.0, 1.0, -1.0, 0.25])
        brain = B.Brain({"rules": {}, "hold": 0.5}, flat)
        brain.own, brain.live = {1}, True
        brain.held[1] = flat.ControllerState(throttle=nan, steer=1.7, pitch=-inf, jump=True)
        brain.frame = next(f for f in range(100) if B.R.held_window(f, 0.5))
        out = brain.controls(1, flat.ControllerState(throttle=1.0))
        self.assertEqual((out.throttle, out.steer, out.pitch, out.jump), (0.0, 1.0, 0.0, True))
        self.assertFalse(brain.broken)

    def test_the_log_says_who_hung_up_first(self):
        for side, words in (("server", "RLBotServer hung up"), ("bot", "the bot hung up")):
            with self.subTest(side):
                link = self.link()
                getattr(self, side).close()
                self.until(lambda: link.closed and link.ended)
                self.assertEqual(link.ended, words)
                self.until(lambda: any(words in n for n in self.notes))
                time.sleep(0.05)
                self.assertEqual(sum("connection closed" in n for n in self.notes), 1, "one line for a connection")
                self.notes.clear()

    def test_an_error_of_ours_hangs_up_instead_of_leaving_the_car(self):
        link = self.link()
        link.send_up = lambda body: 1 / 0
        self.bot.sendall(said(flat.InitComplete()))
        self.until(lambda: link.closed)
        self.assertIn("ZeroDivisionError", link.ended)

    def test_a_note_never_fails(self):
        class Shut:
            def write(self, _):
                raise OSError("no console")
            flush = write
        out, sys.stdout = sys.stdout, Shut()
        try:
            NOTE("x")
        finally:
            sys.stdout = out


NOTE = B.note

class LogTest(unittest.TestCase):
    def test_relays_writing_at_once_keep_all_their_lines(self):
        tmp = tempfile.mkdtemp(prefix="bots-log-test-")
        self.addCleanup(shutil.rmtree, tmp, True)
        log = os.path.join(tmp, "bots-relay.log")
        code = ("import sys; sys.path.insert(0, sys.argv[1]); import bots_relay as B; B.LOG_FILE = sys.argv[2]; sys.stdout = None\n"
                "for i in range(200): B.append(B.LOG_FILE, f'{sys.argv[3]} line {i} \u00f6\\n'.encode('utf-8'))")
        here = os.path.dirname(os.path.abspath(__file__))
        procs = [subprocess.Popen([sys.executable, "-B", "-c", code, here, log, f"relay{n}"]) for n in range(5)]
        self.assertEqual([p.wait(30) for p in procs], [0] * 5)
        with open(log, encoding="utf-8") as f:
            lines = f.read().splitlines()
        self.assertEqual(sorted(lines), sorted(f"relay{n} line {i} \u00f6" for n in range(5) for i in range(200)))


@unittest.skipIf(flat is None or os.name != "nt", "needs the rlbot package (run with the hub's bundled Python)")
class EndTest(unittest.TestCase):
    def test_a_bot_that_ends_while_loading_is_not_waited_for(self):
        tmp = tempfile.mkdtemp(prefix="bots-end-test-")
        self.addCleanup(shutil.rmtree, tmp, True)
        with open(os.path.join(tmp, "cmd.py"), "w", encoding="utf-8") as f:
            f.write("raise SystemExit(3)")
        listener = socket.create_server(("127.0.0.1", 0))
        listener.settimeout(0.1)
        self.addCleanup(listener.close)
        # ("ready" has the plugin's folder, which is there while the plugin runs)
        spec = {"cmd": f'"{sys.executable}" cmd.py', "cwd": tmp, "rules": {}, "ready": {"box": tmp}}
        brain = B.Brain(spec, flat)
        brain.load.start()
        self.assertEqual(B.serve(spec, flat, listener, ("127.0.0.1", 1), brain), 3, "RLBotServer hears how it ended")
        self.assertTrue(brain.load.ready)
        inbox, said = os.path.join(tmp, "to-game"), []
        for name in sorted(os.listdir(inbox)):
            with open(os.path.join(inbox, name), encoding="utf-8") as f:
                said.append(json.load(f)["cmd"])
        self.assertEqual(said, ["bot-start", "bot-ready"])


if __name__ == "__main__":
    unittest.main()
