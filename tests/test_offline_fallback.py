"""
PROJECT PARADOX - Offline Rule-Based Fallback and API Key Resilience Tests
Verifies that the application and AI Investigator run 100% locally without
requiring external LLM API keys (OpenAI, Gemini, Anthropic), and verifies
that fallback metadata is cleanly returned.
"""
import unittest
import os
import json
from engine.simulator import RailwaySimulator
from engine.investigator import AIInvestigator
from engine.graph import DirectedEventGraph
from engine.models import Event


class TestOfflineFallback(unittest.TestCase):

    def setUp(self):
        # Ensure no external API keys are active in the test environment
        for key in ["GEMINI_API_KEY", "OPENAI_API_KEY", "ANTHROPIC_API_KEY"]:
            if key in os.environ:
                del os.environ[key]

        self.simulator = RailwaySimulator()
        self.investigator = AIInvestigator()

    def test_investigator_detects_no_api_key_and_activates_local_fallback(self):
        """AIInvestigator should report local fallback when no LLM API key is present."""
        self.assertFalse(self.investigator.api_key_configured)
        self.assertEqual(self.investigator.provider, "LOCAL_RULE_BASED")
        self.assertIn("LOCAL RULE-BASED", self.investigator.mode_label)

    def test_investigate_faulty_simulation_without_api_key(self):
        """Root cause analysis should run 100% offline and return valid local analysis."""
        faulty_data = self.simulator.run_simulation("faulty")
        report = self.investigator.investigate(faulty_data, faulty_data["graph"])

        self.assertIn("agent_status", report)
        self.assertEqual(report["agent_status"], "ANALYSIS_COMPLETE")
        self.assertFalse(report["api_key_configured"])
        self.assertTrue(report["is_local_fallback"])
        self.assertIn("NOT_REQUIRED", report["api_key_status"])
        self.assertEqual(report["provider"], "LOCAL_RULE_BASED")
        self.assertEqual(report["analysis"]["root_cause_type"], "TOCTOU_RACE_CONDITION")
        self.assertGreater(len(report["reasoning_steps"]), 0)

    def test_investigate_corrected_simulation_without_api_key(self):
        """Investigating corrected timeline should work offline with no errors."""
        corrected_data = self.simulator.run_simulation("corrected")
        report = self.investigator.investigate(corrected_data, corrected_data["graph"])

        self.assertEqual(report["agent_status"], "IDLE / VERIFIED_SOUND")
        self.assertFalse(report["api_key_configured"])
        self.assertTrue(report["is_local_fallback"])
        self.assertEqual(report["analysis"]["root_cause_type"], "NONE")

    def test_investigator_with_simulated_api_key(self):
        """When an external API key is provided, investigator recognizes it but remains safe."""
        os.environ["OPENAI_API_KEY"] = "sk-test-mock-key"
        try:
            keyed_investigator = AIInvestigator()
            self.assertTrue(keyed_investigator.api_key_configured)
            self.assertEqual(keyed_investigator.provider, "EXTERNAL_LLM")
        finally:
            del os.environ["OPENAI_API_KEY"]


if __name__ == "__main__":
    unittest.main()
