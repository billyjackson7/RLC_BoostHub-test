# Drops (drops)

Drops for what somebody plays in Rocket League. One holds one item for the inventory. Before it is opened, the page
shows what can be in it and every chance in per cent.

Drops exist only with an inventory of your own (service `inventory`, mode "own"). Without the service, in the mode where
everything is owned, or with the switch "Drops in this career" off there is no page, no number in the menu and nothing is
counted. Drops that wait stay in the save.

## What gives a drop

| For | Drop | At most |
| --- | --- | --- |
| a weekly training goal: free play or Heatseeker | Rare | 1 a week |
| a won series | Uncommon | 2 a week |
| a tournament: 1st / 2nd / 3rd and 4th (a small one: a grade less) | Import / Very Rare / Rare | 1 a week |
| a ranked season's reward level, from Bronze to Supersonic Legend | Uncommon to Exotic | 1 a season |
| the shop, for career money | Uncommon, Rare, Very Rare | 2 a week |

Only what was played in Rocket League counts:

- A series counts when it was started there and at least half of its games were played there. Ranked matches, 6mans,
  trials and watched matches are no series here.
- A tournament counts when a series of it was played there.
- A ranked season counts when at least one of its normal ranked matches was played there. The extra modes (Rumble and so
  on) have a rank of their own and do not count for this reward.
- The club's drill, the third weekly goal, can be simulated and gives nothing.

**How many that is.** A normal week has one or two won series and one of the two goals, now and then a place in a
tournament: two or three drops. The most a week can give is four, plus the rare ranked reward. A manager has no training
goals: at most three. Days that are only simulated give none. This is reasoned from the rules, not measured with players.

Nothing expires, and a missed week costs nothing but its own drops.

## What is in one

A drop never holds less than its own grade (`CHANCES` in `model.js`, in tenths of a per cent). `odds()` makes the list
the page shows, and `draw()` uses the same list. A grade without any item is left out and the others share its part, on
the page too. Within a grade every item is equally likely. Only items of the inventory's `pool()` can come out, so decals
by code and self-made ones cannot, as long as `pool()` leaves them out.

An item somebody owns already turns into 30 % of its worth. A drop in the shop costs 25 % more than its content is worth
on average, so buying drops earns nothing. Money is career money: the player's wallet, or the club's budget for a manager.

The dice are the career's (`ctx.career.rand`), from the drop's number and grade and a seed the save keeps from its first
drop on. An old save opened again gives the same item while the pool is the same; another career gives others.

## The inventory

Used from the service `inventory`, nothing else: `mode(state)`, `owns(state, item)`, `add(state, item, { from })`,
`worth(item)`, `pool()`. An item is `{ kind: "game" | "decal", slot, id, paint? }`; those of the pool have
a `grade` too (`GRADES` in `model.js`) and may have a `name`.

A drop leaves the save only when its item is in the inventory or its money is paid. If something fails, it stays.

## The page

Garage → Drops, the same in Rocket League and in the window: your drops, the shop, the latest twenty. How many wait stands
on the entry and on "Garage" on the first screen. One press skips the opening; in performance mode (`rlc-lite`) there is
none. At the end the item is on the player's car, for three minutes at most or until the page is left; then the own car
is back.

## Events it listens to

`game:match-starting`, `game:match-finished`, `game:day-advanced`, `game:career-loaded`, `training:goal { state, goal }`,
`ranked:game { how }`, `ranked:season-over { state, level }`, `road-to-pro:cup { state, id, place, small }` and
`coop:friend-result`.

## With friends

The host's career decides matches and tournaments. The drops, the switch and the inventory are each player's own, in
their own save.

- A friend who lives in the host's career (plugin `together`) gets drops for the series they played along and won, and for
  the tournament's place if only one tournament was on that day. Matches they missed or that were simulated give nothing.
- A guest with a separate career gets nothing for the host's series and cups, Road to Pro included. Ranked with a friend
  counts for the guest's own season reward.
