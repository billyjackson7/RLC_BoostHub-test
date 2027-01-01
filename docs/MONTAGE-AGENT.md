# Making edits with a script or an AI agent

`node scripts/montage.js <command>`. Rocket League has to run with BakkesMod and the montage plugin (BoostHub puts it there).
Every command prints one JSON object with `ok`.

The shortest way, a replay in and a video out:

```
node scripts/montage.js make match.replay --music beat.mp3 --shots 4 --name "My edit"
```

Step by step, to decide more:

1. `clip 60` keeps the running match or free play as a replay. Or take any `.replay` file.
2. `find match.replay` plays it once, three times as fast, and lists the goals, the best first: `kinds` (double tap, flip reset,
   air dribble, aerial, hard shot), `height`, `speed` (km/h), `player`, `from`, `to`, and `key`, the seconds of the touches.
3. `edit spec.json` makes a project. Look at it with `picture project.json 3.5 look.png`, change the spec, again.
4. `film project.json` makes the mp4 and waits for it.

## The spec

```json
{ "name": "My edit", "music": "beat.mp3", "musicFrom": 0, "tall": true,
  "shots": [
    { "replay": "match.replay", "from": 101.2, "to": 105.6, "key": [102.7, 104.1], "player": "Ripple",
      "word": "RESET", "style": "dive", "into": "room", "end": "BANG", "slow": 0.35, "map": "", "cam": { "dist": 320 } } ] }
```

- A shot is cut at its key touches: before the first the arena (`before`, default `real`), then `style`, and from the last
  touch on slow motion, in the world `into` when there is one. `word` stands behind car and ball, `end` in the last part.
- `style`, `before`, `into`: real, dark, red, hole, dive, worm, white, room, space, sunset, inferno, aurora, rain, lines. Or a look of
  your own as an object (the fields of `Look` in `bakkesmod/montage/model.h`).
- `enter`, `change`, `last`: how the parts begin: cut, flash, fade, portal, swirl, slide, glitch.
- With music every cut falls on a beat. `beats` can be given, else they are found.
- `things`: pieces of a world of your own (`Thing` in `model.h`).

A project is plain JSON too: change it by hand, the editor opens it as it is.
