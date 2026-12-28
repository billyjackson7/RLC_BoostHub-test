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

## What was built

The base game's market goes on as it is; everything below comes on top of it, for every club but the user's. It hangs
into the game's own days (`main.js` lists the places) and takes its chances from the game's own generator.

**Who moves where** (`market.js`, `wouldGo`). A move to another region needs a reason: a clearly stronger club, 30 % more
wage at a club of about the same strength, or a place in the line-up for somebody who sits. To a smaller region only
those go who do not start at home and are well below its middle, one in five of them a season. Going home is always fine.
The rule holds for our moves and for the base game's three ways to other regions. The import rule stays the game's.
Bigger clubs of Europe, North America and MENA look abroad now and then, mostly in the smaller regions: for a player up
to 21 who can start, or one up to 20 with the potential for it, who comes as the fourth man.

**Rosters** (`plan`, `day`). At the start of a window every club compares its place in the region with what its line-up
said. Chance for 0, 1, 2, 3 changes:

| | Summer | Between the splits |
|---|---|---|
| did well | 75 / 22 / 3 / 0 % | 97 / 3 / 0 % |
| as expected | 50 / 40 / 10 / 0 % | 86 / 14 / 0 % |
| disappointed | 25 / 45 / 25 / 5 % | 65 / 32 / 3 % |

On every day of the window a few of these changes happen: a free agent, a buy, or a swap of two starters. A starter is
for sale when his own club wants to change, when he wants out, or when the buyer is a step up. Off-season and pre-season
are one summer with one decision (every second season has no off-season at all).

**Money** (`books.js`). As the new season's budgets are set, a club shares 60 % of what came in (without fees) with its
squad. Of what lies above one and a half times the money a club of its size begins with, it uses 30 % a summer: up to
20 % more wage for the starters, a building (three steps; 6 % more followers each), the rest as room for wages. A club
that did well makes contracts longer before they end. Fees and wages stay inside the balance.

**New organisations** (`orgs.js`, `orgs.json`, issue 148). Every summer about 3 % of the clubs change hands, at most
eight. An up-and-coming team of a small club is bought: the three go on under the new name with its money, its points and
its aims. Or a club of the lower part closes and an organisation builds a new team from the region's free players. 133
names in three sizes: big ones (Team Liquid, Cloud9 ...) only buy strong teams and look for the best, small ones cannot
pay them. The names are those of the packs World plus ships and made-up ones; World plus draws the crests, no logo of
anybody is used. Old matches and titles keep the old club's name (the editor's way of closing a club). Clubs somebody
made or changed by hand (editor, My world, World editor) are never closed or bought.

**Never touched:** the user's club and player, co-op friends, their clubs in a career together, players the user is
negotiating with or scouting, who has just signed, legends on their one-season comeback.

**Where it stays as before:** with the setting "As before"; in RLCS History (recorded rosters); on a friend's hub in a
career together (the host's hub decides for all). On the Road to Pro moves and money are lively, but no clubs change
hands, because its scene knows them by name.

**A running career** changes from the next window on; its first window has 40 % of the usual changes, and no club changes
hands before the summer after it. Balances saved up over years go down over years.
