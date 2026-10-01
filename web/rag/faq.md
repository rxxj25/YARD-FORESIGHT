# Yard Foresight project FAQ

## What is this project
Yard Foresight is an independent candidate submission for the DP World "Container Yard Placement Optimizer" hiring assessment. It is not an official DP World website and uses no DP World branding or imagery. The task: decide where each arriving container (DISCHARGE from ships, TRUCK_RECV from the gate) is placed in a 10-block yard (9,600 slots, 5 tiers) so that later retrievals (LOAD to ships, TRUCK_DLVR to trucks) need as few reshuffles as possible.

## Headline results
On the test split (days 21-40, 19,508 events) the submitted strategy makes 6,443 reshuffles over 9,647 retrievals, i.e. 0.6679 reshuffles per retrieval, with 0 hard-constraint violations, 0 placement failures and 0 errors. The quantitative score is 15.7 / 40 (5.7 / 30 for reshuffles plus 10 / 10 for zero violations). The given greedy lowest-stack baseline scores 0.7687 (11.3 / 40), so the submission makes about 13% fewer reshuffles. On the train split the submission scores 0.6464.

## Why the score is not higher
About 70% of reshuffles on train (4,601 of 6,598) happen when containers from the random initial yard layout are retrieved, and roughly 1,900 of those come from initial boxes blocking each other, which no placement decision can change. Even a policy that knew every exit time exactly would reach only about 0.409 on test (about 26.8 / 40). These are hypothetical what-if numbers that require perfect knowledge the strategy does NOT have: knowing every initial-yard box's exact exit time would give 0.558 on train, and knowing every new arrival's exact exit time would give 0.572. With the information actually available the submission reaches 0.646 on train and 0.668 on test. Getting above 20 / 40 would need information the data does not contain, such as exact truck pick-up times.

## Algorithm in one paragraph
Expected-blocking stacking: for each arriving box, every non-full stack is scored by the expected number of reshuffles the placement would cause, the sum over boxes already in the stack of the probability that the new box leaves later than that box, plus a tiny 0.03 x height tie-break. Each box's exit time is a learned probability mixture: a ship-slot atom (loads follow ports ascending then HEAVY, MEDIUM, LIGHT), a rolled-to-next-call atom, and 15 truck-dwell quantile atoms. Rates are learned per vessel on train and updated online with Beta smoothing (prior strength 10). All stacks are scored in one NumPy pass, about 12 ms per placement.

## Research paper
The assessment asks for a recent research paper. The project relates to Zweers, Bhulai and van der Mei (2020), "Optimizing pre-processing and relocation moves in the Stochastic Container Relocation Problem", European Journal of Operational Research 283(3), 954-971, building on Galle, Barnhart and Jaillet (2018) and Ku and Arthanari (2016). The paper's time-frame relocation index is implemented literally in solution/literature.py (TimeFrameStrategy). On its own it scores 0.794 on train and 0.805 on test, no better than greedy, because it needs a known time frame per box. The submission keeps the paper's objective (expected relocations caused by the new box) and replaces the time frames with learned exit-time distributions, which reaches 0.668 on test. The method was developed independently and then related to this literature. Feng, Song and Li (2021, EJOR, "Smart stacking for import containers using customer information") is cited for the value of exit-order information; its MIP is not implemented.

## How to run the project
Install: pip install -r requirements.txt (numpy, pytest). Fit parameters on train: python -m solution.fit --data-dir data/train. Run the strategy on test: python -m src.run --strategy solution.my_strategy.ExpectedBlockingStrategy --data-dir data/test -o results/results.json (about 2 minutes). Run tests: python -m pytest tests (41 tests). Compare with the paper baseline: python -m tools.compare_literature --data train. Website: cd web, npm install, npm run dev, then open http://localhost:5173.

## Deliverables and files
solution/my_strategy.py (the strategy), solution/retrieval_model.py (exit-time model), solution/fit.py (fitting on train), solution/literature.py (paper baseline), docs/design.md (design document), results/results.json (test output), results/literature_baselines.json, tests/ (41 unit tests), tools/ (tuning, comparison, replay export) and web/ (this website).

## The website
Sections: the problem demo (stacking with and without foresight), terminal data insights, the algorithm stepper (Learn, Predict, Score, Place, Adapt), a live replay of the 20 test days with a heat-map and a 3D port scene, results, and deliverables. Photographs are free-licence Unsplash images credited in the footer. This chatbot answers from the project documents only.

## Things tried and rejected
Best-fit tie-breaks, arrival-type-specific truck and roll rates, censoring-aware fitting, a horizon cutoff, steering where the simulator re-stacks reshuffled boxes, weighting truck pick-ups by gate hours (0.6491 vs 0.6464 on train), other height tie-break values (0.6515 and 0.6549), and the paper's at-least-once relocation probability on the learned distributions (0.663). One refinement was adopted: 15 evenly spaced truck-dwell quantiles instead of 7.

## Honesty notes
The test split was run more than once: the first run exposed a bug with ghost entries in the initial yard, and one modelling change was adopted later. No parameter was chosen using test numbers; all tuning used the train split.
