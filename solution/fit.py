"""Fit the retrieval-behaviour model from the TRAIN split only.

    python -m solution.fit --data-dir data/train --out solution/artifacts/params.json

What is learned (all of it is simple, inspectable statistics):
  * per-vessel P(container leaves by truck)              -> ``vessels[v].truck``
  * per-vessel P(container is "rolled" to the next call) -> ``vessels[v].roll``
  * where a (port, weight) group sits inside a load window -> ``groups``
  * empirical dwell-time quantiles of truck exits, by arrival type and by vessel -> ``dwell``
  * what happens when the labelled ETD is not the next call -> ``mismatch``

Design note - observed exits, deliberately *not* corrected for censoring.  The score only
counts retrievals that happen inside the 20-day window, so the statistics that matter are
those of exits *observable in a 20-day window*.  A censoring-aware (Aalen-Johansen) fit was
tried: it is statistically "more correct" for lifetimes but scored worse (0.707 vs 0.659
reshuffles/retrieval on train), see docs/design.md.
"""

import argparse
import json
import os
from collections import defaultdict

from .timeutil import hours

WEIGHT_RANK = {"HEAVY": 0, "MEDIUM": 1, "LIGHT": 2}
N_QUANTILES = 15                                  # resolution of each truck-dwell distribution
QUANTILES = tuple((i + 0.5) / N_QUANTILES for i in range(N_QUANTILES))
MIN_VESSEL_DWELL = 40


def _quantile(sorted_vals, q):
    return sorted_vals[min(len(sorted_vals) - 1, int(q * len(sorted_vals)))]


def load_pairs(data_dir):
    """(arrival, retrieval) pairs where the retrieval really removes a yard box."""
    events = [json.loads(l) for l in open(os.path.join(data_dir, "events.jsonl"))]
    initial = {c["container_id"]: c for c in
               json.load(open(os.path.join(data_dir, "initial_state.json")))["containers"]}
    t0 = hours(events[0]["timestamp"])
    placed, pairs = {}, []
    for e in events:
        cid = e["container_id"]
        if e["type"] in ("DISCHARGE", "TRUCK_RECV"):
            placed[cid] = dict(e, ptype=e["type"], t=hours(e["timestamp"]))
        elif cid in placed:
            pairs.append((placed.pop(cid), e))
        elif cid in initial:
            pairs.append((dict(initial[cid], ptype="INIT", t=t0), e))
    return pairs


def fit(data_dir, schedule_path):
    sched = {v["vessel_id"]: v for v in json.load(open(schedule_path))["vessels"]}
    rots = {
        v: [(hours(r["load_start"]), hours(r["load_end"]), r["etd"]) for r in s["rotations"]]
        for v, s in sched.items()
    }
    pairs = load_pairs(data_dir)

    truck = defaultdict(lambda: [0, 0])          # vessel -> [load, truck]
    roll = defaultdict(lambda: [0, 0])           # vessel -> [on-time, rolled]
    mism = [0, 0, 0, 0]                          # label != next: next, label, label+1, other
    dwell = defaultdict(list)
    dwell_v = defaultdict(list)
    group_cnt = defaultdict(lambda: defaultdict(int))

    def rot_index_of(vessel, ts):
        for i, (a, b, _) in enumerate(rots.get(vessel, [])):
            if a <= ts <= b:
                return i
        return None

    for p, r in pairs:
        v = p["vessel_id"]
        is_truck = r["type"] == "TRUCK_DLVR"
        truck[v][int(is_truck)] += 1
        rt = hours(r["timestamp"])
        if is_truck:
            dwell[p["ptype"]].append(rt - p["t"])
            if p["ptype"] != "INIT":
                dwell_v[v].append(rt - p["t"])
            continue
        rl = rots.get(v, [])
        lab = next((i for i, x in enumerate(rl) if x[2] == p["departure_time"]), None)
        nxt = next((i for i, x in enumerate(rl) if x[1] > p["t"]), None)
        act = rot_index_of(v, rt)
        if lab is None or nxt is None or act is None:
            continue
        if lab == nxt:
            roll[v][int(act == lab + 1)] += 1
        elif lab > nxt:
            mism[0 if act == nxt else 1 if act == lab else 2 if act == lab + 1 else 3] += 1
        if act == lab:
            group_cnt[v][(p["port_of_discharge"], WEIGHT_RANK[p["weight_class"]])] += 1

    groups = {}
    for v, cnt in group_cnt.items():
        total = sum(cnt.values())
        cum, out = 0, {}
        for key in sorted(cnt):                      # port ascending, HEAVY -> LIGHT
            out[f"{key[0]}|{key[1]}"] = (cum + cnt[key] / 2) / total
            cum += cnt[key]
        groups[v] = out

    g_truck = sum(x[1] for x in truck.values()) / sum(sum(x) for x in truck.values())
    g_roll = sum(x[1] for x in roll.values()) / max(1, sum(sum(x) for x in roll.values()))
    msum = max(1, sum(mism))
    return {
        "vessels": {v: {"truck": truck[v], "roll": roll[v] if v in roll else [0, 0]} for v in sched},
        "global": {"p_truck": g_truck, "p_roll": g_roll},
        "dwell_vessel": {v: [_quantile(sorted(x), q) for q in QUANTILES]
                         for v, x in dwell_v.items() if len(x) >= MIN_VESSEL_DWELL},
        "groups": groups,
        "dwell": {k: [_quantile(sorted(vals), q) for q in QUANTILES] for k, vals in dwell.items()},
        "mismatch": [m / msum for m in mism],
        "n_pairs": len(pairs),
    }


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data-dir", default="data/train")
    ap.add_argument("--schedule", default="solution/artifacts/vessel_schedule.json")
    ap.add_argument("--out", default="solution/artifacts/params.json")
    a = ap.parse_args()
    params = fit(a.data_dir, a.schedule)
    json.dump(params, open(a.out, "w"), indent=1)
    print(f"fitted on {params['n_pairs']} retrievals -> {a.out}")
    print("global", params["global"], "\nmismatch", params["mismatch"])
    print("dwell", params["dwell"])


if __name__ == "__main__":
    main()
