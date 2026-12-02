"""
Integration tests for server.py HTTP endpoints using standard library urllib.
"""
import unittest
import threading
import time
import json
import urllib.request
from http.server import HTTPServer
from server import ParadoxRequestHandler

TEST_PORT = 8999

class TestServerAPI(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = HTTPServer(("", TEST_PORT), ParadoxRequestHandler)
        cls.server_thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.server_thread.start()
        time.sleep(0.3)  # Give server brief moment to bind

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def _post(self, path: str, data: dict) -> dict:
        req = urllib.request.Request(
            f"http://127.0.0.1:{TEST_PORT}{path}",
            data=json.dumps(data).encode("utf-8"),
            headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def _get(self, path: str) -> dict:
        req = urllib.request.Request(f"http://127.0.0.1:{TEST_PORT}{path}")
        with urllib.request.urlopen(req) as resp:
            return json.loads(resp.read().decode("utf-8"))

    def test_status_endpoint(self):
        data = self._get("/api/status")
        self.assertEqual(data["status"], "ONLINE")
        self.assertIn("active_branch", data)
        self.assertIn("ai_engine", data)
        self.assertEqual(data["ai_engine"]["provider"], "LOCAL_RULE_BASED")
        self.assertFalse(data["ai_engine"]["api_key_configured"])

    def test_simulate_faulty(self):
        data = self._post("/api/simulate", {"mode": "faulty"})
        self.assertTrue(data["success"])
        self.assertEqual(data["simulation"]["mode"], "faulty")
        self.assertGreater(len(data["simulation"]["violations"]), 0)

    def test_simulate_corrected(self):
        data = self._post("/api/simulate", {"mode": "corrected"})
        self.assertTrue(data["success"])
        self.assertEqual(data["simulation"]["mode"], "corrected")
        self.assertEqual(len(data["simulation"]["violations"]), 0)

    def test_step_and_reset(self):
        self._post("/api/reset", {"mode": "faulty"})
        step1 = self._post("/api/step", {})
        self.assertEqual(step1["step_index"], 1)
        self.assertIsNotNone(step1["current_event"])

    def test_dsa_trace(self):
        self._post("/api/simulate", {"mode": "faulty"})
        trace = self._post("/api/dsa/trace", {})
        self.assertIn("topological_sort", trace)
        self.assertIn("bfs_blast_radius", trace)
        self.assertTrue(trace["topological_sort"]["is_valid_dag"])

    def test_investigate_agent(self):
        self._post("/api/simulate", {"mode": "faulty"})
        inv = self._post("/api/investigate", {})
        self.assertIn("agent_status", inv)
        self.assertIn("RULE-BASED", inv["mode_badge"])
        self.assertEqual(inv["analysis"]["root_cause_type"], "TOCTOU_RACE_CONDITION")

    def test_timeline_comparison(self):
        tl = self._get("/api/timeline")
        self.assertIn("branches", tl)
        self.assertIn("comparison", tl)
        self.assertTrue(tl["comparison"]["diff"]["resolved"])

if __name__ == "__main__":
    unittest.main()
