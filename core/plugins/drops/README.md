# Drops (drops)

Drops for what somebody plays in Rocket League. One holds one item for the inventory. Before it is opened, the page
shows what can be in it and every chance in per cent.

Drops exist only with an inventory of your own (service `inventory`, mode "own"). Without the service, in the mode where
everything is owned, or with the switch "Drops in this career" off there is no page, no number in the menu and nothing is
counted. Drops that wait stay in the save.

## What gives a drop

| For | Drop | At most |
| --- | --- | --- |
| a weekly training goal: free play, lessons, Heatseeker or the club's drill | Rare | 1 a week |
| a won series | Uncommon | 2 a week |
| a tournament: 1st / 2nd / 3rd and 4th (a small one: a grade less) | Import / Very Rare / Rare | 1 a week |
| a ranked season's reward level, from Bronze to Supersonic Legend | Uncommon to Exotic | 1 a season |
| the shop, for BoostPoints | Uncommon, Rare, Very Rare | 2 a week |

Only what was played in Rocket League counts:

- A series counts when it was started there and at least half of its games were played there: the career's, a cup's, a
  6Mans, a try-out, a showmatch, a scrim. A festival's match, a creator's video and a game won in a ranked tournament count
  too. Ranked matches, the extra modes, Kick Off and watched matches give none. The rule is `played.js`, and the Boost Pass
  uses the same one.
- A tournament counts when a series of it was played there.
- A ranked season counts when at least one of its normal ranked matches was played there. The extra modes (Rumble and so
  on) have a rank of their own and do not count for this reward.
- The club's drill counts when its grade was driven. A simulated drill never reaches the goal.

**How many that is.** A normal week has one or two won series and one of the goals, now and then a place in a
tournament: two or three drops. The most a week can give is four, plus the rare ranked reward. A manager has no training
goals: at most three. Days that are only simulated give none. This is reasoned from the rules, not measured with players.

Nothing expires, and a missed week costs nothing but its own drops.

## What is in one

A drop never holds less than its own grade (`CHANCES` in `model.js`, in tenths of a per cent). `odds()` makes the list
the page shows, and `draw()` uses the same list. A grade without any item is left out and the others share its part, on
the page too. Within a grade every item is equally likely. Only items of the inventory's `pool()` can come out, and
it leaves out decals by code and self-made ones.

An item somebody owns already turns into 30 % of its worth. A drop in the shop costs 25 % more than its content is worth
on average, so buying drops earns nothing. Both are in BoostPoints (inventory/points.js).

With the inventory's prices and a list with every grade in every slot evenly (made up, the real list moves it a little):

| A drop in the shop | Uncommon | Rare | Very Rare |
| --- | --- | --- | --- |
| player, real economy | $235 | $545 | $1,200 |
| in weeks of a beginner's wage ($550) | 0.4 | 1 | 2.2 |
| manager, real economy | $1,200 | $2,750 | $5,850 |
| in weeks of a wage budget ($9,100) | 0.1 | 0.3 | 0.6 |

The prospect economy has ten times that for a player and about thirty times for a club, as the inventory does. Items cannot
be sold: even who owns everything gets less than a third of a drop's price back.

The dice are the career's (`ctx.career.rand`), from the drop's number and grade and a seed the save keeps from its first
drop on. An old save opened again gives the same item while the pool is the same; another career gives others.

## The inventory

Used from the service `inventory`, nothing else: `mode(state)`, `owns(state, item)`, `add(state, item, { from })`,
`worth(item)`, `pool()`. An item is `{ kind: "game" | "decal", slot, id, paint? }`; those of the pool have
a `grade` too (`GRADES` in `model.js`) and may have a `name`.

A drop leaves the save only when its item is in the inventory or its money is paid. If something fails, it stays.

## The page

Garage → Drops, the same in Rocket League and in the window: your drops, the shop, the latest twenty. How many wait stands
on the entry and on "Garage" on the first screen. Opening is a reel like the old crates' (reel.js, `RLC.dropReel.play`; trading up in the
inventory uses it too): one press skips it; in performance mode (`rlc-lite`) there is
none. At the end the item is on the player's car, for three minutes at most or until the page is left; then the own car
is back.

## Events it listens to

`game:match-starting`, `game:match-finished`, `game:day-advanced`, `game:career-loaded`, `training:goal { state, goal, played }`,
`ranked:game { how }`, `ranked:season-over { state, level }`, `road-to-pro:cup { state, id, place, small }`,
`coop:friend-result`, `match:played` (every match with a plugin of its own says it once, see `played.js`) and
`ranked-tournament:over { state, real }`: `real` is what was really played of it, game by game, won or lost.

## With friends

The host's career decides matches and tournaments. The drops, their switch and the items are each player's own,
in their own save.

- A friend who lives in the host's career (plugin `together`) gets drops for the series they played along and won, and for
  the tournament's place if only one tournament was on that day. Matches they missed or that were simulated give nothing.
- In a career together the host chooses whether there is an inventory of one's own at all (plugin `together`).
- A guest with a separate career gets nothing for the host's series and cups, Road to Pro included. Ranked with a friend
  counts for the guest's own season reward.
