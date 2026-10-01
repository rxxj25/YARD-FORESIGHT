"""Tests for the literature baseline (Zweers et al. 2020 time-frame relocation index)."""

import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from solution.literature import TimeFrameStrategy
from solution.my_strategy import MAX_ROWS
from tests.test_solution import LAYOUT, _entry, _event, _yard


def _strategy(**cfg):
    s = TimeFrameStrategy(**cfg)
    s.initialize(LAYOUT, {"containers": []})
    return s


def _index(frames_below, t_new):
    """Index value for a stack whose boxes (bottom -> top) have these frames, for a box of frame t_new."""
    s = _strategy()
    M = np.full((1, 5), -1, dtype=np.int32)
    used = np.arange(len(frames_below), dtype=np.int32)
    for i, f in enumerate(frames_below):
        s.T[i, :] = np.inf
        s.T[i, 0] = f
        M[0, i] = i
    return float(s._stack_costs(M, used, np.array([t_new]), np.array([1.0]), 0.0, None)[0])


class TestPaperIndex:
    def test_well_placed_box_costs_nothing(self):
        assert _index([5.0, 7.0], 3.0) == 0.0               # t(c) < u(c)

    def test_later_box_on_earlier_box_is_always_relocated(self):
        assert _index([5.0, 2.0], 9.0) == 1.0               # t(c) > u(c)

    def test_same_frame_uses_m_over_m_plus_one(self):
        assert _index([4.0], 4.0) == 0.5                    # m = 1
        assert _index([4.0, 4.0, 9.0], 4.0) == 2 / 3        # m = 2
        assert _index([4.0, 4.0, 4.0], 4.0) == 0.75         # m = 3

    def test_empty_stack_costs_nothing(self):
        s = _strategy()
        M = np.full((3, 5), -1, dtype=np.int32)
        cost = s._stack_costs(M, np.array([], dtype=np.int32), np.array([1.0]), np.array([1.0]), 0.0, None)
        assert (cost == 0).all()

    def test_empty_slot_row_is_never_a_blocker(self):
        assert MAX_ROWS > 0 and _index([], 1.0) == 0.0


class TestLiteratureStrategy:
    def test_places_validly_and_prefers_the_well_placed_stack(self):
        # stack (1,1) holds a box that leaves long after the new one; stack (1,2) a box that leaves earlier.
        later = _entry("LATE", 1, 1, 1, vessel_id="VSL007", departure_time="2025-01-09T10:00:00")
        early = _entry("EARLY", 1, 2, 1, departure_time="2025-01-04T18:00:00")
        yard = _yard([later, early])
        s = _strategy()
        s.initialize(LAYOUT, {"containers": [later, early]})
        pos = s.place_container(yard, _event())
        assert yard.is_position_valid(pos)
        assert (pos.bay, pos.row) != (1, 2)                 # never on top of the box that leaves first
