# Before you build something new

BoostHub is big. Something new nearly always forgets something old: ranked tournaments came without the forfeit, a career
match with friends too, and nobody noticed until a player wrote. So go through this list before you start, and again before
you say it is finished. What does not apply is a decision: write down why, in the table or in the changelog.

`test/checklist.test.js` reads this file. A plugin that starts a match and is not in the table below makes the tests fail.

## Everything new

- **All three menus:** the hub's own pages (classic), the menu in its own window, the menu in Rocket League. With mouse and controller.
- **Every career:** player, manager, Road to Pro, RLCS History, and Kick Off, which has no career.
- **With friends:** the host, the guest, a guest who lives in the host's career, a friend with an older version.
- **Running careers:** an old save without the new data, a season change, the user's player without a club.
- **Every page fits:** nothing scrolls that need not, no row is cut, no text ends in "...". `node scripts/menu-check.js` says so.
- **A switch in the settings,** found by the search, and what is left behind when it is switched off.
- **Languages:** German and English in the code, French, Polish, Portuguese and Russian in the packs.
- **Slow PCs:** nothing that runs all the time without need.
- **What was there before:** compare the settings, actions and pages with the last release. Nothing goes away without the owner's yes.
- **The papers:** changelog, FEATURES.md, the plugin's version, what was really tested and what was not.

## A new kind of match

Each of these is a system that has to know the new match. The file is where it decides.

| System | Ask yourself | Where |
|---|---|---|
| Forfeit | May the opponents give up? May the user? Does it count when the game recorded no result? | `career-settings/forfeits.js`, `ranked/main.js` |
| Match length | Which of the three length settings is it? | `career-settings/main.js` `kindOf` |
| Scoreboard | Names, colours, competition, round, series, and which design | `car-presets/board.js`, `bm.js` |
| Names in the game | Clan tags, bots' names, opponents who are not in the career | `clan-tag`, `league:playerById` |
| Titles and ranks | Over the cars and on the scoreboard | `titles/main.js` `carrier` |
| Bots | How strong, and from what: the MMR or the career's rating | `bot-tuning/main.js` `isRankedLike` |
| Quick chat | Do the bots write, does the user's box show | `ranked/quick-chat.js` `matchToken` |
| Result | Statistics, form and records stay out of the career when it is no official match | `career-sync` `keepStatsOut` |
| Boost Pass, drops and decals | Does it count for them. A match that is no fixture of the career says so itself: `match:played` | `drops/played.js`, `free-decals/main.js` `counts` |
| Casters, crowd, walkout | What they call it, whether there is a crowd | `commentator`, `crowd/rules.js`, `walkout/rules.js` |
| Stream and creator | What the stream, the clips and the posts call it | `creator-hub`, `creator-career`, `clips` |
| Mutators | May they be switched on here | `mutators/rules.js` `kindOf` |
| After the match | Next match, back to the hub, the result screen, the report | `keep-rl-open`, `match-report`, `ingame/ui/result.js` |
| Broken off | Rocket League closed, match left: nothing stays in the save, it can be started again | the plugin itself |
| With friends | It goes another way (`startMatch` in `coop`): **no fixture, so nothing above comes by itself** | `coop/main.js`, `coop/career-play.js` |

## Every kind of match there is

"Forfeit": both = the opponents and the user, bots = only the opponents, user = only the user.

| Match | Started in | Mark | Forfeit | Length | Quick chat |
|---|---|---|---|---|---|
| Career, cups, EWC, World Cup | the game | `rlcEvent` | both | career, tournaments | yes |
| The same with friends | `coop` | | bots | career, tournaments | no |
| Kick Off | the game | | both | its own | yes |
| Ranked, boosting, extra modes | `ranked` | `rlcRanked` | both, extra modes: user | ranked | yes |
| Ranked with friends | `ranked` | | bots | ranked | the host |
| Scrim from ranked | `ranked` | `rlcRanked` | both | ranked | yes |
| Ranked tournament | `ranked-tournaments` | `rlcTourney` | both, Heatseeker: user | ranked | yes |
| Ranked tournament with friends | `ranked-tournaments` | | bots, Heatseeker: none | ranked | the host |
| Showmatch | `rivals` | `rlcShow` | both | its own | yes |
| Creator's video | `creator-challenges` | `rlcChallenge` | user (the tasks need the whole match) | ranked | yes |
| Creator festival | `legacy-pro-arc` | `rlcFestival` | both, Heatseeker: user | ranked | yes |
| Scrim against a club | `pro-circuit-ops` | `rlcOpsScrim` | both | career | yes |
| 6Mans | `road-to-pro` | `rlcSixMans` | both | ranked | yes |
| Cup in Road to Pro | `road-to-pro` | `rlcRoadCup` | both | tournaments | yes |
| Try-out | `road-to-pro` | `rlcTrial` | both | career | yes |
| A friend's own match on their PC | `road-to-pro`, `ranked` | | bots | tournaments, ranked | the host |
| Private match with friends | `coop` (`private.js`) | | none: it is for fun | its own | no |
| Team training on the pitch | `together` | | none: it is training | 3 minutes | no |
