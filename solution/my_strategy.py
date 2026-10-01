"""Expected-blocking stacking (EBS) - the submitted placement strategy.

For every arriving container we score every non-full stack by the *expected
number of reshuffles the placement will cause* and pick the cheapest:

    score(s) = sum_{c in s} P(T_new > T_c | c still here)        # blocking cost
             + beta  * height(s)                                 # tiny tie-break: stay low
             + gamma if s is empty                               # (0 by default)

``T_x`` is the (random) retrieval time from ``RetrievalModel``.  Each
``P(T_new > T_c)`` is exactly the probability that ``new`` has to be lifted
off when ``c`` is retrieved - i.e. the simulator's reshuffle count - so the
first term is an unbiased estimate of the objective being scored.

The strategy keeps a numpy mirror of the yard (heights, stack members and each
box's exit-time atoms) so all stacks are scored in a handful of vectorised
operations (~1 ms per decision).
"""

import numpy as np

from src.models import Event, Position
from src.placement_interface import PlacementStrategy
from src.yard_state import YardState

from .retrieval_model import K_ATOMS, RetrievalModel
from .timeutil import hours

MAX_ROWS = 14000
PHANTOM = MAX_ROWS - 1


class ExpectedBlockingStrategy(PlacementStrategy):
    DEFAULTS = dict(beta=0.03, gamma=0.0)

    def __init__(self, **overrides):
        self.cfg = dict(self.DEFAULTS, **overrides)
        self.model = None
        self.explain = False
        self.last_explanation = None
        self.decisions = 0

    # ------------------------------------------------------------------ setup
    def initialize(self, yard_layout: dict, initial_state: dict) -> None:
        self.model = RetrievalModel()
        self.blocks = []                               # (name, offset, bays, rows)
        off = 0
        for name, b in yard_layout["blocks"].items():
            self.blocks.append((name, off, b["bays"], b["rows"]))
            off += b["bays"] * b["rows"]
        self.n_stacks = off
        self.max_tier = max(b["tiers"] for b in yard_layout["blocks"].values())
        self.block_of = {name: (o, bays, rows) for name, o, bays, rows in self.blocks}
        self.height = np.zeros(off, dtype=np.int16)
        self.members = np.full((off, self.max_tier), -1, dtype=np.int32)
        self.T = np.full((MAX_ROWS + 1, K_ATOMS), np.inf)
        self.P = np.zeros((MAX_ROWS + 1, K_ATOMS))
        # row PHANTOM models "ghost" entries: load_initial_state pads tier gaps with '' which
        # still count as height and as boxes-above, and can never be retrieved.
        self.free = list(range(MAX_ROWS - 2, -1, -1))
        self.T[PHANTOM, 0] = np.inf
        self.P[PHANTOM, 0] = 1.0
        self.row_of = {}                               # cid -> row
        self.meta = {}                                 # cid -> (vessel, dep, ptype, arrival_t)
        self.stack_of = {}                             # cid -> stack idx
        self.dirty = set()
        self.synced = False
        self.t0 = None

    def _sidx(self, block, bay, row):
        off, bays, rows = self.block_of[block]
        return off + (bay - 1) * rows + (row - 1)

    def _decode(self, s):
        for name, off, bays, rows in self.blocks:
            if s < off + bays * rows:
                k = s - off
                return name, k // rows + 1, k % rows + 1
        raise IndexError(s)

    def _set_atoms(self, row, vessel, port, weight, dep, ptype, now):
        t, p = self.model.build_atoms(vessel, port, weight, dep, ptype, now)
        n = len(t)
        self.T[row, :] = np.inf
        self.P[row, :] = 0.0
        self.T[row, :n] = t
        self.P[row, :n] = p

    # ------------------------------------------------------------- callbacks
    def on_event(self, event: Event) -> None:
        now = hours(event.timestamp)
        if self.t0 is None:
            self.t0 = now                              # "time zero" for the pre-existing yard
        if event.type in ("LOAD", "TRUCK_DLVR"):
            meta = self.meta.get(event.container_id)
            if meta and meta[3] is not None:
                self.model.observe_retrieval(event.vessel_id, event.departure_time,
                                             event.type, now, meta[3])

    def on_container_retrieved(self, container_id, position, reshuffles) -> None:
        if not self.synced:
            return
        self._drop(container_id)
        if reshuffles > 0:
            self.dirty.add(position.block)             # simulator re-stacked boxes here

    def _drop(self, cid):
        row = self.row_of.pop(cid, None)
        s = self.stack_of.pop(cid, None)
        self.meta.pop(cid, None)
        if row is None:
            return
        h = int(self.height[s])
        stack = self.members[s]
        idx = [i for i in range(h) if stack[i] == row]
        if idx:
            i = idx[0]
            stack[i:h - 1] = stack[i + 1:h]
            stack[h - 1] = -1
            self.height[s] = h - 1
        self.T[row, :] = np.inf
        self.P[row, :] = 0.0
        self.free.append(row)

    # ------------------------------------------------------------ mirror sync
    def _sync_block(self, yard, name, now):
        off, bays, rows = self.block_of[name]
        for bay in range(1, bays + 1):
            for r in range(1, rows + 1):
                s = off + (bay - 1) * rows + (r - 1)
                h = yard.get_stack_height(name, bay, r)
                cids = [yard.get_container_at(name, bay, r, t) for t in range(1, h + 1)]
                have = [int(self.members[s, i]) for i in range(int(self.height[s]))]
                want = []
                for cid in cids:
                    if not cid:                       # ghost entry
                        want.append(PHANTOM)
                        continue
                    row = self.row_of.get(cid)
                    if row is None:
                        row = self._adopt(yard, cid, now)
                    self.stack_of[cid] = s
                    want.append(row)
                if have != want:
                    self.members[s, :] = -1
                    self.members[s, :len(want)] = want
                self.height[s] = len(want)

    def _adopt(self, yard, cid, now):
        info = yard.get_container_info(cid)
        row = self.free.pop()
        self.row_of[cid] = row
        self.meta[cid] = (info.vessel_id, info.departure_time, "INIT", now)
        self._set_atoms(row, info.vessel_id, info.port_of_discharge, info.weight_class,
                        info.departure_time, "INIT", now)
        return row

    def _resync(self, yard, now):
        for name in list(self.dirty):
            self._sync_block(yard, name, now)
        self.dirty.clear()
        if len(self.row_of) != yard.total_containers():   # boxes crossed blocks, or fallback used
            for name, *_ in self.blocks:
                self._sync_block(yard, name, now)
            for cid in list(self.row_of):
                if yard.get_container_info(cid) is None:
                    self._drop(cid)

    # -------------------------------------------------------------- placement
    def _blocking_cost(self, M, used, ta, pa, now, yard_state):
        """Expected reshuffles per row in ``used`` if a box with atoms (ta, pa) is put on top."""
        Tc, Pc = self.T[used], self.P[used]
        live = Tc > now
        mass = (Pc * live).sum(1)
        over = np.flatnonzero(mass < 1e-6)
        for i in over:                                   # overdue box: re-estimate from scratch
            row = int(used[i])
            cid = next(c for c, r in self.row_of.items() if r == row)
            info = yard_state.get_container_info(cid)
            self._set_atoms(row, self.meta[cid][0], info.port_of_discharge, info.weight_class,
                            self.meta[cid][1], "INIT", now)
        if over.size:
            Tc, Pc = self.T[used], self.P[used]
            live = Tc > now
            mass = (Pc * live).sum(1)
        Tb = Tc[:, None, :]
        less = (Tb < ta[None, :, None]) + 0.5 * (Tb == ta[None, :, None])   # P(T_c < T_new)
        W = Pc * live
        return ((less * W[:, None, :]).sum(2) * pa[None, :]).sum(1) / np.maximum(mass, 1e-12)

    def _stack_costs(self, M, used, ta, pa, now, yard_state):
        """Expected reshuffles caused by putting the new box on each candidate stack (rows of ``M``)."""
        cost = np.zeros(M.shape[0])
        if used.size:
            G = np.zeros(MAX_ROWS + 1)                   # slot MAX_ROWS (== index -1) stays 0
            G[used] = self._blocking_cost(M, used, ta, pa, now, yard_state)
            cost = G[M].sum(1)
        return cost

    def place_container(self, yard_state: YardState, event: Event) -> Position:
        now = hours(event.timestamp)
        if not self.synced:                            # first call: read the real yard
            self.t0 = now if self.t0 is None else self.t0
            for name, *_ in self.blocks:
                self._sync_block(yard_state, name, self.t0)
            self.synced = True
            self.dirty.clear()
        elif self.dirty or len(self.row_of) != yard_state.total_containers():
            self._resync(yard_state, now)

        cfg = self.cfg
        t_full, p_full = self.model.build_atoms(event.vessel_id, event.port_of_discharge,
                                                event.weight_class, event.departure_time,
                                                event.type, now)
        ta, pa = np.asarray(t_full), np.asarray(p_full)
        alive = ta > now                                 # the new box cannot leave in the past
        if alive.any():
            ta, pa = ta[alive], pa[alive] / pa[alive].sum()
        else:
            ta, pa = np.array([now + 1.0]), np.array([1.0])

        cand = np.flatnonzero(self.height < self.max_tier)
        if cand.size == 0:
            raise RuntimeError("yard full")
        M = self.members[cand]                           # (C, tiers) row ids, -1 = empty
        used = M[M >= 0]
        cost = self._stack_costs(M, used, ta, pa, now, yard_state)
        h = self.height[cand]
        score = cost + cfg["beta"] * h + np.where(h == 0, cfg["gamma"], 0.0)
        best = int(np.argmin(score))
        s = int(cand[best])
        if self.explain:
            order = np.argsort(score)[:3]
            self.last_explanation = [
                dict(stack=int(cand[i]), score=float(score[i]),
                     exp_reshuffles=float(cost[i]), height=int(h[i])) for i in order]

        # commit to the mirror
        row = self.free.pop()
        hh = int(self.height[s])
        self.members[s, hh] = row
        self.height[s] = hh + 1
        self.T[row, :] = np.inf
        self.P[row, :] = 0.0
        self.T[row, :len(t_full)] = t_full
        self.P[row, :len(p_full)] = p_full
        self.row_of[event.container_id] = row
        self.stack_of[event.container_id] = s
        self.meta[event.container_id] = (event.vessel_id, event.departure_time, event.type, now)
        self.decisions += 1
        name, bay, r = self._decode(s)
        return Position(name, bay, r, hh + 1)
