"""
PROJECT PARADOX - Event Priority Queue
Heap-based discrete event scheduler using Python's standard library heapq.
"""
import heapq
from typing import Any, Tuple, List, Optional
from .models import Event

class EventPriorityQueue:
    """
    Min-heap priority queue for scheduling discrete simulation events.
    Orders events by (timestamp, priority, sequence_counter).
    """
    def __init__(self):
        self._heap: List[Tuple[float, int, int, Event]] = []
        self._counter: int = 0  # Tie-breaker to guarantee FIFO for same timestamp and priority

    def push(self, event: Event, priority: int = 10) -> None:
        """
        Push an event into the queue.
        Lower timestamp runs first. For identical timestamps, lower priority runs first.
        """
        self._counter += 1
        heapq.heappush(self._heap, (event.timestamp, priority, self._counter, event))

    def pop(self) -> Optional[Event]:
        """Pop the next scheduled event."""
        if not self._heap:
            return None
        _, _, _, event = heapq.heappop(self._heap)
        return event

    def peek(self) -> Optional[Event]:
        """Inspect the next event without removing it."""
        if not self._heap:
            return None
        return self._heap[0][3]

    def is_empty(self) -> bool:
        return len(self._heap) == 0

    def __len__(self) -> int:
        return len(self._heap)

    def to_list(self) -> List[dict]:
        """Return a sorted inspection list of scheduled events without mutating the queue."""
        sorted_copy = sorted(self._heap, key=lambda item: (item[0], item[1], item[2]))
        return [
            {
                "timestamp": item[0],
                "priority": item[1],
                "order": item[2],
                "event": item[3].to_dict()
            }
            for item in sorted_copy
        ]
