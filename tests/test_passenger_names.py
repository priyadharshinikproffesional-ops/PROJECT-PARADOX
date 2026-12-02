import unittest
from engine.simulator import RailwaySimulator

class TestCustomPassengerNames(unittest.TestCase):
    def test_custom_passenger_names_faulty(self):
        sim = RailwaySimulator()
        result = sim.run_simulation(mode="faulty", passenger_1="Elena", passenger_2="Marcus")
        final_state = result["final_state"]
        self.assertEqual(final_state["assigned_to"], ["Elena", "Marcus"])
        tickets = {t["customer"]: t["ticket_id"] for t in final_state["tickets"]}
        self.assertIn("Elena", tickets)
        self.assertIn("Marcus", tickets)
        self.assertEqual(tickets["Elena"], "TKT-ELENA-12A")
        self.assertEqual(tickets["Marcus"], "TKT-MARCUS-12A")

        # Verify event actors contain custom names
        actors = [e["actor"] for e in result["events"]]
        self.assertTrue(any("Elena" in a for a in actors))
        self.assertTrue(any("Marcus" in a for a in actors))

    def test_custom_passenger_names_corrected(self):
        sim = RailwaySimulator()
        result = sim.run_simulation(mode="corrected", passenger_1="Elena", passenger_2="Marcus")
        final_state = result["final_state"]
        self.assertEqual(final_state["assigned_to"], ["Elena"])
        tickets = {t["customer"]: t["ticket_id"] for t in final_state["tickets"]}
        self.assertEqual(tickets["Elena"], "TKT-ELENA-12A")
        self.assertIsNone(tickets["Marcus"])

if __name__ == "__main__":
    unittest.main()
