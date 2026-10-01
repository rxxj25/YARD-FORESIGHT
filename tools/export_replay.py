"""Export everything the web dashboard needs (replay frames, comparisons, insights).

    python -m tools.export_replay --out web/public/data

Runs the *fixed* strategy (no tuning here) on the test split next to the greedy and
random baselines, and samples the yard every ``--every`` events.
"""

import argparse
import json
import os
import time
from collections import Counter, defaultdict

from solution.fit import load_pairs
from solution.my_strategy import ExpectedBlockingStrategy
from solution.timeutil import hours
from src.baseline_greedy import GreedyStrategy
from src.baseline_random import RandomStrategy
from src.event_reader import read_events
from src.simulator import Simulator
from src.yard_state import YardState

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def load(split):
    layout = json.load(open(os.path.join(ROOT, "data", "yard_layout.json")))
    ini = json.load(open(os.path.join(ROOT, "data", split, "initial_state.json")))
    events = read_events(os.path.join(ROOT, "data", split, "events.jsonl"))
    return layout, ini, events


def encode_frame(yard, blocks, true_exit, now):
    """One char per stack: height*4 + blocking-pair bucket (0,1,2,3+).

    A "blocking pair" is (lower, upper) where the lower box will be retrieved before the
    upper one, i.e. a reshuffle waiting to happen.  Uses the true future exit times, which
    the policy never sees - this is purely for visualisation.  Also returns #blocked stacks."""
    out, blocked = [], 0
    inf = float("inf")
    for name, bi in blocks:
        for bay in range(1, bi.bays + 1):
            for row in range(1, bi.rows + 1):
                h = yard.get_stack_height(name, bay, row)
                pairs = 0
                if h > 1:
                    ex = [true_exit.get(yard.get_container_at(name, bay, row, t) or "", inf)
                          for t in range(1, h + 1)]
                    for i in range(h):
                        for j in range(i + 1, h):
                            if ex[i] < ex[j] and ex[i] > now:
                                pairs += 1
                blocked += pairs > 0
                out.append(chr(48 + h * 4 + min(3, pairs)))
    return "".join(out), blocked


def run(split, strategy, every=None, true_exit=None, explain=False):
    layout, ini, events = load(split)
    yard = YardState(layout)
    yard.load_initial_state(ini)
    strategy.initialize(layout, ini)
    if explain:
        strategy.explain = True                    # record the top-3 candidate stacks per placement
    sim = Simulator(yard, strategy)
    blocks = list(yard.blocks.items())
    frames, curve, shuffles, explained, blocked_series = [], [], [], [], []
    started = time.time()
    for i, e in enumerate(events):
        sim.stats.total_events += 1
        strategy.on_event(e)
        before = sim.stats.total_reshuffles
        if e.type in ("DISCHARGE", "TRUCK_RECV"):
            sim._handle_placement(e)
            le = getattr(strategy, "last_explanation", None)
            if (explain and le and len(explained) < 40 and i % 211 == 0 and i > 300
                    and le[0]["height"] > 0 and len({round(c["exp_reshuffles"], 3) for c in le}) > 1):
                explained.append(dict(event=e.container_id, vessel=e.vessel_id, weight=e.weight_class,
                                      port=e.port_of_discharge, type=e.type,
                                      top3=strategy.last_explanation))
        else:
            sim._handle_retrieval(e)
            d = sim.stats.total_reshuffles - before
            if d:
                shuffles.append([i, d])
        if every and i % every == 0:
            fr, nb = encode_frame(yard, blocks, true_exit or {}, hours(e.timestamp))
            frames.append(fr)
            blocked_series.append(nb)
            curve.append([i, sim.stats.total_reshuffles, sim.stats.retrieval_events])
    sim.stats.elapsed_sec = time.time() - started    # frame encoding included; fine for a UI figure
    sim.stats.final_yard_count = yard.total_containers()
    return sim.stats, frames, curve, shuffles, explained, events, blocked_series


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--out", default="web/public/data")
    ap.add_argument("--every", type=int, default=120)
    ap.add_argument("--reuse-summary", action="store_true", help="skip the 6 baseline/strategy summary runs")
    a = ap.parse_args()
    os.makedirs(a.out, exist_ok=True)

    summary = {}
    sp = os.path.join(a.out, "summary.json")
    if a.reuse_summary and os.path.exists(sp):
        summary = json.load(open(sp))
    for split in (() if summary else ("train", "test")):
        for name, factory in (("random", RandomStrategy), ("greedy", GreedyStrategy),
                              ("ebs", ExpectedBlockingStrategy)):
            st = run(split, factory())[0]
            summary[f"{split}/{name}"] = st.summary()
            print(split, name, round(st.reshuffles_per_retrieval, 4))

    # ---- replay on TEST (frames coloured by *true* time-to-exit) -----------------
    _, _, events = load("test")
    true_exit = {e.container_id: hours(e.timestamp) for e in events
                 if e.type in ("LOAD", "TRUCK_DLVR")}
    layout, ini, _ = load("test")
    blocks = [dict(name=n, bays=b["bays"], rows=b["rows"], tiers=b["tiers"])
              for n, b in layout["blocks"].items()]
    s_ebs, f_ebs, c_ebs, sh_ebs, expl, _, b_ebs = run("test", ExpectedBlockingStrategy(), a.every,
                                               true_exit, explain=True)
    _, f_gr, c_gr, sh_gr, _, _, b_gr = run("test", GreedyStrategy(), a.every, true_exit)
    stamps = [events[i].timestamp for i, *_ in c_ebs]
    json.dump(dict(blocks=blocks, every=a.every, stamps=stamps, ebs=f_ebs, greedy=f_gr,
                   curve_ebs=c_ebs, curve_greedy=c_gr, blocked_ebs=b_ebs, blocked_greedy=b_gr, shuffles_ebs=sh_ebs, shuffles_greedy=sh_gr,
                   n_events=len(events)), open(os.path.join(a.out, "replay.json"), "w"),
              separators=(",", ":"))

    # ---- insights from TRAIN data --------------------------------------------------
    pairs = load_pairs(os.path.join(ROOT, "data", "train"))
    params = json.load(open(os.path.join(ROOT, "solution", "artifacts", "params.json")))
    sched = json.load(open(os.path.join(ROOT, "data", "vessel_schedule.json")))["vessels"]
    bins = [0, 6, 12, 24, 36, 48, 72, 96, 144, 192, 288, 384, 480]
    dw = Counter()
    for p, r in pairs:
        if r["type"] == "TRUCK_DLVR" and p["ptype"] != "INIT":
            d = hours(r["timestamp"]) - p["t"]
            for lo, hi in zip(bins, bins[1:]):
                if lo <= d < hi:
                    dw[lo] += 1
    hod = defaultdict(lambda: [0] * 24)
    ev_train = read_events(os.path.join(ROOT, "data", "train", "events.jsonl"))
    for e in ev_train:
        hod[e.type][int(e.timestamp[11:13])] += 1
    # one busy load window: (hours since window start, port, weight) for a scatter/band plot
    win = defaultdict(list)
    for e in ev_train:
        if e.type == "LOAD":
            win[(e.vessel_id, e.departure_time)].append(e)
    key = max(win, key=lambda k: len(win[k]))
    t0 = hours(win[key][0].timestamp)
    load_scatter = [[round(hours(e.timestamp) - t0, 2), e.port_of_discharge, e.weight_class]
                    for e in win[key] if hours(e.timestamp) - t0 < 14]      # one load window
    exits = Counter(r["type"] for _, r in pairs)
    insights = dict(
        exit_split=dict(exits),
        truck_dwell_hist=[[lo, dw[lo]] for lo in bins[:-1]],
        hour_of_day={k: v for k, v in hod.items()},
        vessels=[dict(id=v, p_truck=(x["truck"][1] / max(1, sum(x["truck"]))),
                      p_roll=(x["roll"][1] / max(1, sum(x["roll"])) if sum(x["roll"]) else None),
                      n=sum(x["truck"])) for v, x in params["vessels"].items()],
        dwell_quantiles=params["dwell"], global_rates=params["global"],
        load_scatter=dict(vessel=key[0], etd=key[1], points=load_scatter),
        n_train_pairs=params["n_pairs"],
        explain=expl,
        # measured ablations on TRAIN (see docs/design.md), reshuffles / retrieval
        ablation=[
            dict(name="Random", value=0.8843, note="baseline"),
            dict(name="Greedy lowest-stack", value=0.7873, note="baseline"),
            dict(name="Naive ETD best-fit", value=0.9863, note="ties within a vessel -> random stacking"),
            dict(name="Expected-blocking (ours)", value=0.6464, note="submitted"),
            dict(name="+ knows truck-vs-load", value=0.6377, note="oracle, not achievable"),
            dict(name="+ knows roll status", value=0.5979, note="oracle, not achievable"),
            dict(name="+ knows exact exit time", value=0.3838, note="oracle bound; INIT-vs-INIT floor ~0.18"),
        ],
    )
    json.dump(insights, open(os.path.join(a.out, "insights.json"), "w"), separators=(",", ":"))
    json.dump(summary, open(os.path.join(a.out, "summary.json"), "w"), indent=1)
    print("exported ->", a.out)


if __name__ == "__main__":
    main()
