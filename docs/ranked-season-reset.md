# The reset at a new ranked season

Issue 126 (jalon): "Ranks should be hard reset like in normal rl back down to 1660 in 2s and 3s if you were well above
1800 in both modes". What is known about the real game, what ranked did before, what it does now. Written 2026-12-28.

## What is known about Rocket League

**Official (Psyonix' patch notes, read in Steam's news feed of the game):**

| When | What the notes say |
| --- | --- |
| Season 2, 2020-12-09 ([notes](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/3879252510628157540)) | 3v3: the soft reset is less aggressive than in Season 1 |
| Season 3, 2021-04-07 ([notes](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/4117954072995460328)) | All modes: less "MMR compression" for new seasons, high tiers do not drop as much |
| Season 11, 2023-06-07 ([notes](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/5129083846335626967)) | The formula was changed against rank drift, in all playlists |
| Seasons 4 to 22, 2021 to 2026-03-11 | A soft reset "similar to previous Seasons" in all competitive playlists |
| 2024-06-14 ([post](https://steamstore-a.akamaihd.net/news/externalpost/steam_community_announcements/6890025005352989519)) | A rank can be raised during the placement matches when a player's other playlists say it is too low |

So: it is a compression, it hits the top hardest, everybody plays ten placement matches in every playlist. **Psyonix has
never published a number.** For the Seasons 24 and 25 a [guide that reads the notes](https://www.switchbladegaming.com/rocket-league/ranks-explained/)
found no sentence about a reset at all.

**The number 1660 (not official, estimated):** two sources that do not name theirs: jalon's report, who plays up there
(everybody well above 1800 in 2v2 and 3v3 is back at 1660), and a [guide of 2026-12-27](https://lfcarry.com/guides/rocket-league-ranks)
(Grand Champion III and Supersonic Legend are capped at about 1,540 to 1,660). They fit together, and 1660 is the top of
the guide's range. No leaderboard from the first days of a season could be read to check it: Reddit and the web archive
refuse automated reading. Another formula in circulation, (old + 600) / 2, has no source and contradicts both.

**Per playlist:** 2v2 and 3v3 have the number above. **For 1v1 nobody names one**, only the official "all playlists", so
1v1 keeps its rule.

## What ranked did, and does now

| | Before | Now |
| --- | --- | --- |
| 2v2, 3v3 | above 1435, 80 % of the distance stays (on the compact scale) | the same, but nobody starts above **1660** (61 % of the way through Grand Champion II, read from the rank table: `rating.resetCap`) |
| 1v1 | above 1110, 80 % stays | unchanged |
| Placement matches | ten, yours are new | unchanged; the other players above the cap play theirs at once |
| Settings | `seasonCycle`, `placements`, `seasonReset` (none) | unchanged |

You, 2v2, at the season's end and on the next day:

| MMR | 1200 | 1500 | 1700 | 1800 | 1900 | 2100 | 2400 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Before | 1200 | 1487 | 1647 | 1727 | 1791 | 1884 | 2171 |
| Now | 1200 | 1487 | 1647 | **1660** | **1660** | **1660** | **1660** |

The 2v2 ladder of a simulated world (1,000 unknown players, 700 pros, four seasons of 91 days, the same seed):

| | #1 | #10 | #100 | #300 | Supersonic Legends |
| --- | --- | --- | --- | --- | --- |
| End of season 1 | 2634 | 2458 | 2240 | 2048 | 486 |
| First day of season 2, before | 2381 | 2231 | 2004 | 1851 | 276 |
| First day of season 2, **now** | 1831 | 1824 | 1813 | 1784 | 0 |
| Day 14, now | 2080 | 2012 | 1926 | 1844 | 258 |
| Day 30, now | 2270 | 2166 | 2013 | 1901 | 371 |
| End of season 2, before | 2600 | 2415 | 2203 | 2021 | 477 |
| End of season 2, **now** | 2556 | 2390 | 2178 | 2007 | 471 |

The other players are at 1660 plus what their ten placements bring (`rating.placementGain`: 0 to 170, the better the
more, estimated from the Elo rule of ranked). 85 of the last season's top 100 are in the top 100 of the first day.

## What hangs on the ladder

The strength of the bots is measured from the ladder's #5, and a place below the best 300 from the ladder's #300. With
the whole top at 1660 to 1830 both would be wrong: a Champion would meet bots as strong as a pro's. The old reset had a
smaller version of this: the bots of a 1300 player went from 36 to 49, his place from #31,120 to #9,636, over night.

So the world keeps the ladder from before the reset (20 numbers for each of the two playlists, `world.usual`) until it has
climbed back, and `world.usualOf` says what an MMR of today is worth: the MMR the same place had before. The bots, the
places and Road to Pro's scene (its teams and cups have MMRs of their own that no season resets) go by that.

| 2v2 at the season's end | 1300 | 1500 | 1650 |
| --- | --- | --- | --- |
| Bots before the reset | 36.2 | 52.5 | 66.9 |
| Bots after it, old rule | 49.4 | 67.3 | 78.5 |
| Bots after it, **now** | 35.8 | 51.9 | 66.2 |
| Place before the reset | 31,120 | 9,566 | 3,595 |
| Place after it, **now** | 31,120 | 9,566 | 3,595 |

Worlds with the rank system of an earlier year (RLCS History) do not get the 1660, which is a number of today's ladder:
they keep the rule from before.

Old saves: nothing is recalculated. A season that is over keeps its ranks, places and rewards; the new rule begins with
the next season change. Tests: `test/ranked-season-reset.test.js`.
