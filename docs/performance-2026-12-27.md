# Performance, 2026-12-27

Measured in a separate copy of the hub (RL Career Hub 0.2.0-beta.38, in-game look, 1920 x 1080, 60 Hz) with the same
Road to Pro career of 3.8 MB and the same steps: the released code (main ff25fb4) against this branch, in turn, twice
each. The menu was looked at without Rocket League behind it.

## Before and after

| | Before | After |
|---|---|---|
| Menu at rest: pictures a second, slowest 1 % | 60, 16.8 ms | 60, 16.8 ms |
| Browser open, at rest | (new) | 60, 16.8 ms |
| Browser, another tab until it is drawn | (new) | 19 to 36 ms, the first one 84 to 89 ms |
| Leaderboard: rows on the page | all of them | about 23, of 200 |
| Leaderboard: opened again until it is drawn | 139 and 208 ms | 66 and 68 ms |
| Leaderboard, selection down 40 rows: longest stop | 83 and 167 ms | 33 and 50 ms |
| the same: time in tasks over 50 ms | 53 and 180 ms | none |
| Records, opened (middle of 12) | 83 ms | 43 ms |
| Tournament season, opened (middle of 12) | 150 ms | 122 ms |
| My statistics, opened (middle of 12) | 47 ms | 49 ms |
| **Leaderboard, mouse wheel: work per second** | **61 to 78 ms** | **200 to 232 ms** |

16.8 ms is one picture of a 60 Hz screen, so at rest, with the wheel and with the browser open no picture is late. The
wheel costs more than before because rows are made as they come into sight; it stays far from a picture's 16.6 ms. The
goal of 16.6 ms is **not** met while a page changes: a new page takes 40 to 170 ms until it is drawn, in both versions.

## What took the time, and what was done

| Found | Done |
|---|---|
| Every step of the selection measured everything on screen a second time, only to number the thing selected. | `focus.js` counts only what reads the same (`signatureOf`). |
| The leaderboards held every row on the page. | `ctx.ui.windowed` (new, for plugins too) holds the rows in sight and a few around them, at the real height. Used by the leaderboards and the world statistics in the menu; in the hub's window the browser skips the rows out of sight (`content-visibility`). |
| The hub's own page was drawn unseen behind the menu's page. | Off for the leaderboards, world statistics, archive and records (`alone`). |
| The base game measured its hidden screen three times with every change. | Not while the menu covers it (`frame.js`): it gets the places from when it was covered. |
| A page change set the scroll position to 0 every time, which lays the whole new page out at once. | Only when something had been scrolled. |
| Columns that may be too high were measured one after the other, each with a layout of its own. | All in one go per picture: write, read, write. |
| Several plugins asked for the whole career after the same change. | One refresh at a time and one waiting, shared by all who ask (`shared-run.js`). |
| Your place in ranked was counted from a full ladder, three times per refresh. | From the MMRs alone (`world.js mmrs`). |
| Cover titles were measured anew with every drawing of a channel. | Once per text, a bounded list (`measure.js`). |
| The BakkesMod plugin built three strings for every look at a field of the game. | None once it was found (`uobj.cpp`): 83 -> 32 ns in the self test, where the name table costs nothing. |

## What was looked at and left

- **Sending only what changed.** Our own line between engine and window carries one small message every 2 to 3 seconds at
  rest. The heavy one is the base game's: the whole career (3.8 MB) after an action, about 220 to 290 ms. Of these the
  base game takes about 107 ms to put it together, the way over about 90 ms, our plugins 12 ms. To send only the
  differences, the 3.8 MB would first have to be compared, which costs what it saves.
- **The rest of a page change** is the browser laying out and styling a new page once. It takes more than one picture
  for the biggest ones (leaderboards, tournament season); the slide between two pages covers it.
- **The browser window** costs next to nothing while closed: tabs are kept, hidden ones are not laid out.
