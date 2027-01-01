# The menu: `ctx.ingame`

BoostHub has one menu in two places. With BakkesMod it runs right inside Rocket League: the player's car stands in an
arena, the menu lies over it. Without it, or when the player wants it that way, the same menu runs in a window of its
own, with a still picture of the arena behind it. Everything works with a controller, a keyboard and a mouse in both.
The menu does not show the hub's pages. It has pages of its own, made for a big picture. `ctx.ingame` is how your plugin
gets into it, with the same building blocks the built-in pages use. **You write one page, and it is in both places:**

| You want | Call |
| --- | --- |
| your page to look right there | [`page(tabId, make)`](#a-page) |
| a section, a panel or a button on a page that is there already | [`extend(pageId, make)`](#on-a-page-that-is-there) |
| your own page instead of a built-in one | [`page(pageId, make)`](#instead-of-a-built-in-page) with its id |
| an entry in the main menu, in Play, in the game menu or in any list | [`addEntry(def)`](#an-entry-in-a-menu) |
| a menu of your own | [a section with `ingame`](#a-menu-of-your-own) |
| a page over whatever is on screen | [`over(id, make)`](#a-page-over-everything) |
| to draw on any screen, the match screens too | [`decorate(screen, make)`](#on-any-screen) |
| another place for the car and the camera | [`addPlace(name, place)`](#a-place-in-the-arena) |

Start with the template: `node scripts/new-plugin.js my-plugin --template ingame`.

`make` is a function that gets the building blocks: `(ui) => ({ ... })`. It runs once, only in the menu. With the hidden old
look all these calls do nothing, so you need no `if`. (`ctx.ingame.active` tells you whether the menu is on.)

`ctx.ingame.place` is `"game"` inside Rocket League and `"window"` in the menu's own window. Ask it only when Rocket
League itself is a part of what you do: in the window it may be closed, or not even installed. Then say what is missing
instead of doing nothing. Everything else is the same in both, places in the arena too: the window shows their light and
their side of the arena.
The player can choose between two designs of the menu (Settings: "Menu design"). Your page is in both without extra work: use the
building blocks and the colour variables (`--text`, `--dim`, `--coral`, `--glass`, `--edge` ...), then it wears the colours of each.

Every call returns a function that takes its thing away again.

A plugin without a word about `ctx.ingame` still works: its tabs are listed, and the player sees the page it draws for
the hub. It just looks like a page from a desk on a TV.

## A page

First the tab, as always ([window-api.md](window-api.md#sections-and-tabs)). `ingame` says how it stands in the menu:

```js
ctx.ui.addTab({
  id: "my-plugin.main", section: "stats", title: { de: "Meins", en: "Mine" }, visible: () => !!ctx.snapshot(),
  ingame: { group: "team", sub: { de: "Eine Zeile dazu", en: "One line about it" } },   // both optional; ingame: false: not listed there
  render(el) { /* the old look */ },
});
```

Then the page for the menu:

```js
ctx.ingame.page("my-plugin.main", (ui) => ({
  title: { de: "Meins", en: "Mine" },             // left out: the tab's
  sub: (v) => "the grey line under it",
  load: () => ctx.invoke("view"),                 // anything; asked again every 6 s (every: ms) and after page.do
  parts: [{ id: "now", title: "Now" }, { id: "all", title: "All" }],   // L1/R1; left out: one page
  view: (v, part, page) => ({
    left: { title: "Matches", nodes: [ui.panel(null, ui.big([{ label: "Goals", value: v.goals }]))] },
    right: { title: "Details", nodes: [ui.panel(null, ui.kv([["Shots", v.shots], ["Saves", v.saves, "good"]]))] },
    bar: { say: ["Form: 7.4"], cta: { key: "my-plugin/go", title: "Start", icon: "play", first: true, run: () => page.do(() => ctx.invoke("go"), "Started") } },
  }),
  action: (a, page) => a === "aux" && (search(), true),
  hints: () => [["aux", { de: "Suchen", en: "Search" }]],
}));
```

| Field | |
| --- | --- |
| `view(v, part, page)` | required: what it shows now. `left` and `right` are columns `{ title, nodes }`, `full` the whole width instead, `wide: true` a wide left one, `bar` the bar at the bottom |
| `load()`, `every` | its data `v`; a promise is fine |
| `parts` | sections of the page (L1/R1): a list, or a function of `v` |
| `sig(v, part)` | what makes it draw again; default: all of `v` |
| `when()` | `false`: the page is not there now |
| `place`, `mid` | where the car stands, when the page's menu has no place of its own ([below](#a-place-in-the-arena)); `mid: true`: in the gap between two columns |
| `action(a, page)` | a button first: `"aux"` (□ / X / Space), `"aux2"` (△ / Y / Tab), `"left"`, `"right"`; `true` when you used it |
| `hints(v, part)` | what they do, at the bottom of the screen |
| `back(page)` | Back first: `true` when you used it |

`page.open(x)` shows a page inside the page: `view` finds it in `page.sub`, Back leads out. `page.go(part)` turns to a
part, `page.do(fn, okText)` runs an action, says what went wrong and loads again, `page.draw()` draws again.

A mistake in your code shows on your page and in `logs\core.log` with your id. The rest of the menu goes on.

### Building blocks

`ui` has what the built-in pages are made of. All of them take plain strings or `{ de, en }`:

| | |
| --- | --- |
| Text and numbers | `big([{ label, value, sub }])`, `kv([[label, value, "good"\|"bad"]])`, `stats([{ icon, label, value }])`, `line(text, "dim"\|"g-up"\|"g-down"\|"g-warn")`, `meter(label, 0..1, value)`, `track(0..1)`, `tag(text)` |
| Boxes | `panel(title, ...nodes)`, `inset(...nodes)`, `sec(title)`, `empty(icon, title, sub)`, `scroll(id, ...nodes)` |
| Lists | `row({ key, art, title, sub, side, run })`, `card({ key, art, title, lines, side, run })`, `tile(...)` in a `grid(columns, tiles)`, `table(cols, rows)`, `listDetail({ id, items, key, row, detail })` → `{ list, detail }` |
| Pictures | `icon(name, size)`, `crest(src, name)`, `photo(url)` |
| Buttons | `button(key, title, run, icon)`, `buttons(...)` side by side |
| Forms | `form(id, values)` is a whole view: `{ id, type: "num"\|"pick"\|"switch"\|"text"\|"color"\|"go", label, value, set, min, max, step, options, about }`. Pass the buttons on: `action: ui.formAction`. One value: `ask({ type, label, value, set })` |
| Asking and saying | `choice({ title, options })`, `toast(text, kind)` |
| The career | `facts()` (name, club, date, money, next match), `career()` |
| Basics | `h(tag, props, ...children)`, `t(text, vars)`, `L(de, en)`, `lite` |

### Rules for a page that belongs there

- **Not a copy of your hub page.** What does the player want here first? That is the left column. What explains the
  selected thing? The right one. What do they do with it? The button at the bottom. The rest is a part or one step
  deeper.
- The picture is always 1920 x 1080 (the window scales itself). The middle, about x 745 to 1247, stays free: there is the
  car. Text 18 to 22 px, never under 16.
- Text and numbers stand in a `panel` (or a row, a card): behind the page is a bright arena.
- The page never scrolls. What can get long goes into `ui.scroll(id, ...)`.
- **Everything works with a controller.** Every button needs a `key` that is unique and stays the same between draws
  (`"my-plugin/reset"`), or the selection jumps. `first: true` on the one thing that is selected when the page opens.
  Nothing that only shows on hover.
- Colours only through the variables: `--text --dim --faint --glass --glass-2 --edge --coral --cyan --green --amber`.
  Styles: `"styles"` in plugin.json, or `ctx.ingame.addStyle(css)`. Prefix your classes.
- With `ui.lite` (performance mode) nothing moves.

## On a page that is there

```js
ctx.ingame.extend("stats.me", (ui) => ({
  parts: [{ id: "speed", title: "Speed", view: (v, page) => ({ left: { nodes: [...] } }) }],   // a section of your own, L1/R1
  right: (v, part) => ui.panel("My numbers", ui.kv([["Boost", 34]])),    // below what is there on the right
  left: (v, part) => null,
  buttons: (v, part) => ui.button("my-plugin/share", "Share", share),    // beside the page's buttons
  when: () => ready,
  sig: () => count,                                                      // draw again when this changes
}));
```

`v` is what the page loaded: it is the page's own business and can change, so read it carefully. On pages that use the
whole width `left` and `right` have no room: take a part. Several plugins can extend the same page.

The pages (their ids are the hub's tabs, most of them): `hub.squad` `hub.transfers` `hub.inbox` `hub.objectives`
`hub.agency` `hub.season` `stats.me` `records.main` `awards.history` `career-history.main` `archives.main`
`region-stats.main` `career-ui.training` `staff.overview` `player-staff.staff` `youth-academy.main` `wellbeing.main`
`rivals.main` `club-offers.main` `club-business.main` `creator-hub.hub` `car-presets.editor` `road-to-pro.page` (and the
other `road-to-pro.*`) `editor.main` `bot-tuning.presets` `core.plugins` `core.system`.

`ranked.play` is built differently: use `decorate` there.

## Instead of a built-in page

`ctx.ingame.page("records.main", ...)` with the id of a page that is there puts yours in its place. While your `when()`
says `false`, and when your plugin is off, the built-in page is back. With two plugins on one page the last one wins.

## An entry in a menu

```js
ctx.ingame.addEntry({
  id: "my-plugin.open",
  menu: "root",            // "root" the main menu, "play", "system" the game menu, or a list: "career" "team" "stats" ...
  title: { de: "Meins", en: "Mine" }, sub: () => `${open} open`, icon: "star", badge: () => open,
  order: 25,               // the menu's own stand at 10, 20, 30 ...; default 100: at the end
  visible: () => !!ctx.snapshot(),
  page: "my-plugin.main",  // opens a page (a tab, or yours from over), or: run: () => { ... }
});
```

The main menu is for the few big things. Most entries belong into the list they are about. Play has four fixed ways to play:
what you put into `"play"` (also a page with `group: "play"`) stands at the end of Competitions.

## A menu of your own

A section of yours is a menu there as soon as it has a tab. `ingame` says the rest:

```js
ctx.ui.addSection({ id: "my-plugin", title: { de: "Meins", en: "Mine" }, icon: "star", order: 60,
  ingame: { sub: { de: "Eine Zeile", en: "One line" }, order: 45, place: "cups" } });
```

## A page over everything

```js
const help = ctx.ingame.over("my-plugin.help", (ui) => ({ title: "Help", view: () => ({ left: { nodes: [ui.line("...")] } }) }));
help.show();                              // from anywhere; Back returns to where it was opened
ctx.ingame.show("my-plugin.help");        // the same
```

## On any screen

For everything that is no page: the title, the menus, the match screens. `draw` runs after the screen was drawn and
gives what to add (or adds it to `el` itself). Place it with CSS, away from the menu's own things.

```js
ctx.ingame.decorate("win/fulltime", (ui) => ({
  draw: (el, screen) => ui.h("div", { class: "mp-stamp" }, ui.t({ de: "Neuer Rekord", en: "New record" })),
  sig: () => record,       // draw the screen again when this changes
}));
```

Screens: `title` `door` `load` `mode` `club` `start` (before a career), `ko/*` (Kick Off), `home/root` `home/play`
`home/system` `home/<list>`, `win/preview` (before a match), `match/running`, `win/fulltime`, `win/seriessim`,
`win/modal`, `tab/<page>` (every page), `*` (all of them).

## A place in the arena

Every menu has its spot in the arena, its view and its light. The built-in ones: `home play ranked training career team
garage cups money social stats settings page`. Yours:

```js
ctx.ingame.addPlace("my-plugin.goal", { at: [0, 3300], to: [220, -5120], elevation: 5, fov: 78, front: 165, ink: "#06281f", glow: "#4fe0b0" });
```

| | |
| --- | --- |
| `at`, `to` | where the car stands (x -3400 to 3400, y -4400 to 4400), and what the camera looks at behind it. The goals are at y -5120 and 5120, the walls at x -4096 and 4096. Look across the arena: a wall close behind the car is a grey picture |
| `elevation`, `fov`, `zoom`, `far`, `turn` | the camera: 1 to 45 degrees, 40 to 100, 0.55 to 1.9, 0.5 to 2, -180 to 180 |
| `carX`, `carY`, `front` | where the car stands in the picture (-0.8 to 0.8 from the middle), how far it is turned away |
| `ink`, `tint`, `glow` | the colour around it, how dark (0 to 0.9), the light on the picture in the menu's own window |
| `orbit`, `sway`, `ms` | degrees per second around the car, how much the picture breathes, how long the flight takes |
| `ball`, `ballX`, `ballB` | a ball (0 or 1) beside the car |

What you leave out is as on `page`. Use it with a section's `ingame.place`, a page's `place`, or `ctx.ingame.shot(name)`.

## Moving around

`open(tabId, part?)`, `show(overId)`, `home(menu?)`, `back()`: `true` when it worked. `update()`: something an entry or a
page shows has changed, look now instead of at the next beat. `ready(fn)`: `fn(ui)` once the menu is up.

## Testing

```js
const win = loadWindow(DIR, { ingame: true, snapshot, language: "en" });
const el = await win.ingame.render("my-plugin.main");          // the page, drawn by the menu's real code
win.ingame.builtin("stats.me", { title: "Stats", view: () => ({ left: { nodes: [] } }) });   // a page to extend
await win.ingame.parts("stats.me");                            // ["Overview", "Speed"]
win.ingame.entries("root");
```

More in [testing.md](testing.md).
