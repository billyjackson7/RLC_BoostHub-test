# The other clubs' transfer market (issues 147 and 148)

Plugin `core/plugins/transfer-market`. What was measured, what was changed, and why. Written 2026-12-28.

## What is known of the real scene

From the RLCS seasons BoostHub ships (Liquipedia, `core/plugins/historical/data`), counted with
`node scripts/roster-changes.js`. Clubs that played an Open's main event or higher, last line-up of a season against
the first one of the next:

| Summer | The same three | Starters kept | Name gone from the main events |
|---|---|---|---|
| Season X to 2021/22 | 29 % | 54 % | 49 % |
| 2021/22 to 2022/23 | 25 % | 53 % | 56 % |
| 2022/23 to 2024 | 5 % | 44 % | 55 % |
| 2024 to 2025 | 24 % | 47 % | 67 % |
| 2025 to 2026 | 13 % | 44 % | 68 % |

(The step to 2027 is left out: that season has only just begun in the records.)

- During a season, from one split to the next, 39 to 55 % of all these clubs and 55 to 70 % of the ones that went to a
  Major kept their three (2026: 76 %, one split).
- Between 1 and 10 % of the players who play two seasons in a row change region. Small regions send players up (Sub-Saharan
  Africa and South America to Europe and North America), and Europe's second row fills places in Sub-Saharan Africa,
  Asia-Pacific and North America. Starters of the best clubs do not go to smaller regions.
- Of the 24 clubs of the 2022 World Championship three kept the same line-up through 2022/23
  ([Fragster](https://www.fragster.com/rocket-league-eu-na-transfers-overview/)).
- About ten known teams changed players in the window between the two splits of 2026
  ([BLAST](https://rocketleague.blast.tv/news/a-summary-of-the-rlcs-2026-trade-window)).
- Two of three starters have to live in the club's region
  ([BLAST on RLCS 2026](https://rocketleague.blast.tv/news/top-10-roster-moves-rlcs-2026)); the base game has this rule.
- Money: nothing reliable is public about fees and balances. The one thing the game itself says is that a club keeps a
  fifth of its prize money and shares the rest with the squad; it does so for the user of a player career only.

## Who decides in the game

Read in the base game's engine (0.2.0-beta.38, `engine/league.js`):

| Function | What it does | What follows from it |
|---|---|---|
| `maybeAiTransfer` | on 18 % of the days of an open window one club of the whole world buys a better player | about 25 moves a year, whether the world has 112 clubs or 298 |
| `resolveTransferRequests` | at most five moves a window of players who want to leave; if no club fits, any club anywhere | the way to smaller regions |
| `bestFreeAgent` (new season, `maybeAiRestock`) | the best free agent of the world for whichever club asks first | the other, bigger way: players rated 80 and more for a club in South America |
| `startNextSeason` | 95 % of the starters get a new contract; budgets get an allocation and sponsors | teams stay as they are for years |
| `finishEvent` | a club gets all of its prize money | together with the allocation: money only ever comes in |
| `processWages` | takes from the balance only what is above the wage budget, which follows the wages every summer | wages cost next to nothing |

BoostHub's own plugins move nobody else's players: `world-plus` makes the world and draws qualifiers, `club-offers` and
`agent-offers` are about the user's own job, `club-business` about the user's own club, `squad-voice` and `crew` about
single players. No club ever ends or begins by itself; the editor can do both by hand.
