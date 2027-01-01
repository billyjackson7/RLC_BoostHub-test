"""watcher.py: the quick chat of the original bots from beside the match. A fake RLBotServer, needs the rlbot package."""

import json
import os
import shutil
import socket
import sys
import tempfile
import threading
import time
import unittest

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)

try:
    import rlbot.flat as flat
except ImportError:          # not the hub's Python
    flat = None

import bots_relay as B  # noqa: E402
import chat as C  # noqa: E402
import watcher as W  # noqa: E402

if flat is not None:
    from test_relay import packet, player


def config():
    f = flat
    P = f.PlayerConfiguration
    return f.MatchConfiguration(player_configurations=[
        P(variety=f.Human(), team=0, player_id=1), P(variety=f.CustomBot(name="zen"), team=0, player_id=2),
        P(variety=f.CustomBot(name="zen"), team=1, player_id=3), P(variety=f.PsyonixBot(name="Rookie"), team=1, player_id=4)])


def numbered(p, i, goals=None):
    """a player with RLBot's number (its fields cannot be changed: a new one with the same parts)"""
    parts = {name: getattr(p, name) for name in type(p).__match_args__}
    parts["player_id"] = i
    if goals is not None:
        parts["score_info"] = flat.ScoreInfo(goals=goals)
    return type(p)(**parts)


def cars(goals=0, ids=(1, 2, 3, 4)):
    """me, my mate, the opponent and one of Rocket League's own bots; RLBot numbers the second zen"""
    out = [player(0, True, -3000.0, -3000.0, 0.0, 0.0, goals, name="Me"), player(0, False, 3000.0, -3000.0, 0.0, 0.0, name="zen"),
           player(1, False, 0.0, 4000.0, 0.0, 0.0, name="zen (2)"), player(1, False, 500.0, 4000.0, 0.0, 0.0, name="Rookie")]
    return [numbered(p, i) for p, i in zip(out, ids)]


def unmarked(goals=0):
    """the same four as RLBot sends them when Rocket League's own bots play: nobody is marked as a bot, and their numbers
    are not the configuration's (seen in a live match); goals: the mate's"""
    out = []
    for p, i in zip(cars(), (0, -2112610361, -2095836345, -1622000674)):
        parts = {name: getattr(p, name) for name in type(p).__match_args__}
        parts.update(player_id=i, is_bot=False)
        if p.name == "zen":
            parts["score_info"] = flat.ScoreInfo(goals=goals)
        out.append(type(p)(**parts))
    return out


@unittest.skipIf(flat is None, "needs the rlbot package (run with the hub's bundled Python)")
class WatcherTest(unittest.TestCase):
    def setUp(self):
        self.notes = []
        real = B.note
        B.note = self.notes.append
        self.addCleanup(setattr, B, "note", real)

    def folder(self):
        tmp = tempfile.mkdtemp(prefix="bots-watch-test-")
        self.addCleanup(shutil.rmtree, tmp, True)
        return tmp

    def box(self):
        box = self.folder()
        with open(os.path.join(box, "status.json"), "w", encoding="utf-8") as f:
            json.dump({"v": 1, "kind": "rlcareercore-status", "loaded": True, "botChat": True, "at": time.time() * 1000.0}, f)
        return box

    def said(self, box):
        out, inbox = [], os.path.join(box, "to-game")
        for name in sorted(os.listdir(inbox)) if os.path.isdir(inbox) else []:
            with open(os.path.join(inbox, name), encoding="utf-8") as f:
                out.append(json.load(f))
        return out

    def body(self, msg):
        return flat.CorePacket(msg).pack()

    def test_whose_lines_these_are(self):
        ids, names = W.bots_of(config(), flat)
        self.assertEqual((ids, names), ({2, 3}, {("zen", 0), ("zen", 1)}))
        self.assertEqual(W.cars_of(packet(1, cars()), ids, names), {1, 2}, "not the person, not Rocket League's own bot")
        self.assertEqual(W.cars_of(packet(1, cars(ids=(9, 9, 9, 9))), ids, names), {1, 2}, "by name when the ids say nothing")

    def test_rocket_leagues_own_bots_when_they_play_for_the_careers_players(self):
        ids, names = W.bots_of(config(), flat, True)
        self.assertEqual(W.cars_of(packet(1, cars()), ids, names), {1, 2, 3})
        self.assertEqual(W.cars_of(packet(1, unmarked()), ids, names, True), {1, 2, 3}, "as RLBot really sends them")
        w = W.Watcher({"chat": {"amount": "few"}, "gameBots": True}, flat, lambda b: None)
        w.message(self.body(config()))
        w.message(self.body(packet(100, cars())))
        self.assertEqual(w.brain.own, {1, 2, 3})

    def test_rocket_leagues_own_bots_talk_and_are_not_taken_for_the_player(self):
        box, tmp = self.box(), self.folder()
        events = os.path.join(tmp, "events.json")
        w = W.Watcher({"chat": {"amount": "many", "lang": "en", "opponents": True, "where": "game", "box": box},
                       "gameBots": True, "timeline": events}, flat, lambda b: None)
        w.message(self.body(config()))
        w.message(self.body(packet(100, unmarked())))
        self.assertEqual(w.brain.own, {1, 2, 3})
        self.assertEqual([c.human for c in w.brain.world_of(packet(101, unmarked())).cars], [True, False, False, False])
        w.brain.timeline.observe(packet(102, unmarked()), True, w.brain.game_bots)
        w.brain.timeline.observe(packet(103, unmarked(goals=1)), True, w.brain.game_bots)
        self.assertEqual([e["me"] for e in w.brain.timeline.events if e["kind"] == "Goal"], [False], "zen scored, not the player")

    def test_the_whole_way_and_never_a_word_about_a_car(self):
        box, tmp = self.box(), self.folder()
        srv = socket.create_server(("127.0.0.1", 0))
        self.addCleanup(srv.close)
        srv.settimeout(10.0)
        got, spec = [], {"v": 1, "port": srv.getsockname()[1], "timeline": os.path.join(tmp, "events.json"),
                         "chat": {"amount": "many", "lang": "en", "opponents": False, "where": "game", "box": box}}
        path = os.path.join(tmp, "spec.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump(spec, f)
        codes = []
        th = threading.Thread(target=lambda: codes.append(W.main(path)), daemon=True)
        th.start()
        conn, _ = srv.accept()
        conn.settimeout(10.0)
        hello = flat.InterfacePacket.unpack(B.read_message(conn)).message
        self.assertIsInstance(hello, flat.ConnectionSettings)
        self.assertEqual((hello.agent_id, hello.close_between_matches, hello.wants_ball_predictions), ("", True, False),
                         "a guest without a car, sent away when the next match starts")

        self.assertIsInstance(flat.InterfacePacket.unpack(B.read_message(conn)).message, flat.InitComplete,
                              "else RLBotServer sends no game states")

        def listen():
            while True:
                b = B.read_message(conn)
                if b is None:
                    return
                got.append(flat.InterfacePacket.unpack(b).message)
        ear = threading.Thread(target=listen, daemon=True)
        ear.start()
        conn.sendall(B.framed(self.body(config())) + b"\0\0" + B.framed(self.body(flat.FieldInfo())))
        frame = 100
        for goals in range(1, 7):                      # the person scores again and again: the mate praises it
            for _ in range(2):
                for more in range(4):                  # one in four is read, as in the relay
                    conn.sendall(B.framed(self.body(packet(frame + more, cars(goals)))))
                frame += 4 * 120
        conn.sendall(B.framed(self.body(flat.DisconnectSignal())))
        th.join(10.0)
        self.assertEqual(codes, [0], self.notes)
        lines = self.said(box)
        self.assertTrue(lines)
        self.assertEqual({(x["cmd"], x["name"], x["team"]) for x in lines}, {("bot-chat", "zen", 0)})
        self.assertTrue({x["text"] for x in lines} <= set(C.LINES["nice_shot"]["en"]))
        ear.join(5.0)
        self.assertEqual([type(m).__name__ for m in got], [], "nothing goes to the server but these two")
        self.assertFalse(os.path.exists(path), "the spec is gone")
        with open(spec["timeline"], encoding="utf-8") as f:
            self.assertEqual([e["kind"] for e in json.load(f)], ["Goal"] * 6, "ranked's record of the match")

    def test_an_answer_to_the_persons_quick_chat_but_no_order_to_a_car(self):
        box, tmp = self.box(), self.folder()
        quick = os.path.join(tmp, "m.qc")
        sent = []
        w = W.Watcher({"chat": {"amount": "many", "lang": "en", "where": "game", "box": box}, "quick": quick}, flat, sent.append)
        w.message(self.body(config()))
        w.message(self.body(packet(100, cars())))
        with open(quick, "w", encoding="ascii") as f:
            f.write(f"{int(time.time() * 1000)} 12 0 0\n")       # Sorry!
        time.sleep(0.06)
        for frame in range(220, 1200, 120):
            w.message(self.body(packet(frame, cars())))
        self.assertFalse(w.brain.broken, self.notes)
        self.assertIn("No problem.", [x["text"] for x in self.said(box)])
        with open(quick + ".results", encoding="ascii") as f:
            self.assertEqual(len(f.read().splitlines()), 1, "judged once, for ranked")
        with open(quick, "a", encoding="ascii") as f:
            f.write(f"{int(time.time() * 1000)} 2 1 0\n")        # Defending...: the relay would send the mate forward
        time.sleep(0.06)
        w.message(self.body(packet(1320, cars())))
        self.assertEqual(sent, [], "and nothing to the server")

    def test_only_the_marked_opponent_may_be_the_troll(self):
        w = W.Watcher({"chat": {"amount": "many", "ranked": True}, "marked": "zen (2)"}, flat, lambda b: None)
        w.message(self.body(config()))
        w.message(self.body(packet(100, cars())))
        self.assertEqual(w.brain.toxic_role, {1: "none"})

    def test_silent_without_a_person(self):
        box = self.box()
        w = W.Watcher({"chat": {"amount": "many", "lang": "en", "opponents": True, "where": "game", "box": box}}, flat, lambda b: None)
        w.message(self.body(config()))
        for i in range(8):
            now = cars()[1:]
            now[1] = numbered(now[1], 3, goals=i)
            w.message(self.body(packet(100 + 480 * i, now)))
        self.assertEqual(self.said(box), [], "a match that is only watched")

    def test_no_server_no_trouble(self):
        path = os.path.join(self.folder(), "spec.json")
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"port": 1, "chat": {"amount": "many"}}, f)
        was = W.connect.__defaults__
        W.connect.__defaults__ = (0.0,)
        self.addCleanup(setattr, W.connect, "__defaults__", was)
        self.assertEqual(W.main(path), 1)
        self.assertTrue(any("no quick chat in this match" in n for n in self.notes))


if __name__ == "__main__":
    unittest.main()
