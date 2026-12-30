# In the match: `ctx.rl`

In your **main** part, `ctx.rl` reaches Rocket League itself while the player plays: panels of your own on the screen,
short notices, and the moments of the match as they happen. BoostHub's plugin for BakkesMod does the drawing; you write
no C++ and touch no BakkesMod file.

It works in free play, training and the hub's matches, **never in any other online match**.

```js
ctx.rl.on("goal", (m) => {
  if (m.my) ctx.rl.notice({ title: { de: "Tor!", en: "Goal!" }, text: m.player, color: "#ff7054" });
});
```

## Panels

```js
ctx.rl.panel("boost", {
  title: { de: "Dein Tag", en: "Your day" }, color: "#ff7054",
  position: "middle-right",                 // one of eight spots; x, y move it from there, in percent of the screen
  lines: [
    { text: { de: "Tore", en: "Goals" }, value: 3 },
    { text: "Form", value: "7.4", color: "#4fe0b0", bar: 0.74 },
    "Just a line",
  ],
});
ctx.rl.panel("boost", null);                // away
```

| Field | |
| --- | --- |
| `position` | `top-left` `top-center` `top-right` `middle-left` `middle-right` `bottom-left` `bottom-center` `bottom-right`; default `top-right` |
| `x`, `y` | moved from there, -50 to 50 percent. Two panels at one spot stack; one that was moved stands alone |
| `size` | `small` `medium` `large` |
| `where` | `all` (free play, training, matches) or `matches` |
| `box` | `false`: no dark box behind it |
| `lines` | at most 12: `{ text, value, color, size, bar }`, or only a text |
| `seconds` | gone by itself after this long |

Call it as often as you like with the same id: it changes the panel, and only a real change is sent (at most about
seven times a second). A plugin has at most **4 panels** and 3 notices. Leave the middle of the screen free, and **let the
player turn a panel off and choose its spot** in your settings. The match has a scoreboard at the top centre, the boost at
the bottom right and the chat at the top left already.

`ctx.rl.notice({ title, text, color, position, seconds })` is a word that goes by itself: 4 seconds, top centre.

## Moments

`ctx.rl.on(name, fn)` returns a function that stops it.

| Name | Comes with | When |
| --- | --- | --- |
| `kickoff` | | the match's first kickoff |
| `goal` | `my`, `player`, `assister`, `left`, `ot`, `score` | every goal; `my`: your player's team |
| `save`, `epic-save` | `my`, `player` | |
| `demo` | `my`, `player` | `player` is the attacker |
| `clock` | `left` | 60 and 30 seconds are left |
| `overtime` | | |
| `end` | `ot`, `score` | the match is over |
| `aerial`, `air-dribble`, `flip-reset`, `post` | `practice` | your player's car, in the hub's matches and in free play (`practice`) |
| `big-shot` | `kph`, `practice` | your player hit the ball harder than 100 km/h |
| `demoed`, `round` | | your player was blown up; the ball is in play again after a goal |
| `*` | `type` and the above | every moment of the match, without the player's own moves (`aerial` to `round`) |
| `report` | `score`, `players` (score, goals, assists, saves, shots), `goals`, `heat` | the numbers at the end of a match |

`score` is `[yours, theirs]`. The moments come from the hub's own matches (offline). The career is locked while a match
runs: count what you hear, and write it into the save at `end` or at `game:match-finished`.

## Is it there?

`ctx.rl.running` (Rocket League runs with our plugin), `ctx.rl.ready` (it can show panels), `ctx.rl.where` (`"menu"`,
`"freeplay"`, `"training"`, `"offline-match"`, `"online"`, `"replay"`, `""`). You need none of them to call `panel`:
without a game nothing happens, and the panel shows as soon as there is one.

## Testing

```js
const main = loadMain(DIR);
main.rl.moment("goal", { my: true, player: "You" });
assert.equal(main.rl.panels().boost.lines[0].value, "1");
```
