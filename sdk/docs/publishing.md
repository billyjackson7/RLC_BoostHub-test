# Versions, packaging and sharing

## Versions

Your plugin's `version` follows [semantic versioning](https://semver.org): raise the **patch** for fixes
(`1.0.1`), the **minor** for new things that keep old saves working (`1.1.0`), the **major** when something
changes in a way players notice or old data needs a migration (`2.0.0`). Pre-releases: `1.1.0-beta.1`.

`core` says which BoostHub versions your plugin works with. The core refuses to start a plugin whose range does
not match, so get it right:

- Use the version you tested with as the lower end: `">=0.2.0"`. The **System** page of the menu shows the
  installed version.
- **A pre-release is lower than its release.** BoostHub `0.2.0-beta.3` does *not* satisfy `>=0.2.0`. If you test
  with a beta, write the beta: `">=0.2.0-beta.3"`.
- Add an upper end only when you know a future version breaks you (`">=0.2.0 <1.0.0"`).

What BoostHub keeps stable: everything documented in this SDK (the `ctx` APIs, the UI kit, the manifest, events,
`ctx.career`). What it does not control: RL Career Hub's own functions you hook and the career `state` shape; those
change with game updates. `game` in your manifest records which game version you tested with (a mismatch is a
warning on the Plugins page, not an error).

When your store's shape changes, raise its `version` and add a migration (see [main-api.md](main-api.md#data)).
Never rename your plugin id or setting keys.

## Packaging

```
node scripts/pack-plugin.js my-plugin
```

checks your plugin and makes `my-plugin-1.2.0.zip`, without tests, typings and editor files. By hand: a ZIP whose top
level is your plugin's folder:

```
my-plugin-1.2.0.zip
  my-plugin/
    plugin.json
    main.js
    ui.js
    style.css
    img/banner.jpg
    README.md
    LICENSE
```

- The folder name is the plugin id.
- Leave out tests, `node_modules`, `types/`, `jsconfig.json`, editor files and anything you may not share.
- No programs or scripts for Windows (`.exe`, `.bat`, `.ps1` ...): BoostHub refuses such a ZIP. The rest: at most 2000
  files, 64 MB packed.
- Plugins cannot install npm packages. If you need a small library, copy it into your folder (if its licence
  allows it, and credit it in your README).

## Installing (what your players do)

1. Download the ZIP (leave it packed).
2. BoostHub → **Settings → Plugins → Install from a ZIP**, in the hub's window or in the menu inside Rocket League. It
   shows the plugin's name, author and version and what its code uses (internet, files, other programs).
3. Restart the hub. The plugin shows on the Plugins page, marked **Community** with your name.

An update is the same: the new version replaces the old one, career data stays in the saves. **Remove** on the Plugins page
puts the folder into the recycle bin; saves keep your data box, which the game ignores.

By hand: unpack the ZIP and put the `my-plugin` folder into `Documents\RL Career Core\plugins` (BoostHub menu → **Plugins** →
*Open plugin folder*), then restart. The result must be `...\plugins\my-plugin\plugin.json`, not
`...\plugins\my-plugin\my-plugin\plugin.json`.

Put these steps in your README.

## Sharing

- Host it where people can find updates and report bugs (a GitHub repository with releases works well) and put
  that address into `homepage`.
- Say clearly what your plugin changes in the game (balance, ratings, money) and whether it talks to the internet.
- Pick a licence for your plugin (MIT is common) and put it into `license` and a `LICENSE` file. The SDK files you
  copied (templates, typings) are MIT; BoostHub's own code outside `sdk/` is not yours to copy
  ([BoostHub License](../../LICENSE)).
- Do not call your plugin official, and do not use BoostHub's, RL Career Hub's or Rocket League's logos.
- Players see a warning for community plugins: they run with full access to the game, the saves and the PC. Earn
  that trust: keep the code readable, do not minify it, and answer questions about what it does.

Want your plugin to become a built-in one? Open an issue on
[GitHub](https://github.com/imikwy/RLC_BoostHub/issues) first; built-in plugins are part of BoostHub and fall under
its licence (see CONTRIBUTING.md).
