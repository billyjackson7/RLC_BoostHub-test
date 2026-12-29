"""BoostHub Ranked Tournaments: RLBot v5 Heatseeker match launcher.

    python.exe heatseeker_match.py <spec.json>

Wraps the hub's own start_match.py without modifying it (exact same pattern as
core/plugins/mutators/rlbot/fun_match.py): switches MatchConfiguration.game_mode
to flat.GameMode.Heatseeker with Rocket League's official Heatseeker rules
(UnlimitedBoost + SevenGoals max_score).
"""

import json
import sys
from pathlib import Path


class WithHeatseeker:
    """Proxy around rlbot.flat that injects GameMode.Heatseeker + Heatseeker mutators."""

    def __init__(self, flat, mode_name="Heatseeker"):
        self._flat = flat
        self._mode_name = mode_name

    def __getattr__(self, name):
        return getattr(self._flat, name)

    def MutatorSettings(self, **fields):  # noqa: N802
        if self._mode_name == "Heatseeker":
            # Preserve native Heatseeker rapid-recharge boost (only enforce official First-to-7 score cap!)
            fields = {
                **fields,
                "max_score": getattr(
                    self._flat.MaxScoreMutator,
                    "SevenGoals",
                    fields.get("max_score"),
                ),
            }
        return self._flat.MutatorSettings(**fields)

    def MatchConfiguration(self, **fields):  # noqa: N802
        gm = getattr(self._flat.GameMode, self._mode_name, None)
        if gm is not None:
            fields = {**fields, "game_mode": gm}
        return self._flat.MatchConfiguration(**fields)


def main():
    spec = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    sys.path.insert(0, str(Path(spec["rlcRlbotDir"]).resolve()))
    import start_match as sm  # the hub's own

    mode_name = str(spec.get("rlcTourneyGameMode") or "Heatseeker")
    print(f"[ranked-tournaments] game_mode={mode_name}", flush=True)
    sm.flat = WithHeatseeker(sm.flat, mode_name)
    sm.main()


if __name__ == "__main__":
    main()
