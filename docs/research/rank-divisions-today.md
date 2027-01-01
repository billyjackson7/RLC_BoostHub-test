# The ranks and divisions of today (research, 2027-01-01)

Where every rank and every division begins in Rocket League now (Season 25, since 14 December 2026). The table in the code is
`core/plugins/ranked/limits.js` (1v1, 2v2, 3v3) and `core/plugins/ranked/playlists.js` (the extra modes). The ranks of earlier years
are in [ranks-by-date.md](ranks-by-date.md). Asked for by Ripss: 1,600 in 2v2 is Grand Champion II Div II in the real game,
BoostHub said Div I up to 1,609.

**Psyonix publishes no limits.** Everything below was measured by trackers.

## Sources (all read on 1 January 2027)

| Source | What it has | Date of its numbers |
|---|---|---|
| omnistats.org/mmr-chart and its CSV | the MMR at which one gets into every division, all playlists; made from Tracker Network's distribution | 1 December 2026 |
| mmrmate.com (rocket-league-divisions) | the lowest and highest MMR seen in every division, all playlists | October 2026 |
| rlstats.net/distribution | the same as overlapping ranges, a big sample | no date on the page |
| outputlag.com/guides/rocket-league-ranks | where every rank begins, from two trackers, and where one drops out | 17 and 23 December 2026 |
| esports.gg ranking guide (read as a search excerpt only, the page refuses automated readers) | the divisions of Grand Champion in 2v2, from Tracker Network | 2026 |

2v2, Grand Champion II:

| | Div I | Div II | Div III | Div IV | Grand Champion III |
|---|---|---|---|---|---|
| omnistats | 1575 | 1601 | 1638 | 1677 | 1715 |
| mmrmate | 1575 | 1602 | 1646 | 1677 | 1715 |
| rlstats (from, to) | 1560-1599 | 1597-1638 | 1633-1677 | 1665-1715 | 1700 |
| esports.gg | 1575 | 1603 | 1647 | 1677 | 1706 |
| BoostHub until now | 1575 | 1610 | 1645 | 1680 | 1715 |
| **BoostHub now** | 1575 | **1600** | **1638** | **1677** | 1715 |

## Going up and going down

One gets into a rank at one MMR and drops out of it about 15 below: Grand Champion II begins at 1575 on the way up and is lost
at 1560. The four divisions share the whole stretch from 1560 to 1715, so each is about 38.5 wide, and whoever climbs into the
rank at 1575 is already in the middle of Division I. That is why Division I looks short in every table, and why four equal
quarters from 1575 were wrong.

BoostHub uses **the limits for the way up**, one MMR is always one rank. What is missing: in the real game somebody who falls
from 1580 to 1565 still shows Grand Champion II; in BoostHub it is Grand Champion I Div IV. For that the save would have to
remember the rank, every pro's too.

## Where the sources disagree

- **Supersonic Legend in 2v2 and 3v3**: 1860 (omnistats; 1861 and 1868 the lowest seen at mmrmate) or 1875 (outputlag; rlstats
  has Grand Champion III up to 1875). Both are right: 1875 on the way up, 1860 on the way down. BoostHub stays at **1860**:
  nobody loses a Supersonic Legend by an update, and titles, rewards and roles hang on it.
- **1v1 from Champion II on**: 1048 to 1055, 1107 to 1115, 1166 to 1175, 1226 to 1235, 1288 to 1295, Supersonic Legend 1341 to
  1355. BoostHub's own numbers (1050, 1110, 1170, 1230, 1290, 1350) lie between them and **stay**.
- 2v2 and 3v3 differ by at most 3 MMR, they share one table.

## What moved

- The divisions of every rank, in all playlists.
- The ranks up to Gold III in 2v2 and 3v3 (5 to 15 MMR higher: 175, 235, 295 ... 595) and up to Champion I in 1v1 (5 higher: 155,
  215 ... 995). All sources agree there.
- Everything from Platinum I (2v2, 3v3) and from Champion II (1v1) up: no rank moved.
