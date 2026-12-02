"""
Tests for new endpoints added in the upgrade:
  /api/step/prev, /api/dsa/bfs, /api/dsa/dfs, /api/dsa/heap,
  /api/investigate/step, /api/fork, /api/presentation
"""
import unittest
import threading
import time
import json
import urllib.request
from http.server import HTTPServer
from server import ParadoxRequestHandler

TEST_PORT = 8998

class TestNewEndpoints(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.httpd = HTTPServer(("", TEST_PORT), ParadoxRequestHandler)
        cls.thread = threading.Thread(target=cls.httpd.serve_forever, daemon=True)
        cls.thread.start()
        time.sleep(0.4)

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()
        cls.httpd.server_close()

    def _post(self, path, body=None):
        data = json.dumps(body or {}).encode()
        req = urllib.request.Request(
            f"http://127.0.0.1:{TEST_PORT}{path}",
            data=data,
            headers={"Content-Type": "application/json"}
        )
        with urllib.request.urlopen(req) as r:
            return json.loads(r.read())

    def _get(self, path):
        with urllib.request.urlopen(f"http://127.0.0.1:{TEST_PORT}{path}") as r:
            return json.loads(r.read())

    # ── /api/step/prev ────────────────────────────────────────────────────────
    def test_step_prev_decrements_index(self):
        self._post("/api/reset", {"mode": "faulty"})
        # Advance 3 steps forward
        for _ in range(3):
            self._post("/api/step", {})
        # Now step backward
        res = self._post("/api/step/prev", {})
        self.assertEqual(res["step_index"], 2)

    def test_step_prev_at_zero_stays_zero(self):
        self._post("/api/reset", {"mode": "faulty"})
        res = self._post("/api/step/prev", {})
        self.assertEqual(res["step_index"], 0)

    # ── /api/dsa/bfs ──────────────────────────────────────────────────────────
    def test_bfs_steps_structure(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/dsa/bfs", {"start_id": "EVT-001"})
        self.assertEqual(res["start_id"], "EVT-001")
        self.assertGreater(res["total_steps"], 0)
        step0 = res["steps"][0]
        self.assertIn("current_node", step0)
        self.assertIn("queue_contents", step0)
        self.assertIn("layers", step0)
        self.assertIn("distances", step0)

    def test_bfs_visits_all_nodes(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/dsa/bfs", {"start_id": "EVT-001"})
        last_step = res["steps"][-1]
        self.assertEqual(len(last_step["visited_order"]), 8)

    # ── /api/dsa/dfs ──────────────────────────────────────────────────────────
    def test_dfs_steps_structure(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/dsa/dfs", {"target_id": "EVT-008"})
        self.assertIn("dfs_steps", res)
        self.assertIn("topo_steps", res)
        self.assertGreater(res["total_dfs_steps"], 0)
        self.assertGreater(res["total_topo_steps"], 0)

    def test_topo_steps_has_complete_phase(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/dsa/dfs", {})
        topo_steps = res["topo_steps"]
        last = topo_steps[-1]
        self.assertEqual(last["phase"], "COMPLETE")
        self.assertFalse(last["has_cycle"])

    # ── /api/dsa/heap ─────────────────────────────────────────────────────────
    def test_heap_snapshot_structure(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/dsa/heap", {})
        self.assertIn("heap", res)
        self.assertEqual(len(res["heap"]), 8)
        item = res["heap"][0]
        self.assertIn("timestamp", item)
        self.assertIn("event", item)
        self.assertIn("executed", item)

    def test_heap_sorted_by_timestamp(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/dsa/heap", {})
        timestamps = [h["timestamp"] for h in res["heap"]]
        self.assertEqual(timestamps, sorted(timestamps))

    # ── /api/investigate/step ─────────────────────────────────────────────────
    def test_investigation_phases_iterate(self):
        self._post("/api/simulate", {"mode": "faulty"})
        self._post("/api/investigate", {})  # initialise session

        phases_seen = []
        for _ in range(6):
            res = self._post("/api/investigate/step", {})
            if res.get("phase"):
                phases_seen.append(res["phase"]["phase"])

        self.assertEqual(len(phases_seen), 6)
        self.assertEqual(phases_seen, list(range(1, 7)))

    def test_investigation_done_flag(self):
        self._post("/api/simulate", {"mode": "faulty"})
        self._post("/api/investigate", {})
        for _ in range(6):
            self._post("/api/investigate/step", {})
        res = self._post("/api/investigate/step", {})
        self.assertTrue(res["done"])

    def test_investigation_phase_evidence(self):
        self._post("/api/simulate", {"mode": "faulty"})
        self._post("/api/investigate", {})
        p1 = self._post("/api/investigate/step", {})
        self.assertEqual(p1["phase"]["phase"], 1)
        self.assertIn("evidence", p1["phase"])
        self.assertGreater(len(p1["phase"]["evidence"]), 0)

    # ── /api/fork ─────────────────────────────────────────────────────────────
    def test_fork_switches_to_corrected(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/fork", {"fork_step": 2, "target_branch": "T-1"})
        self.assertTrue(res["success"])
        self.assertEqual(res["new_branch_id"], "T-1")
        self.assertIsNotNone(res["simulation"])
        self.assertEqual(res["simulation"]["mode"], "corrected")

    def test_fork_preserves_fork_event(self):
        self._post("/api/simulate", {"mode": "faulty"})
        res = self._post("/api/fork", {"fork_step": 2, "target_branch": "T-1"})
        self.assertIsNotNone(res["fork_event"])

    # ── /api/presentation ─────────────────────────────────────────────────────
    def test_presentation_has_16_steps(self):
        res = self._get("/api/presentation")
        self.assertEqual(res["total_steps"], 16)
        self.assertEqual(len(res["steps"]), 16)

    def test_presentation_step_structure(self):
        res = self._get("/api/presentation")
        s = res["steps"][0]
        self.assertIn("step", s)
        self.assertIn("title", s)
        self.assertIn("description", s)
        self.assertIn("action", s)


if __name__ == "__main__":
    unittest.main()
