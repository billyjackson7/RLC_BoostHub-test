# The montage editor

Two editors. The one inside Rocket League (this page) plays replays, changes what they show and films them. The one in the
hub (Studio > Clips of Rocket League) cuts recorded videos. Films of the first lie in `Documents\BoostHub Montage\Films`.

## Inside Rocket League: `bakkesmod/montage`, BoostHubMontage.dll

A BakkesMod plugin of its own: nothing of BoostHub's other plugin depends on it, and it works without the hub.

- `model.*` the project: scenes out of replays, each with a look, a camera, words, pieces, and points for any value. JSON.
- `shader_*.hlsl`, `gpu.*` the picture: car and ball are found by the game's depth (their boxes are known), what is behind
  them is graded or replaced. One shader per world, made beside the game and kept in the data folder.
- `grab.*` the game's picture and its depth. Which copy of the depth, and which moment of the camera, is found by what must
  be there: floor, walls, ball.
- `film.*` the mp4 (Media Foundation), the music and its beats.
- `replay_file.*` what has to be known of a replay file.
- `desk.*` the editor's desk: the project, its files, undo, music. Knows nothing of BakkesMod; `plugin.cpp` puts it into the
  game (replays, pause, pace, camera, paint, clips, Escape).
- `ui.cpp` where everything stands, the top, the keys, what is dragged; `ui_library.cpp` left, `ui_view.cpp` the picture,
  `ui_inspector.cpp` right, `ui_timeline.cpp` the film. `kit.*` what they are built from: colours, icons (drawn by us), fields,
  lists, menus. `cards.h` ready words and pieces.
- `watch.*` what the hub writes for the editor, looked at on a thread beside the game, and how long our own work takes.
- `small.cpp` small pictures: of every scene as it was last seen (on the timeline; kept in `data\boosthubmontage\small`) and of
  every style, word, transition and piece, made on the picture that is there now.
- `montage_test.exe` the tests, `montage_preview.exe <folder> [world | project.json | film]` the worlds without the game.
- `montage_desk.exe <folder> <steps.txt>` the whole editor without the game: a file of steps presses its buttons, takes pictures,
  films, and asks what the project is now. `node scripts/montage-desk.js` presses every button (bakkesmod/test/montage_desk*.txt);
  the build does it too. Something new in the editor gets its name there (seen.h) and a step.

The accent is the hub's gold. `"accent": "#ff6a52"` in `data\boosthubmontage\config.json` makes it another one.
`"home": "D:/some folder"` there, read when the DLL is loaded, keeps projects, films and clips in another folder than
`Documents\BoostHub Montage`: for trying a new version in the game without touching the player's own. BoostHub writes the file
anew and takes the line out again.

With the editor closed the plugin must cost nothing: no file is opened, nothing is searched and nothing is drawn on the
game's own threads (`always()` in `plugin.cpp` is all that runs). `data\boosthubmontage\log.txt` says once after a minute
what a picture costs ("own work: ..."), and from then on only when one took 2 ms or more ("own work slow: ..."). The
command `montage_probe cost` in BakkesMod's console writes what single questions to the game and the disk take on a PC.

The replay is the film's clock: it runs as fast as the scene wants, and where the film stands is read from it. A film is made
at half speed, so a slow PC gets a smooth one too.

BoostHub's side is `core/plugins/montage`: it puts the DLL into BakkesMod, lists clips, projects and films, and tells the
editor what to open by a file (`data\boosthubmontage\do.txt`).

## The hub's editor


- `core/plugins/clips/project.js`: the project. Title, format (wide or upright), size, picture rate, music, look, and a list
  of items. It is saved while it is worked on (`project` in the plugin's data file).
- An item of the kind `clip` is a part of a recorded clip: `in`, `out`, `slow`, `zoom`, `text`. The studio window
  (`studio.js`) cuts them into one film.
- An item of the kind `replay` is known to the format and survives everything, but nothing cuts it yet
  (`KINDS.replay.ready` is false): the editor in the game films them itself.
- RL Career Hub saves the replay of every match it starts in `Documents\RL Career Replays`, when BakkesMod allows it
  (`setup/replay-commands.js`).
