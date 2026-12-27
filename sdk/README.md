# BoostHub Plugin SDK

Build your own features for BoostHub: new sections in the top bar, tabs with sub-tabs and sub-pages, cards on the
career home, dialogs, settings, game logic that hooks into RL Career Hub, and data that lives in the career save. And
inside Rocket League: pages, entries and sections in the menu there, and panels of your own in the match.
Plugins run on the same API the built-in features use, and they look like the rest of the game when they use the
UI kit.

Everything in this `sdk/` folder is **MIT** ([LICENSE](LICENSE)): copy the templates, examples and typings into
your own plugin freely. Your plugin is yours and you choose its licence. (BoostHub itself is under the
[BoostHub License](../LICENSE): you may build plugins on it, but not copy its code from outside `sdk/`.)

## Where you can build in

| Place | How | Read |
| --- | --- | --- |
| **Hub window** | sections, tabs, home cards, dialogs, header, side panel, quick navigation | [window-api.md](docs/window-api.md) |
| ... on pages of others | `ctx.ui.extendTab`: a block above or below; `replaces`: a tab instead of one | [window-api.md](docs/window-api.md#a-block-on-somebody-elses-page) |
| **Menu inside Rocket League** | `ctx.ingame`: pages, sections on built-in pages, menu entries, whole menus, camera places | [ingame.md](docs/ingame.md) |
| **In the match** | `ctx.rl`: panels, notices, goals and saves as they happen | [rocket-league.md](docs/rocket-league.md) |
| **Game logic** | events, hooks on every function of the engine, the career as one system | [main-api.md](docs/main-api.md), [career.md](docs/career.md) |
| **Other plugins** | `ctx.plugins`: share functions; services: one owner per job | [main-api.md](docs/main-api.md#other-plugins) |
| **Languages** | packs, in plugin.json | [manifest.md](docs/manifest.md#language-packs) |

## Start in five minutes

```
node scripts/new-plugin.js my-plugin --template section --name "My Plugin" --author you
node scripts/check-plugin.js my-plugin
node scripts/pack-plugin.js my-plugin
```

(`--template ingame` for a plugin that lives inside Rocket League.) The last one makes the ZIP: **Settings → Plugins →
Install from a ZIP**, restart, done. While you develop, copy the new `my-plugin` folder into `Documents\RL Career Core\plugins`, restart the game, and find your section
in the top bar (with a career loaded). Change, restart, repeat. The full walk-through is in
[Getting started](docs/getting-started.md).

No Node.js? Copy [templates/basic-plugin](templates/basic-plugin) by hand and replace `my-plugin` with your id.

## What is in here

| | |
| --- | --- |
| [docs/getting-started.md](docs/getting-started.md) | folder layout, main vs window part, lifecycle, the first plugin step by step |
| [docs/manifest.md](docs/manifest.md) | `plugin.json`: every field, settings, versions, dependencies, language packs |
| [docs/main-api.md](docs/main-api.md) | `ctx` in the main process: events, hooks (with the game functions), data, services, actions |
| [docs/career.md](docs/career.md) | `ctx.career`: one career for every feature (money, mail, condition, relations, memory, modifiers) |
| [docs/window-api.md](docs/window-api.md) | `ctx` in the game window: sections, tabs, home cards, overlays, notifications, input |
| [docs/ingame.md](docs/ingame.md) | `ctx.ingame`: the menu inside Rocket League, with its building blocks |
| [docs/rocket-league.md](docs/rocket-league.md) | `ctx.rl`: panels, notices and moments in the match |
| [docs/ui-kit.md](docs/ui-kit.md) | `ctx.ui.kit`: cards, rows, stats, pills, sub-tabs, sub-pages, form controls |
| [docs/ui-patterns.md](docs/ui-patterns.md) | ready recipes: a section, a tab with sub-pages, a home card, a dialog, a form |
| [docs/design.md](docs/design.md) | the look: tokens, spacing, type, gold accent, controller, performance mode, texts |
| [docs/quality.md](docs/quality.md) | performance, error handling, save data rules, dos and don'ts |
| [docs/testing.md](docs/testing.md) | `node --test` with the fake contexts in [testing/](testing) |
| [docs/publishing.md](docs/publishing.md) | versions and compatibility, ZIP layout, installing, sharing |
| [types/boosthub.d.ts](types/boosthub.d.ts) | TypeScript typings for `plugin.json` and both contexts (autocompletion with `// @ts-check`) |
| [templates/basic-plugin](templates/basic-plugin) | one tab in an existing section, a setting, a counter in the save |
| [templates/section-plugin](templates/section-plugin) | a section of its own: two tabs, sub-tabs, sub-pages, a home card, settings, de/en |
| [templates/ingame-plugin](templates/ingame-plugin) | inside Rocket League: a panel in the match, a page in the menu, a part on a built-in page, an entry |
| [examples/hello-world](examples/hello-world) | the smallest useful plugin |
| [testing/](testing) | `loadMain` / `loadWindow`: run your plugin under `node --test` without the game |

Scripts in the repository: [`scripts/new-plugin.js`](../scripts/new-plugin.js) (scaffold from a template),
[`scripts/check-plugin.js`](../scripts/check-plugin.js) (check a folder before you share it) and
[`scripts/pack-plugin.js`](../scripts/pack-plugin.js) (make the ZIP players install).

## The rules that keep the system clean

1. **One plugin, one feature.** Something that should exist once (ratings, transfers, a social feed) is claimed
   with `provides`; only one plugin per capability can run.
2. **Share the career, don't copy it.** Read and write through `ctx.career` (money, mail, condition, relations,
   memory, rating modifiers), so every feature sees what yours does and effects stack the same way.
3. **Your data in your box.** Career data in `ctx.store` (inside the save, versioned), global data in `ctx.data`.
   Never write your own fields into the save or other plugins' data.
4. **Hooks, not patches.** Change game functions with `ctx.hooks`; they are undone when your plugin stops.
5. **The UI kit and the theme**, never your own colours or native dialogs. Both languages, German with "ss".
6. **Ids start with your plugin id**: tabs `my-plugin.stats`, text keys `my-plugin.title`, CSS classes `mp-...`,
   events `my-plugin:changed`.
7. **Be a good guest.** No network calls without asking the player, no BakkesMod / RCON changes, never log keys,
   never block the game, never break a save.

More in [docs/quality.md](docs/quality.md).

## Help

Questions and ideas: [GitHub Issues](https://github.com/imikwy/RLC_BoostHub/issues). Something missing from the
API that you need? Open an issue instead of reaching into BoostHub's internals: internals change without notice,
the documented API does not.
