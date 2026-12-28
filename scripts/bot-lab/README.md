# Bot lab

Matches of bots without Rocket League, for the numbers behind the Bots plugin. RocketSim does the physics, Nexto plays
every car, and the plugin's own relay code (`core/plugins/bot-tuning/relay`) sits on top of it as in a real match:
the team rules, the shaping of weak bots and the players' attributes.

It needs an installed BoostHub (its Python, RocketSim, torch and Nexto) and a second PC core or two. Nothing of the
install is changed.

    python run.py <install folder> jobs.json [processes] [result.json]

`lab.py` describes a job, `run.py` runs a list of them side by side at low priority and prints a table: per group of
cars touches, balls won, time in challenges (%), distance to the ball, how far up the pitch, slow and standing still
(%), in the air (%), boost, first of the team to the ball (%), rules at work (%), shots, saves, goals, assists,
passes, balls lost, high touches, demos; and of its side: two and more cars at the ball (crowd, %), somebody
well behind it (back, %), two touching each other (mate_bump, %), how far apart they are on average (apart, uu).

`hive.py` lets ChadGPT 3v3 (one network for three cars, `core/plugins/bot-tuning/hivemind.js`) play a whole side: a job
needs `"hive": {"src": a checkout of its source, "bot": its folder with checkpoint/ and memory/}`, `"kickoff": true` (Nexto
with its own scripted kickoffs) and three cars with `"hive": true`. Nothing of it is in this repository. `lag` is how many
ticks its answers take, plus 0 to `jitter`: it matters more than anything else (docs/research/chadgpt-3v3.md).

`cost.py <relay folder> ['{"attrs": ...}']` says what a bot's relay costs in CPU time a second of play; compare two folders.

- The table's "log rate" is the first side's goals over the second's, with its spread over the matches. Without `jitter`
  both sides play a kickoff the same way every time and the spread is far too small.
- Goals are rare: 60 minutes still leave the score open. Compare direct things, over 40 minutes or more a side.
- The simulation is not deterministic, also with the same seed.
- The person is played by the network too. How a bot feels beside a real person only a match tells.
- Stop it when somebody plays on the PC.
