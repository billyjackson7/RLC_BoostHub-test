# One menu, two places

The menu of `core/plugins/ingame` runs inside Rocket League **or** in a normal window. Branch `claude/window-menu`, started
from `claude/performance` (983e15d) on 2026-12-27.

## The two questions

Until now one switch answered both. Now each place in the code asks the one it means (`core/boot/menu.js`):

| Question | Main process | Page |
|---|---|---|
| Is the full menu on? | `menu.full()` | `html.rlc-ingame` (the look), `ctx.ingame.active` |
| Is it drawn inside Rocket League? | `menu.inGame()` (= `__rlcIngameHost`) | no `html.rlc-window`, `ctx.ingame.place === "game"` |

`rlc-ingame` keeps its name: about 330 style rules and other people's plugins use it. It means "the full menu" now.

Who asks what:

| Where | Asks | Why |
|---|---|---|
| `together` active(), the code from the clipboard | full | needs the menu's pages, not the game. **This was issue 100** |
| `coop` caps "together" | full (through `together`) | the host must say it in both places |
| `car-presets/bm.js` endMenu | in game | in the window our end screen in Rocket League must come |
| `ranked` menuReport, `road-to-pro` buildSixMansMenuReport | in game | the same: the end screen gets its data |
| `keep-rl-open` openWithHub without bots | in game | the menu in the game is nowhere without it, the window is |
| `keep-rl-open` openGameFits, `training` relink | in game | in the window the player can close Rocket League |
| `menu-music` waits until it can be seen | in game | the window is seen at once |
| `ingame/files.js` own file list | in game, or a controller | Windows' own window is in front of ours, but a controller cannot use it |
| `renderer/ingame-skin.js`, `shell.js`, `update-pill.js`, `browser`, `studio.js`, `office.css` | full | the look and the frame |
| `RLC.ingame.*` in 14 plugins | full | "is there a page of the menu for this?" |

## Inventory

*Tested*: **W** seen in the window, **G** seen drawn for the game (the same page without Rocket League behind it),
**RL** seen in Rocket League, **T** only a test covers it, **–** not seen.

### Pages and screens (one code for both places)

| Function | In the game | Old window | Needs | Solution in the window | Tested |
|---|---|---|---|---|---|
| Title, "press to start" | `title` | none | – | same page | W G |
| Main menu, more, saves, delete a save | `door` `load` | own look | – | same page | W G (menu, continue; load, delete –) |
| New career: kind, club, details, friends | `mode` `club` `start` | own look | clipboard | same page; the clipboard goes through the main side in both | – (NEWCAREER) |
| Own club made at the start | `club` + `RLC.ingame.teamMade` | own look | – | same page | – |
| Kick Off: teams, list, preview, settings, kits, line-up | `ko/*` | own look | – | same page | – (KICKOFF) |
| Career menu, Play, lists, game menu | `home/*` | home with cards | – | same page | W G |
| Club: squad, transfers, staff, player staff, academy | `hub.squad` `hub.transfers` `staff.overview` `player-staff.staff` `youth-academy.main` | yes | – | same page | W G |
| Career: objectives, agency, offers, business, wellbeing, rivals, inbox | `hub.objectives` … | yes | – | same page | W G |
| Season, cups, World Cup, EWC, bracket, office windows | `hub.season` `tournaments.main` `ewc.view` `windows.js` | yes | – | same page | W G |
| Stats, records, awards, archive, history, regions, leaderboard | `stats.me` … `ranked.boards` | yes | – | same page | W G |
| Wiki and moves | `profiles.*` | yes | – | same page | W G |
| Lifestyle, creator hub, creator career, clips | `lifestyle.*` `creator-*` `clips.main` | yes | recording needs Rocket League | same page, says so itself | W G |
| Browser: Y, YouTube, Twitch, Boostcord, Discord | overlay, own look | yes | – | same | W G |
| Garage: car, presets, team, pro looks, decals, studio, title, clan tag | `car-presets.editor` … | yes, with a 3D car | live look on the car needs the game | same page; the car stands on the stage of the window | W G (page and car; studio –) |
| Ranked: search, versus, loading, result, log, rewards, scrims, party | `ranked.play` `over.*` `versus.js` `result.js` | yes | match | same page | W G (start page) |
| 6Mans, cups, trial, team, friend's road | `road-to-pro.*` `over.road*` | yes | match | same page | – |
| Match preview, running, series simulated, full time, report, interview | `win/*` `match/running` `after.js` | yes | match | same page, and our end screen in Rocket League stays on | – |
| Training: drills, arenas, kickoffs, free play | `career-ui.training` | yes | Rocket League | same page; "free play" brings Rocket League to the front | W G (pages) |
| Editor, World editor, My world, World plus | `editor.main` `worlds.*` `over.mine` `over.packs` | yes | files | same page | W G (editor, My world, World plus; World editor –) |
| RLCS History | `over.history` | yes | – | same page | – |
| Backups | `over` in p-saves | yes | – | same page | W G |
| Changelog, about, system, plugins, add-on guide, setup | `over.log` `core.*` `hub.setup` `over.setup` | yes | – | same page | W G |
| Settings by topic | `core.settings` | yes | – | same page | W G |
| Bot presets and quick test | `bot-tuning.presets` | yes | match | same page | W G (page) |
| **Career together**: clubhouse, locker room, team training, plans, entering, code | `over.friends` `.club` `.training` `.locker` `.begin` `p-plans.js` | **missing** (issue 100) | nothing of the game | same page; "together" is reported in both places | W G (clubhouse; with a friend –) |
| Friends and messages (R2 panel) | side panel | yes | – | same panel | W G |
| Mutators: settings, the row in Kick Off, the list for friends | `core.settings` `ko/settings` | yes | match | same page | – |
| Challenger Cups | `hub.season` `tournaments.main` | yes | – | same page | – |
| Intro before a final, walkout music | over the loading match | yes | match, clips | same; Rocket League comes to the front when it is over | – |
| Six attributes on a player's profile, "Set result" | profile, match preview | yes | – | same page | – |
| "Edit in game": the preset editor inside Rocket League | none needed: the garage itself is there | yes | Rocket League | Garage → Edit preset → "Edit in game", only in the window | – |
| What plugins build in | `ctx.ingame` | nothing happened | – | works in both; `ctx.ingame.place` tells where | T |

### What came from Rocket League

| Function | In the game | Old window | Solution in the window | Tested |
|---|---|---|---|---|
| Background | live arena, another place for each menu | dark | still picture of the arena; each place has its own part of it and its own light (`ui/backdrop.js`, `scene.js`) | W |
| Car on the stage | the real car | 3D car on home and in the garage | the shape out of the player's own files, with paint and decal; else the Octane; else nothing. Drawn once per look, not all the time | W (the shape; Octane and picture as stand-ins –) |
| Turn the car in the garage | right stick on the game's car | mouse, stick | mouse and right stick | – |
| Car drives off, boost | the game | none | the car leaves the picture; no boost flame | W |
| Free play while a match is searched | steps aside in its arena | none | the same button brings Rocket League to the front (or opens it); the search goes on, a found match shows in both | T, W without BakkesMod |
| Free play from Training | drives off at once | opens the arena | opens it like the old window did | W without BakkesMod |
| Rocket League's own settings | its menu over the arena | none | brings Rocket League to the front | W without BakkesMod |
| Vibration | through the plugin (XInput) | none | the browser's own, Xbox and PlayStation | W (simulated Xbox and DualSense pads) |
| Controller | plugin (Xbox), page (others) | page | page, only while the window is in front; what is held while it comes to the front does not count | W (simulated pads, also behind another window) |
| Files | the menu's own list | Windows' window | mouse and keyboard: Windows' window; controller: the menu's list | T |
| Saving a file | goes to Downloads | asks where | mouse and keyboard: asks where; controller: Downloads | T |
| Title over Rocket League while it opens | cover | none | not needed | – |
| "Rocket League does not answer" panel | yes | none | not needed: the window is there anyway | – |
| Quit | closes Rocket League and the hub | closes the hub | closes the hub, Rocket League stays | – |
| No end screen of ours after the last game | the menu shows it | end screen | end screen in Rocket League **and** the result in the window | – |

### What only the old window can do

| Function | Kept? |
|---|---|
| Start without BakkesMod, without Rocket League, without the bots | yes, the window opens at once |
| See whether Rocket League is open, and open it (small car in the header) | yes, the same button stands at the top right, only in the window |
| Windows' own file window, choosing where to save | yes, with mouse and keyboard |
| "Edit in game" for a car preset | yes, under Garage → Edit preset (found late, it was missing in the first list) |
| The live look on the car in free play | yes, by itself, as in the game |
| Open Rocket League again when it runs without the account | yes, the same button at the top right |
| "Sim the rest" on the match screen | yes, on the menu's match screen (it was only in our menu inside Rocket League) |
| Full screen with F11 | yes, and Alt+Enter |
| Two copies at once | no: a second start brings the first to the front, as in the game |
| The home with its cards, the wizard, the top bar | the old look only: `BOOSTHUB_OLD_MENU=1`, or the plugin "Menu" off |

## Numbers

Measured with the same career in a separate copy of the hub, window 1584 x 861, screen at 240 Hz. *Slow PC*: held to four
threads and the built-in graphics. "Before" is the old window at 983e15d. A page counts as open when no picture comes late
any more (over 24 ms).

| | Before, normal PC | Now, normal PC | Before, slow PC | Now, slow PC |
|---|---|---|---|---|
| Start until the career's home stands | 3.8 s | 3.2 to 4.1 s | 2.9 s | 3.0 to 3.1 s |
| A press until it shows (middle, worst) | 4, 13 ms | 8, 9 ms | 6, 7 ms | 9, 13 ms |
| Page opened again, middle of 9 | 16 ms | 26 ms | 16 ms | 49 ms |
| Tournaments | 16 ms | 26 ms (318 before the fix) | 16 ms | 36 ms |
| Season | 43 ms | 142 ms | 29 ms | 143 ms |
| Leaderboard | 79 ms | 75 ms | 44 ms | 104 ms |
| At rest, share of one core | 6.6 % | 6.6 % (47 % before the fix) | 1.5 % | 11 to 14 %, falling once it rests after 8 s |
| Minimised, share of one core | 0.9 % | 0.5 % | 0.4 % | 0.9 % |
| Memory (private, all processes) | 772 MB | 780 to 930 MB | 665 MB | 940 to 1080 MB |

Not reached: on the slow PC the biggest pages (Season, Leaderboard, Wiki) take about a tenth of a second longer than in the
old window. They are bigger pages: about a thousand elements against a few hundred.

What was found and done:

| Found | Done |
|---|---|
| The shine on a button is drawn as often as the screen can: 240 times a second. | It rests when nobody touched anything for 8 s, and always on a weak PC. |
| Tournaments fetched the whole career (3 MB) whenever it was opened. | Only after something changed. Also in Rocket League. |
| All 51 events of the season were laid out, 8 are in sight. | The others wait until they come up. |
| Electron leaves a window out of its lists when its class has another name. | The class is called as Electron expects it. |
| The 3D car would have been drawn all the time. | It is drawn when it changes. |

## Decisions taken

- **One class in two shapes.** `core/boot/ingame.js` stays the host in the game. `core/boot/menu-window.js` is the host for
  the window. Both swap the base game's `BrowserWindow` and offer the same calls; the plugin does not care which it has.
- **The page keeps its 1080 layout.** The zoom follows the height of the window as in the game; under 4:3 it follows the width.
- **No new pictures.** The arena is `assets/ranked/postmatch/arena.jpg`, which BoostHub already ships.
- **The BakkesMod plugin is not touched.**
- **Switching restarts the hub** (the window is made in another way), then opens the same career on the same page.

## Seen in Rocket League on 2026-12-27, 19:57 to 20:19

The check was stopped before its end: Rocket League was needed. The career ran in the window, Rocket League beside it.

**Worked**

- The hub opened Rocket League, went on with an open one after its own restart, and "Quit" left Rocket League open.
- Ranked 1v1: search, free play during the search, opponent found, match, result in the window, "Next match". Twice.
- After the final whistle Rocket League showed our end screen and the hub stayed behind it.
- "Sim the rest" from the window: score and clock came from the running match, the result was recorded.
- Rocket League crashed once at the start of a match (graphics driver, DEVICE_HUNG). The window said that no result was recorded and
  offered "Start again"; that worked. Cause unknown: a screenshot of the covered window by the test was running at that moment.
- A club offer was opened and turned down, the calendar stopped where it should, a career match (3v3, best of 3) started in
  the game that was open from 1v1.
- A connected controller was silent in the window while Rocket League was in front, also with the window in sight beside it.

**Found**

- Windows can refuse the front while Chromium still says the page has it: the controller would have worked the menu while
  somebody drives. The window now waits for proof (`asked`, `sure` in `core/boot/menu-window.js`, `__rlcDoubt` in
  `own-window.js`). Seen since: silent behind the game. Not seen: the state of doubt itself, and that the controller comes back when the
  window is really in front.
- Open: during a career match the window still shows the match preview with "Play match". Not known yet whether the old window
  does the same.

**Not seen in Rocket League**

- The end of a career series and its next game, "Set result".
- Changing the place with a career open, "Edit in game", the live look on the car.
- Career together with two hubs, "Switch" from a friend's party.
- New career, saves, World editor and a played Kick Off match (its setup pages opened).
- The six attributes on a player's profile, Challenger Cups, mutators.

**Tests**: the main suite and the save tests ran without a failure on 5247baf7. Since then beta.30 was merged in (ffcba75b) and
the controller guard was written: only `test/menu-places.test.js` ran on that. The long co-op files did not run at all.

## 2026-12-28: on today's state, and two designs

Brought onto beta.30 plus the work after it, as one commit. The menu drawn for Rocket League is the same to the pixel as before
on 38 of 40 pages; the other two differ by the texts of the place (Settings, game menu).

The menu has two designs now, "Standard" and "Broadcast" (made by slipz), in both places. How they are loaded:
core/kernel/designs.js, how a page is written for both: core/plugins/ingame/PAGES.md, the switch: core/plugins/ingame/design.js.

Seen since, with the real engine in a browser, in the window's look and drawn for Rocket League, in both designs: the main menu,
load, new career up to its last step, Kick Off up to the preview, the clubhouse, backups, My world, World plus, the browser, and
every page of a player, a manager, a Road to Pro and an RLCS History career. While a match runs the menu shows "match running".
