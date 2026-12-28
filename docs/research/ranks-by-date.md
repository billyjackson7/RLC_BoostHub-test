# Rocket League's ranks by date (research, 2026-12-28)

For RLCS History (issues 121 and 129): which ranks and which MMR ranked play had in the season a career is in. The table
in the code is `core/plugins/ranked/eras.js`; the names, numbers and emblems of all ranks are in
`core/plugins/ranked/ranks.js`. Web research only. **Psyonix never published MMR limits**: every limit below comes from
trackers or the community.

## Systems

| Id | Seasons | From | Ranks | Divisions |
|---|---|---|---|---|
| s1 | 1 | 2015-09-08 | Bronze, Silver, Gold I to III, Platinum (the 100 best) | none, 100 points a rank |
| s2 | 2 | 2016-02-11 | Prospect I, II, III, Elite; Challenger I, II, III, Elite; Rising Star; Shooting Star; All-Star; Superstar; Champion; Super Champion; Grand Champion | 5 |
| s3 | 3 | 2016-06-20 | the same | 5 |
| s3b | 3 | 2016-10-11 | the same at lower limits (Psyonix's recalibration in the middle of the season) | 5 |
| s4 | 4, 5 | 2017-03-22 | Bronze to Champion, I to III each, one Grand Champion | 4 |
| s6 | 6 to 9 | 2017-09-28 | the same at lower limits | 4 |
| s10 | 10 to 12 | 2019-02-19 | the same | 4 |
| s13 | 13, 14 | 2019-12-04 | the same, Grand Champion far more common | 4 |
| f1 | 1, 2 (free to play) | 2020-09-23 | today's 22, Grand Champion I to III and Supersonic Legend new | 4 |
| today | 3 (free to play) on | 2021-04-07 | today's 22 | 4 |

From 11 to 23 February 2016 Season 2 had only twelve ranks (no Shooting Star, Super Champion or Grand Champion). No career
is played in those two weeks, so the table leaves them out. No career reaches Season 1 either; the first one begins in April
2016.

All season starts are in `SEASONS` (eras.js). Sources: Psyonix's news posts through archive.org (Seasons 4, 5, 9 to 12
and 14 confirmed there), esportstales.com/rocket-league/competitive-season-end-date, senseos.gg (differs by a day or two
for Seasons 1, 2, 9 and 14), the Fandom wiki through search excerpts.

## MMR limits

| System | Playlist | Source | Quality |
|---|---|---|---|
| s1 | all | Psyonix: preseason MMR 0 to 499 seeded Bronze, 500 to 999 Silver, 1000 and up Gold | the steps I to III and Platinum are **estimates** |
| s2, s3 | all | rocketleague.tracker.network/distribution, archived 2016-07-29: lowest rating seen in Division I (Grand Champion 1422) | documented for Season 3, all playlists mixed; for Season 2 an **inference** (Psyonix: the "old thresholds" stayed until October 2016) |
| s3b | 1v1 | the same page, archived 2016-10-13 (Grand Champion 1081) | the lowest of all playlists |
| s3b | 2v2, 3v3 | the same 7 % higher (Grand Champion 1155, as rlcd.gg has it for Doubles) | **estimate**: Psyonix said the playlists differ, not by how much |
| s4 | 2v2, 3v3 | rlcd.gg, the "old" column of its Season 6 table (Grand Champion 1514) | secondary, 3v3 taken from 2v2 |
| s6 | 2v2, 3v3 | rlcd.gg, Season 6 Doubles (1196, 1296, 1396, 1515) | secondary, 3v3 taken from 2v2 |
| s10, s13 | 1v1, 2v2, 3v3 | rocketleague.tracker.network/distribution/10, 11, 13, archived May and August 2019 (Grand Champion 1223, 1501, 1501) | documented for Seasons 10 and 11, taken for 12 to 14 |
| s4, s6 | 1v1 | the table of 2019 | **estimate** |
| f1 | 2v2, 3v3 | gamersrdy.com, 2020-09-26 | community, "technically unofficial" |
| f1 | 1v1 | the table of 2019, Grand Champion II to Supersonic Legend 1290, 1350, 1410 | **estimate** |

Since Season 3 of the free game (April 2021) the limits fit today's within about 10 MMR, and no later change is known, so
from there on a career in the past uses BoostHub's own table of today.

## The MMR of the time (`map`)

The ranked world keeps everybody on one inner scale. A map says which MMR of the time stands at the same place. It is
made from the **share of players** at or above a rank: the Champion III of 2017 was as rare as the Supersonic Legend of
today is nearly, so whoever is that good gets that rank.

- Shares then: Psyonix's posts and esportstales.com (Seasons 10 to 14 and free to play), rlcd.gg (Seasons 3 to 6).
  Grand Champion in 2v2: 0.07 % (February 2016), 0.4 % (after October 2016), 0.07 % (Season 4), 0.08 % (6), 0.27 % (10),
  0.44 % (11), 0.70 % (13), 0.91 % (14). Champion I and up: 1.4 %, 0.6 %, 1.5 %, 4.8 %, 6.0 %, 6.6 %, 6.9 %.
- Shares today: Season 23 (free to play), esportstales.com.
- The very top is an **estimate**. Documented are only a few numbers: the 100 best of Season 1 around 1700 in 2v2 and
  just over 1200 in 1v1 (rlcd.gg), 1736 as the best normal Grand Champion on the tracker in July 2016, 2320 (Season 9) and
  2360 in 2v2 (Season 13, theglobalgaming.com), about 2700 today.
- Below Champion the maps are straight lines, also estimated.

## What stays as it is

- Season rewards: 10 wins a level, as today. Then it was the highest rank (Seasons 1 to 4), 20 and later 12 wins a level.
  The levels are the ones of the time: Prospect, Challenger, Star, Champion, Grand Champion; later Bronze to Grand Champion.
- 10 placement matches and the soft reset. In fact Season 3 began with a full wipe and Season 5 with no reset at all.
- The MMR is shown everywhere, as BoostHub always does. In the game only Grand Champions saw theirs; players looked it up
  on trackers.
- The emblems of the ranks that are gone are our own drawings (`scripts/old-rank-emblems.py`).

## Sources

Archived pages: `https://web.archive.org/web/<time>/<address>`.

- 20160729183955 and 20161013093236 of rocketleague.tracker.network/distribution; 20190502081205, 20190502165203 and
  20190821102341 of its /10, /11 and /13
- 20190501222259, 20190501222524, 20190501222432, 20181023233737, 20170316033702, 20170702231816, 20170907234247 and
  20200902220402 of rocketleague.com/news (Season 1 rules, Season 2 and its update, the recalibration of October 2016,
  the changes of Seasons 4, 5 and 6, free to play)
- https://www.rlcd.gg/blog/rocket-league-ranking-system/
- https://www.esportstales.com/rocket-league/competitive-season-end-date
- https://www.esportstales.com/rocket-league/seasonal-rank-distribution-and-players-percentage-by-tier
- https://gamersrdy.com/blog/2020/09/17/what-are-the-new-ranks-in-rocket-league-free-to-play/
- https://devtrackers.gg/rocket-league/ (Psyonix's distribution posts of the free game, the notes of Season 3)
- https://senseos.gg/guides/rocket-league/rocket-league-seasons/
- https://outputlag.com/guides/rocket-league-ranks/ (today's limits)
- https://ggrecon.com/guides/all-level-titles-in-rocket-league (level titles: the ones past level 75 came in 2018)
