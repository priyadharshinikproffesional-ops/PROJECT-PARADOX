"""
PROJECT PARADOX - Railway Reservation Simulator
Simulates:
1. Faulty execution (TOCTOU race condition causing double booking)
2. Corrected execution (Atomic distributed lock preventing double booking)
3. Step-by-step event replay
"""
from typing import Dict, List, Any, Tuple
from .models import Event, InvariantViolation
from .graph import DirectedEventGraph
from .priority_queue import EventPriorityQueue

class RailwaySimulator:
    def __init__(self, passenger_1: str = "Alice", passenger_2: str = "Bob"):
        self.train_name = "Paradox Express #101"
        self.seat_code = "Seat 12A"
        self.passenger_1 = passenger_1
        self.passenger_2 = passenger_2

    def run_simulation(self, mode: str = "faulty", passenger_1: str = None, passenger_2: str = None) -> Dict[str, Any]:
        """
        Runs the simulation in either 'faulty' or 'corrected' mode.
        Returns ordered events, graph representation, invariant violations, and final state.
        Supports custom passenger names while preserving Alice and Bob as robust defaults.
        """
        p1 = (passenger_1 if passenger_1 is not None else self.passenger_1).strip() or "Alice"
        p2 = (passenger_2 if passenger_2 is not None else self.passenger_2).strip() or "Bob"
        if mode == "corrected":
            return self._run_corrected(p1, p2)
        return self._run_faulty(p1, p2)

    def _run_faulty(self, p1: str = "Alice", p2: str = "Bob") -> Dict[str, Any]:
        """
        Simulates two concurrent users (p1 and p2) booking the single remaining seat
        with no locking mechanism (Check-Then-Act race condition).
        """
        graph = DirectedEventGraph()
        pq = EventPriorityQueue()

        p1_slug = p1.lower().replace(" ", "_")
        p2_slug = p2.lower().replace(" ", "_")
        p1_code = "".join(c for c in p1.upper() if c.isalnum()) or "P1"
        p2_code = "".join(c for c in p2.upper() if c.isalnum()) or "P2"

        events_data = [
            Event(
                id="EVT-001",
                timestamp=100.0,
                service="Inventory DB",
                action="SYSTEM_INIT",
                actor="System",
                status="SUCCESS",
                parent_ids=[],
                metadata={"seat": self.seat_code, "available_seats": 1, "train": self.train_name},
                state_delta={"seat_status": "AVAILABLE", "assigned_to": []}
            ),
            Event(
                id="EVT-002",
                timestamp=120.0,
                service="API Gateway",
                action="CHECK_SEAT_AVAILABILITY",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-001"],
                metadata={"query_seat": self.seat_code, "result": "AVAILABLE", "lock_acquired": False},
                state_delta={f"{p1_slug}_view": "AVAILABLE"}
            ),
            Event(
                id="EVT-003",
                timestamp=135.0,
                service="API Gateway",
                action="CHECK_SEAT_AVAILABILITY",
                actor=f"{p2} (Customer 2)",
                status="RACE_HAZARD",
                parent_ids=["EVT-001"],
                metadata={
                    "query_seat": self.seat_code,
                    "result": "AVAILABLE",
                    "hazard_detail": f"Unsynchronized read while {p1} checkout in-flight"
                },
                state_delta={f"{p2_slug}_view": "AVAILABLE"}
            ),
            Event(
                id="EVT-004",
                timestamp=160.0,
                service="Payment Gateway",
                action="AUTHORIZE_PAYMENT",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-002"],
                metadata={"amount_usd": 75.0, "auth_code": f"AUTH-{p1_code}-OK"},
                state_delta={f"{p1_slug}_paid": True}
            ),
            Event(
                id="EVT-005",
                timestamp=175.0,
                service="Payment Gateway",
                action="AUTHORIZE_PAYMENT",
                actor=f"{p2} (Customer 2)",
                status="SUCCESS",
                parent_ids=["EVT-003"],
                metadata={"amount_usd": 75.0, "auth_code": f"AUTH-{p2_code}-OK"},
                state_delta={f"{p2_slug}_paid": True}
            ),
            Event(
                id="EVT-006",
                timestamp=210.0,
                service="Reservation Service",
                action="COMMIT_RESERVATION",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-004"],
                metadata={"ticket_id": f"TKT-{p1_code}-12A", "assigned_seat": self.seat_code},
                state_delta={"seat_status": "BOOKED", "assigned_to": [p1]}
            ),
            Event(
                id="EVT-007",
                timestamp=225.0,
                service="Reservation Service",
                action="COMMIT_RESERVATION",
                actor=f"{p2} (Customer 2)",
                status="VIOLATION",
                parent_ids=["EVT-005"],
                metadata={
                    "ticket_id": f"TKT-{p2_code}-12A",
                    "assigned_seat": self.seat_code,
                    "conflict": "Double booking overwrite detected"
                },
                state_delta={"seat_status": "DOUBLE_BOOKED", "assigned_to": [p1, p2]}
            ),
            Event(
                id="EVT-008",
                timestamp=260.0,
                service="Invariant Verifier",
                action="ASSERT_SEAT_INVARIANTS",
                actor="Safety Watchdog",
                status="FAILED",
                parent_ids=["EVT-006", "EVT-007"],
                metadata={
                    "invariant": "NO_DOUBLE_BOOKING",
                    "expected_max_holders": 1,
                    "actual_holders": [p1, p2]
                },
                state_delta={"integrity": "CORRUPTED"}
            )
        ]

        # Schedule into priority queue and add to DAG
        for evt in events_data:
            pq.push(evt)
            graph.add_node(evt)

        for evt in events_data:
            for p_id in evt.parent_ids:
                graph.add_edge(p_id, evt.id)

        # Invariant analysis
        violations = [
            InvariantViolation(
                rule_name="SINGLE_TICKET_HOLD_INVARIANT",
                severity="CRITICAL",
                description=f"Seat '{self.seat_code}' was allocated to both {p1} and {p2} simultaneously.",
                involved_events=["EVT-003", "EVT-006", "EVT-007", "EVT-008"],
                evidence={
                    "seat": self.seat_code,
                    "initial_capacity": 1,
                    "final_assigned_customers": [p1, p2],
                    "ticket_ids": [f"TKT-{p1_code}-12A", f"TKT-{p2_code}-12A"],
                    "total_revenue_collected": 150.0
                }
            )
        ]

        final_state = {
            "train": self.train_name,
            "seat": self.seat_code,
            "status": "DOUBLE_BOOKED",
            "assigned_to": [p1, p2],
            "remaining_capacity": 0,
            "total_capacity": 1,
            "invariants_passed": False,
            "mode": "faulty",
            "tickets": [
                {"customer": p1, "ticket_id": f"TKT-{p1_code}-12A", "status": "CONFIRMED"},
                {"customer": p2, "ticket_id": f"TKT-{p2_code}-12A", "status": "CONFIRMED_OVERLAPPING"}
            ]
        }

        # Drain priority queue into ordered execution sequence
        ordered_events = []
        while not pq.is_empty():
            ordered_events.append(pq.pop().to_dict())

        return {
            "mode": "faulty",
            "events": ordered_events,
            "graph": graph.to_dict(),
            "violations": [v.to_dict() for v in violations],
            "final_state": final_state
        }

    def _run_corrected(self, p1: str = "Alice", p2: str = "Bob") -> Dict[str, Any]:
        """
        Simulates corrected counterfactual branch using an Atomic Mutex Lock on Seat 12A.
        p1 acquires the lock first; p2's attempt blocks/detects contention,
        preventing double payment and double booking.
        """
        graph = DirectedEventGraph()
        pq = EventPriorityQueue()

        p1_slug = p1.lower().replace(" ", "_")
        p2_slug = p2.lower().replace(" ", "_")
        p1_code = "".join(c for c in p1.upper() if c.isalnum()) or "P1"
        p2_code = "".join(c for c in p2.upper() if c.isalnum()) or "P2"

        events_data = [
            Event(
                id="EVT-C01",
                timestamp=100.0,
                service="Inventory DB",
                action="SYSTEM_INIT",
                actor="System",
                status="SUCCESS",
                parent_ids=[],
                metadata={"seat": self.seat_code, "available_seats": 1, "lock_state": "UNLOCKED"},
                state_delta={"seat_status": "AVAILABLE", "lock_held_by": None, "assigned_to": []}
            ),
            Event(
                id="EVT-C02",
                timestamp=115.0,
                service="Lock Manager",
                action="ACQUIRE_ATOMIC_LOCK",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-C01"],
                metadata={"resource": self.seat_code, "lock_status": "ACQUIRED", "lease_ms": 5000},
                state_delta={"lock_held_by": p1}
            ),
            Event(
                id="EVT-C03",
                timestamp=125.0,
                service="API Gateway",
                action="CHECK_SEAT_AVAILABILITY",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-C02"],
                metadata={"query_seat": self.seat_code, "result": "AVAILABLE", "lock_verified": True},
                state_delta={f"{p1_slug}_view": "AVAILABLE"}
            ),
            Event(
                id="EVT-C04",
                timestamp=135.0,
                service="Lock Manager",
                action="ACQUIRE_ATOMIC_LOCK",
                actor=f"{p2} (Customer 2)",
                status="PENDING",
                parent_ids=["EVT-C01", "EVT-C02"],
                metadata={
                    "resource": self.seat_code,
                    "lock_status": "CONTENTION_DETECTED",
                    "action_taken": "WAIT_FOR_MUTEX"
                },
                state_delta={f"{p2_slug}_waiting_for_lock": True}
            ),
            Event(
                id="EVT-C05",
                timestamp=160.0,
                service="Payment Gateway",
                action="AUTHORIZE_PAYMENT",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-C03"],
                metadata={"amount_usd": 75.0, "auth_code": f"AUTH-{p1_code}-OK"},
                state_delta={f"{p1_slug}_paid": True}
            ),
            Event(
                id="EVT-C06",
                timestamp=190.0,
                service="Reservation Service",
                action="COMMIT_RESERVATION",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-C05"],
                metadata={"ticket_id": f"TKT-{p1_code}-12A", "assigned_seat": self.seat_code},
                state_delta={"seat_status": "BOOKED", "assigned_to": [p1], "remaining_capacity": 0}
            ),
            Event(
                id="EVT-C07",
                timestamp=205.0,
                service="Lock Manager",
                action="RELEASE_ATOMIC_LOCK",
                actor=f"{p1} (Customer 1)",
                status="SUCCESS",
                parent_ids=["EVT-C06"],
                metadata={"resource": self.seat_code, "lock_status": "RELEASED"},
                state_delta={"lock_held_by": None}
            ),
            Event(
                id="EVT-C08",
                timestamp=215.0,
                service="API Gateway",
                action="CHECK_SEAT_AVAILABILITY",
                actor=f"{p2} (Customer 2)",
                status="FAILED",
                parent_ids=["EVT-C04", "EVT-C07"],
                metadata={
                    "query_seat": self.seat_code,
                    "result": "SOLD_OUT",
                    "available_seats": 0
                },
                state_delta={f"{p2_slug}_view": "SOLD_OUT"}
            ),
            Event(
                id="EVT-C09",
                timestamp=230.0,
                service="Reservation Service",
                action="NOTIFY_UNAVAILABLE",
                actor=f"{p2} (Customer 2)",
                status="SUCCESS",
                parent_ids=["EVT-C08"],
                metadata={
                    "outcome": "GRACEFUL_REJECTION",
                    "message": f"Seat 12A is no longer available. Payment was not charged."
                },
                state_delta={f"{p2_slug}_status": "NOTIFIED_SOLD_OUT", f"{p2_slug}_charged": False}
            ),
            Event(
                id="EVT-C10",
                timestamp=260.0,
                service="Invariant Verifier",
                action="ASSERT_SEAT_INVARIANTS",
                actor="Safety Watchdog",
                status="SUCCESS",
                parent_ids=["EVT-C06", "EVT-C09"],
                metadata={
                    "invariant": "NO_DOUBLE_BOOKING",
                    "expected_max_holders": 1,
                    "actual_holders": [p1]
                },
                state_delta={"integrity": "VERIFIED_SOUND"}
            )
        ]

        for evt in events_data:
            pq.push(evt)
            graph.add_node(evt)

        for evt in events_data:
            for p_id in evt.parent_ids:
                graph.add_edge(p_id, evt.id)

        final_state = {
            "train": self.train_name,
            "seat": self.seat_code,
            "status": "SAFELY_BOOKED",
            "assigned_to": [p1],
            "remaining_capacity": 0,
            "total_capacity": 1,
            "invariants_passed": True,
            "mode": "corrected",
            "tickets": [
                {"customer": p1, "ticket_id": f"TKT-{p1_code}-12A", "status": "CONFIRMED"},
                {"customer": p2, "ticket_id": None, "status": "REJECTED_SOLD_OUT_SAFE"}
            ]
        }

        ordered_events = []
        while not pq.is_empty():
            ordered_events.append(pq.pop().to_dict())

        return {
            "mode": "corrected",
            "events": ordered_events,
            "graph": graph.to_dict(),
            "violations": [],
            "final_state": final_state
        }
