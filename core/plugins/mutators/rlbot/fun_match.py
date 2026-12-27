"""BoostHub: the hub's own match start with mutators.

    python.exe fun_match.py <spec.json>

Run in place of RL Career Hub's start_match.py for a fun match alone (core/plugins/mutators/main.js). It is that very
script: only the MutatorSettings it makes get the fields named in the spec, everything else (the cars, RLBot's server,
the waiting, what is printed) stays the hub's.

In the spec, beside the hub's own keys:
  rlcRlbotDir   the folder of the hub's start_match.py
  rlcMutators   { "gravity": "Low", "boost_strength": "Two", ... }: a field of RLBot's MutatorSettings and the name of
                its value
A name this RLBot does not know is left out and said so: the match is played without it, never not at all.
"""

import json
import sys
from pathlib import Path


def enums(flat, wanted):
    """{ field: value } for RLBot's MutatorSettings, from the names in the spec"""
    out = {}
    plain = flat.MutatorSettings()
    for field, name in (wanted or {}).items():
        kind = type(getattr(plain, field, None))
        value = getattr(kind, str(name), None)
        if type(value) is not kind or kind is type(None):
            print(f"[mutators] {field}={name}: this RLBot does not know it, left out", flush=True)
            continue
        out[field] = value
    return out


class WithMutators:
    """rlbot.flat, but its MutatorSettings always carry ours"""

    def __init__(self, flat, ours):
        self._flat = flat
        self._ours = ours

    def __getattr__(self, name):
        return getattr(self._flat, name)

    def MutatorSettings(self, **fields):  # noqa: N802 (RLBot's name)
        return self._flat.MutatorSettings(**{**fields, **self._ours})


def main():
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    sys.path.insert(0, str(Path(spec["rlcRlbotDir"]).resolve()))
    import start_match as sm  # the hub's own

    ours = enums(sm.flat, spec.get("rlcMutators"))
    print("[mutators] " + (", ".join(f"{k}={spec['rlcMutators'][k]}" for k in ours) or "none"), flush=True)
    sm.flat = WithMutators(sm.flat, ours)
    sm.main()


if __name__ == "__main__":
    main()
