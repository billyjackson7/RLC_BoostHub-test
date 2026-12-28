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
its aims. Or a club of the lower part closes and an organisation builds a new team from the region's free players. 124
names in three sizes: big ones (Team Liquid, Cloud9 ...) only buy strong teams and look for the best, small ones cannot
pay them. Half of the names are esports organisations that once had a
Rocket League team, as the packs World plus ships know them, the others are made up; football clubs, brands from outside
esports and organisations that stand for one person are left out; World plus draws the crests, no logo of
anybody is used. Old matches and titles keep the old club's name (the editor's way of closing a club),
and its last season stays its own: points, region and place in the profile and the archive, with a line about who bought
it. The points seed the buyer in the new season. Nobody is bought by an organisation as big as itself or with less money.
A mail sums up every summer, because the menu has no page for the news. Clubs somebody
made or changed by hand (editor, My world, World editor) are never closed or bought.

**Never touched:** the user's club and player, co-op friends, their clubs in a career together, players the user is
negotiating with or scouting, who has just signed, legends on their one-season comeback.

**Where it stays as before:** with the setting "As before"; in RLCS History (recorded rosters); on a friend's hub in a
career together (the host's hub decides for all). On the Road to Pro moves and money are lively, but no clubs change
hands, because its scene knows them by name.

**A career that was already running** when the plugin sees it first stays as before: the setting is written down as "As
before" and one mail says what there is and where to switch it on. Careers that begin with this version are lively. Whoever
switches it on gets it from the next window on: the first one has 40 % of the usual changes, and no club changes hands
before the summer after it. Balances saved up over years go down over years.

## Measured, before and after

The real base game in Node with the plugins that touch the market, whole careers with the same seeds: the 112 clubs of
the base game over ten seasons (three seeds), World plus with 298 clubs over five (three seeds). A test manager simulates
his own matches and never buys or sells. Averages; "before" is the untouched market, "lively" the new one.

**112 clubs**

| | Seasons 1-2: before | lively | Seasons 5-6: before | lively | Seasons 9-10: before | lively |
|---|---|---|---|---|---|---|
| Moves from club to club a season | 20 | 51 | 23 | 102 | 23 | 109 |
| Clubs that buy somebody in a season | 18 % | 36 % | 18 % | 57 % | 19 % | 60 % |
| The same three a season later | 55 % | 32 % | 41 % | 21 % | 41 % | 19 % |
| Best 24 clubs: the same three | 67 % | 43 % | 59 % | 40 % | 50 % | 33 % |
| Starters kept | 83 % | 67 % | 76 % | 58 % | 76 % | 54 % |
| Balance of the middle club | 133k | 135k | 312k | 232k | 581k | 301k |
| Balance, nine of ten clubs are below | 1.03M | 1.03M | 1.81M | 1.15M | 2.38M | 1.40M |
| The richest club | 5.9M | 5.8M | 11.7M | 7.0M | 15.8M | 4.7M |
| All balances together | 46M | 46M | 94M | 64M | 141M | 63M |
| Wages a year, all clubs | 22M | 24M | 34M | 34M | 30M | 30M |
| Clubs over 600k with a line-up under 76 | 1 | 1 | 10 | 7 | 30 | 10 |
| Free agents | 1186 | 1177 | 756 | 767 | 183 | 218 |

**298 clubs (World plus)**

| | Seasons 1-2: before | lively | Seasons 4-5: before | lively |
|---|---|---|---|---|
| Moves from club to club a season | 19 | 121 | 24 | 260 |
| Clubs that buy somebody in a season | 6 % | 34 % | 8 % | 54 % |
| The same three a season later | 56 % | 30 % | 44 % | 25 % |
| Starters kept | 83 % | 66 % | 78 % | 60 % |
| Balance of the middle club | 61k | 63k | 131k | 100k |
| All balances together | 61M | 61M | 109M | 81M |
| Clubs over 600k with a line-up under 76 | 1 | 1 | 9 | 5 |

**Moves between regions, per career**

| | 112 clubs, 10 seasons: before | lively | 298 clubs, 5 seasons: before | lively |
|---|---|---|---|---|
| To smaller regions | 42, rated 75.6 on average | 38, rated 70.2 | 21, rated 69.8 | 19, rated 63.7 |
| of these rated 80 and more | 11 | 0 | 0 | 0 |
| of these rated 75 and more | 29 | 2 | 1 | 0 |
| From smaller regions to EU, NA, MENA | 17, rated 77.0 | 28, rated 78.0 | 48, rated 73.5 | 70, rated 72.6 |
| Clubs that never buy in the whole career | 12 to 17 % | 0 to 1 % | 66 to 72 % | 3 to 4 % |
| Clubs that ended and began | 0 | 27 | 0 | 40 |

**Strength of the regions** (average of a region's best eight line-ups, last seasons measured): 112 clubs, seasons 9-10,
before / lively: EU 82.9 / 81.6, NA 81.3 / 82.9, MENA 82.7 / 83.1, SAM 78.7 / 77.4, OCE 76.2 / 76.2, APAC 75.7 / 75.9,
SSA 76.3 / 75.4. 298 clubs, seasons 4-5: EU 85.7 / 86.9, NA 83.6 / 85.9, MENA 82.9 / 84.9, SAM 79.3 / 79.0, OCE 75.7 / 76.5,
APAC 74.8 / 74.0, SSA 76.1 / 75.4. No region runs away or empties; the smaller ones lose about a point at the top, because
their talents are signed.

**Safe:** at no start or end of a season was there a club with fewer than three players, with more than seven, with a
balance below zero (before: 8 and 18 clubs at a season's end in these careers), or a player on two lists. Clubs with too many imports, which World plus brings into the world, get fewer sooner. Not one
warning or error in the log, with all plugins on as well, in a manager's and a player's career.

**The user:** a manager's club never lost a player he did not sell. In a player career his club
loses about as many as before (4 and 6 against 7 and 7 in six seasons), all of them by the base game's own rules. A manager gets about a tenth fewer bids for
his players, because the others are no longer all rich (178 against 210 in three careers of ten seasons).

**"As before"** gives the same career as without the plugin, move for move and to the last dollar.

**An old career** (four seasons before, then lively): all balances 76M at the switch, then 88M, 90M and 85M, no jump.

**Time:** two seasons with 298 clubs take 30 to 31 s with and without it. The market itself costs 4 to 8 ms on a day of an
open window and nothing on others; the one day in a year on which clubs change hands about 0.15 s. That is paid for by
keeping the list of players in order (`order`): the base game walks it from the front for every lookup, and free agents
who are signed stood at its end. The plugin's own data in a save: 3 to 7 KB.

### Together with loans, analysis and event formats

Ten lively seasons (112 and 298 clubs) and six with the market as before, with every plugin on, players of the user on
loan all the time (62 and 42 loans), Majors as Swiss with places by strength, Opens with groups; looked at on every day:

- A player on loan stays on the user's squad list, on no other, out of the line-up, and came back every time. No club ever
  had fewer than three players.
- Clubs that end or are bought in the summer still count for their region when its places are worked out, and a host that
  closes sends the player on loan back the same day. Both needed a line in `event-formats` and `youth-academy`.
- Balances as measured without them: 55M for all 112 clubs after three seasons (64M as before), 73M for 298 (84M).
- A day takes 55.6 ms against 57.9 as before with 112 clubs, 95.7 against 92.9 with 298 (all plugins, a busy PC).

### What of the report is true

| mafe (issues 147, 148) | Measured |
|---|---|
| Europeans, Americans and Asians go to South America | true: in ten seasons 42 players from big to smaller regions, 11 of them rated 80 and more; nearly all as free agents |
| few imports for Europe and North America | true: fewer than half as many the other way |
| players stay for years, unlike in reality | true: 76 to 83 % of the starters stay a season, really about half |
| small clubs with over 600k, a middling roster and small wages | true: from 1 to 30 of 112 clubs in ten seasons; all balances together triple while wages stand still |
| no new organisations | true: no club ever begins or ends |

## Limits

- Looked at in a browser with the real engine (both menu designs, German and English), not in Rocket League; a career
  together was only tried with stand-ins.
- Rosters still change a little less than in reality, on purpose: a career needs faces one knows.
- Hardly any free agents are left after ten seasons (before and now): the base game retires them and makes few new players.
- Fees and balances have no real numbers to compare with.
- A new organisation starts without a history: its first Open is seeded by the points it took over, or by nothing.
