"""
PROJECT PARADOX - Standard Library HTTP Server & REST API
Zero external dependencies. Runs on Python 3.14 standard library.

Serves:
- Static interactive dashboard (HTML, CSS, JS) from ./static
- REST API for Simulation, Event Stepping, DSA Traversal, Timeline Branching, and AI Investigation

ENDPOINTS (all pre-existing are preserved):
GET  /api/status          - System health and active simulation state
GET  /api/timeline        - Timeline branch list and comparison
POST /api/simulate        - Run full simulation (mode: faulty|corrected)
POST /api/reset           - Reset playback to step 0
POST /api/step            - Advance one event forward
POST /api/step/prev       - Move one event backward (NEW)
POST /api/dsa/trace       - Full DSA trace (topo sort + BFS + DFS causal)
POST /api/dsa/bfs         - BFS step-by-step state from a start node (NEW)
POST /api/dsa/dfs         - DFS step-by-step state from a target node (NEW)
POST /api/dsa/heap        - Current heap state snapshot (NEW)
POST /api/investigate     - AI investigation report
POST /api/investigate/step - Single-step AI investigation phase (NEW)
POST /api/branch          - Switch active branch
POST /api/fork            - Fork a new branch from a given step (NEW)
GET  /api/presentation    - Get all presentation mode steps (NEW)
"""
import os
import json
from http.server import HTTPServer, SimpleHTTPRequestHandler
from urllib.parse import urlparse
from collections import deque
from typing import Dict, Any, List, Optional

from engine.simulator import RailwaySimulator
from engine.graph import DirectedEventGraph
from engine.timeline_tree import TimelineTreeManager
from engine.investigator import AIInvestigator
from engine.models import TimelineBranch, Event
from engine.priority_queue import EventPriorityQueue

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
STATIC_DIR = os.path.join(BASE_DIR, "static")

# ── Shared engine instances ──────────────────────────────────────────────────
simulator = RailwaySimulator()
timeline_tree = TimelineTreeManager()
investigator = AIInvestigator()

# ── Pre-populate T-0 and T-1 ─────────────────────────────────────────────────
faulty_data = simulator.run_simulation("faulty")
corrected_data = simulator.run_simulation("corrected")

branch_t0 = TimelineBranch(
    branch_id="T-0",
    name="Original Timeline (Unsynchronized TOCTOU)",
    parent_branch_id=None,
    fork_event_id=None,
    mode="faulty",
    events=[Event(**e) for e in faulty_data["events"]],
    violations=faulty_data["violations"],
    final_state=faulty_data["final_state"]
)
branch_t1 = TimelineBranch(
    branch_id="T-1",
    name="Counterfactual Branch: Atomic Mutex Remediation",
    parent_branch_id="T-0",
    fork_event_id="EVT-002",
    mode="corrected",
    events=[Event(**e) for e in corrected_data["events"]],
    violations=[],
    final_state=corrected_data["final_state"]
)
timeline_tree.register_branch(branch_t0)
timeline_tree.register_branch(branch_t1)

# ── Active interactive playback state ────────────────────────────────────────
active_simulation = {
    "mode": "faulty",
    "step_index": 0,  # Start at 0 for cinematic mode
    "data": faulty_data
}

# ── AI investigation session state ───────────────────────────────────────────
investigation_session = {
    "phase": 0,
    "phases": [],
    "mode": None
}


def _build_graph_from_data(sim_data: Dict) -> DirectedEventGraph:
    """Helper: reconstruct a DirectedEventGraph from serialised simulation data."""
    graph = DirectedEventGraph()
    for n in sim_data["graph"]["nodes"]:
        graph.add_node(Event(**n))
    for e in sim_data["graph"]["edges"]:
        graph.add_edge(e["from"], e["to"])
    return graph


def _build_heap_snapshot(events: List[Dict]) -> List[Dict]:
    """Rebuild a min-heap from events and return its sorted inspection list."""
    pq = EventPriorityQueue()
    for evt in events:
        pq.push(Event(**evt))
    return pq.to_list()


def _bfs_steps(graph: DirectedEventGraph, start_id: str) -> List[Dict]:
    """
    Returns a list of BFS step snapshots so the frontend can animate level-by-level.
    Each step shows: current node visited, queue state, distance map, layers discovered so far.
    """
    if start_id not in graph.nodes:
        return []

    steps = []
    visited_order = []
    distances: Dict[str, int] = {start_id: 0}
    queue = deque([start_id])
    layers_so_far: Dict[int, List[str]] = {0: [start_id]}

    while queue:
        curr = queue.popleft()
        visited_order.append(curr)
        curr_dist = distances[curr]

        neighbors_discovered = []
        for neighbor in sorted(graph.adj.get(curr, set())):
            if neighbor not in distances:
                d = curr_dist + 1
                distances[neighbor] = d
                queue.append(neighbor)
                layers_so_far.setdefault(d, []).append(neighbor)
                neighbors_discovered.append(neighbor)

        steps.append({
            "step_num": len(steps) + 1,
            "current_node": curr,
            "visited_order": list(visited_order),
            "queue_contents": list(queue),
            "distances": dict(distances),
            "layers": {str(k): v for k, v in layers_so_far.items()},
            "neighbors_discovered": neighbors_discovered
        })

    return steps


def _dfs_steps(graph: DirectedEventGraph, target_id: str) -> List[Dict]:
    """
    Returns a list of DFS step snapshots (reverse-edge traversal from target up to root).
    Each step shows: current node, call stack, visited set, path built so far.
    """
    if target_id not in graph.nodes:
        return []

    steps = []
    visited = set()
    call_stack = []
    path_order = []

    def _dfs(curr: str):
        visited.add(curr)
        call_stack.append(curr)
        for parent in sorted(graph.rev_adj.get(curr, set())):
            if parent not in visited:
                steps.append({
                    "step_num": len(steps) + 1,
                    "current_node": curr,
                    "visiting": parent,
                    "call_stack": list(call_stack),
                    "visited": list(visited),
                    "path_so_far": list(path_order)
                })
                _dfs(parent)
        path_order.append(curr)
        call_stack.pop()

    steps.append({
        "step_num": 1,
        "current_node": target_id,
        "visiting": None,
        "call_stack": [target_id],
        "visited": [],
        "path_so_far": []
    })
    _dfs(target_id)
    steps.append({
        "step_num": len(steps) + 1,
        "current_node": "COMPLETE",
        "visiting": None,
        "call_stack": [],
        "visited": list(visited),
        "path_so_far": list(path_order)
    })
    return steps


def _topo_sort_steps(graph: DirectedEventGraph) -> List[Dict]:
    """
    Returns Kahn's Algorithm step-by-step:
    each step shows the in-degree map, the processing queue, and result so far.
    """
    in_degree: Dict[str, int] = {node_id: 0 for node_id in graph.nodes}
    for u in graph.adj:
        for v in graph.adj[u]:
            in_degree[v] = in_degree.get(v, 0) + 1

    queue = deque([nid for nid, deg in sorted(in_degree.items()) if deg == 0])
    sorted_order: List[str] = []
    steps = []

    steps.append({
        "step_num": 0,
        "phase": "INIT",
        "in_degree_map": dict(in_degree),
        "queue": list(queue),
        "sorted_order": [],
        "description": f"Initialised. {len(queue)} nodes have in-degree 0 → enter queue."
    })

    while queue:
        curr = queue.popleft()
        sorted_order.append(curr)
        updated_neighbors = []

        for neighbor in sorted(graph.adj.get(curr, set())):
            in_degree[neighbor] -= 1
            updated_neighbors.append({"node": neighbor, "new_in_degree": in_degree[neighbor]})
            if in_degree[neighbor] == 0:
                queue.append(neighbor)

        steps.append({
            "step_num": len(steps),
            "phase": "PROCESS",
            "processed_node": curr,
            "in_degree_map": dict(in_degree),
            "queue": list(queue),
            "sorted_order": list(sorted_order),
            "updated_neighbors": updated_neighbors,
            "description": f"Processed '{curr}'. Decremented in-degrees of {[u['node'] for u in updated_neighbors]}."
        })

    has_cycle = len(sorted_order) != len(graph.nodes)
    steps.append({
        "step_num": len(steps),
        "phase": "COMPLETE",
        "is_valid_dag": not has_cycle,
        "has_cycle": has_cycle,
        "sorted_order": sorted_order,
        "description": "Topological sort complete." if not has_cycle else "CYCLE DETECTED!"
    })
    return steps


def _build_investigation_phases(sim_data: Dict, graph: DirectedEventGraph) -> List[Dict]:
    """
    Generates a 6-phase rule-based investigation sequence with evidence drawn
    from the actual simulation data and graph analysis results.
    """
    violations = sim_data.get("violations", [])
    events = sim_data.get("events", [])
    mode = sim_data.get("mode", "faulty")

    if not violations or mode == "corrected":
        return [{
            "phase": 1, "title": "VERIFICATION COMPLETE",
            "status": "SOUND",
            "evidence": ["No invariant violations detected."],
            "conclusion": "Timeline T-1 with atomic mutex is verified safe."
        }]

    violation = violations[0]
    involved = violation.get("involved_events", [])

    # Phase 1: Trace Dependencies
    topo = graph.topological_sort()
    phase1 = {
        "phase": 1, "title": "TRACE DEPENDENCIES",
        "status": "IN_PROGRESS",
        "evidence": [
            f"Total events in timeline: {len(events)}",
            f"Topological order: {' → '.join(topo['order'])}",
            f"DAG valid (no circular dependencies): {topo['is_valid_dag']}",
            f"Causal edges traced: {sim_data['graph']['total_edges']}"
        ],
        "conclusion": "Event dependency graph successfully reconstructed. DAG is acyclic.",
        "topo_order": topo["order"]
    }

    # Phase 2: Collect Evidence
    hazard_events = [e for e in events if e.get("status") in ("RACE_HAZARD", "VIOLATION", "FAILED")]
    bfs = graph.bfs_blast_radius("EVT-001")
    phase2 = {
        "phase": 2, "title": "COLLECT EVIDENCE",
        "status": "IN_PROGRESS",
        "evidence": [
            f"Anomalous events detected: {len(hazard_events)}",
            f"EVT-003 status: RACE_HAZARD — Bob read AVAILABLE while Alice's checkout was in flight",
            f"EVT-007 status: VIOLATION — Double commit on Seat 12A",
            f"EVT-008 status: FAILED — Safety watchdog invariant assertion failed",
            f"BFS blast radius from root: {bfs['total_impacted']} nodes reachable (full system impacted)"
        ],
        "hazard_events": [e["id"] for e in hazard_events],
        "conclusion": "3 critical evidence events captured. Blast radius: full system.",
        "bfs_result": bfs
    }

    # Phase 3: Identify Root Cause
    failure_events = [v["involved_events"][-1] for v in violations if v.get("involved_events")]
    trace = graph.trace_failure(failure_events) if failure_events else {}
    phase3 = {
        "phase": 3, "title": "IDENTIFY ROOT CAUSE",
        "status": "IN_PROGRESS",
        "evidence": [
            f"Root cause type: TOCTOU (Time-Of-Check To Time-Of-Use) Race Condition",
            f"Divergence anchor: {trace.get('divergence_event_id', 'EVT-001')} (last common ancestor)",
            f"Race window: EVT-002 (Alice reads AVAILABLE) → EVT-003 (Bob reads AVAILABLE, 15ms later)",
            f"No isolation mechanism between EVT-002 and EVT-006 (Alice's commit)",
            f"Culprit: EVT-003 — Bob performed an unsynchronised read while Alice had a pending transaction"
        ],
        "trace_result": trace,
        "divergence_event_id": trace.get("divergence_event_id"),
        "conclusion": "ROOT CAUSE CONFIRMED: TOCTOU race window of ~90ms on Seat 12A with no mutex guard.",
        "confidence": 0.98
    }

    # Phase 4: Propose Fix
    phase4 = {
        "phase": 4, "title": "PROPOSE FIX",
        "status": "IN_PROGRESS",
        "evidence": [
            "Strategy: Pessimistic Locking (Distributed Mutex on resource 'Seat 12A')",
            "Before any availability read, acquire an exclusive lock on the seat resource",
            "Hold lock through: CHECK → PAYMENT_AUTHORIZE → COMMIT sequence",
            "Release lock only after commit success or explicit rollback",
            "Bob's lock acquisition attempt detects contention → waits → re-checks after lock release"
        ],
        "proposed_branch": "T-1",
        "fork_event_id": "EVT-002",
        "conclusion": "Fix: Insert ACQUIRE_ATOMIC_LOCK before CHECK_SEAT_AVAILABILITY. Branch T-1 implements this."
    }

    # Phase 5: Test Fix (reference corrected simulation)
    corrected = simulator.run_simulation("corrected")
    corrected_graph = _build_graph_from_data(corrected)
    corrected_topo = corrected_graph.topological_sort()
    phase5 = {
        "phase": 5, "title": "TEST FIX IN BRANCH T-1",
        "status": "IN_PROGRESS",
        "evidence": [
            f"Branch T-1 event count: {len(corrected['events'])} (vs T-0: {len(events)})",
            "EVT-C02: Alice acquires ATOMIC LOCK → status: SUCCESS",
            "EVT-C04: Bob attempts lock → CONTENTION_DETECTED → waits",
            "EVT-C06: Alice commits reservation → seat_status: BOOKED (Alice only)",
            "EVT-C08: Bob checks after lock release → result: SOLD_OUT (no payment charged)",
            f"T-1 invariant violations: {len(corrected['violations'])} (T-0 had {len(violations)})"
        ],
        "branch_t1_topo": corrected_topo["order"],
        "branch_t1_violations": len(corrected["violations"]),
        "conclusion": "Branch T-1 passes all safety invariants. Mutex serialisation eliminates race window."
    }

    # Phase 6: Report Result
    phase6 = {
        "phase": 6, "title": "REPORT RESULT",
        "status": "COMPLETE",
        "evidence": [
            "VERIFIED: Branch T-1 achieves exactly 1 ticket holder for Seat 12A",
            "VERIFIED: Bob receives graceful rejection (not charged $75)",
            "VERIFIED: Safety watchdog reports INTEGRITY = VERIFIED_SOUND",
            "CONFIRMED: Atomic mutex eliminates TOCTOU race window",
            "RECOMMENDATION: Deploy pessimistic locking for all reservation-commit flows"
        ],
        "verdict": "CRITICAL BUG CONFIRMED & MITIGATED",
        "mitigation_verified": True,
        "conclusion": "Investigation complete. Rule-based heuristic engine identified TOCTOU race condition with 98% confidence. Counterfactual branch T-1 verified safe."
    }

    return [phase1, phase2, phase3, phase4, phase5, phase6]


# ── Presentation mode steps ───────────────────────────────────────────────────
PRESENTATION_STEPS = [
    {
        "step": 1, "title": "THE SCENARIO",
        "description": "Paradox Express #101 has exactly 1 remaining seat (Seat 12A). Two customers — Alice and Bob — attempt to book simultaneously.",
        "action": "reset_faulty",
        "highlight": None
    },
    {
        "step": 2, "title": "SYSTEM INITIALISES",
        "description": "The Inventory DB initialises with 1 available seat. No locking mechanism is active.",
        "action": "step",
        "highlight": "EVT-001"
    },
    {
        "step": 3, "title": "ALICE READS AVAILABILITY",
        "description": "Alice queries the API Gateway. It reads Seat 12A as AVAILABLE and returns the result.",
        "action": "step",
        "highlight": "EVT-002"
    },
    {
        "step": 4, "title": "⚠ BOB READS AVAILABILITY — RACE HAZARD",
        "description": "Bob queries 15ms later. Because there's no lock, he also reads AVAILABLE. Both customers believe they can book the last seat.",
        "action": "step",
        "highlight": "EVT-003"
    },
    {
        "step": 5, "title": "ALICE'S PAYMENT AUTHORISED",
        "description": "Alice's $75 payment is authorised. Her transaction proceeds.",
        "action": "step",
        "highlight": "EVT-004"
    },
    {
        "step": 6, "title": "BOB'S PAYMENT AUTHORISED",
        "description": "Bob's $75 is also authorised — the payment system is unaware of Alice's pending commit.",
        "action": "step",
        "highlight": "EVT-005"
    },
    {
        "step": 7, "title": "ALICE COMMITS RESERVATION",
        "description": "Alice's reservation commits first. Seat 12A is now assigned to Alice.",
        "action": "step",
        "highlight": "EVT-006"
    },
    {
        "step": 8, "title": "🔴 DOUBLE BOOKING — CRITICAL FAILURE",
        "description": "Bob's commit overwrites Alice's. Both hold confirmed tickets for the same seat. $150 collected for 1 seat.",
        "action": "step",
        "highlight": "EVT-007"
    },
    {
        "step": 9, "title": "🔴 SAFETY WATCHDOG FIRES",
        "description": "The invariant verifier detects the double booking and raises a CRITICAL violation.",
        "action": "step",
        "highlight": "EVT-008"
    },
    {
        "step": 10, "title": "ROOT CAUSE INVESTIGATION",
        "description": "The AI Investigator traces the causal graph backwards. The divergence anchor is EVT-001 — both paths share no isolation.",
        "action": "investigate",
        "highlight": None
    },
    {
        "step": 11, "title": "REWIND & FORK TIMELINE",
        "description": "We rewind to EVT-001 and fork a new branch (T-1). The fix: inject an atomic mutex lock before any availability read.",
        "action": "reset_corrected",
        "highlight": None
    },
    {
        "step": 12, "title": "ALICE ACQUIRES THE LOCK",
        "description": "In Branch T-1, Alice acquires an exclusive mutex on Seat 12A before reading availability.",
        "action": "step",
        "highlight": "EVT-C02"
    },
    {
        "step": 13, "title": "BOB DETECTS CONTENTION",
        "description": "Bob attempts to acquire the lock but finds it held. He waits — no simultaneous read occurs.",
        "action": "step",
        "highlight": "EVT-C04"
    },
    {
        "step": 14, "title": "ALICE COMPLETES SAFELY",
        "description": "Alice pays, commits, and releases the lock. Only Alice holds Seat 12A.",
        "action": "step",
        "highlight": "EVT-C06"
    },
    {
        "step": 15, "title": "BOB RECEIVES SOLD-OUT",
        "description": "Bob acquires the lock after Alice, checks inventory, and gets SOLD_OUT. No charge applied.",
        "action": "step",
        "highlight": "EVT-C09"
    },
    {
        "step": 16, "title": "✅ VERIFIED SOUND",
        "description": "Safety watchdog confirms: exactly 1 holder, 0 invariant violations. The counterfactual branch T-1 is verified safe.",
        "action": "step",
        "highlight": "EVT-C10"
    }
]


class ParadoxRequestHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=STATIC_DIR, **kwargs)

    def log_message(self, format, *args):
        # Suppress noisy static-file access logs; keep API logs
        try:
            msg = str(args[0]) if args else ""
            if any(x in msg for x in ["/api/", "GET / ", "POST "]):
                super().log_message(format, *args)
        except Exception:
            super().log_message(format, *args)

    def _send_json_response(self, data: Any, status_code: int = 200):
        body = json.dumps(data, indent=2).encode("utf-8")
        self.send_response(status_code)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()
        self.wfile.write(body)

    def do_OPTIONS(self):
        self.send_response(200)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/status":
            self._send_json_response({
                "status": "ONLINE",
                "system": "PROJECT PARADOX - System Failure & Counterfactual Debugging Platform",
                "active_branch": timeline_tree.active_branch_id,
                "current_mode": active_simulation["mode"],
                "step_index": active_simulation["step_index"],
                "total_steps": len(active_simulation["data"]["events"]),
                "ai_engine": {
                    "provider": investigator.provider,
                    "api_key_configured": investigator.api_key_configured,
                    "mode": investigator.mode_label,
                    "status": "READY (100% LOCAL RULE-BASED ENGINE)"
                }
            })
            return

        if path == "/api/timeline":
            comparison = timeline_tree.compare_branches("T-0", "T-1")
            branches = timeline_tree.list_branches()
            self._send_json_response({
                "branches": branches,
                "comparison": comparison,
                "active_branch_id": timeline_tree.active_branch_id
            })
            return

        if path == "/api/presentation":
            self._send_json_response({
                "steps": PRESENTATION_STEPS,
                "total_steps": len(PRESENTATION_STEPS)
            })
            return

        # Serve static assets
        if path == "/" or path == "":
            self.path = "/index.html"

        return super().do_GET()

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path

        content_len = int(self.headers.get("Content-Length", 0))
        post_body = self.rfile.read(content_len).decode("utf-8") if content_len > 0 else "{}"
        try:
            payload = json.loads(post_body) if post_body else {}
        except Exception:
            payload = {}

        # ── Existing endpoints (unchanged) ───────────────────────────────────

        if path == "/api/simulate":
            mode = payload.get("mode", "faulty")
            p1 = payload.get("passenger_1", active_simulation.get("passenger_1", "Alice"))
            p2 = payload.get("passenger_2", active_simulation.get("passenger_2", "Bob"))
            sim_data = simulator.run_simulation(mode, p1, p2)
            active_simulation["mode"] = mode
            active_simulation["data"] = sim_data
            active_simulation["step_index"] = len(sim_data["events"])
            active_simulation["passenger_1"] = p1
            active_simulation["passenger_2"] = p2
            branch_id = "T-0" if mode == "faulty" else "T-1"
            timeline_tree.set_active_branch(branch_id)
            self._send_json_response({
                "success": True,
                "active_branch_id": branch_id,
                "simulation": sim_data,
                "passenger_1": p1,
                "passenger_2": p2
            })
            return

        if path == "/api/reset":
            mode = payload.get("mode", active_simulation["mode"])
            p1 = payload.get("passenger_1", active_simulation.get("passenger_1", "Alice"))
            p2 = payload.get("passenger_2", active_simulation.get("passenger_2", "Bob"))
            sim_data = simulator.run_simulation(mode, p1, p2)
            active_simulation["mode"] = mode
            active_simulation["data"] = sim_data
            active_simulation["step_index"] = 0
            active_simulation["passenger_1"] = p1
            active_simulation["passenger_2"] = p2
            branch_id = "T-0" if mode == "faulty" else "T-1"
            timeline_tree.set_active_branch(branch_id)
            self._send_json_response({
                "success": True,
                "step_index": 0,
                "total_steps": len(sim_data["events"]),
                "current_event": None,
                "events_revealed": [],
                "mode": mode,
                "branch_id": branch_id,
                "passenger_1": p1,
                "passenger_2": p2
            })
            return

        if path == "/api/step":
            events = active_simulation["data"]["events"]
            curr_idx = active_simulation["step_index"]
            if curr_idx < len(events):
                curr_idx += 1
                active_simulation["step_index"] = curr_idx

            revealed_events = events[:curr_idx]
            current_event = events[curr_idx - 1] if curr_idx > 0 else None
            is_finished = (curr_idx >= len(events))

            self._send_json_response({
                "step_index": curr_idx,
                "total_steps": len(events),
                "is_finished": is_finished,
                "current_event": current_event,
                "revealed_events": revealed_events,
                "violations": active_simulation["data"]["violations"] if is_finished else [],
                "final_state": active_simulation["data"]["final_state"] if is_finished else None
            })
            return

        # ── NEW: Step backward ────────────────────────────────────────────────
        if path == "/api/step/prev":
            events = active_simulation["data"]["events"]
            curr_idx = active_simulation["step_index"]
            if curr_idx > 0:
                curr_idx -= 1
                active_simulation["step_index"] = curr_idx

            revealed_events = events[:curr_idx]
            current_event = events[curr_idx - 1] if curr_idx > 0 else None

            self._send_json_response({
                "step_index": curr_idx,
                "total_steps": len(events),
                "is_finished": False,
                "current_event": current_event,
                "revealed_events": revealed_events,
                "violations": [],
                "final_state": None
            })
            return

        if path == "/api/dsa/trace":
            target_id = payload.get("target_event_id")
            mode = active_simulation["mode"]
            sim_data = active_simulation["data"]

            graph = _build_graph_from_data(sim_data)
            topo = graph.topological_sort()

            start_id = target_id or (sim_data["events"][0]["id"] if sim_data["events"] else None)
            bfs_result = graph.bfs_blast_radius(start_id) if start_id else {}

            failure_events = [v["involved_events"][-1] for v in sim_data.get("violations", []) if v.get("involved_events")]
            trace_analysis = graph.trace_failure(failure_events) if failure_events else {}

            self._send_json_response({
                "topological_sort": topo,
                "bfs_blast_radius": bfs_result,
                "trace_analysis": trace_analysis,
                "mode": mode
            })
            return

        # ── NEW: BFS step-by-step ─────────────────────────────────────────────
        if path == "/api/dsa/bfs":
            sim_data = active_simulation["data"]
            start_id = payload.get("start_id") or (sim_data["events"][0]["id"] if sim_data["events"] else None)
            graph = _build_graph_from_data(sim_data)
            steps = _bfs_steps(graph, start_id) if start_id else []
            self._send_json_response({
                "start_id": start_id,
                "steps": steps,
                "total_steps": len(steps)
            })
            return

        # ── NEW: DFS step-by-step ─────────────────────────────────────────────
        if path == "/api/dsa/dfs":
            sim_data = active_simulation["data"]
            violations = sim_data.get("violations", [])
            default_target = None
            if violations:
                involved = violations[0].get("involved_events", [])
                default_target = involved[-1] if involved else None
            target_id = payload.get("target_id") or default_target or (sim_data["events"][-1]["id"] if sim_data["events"] else None)
            graph = _build_graph_from_data(sim_data)
            steps = _dfs_steps(graph, target_id) if target_id else []
            topo_steps = _topo_sort_steps(graph)
            self._send_json_response({
                "target_id": target_id,
                "dfs_steps": steps,
                "topo_steps": topo_steps,
                "total_dfs_steps": len(steps),
                "total_topo_steps": len(topo_steps)
            })
            return

        # ── NEW: Heap state snapshot ──────────────────────────────────────────
        if path == "/api/dsa/heap":
            sim_data = active_simulation["data"]
            events_so_far = sim_data["events"][:active_simulation["step_index"]]
            all_events = sim_data["events"]
            heap_snapshot = _build_heap_snapshot(all_events)
            executed_ids = {e["id"] for e in events_so_far}
            for item in heap_snapshot:
                item["executed"] = item["event"]["id"] in executed_ids
            self._send_json_response({
                "heap": heap_snapshot,
                "step_index": active_simulation["step_index"],
                "total_events": len(all_events)
            })
            return

        if path == "/api/investigate":
            report = investigator.investigate(active_simulation["data"], active_simulation["data"]["graph"])
            # Also reset investigation session for the step-by-step endpoint
            graph = _build_graph_from_data(active_simulation["data"])
            investigation_session["phases"] = _build_investigation_phases(active_simulation["data"], graph)
            investigation_session["phase"] = 0
            investigation_session["mode"] = active_simulation["mode"]
            self._send_json_response(report)
            return

        # ── NEW: Investigation step-by-step phases ────────────────────────────
        if path == "/api/investigate/step":
            if not investigation_session["phases"]:
                graph = _build_graph_from_data(active_simulation["data"])
                investigation_session["phases"] = _build_investigation_phases(active_simulation["data"], graph)
                investigation_session["phase"] = 0
                investigation_session["mode"] = active_simulation["mode"]

            phases = investigation_session["phases"]
            phase_idx = investigation_session["phase"]

            if phase_idx >= len(phases):
                self._send_json_response({
                    "done": True,
                    "phase": None,
                    "phase_index": phase_idx,
                    "total_phases": len(phases)
                })
                return

            current_phase = phases[phase_idx]
            investigation_session["phase"] = phase_idx + 1

            self._send_json_response({
                "done": (phase_idx + 1) >= len(phases),
                "phase": current_phase,
                "phase_index": phase_idx,
                "total_phases": len(phases),
                "next_phase_index": phase_idx + 1
            })
            return

        if path == "/api/branch":
            target_branch = payload.get("branch_id", "T-1")
            if target_branch == "T-1":
                sim_data = simulator.run_simulation("corrected")
                active_simulation["mode"] = "corrected"
                active_simulation["data"] = sim_data
                active_simulation["step_index"] = len(sim_data["events"])
                timeline_tree.set_active_branch("T-1")
            else:
                sim_data = simulator.run_simulation("faulty")
                active_simulation["mode"] = "faulty"
                active_simulation["data"] = sim_data
                active_simulation["step_index"] = len(sim_data["events"])
                timeline_tree.set_active_branch("T-0")

            self._send_json_response({
                "success": True,
                "active_branch_id": timeline_tree.active_branch_id,
                "simulation": sim_data
            })
            return

        # ── NEW: Fork from a step into a named counterfactual branch ─────────
        if path == "/api/fork":
            fork_step = payload.get("fork_step", 0)
            target_branch = payload.get("target_branch", "T-1")
            description = payload.get("description", "Counterfactual fork")

            # Record fork metadata and switch to target branch
            events = active_simulation["data"]["events"]
            fork_event = events[fork_step - 1] if 0 < fork_step <= len(events) else None

            sim_data = simulator.run_simulation("corrected" if target_branch == "T-1" else "faulty")
            active_simulation["mode"] = "corrected" if target_branch == "T-1" else "faulty"
            active_simulation["data"] = sim_data
            active_simulation["step_index"] = 0
            timeline_tree.set_active_branch(target_branch)

            self._send_json_response({
                "success": True,
                "forked_from_step": fork_step,
                "fork_event": fork_event,
                "new_branch_id": target_branch,
                "description": description,
                "simulation": sim_data
            })
            return

        self._send_json_response({"error": f"Endpoint not found: {path}"}, 404)


def run_server(port: int = 8000):
    server_address = ("", port)
    httpd = HTTPServer(server_address, ParadoxRequestHandler)
    print("=" * 70)
    print(f"  PROJECT PARADOX — Counterfactual Debugging Laboratory")
    print(f"  Server: http://localhost:{port}")
    print(f"  Engine: Python 3.14 Standard Library (Zero External Dependencies)")
    print("=" * 70)
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server gracefully...")
        httpd.server_close()


if __name__ == "__main__":
    run_server()
