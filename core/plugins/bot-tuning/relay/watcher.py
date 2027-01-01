"""The quick chat of the original bots (BoostHub): a silent guest of RLBotServer, never in front of a bot.

    python.exe watcher.py <spec.json>

"V1 to V3 as in the original" promises that the bots play exactly as RL Career Hub makes them, so none of them may
have our relay in front. Their lines come from here instead: one process for the whole match joins RLBotServer like
any other program that only looks (no agent id, no car, no input) and gets the game states the bots get. What a line
is said about, how often and in which language is the relay's own code (bots_relay.Brain: rules.Moments, chat.py,
quick.py), with every rule that would change a car off; what Brain would do to a car goes nowhere, there is no way
from here to one. The lines go through our BakkesMod plugin into the game's chat (ingame.py).

Said is only what can be seen: praise, a miss, a lost ball, a goal, "I got it" of a mate who is clearly first. "All
yours" and "Centering" are not said, they announce what only our rules make a bot do.

It ends by itself: RLBotServer hangs up on it when the next match starts or the server stops.

    spec (JSON, written by ../watch.js; removed once read):
      {"v": 1, "chat", "quick", "quickTilt", "timeline", "log": as in bots_relay.py, "port": RLBotServer's or null,
       "gameBots": true when Rocket League's own bots play for the career's players (ranked, the lower ranks),
       "marked": name of the opponent ranked has marked, the only one who may be the match's troll (as with the relays)}
"""

import json
import os
import socket
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import bots_relay as B  # noqa: E402

PORT = 23234
CONNECT_S = 20.0
OFF = {"noBump": False, "yieldBall": False, "boostDiscipline": False, "passHelp": False, "teamwork": False}


def bots_of(config, flat, game_bots=False):
    """The cars RLBot starts a program for, from the match's configuration: (their player ids, their (name, team)). Not
    Rocket League's own bots, unless they play for the career's players (`game_bots`)."""
    kinds = (flat.CustomBot, flat.PsyonixBot) if game_bots else flat.CustomBot
    ids, names = set(), set()
    for p in config.player_configurations:
        if isinstance(p.variety, kinds):
            ids.add(p.player_id)
            names.add((p.variety.name, p.team))
    return ids, names


def cars_of(packet, ids, names, game_bots=False):
    """The indices of those cars in a game state. RLBot numbers a second bot of the same name: "zen (2)". Rocket League's own
    bots (`game_bots`) are not marked as bots there and have other numbers than in the match's configuration (seen in a
    live match): only their name and team tell, and that a person's number is 0."""
    if game_bots:
        return {i for i, p in enumerate(packet.players) if (p.is_bot or p.player_id != 0) and any(
            p.team == team and (p.name == name or p.name.startswith(name + " (")) for name, team in names)}
    by_id = {i for i, p in enumerate(packet.players) if p.is_bot and p.player_id in ids}
    if by_id:
        return by_id
    return {i for i, p in enumerate(packet.players) if p.is_bot and any(
        p.team == team and (p.name == name or p.name.startswith(name + " (")) for name, team in names)}


class Watcher:
    def __init__(self, spec, flat, send):
        self.flat, self.send = flat, send
        self.brain = B.Brain({"rules": OFF, "chat": spec.get("chat"), "quick": spec.get("quick"),
                              "quickTilt": spec.get("quickTilt"), "timeline": spec.get("timeline"), "pads": "own",
                              "perf": {"label": "original bots, watched"}}, flat)
        self.brain.rate.most = 0  # how fast a bot answers is not seen from here
        self.marked = spec.get("marked")
        self.game_bots = bool(spec.get("gameBots"))
        self.ids, self.names = set(), set()
        self.players = None       # who was in the last game state looked at: (player id, name) of everybody

    def message(self, body):
        """One message of RLBotServer; False: it says goodbye."""
        f = self.flat
        kind = self.brain.kinds.of(body)
        if kind == "packet":
            # until the bots are known every state is read, then as often as the relay does
            if self.brain.own and self.brain.since is not None and self.brain.since + 1 < self.brain.decide_every:
                self.brain.server_message(body, kind)
                return True
            self.find(f.CorePacket.unpack(body).message)
            for extra in self.brain.server_message(body, kind):
                self.send(extra)
            return True
        if kind == "prediction":
            return True
        msg = f.CorePacket.unpack(body).message
        if isinstance(msg, f.DisconnectSignal):
            return False
        if isinstance(msg, f.MatchConfiguration):
            self.ids, self.names = bots_of(msg, f, self.game_bots)
        elif isinstance(msg, f.FieldInfo):
            self.brain.server_message(body, kind)
        return True

    def find(self, packet):
        players = [(p.player_id, p.name) for p in packet.players]
        if players == self.players:
            return
        self.players = players     # somebody came or went: the cars may have other numbers now
        own = cars_of(packet, self.ids, self.names, self.game_bots)
        self.brain.game_bots = own if self.game_bots else set()
        if own != self.brain.own:
            self.brain.own = own
            for i in own:
                if packet.players[i].name != self.marked:
                    self.brain.toxic_role[i] = "none"
            if own:
                B.note(f"original bots: watching {', '.join(sorted(packet.players[i].name for i in own))} "
                       f"(chat {self.brain.chat_amount}{' in the game chat' if self.brain.game_chat is not None else ''})")


def server_port():
    """Where RLBotServer listens: asked the way RL Career Hub's own match starter does."""
    try:
        from rlbot.utils.gateway import find_server_process
        from rlbot.utils.os_detector import RLBOT_SERVER_NAME
        process, port = find_server_process(RLBOT_SERVER_NAME)
        if process is not None and 0 < int(port) < 65536:
            return int(port)
    except Exception:
        pass
    return PORT


def connect(port, wait=CONNECT_S):
    end = time.monotonic() + wait
    while True:
        try:
            return socket.create_connection(("127.0.0.1", port), timeout=2.0)
        except OSError:
            if time.monotonic() >= end:
                raise
            time.sleep(0.25)


def watch(spec, flat, sock):
    """Looks on until RLBotServer hangs up. Returns how many messages came."""
    def send(body):
        sock.sendall(B.framed(body))
    sock.settimeout(None)
    sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
    send(flat.InterfacePacket(flat.ConnectionSettings(agent_id="", wants_ball_predictions=False, wants_comms=False,
                                                      close_between_matches=True)).pack())
    # "I am ready": without it RLBotServer sends the match and the field, but never a game state (seen in a live match)
    send(flat.InterfacePacket(flat.InitComplete()).pack())
    watcher, n = Watcher(spec, flat, send), 0
    try:
        while True:
            body = B.read_message(sock)
            if body is None:
                break
            if not body:
                continue
            n += 1
            if not watcher.message(body):
                break
    except OSError:
        pass
    finally:
        sock.close()
    return n


def main(path):
    with open(path, encoding="utf-8") as f:
        spec = json.load(f)
    try:
        os.remove(path)
    except OSError:
        pass
    B.LOG_FILE = spec.get("log") or None
    try:
        import rlbot.flat as flat
        port = int(spec.get("port") or server_port())
        n = watch(spec, flat, connect(port))
        B.note(f"original bots: the match is over for the chat ({n} messages)")
        return 0
    except Exception as exc:
        B.note(f"original bots: no quick chat in this match: {exc!r}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]))
