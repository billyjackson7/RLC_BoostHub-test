"""Runs a list of lab jobs side by side and adds them up: python run.py <install> <jobs.json> [processes]

jobs.json: {"runs": how often each job runs (another seed each time), "seconds": for all of it, "jobs": [lab.py's JSON,
with a "label"]}. With "seconds" every job gets the same share of the time and plays as long as that lasts."""
import json
import math
import os
import random
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

HERE = os.path.dirname(os.path.abspath(__file__))
LOW = getattr(subprocess, "BELOW_NORMAL_PRIORITY_CLASS", 0)
COLS = (("touch", 60), ("touch_own", 60), ("touch_opp", 60), ("won_own", 60), ("won_opp", 60), ("chal", 100), ("dist", 1), ("up", 1), ("goalside", 100), ("slow", 100), ("still", 100), ("air", 100), ("boost", 1),
        ("first", 100), ("yield", 100), ("bump", 100), ("cover", 100), ("demo_rule", 100), ("shots", 300), ("saves", 300), ("goals", 300), ("assists", 300), ("pass", 60),
        ("lost", 60), ("high", 60), ("demos", 300), ("crowd", 100), ("back", 100), ("mate_bump", 100), ("apart", 1))


def one(root, job):
    r = subprocess.run([sys.executable, os.path.join(HERE, "lab.py"), root, json.dumps(job)], capture_output=True, text=True,
                       creationflags=LOW)
    line = next((x for x in r.stdout.splitlines() if x.startswith("{")), None)
    if line is None:
        raise SystemExit(r.stderr[-2000:])
    return json.loads(line)


def add(results):
    out = {}
    for r in results:
        g = out.setdefault(r["label"], {"score": [0, 0], "live": 0.0, "wall": 0.0, "tags": {}})
        g["score"] = [a + b for a, b in zip(g["score"], r["score"])]
        g.setdefault("scores", []).extend(r.get("scores", []))
        g["live"] += r["live"]
        g["wall"] = max(g["wall"], r["wall"])
        for tag, s in r["tags"].items():
            t = g["tags"].setdefault(tag, {})
            for k, v in s.items():
                t[k] = t.get(k, 0) + v
    return out


def per(s, key, unit):
    """touches a minute, a share of the time in %, a mean, or a count per 5 minutes, by COLS' unit"""
    minutes = s["min"] or 1e-9
    return s[key] / minutes if unit == 60 else s[key] / (minutes * 60) * (100 if unit == 100 else 1) if unit in (1, 100) else s[key] / minutes * 5


def edge(scores, rounds=400):
    """The first side's goals over the second's as a log rate, and its spread: by drawing the matches again and again"""
    rnd = random.Random(1)
    log = lambda s: math.log((sum(a for a, _ in s) + 0.5) / (sum(b for _, b in s) + 0.5))
    draws = sorted(log(rnd.choices(scores, k=len(scores))) for _ in range(rounds))
    return log(scores), (draws[int(rounds * 0.84)] - draws[int(rounds * 0.16)]) / 2


def show(groups):
    for label, g in groups.items():
        print(f"\n{label}: {g['live']:.0f} min, goals {g['score'][0]}:{g['score'][1]}"
              + (" (log rate %+.2f +- %.2f)" % edge(g["scores"]) if g.get("scores") else "") + f", {g['wall']:.0f} s")
        print(" " * 9 + "".join(f"{k.replace(chr(116) + 'ouch_', 't_')[:7]:>8}" for k, _ in COLS) + "  left (ours/theirs next)")
        for tag, s in g["tags"].items():
            print(f"{tag:9}" + "".join(f"{per(s, k, u):8.2f}" if u != 1 else f"{per(s, k, u):8.0f}" for k, u in COLS)
                  + f"  {s['left'] / s['min']:.1f}/min ({s['left_ours']:.0f}/{s['left_theirs']:.0f})")


if __name__ == "__main__":
    root, spec = sys.argv[1], json.load(open(sys.argv[2], encoding="utf-8"))
    jobs = [dict(j, seed=k + 1) for j in spec["jobs"] for k in range(spec.get("runs", 2))]
    procs = int(sys.argv[3]) if len(sys.argv) > 3 else 8
    if spec.get("seconds"):
        rounds = -(-len(jobs) // procs)
        for j in jobs:
            j["seconds"], j["minutes"] = max(10.0, spec["seconds"] / rounds - 8.0), 1000
    with ThreadPoolExecutor(procs) as pool:
        groups = add(pool.map(lambda j: one(root, j), jobs))
    show(groups)
    if len(sys.argv) > 4:
        json.dump(groups, open(sys.argv[4], "w", encoding="utf-8"))
