<div align="center">

<img src="web/public/brand/logo.png" width="96" alt="Yard Foresight logo" />

# Yard Foresight

**Probabilistic container placement that predicts when every box will leave, so the box you need is rarely buried.**

![Python](https://img.shields.io/badge/Python-3.9%2B-3776AB?logo=python&logoColor=white)
![NumPy](https://img.shields.io/badge/NumPy-vectorised-013243?logo=numpy&logoColor=white)
![pytest](https://img.shields.io/badge/tests-41%20passing-2ea44f?logo=pytest&logoColor=white)
![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black)
![Three.js](https://img.shields.io/badge/Three.js-r3f-000000?logo=threedotjs&logoColor=white)
![Groq](https://img.shields.io/badge/RAG-Groq%20LLM-f55036)

<img src="docs/screenshots/01-hero.jpg" width="900" alt="Yard Foresight dashboard" />

</div>

---

## Contents

1. [The problem](#1-the-problem)
2. [Results](#2-results)
3. [How it works (one minute)](#3-how-it-works-one-minute)
4. [Architecture](#4-architecture)
5. [Machine-learning and statistics concepts](#5-machine-learning-and-statistics-concepts)
6. [Research basis](#6-research-basis)
7. [Technology stack](#7-technology-stack)
8. [Screenshots](#8-screenshots)
9. [Run it](#9-run-it)
10. [Repository structure](#10-repository-structure)
11. [What did not work, and the honest limits](#11-what-did-not-work-and-the-honest-limits)
12. [Credits](#12-credits)

---

## 1. The problem

A port terminal stores containers in a yard of **10 blocks (9,600 slots, stacks up to 5 high)**. Containers **arrive** from ships (`DISCHARGE`) or trucks (`TRUCK_RECV`) and **leave** onto ships (`LOAD`) or trucks (`TRUCK_DLVR`). Only the top box of a stack can be lifted, so every box sitting above the one you need must be moved first: a **reshuffle**.

The task: for each arriving container, choose a slot (block, bay, row, tier) so that the yard needs as few reshuffles as possible over the next 20 days, without ever breaking a hard constraint. The data is 40 days of synthetic terminal events (~20k per split) plus the vessel schedule, from the DP World *Container Yard Placement Optimizer* hiring assessment. The full statement is in [`PROBLEM.md`](PROBLEM.md).

```
          new box ─┐
                   ▼
   ┌───┐        ┌───┐        A reshuffle happens when a box that leaves LATER
   │ 7 │        │ 2 │  ←──   sits above a box that leaves EARLIER.
   │ 3 │        │ 5 │        Good placement puts each box above boxes that
   │ 9 │        │ 8 │        leave after it.
   └───┘        └───┘
  stack A      stack B       (numbers = order of leaving)
```

## 2. Results

Test split (days 21–40, 19,508 events, run with the official simulator and scorer):

| Policy | Reshuffles / retrieval ↓ | Total reshuffles | Violations | Score / 40 |
|---|---:|---:|---:|---:|
| Random (given) | 0.842 | – | 0 | 10.0 |
| Greedy lowest-stack (given) | 0.769 | 7,416 | 0 | 11.3 |
| Paper index, Zweers et al. 2020 ([§6](#6-research-basis)) | 0.805 | 7,761 | 0 | – |
| **Yard Foresight (this repo)** | **0.668** | **6,443** | **0** | **15.7** |

* **13.1 % fewer reshuffles** than the greedy baseline on unseen test data, and zero constraint violations.
* Train split: 0.646 (greedy 0.787, random 0.888). Nothing was tuned on test; see [`docs/design.md`](docs/design.md) for how the test split was used.
* About **12 ms per placement** (≈ 2 minutes for the whole test split).

**How good could it get?** Value-of-information experiments (train) show the remaining gap is a *prediction* limit, not a search limit:

| The policy knows exactly… | Reshuffles / retrieval |
|---|---:|
| nothing hidden (this repo) | 0.646 |
| exit times of the initial-yard boxes only | 0.558 |
| exit times of new arrivals only | 0.572 |
| every exit time (perfect information) | 0.415 |

70 % of reshuffles come from the **random initial yard layout**, and about 1,900 of them are initial boxes blocking each other, which no placement decision can change. Even with perfect information the test score caps near 0.41 (≈ 26.8 / 40).

## 3. How it works (one minute)

For an arriving box *n* and every candidate stack *s*:

$$\text{cost}(s) \;=\; \sum_{c \in s} P\big(T_n > T_c \;\big|\; c \text{ still in the yard}\big) \;+\; 0.03\cdot \text{height}(s)$$

*T* is a container's **random** exit time. Each term is exactly the probability that the new box will have to be lifted off when container *c* leaves, so the sum is the **expected number of reshuffles** this placement causes. The box goes to the cheapest non-full stack; the small height term only breaks ties.

Everything difficult lives in predicting *T*. Each box gets a small **probability distribution of exit times** (a mixture of up to 18 "atoms"):

| Component | What the train data showed | How it is modelled |
|---|---|---|
| 🚢 **Ship slot** | ~72 % leave by `LOAD`, in a strict order: ports ascending, then HEAVY → MEDIUM → LIGHT (99.8 % of consecutive loads) | Position `frac` inside the vessel's load window, learned per (vessel, port, weight) |
| ↪️ **Rolled** | ~19 % of ship-bound boxes leave one vessel call late; 0 % for some vessels, 30–45 % for others | Per-vessel roll probability |
| 🚚 **Truck** | ~28 % leave by `TRUCK_DLVR` with a wide, bimodal dwell time | 15 evenly spaced empirical dwell quantiles per vessel |
| ⏳ **Survival** | A box still present after a predicted time did not leave then | Drop past atoms and renormalise |
| 🔁 **Online learning** | Rates drift between periods | Bayesian Beta-binomial updates after every retrieval |

## 4. Architecture

### 4.1 System overview

```mermaid
flowchart TB
    subgraph DATA["📦 Data (DP World assessment)"]
        L[yard_layout.json]
        S[vessel_schedule.json]
        TR[train/ events + initial_state]
        TE[test/ events + initial_state]
    end

    subgraph LEARN["🧠 Offline learning (train only)"]
        FIT[solution/fit.py<br/>load order · roll rates ·<br/>truck rates · dwell quantiles]
        P[(artifacts/params.json)]
    end

    subgraph POLICY["⚙️ Placement policy"]
        RM[RetrievalModel<br/>exit-time mixtures +<br/>Beta online updates]
        EBS[ExpectedBlockingStrategy<br/>NumPy yard mirror ·<br/>score ~1,900 stacks / decision]
        LIT[TimeFrameStrategy<br/>paper baseline]
    end

    subgraph SIM["🏗️ Simulator (given scaffold)"]
        RUN[src/run.py + simulator.py<br/>yard_state · scoring]
    end

    OUT[(results/*.json)]

    TR --> FIT --> P --> RM --> EBS
    S --> FIT
    S --> RM
    EBS <-->|place_container / on_event| RUN
    LIT <--> RUN
    L --> RUN
    TE --> RUN --> OUT

    subgraph WEB["🌐 Dashboard (web/)"]
        EXP[tools/export_replay.py] --> JSON[(public/data/*.json)]
        JSON --> APP[React + Three.js app<br/>replay · 3D port · charts]
        RAG[RAG chatbot<br/>BM25 + Groq LLM]
    end
    RUN --> EXP
    OUT --> RAG
```

### 4.2 One placement decision

```mermaid
sequenceDiagram
    autonumber
    participant Sim as Simulator
    participant Str as ExpectedBlockingStrategy
    participant Mod as RetrievalModel
    participant Np as NumPy mirror

    Sim->>Str: on_event(event)  (every event)
    Note over Str,Mod: LOAD / TRUCK_DLVR → Beta update of the vessel's truck / roll rates
    Sim->>Str: place_container(yard_state, event)
    Str->>Np: re-sync blocks touched by reshuffles
    Str->>Mod: build_atoms(vessel, port, weight, ETD, arrival type, now)
    Mod-->>Str: exit-time mixture (times, probs), at most 18 atoms
    Str->>Np: P(T_new > T_c) for every resident box (broadcast)
    Np-->>Str: expected reshuffles per stack + 0.03·height
    Str-->>Sim: Position(block, bay, row, tier) of the cheapest stack
    Sim->>Sim: validate hard constraints and place the box
```

### 4.3 Exit-time model for one container

```mermaid
flowchart TD
    A[Arriving container<br/>vessel · port · weight · ETD · arrival type] --> B{Vessel has<br/>ship calls?}
    B -- no --> T[Truck only]
    B -- yes --> C[P_truck from per-vessel<br/>Beta posterior]
    C -->|1 − P_truck| SH[Ship-bound]
    C -->|P_truck| T
    SH --> D{Label points to<br/>next call?}
    D -->|1 − P_roll| S1["Atom: load_start + frac × window<br/>(frac = port, weight order)"]
    D -->|P_roll| S2[Atom: same slot, one call later]
    T --> Q["15 atoms: now + dwell quantiles<br/>(per vessel or arrival type)"]
    S1 --> M[(Mixture of ≤ 18 atoms)]
    S2 --> M
    Q --> M
    M --> F[Survival filter: drop atoms<br/>already in the past, renormalise]
```

### 4.4 RAG chatbot ("Ask our GPT")

```mermaid
flowchart LR
    U[Browser<br/>ChatBot.tsx] -->|POST /api/chat<br/>question + history| V[Vite server middleware<br/>web/rag/plugin.ts]
    subgraph KB[Knowledge base, indexed at start-up]
        D1[README · PROBLEM.md]
        D2[docs/design.md]
        D3[web/rag/faq.md]
        D4[results/*.json]
    end
    KB -->|chunk by heading, ≤ 900 chars| IDX[(BM25 index)]
    V -->|top-6 passages| IDX
    V -->|system prompt + numbered passages| G[Groq API<br/>openai/gpt-oss-120b]
    G -->|token stream| V -->|sources + streamed answer| U
```

The API key stays on the server (`web/.env.local`, git-ignored); the browser only talks to `/api/chat`. Answers are grounded in the numbered passages, cite them as `[1]`, `[2]`, and the bot declines questions outside the project.

### 4.5 Evaluation protocol

```mermaid
flowchart LR
    TR[Train split<br/>days 1–20] --> F[Fit parameters]
    TR --> H[Tune on train +<br/>first-half/second-half hold-out]
    F --> POL[Frozen policy]
    H --> POL
    POL --> TE[Test split<br/>days 21–40]
    TE --> R[results/results.json<br/>0.668 · 0 violations]
    TR -.-> O[Oracle / value-of-information<br/>experiments, analysis only]
```

## 5. Machine-learning and statistics concepts

This is a **probabilistic decision-making** system rather than a deep-learning one. The data is small, structured and mostly explained by a few mechanisms (load order, vessel behaviour, truck dwell), so a transparent statistical model was the right tool. **It uses NumPy; no PyTorch, TensorFlow or scikit-learn model is used.**

| Concept | Where it is used |
|---|---|
| **Decision theory: minimising expected cost (Bayes action)** | Each box goes to the stack with the lowest *expected* number of reshuffles, not the lowest worst case. |
| **Probabilistic modelling with mixtures** | Each container's exit time is a discrete mixture (ship slot, rolled slot, truck-dwell atoms). |
| **Empirical quantile estimation** | Truck dwell times are summarised by 15 evenly spaced quantiles per vessel (an empirical CDF), which beat 7 uneven ones. |
| **Bayesian inference with conjugate priors** | Truck and roll rates are Beta-binomial posteriors (prior strength 10), shrinking sparse vessels toward the global rate. |
| **Online / sequential learning** | Every retrieval updates the posteriors, so the model adapts to drift between periods without retraining. |
| **Survival analysis** | Atoms in the past are removed and mass renormalised (conditioning on survival). A censoring-aware competing-risks fit (Aalen–Johansen) was tested and rejected because the score only counts in-window exits. |
| **Classification evaluation** | Whether a box leaves by truck is predictable only through the vessel: shuffled 5-fold cross-validated AUC ≈ 0.72; port, weight and timing features add nothing. An early unshuffled split wrongly suggested AUC ≤ 0.5 (a time-leakage lesson, documented). |
| **Model selection and validation** | Train-only tuning, a first-half/second-half temporal hold-out, ablations and a paper baseline; test used only for the final report. |
| **Value of information / oracle analysis** | Re-running the policy with hidden information revealed quantifies how much of the gap is prediction versus policy. |
| **Vectorised computation** | All ~1,900 stacks are scored with NumPy broadcasting in one pass (`O(B·A·K)`, ≈ 12 ms). |
| **Retrieval-augmented generation (RAG)** | BM25 (Okapi, k1 = 1.4, b = 0.75) retrieval over heading-scoped chunks, grounded prompting with citations, streamed LLM output. |

**Why not deep learning?** The limiting information is *when a truck will arrive*, and no available feature predicts it beyond the vessel. A neural network would learn the same per-vessel rates with less transparency; the value-of-information table above shows the ceiling is set by missing information, not by model capacity.

## 6. Research basis

* **Implemented paper:** B. G. Zweers, S. Bhulai, R. D. van der Mei (2020). *Optimizing pre-processing and relocation moves in the Stochastic Container Relocation Problem.* European Journal of Operational Research 283(3), 954–971. [doi:10.1016/j.ejor.2019.11.067](https://doi.org/10.1016/j.ejor.2019.11.067)
  * Model: each container has a time frame, retrieval order inside a frame is random, and a box above an earlier-frame box is relocated with probability 1 (m/(m+1) if m boxes beneath share its frame; 0 if "well placed").
  * Implemented literally as `TimeFrameStrategy` in [`solution/literature.py`](solution/literature.py), with unit tests in [`tests/test_literature.py`](tests/test_literature.py), applied to arriving boxes.
* **Finding:** with one median time frame per box the paper's index scores 0.805 on test, no better than greedy, because exit times here are genuinely uncertain. Yard Foresight keeps the paper's **objective** (expected relocations caused by the new box) and replaces discrete frames with **learned exit-time distributions**, reaching 0.668. The method was developed for this data and then related to this literature.
* **Background:** Galle, Barnhart & Jaillet (2018), the Stochastic Container Relocation Problem; Ku & Arthanari (2016, EJOR), expected reshuffling index; Feng, Song & Li (2021, EJOR), *Smart stacking for import containers using customer information* (value of exit-order information; not implemented).

```bash
python -m tools.compare_literature --data train   # paper baseline vs. submission
```

## 7. Technology stack

| Layer | Technologies |
|---|---|
| **Optimisation and ML** | Python 3.9+, NumPy (vectorised scoring, statistics), standard library |
| **Testing** | pytest (41 tests: model invariants, ghost slots, constraint validity, paper index, head-to-head vs. greedy) |
| **Simulation** | DP World assessment scaffold: event reader, yard state manager, simulator, scorer (`src/`) |
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS v4, Framer Motion, Lenis smooth scroll, lucide-react icons |
| **3D** | three.js, @react-three/fiber, @react-three/drei (instanced container meshes, Water shader, photo-textured port scene) |
| **Charts** | Hand-built SVG components (no chart library) |
| **AI assistant** | Vite server middleware (Node 18+), BM25 retrieval, Groq API (`openai/gpt-oss-120b`), streamed responses |
| **Tooling** | Launchers for macOS (`run_project.command`) and Windows (`run_project.bat`) |

## 8. Screenshots

| | |
|---|---|
| ![Hero](docs/screenshots/01-hero.jpg) **Hero** with live KPIs | ![Solution](docs/screenshots/02-solution-cards.jpg) **Solution** overview cards |
| ![Problem demo](docs/screenshots/03-problem-demo.jpg) **Interactive demo**: arrival order vs. foresight | ![Data insights](docs/screenshots/04-data-insights.jpg) **Train-data insights** |
| ![Dwell and vessels](docs/screenshots/05-data-dwell-vessels.jpg) **Truck dwell and per-vessel behaviour** | ![Gate rhythm](docs/screenshots/06-data-rhythm.jpg) **Gate and berth rhythm** |
| ![Equation](docs/screenshots/07-algorithm-equation.jpg) **The scoring rule** | ![Stepper](docs/screenshots/08-algorithm-stepper.jpg) **Algorithm stepper** (Learn → Predict → Score → Place → Adapt) |
| ![Replay heat-map](docs/screenshots/09-replay-heatmap.jpg) **20-day replay**, baseline vs. Yard Foresight | ![3D port](docs/screenshots/10-replay-3d-port.jpg) **3D port** with photo-textured containers |
| ![Results](docs/screenshots/11-results.jpg) **Measured results** and oracle experiments | ![Deliverables](docs/screenshots/12-deliverables.jpg) **Deliverables and honest limits** |
| ![CTA](docs/screenshots/13-cta.jpg) **Evidence band** | ![Chatbot](docs/screenshots/15-chatbot.jpg) **RAG chatbot**, full-screen glass UI |

## 9. Run it

**One click:** double-click `run_project.command` (macOS) or `run_project.bat` (Windows). It installs dependencies, runs the 41 tests, runs the strategy on the test split (≈ 2 min) and opens the dashboard at http://localhost:5173. It needs Python 3.9+ and Node.js 18+.

**Manually:**

```bash
pip install -r requirements.txt

# fit the exit-time model on TRAIN only (already fitted in solution/artifacts/)
python -m solution.fit --data-dir data/train

# run on the test split with the official simulator and scorer
python -m src.run --strategy solution.my_strategy.ExpectedBlockingStrategy --data-dir data/test -o results/results.json

# tests
python -m pytest tests

# dashboard (re-export replay data, then start the site)
python -m tools.export_replay
cd web && npm install && npm run dev
```

**Chatbot:** copy `web/.env.example` to `web/.env.local` and add a Groq API key (free at [console.groq.com](https://console.groq.com)). Without a key the rest of the site works and the chat shows a "not configured" message. The chat runs only under `npm run dev` / `npm run preview`, because it needs the server-side middleware.

## 10. Repository structure

```
├── solution/                  # ← the submission
│   ├── my_strategy.py         # ExpectedBlockingStrategy: NumPy mirror + expected-reshuffle scoring
│   ├── retrieval_model.py     # exit-time mixtures, Beta online updates, survival filter
│   ├── fit.py                 # learns load order, roll/truck rates, dwell quantiles (train only)
│   ├── literature.py          # Zweers et al. (2020) time-frame index (paper baseline)
│   └── artifacts/             # fitted params.json + vessel schedule copy
├── docs/
│   ├── design.md              # design document: algorithm, trade-offs, data analysis, complexity
│   ├── screenshots/           # dashboard screenshots used in this README
│   └── ASSIGNMENT_SCAFFOLD_README.md   # original scaffold instructions
├── results/                   # test output (results.json), greedy + paper baselines
├── tests/                     # 41 pytest tests
├── tools/                     # tuning, paper comparison, replay export for the dashboard
├── web/                       # React + Three.js dashboard and RAG chatbot
│   ├── src/components/        # Hero, ProblemDemo, DataInsights, Algorithm, Replay, YardScene, ChatBot …
│   ├── rag/                   # plugin.ts (BM25 + Groq middleware), faq.md (knowledge base)
│   └── public/                # replay data, photos, textures, logo
├── src/                       # assessment scaffold: simulator, yard state, scoring, baselines
├── data/                      # assessment data: layout, vessel schedule, train/test events
├── PROBLEM.md                 # assessment problem statement
└── run_project.command / .bat # one-click launchers
```

## 11. What did not work, and the honest limits

| Idea (train, reshuffles / retrieval) | Result |
|---|---:|
| Sort by departure time only | 0.986 (worse than greedy) |
| Best-fit "waste" tie-breaks | ≥ 0.65 |
| Steering where the simulator re-stacks displaced boxes | 0.66 → 0.75 |
| Censoring-aware competing-risks fit | 0.707 |
| Paper's "at least one box beneath leaves first" probability on the learned mixtures | 0.663 |
| Weighting truck pick-ups by gate hours | 0.649 |
| Other height tie-breaks (0.01 / 0.06) | 0.655 / 0.652 |
| **Adopted:** 15 evenly spaced dwell quantiles instead of 7 | 0.659 → **0.646** |

* The scaffold's reference bands ("departure-aware ~0.30–0.40", "advanced ~0.10–0.20") are not reached. On this data even perfect knowledge of every exit time gives ≈ 0.41 on test, so those bands look unreachable here. That is an inference from experiments, not a proof.
* The test split was run more than once: a robustness fix (ghost tier-gap entries in the test initial state) and one train-validated modelling change. No parameter was chosen with test numbers.
* The chatbot answers only from project documents and can still make mistakes; [`docs/design.md`](docs/design.md) is the source of truth.

## 12. Credits

* **Problem, data and simulator scaffold:** DP World *Container Yard Placement Optimizer* hiring assessment (`PROBLEM.md`, `data/`, `src/`, `validate_submission.sh`). This is an independent candidate project, not an official DP World product, and it uses no DP World branding or imagery.
* **Photography and textures:** free-licence [Unsplash](https://unsplash.com) images, credited individually in the site footer ([`web/src/components/Media.tsx`](web/src/components/Media.tsx)).
* **Papers:** see [§6](#6-research-basis).

<div align="center"><sub>Built by Rajdeep Bandyopadhaya · 2026</sub></div>
