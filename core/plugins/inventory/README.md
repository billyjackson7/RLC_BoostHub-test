# Item shop & inventory

A career has everything in the garage, as always, or an inventory of its own: the setting "Items in the garage" (`mode`,
per career, default "Everything is yours"). A new career can choose it on its last step (career-setup).

## For other plugins

```js
const inv = ctx.services.has("inventory") ? ctx.services.get("inventory") : null;
inv.mode(state);                       // "all" | "own"
inv.owns(state, item);                 // always true in "all" and for a decal the player made or redeemed, and the free ones
inv.add(state, item, { from });        // { ok, twice }; the caller saves (ctx.game.save())
inv.items(state);                      // [{ kind, slot, id, from, date }]
inv.worth(item);                       // its price in BoostPoints, the same in every career
inv.points(state);                     // the BoostPoints of this career
inv.pay(state, n, note, from);         // so many more or less, false when there are not enough; the caller saves
inv.pool();                            // every item that can be sold or dropped: [{ kind, slot, id, name, grade }];
                                       // the same array until Rocket League's list changes: do not change it
```

An item is `{ kind: "game", slot, id, paint? }` (slot as in the garage) or `{ kind: "decal", id }`. Who owns an item has it
in every paint. Grades: `uncommon`, `rare`, `very-rare`, `import`, `exotic`, `black-market`, from Rocket League's own
quality; limited and legacy items are sorted in by their slot.

## BoostPoints and the market

Everything in the shop costs BoostPoints (`points.js`), 10 for a dollar of the table below, so an item costs the same in every
career. What differs is the exchange: 1,000 BP are $10 in the real economy, $100 for a prospect, $50 for a club. Money
becomes BP, never the other way round; they do not expire. The balance is shown in the shop and the collection only. In a
career together everybody has their own, in their own save, as with the money.

- **Earned** by selling on the market, by an item from a drop that was owned already (30 % of its worth) and in ranked
  tournaments (`TOURNEY`: a base for the place, and a bonus for the three best of a week).
- **Market:** every item has a slow wave of its own between 80 % and 130 % of its worth, 20 points more for what the scene
  wants. Six offers a week from players of the career. Selling pays 75 % of the day's price; what was bought has to stay seven
  days; each sale pushes its grade down by 4 % (30 % at most), one point a day comes back.
- Not for sale: the start set, and what somebody kept when they switched over.

## Prices

The worth in dollars, 10 BP each. Bought with money it is a tenth of that, as a dollar buys 100 BP:

| | Uncommon | Rare | Very rare | Import | Exotic | Black market |
| --- | --- | --- | --- | --- | --- | --- |
| player, real economy | $50 | $150 | $400 | $1,200 | $4,000 | $15,000 |
| player, prospect economy (x10) | $500 | $1,500 | $4,000 | $12,000 | $40,000 | $150,000 |
| club (manager), real economy (x5) | $250 | $750 | $2,000 | $6,000 | $20,000 | $75,000 |

A body costs half as much again, a goal explosion a quarter more; antennas, toppers, engine sounds and anthems 60 %, finishes
80 %.

What that is in weeks of a whole wage (real economy, wheels, a decal or a boost):

| | A week | Very rare | Import | Exotic | Black market |
| --- | --- | --- | --- | --- | --- |
| beginner: first contract on the Road to Pro | $550 | 0.7 | 2.2 | 7 | 27 |
| starting pro | $1,300 | 0.3 | 0.9 | 3 | 12 |
| top pro | $8,500 | - | 0.1 | 0.5 | 1.8 |
| manager: the wage budget of a club rated 75 | $9,100 | 0.2 | 0.7 | 2.2 | 8 |

Where the wages come from: the first contract is `offerFor` in road-to-pro/logic.js at level 62 (a free agent before it has
no wage, only prize money); the pros' $1,300 and $7,000 to $10,000 stand in lifestyle/model.js, and so does the factor of
the prospect economy ("roughly ten times"). A manager has no wage of their own: the money is the club's. What a club takes in
a week, or starts with, is in the game and not in this repository, so its line is measured against a wage budget as
historical/squads.js makes it, (rating - 40) x $260. That is a comparison, not an income. In the prospect economy the club's
prices take the game's own factor (`FACILITY_LEGACY_SCALE`), else 30, as the staff's wages do (staff/main.js).

## The shop

- **Limited:** five items of five kinds (body, decal, wheels, boost, goal explosion), exotic or black market, for 14 days,
  30 % off. One of them can be bought (`limited` in the save: which shelf, which item).
- **Weekly:** eight from Monday to Sunday, nothing that is only heard. The first one is what the scene wants (`style`).
- **Daily:** eight for a day. `refresh` puts eight others there for 1,000, 2,000, 4,000, then 8,000 BP each time that day.
- **Drops:** the plugin drops (`RLC.dropShop`). The cards are car-presets/cards.js (`RLC.itemCards`).

## How it works

- `model.js` holds everything without the game: grades, prices, the start set, the shop. The offers of a day come from
  the career's seed and the date, so nothing is stored and nothing runs by itself.
- What this Rocket League has comes from the service `car-items` (car-presets).
- The lock itself is in car-presets (`keepOwned` in model.js): every way into a preset goes through `setData`, the garage,
  codes, pros' looks and the editor inside Rocket League. What a preset wears already always stays.
- Decals of the player's own library (made, earned, by code, free) belong to the player, not to a career: never in the pool,
  never locked.
- An item of the shop is on the car while its page is seen (`RLC.ingame.tryOn`, ingame/ui/p-garage.js, in the clock that
  dresses the car anyway); nothing of that is saved.
- What does nothing on a standing car is set going there (`RLC.ingame`, the setting "Items in motion" of the plugin ingame):
  goal explosions go off in the goal (places shopGoal, garageGoal in ingame/scene.js), the trail drives (shopRun,
  garageRun), the boost burns, engines and anthems are heard. In the menu's own window they are a big picture instead.
- In a career together the host's choice counts (together/world.js); everybody has their own items.
