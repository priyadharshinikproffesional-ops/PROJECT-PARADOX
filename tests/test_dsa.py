"""
Unit tests for Project Paradox DSA algorithms:
- EventPriorityQueue (Heapq min-heap)
- DirectedEventGraph (O(1) lookup, BFS blast radius, DFS ancestors/paths, Topological sort, Cycle detection)
"""
import unittest
from engine.models import Event
from engine.priority_queue import EventPriorityQueue
from engine.graph import DirectedEventGraph

class TestPriorityQueue(unittest.TestCase):
    def test_priority_and_timestamp_ordering(self):
        pq = EventPriorityQueue()
        e1 = Event(id="e1", timestamp=200.0, service="A", action="A1", actor="U1", status="OK")
        e2 = Event(id="e2", timestamp=100.0, service="B", action="B1", actor="U2", status="OK")
        e3 = Event(id="e3", timestamp=150.0, service="C", action="C1", actor="U3", status="OK")

        pq.push(e1)
        pq.push(e2)
        pq.push(e3)

        self.assertEqual(len(pq), 3)
        self.assertEqual(pq.peek().id, "e2")

        popped = [pq.pop().id for _ in range(3)]
        self.assertEqual(popped, ["e2", "e3", "e1"])
        self.assertTrue(pq.is_empty())

    def test_tie_breaking_order(self):
        pq = EventPriorityQueue()
        e1 = Event(id="first", timestamp=100.0, service="A", action="A1", actor="U1", status="OK")
        e2 = Event(id="second", timestamp=100.0, service="A", action="A2", actor="U2", status="OK")
        pq.push(e1, priority=5)
        pq.push(e2, priority=5)

        self.assertEqual(pq.pop().id, "first")
        self.assertEqual(pq.pop().id, "second")

class TestDirectedEventGraph(unittest.TestCase):
    def setUp(self):
        self.graph = DirectedEventGraph()
        self.events = [
            Event(id=f"e{i}", timestamp=float(i*10), service="S", action="ACT", actor="A", status="OK")
            for i in range(1, 6)
        ]
        for e in self.events:
            self.graph.add_node(e)

        # Graph structure:
        # e1 -> e2 -> e4 -> e5
        # e1 -> e3 -> e5
        self.graph.add_edge("e1", "e2")
        self.graph.add_edge("e1", "e3")
        self.graph.add_edge("e2", "e4")
        self.graph.add_edge("e4", "e5")
        self.graph.add_edge("e3", "e5")

    def test_event_lookup_o1(self):
        event = self.graph.get_event("e3")
        self.assertIsNotNone(event)
        self.assertEqual(event.id, "e3")
        self.assertIsNone(self.graph.get_event("non_existent"))

    def test_bfs_blast_radius(self):
        res = self.graph.bfs_blast_radius("e1")
        self.assertEqual(res["start_id"], "e1")
        self.assertEqual(res["total_impacted"], 5)
        self.assertEqual(res["distances"]["e1"], 0)
        self.assertEqual(res["distances"]["e2"], 1)
        self.assertEqual(res["distances"]["e3"], 1)
        self.assertEqual(res["distances"]["e4"], 2)
        # e5 can be reached via e3 (dist 2) or e4 (dist 3) - BFS finds shortest distance 2
        self.assertEqual(res["distances"]["e5"], 2)

    def test_dfs_causal_ancestors(self):
        ancestors = self.graph.dfs_causal_ancestors("e5")
        self.assertIn("e1", ancestors)
        self.assertIn("e2", ancestors)
        self.assertIn("e3", ancestors)
        self.assertIn("e4", ancestors)
        self.assertIn("e5", ancestors)

    def test_dfs_path_between(self):
        path = self.graph.dfs_path_between("e1", "e5")
        self.assertIsNotNone(path)
        self.assertEqual(path[0], "e1")
        self.assertEqual(path[-1], "e5")

    def test_topological_sort_kahn(self):
        topo = self.graph.topological_sort()
        self.assertTrue(topo["is_valid_dag"])
        self.assertFalse(topo["has_cycle"])
        order = topo["order"]
        self.assertEqual(len(order), 5)
        # In any valid topo order, e1 must precede e2 and e3, which must precede e5
        self.assertTrue(order.index("e1") < order.index("e2"))
        self.assertTrue(order.index("e1") < order.index("e3"))
        self.assertTrue(order.index("e4") < order.index("e5"))

    def test_cycle_detection(self):
        # Introduce cycle: e5 -> e1
        self.graph.add_edge("e5", "e1")
        topo = self.graph.topological_sort()
        self.assertFalse(topo["is_valid_dag"])
        self.assertTrue(topo["has_cycle"])

if __name__ == "__main__":
    unittest.main()
