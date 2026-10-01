"""Probabilistic model of *when* a container will be retrieved.

A container's exit time is not known when it arrives, but the terminal's
structure makes it highly predictable:

  * ~72% leave by LOAD, inside their vessel's load window, in a fixed order
    (ports ascending, then HEAVY -> MEDIUM -> LIGHT).
  * ~20% of those are "rolled" and only leave one call later.
  * ~28% leave by TRUCK_DLVR with a wide, roughly log-normal dwell time.

We therefore describe every container as a small mixture of *atoms*
``[(time_h, prob), ...]``.  The model is Bayesian and online:

  * per-vessel truck / roll rates are Beta-smoothed counts that keep being
    updated from the live event stream (so the model adapts to drift), and
  * atoms are conditioned on survival - if a container is still in the yard
    after an atom's time has passed, that mass is discarded and renormalised.
"""

import json
import os

from .timeutil import hours

K_ATOMS = 18                      # 3 load atoms + 15 truck-dwell quantile atoms
WEIGHT_RANK = {"HEAVY": 0, "MEDIUM": 1, "LIGHT": 2}
FAR_H = 24.0 * 45                 # "not within the planning horizon"
PRIOR_STRENGTH = 10.0
_HERE = os.path.dirname(os.path.abspath(__file__))


class RetrievalModel:
    def __init__(self, params_path=None, schedule_path=None):
        params = json.load(open(params_path or os.path.join(_HERE, "artifacts", "params.json")))
        sched = json.load(open(schedule_path or os.path.join(_HERE, "artifacts", "vessel_schedule.json")))
        self.global_truck = params["global"]["p_truck"]
        self.global_roll = params["global"]["p_roll"]
        self.dwell = params["dwell"]
        self.dwell_vessel = params.get("dwell_vessel", {})
        self.groups = params["groups"]
        self.mismatch = params["mismatch"]
        # mutable online counts: vessel -> [load, truck] / [on_time, rolled]
        self.truck = {v: list(d["truck"]) for v, d in params["vessels"].items()}
        self.roll = {v: list(d["roll"]) for v, d in params["vessels"].items()}
        self.rotations = {}
        self.ports = {}
        for v in sched["vessels"]:
            self.rotations[v["vessel_id"]] = [
                (hours(r["load_start"]), hours(r["load_end"]), r["etd"]) for r in v["rotations"]
            ]
            self.ports[v["vessel_id"]] = sorted(v["ports"])

    # ---- posteriors -----------------------------------------------------------------
    def p_truck(self, vessel):
        load, trk = self.truck.get(vessel, [0, 0])
        return (trk + PRIOR_STRENGTH * self.global_truck) / (load + trk + PRIOR_STRENGTH)

    def p_roll(self, vessel):
        ok, rolled = self.roll.get(vessel, [0, 0])
        return (rolled + PRIOR_STRENGTH * self.global_roll) / (ok + rolled + PRIOR_STRENGTH)

    def _frac(self, vessel, port, weight):
        """Relative position (0..1) of a (port, weight) group inside the load window."""
        f = self.groups.get(vessel, {}).get(f"{port}|{WEIGHT_RANK.get(weight, 1)}")
        if f is not None:
            return f
        ports = self.ports.get(vessel) or [port]
        idx = ports.index(port) if port in ports else len(ports) // 2
        return (idx + (WEIGHT_RANK.get(weight, 1) + 0.5) / 3.0) / len(ports)

    # ---- atoms ----------------------------------------------------------------------
    def build_atoms(self, vessel, port, weight, departure_time, ptype, now):
        """Return ``(times, probs)`` lists describing the exit-time distribution."""
        times, probs = [], []
        rots = self.rotations.get(vessel, [])
        pt = self.p_truck(vessel) if rots else 1.0
        nxt = next((i for i, r in enumerate(rots) if r[1] > now), None)
        lab = next((i for i, r in enumerate(rots) if r[2] == departure_time), None)

        if rots and pt < 1.0:
            frac = self._frac(vessel, port, weight)

            def slot(i):
                if i is None or i >= len(rots):
                    return now + FAR_H
                a, b, _ = rots[i]
                return a + frac * (b - a)

            pl = 1.0 - pt
            if nxt is None:
                offsets = [(None, 1.0)]
            elif lab is None or lab < nxt:
                offsets = [(nxt, 1.0)]
            elif lab == nxt:
                pr = self.p_roll(vessel)
                offsets = [(lab, 1 - pr), (lab + 1, pr)]
            else:                                    # label points beyond the next call
                m = self.mismatch
                s = max(1e-9, m[0] + m[1] + m[2])
                offsets = [(nxt, m[0] / s), (lab, m[1] / s), (lab + 1, m[2] / s)]
            for i, w in offsets:
                if w > 1e-9:
                    times.append(slot(i))
                    probs.append(pl * w)

        if pt > 0.0:
            q = (self.dwell_vessel.get(vessel) if ptype != "INIT" else None) \
                or self.dwell.get(ptype) or self.dwell["DISCHARGE"]
            for d in q:
                times.append(now + d)
                probs.append(pt / len(q))
        return times, probs

    # ---- online learning ------------------------------------------------------------
    def observe_retrieval(self, vessel, departure_time, kind, when, arrival_t):
        """Update truck / roll counts from a real retrieval (called by the strategy)."""
        if vessel not in self.truck:
            return
        if kind == "TRUCK_DLVR":
            self.truck[vessel][1] += 1
            return
        self.truck[vessel][0] += 1
        rots = self.rotations.get(vessel, [])
        lab = next((i for i, r in enumerate(rots) if r[2] == departure_time), None)
        nxt = next((i for i, r in enumerate(rots) if r[1] > arrival_t), None)
        if lab is None or nxt is None or lab != nxt:
            return
        act = next((i for i, r in enumerate(rots) if r[0] <= when <= r[1]), None)
        if act == lab:
            self.roll[vessel][0] += 1
        elif act == lab + 1:
            self.roll[vessel][1] += 1
