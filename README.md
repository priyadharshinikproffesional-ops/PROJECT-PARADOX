# PROJECT PARADOX
### Counterfactual Debugging Laboratory — v2.0

An immersive, cinematic, interactive platform for simulating distributed software failures, tracing causal dependencies with core DSA algorithms, branching and replaying counterfactual timelines, and running a rule-based AI investigation sequence.

**Backend:** Python 3.14 Standard Library only — zero external dependencies.
**Frontend:** HTML5, Vanilla CSS (CSS Custom Properties, animations), Vanilla JavaScript.

---

## ⚡ Launch on Windows

```powershell
python server.py
```

Then open: **[http://localhost:8000](http://localhost:8000)**

---

## 🧪 Run Automated Tests

```powershell
python -m unittest discover tests -v
```

**38 tests, 4 test files, all passing:**
- `tests/test_dsa.py` — DirectedEventGraph (BFS, DFS, Topo Sort, Cycle Detection, O(1) Lookup), EventPriorityQueue (min-heap ordering, tie-breaking)
- `tests/test_simulator.py` — Faulty simulation detects double booking, corrected simulation prevents it, timeline branching diff, AI investigator phase 1 analysis
- `tests/test_api.py` — REST endpoints and AI engine status
- `tests/test_new_endpoints.py` — Tests for `step/prev`, `dsa/bfs`, `dsa/dfs`, `dsa/heap`, `investigate/step`, `fork`, `presentation`
- `tests/test_offline_fallback.py` — Resilience tests ensuring 100% offline rule-based operation when no LLM API key is present

---

## 🎬 What the Application Does

### The Scenario
**Paradox Express #101** has exactly **1 remaining seat** (`Seat 12A`). Two concurrent customers — **Alice** and **Bob** — attempt to book it simultaneously.

**Branch T-0 (Faulty):** No locking mechanism exists. Both read `AVAILABLE` simultaneously → both pay → both commit → **double booking**. Safety watchdog fires a `CRITICAL` invariant violation.

**Branch T-1 (Corrected, Counterfactual):** An atomic mutex lock on `Seat 12A` is injected before any availability check. Alice acquires it first, completes safely. Bob detects contention, waits, then finds the seat sold out. Zero violations.

---

## 🕹 Interactive Controls

### Time-Travel Playback
| Control | Description |
|---------|-------------|
| **⏮ Rewind** | Reset simulation to step 0 |
| **◀ Prev** | Step backward one event (`/api/step/prev`) |
| **▶ Play** | Auto-play at selected speed |
| **▶ Next** | Advance one event (`/api/step`) |
| **⏭ End** | Jump to final state |
| **SPEED slider** | 5 levels: ~2s → ~180ms per step |

### Branch & Fork
| Control | Description |
|---------|-------------|
| **T-0 ORIGINAL** | Switch to faulty timeline |
| **T-1 CORRECTED** | Switch to corrected timeline |
| **⑂ FORK HERE** | Fork from current step into Branch T-1 (`/api/fork`) |

---

## 📐 DSA Algorithms Implemented

All algorithms are backed by the Python engine. Results come from real API calls, not fabricated outputs.

### 1. Directed Acyclic Graph (DAG)
- Events as nodes, causal dependencies as directed edges
- Interactive SVG renderer with 3-lane layout (Alice, System, Bob)
- Click any node to select and inspect

### 2. Breadth-First Search (BFS) — `GET /api/dsa/bfs`
- **Blast Radius traversal** from any selected event
- Step-by-step animation: shows queue contents, discovered layers, and distances at each step
- Highlighted path propagated to DAG in real time

### 3. Depth-First Search (DFS) — `POST /api/dsa/dfs`
- **Causal ancestor chain** from a failure node back to root
- Step-by-step animation: call stack, visited set, and path built incrementally
- Divergence event identified at intersection of ancestor sets

### 4. Topological Sort (Kahn's Algorithm) — `POST /api/dsa/dfs`
- In-degree tracking with deterministic queue processing
- Step-by-step display: in-degree map, processing queue state, sorted order so far
- Cycle detection if a circular dependency is introduced

### 5. Min-Heap Event Priority Queue — `POST /api/dsa/heap`
- All events ordered by `(timestamp, priority, sequence_counter)` using Python `heapq`
- Full heap snapshot rendered as an interactive table
- Executed events struck through; root (next-to-process) highlighted

### 6. O(1) Hash Map Event Lookup
- Click any DAG node or event log entry
- Full event payload (id, timestamp, service, actor, status, metadata, state_delta) displayed immediately in the LOOKUP panel

### 7. Timeline Branching Tree
- T-0 (original) and T-1 (counterfactual) branches registered in TimelineTreeManager
- Compare panel shows: holders, violations, event count, charge amount, outcome
- Divergence events clickable to inspect their metadata payloads

---

## 🔬 AI Investigator (Rule-Based · No LLM)

The investigator runs a **6-phase evidence-driven sequence** backed by real graph analysis:

| Phase | Title | Real Data Used |
|-------|-------|---------------|
| 1 | TRACE DEPENDENCIES | `graph.topological_sort()`, DAG edge count |
| 2 | COLLECT EVIDENCE | BFS blast radius from root, anomalous event list |
| 3 | IDENTIFY ROOT CAUSE | DFS causal ancestors, `graph.trace_failure()`, divergence event |
| 4 | PROPOSE FIX | Counterfactual branch T-1 description and fork point |
| 5 | TEST FIX IN BRANCH T-1 | Actual corrected simulation event count and violation count |
| 6 | REPORT RESULT | Final verdict with concrete evidence from both branches |

**Clearly labelled: RULE-BASED · DETERMINISTIC · NO EXTERNAL LLM.**
No claim of RAG, vector embeddings, or external AI service is made.

Modes:
- **START INVESTIGATION** — initialise 6-phase session
- **NEXT PHASE** — step through one phase at a time
- **AUTO-RUN ALL** — run all 6 phases in sequence with 600ms delay

---

## 🎭 Presentation Mode (16-Step Guided Demo)

Click **▶ DEMO** in the top-right to enter guided presentation mode.

Steps automatically trigger real API calls:
1. Reset to faulty timeline
2–9. Step through the faulty simulation event-by-event
10. Run AI investigation phase 1
11. Rewind and switch to corrected branch (T-1)
12–16. Step through the corrected simulation to full verification

Click **EXIT DEMO** at any time to return to free exploration.

---

## 🗄 File Structure

```
PROJECT PARADOX/
├── server.py                    # Python 3.14 HTTP server + 14 REST endpoints
├── README.md
├── engine/
│   ├── __init__.py
│   ├── models.py                # Event, InvariantViolation, TimelineBranch dataclasses
│   ├── priority_queue.py        # Min-heap scheduler (heapq)
│   ├── graph.py                 # DAG + BFS + DFS + Kahn's topo sort + O(1) lookup
│   ├── simulator.py             # Railway reservation: faulty and corrected scenarios
│   ├── timeline_tree.py         # Branch registry and diff calculator
│   └── investigator.py          # Rule-based 6-phase heuristic investigator
├── static/
│   ├── index.html               # Cinematic dashboard HTML
│   ├── style.css                # Dark space aesthetic, animations, responsive grid
│   └── app.js                   # Full interactive client: playback, DSA viz, investigator
└── tests/
    ├── test_dsa.py              # 8 DSA algorithm unit tests
    ├── test_simulator.py        # 4 simulation + branching integration tests
    ├── test_api.py              # 7 original REST endpoint tests
    └── test_new_endpoints.py    # 15 new endpoint tests
```

---

## 📡 REST API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/api/status` | System health, active branch, step index |
| GET | `/api/timeline` | Branch list and T-0 vs T-1 comparison |
| GET | `/api/presentation` | 16-step presentation mode script |
| POST | `/api/simulate` | Full simulation (`mode: faulty\|corrected`) |
| POST | `/api/reset` | Reset playback to step 0 |
| POST | `/api/step` | Advance one event forward |
| POST | `/api/step/prev` | **NEW** Step one event backward |
| POST | `/api/dsa/trace` | Full DSA trace (topo + BFS + DFS causal) |
| POST | `/api/dsa/bfs` | **NEW** BFS step-by-step from a start node |
| POST | `/api/dsa/dfs` | **NEW** DFS step-by-step + topo sort steps |
| POST | `/api/dsa/heap` | **NEW** Min-heap snapshot of all events |
| POST | `/api/investigate` | Full investigator report + initialise session |
| POST | `/api/investigate/step` | **NEW** Single-phase step-through |
| POST | `/api/branch` | Switch active branch |
| POST | `/api/fork` | **NEW** Fork from current step into counterfactual branch |
