# Mechanics training (mechanics)

Half flip, speed flip kickoff, fast aerial, wall aerial and flip reset, four lessons each, step by step, in Rocket League's free play. In every career; the progress belongs to the
player on this PC, not to a career.

**A part of the training, not a page.** The lessons stand in Training, in the area "Mechanics" beside the rings and the dribbling;
a manager has them as a part (or a tab) of their training page. Every clean run is told to the plugin `training`, which counts it
for the player of the open career: ten are worth as much as five minutes of free play, a lesson learned as much again, within the
same limit of the day, with the days in a row, the week's goal, the coach's word and the player's own mechanics.

| File | What it does |
| --- | --- |
| `rules.js` | the lessons for the pages, the settings as Rocket League counts them, what a message may say: no game, no files |
| `main.js` | starts a lesson (waits for a closed Rocket League), keeps progress and settings, tells clean runs to the training |
| `ui.js` | what the training pages draw (`RLC.mechanics`; the menu: `ingame/ui/p-team.js`), the rows of the classic window, and where the old page's name leads |

The training itself is in our BakkesMod plugin and works without the hub too (`rlcc_train half-1` in BakkesMod's console):

| File in `bakkesmod/src` | |
| --- | --- |
| `mech.h`, `mech.cpp` | everything that needs no game: lessons, the perfect driver (demo and helping hand), the judge, the coach, the menu |
| `mech_ghost.inl` | the recorded perfect runs, made by `scripts/mechanics/drive.py ghosts` |
| `mech_game.cpp` | the car, the game's time, the buttons, the second car |
| `mech_draw.cpp` | the picture; without the game: `rlcc_mech_preview <folder>` |

- **Step by step:** before every move the world stands (`WorldInfo.bPlayersOnly`, not time: the game never makes a picture shorter
  than 0.0005 s). It goes on when the player does the right thing, and stands again when they let go too early.
- **The numbers** (when to cancel, how far to the side) come from RocketSim: `scripts/mechanics/search.py` finds the best runs,
  `sweep.py` says what each mistake costs, `drive.py` drives the real C++ code through that physics: demo, step by step and players
  with one fault each.
- **Messages:** command `mechanics` `{ on, lesson, settings, keys, state }`, event `mechanics` `{ lesson, clean, fault, time, up, done, state }`
  or `{ off, state }`. An older plugin in Rocket League has no `mechanics` in its status: then the start says what to do.
- **In the air** (`Driver::fly`, `Judge::aerial`, `wall`, `reset`): the ball hangs until it is hit, or has a speed from the go on
  (`BallIs`). The ring on the stick shows where the nose belongs. The side wall is taken at 50 degrees, because only then an air roll alone
  brings the wheels down.
- **The flip reset** is the whole thing: the ball rolls to the side wall, is pushed up, comes off, the car follows, four wheels, the flip, the
  goal. `Pilot` knows from any place what has to be done (one burn of boost, then flown without), so it drives the demo and helps. Its
  numbers (`Tune`) come from `scripts/mechanics/reset.py`, which tries them with all six hitboxes.
- **The coach's help in the air** (`Trainer::help`): 65 % in slow motion, 35 % when it gets faster, nothing at full speed. It turns the car
  along, and for the flip reset the ball comes to meet it a little, waits for the flip and is drawn to the goal. Demo and step by step have
  all of it. `drive.py reset` says what it is worth: somebody who follows the ring a tenth of a second behind gets from the setup into the
  goal in 20 of 20 runs in slow motion, 10 when it is faster, and 1 without help, as in a match.
- **Older plugins:** `mechanics` in the plugin's status is 1 (half flip, speed flip) or 2 (all five); `plugin` of a move in `rules.js` says which
  one it needs.
- A new lesson: a row in `kList` (mech.cpp) and in `rules.js` (the test compares them). Every move has four (`kPerMove`), the menu in Rocket League
  counts on it. Then the numbers from `drive.py`, and `drive.py ghosts` for the second car.
