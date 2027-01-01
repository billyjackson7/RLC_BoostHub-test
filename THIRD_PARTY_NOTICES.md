# Third-party notices

BoostHub is under the [BoostHub License](LICENSE), the `sdk/` folder under [MIT](sdk/LICENSE). The parts below
are not BoostHub's own and keep their own licences.

## In the release

### Dear ImGui (in `RLCareerCore.dll`)

BoostHub's BakkesMod plugin (`core/plugins/car-presets/bakkesmod/RLCareerCore.dll`) is built with Dear ImGui,
compiled into the DLL. ImGui is taken from the `imgui_bm.zip` that comes with the BakkesMod SDK and unpacked into
`bakkesmod/third_party/` at build time; it is not part of this repository.

```
The MIT License (MIT)

Copyright (c) 2014-2020 Omar Cornut

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation
the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of
the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
IN THE SOFTWARE.
```

The SDK ships ImGui 1.75. ImGui includes parts of the stb libraries by Sean Barrett (`imstb_truetype.h`, `imstb_rectpack.h`, `imstb_textedit.h`), which are public domain or MIT, at the user's choice. If the SDK updates ImGui, check the year line against its `LICENSE.txt`.

### Staff Rework and Youth Academy by Billy (rules, numbers and a list)

The add-ons "Staff Rework" and "Youth Academy" 4.0.2 for the Addon Manager
(https://github.com/billyjackson7/youth-academy-staff-rework, MIT by their `addon.json`), built in together with their
maker. poggerinho had the idea and brought the description first (issue 149). The code is written for BoostHub; from the
add-ons come:

- `core/plugins/staff` (`people.js`, `duties.js`): values, training points, experience bars, specialities, contracts, and the
  rules for media offers, the budget, training places and kickoffs.
- `core/plugins/youth-academy` (`extras.js`, `countries.js`): long searches with their prices and chances, the estimates,
  the specialisations with their prices, the academy that stands still, and the list of 204 countries by region.
- `core/plugins/analysis`: which comparisons the page makes, the part in the goals and saves per goal against.

```
MIT License

Copyright (c) 2026 Billy (billyjackson7)

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy,
modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE,
ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```

### OpenRLApi title catalog (in `core/plugins/titles/rl-titles.json`)

The list of Rocket League player titles (id, text, text colour, glow colour) is taken from `data/titles.json` of
OpenRLApi (https://github.com/bitsfdb/OpenRLApi), shortened to what the titles plugin needs. Rocket League and its
titles belong to Psyonix / Epic Games; OpenRLApi and BoostHub are not affiliated with them.

```
MIT License

Copyright (c) 2026 OpenRLApi Contributors

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Rocket League rank emblems (in `core/assets/ranks/rl/`)

The 23 rank emblems (Unranked, Bronze I to Grand Champion III, Supersonic Legend) are Rocket League's own artwork,
© Psyonix LLC / Epic Games, Inc. They are used as fan content to show ranks the way the game does, resized to
256 pixels. BoostHub is not affiliated with, endorsed or sponsored by Psyonix or Epic Games. BoostHub's own emblems
(`core/assets/ranks/*.png`) can be chosen instead in the Ranked settings. The emblems of the ranks that no longer exist
(`core/assets/ranks/old/`, shown in RLCS History) are BoostHub's own drawings, not the game's old artwork.

### Rocket League arena artwork (in `core/assets/ranked/postmatch/arena.jpg`)

The background of the ranked post-match screen in Rocket League is Rocket League key art, © Psyonix LLC / Epic Games,
Inc., used as fan content. BoostHub is not affiliated with, endorsed or sponsored by Psyonix or Epic Games.

### Logos of real tournaments (in `core/assets/tournaments/logos/`)

The logos of the RLCS, the Esports World Cup, the FIFAe World Cup, Collegiate Rocket League and about 30 community series
belong to their organisers and have no free licence. They are used as fan content to name the event, made smaller.
BoostHub is not affiliated with, endorsed or sponsored by any of them. Sources: `core/assets/tournaments/logos/README.md`.

### Teams and player names of Road to Pro (in `core/plugins/road-to-pro/extended-teams.json`)

Names, tags and nations of real Rocket League teams and players, as facts, without pictures or logos. The profile
pictures (`core/assets/road-to-pro/`) are drawn by `scripts/road-avatars.js`, the emblems of cups without
a real logo by `core/plugins/road-to-pro/emblems.js`; both are BoostHub's own. BoostHub is not affiliated with the teams, players,
tournaments, Psyonix or Epic Games.

### Fonts of the ranked post-match screen (in `core/assets/ranked/postmatch/`)

Space Grotesk (Copyright 2020 The Space Grotesk Project Authors), Manrope (Copyright 2019 The Manrope Project
Authors), Unbounded (Copyright 2022 The Unbounded Project Authors) and IBM Plex Mono (Copyright IBM Corp.), each under
the [SIL Open Font License 1.1](https://openfontlicense.org); the licence texts are next to the fonts.

### Light Bots (in `core/plugins/bot-tuning/relay/light.py`)

The "Light bots" levels of the `bot-tuning` plugin adapt ideas and code from Light Bots by r1nnit
(https://github.com/r1nnit/Light-Bots-Standalone-RLCH): reading a message's type from the first bytes of its
flatbuffer (`union_type`, `Kinds`), passing a bot that is still busy only the newest game state, holding the next one
until a bot that answers every state has answered, thinning ball predictions, and the per-bot reply times and verdict
in the log.

```
MIT License

Copyright (c) 2026 r1nnit

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

### Twemoji Mozilla font (in `core/assets/fonts/Twemoji.Mozilla.ttf`)

The emoji font of the Y pages, unchanged: `Twemoji.Mozilla.ttf` from Mozilla's
[twemoji-colr](https://github.com/mozilla/twemoji-colr) release v0.7.0. The font's build code is Copyright
2016-2018 Mozilla Foundation, under the [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0). The
emoji art is [Twemoji](https://github.com/twitter/twemoji), Copyright Twitter, Inc and other contributors, used
under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). No changes were made to the font.

### BakkesMod SDK (build time only)

`RLCareerCore.dll` is compiled against the BakkesMod SDK (headers and `pluginsdk.lib`) from the builder's own
BakkesMod install (`%APPDATA%\bakkesmod\bakkesmod\bakkesmodsdk`). No SDK file is part of this repository or of a
release; the SDK's terms are those of the BakkesMod project (https://github.com/bakkesmodorg/BakkesModSDK).

## Used at run time, not shipped

- **RL Career Hub** (by STA & Elekid): BoostHub ships none of its code. The installer copies the RL Career Hub
  you installed yourself and adds two lines that start BoostHub.
- **rlbot** (MIT): the bot relay of the `bot-tuning` plugin runs on the Python and the `rlbot` package that come
  with RL Career Hub; nothing of it is copied.
- **BakkesMod**: BoostHub's BakkesMod plugin is loaded by your own BakkesMod.
- **ChadGPT 3v3** by Cosmic Skye (https://github.com/thecosmicskye/ChadGPT, copyright © 2026 Cosmic Skye, GNU AGPL
  v3.0, program and weights): one neural network that drives a whole team. BoostHub ships nothing of it. A player who
  wants it fetches the author's own release onto their PC (Settings → Bot presets → "Well-rehearsed teams"), where name,
  licence, size and source are shown; the file is compared with its checksum and can be removed again there. It runs
  unchanged, as a program of its own, and talks to RLBot. The author was asked and agreed that BoostHub offers it
  (December 2026). Its source is at the address above; the licence text comes with the download.

## Data

- **RLCS History** (`core/plugins/historical/data/rlcs.json.gz`): seasons, line-ups and results from the Liquipedia
  Rocket League wiki, CC-BY-SA 3.0, built with `scripts/rlcs-history.js`. Changes and credits:
  `core/plugins/historical/CREDITS.md`. No crests or photos are shipped.
- **World packs** built from Liquipedia data are CC-BY-SA 3.0 and credited inside each pack.
- Community pictures in world packs carry their own free licence (CC0, CC-BY, CC-BY-SA or public domain), with
  author and source in the pack. The pictures of the built-in Liquipedia pack: `core/plugins/world-plus/packs/rl-liquipedia/CREDITS.md`.
  Club names and logos are trademarks of their owners; BoostHub is not affiliated with them.
  Three club logos (BIG, Team Heretics, PCS Stride) have no free licence and are not covered by any licence here:
  `core/plugins/world-plus/packs/rl-corrections/CREDITS.md`.
- **Player photos** (`core/plugins/player-photos/photos/`): only pictures with a free licence (CC0, CC-BY, CC-BY-SA
  or public domain) from Liquipedia, made smaller. Author, licence and source of each one are in
  `core/plugins/player-photos/CREDITS.md` and `photos.json`, which ship with them. Built with
  `scripts/player-photos.js`. Pictures a user adds for himself stay on his PC and are not part of BoostHub.

- **Socials Talk backgrounds** (`core/assets/socials/talk1.jpg` and `talk2.jpg`) from Unsplash
  ([lake](https://images.unsplash.com/photo-1470770841072-f978cf4d019e?w=960),
  [hills](https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?w=960)).
  [Unsplash licence](https://unsplash.com/license).
- **Socials thumbnail backgrounds** (`core/assets/socials/rlcsarena1.jpg` to `rlcsarena3.jpg`, `solopreview.jpg`,
  `duopreview.jpg`, `triopreview.jpg`, `guidepreview.jpg`) made by slipz (BoostHub co-developer) for BoostHub.
  Rocket League and its logo are trademarks of Psyonix; BoostHub is not affiliated with Psyonix or Epic Games.
- **Montserrat ExtraBold** (`core/assets/fonts/Montserrat-ExtraBold.ttf`) from [Google Fonts](https://github.com/google/fonts/tree/main/ofl/montserrat), static weight 800. SIL Open Font License 1.1 (`core/assets/fonts/Montserrat-OFL.txt`).
- **The casters' voices** (`core/plugins/commentator/voice/`). The ready made lines and the crowd were made with
  [Kokoro 82M v1.0](https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX) (Apache License 2.0). The voice model, the
  dictionary of [misaki](https://github.com/hexgrad/misaki) (Apache License 2.0) and
  [ONNX Runtime Web](https://github.com/microsoft/onnxruntime) (MIT License) are not part of BoostHub: they are loaded from
  their own places when the player asks for them. The two casters are invented; no real person is imitated.
