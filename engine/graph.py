"""
PROJECT PARADOX - Directed Event Graph (DAG) & DSA Algorithms
Implements:
1. Fast O(1) Event Lookup
2. Directed Acyclic Graph (DAG) adjacency representation
3. Breadth-First Search (BFS) for blast radius and layer traversal
4. Depth-First Search (DFS) for causal path analysis and ancestor discovery
5. Topological Sort (Kahn's Algorithm) for deterministic execution ordering
6. Cycle Detection
7. Causal root-cause and race hazard tracing
"""
from collections import deque
from typing import Dict, List, Set, Optional, Any
from .models import Event

class DirectedEventGraph:
    def __init__(self):
        # Event lookup map: event_id -> Event (O(1) lookup)
        self.nodes: Dict[str, Event] = {}
        # Forward adjacency: u -> set of downstream events that depend on u
        self.adj: Dict[str, Set[str]] = {}
        # Reverse adjacency: v -> set of upstream causal parent events that v depends on
        self.rev_adj: Dict[str, Set[str]] = {}

    def add_node(self, event: Event) -> None:
        """Add an event node to the graph and initialize adjacency sets."""
        if event.id not in self.nodes:
            self.nodes[event.id] = event
            self.adj[event.id] = set()
            self.rev_adj[event.id] = set()

    def add_edge(self, u_id: str, v_id: str) -> None:
        """
        Add a directed edge u -> v indicating event v causally depends on event u.
        Ensures both nodes exist.
        """
        if u_id in self.nodes and v_id in self.nodes:
            self.adj[u_id].add(v_id)
            self.rev_adj[v_id].add(u_id)

    def get_event(self, event_id: str) -> Optional[Event]:
        """O(1) hash map lookup for an event."""
        return self.nodes.get(event_id)

    def bfs_blast_radius(self, start_id: str) -> Dict[str, Any]:
        """
        Breadth-First Search starting from an event node to determine its downstream
        blast radius and dependency depth.
        Returns visited order, distance map, and layered visualization.
        """
        if start_id not in self.nodes:
            return {"visited": [], "distances": {}, "layers": []}

        visited = []
        distances: Dict[str, int] = {start_id: 0}
        queue = deque([start_id])

        while queue:
            curr = queue.popleft()
            visited.append(curr)
            curr_dist = distances[curr]

            # Traverse downstream neighbors
            for neighbor in sorted(self.adj.get(curr, set())):
                if neighbor not in distances:
                    distances[neighbor] = curr_dist + 1
                    queue.append(neighbor)

        # Group into layers by distance
        max_dist = max(distances.values()) if distances else 0
        layers = [[] for _ in range(max_dist + 1)]
        for node_id, dist in distances.items():
            layers[dist].append(node_id)

        return {
            "start_id": start_id,
            "visited": visited,
            "distances": distances,
            "layers": layers,
            "total_impacted": len(visited)
        }

    def dfs_causal_ancestors(self, target_id: str) -> List[str]:
        """
        Depth-First Search moving backward along reverse edges to find all upstream
        causal ancestors leading to this event.
        """
        if target_id not in self.nodes:
            return []

        visited: Set[str] = set()
        traversal_order: List[str] = []

        def _dfs(curr: str):
            visited.add(curr)
            for parent in sorted(self.rev_adj.get(curr, set())):
                if parent not in visited:
                    _dfs(parent)
            traversal_order.append(curr)

        _dfs(target_id)
        # traversal_order ends with target_id, starts with earliest ancestor
        return traversal_order

    def dfs_path_between(self, start_id: str, target_id: str) -> Optional[List[str]]:
        """
        DFS to find a direct causal path from start_id to target_id.
        """
        if start_id not in self.nodes or target_id not in self.nodes:
            return None

        visited: Set[str] = set()

        def _dfs(curr: str, path: List[str]) -> Optional[List[str]]:
            if curr == target_id:
                return path
            visited.add(curr)
            for next_node in sorted(self.adj.get(curr, set())):
                if next_node not in visited:
                    res = _dfs(next_node, path + [next_node])
                    if res is not None:
                        return res
            return None

        return _dfs(start_id, [start_id])

    def topological_sort(self) -> Dict[str, Any]:
        """
        Topological Sort using Kahn's Algorithm (in-degree tracking).
        Verifies causal consistency and detects any circular causal deadlocks.
        """
        in_degree: Dict[str, int] = {node_id: 0 for node_id in self.nodes}
        for u in self.adj:
            for v in self.adj[u]:
                in_degree[v] = in_degree.get(v, 0) + 1

        # Queue nodes with in-degree 0 (no causal prerequisites)
        queue = deque([node_id for node_id, deg in in_degree.items() if deg == 0])
        sorted_order: List[str] = []

        while queue:
            # Deterministic ordering by timestamp if available
            curr = queue.popleft()
            sorted_order.append(curr)

            for neighbor in sorted(self.adj.get(curr, set())):
                in_degree[neighbor] -= 1
                if in_degree[neighbor] == 0:
                    queue.append(neighbor)

        has_cycle = len(sorted_order) != len(self.nodes)
        return {
            "order": sorted_order,
            "is_valid_dag": not has_cycle,
            "has_cycle": has_cycle,
            "cycle_nodes": [n for n, deg in in_degree.items() if deg > 0] if has_cycle else []
        }

    def trace_failure(self, failure_event_ids: List[str]) -> Dict[str, Any]:
        """
        DSA failure tracer: Analyzes causal histories of failure events,
        intersects upstream paths, and discovers the critical race/divergence point.
        """
        ancestor_sets = []
        full_ancestor_lists = {}

        for f_id in failure_event_ids:
            ancestors = self.dfs_causal_ancestors(f_id)
            full_ancestor_lists[f_id] = ancestors
            ancestor_sets.append(set(ancestors))

        # Common causal precursors
        common_ancestors = set.intersection(*ancestor_sets) if ancestor_sets else set()

        # Find the latest common ancestor before divergence
        sorted_common = sorted(
            list(common_ancestors),
            key=lambda eid: self.nodes[eid].timestamp if eid in self.nodes else 0
        )
        divergence_event_id = sorted_common[-1] if sorted_common else None

        return {
            "failure_events": failure_event_ids,
            "common_ancestors": sorted_common,
            "divergence_event_id": divergence_event_id,
            "divergence_event": self.nodes[divergence_event_id].to_dict() if divergence_event_id else None,
            "ancestor_paths": full_ancestor_lists
        }

    def to_dict(self) -> Dict[str, Any]:
        """Convert graph into nodes and edges for visualization and API responses."""
        nodes_list = [event.to_dict() for event in self.nodes.values()]
        # Sort nodes by timestamp for visual timeline consistency
        nodes_list.sort(key=lambda x: x["timestamp"])

        edges_list = []
        for u in self.adj:
            for v in self.adj[u]:
                edges_list.append({"from": u, "to": v})

        return {
            "nodes": nodes_list,
            "edges": edges_list,
            "total_nodes": len(nodes_list),
            "total_edges": len(edges_list)
        }
