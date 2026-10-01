"""Run the literature baseline (Zweers et al. 2020 time-frame index) against the submission.

    python -m tools.compare_literature --data train --frames 6 12 24
"""

import argparse
import json
import multiprocessing as mp

from solution.literature import TimeFrameStrategy
from solution.my_strategy import ExpectedBlockingStrategy
from src.event_reader import read_events
from src.simulator import Simulator
from src.yard_state import YardState


def run(args):
    data, name, fh = args
    index = "pairwise" if name == "frames-pairwise" else "paper"
    layout = json.load(open("data/yard_layout.json"))
    ini = json.load(open(f"data/{data}/initial_state.json"))
    events = read_events(f"data/{data}/events.jsonl")
    yard = YardState(layout)
    yard.load_initial_state(ini)
    strat = TimeFrameStrategy(frame_hours=fh, index=index) if name.startswith("frames") else ExpectedBlockingStrategy()
    strat.initialize(layout, ini)
    st = Simulator(yard, strat).run(events)
    return name, fh, st.reshuffles_per_retrieval, st.total_reshuffles, st.hard_constraint_violations


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default="train")
    ap.add_argument("--frames", type=float, nargs="+", default=[6, 12, 24])
    ap.add_argument("--procs", type=int, default=4)
    a = ap.parse_args()
    jobs = [(a.data, "frames", f) for f in a.frames] + [(a.data, "frames-pairwise", f) for f in a.frames] + [(a.data, "submission", 0)]
    with mp.Pool(a.procs) as pool:
        for name, fh, r, n, v in pool.imap_unordered(run, jobs):
            print(f"{a.data:5s} {name:15s} frame_hours={fh:<5g} {r:.4f}  ({n} reshuffles, violations={v})", flush=True)


if __name__ == "__main__":
    main()
