# The resets at a new ranked season

Issue 126 (jalon): "Ranks should be hard reset like in normal rl back down to 1660 in 2s and 3s if you were well above
1800 in both modes". What is known about the real game, and what the setting "At a new season" does. Written 2026-12-28.

**In short:** the soft reset stays the usual one, exactly as in v0.3.0-beta.30. The reset to 1660 is a choice, because the
number rests on one player and one unofficial guide and would change every ladder.

| "At a new season" (`ranked/seasonReset`) | 2v2 and 3v3 | 1v1 |
| --- | --- | --- |
| **Soft reset** (`soft`, the default) | above 1435 (Grand Champion I) 80 % of the distance stays | the same above 1110 |
| **Strong reset** (`strong`) | as soft, but nobody starts above about 1660 | as soft |
| **No reset** (`none`) | everybody keeps his MMR | everybody keeps his MMR |

Placement matches come again with all three. The setting is read on the day a season begins, so a change counts from the
next season on.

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

## The strong reset in numbers

The limit lies 61 % of the way through Grand Champion II, read from the rank table (`rating.resetCap`): 1660. You play ten
new placement matches from there; the other players above the limit play theirs at once.

You, 2v2, at the season's end and on the next day:

| MMR | 1200 | 1500 | 1700 | 1800 | 1900 | 2100 | 2400 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Soft | 1200 | 1487 | 1647 | 1727 | 1791 | 1884 | 2171 |
| Strong | 1200 | 1487 | 1647 | **1660** | **1660** | **1660** | **1660** |

The 2v2 ladder of a simulated world (1,000 unknown players, 700 pros, seasons of 91 days, the same seed):

| | #1 | #10 | #100 | #300 | Supersonic Legends |
| --- | --- | --- | --- | --- | --- |
| End of season 1 | 2634 | 2458 | 2240 | 2048 | 486 |
| First day of season 2, soft | 2381 | 2231 | 2004 | 1851 | 276 |
| First day of season 2, **strong** | 1831 | 1824 | 1813 | 1784 | 0 |
| Day 14, strong | 2080 | 2012 | 1926 | 1844 | 258 |
| Day 30, strong | 2270 | 2166 | 2013 | 1901 | 371 |
| End of season 2, soft | 2600 | 2415 | 2203 | 2021 | 477 |
| End of season 2, **strong** | 2556 | 2390 | 2178 | 2007 | 471 |

After the strong reset the other players are at 1660 plus what their ten placements bring (`rating.placementGain`: 0 to
170, the better the more, estimated from the Elo rule of ranked). 85 of the last season's top 100 are in the top 100 of the
first day.

## What hangs on the ladder

The strength of the bots is measured from the ladder's #5, and a place below the best 300 from the ladder's #300. With
the whole top at 1660 to 1830 both would be wrong: a Champion would meet bots as strong as a pro's. (The soft reset has a
smaller version of this, and always had; it stays as it is.)

So after a **strong** reset, and only then, the world keeps the ladder from before it (20 numbers for each of the two
playlists, `world.usual`) until it has climbed back, a season later at the latest. `world.usualOf` says what an MMR of
today is worth: the MMR the same place had before. The bots, the places and Road to Pro's scene (its teams and cups have
MMRs of their own that no season resets) go by that.

| 2v2 at the season's end | 1300 | 1500 | 1650 |
| --- | --- | --- | --- |
| Bots before the reset | 36.2 | 52.5 | 66.9 |
| Bots after a soft one | 49.4 | 67.3 | 78.5 |
| Bots after a **strong** one | 35.8 | 51.9 | 66.2 |
| Place before the reset | 31,120 | 9,566 | 3,595 |
| Place after a soft one | 9,636 | 3,224 | 1,474 |
| Place after a **strong** one | 31,120 | 9,566 | 3,595 |

Worlds with the rank system of an earlier year (RLCS History) only know the soft reset: 1660 is a number of today's
ladder. With "strong" chosen they get the soft one.

## Checked against v0.3.0-beta.30

Three careers (2v2 at 1500, 1950 and, on the compact scale, 2300) with the same seed in the released version and in this
one, with "soft", over two season changes and with games in between: ladders with places, ranks and trends, rewards,
history, bots, mails, news and Road to Pro's scene, teams, cups and 6Mans, about 415,000 values each. Not one differs;
only the field `nextTier` is new (from the ranks of earlier years). Seasons that are over are never recalculated.

Tests: `test/ranked-season-reset.test.js`.
