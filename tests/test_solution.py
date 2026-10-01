"""Tests for the expected-blocking strategy and its retrieval model."""

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from solution.my_strategy import ExpectedBlockingStrategy
from solution.retrieval_model import RetrievalModel
from solution.timeutil import hours
from src.event_reader import read_events
from src.models import Container, Event, Position
from src.simulator import Simulator
from src.yard_state import YardState

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LAYOUT = json.load(open(os.path.join(ROOT, "data", "yard_layout.json")))


def _yard(containers=()):
    yard = YardState(LAYOUT)
    yard.load_initial_state({"containers": list(containers)})
    return yard


def _entry(cid, bay, row, tier, **kw):
    e = {"container_id": cid, "position": {"block": "B01", "bay": bay, "row": row, "tier": tier},
         "size": 20, "weight_class": "MEDIUM", "vessel_id": "VSL001",
         "port_of_discharge": "PORT_01", "departure_time": "2025-01-05T16:25:49"}
    e.update(kw)
    return e


def _event(cid="NEW1", ts="2025-01-04T12:00:00", **kw):
    d = dict(event_id=1, timestamp=ts, type="DISCHARGE", container_id=cid, size=20,
             weight_class="MEDIUM", vessel_id="VSL001", port_of_discharge="PORT_01",
             departure_time="2025-01-05T16:25:49")
    d.update(kw)
    return Event(**d)


class TestRetrievalModel:
    def setup_method(self):
        self.m = RetrievalModel()

    def test_atoms_are_a_distribution(self):
        t, p = self.m.build_atoms("VSL001", "PORT_01", "HEAVY", "2025-01-05T16:25:49",
                                  "DISCHARGE", hours("2025-01-04T12:00:00"))
        assert len(t) == len(p) and all(x > 0 for x in p)
        assert abs(sum(p) - 1.0) < 1e-9

    def test_load_order_ports_then_weight(self):
        f = self.m._frac
        assert f("VSL001", "PORT_01", "HEAVY") < f("VSL001", "PORT_01", "MEDIUM") \
            < f("VSL001", "PORT_01", "LIGHT")
        assert f("VSL001", "PORT_01", "LIGHT") < f("VSL001", "PORT_03", "HEAVY")

    def test_truck_only_vessel_has_no_load_atoms(self):
        now = hours("2025-01-04T12:00:00")
        t, p = self.m.build_atoms("VSL019", "PORT_01", "LIGHT", "2025-01-09T00:00:00",
                                  "TRUCK_RECV", now)
        assert all(x > now for x in t)
        assert abs(sum(p) - 1.0) < 1e-9

    def test_online_update_moves_truck_rate(self):
        before = self.m.p_truck("VSL001")
        for _ in range(200):
            self.m.observe_retrieval("VSL001", "x", "TRUCK_DLVR", 0.0, 0.0)
        assert self.m.p_truck("VSL001") > before


class TestStrategy:
    def _strategy(self, initial):
        s = ExpectedBlockingStrategy()
        s.initialize(LAYOUT, {"containers": initial})
        return s

    def test_returns_valid_position(self):
        init = [_entry("C1", 1, 1, 1)]
        yard, s = _yard(init), self._strategy(init)
        ev = _event()
        s.on_event(ev)
        assert yard.is_position_valid(s.place_container(yard, ev))

    def test_prefers_stack_whose_top_leaves_later(self):
        # two stacks: top of (1,1) leaves in ~1 day, top of (1,2) leaves after rotation 3.
        soon = _entry("SOON", 1, 1, 1, departure_time="2025-01-05T16:25:49")
        late = _entry("LATE", 1, 2, 1, departure_time="2025-01-27T20:00:00")
        init = [soon, late]
        yard, s = _yard(init), self._strategy(init)
        # a bare yard has 1918 empty stacks; fill them so the choice is between the two
        for b, bi in yard.blocks.items():
            for bay in range(1, bi.bays + 1):
                for row in range(1, bi.rows + 1):
                    if yard.get_stack_height(b, bay, row) == 0:
                        yard.place_container(
                            Container(f"F{b}{bay}{row}", 20, "MEDIUM", "VSL019", "PORT_09",
                                      "2025-03-01T00:00:00"), Position(b, bay, row, 1))
        ev = _event(vessel_id="VSL001", departure_time="2025-01-05T16:25:49")
        s.on_event(ev)
        pos = s.place_container(yard, ev)
        assert yard.is_position_valid(pos)
        # never worse than sitting on the box that leaves before us
        assert not (pos.block == "B01" and pos.bay == 1 and pos.row == 1)

    def test_handles_ghost_entries_from_tier_gaps(self):
        # tier 2 present without tier 1 -> load_initial_state pads a '' ghost slot
        init = [_entry("C2", 3, 3, 2)]
        yard, s = _yard(init), self._strategy(init)
        assert yard.get_stack_height("B01", 3, 3) == 2
        for i in range(5):
            ev = _event(cid=f"N{i}")
            s.on_event(ev)
            pos = s.place_container(yard, ev)
            assert yard.is_position_valid(pos)
            yard.place_container(ev.to_container(), pos)

    def test_end_to_end_no_violations_and_beats_greedy(self):
        from src.baseline_greedy import GreedyStrategy
        events = read_events(os.path.join(ROOT, "data", "train", "events.jsonl"))[:2500]
        ini = json.load(open(os.path.join(ROOT, "data", "train", "initial_state.json")))
        res = {}
        for name, strat in (("ebs", ExpectedBlockingStrategy()), ("greedy", GreedyStrategy())):
            yard = YardState(LAYOUT)
            yard.load_initial_state(ini)
            strat.initialize(LAYOUT, ini)
            st = Simulator(yard, strat).run(events)
            assert st.hard_constraint_violations == 0 and st.errors == 0
            res[name] = st.reshuffles_per_retrieval
        assert res["ebs"] < res["greedy"]
