"""Compare fitted parameter files on a split.  python -m tools.compare_params train a.json b.json"""
import json, sys
from multiprocessing import Pool

from solution.my_strategy import ExpectedBlockingStrategy
import solution.retrieval_model as rm
from src.event_reader import read_events
from src.simulator import Simulator
from src.yard_state import YardState


def run(args):
    split, params = args
    l = json.load(open("data/yard_layout.json"))
    i = json.load(open(f"{split}/initial_state.json"))
    ev = read_events(f"{split}/events.jsonl")
    y = YardState(l); y.load_initial_state(i)

    class S(ExpectedBlockingStrategy):
        def initialize(self, a, b):
            super().initialize(a, b)
            self.model = rm.RetrievalModel(params_path=params)

    s = S(); s.initialize(l, i)
    st = Simulator(y, s).run(ev)
    return split, params, round(st.reshuffles_per_retrieval, 4), st.hard_constraint_violations


if __name__ == "__main__":
    split = sys.argv[1]
    with Pool(min(4, len(sys.argv) - 2)) as p:
        for r in p.imap(run, [(split, f) for f in sys.argv[2:]]):
            print(r, flush=True)
