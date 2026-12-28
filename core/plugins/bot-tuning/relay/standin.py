"""Bots (BoostHub): the usual bots for a team whose one mind did not come (test_standin.py).

ChadGPT 3v3 (hivemind.js) drives a whole team: RLBotServer starts one program for the three cars and waits for its one
connection. If that program does not start, does not load or ends while the match goes on, three cars would stand on the
pitch. So the spec of such a team has the three commands the hub wrote for these players anyway ("stand_ins", in the
order of their cars), and here they take over: one connection to the server in the team's name, and each bot told only
of its own car.

    server  <- one connection ->  StandIns  <- one each ->  the hub's own commands (our relay in front of each)

Everything the server says goes to all three as it came, but for who drives which car; what they send goes on, but for
their hellos. "Loaded" goes on once, when the last of them has. Without a word in the match, a line in the log.
"""

import socket
import subprocess
import threading
import time


class StandIns:
    def __init__(self, flat, members, agent_id, note, load=None, framed=None, read_message=None, kinds=None, bot_kinds=None):
        self.flat, self.members, self.agent_id, self.note, self.load = flat, members, agent_id, note, load
        self.framed, self.read, self.kinds, self.bot_kinds = framed, read_message, kinds, bot_kinds
        self.server = None
        self.up = threading.Lock()
        self.state = threading.Lock()
        self.setup = {}                 # kind -> the server's message, for a bot that comes later
        self.own = {}                   # member -> (index, identifier)
        self.links = {}                 # member -> its socket
        self.greeted = set()            # members that said hello and have the setup
        self.done = set()               # members that have loaded, or never will
        self.told = False
        self.over = False
        self.procs = []

    # ---- to the server
    def send_up(self, body):
        with self.up:
            self.server.sendall(self.framed(body))

    def finished(self, n):
        """Member n has loaded (or is gone): the server hears it once all of them have."""
        with self.state:
            self.done.add(n)
            if self.told or len(self.done) < len(self.members):
                return
            self.told = True
        self.send_up(self.flat.InterfacePacket(self.flat.InitComplete()).pack())
        if self.load is not None:
            self.load.loaded()

    # ---- server -> bots
    def cars(self, info):
        """Who drives what: the cars in the order of their index, as the hub wrote the team down."""
        mine = sorted((c.index, c.identifier) for c in info.controllables)
        self.own = dict(enumerate(mine))
        self.team = info.team

    def his(self, n):
        f = self.flat
        car = self.own.get(n)
        known = [f.ControllableInfo(index=car[0], identifier=car[1])] if car else []
        return f.CorePacket(f.ControllableTeamInfo(team=self.team, controllables=known)).pack()

    def give(self, n, body):
        sock = self.links.get(n)
        if sock is None:
            return
        try:
            sock.sendall(self.framed(body))
        except OSError:
            self.lost(n)

    def lost(self, n):
        sock = self.links.pop(n, None)
        if sock is not None:
            try:
                sock.close()
            except OSError:
                pass
            if not self.over:
                self.note(f"stand-in {self.members[n].get('name')}: gone")
                try:
                    self.finished(n)
                except OSError:
                    pass

    def greet(self, n):
        """The three things every bot waits for, once they are all here."""
        with self.state:
            if n in self.greeted or n not in self.links or len(self.setup) < 3:
                return
            self.greeted.add(n)
        self.give(n, self.setup["config"])
        self.give(n, self.setup["field"])
        self.give(n, self.his(n))

    def downstream(self):
        f = self.flat
        try:
            while not self.over:
                body = self.read(self.server)
                if body is None:
                    break
                if not body:
                    continue
                kind = self.kinds.of(body)
                if kind in ("packet", "prediction"):
                    for n in list(self.greeted):
                        self.give(n, body)
                    continue
                msg = f.CorePacket.unpack(body).message
                if isinstance(msg, f.ControllableTeamInfo):
                    self.cars(msg)
                    self.setup["cars"] = body
                elif isinstance(msg, f.FieldInfo):
                    self.setup["field"] = body
                elif isinstance(msg, f.MatchConfiguration):
                    self.setup["config"] = body
                else:
                    for n in list(self.greeted):
                        self.give(n, body)
                    if isinstance(msg, f.DisconnectSignal):
                        break
                    continue
                for n in list(self.links):
                    self.greet(n)
        except (OSError, ValueError) as exc:
            if not self.over:
                self.note(f"stand-ins, server: {exc!r}")
        self.close()

    # ---- bot -> server
    def upstream(self, n, sock):
        try:
            while True:
                body = self.read(sock)
                if body is None:
                    break
                kind = self.bot_kinds.of(body) if body else None
                if kind == "input":
                    self.send_up(body)
                    continue
                if not body:
                    continue
                msg = self.flat.InterfacePacket.unpack(body).message
                if isinstance(msg, self.flat.ConnectionSettings):
                    self.greet(n)
                elif isinstance(msg, self.flat.InitComplete):
                    self.finished(n)
                elif not isinstance(msg, self.flat.DisconnectSignal):
                    self.send_up(body)
        except (OSError, ValueError):
            pass
        self.lost(n)

    def wait_for(self, n, listener, proc):
        """Member n's bot comes to its own door; one that ends without coming is counted as done."""
        while not self.over:
            try:
                sock, _ = listener.accept()
            except socket.timeout:
                if proc.poll() is not None and n not in self.links:
                    self.note(f"stand-in {self.members[n].get('name')}: ended with {proc.poll()}")
                    try:
                        self.finished(n)
                    except OSError:
                        pass
                    break
                continue
            except OSError:
                break
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            self.links[n] = sock
            threading.Thread(target=self.upstream, args=(n, sock), daemon=True).start()
        listener.close()

    # ---- the whole of it
    def close(self):
        self.over = True
        for sock in [self.server, *self.links.values()]:
            try:
                sock.shutdown(socket.SHUT_RDWR)
            except (OSError, AttributeError):
                pass

    def run(self, server, env, kill_tree):
        """Until the server hangs up. True: they played (or at least somebody was there to)."""
        f = self.flat
        try:
            self.server = socket.create_connection(server)
        except OSError as exc:
            self.note(f"stand-ins: no server at {server[1]}: {exc!r}")
            return False
        self.server.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        self.send_up(f.InterfacePacket(f.ConnectionSettings(agent_id=self.agent_id, wants_ball_predictions=True, wants_comms=True,
                                                            close_between_matches=True)).pack())
        reader = threading.Thread(target=self.downstream, daemon=True)
        reader.start()
        try:
            for n, m in enumerate(self.members):
                listener = socket.create_server(("127.0.0.1", 0))
                listener.settimeout(0.5)
                proc = subprocess.Popen(m["cmd"], cwd=m.get("cwd") or None, shell=True,
                                        env=dict(env, RLBOT_AGENT_ID=str(m.get("agent") or self.agent_id), RLBOT_SERVER_IP="127.0.0.1",
                                                 RLBOT_SERVER_PORT=str(listener.getsockname()[1])))
                self.procs.append(proc)
                threading.Thread(target=self.wait_for, args=(n, listener, proc), daemon=True).start()
            reader.join()
            end = time.time() + 3.0
            while time.time() < end and any(p.poll() is None for p in self.procs):
                time.sleep(0.1)
        finally:
            self.close()
            for p in self.procs:
                kill_tree(p)
        return True

