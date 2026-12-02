"""
PROJECT PARADOX - Core Data Models
Event, InvariantViolation, SimulationState, and Timeline structures.
"""
from dataclasses import dataclass, field, asdict
from typing import List, Dict, Any, Optional

@dataclass
class Event:
    id: str
    timestamp: float           # Logical clock time (ms)
    service: str             # e.g., 'API Gateway', 'Inventory Service', 'Payment Service'
    action: str              # e.g., 'CHECK_AVAILABILITY', 'CONFIRM_BOOKING'
    actor: str               # e.g., 'Alice (Customer 1)', 'Bob (Customer 2)', 'System'
    status: str              # 'SUCCESS', 'PENDING', 'FAILED', 'RACE_HAZARD', 'VIOLATION'
    parent_ids: List[str] = field(default_factory=list) # Causal ancestors in DAG
    metadata: Dict[str, Any] = field(default_factory=dict)
    state_delta: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

@dataclass
class InvariantViolation:
    rule_name: str
    severity: str            # 'CRITICAL', 'WARNING'
    description: str
    involved_events: List[str]
    evidence: Dict[str, Any]

    def to_dict(self) -> Dict[str, Any]:
        return asdict(self)

@dataclass
class TimelineBranch:
    branch_id: str
    name: str
    parent_branch_id: Optional[str]
    fork_event_id: Optional[str]
    mode: str                # 'faulty' or 'corrected'
    events: List[Event] = field(default_factory=list)
    violations: List[InvariantViolation] = field(default_factory=list)
    final_state: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "branch_id": self.branch_id,
            "name": self.name,
            "parent_branch_id": self.parent_branch_id,
            "fork_event_id": self.fork_event_id,
            "mode": self.mode,
            "events": [e.to_dict() for e in self.events],
            "violations": [v.to_dict() for v in self.violations],
            "final_state": self.final_state
        }
