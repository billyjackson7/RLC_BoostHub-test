# ChadGPT 3v3 for well-rehearsed teams (issue 131, December 2026)

**What it is.** [ChadGPT 3v3](https://github.com/thecosmicskye/ChadGPT) by Cosmic Skye: one neural network (80 million
parameters) that drives the three cars of a team, 30 decisions a second. GNU AGPL v3.0. The idea to use it for teams that
have been together for long is Mr Figg's.

**Permission.** The owner of BoostHub asked its author and may build it in (told on 2026-12-28). BoostHub still ships
nothing of it: the player fetches the author's release, see THIRD_PARTY_NOTICES.md.

**Checked before the first start (release of 2026-09-29, `ChadGPT-windows.zip`, 285,398,724 bytes, sha256 `d57e8640...`).**
The checksum is the one GitHub and the author name. Windows Defender finds nothing in the archive or the unpacked folder.
The program is not signed; the bytecode of all its own modules inside the exe is the same as the public source compiled
again, and all weight files match the author's list. The source opens no connection but RLBot's on this PC and writes one
file, its memory. The release computes on the processor only; a graphics card would need the author's source and a CUDA
build of PyTorch, so that is not offered.

## What it costs

Ryzen AI 9 365, real programs behind the hub's relay and ours, a match in RocketSim at the speed of the game, 25 s each.
Rocket League itself was not running.

| a team of three | processor | memory | loaded after | an answer (95 %) |
|---|---|---|---|---|
| GalactusV2, ChronosV2, Megabyte | 0.13 cores | 575 MB | 1.6 s | 2 ms |
| SeerV6, Fury, Rain | 0.38 cores | 738 MB | 11 s | 4 ms |
| three Nextos | 0.43 cores | 808 MB | 3.3 s | 3 ms |
| ChadGPT, one thread | 0.47 cores | 755 MB | 3.5 s | 15 ms |
| ChadGPT, two threads | 0.58 cores | 756 MB | 3.4 s | 12 ms |
| ChadGPT as it comes (four threads) | 3.4 cores | 755 MB | 3.7 s | 11 ms |

As it comes, its threads spin while they wait: `KMP_BLOCKTIME=0` and two threads take that away. Held to four logical
processors it costs the same (0.41 to 0.54 cores). Every decision reads 160 to 320 MB of weights, so with several matches
side by side it slowed to 17 to 25 ms. 602 MB on the disk.

**In Rocket League** (same PC, RTX 5070 Laptop, 1920x1080, 28 December 2026, career match 3v3). At full power 359 fps with
three Nextos, a cap outside the game, so nothing to compare there. With the game, the hub and all bots held to 4 logical
processors, two runs each in turn:

| opponents | fps | slowest 1 % |
|---|---|---|
| ChadGPT | 298 (1 min), 300 (1:45 min) | 171, 167 |
| three Nextos | 324 (1 min), 301 (2 min) | 179, 166 |

About 3 % less with ChadGPT, hardly more than the runs differ by themselves. A decision (the slowest tenth) took 14 to 16 ms
at full power and 22 to 26 ms on the 4 processors. Not measured: without the RTX, a PC that is slow by itself.

## How strong it is

On the hub's scale stock Nexto is 1.70; the numbers are log goal rates, so 0.7 more is twice the goals.

It learned with answers that take no time (`action_delay=0` in its source) and is very touchy about that. Lab
(`scripts/bot-lab`), 24 matches at once, 25 to 45 minutes a line, against Nexto with its own kickoffs:

| its answers come after | goals | log rate |
|---|---|---|
| 1 to 2 ticks | 16:9 | +0.55 ± 0.43 |
| 2 to 4 ticks | 28:48 (three runs) | -0.53 ± 0.24 |
| 3 to 5 ticks | 14:47 | -1.19 ± 0.30 |
| 4 to 6 ticks | 2:69 | -3.33 ± 0.53 |

The real programs over RLBot's protocol, a decision after 12 to 20 ms: 25:20 against Nexto in 43 minutes (+0.2 ± 0.3), 5:7
against Galactus, Chronos and Megabyte in 10. Its author names 2202 wins, 615 draws and 1407 losses against Nexto. So:
about as strong as Nexto on a fast PC, and no team at all where a decision takes 30 ms.

Seeing the ball and the other side late (the hub's relay), answers after 2 to 4 ticks: 10 ticks -0.98 ± 0.34, 20 ticks
-1.14 ± 0.42, 30 ticks -2.32 ± 0.57. `BY_MS` and `BY_DELAY` in `core/plugins/bot-tuning/hivemind.js` hold the
middle between lab and real programs.

**Tried and left out:** showing it the match a few ticks further on, by the time its answer takes. Nothing gained at 2 to 4
ticks (-0.41, -0.80, -0.88 for 2, 3 and 4 ticks ahead), at 4 to 6 ticks -1.84 instead of -3.33: still no team.

**A mistake to remember:** without a little chance in the reaction times both sides play every kickoff the same way, and one
kind of kickoff decides dozens of goals: 21:0 and 23:21 for almost the same setting.

## Does it play as a team?

Same runs, share of the time with the ball in play:

| | two or more at the ball | touching a mate | apart | passes a minute (each) |
|---|---|---|---|---|
| ChadGPT | 1.8 to 2.6 % | 0.4 to 0.8 % | 4030 to 4300 uu | 0.24 to 0.38 |
| Nexto | 5.5 to 6.7 % | 0.8 to 1.1 % | 3560 to 3700 uu | 0.55 to 0.87 |
| Nexto with BoostHub's team rules | 2.9 % | 0.4 % | 3770 uu | 0.48 |

It spreads better than bots left alone. BoostHub's team rules, which every usual bot has, already do most of that.

## Seen in Rocket League

A Bo3 of the career against All Gamers Global from the first kickoff to the last whistle: 3:7 and 2:14, with the player's
car standing still, so two against three; it played with no delay, because its first match is judged by a guess. One
program for the three cars in both games, game 2 started by itself, in another arena; no car of theirs stood still for
longer than 0.3 s; names, kit, score line and quick chat as with every bot; their goals, assists, saves and shots are in the
career. Found and fixed on the way:

- RLBotServer groups the cars of a hivemind by name too, so three players started the program three times. Only the first
  car's bot.toml has the command now.
- After a series the program goes on running in the finished match and answers at once: only time in play is measured now.

A second Bo3 the same morning with these fixes and games of two minutes: 1:2 and 0:4, the player's car standing still again.
From the first kickoff on, watched as a client of RLBotServer: the three cars moved 0.03 to 0.06 s after it was released, in
both games, and never stood still for longer than 0.4 s. One program per game, the first gone when the second was there. The
strength now: 9 ticks late at an expected 15 ms, 16 to 17 ms measured, still right after the whistle. The next match of the
career in the still open game, against a team with the usual bots: ChadGPT gone after two seconds, all five bots moving
0.03 s after the kickoff.

Not seen: the stand-ins in a real match (tested over sockets only), the scoreboard, a series against a person who plays.

## When it plays

Settings → Bots → "Well-rehearsed teams play as one", off by default, and only once it is here. Then in the career's 3v3:

- the opponents' three have played two Majors or World Championships together, by the box scores of the save. A new player
  makes a new trio, which starts at nothing. In a test career with the real engine that is nobody before the second
  Major, then 13 to 19 of 112 clubs;
- their strength lies between 0.7 and a little above what the bot reaches on this PC. "Professional" (0.7 to 1.6) fits,
  "World Class" (1.7 to 2.5) at the lower end, "Legendary" and "Ultimate" are above it;
- not in ranked, 6Mans and Road Cups, not with friends, not while watching, not with a bot preset for the opponents, light
  bots, bots as in the original or BoostHub Brain.

Its own test at installing measures a decision (20 ms at most); in a match the relay measures it again, and after a match
above 23 ms, or one it failed in, the usual bots play until it is tested again on the page. If it does not start, does not
load within 40 s or ends in the middle, the three usual bots take over the cars (`relay/standin.py`).
