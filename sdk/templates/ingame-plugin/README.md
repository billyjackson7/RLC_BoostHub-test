# My Plugin

A BoostHub plugin that lives inside Rocket League: a panel in the match, a page of its own in the menu there, a
section on the stats page. What it does, in one or two sentences.

## Install

1. Download the release ZIP.
2. BoostHub → **Settings → Plugins → Install from a ZIP**, pick the file.
3. Restart the hub.

(By hand: unpack it, put the folder `my-plugin` into `Documents\RL Career Core\plugins`, restart.)

## What it adds

- **In the match:** your team's goals, saves and demos, at the spot you choose (settings).
- **In the menu:** Stats → My Plugin.

## Data

Its numbers are saved inside each career save (`state.rlcCore.plugins["my-plugin"]`). Turning the plugin off leaves the
save loadable by the normal game. It does not talk to the internet.

## Licence

MIT (or the licence you choose). Built from the BoostHub SDK template (MIT).
