# Staff, academy and analysis (issue 149)

poggerinho asked for the full experience of the Addon Manager's "Staff Rework" and "Youth Academy" in manager careers and
attached their makers' description (v4.0.2). This is what of it we have, what is missing and what is worth it. Sizes: S up to
half a day of a person's work, M one or two days, L more.

Two rules decide most lines. A running career keeps its staff, wages and academy as they are. And the game must not become
a list of duties: whoever ignores all of this loses nothing they have today.

## Analysis

| In the description | We have | Missing | Worth it | Size |
| --- | --- | --- | --- | --- |
| Analysis page, opened by a data analyst | monthly report and opponent report by mail (`staff/reports.js`) | the page | **yes, part a** | L |
| Club against the region's average | nothing | all of it | **yes, a** | S |
| Attack and defence of every club as a chart | nothing | all of it | **yes, a** | S |
| Top players by a number | World stats: every region, totals and per game | shot accuracy, saves per goal conceded, only one's region | **yes, a**, as the list beside each chart, no second leaderboard | S |
| Finishing, defensive contribution, rating against production | nothing | all of it | **yes, a** | M |
| Contribution share | nothing | all of it | **yes, a** | S |
| Player against the average, latest against previous matches, in wins against in losses | nothing | all of it | **yes, a**, one panel per player instead of three pages | M |
| Free choice of both axes, of the measures shown, radar or bars | nothing | | no: thirteen switches for one chart. Each chart has the two axes that say something | |
| Shots, misses and heatmap of a match | match report: the last 10 matches, only the user's heatmap | per series, with the career | **yes, a** (asked for by the owner, not in the add-on) | M |
| Talk about the last matches with a coach | nothing | all of it | **yes, part b** (the owner's wish) | M |
| Monthly club report, opponent preview | both, tiers I to III | | done | |

## Staff

| In the description | We have | Missing | Worth it | Size |
| --- | --- | --- | --- | --- |
| Eleven roles in three tiers, better ones need the HQ | twelve (theirs and a social media manager) | | done | |
| Effects of every role | all of them, other numbers | kickoff strategies trained by the assistant | no: numbers stay, or running careers change | |
| Personal values, 3 % more effect per point | only the tier | values per person | **yes, part c**, one value per person, his experience (0 to 5, 4 % each), instead of 1 to 3 values from 3 to 20 | M |
| Experience, training points | nothing | all of it | **yes, c**, but it grows by itself: "Train +1" by hand is a duty | S |
| Contracts of 1 to 5 seasons, renewals, expiry | a signing fee, no end | all of it | **yes, c**, with "Automatic" as the default | M |
| Severance | nothing | all of it | only with a contract that was signed after the update | S |
| Staff market with listings that come and go | a tier is hired, the person gets a name | candidates to choose from | **yes, c**, three candidates instead of 90 listings | M |
| Training a tier up for a flat price | a higher tier costs its signing fee | | done, another way | |
| Assistant: automatic training and filling | both | choice of strategy | no | |
| Media trainer accepts offers by himself | nothing | all of it | later: belongs to media offers, not to staff | S |
| Financial director moves budgets by himself | monthly report | all of it | no: a wrong shift is the player's money | |

## Academy

Ours works in another way and stays: levels 1 to 8, places bought one by one, intake days, weekly upkeep. It costs more to
run and grows talents faster than theirs.

| In the description | We have | Missing | Worth it | Size |
| --- | --- | --- | --- | --- |
| Levels, places, rent | yes, other numbers | suspension after three unpaid months | no: a budget below zero is felt already | |
| Six specialisations | nothing | all of them | later, on their own: five new prices and rules at once need seasons of balancing | L |
| Searches of 2, 4 or 6 months | intake days, three kinds of search | | done, another way | |
| Scout's region and eye for talent | scouts' tier | | with the values of part c | S |
| Prospects grow every week, coach helps | yes | | done | |
| Pro contract as starter or substitute | three seasons, the game's own wage | | done | |
| Loans of academy graduates | yes, three offers a week | | done | |
| Loans of first-team players | nothing | all of it | **yes, part d** | M |
| Wage split of a loan | the club pays everything | the host's share | **yes, d**, as room in the wage budget: the game never takes weekly wages from the club's money | S |
| Loans end before the season, morale back to happy | end with the season | morale | **yes, d** | S |
| Young prodigies on the ladder | yes (not in theirs) | | done | |

## What was built

- **a, b** `core/plugins/analysis`: `lib.js` counts, `talk.js` finds, `heat.js` keeps the heatmaps (ten series, about a
  kilobyte each), `main.js` and `ui.js` (the page, through `ctx.ingame`, so it is in both designs). Nothing is estimated:
  a shot that was neither a goal nor saved is "blocked or wide". One shot in Rocket League is a ball on its way into the
  goal, so shots far off are in no number; that would need a new count in our plugin inside Rocket League.
- **c** `core/plugins/staff/people.js`: experience, contracts, candidates. Members from before have no `ends` and no `exp`:
  they stay for good, at their wage, and start at today's effect.
- **d** `core/plugins/youth-academy`: `squadLoans`, `SQUAD_GAIN`, the host's share through `league:wageBill`.

What the coach may say, and from when on (talk.js): a shooter 10 points under the region's accuracy from 15 shots; 1.2 shots
a game more against us or fewer for us than the region; 7 points fewer balls saved; one player with 55 % of 15 goals; two of
three overtimes lost; somebody on the bench who is stronger today because of the other's form; five series on the bench with
a morale under 45. All over the last five series, with at least eight games.

## Left out on purpose (until 2026-12-31, see the end)

Specialisations of the academy, the financial director who moves budgets, points handed out by hand, free axes in the
charts. Reasons in the tables above.

## Balance

The real engine in Node, the same career and random numbers, before (46225107) and after. Eight staff of tier II, automatic
training, nothing bought or sold, player contracts kept. OG (rating 72, small budget), two seasons, average of the three
best players at the end:

| Run | Budget before | after | Rating before | after | Budget, everybody at experience 5 from day one | Rating |
| --- | --- | --- | --- | --- | --- | --- |
| 21 | 176,547 | 176,547 | 73.05 | 73.06 | 171,347 | 73.08 |
| 22 | 175,767 | 175,967 | 73.04 | 73.04 | 193,817 | 73.09 |
| 23 | 161,803 | 161,903 | 73.03 | 73.03 | 164,073 | 73.10 |
| 24 | 158,867 | 158,867 | 73.06 | 73.06 | 167,867 | 73.04 |

Gentle Mates (rating 91), three seasons in, two runs: budget 7.09 and 6.78 million before, 6.90 and 7.18 after; rating 98.08
and 97.58 before, 97.89 and 97.62 after. A small club's staff gains about one point of experience in two seasons, a top
club's two a season. Not measured: loans of first-team players and the coach's "Automatic" over seasons (both are only
there when the manager uses them).

## Everything else, together with Billy (2026-12-31)

The owner works with the add-ons' maker now and wants all of it in. That replaces "Left out on purpose" above. One rule stayed:
**what we already had keeps its numbers, so a running career loses nothing; what is new comes with his numbers.**

| His | Here |
| --- | --- |
| Values 3 to 20, training points | `staff/people.js`. In the save it is still `exp` (0 to 5 above the tier's lowest value), a scout's second one is `eye`. A point stays at 4 % (his: 3 %). By itself (default) or by hand (setting `autoPoints`); setting `values` switches them off |
| Regional and style specialism | `spec`; people from before get one from their name, always the same |
| Contracts, market | ours stay (seasons, automatic renewal, severance at most 12 weeks); whoever leaves is on the market for 30 days |
| Media trainer accepts or recommends | `staff/duties.js` `datesOf`: matches, RLCS events, the 1v1 and 2v2, World Cup, and the calendar every event plugin fills (`events-engine`). An event nobody has drawn yet counts as one he is needed for |
| Financial director | three policies through the game's own `setTransferBudget`; pays the academy's open bills |
| Kickoffs, who trains | assistant coach tier III |
| Youth coach | potential +1 to +3 up to 22, 15 to 50 % of the loss spared from 24 on |
| Staff reports | mails carry `rlcStaff`; Staff > Reports, and the part "Staff" of the office |
| Academy levels 9 and 10, specialisations | `youth-academy/extras.js`. No "Residence", as he suggested: places are bought here |
| Searches of 2, 4 and 6 months | next to the intake days, with his prices and chances |
| Rent, suspension | our weekly bill; unpaid for 12 weeks (his: three months) the academy stands still |
| Social media manager | its value is "Feel for trends" |
| Loans by fixtures | ours stay in weeks (he left that open) |
| Monthly rent for the headquarters | left out: it would cost running careers money they never agreed to |
| Several growth steps in one week | left out: our steps are bigger |
| Orgless careers, Swiss totals | the Addon Manager's own modes, not here |

**Seen with the real engine** (Gentle Mates, one season and the turn into the next, media "accept", budget "transfers" until March):
74 matches of the club, nobody missing because of a media job; the wages covered on all 333 days; no error.
**Not seen:** Rocket League itself, a career lived in together, legacy money, the balance of the scouting hub over several seasons.

**For whoever puts everything together:** only `tournaments/logic.js` (one field, `asked`, in `calendar`) and
`ingame/ui/p-career.js` (the office's part "Staff") are touched outside staff, academy, analysis, club business and the team
page. The language packs grew by 215 lines each. `test/lang-packs.test.js` tells when a merge lost one.
