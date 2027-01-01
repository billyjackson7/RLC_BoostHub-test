# Boost Pass (boost-pass)

A pass for every season of a career: 40 levels, 12 for everybody, 28 more for career money. Never real money.

| File | What it does |
| --- | --- |
| `model.js` | the levels, XP, missions, the price: numbers only, no game |
| `main.js` | the career's pass, what brings XP, claiming, buying, the end of a season |
| `decals.js` | our own decals: which the player has, their numbers, a car's maps and pictures on this PC |
| `car-maps.js` | five maps shared by all designs, made from the shape of any car Rocket League's files give away |
| `art/` | 200 designs in ten themes: `lib.js` what they share, `themes/` one file each |
| `show.js` | draws them: small pictures, the turning car, the picture a preset wears |
| `crates.js` | the twenty drops: BoostHub's usual box, with a theme's sign, colour and edge |
| `ui.js` | the page, in the classic hub, in Standard and in Broadcast |

## The rules

- **A season is about 39,600 XP** to level 40. Somebody who plays two series and a few ranked matches a week gets there
  around week 37; somebody who plays now and then gets to about level 23, half of it with the free levels.
- **The price** is two weeks of a starting pro's wage, or of one's own, at most eight times the start. The money on the
  levels is a share of it, 125 % in all.
- **Simulated series** bring 30 % and no missions. After eight ranked matches on a career day the rest counts a third.
- **Everything else that is really played** counts too, by the same rule as the drops (`../drops/played.js`): a cup's series,
  6Mans, a try-out, a showmatch and a scrim like two ranked matches and as a series for the missions, a festival, a creator's
  video and an extra mode like one, a ranked tournament game by game. All of it shares ranked's limit of eight a day.
- **Our decals** belong to the player in every career; Rocket League's items go to the career's inventory. Where every item
  is theirs already, a drop is career money and the items are remembered for the day an own inventory is switched on.
- **Every theme has two drops**: `static` with its ten still decals, `animated` with its ten moving ones, nothing else, nothing
  twice; whoever has them all gets career money. Level 25 is the still one (free), level 40 the animated one. The drops of
  earlier seasons stay to be had: one of them on every fifth bonus level, in turn.
- **The theme** goes on by one with each pass of a career, so the tenth season has the tenth theme.

## A new design

A design is a function `vec3 design(vec2 uv, float t, float a)` (or a few lines around what `lib.js` has) that works as GLSL
in the window and as HLSL in Rocket League. No matrices, no `mod`, no `vec3(one number)`, names of its own begin with `d`
and a capital; `t` runs from 0 to 1 and both ends must look the same; nothing flashes more than three times a second. It
must not cost more than 1 ms on a small graphics chip. Look at it on several cars: `scripts/pass-decals/`.
Changed the look of one that is out? Raise `EDITION` in `art/index.js`, then every PC draws it again.

What each of the 64 small pictures is: `art/atlas.md`.
