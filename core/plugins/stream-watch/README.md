# Watch streams

Other people's Twitch streams in the career, watched in the small player of the Twitch page (creator-hub, `sites.js`).

| File | What it does |
| --- | --- |
| `sim.js` | the match: ball, cars, walls, boost, shots, saves, overtime. Fixed steps from a seed, the same in the window and in the main process |
| `plan.js` | who plays what today: Ranked or 6Mans, alone or as a party, by title, real rank and party rules |
| `main.js` | the matches of the day, their people, the limit, and what a finished one does to the leaderboards |
| `scene.js` | the 3D picture (the game's own three.js and Octane), the four cameras, explosions |
| `player.js` | the player: button, loading, broadcast graphics, scoreboard, keys, the panel under the stream |
| `sound.js` | crowd, boost, hits and goals, made from noise and tones |
| `ui.js` | what the Twitch page takes from here, and the look |

**Where the numbers come from.** `ranked/watch.js` finds opponents with the queue of Ranked (`makeMatch`) and counts a
game with its Elo and its rules for parties. `road-to-pro/watch.js` draws a 6Mans lobby from people of one rank and writes
the series into the ladder (`recordSeries`). There is no 6Mans outside of the Road to Pro, so nobody streams it there.
Creators are no part of the ranked world: what they win and lose is kept beside their rank, per ranked season.

**Why a result can be trusted.** The window only shows the match. When it is over, the main process plays the same seed
once more, and only that counts, once, and not before the match could be over. Leaving keeps the seed and the moment.
So `sim.js` uses nothing whose last digit depends on the engine (no `Math.sin`, `exp`, `pow`); a test holds that.

**How strong a side is.** Ranked and 6Mans give a chance to win; `edgeOf` turns it into fewer mistakes for the better side.
It was measured over some thousand matches: a favourite of 65 % wins about 60 to 70 % of them.
