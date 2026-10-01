# Design: Expected-Blocking Stacking ("Yard Foresight")

## 1. Result

| Policy (reshuffles / retrieval) | Train | Test | Test reshuffles | Violations | Quant. score (test) |
|---|---|---|---|---|---|
| Greedy lowest-stack (given) | 0.787 | 0.769 | 7,416 | 0 | 11.3 / 40 |
| Paper index, median time frames (§2) | 0.794 | 0.805 | 7,761 | 0 | – |
| **Expected-blocking (submitted)** | **0.646** | **0.668** | **6,443** | **0** | **15.7 / 40** |

13.1 % fewer reshuffles than the baseline on test, 0 hard-constraint violations. The reference bands in `src/scoring.py` ("departure-aware ~0.30–0.40", "advanced ~0.10–0.20") are not reached; §6 shows why they look out of reach on this data (the same docstring quotes greedy at ~0.71; it measures 0.769 here). The test split was run more than once: the first run exposed a data quirk (§4), fixed as a robustness bug, and one modelling change found on train (15 dwell quantiles) was adopted afterwards. No parameter was chosen with test numbers; every re-run of the final code reproduces 6,443 reshuffles exactly, as does an independent re-implementation of the simulator rules.

## 2. Research basis

**Paper implemented:** Zweers, Bhulai & van der Mei (2020), *Optimizing pre-processing and relocation moves in the Stochastic Container Relocation Problem*, EJOR 283(3), 954–971 ([doi:10.1016/j.ejor.2019.11.067](https://doi.org/10.1016/j.ejor.2019.11.067)), building on Galle, Barnhart & Jaillet (2018) and Ku & Arthanari (2016). Each container has a *time frame*; order inside a frame is random; a container above a box with an earlier frame is relocated with probability 1, with probability m/(m+1) if m boxes beneath share its frame, and 0 if it is "well placed". `solution/literature.py` (`TimeFrameStrategy`) implements this index literally for arriving boxes: place on the stack where the new box's relocation probability is smallest. The paper's relocation and pre-processing phases do not exist here, so only its probability model applies.

**What I changed and why.** The index needs one known time frame per box, but here exit times are uncertain (truck pick-ups above all), so collapsing each box to a median frame scores 0.794 on train, no better than greedy. Summing expected blocking over the stack on the same frames gives 0.733; replacing frames by learned exit-time *distributions* (§3) gives 0.646. The submission therefore keeps the paper's objective, the expected relocations caused by the new box, and changes the information it runs on. The method was developed for this data and then related to this literature. Applying the paper's "at least one box beneath leaves first" probability to the distributions, instead of the sum, was worse (0.663): a relocated box lands on another stack and can block again, which the sum reflects better. Feng, Song & Li (2021, EJOR, *Smart stacking for import containers*) motivates the value of exit-order information; its MIP is not implemented.

## 3. Algorithm

For an arriving box *n* and candidate stack *s*, the expected reshuffles caused is

`cost(s) = Σ_{c ∈ s} P(T_n > T_c | c still in yard)`

where *T* is a box's random retrieval time. *n* goes to the non-full stack minimising `cost(s) + 0.03·height(s)`; the second term only breaks ties towards low stacks.

**Retrieval-time model** (`solution/retrieval_model.py`, fitted by `solution/fit.py` on train only): each box is a mixture of ≤ 18 atoms (time, probability).

* **Ship slot.** Loads follow ports ascending, then HEAVY → MEDIUM → LIGHT (99.8 % of consecutive loads respect it). Slot = `load_start + frac × window`, `frac` learned per (vessel, port, weight).
* **Rolled.** ~19 % of ship-bound boxes leave one call later; rate learned per vessel (0 % for VSL007+, 30–45 % for VSL001–006).
* **Truck.** ~28 % leave by TRUCK_DLVR; 15 evenly spaced empirical dwell quantiles per vessel (≥ 40 samples) or per arrival type. Truck-vs-ship is predictable only through the vessel (shuffled 5-fold CV AUC ≈ 0.72; port, weight and timing add nothing).
* **Survival conditioning.** Atoms in the past are dropped and mass renormalised; boxes with no future atom are re-estimated.
* **Online learning.** Every retrieval updates the vessel's truck/roll counts (Beta smoothing, prior strength 10).

**Implementation.** A NumPy mirror of the yard (heights, member rows, atom tables) scores all ~1,900 stacks in one broadcast pass, and is re-synchronised from `YardState` after any reshuffling retrieval, because the simulator re-stacks displaced boxes itself.

## 4. What the train data showed

* **Structured exits:** 72 % LOAD / 28 % TRUCK_DLVR; deterministic load order; vessel-specific truck rates (VSL003 0.52, VSL008 0.06). Ship-bound median dwell ≈ 17 h; truck dwell bimodal (1–2 days, tail to ~2 weeks).
* **Initial yard:** random layout, no empty stack, about half of adjacent pairs already inverted; ~39 % of its boxes never leave within the window.
* **Data traps:** ~13 % of retrieval events name containers not in the yard. The test initial state has 313 stacks with tier gaps that `load_initial_state` pads with "ghost" entries counting as height and as blockers; mirroring the yard from the JSON caused 87 invalid placements, so the strategy mirrors the live `YardState` and treats ghosts as never-leaving boxes.

## 5. Trade-offs and rejected alternatives (train)

| Alternative | Result | Why rejected |
|---|---|---|
| Sort by ETD only | 0.986 | Same-vessel boxes tie and are stacked in arbitrary port/weight order |
| Best-fit "waste" tie-breaks | ≥ 0.65 | Uncertainty dominates; reserving slots did not pay |
| Steering the simulator's re-stacking | 0.66 → 0.75 | Real effect (24 % of reshuffles involve a displaced box) but the heuristic hurt |
| Censoring-aware fit (competing risks) | 0.707 vs 0.659 | Score only counts in-window exits; observed-exit statistics match it better |
| Truck times weighted by gate hours | 0.649 | Slightly worse |
| Height tie-break 0.01 / 0.06 | 0.655 / 0.652 | 0.03 is best |
| MIP/CP, RL, sampled look-ahead | not built | Future arrivals unknown; poor cost/benefit against the information limit (§6) |

Adopted: 15 evenly spaced dwell quantiles instead of 7 (train 0.659 → 0.646, first-half/second-half hold-out 0.867 → 0.856).

## 6. Where the remaining reshuffles come from

Value-of-information runs on train (analysis only):

| Policy knows exactly… | Reshuffles / retrieval |
|---|---|
| nothing hidden (submission) | 0.646 |
| exit times of initial-yard boxes only | 0.558 |
| exit times of new arrivals only | 0.572 |
| every exit time | 0.415 |

70 % of train reshuffles (4,601 of 6,598) are retrievals of initial-yard boxes, about 1,900 of them blocked by other initial boxes, which no placement can change. On test the perfect-information policy reaches 0.409 (≈ 26.8 / 40), so the remaining gap is a prediction limit, chiefly truck pick-up timing, rather than a search limit. That 0.10–0.20 or even 0.30–0.40 is unreachable is an inference from these runs, not a proof.

## 7. Complexity per placement

* **Time:** `O(B · A · K)`, with B ≤ ~7k boxes in non-full stacks and A, K ≤ 18 atoms, in one vectorised pass, plus `O(block)` re-sync after a reshuffling retrieval. Measured ≈ 12 ms per placement (~2 min for the test split).
* **Space:** `O(S·T + N·K)`: 1,920 stacks × 5 tiers of ids plus atom tables for ≤ 14k boxes (~2 MB).

## 8. Reproduce

```bash
pip install -r requirements.txt
python -m solution.fit --data-dir data/train            # fit on train only
python -m src.run --strategy solution.my_strategy.ExpectedBlockingStrategy --data-dir data/test -o results/results.json
python -m pytest tests                                   # 41 tests
python -m tools.compare_literature --data train          # paper baseline vs submission
```

(Or double-click `run_project.command` / `run_project.bat` to run everything and open the dashboard.)
