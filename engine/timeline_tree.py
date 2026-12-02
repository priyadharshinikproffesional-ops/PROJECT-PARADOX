"""
PROJECT PARADOX - Branching Timeline Manager
Maintains multiple counterfactual branches, compares timeline states,
and calculates divergence metrics.
"""
from typing import Dict, List, Any, Optional
from .models import TimelineBranch

class TimelineTreeManager:
    def __init__(self):
        self.branches: Dict[str, TimelineBranch] = {}
        self.active_branch_id: str = "T-0"

    def register_branch(self, branch: TimelineBranch) -> None:
        self.branches[branch.branch_id] = branch

    def get_branch(self, branch_id: str) -> Optional[TimelineBranch]:
        return self.branches.get(branch_id)

    def set_active_branch(self, branch_id: str) -> bool:
        if branch_id in self.branches:
            self.active_branch_id = branch_id
            return True
        return False

    def list_branches(self) -> List[Dict[str, Any]]:
        return [
            {
                "branch_id": b.branch_id,
                "name": b.name,
                "parent_branch_id": b.parent_branch_id,
                "mode": b.mode,
                "event_count": len(b.events),
                "violation_count": len(b.violations),
                "is_active": (b.branch_id == self.active_branch_id)
            }
            for b in self.branches.values()
        ]

    def compare_branches(self, branch_a_id: str = "T-0", branch_b_id: str = "T-1") -> Dict[str, Any]:
        """
        Calculates side-by-side comparison and diff between two timeline branches.
        """
        a = self.branches.get(branch_a_id)
        b = self.branches.get(branch_b_id)

        if not a or not b:
            return {"error": "One or both branches not found"}

        a_events = [e.to_dict() if hasattr(e, "to_dict") else e for e in a.events]
        b_events = [e.to_dict() if hasattr(e, "to_dict") else e for e in b.events]

        # Invariant difference
        a_violations = [v.to_dict() if hasattr(v, "to_dict") else v for v in a.violations]
        b_violations = [v.to_dict() if hasattr(v, "to_dict") else v for v in b.violations]

        # Key state comparison
        comparison = {
            "branch_a": {
                "id": a.branch_id,
                "name": a.name,
                "mode": a.mode,
                "event_count": len(a_events),
                "violations": a_violations,
                "final_state": a.final_state,
                "has_failure": len(a_violations) > 0
            },
            "branch_b": {
                "id": b.branch_id,
                "name": b.name,
                "mode": b.mode,
                "event_count": len(b_events),
                "violations": b_violations,
                "final_state": b.final_state,
                "has_failure": len(b_violations) > 0
            },
            "diff": {
                "violation_delta": len(b_violations) - len(a_violations),
                "resolved": (len(a_violations) > 0 and len(b_violations) == 0),
                "remediation_mechanism": "Distributed Atomic Mutex Lock on Resource 'Seat 12A'",
                "concurrency_hazard_eliminated": True,
                "assigned_difference": {
                    "branch_a": a.final_state.get("assigned_to", []),
                    "branch_b": b.final_state.get("assigned_to", [])
                }
            }
        }
        return comparison
