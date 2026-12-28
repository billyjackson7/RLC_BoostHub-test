# Item shop & inventory

A career has everything in the garage, as always, or an inventory of its own: the setting "Items in the garage" (`mode`,
per career, default "Everything is yours"). A new career can choose it on its last step (career-setup).

## For other plugins

```js
const inv = ctx.services.has("inventory") ? ctx.services.get("inventory") : null;
inv.mode(state);                       // "all" | "own"
inv.owns(state, item);                 // always true in "all" and for a decal the player made
inv.add(state, item, { from });        // { ok, twice }; the caller saves (ctx.game.save())
inv.items(state);                      // [{ kind, slot, id, from, date }]
inv.worth(item);                       // its price in the money of the open career
inv.pool();                            // every item that can be sold or dropped: [{ kind, slot, id, name, grade }]
```

An item is `{ kind: "game", slot, id, paint? }` (slot as in the garage) or `{ kind: "decal", id }`. Who owns an item has it
in every paint. Grades: `uncommon`, `rare`, `very-rare`, `import`, `exotic`, `black-market`, from Rocket League's own
quality; limited and legacy items are sorted in by their slot.

## Prices

| | Uncommon | Rare | Very rare | Import | Exotic | Black market |
| --- | --- | --- | --- | --- | --- | --- |
| player, real economy | $50 | $120 | $300 | $900 | $2,500 | $8,000 |
| player, prospect economy (x40) | $2,000 | $4,800 | $12,000 | $36,000 | $100,000 | $320,000 |

A body costs half as much again, a goal explosion a quarter more; antennas, toppers, engine sounds and anthems 60 %, finishes
80 %. A manager pays from the club's budget, five times as much.

## How it works

- `model.js` holds everything without the game: grades, prices, the start set, the shop. The offers of a day come from
  the career's seed and the date, so nothing is stored and nothing runs by itself.
- What this Rocket League has comes from the service `car-items` (car-presets).
- The lock itself is in car-presets (`keepOwned` in model.js): every way into a preset goes through `setData`, the garage,
  codes, pros' looks and the editor inside Rocket League. What a preset wears already always stays.
- In a career together the host's choice counts (together/world.js); everybody has their own items.
