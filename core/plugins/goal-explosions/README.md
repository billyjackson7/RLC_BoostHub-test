# BoostHub goal explosions (goal-explosions)

Goal explosions that only exist with BoostHub. Our BakkesMod plugin draws them (`bakkesmod/src/goalfx*.cpp`); this plugin says
who has one and whether it is on.

| File | What it does |
| --- | --- |
| `rules.js` | the days of the gift, what the file may say: no game, no files |
| `main.js` | what the player has (`owned.json`, of this PC and not of a career), the gift, the command `goal-fx` to Rocket League |
| `ui.js` | the page in the garage, the message, `RLC.goalExplosions` for both garages and for what a ranked season gives (plugin season-rewards) |
| `art/` | a short film and a picture of it, recorded in Rocket League |

- **The gift:** whoever opens BoostHub from January 1 to 3, 2027 (the PC's own clock) has "BoostHub" for good. A hub that stays
  open over midnight gives it by itself. Whoever updates later gets it when a save on the PC was written on these days.
- **It is off until the player puts it on.** Choosing one of Rocket League's goal explosions in the garage takes it off.
- **Looked at in Rocket League** it goes off in the goal behind the menu, without a press: the page says
  `RLC.goalExplosions.look(id, screen)`, the garage's beat (`ingame/ui/p-garage.js`) passes it on every few seconds
  (`goal-fx { look }`), the plugin draws it under the menu, round after round, until another one or nothing is looked at
  (`bakkesmod/src/goalfx_look.h`). The camera's place is `goal-explosions.goal`. Nothing in the arena moves for it. In the
  other menus it is a film.
- **Codes and drops** can give one: `ctx.services.get("goal-explosions").give("boosthub", "code")`.
