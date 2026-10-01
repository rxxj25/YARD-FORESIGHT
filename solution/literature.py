"""Literature baseline: the time-frame stacking index of the Stochastic Container Relocation Problem.

Source paper (the one the assessment asks us to implement)
    B. G. Zweers, S. Bhulai, R. D. van der Mei (2020), "Optimizing pre-processing and relocation
    moves in the Stochastic Container Relocation Problem", European Journal of Operational
    Research 283(3), 954-971, https://doi.org/10.1016/j.ejor.2019.11.067
which builds on Galle, Barnhart & Jaillet (2018, EJOR) and Ku & Arthanari (2016, EJOR).

Model of the paper (Sec. 2-4): every container has a *time frame* t(c) (the interval in which it
will leave); within one frame the retrieval order is random ("online model").  Let u(c) be the
smallest time frame underneath c and m(c) the number of boxes underneath c with the same frame.
The probability that c must be relocated is

        P(reloc c) = 1                      if t(c) > u(c)
                   = m(c) / (m(c) + 1)      if t(c) = u(c)            (their Eq. 2-3)
                   = 0                      if t(c) < u(c)   ("well placed")

Adaptation to *placing arrivals* (no relocation phase exists in this assessment): a new box n put on
stack s is exactly such a container c, so the expected reshuffles it causes is P(reloc n | s); the
stack with the smallest value wins, ties broken by lower height.  Time frames are obtained by
bucketing the median of our retrieval-time model into ``frame_hours`` wide frames, i.e. the
paper's *deterministic-frame* information, not our full probability distributions.

``ExpectedBlockingStrategy`` (the submission) keeps the same objective - expected reshuffles of the
new box - but replaces the discrete frames by learned exit-time distributions; see docs/design.md.
"""

import numpy as np

from .my_strategy import MAX_ROWS, ExpectedBlockingStrategy
from .timeutil import hours


class TimeFrameStrategy(ExpectedBlockingStrategy):
    DEFAULTS = dict(beta=0.03, gamma=0.0, frame_hours=12.0, index="paper")   # or "pairwise"

    def initialize(self, yard_layout, initial_state):
        super().initialize(yard_layout, initial_state)
        full = self.model.build_atoms
        width = float(self.cfg["frame_hours"])

        def framed(vessel, port, weight, dep, ptype, now):
            t, p = full(vessel, port, weight, dep, ptype, now)
            t, p = np.asarray(t, float), np.asarray(p, float)
            order = np.argsort(t)
            cum = np.cumsum(p[order]) / p.sum()
            med = t[order][min(int(np.searchsorted(cum, 0.5)), len(t) - 1)]
            if not np.isfinite(med):
                return [np.inf], [1.0]
            return [np.floor(med / width) * width], [1.0]      # frame = start of the bucket

        self.model.build_atoms = framed

    def _stack_costs(self, M, used, ta, pa, now, yard_state):
        if self.cfg["index"] == "pairwise":                # ablation: sum of P(T_n > T_c) over the stack
            return super()._stack_costs(M, used, ta, pa, now, yard_state)
        cost = np.zeros(M.shape[0])
        if not used.size:
            return cost
        frame = np.full(MAX_ROWS + 1, np.inf)
        frame[used] = self.T[used, 0]                      # one atom per box = its time frame
        fr = frame[M]                                      # (stacks, tiers); empty slots -> inf
        u = fr.min(1)
        t = float(ta[0])
        m = (fr == u[:, None]).sum(1)
        tie = (u == t) & np.isfinite(u)
        return (t > u).astype(float) + np.where(tie, m / (m + 1.0), 0.0)
