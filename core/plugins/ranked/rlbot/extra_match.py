"""BoostHub: the hub's own match start in one of Rocket League's extra modes.

    python.exe extra_match.py <spec.json>

Run in place of RL Career Hub's start_match.py for a ranked extra mode (core/plugins/ranked/extra-play.js). It is that
very script: only the MatchConfiguration it makes gets the mode, everything else (the cars, RLBot's server, the waiting,
what is printed) stays the hub's.

In the spec, beside the hub's own keys:
  rlcRlbotDir   the folder of the hub's start_match.py
  rlcGameMode   the name of RLBot's GameMode ("Rumble", "Heatseeker", "Hoops", "Dropshot")
A mode this RLBot does not know ends the start: played as a normal match it would count for the wrong ladder.
"""

import json
import sys
from pathlib import Path


def mode_of(flat, name):
    """RLBot's value for a mode's name"""
    value = getattr(flat.GameMode, str(name), None)
    if type(value) is not flat.GameMode:
        raise SystemExit(f"[extra modes] this RLBot does not know the mode {name!r}")
    return value


class InMode:
    """rlbot.flat, but its MatchConfiguration always carries the mode"""

    def __init__(self, flat, mode):
        self._flat = flat
        self._mode = mode

    def __getattr__(self, name):
        return getattr(self._flat, name)

    def MatchConfiguration(self, **fields):  # noqa: N802 (RLBot's name)
        return self._flat.MatchConfiguration(**{**fields, "game_mode": self._mode})


def main():
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    sys.path.insert(0, str(Path(spec["rlcRlbotDir"]).resolve()))
    import start_match as sm  # the hub's own

    mode = mode_of(sm.flat, spec.get("rlcGameMode"))
    print(f"[extra modes] {spec['rlcGameMode']}", flush=True)
    sm.flat = InMode(sm.flat, mode)
    sm.main()


if __name__ == "__main__":
    main()
