# The workshop of the Boost Pass's decals

The designs are text, in `core/plugins/boost-pass/art/themes/`. Nothing here is needed to use or release them.

- `node run.js <theme>[:moves|still|name,name] [views] [car] [width]` draws a theme's designs on a car into `out/`. Each car
  needs a folder here with its four maps (`map0.bin` to `map3.bin`, made by `core/plugins/boost-pass/car-maps.js`) and its
  mesh, and `atlas.bin` beside it. They come from the player's own Rocket League and are never put into this repository.
- `node atlas.js`, then `python atlas.py` make the 64 small pictures (`atlas.bin`; raw-deflated it is
  `core/plugins/boost-pass/assets/atlas.z`). They are drawn by `flat/`, nothing in them is from somebody else.

`CHROME` and `PLAYWRIGHT` name another Chrome and another place of playwright-core.
