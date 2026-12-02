"""
Unit tests for Railway Simulator, Timeline Tree Branching, and AI Investigator.
"""
import unittest
from engine.simulator import RailwaySimulator
from engine.timeline_tree import TimelineTreeManager
from engine.investigator import AIInvestigator
from engine.models import TimelineBranch

class TestRailwaySimulator(unittest.TestCase):
    def setUp(self):
        self.sim = RailwaySimulator()
        self.investigator = AIInvestigator()
        self.tree = TimelineTreeManager()

    def test_faulty_simulation_detects_double_booking(self):
        result = self.sim.run_simulation("faulty")
        self.assertEqual(result["mode"], "faulty")
        self.assertFalse(result["final_state"]["invariants_passed"])
        self.assertEqual(result["final_state"]["status"], "DOUBLE_BOOKED")
        self.assertEqual(result["final_state"]["assigned_to"], ["Alice", "Bob"])
        self.assertGreater(len(result["violations"]), 0)
        self.assertEqual(result["violations"][0]["rule_name"], "SINGLE_TICKET_HOLD_INVARIANT")

        # Verify DAG properties
        graph = result["graph"]
        self.assertEqual(graph["total_nodes"], 8)
        self.assertGreater(graph["total_edges"], 5)

    def test_corrected_simulation_prevents_double_booking(self):
        result = self.sim.run_simulation("corrected")
        self.assertEqual(result["mode"], "corrected")
        self.assertTrue(result["final_state"]["invariants_passed"])
        self.assertEqual(result["final_state"]["status"], "SAFELY_BOOKED")
        self.assertEqual(result["final_state"]["assigned_to"], ["Alice"])
        self.assertEqual(len(result["violations"]), 0)

    def test_branching_timeline_comparison(self):
        faulty = self.sim.run_simulation("faulty")
        corrected = self.sim.run_simulation("corrected")

        b0 = TimelineBranch(
            branch_id="T-0",
            name="Original (Faulty)",
            parent_branch_id=None,
            fork_event_id=None,
            mode="faulty",
            events=faulty["events"],
            violations=faulty["violations"],
            final_state=faulty["final_state"]
        )
        b1 = TimelineBranch(
            branch_id="T-1",
            name="Branch 1 (Atomic Lock)",
            parent_branch_id="T-0",
            fork_event_id="EVT-002",
            mode="corrected",
            events=corrected["events"],
            violations=corrected["violations"],
            final_state=corrected["final_state"]
        )

        self.tree.register_branch(b0)
        self.tree.register_branch(b1)

        diff = self.tree.compare_branches("T-0", "T-1")
        self.assertTrue(diff["diff"]["resolved"])
        self.assertEqual(diff["branch_a"]["has_failure"], True)
        self.assertEqual(diff["branch_b"]["has_failure"], False)

    def test_ai_investigator_analysis(self):
        faulty = self.sim.run_simulation("faulty")
        report = self.investigator.investigate(faulty, faulty["graph"])
        self.assertEqual(report["agent_status"], "ANALYSIS_COMPLETE")
        self.assertEqual(report["analysis"]["root_cause_type"], "TOCTOU_RACE_CONDITION")
        self.assertIn("EVT-003", report["analysis"]["culprit_events"])
        self.assertIn("Seat 12A", report["analysis"]["affected_resource"])
        self.assertEqual(report["verification_status"], "VERIFIED_MITIGATED_IN_BRANCH_T1")

if __name__ == "__main__":
    unittest.main()
