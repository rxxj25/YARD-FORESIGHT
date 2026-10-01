"""Parameter sweep on the TRAIN split (never on test), parallel across cores.

    python -m tools.tune --grid alpha=0.1,0.25 beta=0,0.05 gamma=-0.1,0.1
"""

import argparse
import itertools
import json
import multiprocessing as mp

from solution.my_strategy import ExpectedBlockingStrategy
from src.event_reader import read_events
from src.simulator import Simulator
from src.yard_state import YardState


def run_one(args):
    data, cfg = args
    layout = json.load(open("data/yard_layout.json"))
    ini = json.load(open(f"data/{data}/initial_state.json"))
    events = read_events(f"data/{data}/events.jsonl")
    yard = YardState(layout)
    yard.load_initial_state(ini)
    strat = ExpectedBlockingStrategy(**cfg)
    strat.initialize(layout, ini)
    st = Simulator(yard, strat).run(events)
    return cfg, st.reshuffles_per_retrieval, st.hard_constraint_violations


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="train")
    ap.add_argument("--grid", nargs="+", required=True)
    ap.add_argument("--procs", type=int, default=6)
    a = ap.parse_args()
    axes = {}
    for g in a.grid:
        k, v = g.split("=")
        axes[k] = [float(x) for x in v.split(",")]
    combos = [dict(zip(axes, vals)) for vals in itertools.product(*axes.values())]
    with mp.Pool(a.procs) as pool:
        for cfg, r, viol in pool.imap_unordered(run_one, [(a.data, c) for c in combos]):
            print(f"{r:.4f}  viol={viol}  {cfg}", flush=True)


if __name__ == "__main__":
    main()
