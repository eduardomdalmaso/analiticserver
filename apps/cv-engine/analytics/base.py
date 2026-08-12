import time
from typing import List, Dict, Any, Tuple

class BaseAnalytic:
    def __init__(self):
        pass

    def process(
        self,
        tracks: List[Dict[str, Any]],
        roi_processor: Any,
        settings: Dict[str, Any],
        current_time: float
    ) -> Tuple[bool, List[Dict[str, Any]]]:
        """
        Process tracked objects and check for rules violations.
        
        Returns:
            Tuple: (alert_active: bool, violations: List[Dict])
        """
        raise NotImplementedError("Plugins must implement process()")
