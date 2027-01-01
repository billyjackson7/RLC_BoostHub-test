"""Bots (BoostHub): our relay in front of each bot.

    RLBotServer  <->  this relay  <->  the command the hub wrote (its relay.py, or the bot itself)  <->  bot

The plugin (main.js) rewrites the run_command of each bot.toml the hub generates so RLBotServer starts
this file instead; the hub's own command is kept in the spec and started from here, pointed at our
listener (RLBOT_SERVER_PORT) instead of the server. Everything passes through as it came, in both
directions. Only two things are added:

  - the car's controls, when a rule fires (rules.py: no double commits, no bumping a team-mate, boost
    discipline, centring) or a steady hold applies (rules.held_window);
  - quick chat lines (chat.py): into Rocket League's own chat through our BakkesMod plugin (ingame.py),
    or, without it, as MatchComm messages with a `display` text, which RLBotServer draws as its own text
    at the top left.

One thing is told differently, and only on an arena with other boost pads than the usual 34 (pads.py): the bot
gets the field it knows, because the learned bots end at their start (or play blind) on any other.

The server's messages go on to the bot first and are read afterwards, so the bot never waits for our
thinking. It runs on the hub's bundled Python, for its rlbot package (MIT). Our own code, written for RL
Career Core; the hub's relay is only started, never imported.

On a slow PC (the plugin's "Light bots" setting, spec "perf"), light.py thins what goes on to the bot: one
thread for its maths, no Windows power throttling, the newest game state instead of a backlog, fewer ball
predictions, and at "lightest" the game 60 times a second. Off, everything goes on as it came.

Never in the way: anything that goes wrong in our logic is logged once and from then on this car's
messages pass through untouched; if the relay cannot even start (no rlbot, no socket), the hub's command
is run directly, as if we were not there. A bot must never stand still because of us.

    spec (JSON, written by main.js next to the bot.toml):
      {"v": 1, "cmd": hub's run_command, "cwd": hub's root_dir, "hold": share,
       "rules": {"noBump", "yieldBall", "yieldWhen", "boostDiscipline", "passHelp", "teamwork"},
       "chat": {"amount": off|few|normal|many, "lang": de|en, "opponents": bool, "sorry": bool, "grudge": bool,
                "where": game|rlbot, "box": the plugin's link folder (data\\rlcareercore) or null},
       "attrs": {"off", "def", "pas", "com", "dem", "mec"} how far each value of the player is from his overall
                (attrs.py); missing: he plays by his overall alone,
       "team": {"stand_ins": [{"name", "cmd", "cwd", "agent"}, one for each car], "load": seconds, "report": file, "env": {}} for one
                program that drives a whole team (hivemind.js): the usual bots, if it does not come (standin.py),
       "pads": "own" for a bot that copes with any arena's boost pads (else pads.py tells it the usual ones),
       "log": file for our few lines}
"""

import json
import math
import os
import random
import socket
import subprocess
import sys
import threading
import time

HERE = os.path.dirname(os.path.abspath(__file__))
if HERE not in sys.path:
    sys.path.insert(0, HERE)

import attrs as A  # noqa: E402
import chat as C  # noqa: E402
import grudge as GR  # noqa: E402
import mood as MD  # noqa: E402
import human as H  # noqa: E402
import ingame as G  # noqa: E402
import items as I  # noqa: E402
import light as L  # noqa: E402
import pads as P  # noqa: E402
import rate as RT  # noqa: E402
import rules as R  # noqa: E402
import standin as S  # noqa: E402

LOG_FILE = None
DECIDE_EVERY = 4           # ticks between decisions (30 a second): rules change slower than that
MAX_MESSAGE = 65535


def append(path, data):
    """Adds `data` to a file several relays write at once. Python's "a" on Windows looks for the end and then writes, so
    two of them at the same moment wrote over each other's lines; a file opened only for appending has no such gap."""
    if os.name != "nt":
        with open(path, "ab", buffering=0) as out:
            out.write(data)
        return
    import ctypes
    from ctypes import wintypes
    k32 = ctypes.WinDLL("kernel32", use_last_error=True)
    k32.CreateFileW.restype = wintypes.HANDLE
    k32.CreateFileW.argtypes = (wintypes.LPCWSTR, wintypes.DWORD, wintypes.DWORD, wintypes.LPVOID, wintypes.DWORD, wintypes.DWORD, wintypes.HANDLE)
    k32.WriteFile.argtypes = (wintypes.HANDLE, wintypes.LPCVOID, wintypes.DWORD, ctypes.POINTER(wintypes.DWORD), wintypes.LPVOID)
    k32.CloseHandle.argtypes = (wintypes.HANDLE,)
    append_only, share_all, open_always, normal = 0x4, 0x7, 4, 0x80
    handle = k32.CreateFileW(str(path), append_only, share_all, None, open_always, normal, None)
    if handle == wintypes.HANDLE(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        if not k32.WriteFile(handle, data, len(data), ctypes.byref(wintypes.DWORD()), None):
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        k32.CloseHandle(handle)


def note(msg):
    line = f"[bots relay {os.getpid()}] {msg}"
    try:
        print(line, flush=True)
    except (OSError, ValueError):      # no output any more, or a name it can't write: never the bot's problem
        pass
    if LOG_FILE:
        try:
            append(LOG_FILE, (time.strftime("%Y-%m-%d %H:%M:%S ") + line + "\n").encode("utf-8", "replace"))
        except OSError:
            pass


def read_exact(sock, n):
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            return None
        buf += chunk
    return bytes(buf)


def read_message(sock):
    head = read_exact(sock, 2)
    if head is None:
        return None
    return read_exact(sock, int.from_bytes(head, "big"))


def framed(body):
    return len(body).to_bytes(2, "big") + body


def sound(value):
    """A stick value as the game takes it: a number from -1 to 1 (a bot's NaN or infinity would stay in the car)."""
    v = float(value)
    return max(-1.0, min(1.0, v)) if math.isfinite(v) else 0.0


AXES = ("throttle", "steer", "pitch", "yaw", "roll")
CONTROL_FIELDS = ("throttle", "steer", "pitch", "yaw", "roll", "jump", "boost", "handbrake", "use_item")


class Brain:
    """Watches the game for this relay's cars and works out their overrides and their lines. Shared by
    every connection of one relay (a hivemind may open several)."""

    def __init__(self, spec, flat):
        self.flat = flat
        self.quick = None
        self.quick_tilt = spec.get("quickTilt", False)
        if spec.get("quick"):
            from quick import Quick
            self.quick = Quick(spec["quick"])
        self.timeline = None
        if spec.get("timeline"):
            from timeline import Timeline
            self.timeline = Timeline(spec["timeline"])
        self.cfg = R.Config(spec.get("rules"))
        self.style = A.Style(spec.get("attrs"))    # the player's attributes
        self.rules = R.Rules(self.cfg, self.style)
        self.moments = R.Moments()
        talk = spec.get("chat") or {}
        self.chat_amount = str(talk.get("amount", "off"))
        self.chat_lang = str(talk.get("lang", "en"))
        self.chat_opponents = bool(talk.get("opponents", False))
        self.chat_sorry = bool(talk.get("sorry", True))      # sorry for a mistake (rules.Moments)
        self.chat_ranked = bool(talk.get("ranked", bool(spec.get("timeline"))))
        self.chat_tier = int(talk.get("tier", 19)) if talk.get("tier") is not None else 19
        self.chatters = {}
        self.pending_chats = []
        self.last_scores = None
        self.toxic_role = {}       # car index -> ("none"|"opp_always"|"mate_always"|"opp_once"|"mate_once")
        self.toxic_used = set()    # car indices that used their one-off toxic line
        self.chat_rng = random.Random(os.getpid() * 9973 + 17)
        # what the opponents answer to what a person did to them (grudge.py), also while they say nothing else
        self.grudge = None
        if self.chat_amount != "off" and talk.get("grudge", False):
            self.grudge = GR.Grudge(self.chat_lang, self.chat_amount, self.chat_rng, self.style.talk)
        # how the bots feel (mood.py); without it everybody is calm all match
        self.mood = None
        if isinstance(talk.get("mood"), dict):
            self.mood = MD.Mood(self.chat_lang, self.chat_amount, self.chat_rng, talk["mood"].get("starts"),
                                talk["mood"].get("nerve"), self.chat_opponents or bool(talk.get("grudge", False)))
        # an opponent in ranked who knows the user says so once, as the match begins: {"name", "text"}
        fan = talk.get("fan")
        self.fan = fan if isinstance(fan, dict) and fan.get("name") and fan.get("text") else None
        self.fan_at = None
        self.chat_noted = set()    # what the log has been told about the chat (once per relay)
        box = talk.get("box")
        self.game_chat = G.GameChat(box) if talk.get("where", "game") == "game" and isinstance(box, str) and box else None
        # the plugin waits at the first kickoff until every bot has loaded: this relay says when its bot has
        load = spec.get("ready") or {}
        self.load = G.BotLoad(load.get("box"), (spec.get("perf") or {}).get("label") or "bot")
        self.hold = max(0.0, min(0.98, float(spec.get("hold") or 0.0)))
        # weaker bots like weaker people (human.py): one shaper per car, fed with the newest world
        self.human = H.profile_of(spec)
        self.shapers = {}
        # Rumble: the bot does not know its power-ups, this hand uses them (items.py); None in every other match
        self.items = I.Hands(spec["items"], os.getpid()) if isinstance(spec.get("items"), dict) else None
        self.seen = {}             # index -> (me, ball, time, kickoff, countdown) of the newest game state read
        self.own = set()
        self.game_bots = set()    # cars of Rocket League's own bots: RLBot does not mark them as bots (watcher.py says which)
        self.team = None
        self.pads = []             # (pad index, x, y) of the big pads
        self.frame = 0
        self.live = False
        self.kickoff = True
        self.last_decided = None
        self.overrides = {}
        self.held = {}
        self.lock = threading.Lock()
        self.broken = False
        # light bots: decide less often; read only what we use (a message's type from its first bytes)
        self.level = L.level_of(spec)
        self.decide_every = self.level.decide if self.level else DECIDE_EVERY
        self.kinds = L.server_kinds(flat)
        self.any_pads = spec.get("pads") == "own"
        self.since = None          # game states since the last one we read
        # how fast the game reaches the bot and the bot answers (rate.py): a line in the log now and then
        self.rate = RT.Rate()
        self.timed = bool(spec.get("team"))

    def fail(self, where, exc):
        if not self.broken:
            self.broken = True
            note(f"{where}: {exc!r}; this car's messages pass through untouched from now on")

    # ---- server -> bot (read after it has gone on to the bot)
    def server_message(self, body, kind=None):
        """A server message: returns interface messages to send to the server (quick chat), maybe none.
        `kind` (light.Kinds), if the caller knows it: only what we read is unpacked."""
        if self.broken:
            return []
        try:
            if kind is None:
                kind = self.kinds.of(body)
            if kind in ("prediction", "other", "bye"):
                return []
            if kind == "packet":
                self.rate.packet()
            if kind == "packet" and not self.due():
                return []
            msg = self.flat.CorePacket.unpack(body).message
            if isinstance(msg, self.flat.ControllableTeamInfo):
                self.own = {c.index for c in msg.controllables}
                self.team = msg.team
            elif isinstance(msg, self.flat.FieldInfo):
                self.pads = [(i, p.location.x, p.location.y) for i, p in enumerate(msg.boost_pads) if p.is_full_boost]
                odd = R.odd_field([(p.location.x, p.location.y, p.is_full_boost) for p in msg.boost_pads],
                                  [(g.location.x, g.location.y) for g in msg.goals])
                if odd:
                    note(f"{self.load.name}: not a standard field ({odd}): a learned bot is told "
                         "the standard boost pads here (pads.py)")
            elif isinstance(msg, self.flat.GamePacket):
                return self.observe(msg)
        except Exception as exc:          # never stop a message over this
            self.fail("reading the game", exc)
        return []

    def due(self):
        """A game state we don't read moves our frame on by one; every `decide_every`th one is read."""
        if not self.own:
            return False
        self.since = self.decide_every if self.since is None else self.since + 1
        if self.since >= self.decide_every:
            self.since = 0
            return True
        self.frame += 1
        return False

    def world_of(self, packet):
        f = self.flat
        info = packet.match_info
        phase = info.match_phase
        if phase in (f.MatchPhase.Countdown, f.MatchPhase.Kickoff):
            self.kickoff = True
        ball = None
        if packet.balls:
            b = packet.balls[0].physics
            ball = (b.location.x, b.location.y, b.location.z, b.velocity.x, b.velocity.y, b.velocity.z)
            # The kickoff is the bots' own (and the hub's kickoff calls) until the ball is touched.
            if self.kickoff and phase == f.MatchPhase.Active and (
                    abs(ball[0]) + abs(ball[1]) > 30.0 or abs(ball[3]) + abs(ball[4]) > 30.0):
                self.kickoff = False
        cars = []
        for i, p in enumerate(packet.players):
            ph = p.physics
            s = p.score_info
            touch = p.latest_touch.game_seconds if p.latest_touch is not None else -1.0
            cars.append(R.Car(i, p.team, human=not p.is_bot and i not in self.game_bots, x=ph.location.x, y=ph.location.y, z=ph.location.z,
                              vx=ph.velocity.x, vy=ph.velocity.y, vz=ph.velocity.z, yaw=ph.rotation.yaw,
                              boost=p.boost, grounded=p.air_state == f.AirState.OnGround,
                              demolished=p.demolished_timeout > 0.0, touch=touch, goals=s.goals, saves=s.saves,
                              own_goals=s.own_goals, assists=s.assists, name=p.name, demos=s.demolitions))
        states = packet.boost_pads
        pads = [(x, y, states[i].is_active) for i, x, y in self.pads if i < len(states)]
        live = phase == f.MatchPhase.Active and not self.kickoff and ball is not None
        scores = tuple(t.score for t in packet.teams)
        phase_name = str(phase).split(".")[-1].lower()
        return R.World(time=info.seconds_elapsed, frame=info.frame_num, live=live, phase=phase_name,
                       ball=ball or (0.0, 0.0, R.BALL_RADIUS, 0.0, 0.0, 0.0), cars=cars, pads=pads, scores=scores,
                       left=None if info.is_overtime or info.is_unlimited_time else info.game_time_remaining)

    def observe(self, packet):
        frame = packet.match_info.frame_num
        self.frame = frame
        if not self.own:
            return []
        if self.last_decided is not None and 0 <= frame - self.last_decided < self.decide_every:
            return []
        self.last_decided = frame
        said = self.rate.frame(frame, packet.match_info.seconds_elapsed, time.monotonic())
        if said:
            note(f"{self.load.name}: {said}")
        world = self.world_of(packet)
        if self.timeline:
            try:
                self.timeline.observe(packet, world.live, self.game_bots)
            except Exception as exc:
                note(f"ranked timeline unavailable: {exc!r}")
                self.timeline = None
        self.live = world.live
        if self.human.on:
            b = world.ball
            for index in self.own:
                me = world.car(index)
                if me is not None:
                    with self.lock:
                        self.seen[index] = ((me.x, me.y, me.z, me.vx, me.vy, me.vz, me.grounded), (b[0], b[1], b[2]),
                                            world.time, world.phase in ("countdown", "kickoff") or self.kickoff,
                                            world.phase == "countdown")
        path = R.ball_path(world.ball)
        overrides = {}
        if world.live:
            for index in self.own:
                ov = self.rules.decide(world, index, path)
                if ov is not None:
                    overrides[index] = ov
        else:
            for index in self.own:
                self.rules.decide(world, index, path)   # clears its memory
        if self.items is not None:
            self.items.update(world, self.own, packet.players)
        if self.quick:
            self.quick.update(self, world, path, overrides)
        said = self.moods(world, overrides) + self.star_struck(world)
        with self.lock:
            self.overrides = overrides
        return self.grudges(world) + said + self.lines(world, path)

    def _deliver_chat(self, world, index, name, team, line, team_only, extra=None):
        if self.game_chat is not None:
            if self.game_chat.ready() and self.game_chat.send(name, team, line, team_only, extra):
                self.chat_note("game", f"chat: first line into Rocket League's chat ({name}: {line})")
                return None
            self.chat_note("not-ready", "chat: the BakkesMod plugin does not answer (status.json old or without "
                                        "botChat), lines go to RLBot's text instead")
        else:
            self.chat_note("rlbot", f"chat: first line as RLBot's text ({name}: {line})")
        if line and index is not None:
            comm = self.flat.MatchComm(index=index, team=team, team_only=False, display=line, content=b"")
            return self.flat.InterfacePacket(comm).pack()
        return None

    def grudges(self, world):
        if self.grudge is None:
            return []
        out = []
        for index, line, quick in self.grudge.update(world, self.own, time.monotonic()):
            me = world.car(index)
            if me is not None:
                out.append(self._deliver_chat(world, index, me.name, me.team, line, False, {"quickId": quick} if self.quick and quick is not None else None))
        return [pkt for pkt in out if pkt]

    def star_struck(self, world):
        if self.fan is None or self.chat_amount == "off":
            return []
        me = next((c for c in world.cars if c.index in self.own and not c.human and
                   (c.name == self.fan["name"] or c.name.endswith(" " + self.fan["name"]))), None)
        if me is None:
            return []
        if self.fan_at is None:
            self.fan_at = time.monotonic() + 1.5
        if time.monotonic() < self.fan_at:
            return []
        text, self.fan = str(self.fan["text"])[:120], None
        pkt = self._deliver_chat(world, me.index, me.name, me.team, text, False)
        return [pkt] if pkt else []

    def moods(self, world, overrides):
        """The bots' mood: what they write of it, and whom a tilted one goes for instead of the ball."""
        if self.mood is None:
            return []
        now = time.monotonic()
        out = []
        for index, line in self.mood.update(world, self.own, now):
            me = world.car(index)
            if me is not None and self.chat_amount != "off":
                out.append(self._deliver_chat(world, index, me.name, me.team, line, False))
        if world.live:
            for index in self.own:
                them = self.mood.hunt(world, index, now) if index not in overrides else None
                me = world.car(index)
                if them is not None and me.grounded:
                    ahead = 0.25                      # where it will be
                    x, y = them.x + them.vx * ahead, them.y + them.vy * ahead
                    overrides[index] = R.Override("hunt", {"throttle": 1.0, "boost": R.angle_to(me, x, y) < 0.35,
                                                           "steer": R.steer_to(me, x, y), "jump": False, "handbrake": False})
        return [pkt for pkt in out if pkt]

    def lines(self, world, path):
        if self.chat_amount == "off" or world.human() is None:
            self.rules.take_events()
            self.pending_chats.clear()
            return []
        out = []
        # Flush any delayed quick-chat lines whose time has arrived
        if self.pending_chats:
            due = [item for item in self.pending_chats if world.time >= item[0]]
            if due:
                self.pending_chats = [item for item in self.pending_chats if world.time < item[0]]
                for _, idx, nm, tm, ln, to, ex in due:
                    pkt = self._deliver_chat(world, idx, nm, tm, ln, to, ex)
                    if pkt:
                        out.append(pkt)
        # Track goals for rank-scaled sarcastic "What a save!" banter + annoyed reply
        cur_scores = (sum(c.goals for c in world.cars if c.team == 0), sum(c.goals for c in world.cars if c.team == 1))
        if self.last_scores is not None and cur_scores != self.last_scores and self.chat_ranked:
            conceded_team = 1 if cur_scores[0] > self.last_scores[0] else (0 if cur_scores[1] > self.last_scores[1] else -1)
            if conceded_team >= 0:
                bots_own = [c for c in world.cars if c.index in self.own and not c.human]
                # Roll a persistent/one-off toxic persona once per bot per match, scaled by rank tier
                tier = self.chat_tier
                p_toxic = 0.06 if tier <= 14 else (0.025 if tier <= 17 else (0.012 if tier <= 20 else 0.005))
                for c in bots_own:
                    if c.index not in self.toxic_role:
                        if self.chat_rng.random() < p_toxic:
                            target = "opp" if self.chat_rng.random() < 0.65 else "mate"
                            mode = "once" if self.chat_rng.random() < 0.28 else "always"
                            self.toxic_role[c.index] = f"{target}_{mode}"
                        else:
                            self.toxic_role[c.index] = "none"
                for spammer in bots_own:
                    role = self.toxic_role.get(spammer.index, "none")
                    if role == "none":
                        continue
                    if role.endswith("_once") and spammer.index in self.toxic_used:
                        continue
                    target_matches = (role.startswith("opp_") and spammer.team != conceded_team) or (
                        role.startswith("mate_") and spammer.team == conceded_team
                    )
                    if not target_matches:
                        continue
                    if role.endswith("_once"):
                        self.toxic_used.add(spammer.index)
                    t0 = world.time + self.chat_rng.uniform(0.6, 1.1)
                    burst = self.chat_rng.choice((2, 3))
                    save_line = C.LINES["toxic_save"][self.chat_lang][0]
                    for b in range(burst):
                        self.pending_chats.append((t0 + b * self.chat_rng.uniform(0.28, 0.42), spammer.index, spammer.name, spammer.team, save_line, False, {"quickId": 7}))
                    victims = [c for c in bots_own if c.team == conceded_team and c.index != spammer.index]
                    if victims and self.chat_rng.random() < 0.65:
                        victim = self.chat_rng.choice(victims)
                        reply_line = self.chat_rng.choice(C.LINES["toxic_reply"][self.chat_lang])
                        self.pending_chats.append((t0 + burst * 0.35 + self.chat_rng.uniform(0.9, 1.9), victim.index, victim.name, victim.team, reply_line, False, None))
                    break
        self.last_scores = cur_scores

        said = []
        for kind, data in self.rules.take_events():
            k = C.kind_for(kind, data)
            if k:
                said.append((k, data["index"]))
        said += self.moments.update(world, self.own, self.chat_opponents, self.cfg.margin, path)
        human = world.human()
        OPP_BANTER = {
            "opp_nice_shot": ("nice_shot", 0.65, 1.05),
            "opp_great_pass": ("great_pass", 1.45, 2.05),
            "opp_thanks": ("thanks", 1.45, 2.05),
            "opp_thanks_2": ("thanks", 2.35, 3.05),
        }
        for kind, index in said:
            if self.quick and self.quick.order and kind in ("got_it", "take_shot", "yours", "defending"):
                continue
            if kind in C.APOLOGIES and not self.chat_sorry:
                continue
            me = world.car(index)
            if me is None:
                continue
            is_opp = human is not None and me.team != human.team
            banter = OPP_BANTER.get(kind)
            if is_opp and banter is None and kind not in ("nice_shot", "what_save"):
                continue                  # opponents only acknowledge special plays or chat with each other
            chat_kind = banter[0] if banter else kind
            chatter = self.chatters.get(index)
            if chatter is None:
                chatter = self.chatters[index] = C.Chatter(self.chat_lang, self.chat_amount,
                                                           seed=(os.getpid() * 7919 + index), talk=self.style.talk)
            line = chatter.say(chat_kind, world.time, opponent=is_opp, answer=kind == "opp_thanks_2")
            if not line:
                continue
            team_only = False if banter else G.team_only(chat_kind, human is not None and me.team == human.team)
            ids = {"got_it": 0, "take_shot": 1, "defending": 2, "yours": 3,
                   "nice_shot": 4, "great_pass": 5, "thanks": 6, "what_save": 7, "sorry": 12, "my_miss": 12}
            extra = {"quickId": ids[chat_kind]} if self.quick and chat_kind in ids else None
            delay = self.chat_rng.uniform(banter[1], banter[2]) if banter else C.delay_for(chat_kind, self.chat_rng)
            if delay > 0.0:
                self.pending_chats.append((world.time + delay, index, me.name, me.team, line, team_only, extra))
            else:
                pkt = self._deliver_chat(world, index, me.name, me.team, line, team_only, extra)
                if pkt:
                    out.append(pkt)
        return out

    def chat_note(self, key, msg):
        if key not in self.chat_noted:
            self.chat_noted.add(key)
            note(msg)

    # ---- bot -> server
    def as_wanted(self):
        """Nothing of ours is in the bot's controls right now (no hold, no shaping, no rule at work): its message
        goes on without being read, up to 120 times a second for each bot. The count for the log is kept."""
        if self.broken or len(self.own) != 1 or self.hold > 0.0 or self.human.on or self.overrides \
                or self.items is not None:
            return False
        self.rate.inputs()
        return True

    def controls(self, index, wanted):
        """The controls car `index` gets when its bot asks for `wanted` (a ControllerState), or None for
        the bot's own."""
        if self.broken or index not in self.own:
            return None
        if index == min(self.own):
            self.rate.inputs()     # one car's messages (a hivemind sends for each of its cars)
        try:
            with self.lock:
                ov = self.overrides.get(index)
            out = wanted
            lag = self.mood.lag(index) if self.mood is not None else 0.0
            hold = max(0.0, min(0.98, self.hold + (lag if lag >= 0 else lag * self.hold)))
            if hold > 0.0:
                if self.live and index in self.held and R.held_window(self.frame, hold):
                    out = self.held[index]
                else:
                    self.held[index] = wanted
            seen = None
            if self.human.on:
                with self.lock:
                    seen = self.seen.get(index)
            item = self.items is not None and self.items.down(index)
            if ov is not None or seen is not None or out is not wanted or self.items is not None:
                values = {k: getattr(out, k) for k in CONTROL_FIELDS}
                for k in AXES:
                    values[k] = sound(values[k])
                if ov is not None:
                    values = R.apply(values, ov)
                if seen is not None and (ov is None or ov.rule != "quick"):
                    shaper = self.shapers.get(index)
                    if shaper is None:
                        shaper = self.shapers[index] = H.Shaper(self.human, seed=os.getpid() * 31 + index)
                    me, ball, now, kickoff, countdown = seen
                    values = shaper.controls(values, me, ball, now, kickoff, countdown)
                for k in AXES:
                    values[k] = sound(values[k])
                values["jump"], values["boost"] = bool(values["jump"]), bool(values["boost"])
                values["handbrake"], values["use_item"] = bool(values["handbrake"]), bool(values["use_item"])
                if self.items is not None:
                    values["use_item"] = item
                out = self.flat.ControllerState(**values)
            return None if out is wanted else out
        except Exception as exc:
            self.fail("changing the controls", exc)
            return None


class Link:
    """One connection of the bot side (the hub's relay or the bot), and ours on to the server."""

    def __init__(self, bot, server, brain, flat):
        self.bot, self.server, self.brain, self.flat = bot, server, brain, flat
        self.closed = False
        self.ended = None          # who hung up first and how it looked then (the log)
        self.over = False          # the server hung up or said goodbye: the match has ended, nobody failed
        self.end_lock = threading.Lock()
        self.opened = time.monotonic()
        self.n_up = self.n_down = 0
        self.empty = set()         # sides that sent a message without content (said once each)
        self.up_lock = threading.Lock()
        # light bots: the server is read as fast as it comes and the bot gets what light.Gate lets on
        self.gate = L.Gate(brain.level) if brain.level else None
        self.timed = brain.timed    # one program for a whole team: how long does it think?
        self.bot_kinds = L.bot_kinds(flat)
        self.pads = None if brain.any_pads else P.Pads(flat, lambda msg: note(f"{brain.load.name}: {msg}"))
        for s in (bot, server):
            s.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        threading.Thread(target=self.upstream, daemon=True).start()
        threading.Thread(target=self.downstream, daemon=True).start()
        if self.gate is not None:
            threading.Thread(target=self.to_bot, daemon=True).start()

    def close(self, why="the relay ended"):
        with self.end_lock:
            first = self.ended is None
            if first:
                self.ended = why
        if first:
            note(f"{self.brain.load.name}: connection closed after {time.monotonic() - self.opened:.0f} s: {why} "
                 f"({self.n_down} messages to the bot, {self.n_up} from it)")
        self.closed = True
        if self.gate is not None:
            self.gate.close()
        for s in (self.bot, self.server):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            try:
                s.close()
            except OSError:
                pass

    def left_out(self, side):
        """A message without content (length 0) says nothing and no bot can read it: the Python bots end over it."""
        if side not in self.empty:
            self.empty.add(side)
            note(f"{self.brain.load.name}: an empty message from the {side} was left out")

    def is_init(self, body):
        try:
            return isinstance(self.flat.InterfacePacket.unpack(body).message, getattr(self.flat, "InitComplete", ()))
        except Exception:
            return False

    def send_up(self, body):
        with self.up_lock:
            self.server.sendall(framed(body))

    def upstream(self):
        """Bot -> server: as it came, but for the controls of a car a rule or the hold changes."""
        why = "the bot hung up"
        try:
            while True:
                body = read_message(self.bot)
                if body is None:
                    break
                if not body:
                    self.left_out("bot")
                    continue
                self.n_up += 1
                kind = self.bot_kinds.of(body)
                if not self.brain.load.ready and (kind == "init" or (kind is None and self.is_init(body))):
                    # the bot has loaded (RLBot's InitComplete, sent once after the bot's initialize)
                    if self.brain.load.loaded():
                        note(f"{self.brain.load.name}: loaded, told the plugin")
                if self.timed and kind == "input":
                    self.brain.rate.answered(L.clock())
                if kind == "input" and self.gate is not None:
                    self.gate.answered()
                if kind in ("input", None) and not self.brain.broken and self.brain.own and not (
                        kind == "input" and self.brain.as_wanted()):
                    try:
                        msg = self.flat.InterfacePacket.unpack(body).message
                        if isinstance(msg, self.flat.PlayerInput):
                            new = self.brain.controls(msg.player_index, msg.controller_state)
                            if new is not None:
                                body = self.flat.InterfacePacket(
                                    self.flat.PlayerInput(player_index=msg.player_index, controller_state=new)).pack()
                    except Exception as exc:
                        self.brain.fail("reading the bot", exc)
                self.send_up(body)
        except Exception as exc:   # whatever it was: a thread that ends must hang up, or the car stands for good
            why = f"bot -> server: {exc!r}"
        self.close(why)

    def for_bot(self, body, kind):
        """A server message as the bot gets it: as it came, but for the boost pads of an unusual arena."""
        if self.pads is None:
            return body
        try:
            return self.pads.message(body, kind)
        except Exception as exc:
            self.pads = None
            note(f"{self.brain.load.name}: the boost pads: {exc!r}; the arena's own go to the bot")
            return body

    def downstream(self):
        """Server -> bot: as it came (for_bot); read after it has gone on (light bots: handed to the gate first)."""
        why = "RLBotServer hung up"
        try:
            while True:
                try:
                    body = read_message(self.server)
                except OSError:
                    self.over = self.over or self.ended is None
                    raise
                if body is None:
                    self.over = self.over or self.ended is None
                    break
                if not body:
                    self.left_out("server")
                    continue
                self.n_down += 1
                kind = self.brain.kinds.of(body)
                if kind == "bye":
                    self.over = True
                ours = framed(self.for_bot(body, kind))
                if self.timed and kind == "packet" and self.brain.live:     # after the last whistle it answers at once
                    self.brain.rate.asked(L.clock())
                if self.gate is None:
                    self.bot.sendall(ours)
                else:
                    self.gate.put(kind if kind in ("packet", "prediction") else "other", ours)
                for extra in self.brain.server_message(body, kind):
                    if len(extra) <= MAX_MESSAGE:
                        self.send_up(extra)
        except Exception as exc:
            why = f"server -> bot: {exc!r}"
        self.close(why)

    def to_bot(self):
        """Light bots: here -> bot, what the gate lets on, as fast as the bot takes it."""
        why = "the relay ended"
        try:
            while True:
                item = self.gate.take()
                if item is None:
                    break
                self.bot.sendall(item[1])
        except Exception as exc:
            why = f"relay -> bot: {exc!r}"
        self.close(why)


def kill_tree(proc):
    if proc is None or proc.poll() is not None:
        return
    try:
        import psutil
        for child in psutil.Process(proc.pid).children(recursive=True):
            try:
                child.kill()
            except psutil.Error:
                pass
    except Exception:
        pass
    try:
        proc.kill()
    except OSError:
        pass


def run_plain(spec):
    """The hub's command as if we were not there: same environment, so it talks to the server itself."""
    note("running the bot without our relay")
    return subprocess.call(spec["cmd"], cwd=spec.get("cwd") or None, shell=True)


LOAD_S = 40.0              # a team's one program that has not loaded by then does not come any more


def fallen(child, links, brain, by):
    """A team's program (spec "team") that will not play: why, or None as long as all is well or the match is over."""
    if any(l.over for l in links):
        return None
    if child.poll() is not None and all(l.closed for l in links):
        return f"ended with {child.poll()}"
    if links and all(l.closed for l in links):
        return "hung up"
    if links and not brain.own:
        return None             # the server has no cars for it: another program with its id drives them
    if not brain.load.ready and time.monotonic() > by:
        return "did not load in time"
    return None


def report(crew, brain, why):
    """How the team's program did, for the next match (hivemind.js): too slow or broken, the usual bots play."""
    if not crew.get("report"):
        return
    try:
        with open(crew["report"], "w", encoding="utf-8") as f:
            json.dump({"failed": why, "loaded": brain.load.ready, "rates": brain.rate.seen, "ms": brain.rate.slow, "at": int(time.time() * 1000)}, f)
    except OSError as exc:
        note(f"{brain.load.name}: no report: {exc!r}")


def serve(spec, flat, listener, server, brain, child_env=None):
    """Runs the hub's command behind `listener` until it and the server are done with each other."""
    crew = spec.get("team") or {}
    by = time.monotonic() + float(crew.get("load") or LOAD_S)
    failed, said = None, 0
    port = listener.getsockname()[1]
    env = dict(child_env if child_env is not None else os.environ,
               RLBOT_SERVER_IP="127.0.0.1", RLBOT_SERVER_PORT=str(port))
    soft = L.soft_flags(spec)
    child = subprocess.Popen(spec["cmd"], cwd=spec.get("cwd") or None, env=dict(env, **(crew.get("env") or {})), shell=True, creationflags=soft)
    links = []
    level, label = brain.level, str((spec.get("perf") or {}).get("label") or "bot")
    stop = threading.Event()
    if level is not None:
        tree = L.Tree(child.pid)
        threading.Thread(target=L.watch, args=(tree, note, label, stop), daemon=True).start()
    if soft:
        threading.Thread(target=L.soft_end, args=(L.Tree(child.pid), brain.load, stop), daemon=True).start()
    try:
        while True:
            if crew:
                failed = fallen(child, links, brain, by)
                if failed:
                    break
                if len(brain.rate.seen) != said:        # as it goes: at the end of a match nobody may be left to say it
                    said = len(brain.rate.seen)
                    report(crew, brain, None)
            if child.poll() is not None and all(l.closed for l in links):
                break
            try:
                bot, _ = listener.accept()
            except socket.timeout:
                if crew and fallen(child, links, brain, by):
                    continue
                if links and all(l.closed for l in links):
                    # The server has hung up on every link: the match is over.
                    end = time.time() + 3.0
                    while child.poll() is None and time.time() < end:
                        time.sleep(0.1)
                    break
                continue
            try:
                up = socket.create_connection(server)
            except OSError as exc:
                note(f"no server at {server[1]}: {exc!r}")
                bot.close()
                continue
            links.append(Link(bot, up, brain, flat))
    finally:
        stop.set()
        if level is not None:
            for l in links:
                note(f"{label}: game over ({level.name}) - {l.gate.summary()}")
        if brain.items is not None:
            note(f"{label}: power-ups used: {brain.items.said()}")
        kill_tree(child)
        for l in links:
            l.close()
        if crew:
            report(crew, brain, failed)
        if not failed and not brain.load.ready and brain.load.loaded():
            note(f"{brain.load.name}: ended before it had loaded, the kickoff does not wait for it")
    if failed:
        members = crew.get("stand_ins") or []
        note(f"{brain.load.name}: {failed}; {', '.join(str(m.get('name')) for m in members) or 'nobody'} with the usual bots instead")
        crowd = S.StandIns(flat, members, env.get("RLBOT_AGENT_ID", ""), note, brain.load, framed, read_message,
                           L.server_kinds(flat), L.bot_kinds(flat))
        if not members or not crowd.run(server, env, kill_tree):
            brain.load.loaded()         # the kickoff does not wait for nobody
        return 0
    code = child.poll()
    return 0 if links else (code or 0)


def boot(spec_path):
    """What the bot.toml's run_command calls."""
    global LOG_FILE
    with open(spec_path, encoding="utf-8") as f:
        spec = json.load(f)
    LOG_FILE = spec.get("log") or None
    level = L.level_of(spec)
    if level is not None:
        # before anything starts: the bot, the hub's relay and run_plain all inherit it
        L.cap_threads(os.environ)
        L.no_throttle(os.getpid())
    try:
        import rlbot.flat as flat
        listener = socket.create_server(("127.0.0.1", 0))
        listener.settimeout(0.5)
        server = (os.environ.get("RLBOT_SERVER_IP", "127.0.0.1"), int(os.environ.get("RLBOT_SERVER_PORT", "23234")))
        brain = Brain(spec, flat)
    except Exception as exc:
        note(f"could not start: {exc!r}")
        return run_plain(spec)
    if brain.load.start():
        note(f"{brain.load.name}: started, told the plugin (the first kickoff waits until it has loaded)")
    rules = spec.get("rules") or {}
    on = [k for k, v in rules.items() if v is True]
    note(f"in front of the bot (hold {float(spec.get('hold') or 0):g}, rules {', '.join(on) or 'none'}, "
         f"light bots {level.name if level else 'off'}, "
         f"chat {(spec.get('chat') or {}).get('amount', 'off')}"
         f"{' in the game chat' if brain.game_chat is not None else ''})")
    try:
        return serve(spec, flat, listener, server, brain)
    finally:
        listener.close()


if __name__ == "__main__":
    sys.exit(boot(sys.argv[1]))
